using System.Numerics;

namespace Faceplate.App;

/// <summary>
/// Writes the notes the way a person writing a chart would. The song is cut into bars, bars that sound alike are heard together as one riff,
/// and each riff is written once: which steps of the beat it is played on, then a path over the frets that follows the tune and that a hand can follow.
/// </summary>
static class Charter
{
    /// <summary>Everything heard on one step of a riff, averaged over every time the riff is played. Rank is how much the step matters in the bar: 0 for the first beat, then the other beats, halves and so on.</summary>
    struct Step { public double Strength, Share, Pitch, Ring; public int Drum, Rank; public bool Known; }
    sealed class Riff { public readonly List<int> Bars = []; public float[] Sound = []; public Step[] Steps = []; }
    /// <summary>A step picked for a level: how long it is held, and which lanes.</summary>
    readonly record struct Pick(int Step, int Lanes, double Held);

    /// <summary>The least time between two notes of each level, unless the music itself leaves a hole.</summary>
    static readonly double[] Gap = [.62, .33, .19, .088];

    public static List<Chart.Note>[] Write(float[] song, Chart.Part part, float[] s, int frames, Chart.Beat beat, List<Chart.Hit> hits, CancellationToken stop)
    {
        var levels = Enumerable.Range(0, 4).Select(_ => new List<Chart.Note>()).ToArray(); if (hits.Count == 0) return levels;
        var grid = Grid.Over(beat, hits, (double)song.Length / Chart.Rate); int wide = grid.Wide, bars = grid.Bars;

        // What was played on each step of each bar.
        var heard = new Chart.Hit?[bars * wide]; foreach (var h in hits) { var c = grid.Nearest(h.At); if (c >= 0 && c < heard.Length && (heard[c] is not { } was || was.Strength < h.Strength)) heard[c] = h; }
        var firm = hits.Select(h => h.Strength).Order().ToArray()[hits.Count / 2]; stop.ThrowIfCancellationRequested();
        var riffs = Alike(s, frames, grid, heard, part == Chart.Part.Everything ? .5 : .57); foreach (var r in riffs) { stop.ThrowIfCancellationRequested(); r.Steps = Hear(song, part, r, grid, heard, firm); }
        if (part is Chart.Part.Guitar or Chart.Part.Everything) foreach (var r in riffs) Smooth(r.Steps);
        // Where a pitch sits in the whole song says roughly where it belongs on the neck.
        var all = riffs.SelectMany(r => r.Steps.Where(x => x.Known && x.Strength > .4).SelectMany(x => Enumerable.Repeat(x.Pitch, r.Bars.Count))).Order().ToArray();
        double Place(double pitch) { int below = 0, above = 0; foreach (var p in all) if (p < pitch - .5) below++; else if (p > pitch + .5) above++; return below + above == 0 ? .5 : (double)below / (below + above); }

        var shift = grid.Drift(hits);
        for (var level = 0; level < 4; level++)
        {
            var notes = levels[level]; var written = riffs.ToDictionary(r => r, r => Lay(r.Steps, Choose(r.Steps, level, grid, part), level, grid, part, Place));
            for (var b = 0; b < bars; b++) { if (riffs.FirstOrDefault(r => r.Bars.Contains(b)) is not { } r) continue;
                foreach (var p in written[r])
                {
                    var c = b * wide + p.Step; var own = heard[c]; if (own is null && !Around(heard, c, grid.Div)) continue; // the riff stops short here
                    // Riffs sit evenly on the beat. Something played once, and clearly off it, stays where it was played.
                    var at = grid.At(c) + shift[b]; if (own != null && r.Bars.Count == 1 && Math.Abs(own.At - at) > .03) at = own.At; if (at < .05 || at > (double)song.Length / Chart.Rate - .4) continue; notes.Add(new(at, p.Lanes, p.Held));
                } }
            notes.Sort((a, b) => a.At.CompareTo(b.At)); Tidy(notes, level, grid.Beat, part);
        }
        return levels;
    }
    static bool Around(Chart.Hit?[] heard, int c, int div) { for (var k = Math.Max(0, c - div / 2); k <= Math.Min(heard.Length - 1, c + div / 2); k++) if (heard[k] != null) return true; return false; }

    // ---- the grid ----
    sealed class Grid
    {
        double[] _beats = []; public int Div, Bars, Wide; public double Beat; public double Cell => Beat / Div;
        /// <summary>Beats carried on to both ends of the song, cut into quarters or, where the music swings, thirds. Slow beats are cut twice as finely.</summary>
        public static Grid Over(Chart.Beat beat, List<Chart.Hit> hits, double seconds)
        {
            var at = beat.At.ToList(); var first = beat.Bar; if (at.Count < 8) { at = [.. Enumerable.Range(0, 8).Select(i => hits[0].At + i * .5)]; first = 0; }
            var gaps = at.Zip(at.Skip(1), (a, b) => b - a).Order().ToArray(); var span = gaps[gaps.Length / 2]; var before = (int)Math.Ceiling(at[0] / span) + 4; before += (4 - (first + before) % 4) % 4; at.InsertRange(0, Enumerable.Range(1, before).Reverse().Select(i => at[0] - i * span).ToArray()); while (at[^1] < seconds || (at.Count - 1) % 4 != 0) at.Add(at[^1] + span);
            var g = new Grid { _beats = [.. at], Beat = span, Bars = at.Count - 1 }; double Miss(int div) { double sum = 0, w = 0; foreach (var h in hits) { var u = g.Where(h.At) * div; sum += Math.Abs(u - Math.Round(u)) * h.Strength; w += h.Strength; } return sum / w; }
            var fine = span > .55 ? 2 : 1; g.Div = span < .36 ? 2 : Miss(3 * fine) < Miss(4 * fine) * .8 ? 3 * fine : 4 * fine; g.Wide = g.Div * (span > .55 ? 2 : 4); g.Bars = g.Bars * g.Div / g.Wide; return g;
        }
        double Where(double t) { var i = Array.BinarySearch(_beats, t); if (i < 0) i = ~i - 1; i = Math.Clamp(i, 0, _beats.Length - 2); return i + (t - _beats[i]) / (_beats[i + 1] - _beats[i]); }
        public int Nearest(double t) => (int)Math.Round(Where(t) * Div);
        public double At(int cell) { int i = Math.Clamp(cell / Div, 0, _beats.Length - 2); return _beats[i] + (_beats[i + 1] - _beats[i]) * (cell - i * Div) / Div; }
        public int Rank(int step) { if (step == 0) return 0; if (step * 2 == Wide) return 1; if (step % Div == 0) return 2; var u = step % Div; if (Div % 3 == 0) return u % (Div / 3) == 0 ? 3 : 4; return u * 2 == Div ? 3 : u * 4 % Div == 0 ? 4 : 5; }
        /// <summary>How far the playing sits from the beat around each bar. Following that keeps notes even and still on the music.</summary>
        public double[] Drift(List<Chart.Hit> hits)
        {
            var off = new List<double>[Bars]; for (var i = 0; i < Bars; i++) off[i] = []; foreach (var h in hits) { var c = Nearest(h.At); var b = c / Wide; var d = h.At - At(c); if (b >= 0 && b < Bars && Math.Abs(d) < .035) off[b].Add(d); }
            return [.. Enumerable.Range(0, Bars).Select(b => { var x = Enumerable.Range(b - 1, 3).Where(k => k >= 0 && k < Bars).SelectMany(k => off[k]).Order().ToArray(); return x.Length < 4 ? 0 : x[x.Length / 2]; })];
        }
    }

    // ---- the riffs ----
    const int Low = 10, High = 62, Wide = (High - Low) / 2;
    /// <summary>Gathers bars that sound the same: the same notes on the same steps.</summary>
    static List<Riff> Alike(float[] s, int frames, Grid grid, Chart.Hit?[] heard, double enough)
    {
        int wide = grid.Wide; var bars = new float[grid.Bars][]; var mean = new double[Wide]; var count = 0;
        for (var b = 0; b < grid.Bars; b++)
        {
            if (!Enumerable.Range(b * wide, wide).Any(c => heard[c] != null)) continue; var v = bars[b] = new float[wide * Wide]; count++;
            for (var c = 0; c < wide; c++) { int from = (int)(grid.At(b * wide + c) / Chart.Step) + 1, to = Math.Max(from + 1, (int)(grid.At(b * wide + c + 1) / Chart.Step)); for (var f = Math.Max(0, from); f < Math.Min(frames, to); f++) for (var k = 0; k < Wide; k++) v[c * Wide + k] += (s[f * Chart.Bands + Low + k * 2] + s[f * Chart.Bands + Low + k * 2 + 1]) / (to - from); for (var k = 0; k < Wide; k++) mean[k] += v[c * Wide + k]; }
        }
        foreach (var v in bars) if (v != null) { double p = 0; for (var i = 0; i < v.Length; i++) { v[i] -= (float)(mean[i % Wide] / (count * wide)); p += v[i] * v[i]; } p = Math.Sqrt(p) + 1e-6; for (var i = 0; i < v.Length; i++) v[i] /= (float)p; }
        var riffs = new List<Riff>(); static double Like(float[] a, float[] b) { double d = 0, q = 0; for (var i = 0; i < a.Length; i++) { d += a[i] * b[i]; q += b[i] * b[i]; } return d / (Math.Sqrt(q) + 1e-9); }
        for (var pass = 0; pass < 4; pass++)
        {
            foreach (var r in riffs) r.Bars.Clear();
            for (var b = 0; b < bars.Length; b++) { if (bars[b] is not { } v) continue; Riff? best = null; var top = enough; foreach (var r in riffs) if (Like(v, r.Sound) is var l && l > top) { top = l; best = r; } if (best is null) riffs.Add(best = new() { Sound = [.. v] }); else if (pass == 0) for (var i = 0; i < v.Length; i++) best.Sound[i] += v[i]; best.Bars.Add(b); }
            riffs.RemoveAll(r => r.Bars.Count == 0); foreach (var r in riffs) { Array.Clear(r.Sound); foreach (var b in r.Bars) for (var i = 0; i < r.Sound.Length; i++) r.Sound[i] += bars[b][i]; }
        }
        return riffs;
    }
    /// <summary>Averages everything heard on each step over all the bars of the riff.</summary>
    static Step[] Hear(float[] song, Chart.Part part, Riff r, Grid grid, Chart.Hit?[] heard, double firm)
    {
        var wide = grid.Wide; var o = new Step[wide]; var tones = part is Chart.Part.Guitar or Chart.Part.Everything;
        for (var c = 0; c < wide; c++)
        {
            var got = r.Bars.Select(b => heard[b * wide + c]).OfType<Chart.Hit>().ToArray(); o[c].Rank = grid.Rank(c); if (got.Length == 0) continue; var share = o[c].Share = (double)got.Length / r.Bars.Count; double Mid(Func<Chart.Hit, double> of) { var x = got.Select(of).Order().ToArray(); return x[x.Length / 2]; }
            o[c].Strength = Math.Min(2.5, got.Average(h => Math.Min(3, h.Strength / firm))) * Math.Min(1, share * 1.25); o[c].Ring = Mid(h => h.Ring); o[c].Known = true;
            if (part == Chart.Part.Drums) { for (var d = 0; d < 5; d++) if (got.Count(h => (h.Drum >> d & 1) == 1) * 2 >= got.Length) o[c].Drum |= 1 << d; if (o[c].Drum == 0) o[c].Drum = got.MaxBy(h => h.Strength)!.Drum; }
            else o[c].Pitch = tones ? Tune(song, got) : Mid(h => h.Pitch) * 1.25;
        }
        return o;
    }

    // ---- the tune ----
    const int Notes = 49, Fft = 8192; static readonly double[] Hann = [.. Enumerable.Range(0, Fft / 2).Select(i => .5 - .5 * Math.Cos(4 * Math.PI * i / Fft))];
    /// <summary>
    /// The note, in semitones up from low C, whose overtones best explain what these hits struck. What was already ringing counts for less,
    /// so a tune played over a droning low string is followed rather than the string.
    /// </summary>
    static double Tune(float[] song, Chart.Hit[] hits)
    {
        var sum = new double[Notes]; var z = new Complex[Fft]; double[] now = new double[Fft / 2], was = new double[Fft / 2];
        void Look(double at, double[] m) { var from = (int)(at * Chart.Rate); Array.Clear(z); for (var i = 0; i < Fft / 2; i++) z[i] = from + i >= 0 && from + i < song.Length ? song[from + i] * Hann[i] : 0; Voice.Fft(z); for (var i = 0; i < m.Length; i++) m[i] = Math.Sqrt(z[i].Magnitude); }
        foreach (var h in hits.OrderByDescending(h => h.Strength).Take(8))
        {
            Look(h.At + .012, now); Look(h.At - .1, was); var all = Math.Max(1e-9, now.Max()); for (var i = 0; i < now.Length; i++) now[i] = (Math.Max(0, now[i] - .8 * was[i]) + .3 * now[i]) / all;
            double Near(double hz) { var i = (int)Math.Round(hz * Fft / Chart.Rate); double v = 0; for (var k = Math.Max(0, i - 1); k <= i + 1 && k < now.Length; k++) v = Math.Max(v, now[k]); return v; }
            for (var n = 0; n < Notes; n++) { var hz = 65.406 * Math.Pow(2, n / 12d); double v = 0, w = 1; for (var k = 1; k <= 6; k++, w *= .82) v += w * (Near(hz * k) - .55 * Near(hz * (k - .5))); sum[n] += v; }
        }
        var best = Array.IndexOf(sum, sum.Max()); return best >= 12 && sum[best - 12] > sum[best] * .86 ? best - 12 : best;
    }
    /// <summary>Overtones are easily taken for the note itself, so a lone leap of an octave is folded back towards its neighbours.</summary>
    static void Smooth(Step[] steps)
    {
        var x = Enumerable.Range(0, steps.Length).Where(i => steps[i].Known).ToArray(); if (x.Length < 3) return; var often = x.GroupBy(i => (int)Math.Round(steps[i].Pitch)).Where(g => g.Count() > 1).Select(g => g.Key).ToHashSet();
        for (var k = 0; k < x.Length; k++) { if (often.Contains((int)Math.Round(steps[x[k]].Pitch))) continue; double a = steps[x[(k + x.Length - 1) % x.Length]].Pitch, b = steps[x[(k + 1) % x.Length]].Pitch, p = steps[x[k]].Pitch; double Far(double v) => Math.Abs(v - a) + Math.Abs(v - b); foreach (var q in new[] { p - 12, p + 12, p - 7, p - 19 }) if (Far(q) < Far(steps[x[k]].Pitch) - 12) steps[x[k]].Pitch = q; }
    }

    // ---- which steps ----
    /// <summary>Beats come first, then halves, then what lies between, so a rhythm loses its decoration before its shape. Easier levels keep less.</summary>
    static int[] Choose(Step[] steps, int level, Grid grid, Chart.Part part)
    {
        int n = steps.Length, div = grid.Div; var v = new double[n]; double S(int i) => steps[(i % n + n) % n].Strength;
        // A step played on the beats around it too belongs to the rhythm. One that turns up alone may be a slip of the ear.
        for (var i = 0; i < n; i++) if (steps[i].Known) v[i] = .64 * S(i) + .1 * (S(i - div) + S(i + div)) + .08 * (S(i - 2 * div) + S(i + 2 * div)) + (part == Chart.Part.Drums && (steps[i].Drum & 3) != 0 ? .25 : 0);
        double[] least = level switch { 0 => [.35, .4, .5, 9, 9, 9], 1 => [.35, .4, .45, .6, 1.1, 9], 2 => [.35, .4, .4, .5, .75, 1], _ => [.35, .35, .4, .45, .6, .7] };
        if (part == Chart.Part.Drums) least = [.. least.Select(l => l < 9 ? l * .4 : l)]; // a hi-hat is quiet and still counts
        var picked = new SortedSet<int>(); var gap = Gap[level]; var most = level == 3 ? 7.5 : 99;
        for (; ; gap *= 1.9)
        {
            picked.Clear(); foreach (var i in Enumerable.Range(0, n).Where(i => v[i] >= least[steps[i].Rank] && (part != Chart.Part.Drums || steps[i].Share >= .5)).OrderBy(i => steps[i].Rank < 3 ? 0 : steps[i].Rank).ThenByDescending(i => v[i])) if (picked.All(k => Math.Min(Math.Abs(k - i), n - Math.Abs(k - i)) * grid.Cell > gap - .004)) picked.Add(i);
            if (picked.Count / (n * grid.Cell) <= most) return [.. picked];
        }
    }

    // ---- which lanes ----
    /// <summary>Finds the easiest path over the frets that still goes up when the tune goes up, down when it goes down, and stays put when it repeats.</summary>
    static Pick[] Lay(Step[] steps, int[] at, int level, Grid grid, Chart.Part part, Func<double, double> place)
    {
        if (at.Length == 0) return []; if (part == Chart.Part.Drums) return [.. at.Select(i => new Pick(i, Chart.Kit(steps[i].Drum, level), 0))];
        int lanes = Chart.Lanes[level], n = at.Length; var best = new int[n]; var home = new Dictionary<int, int>(); double Until(int k) => (k + 1 < n ? at[k + 1] - at[k] : at[0] + steps.Length - at[k]) * grid.Cell;
        for (var pass = 0; pass < 4; pass++)
        {
            var cost = new double[n, lanes]; var from = new int[n, lanes];
            for (var k = 0; k < n; k++) for (var l = 0; l < lanes; l++)
            {
                var p = steps[at[k]].Pitch; var here = .22 * Math.Abs(l - place(p) * (lanes - 1)) + (home.TryGetValue((int)Math.Round(p), out var h) ? .7 * Math.Min(2, Math.Abs(h - l)) : 0); if (k == 0) { cost[k, l] = here; continue; }
                var top = double.MaxValue; for (var q = 0; q < lanes; q++) { var c = cost[k - 1, q] + Move(p - steps[at[k - 1]].Pitch, l - q, Until(k - 1)); if (c < top) { top = c; from[k, l] = q; } } cost[k, l] = top + here;
            }
            var end = 0; for (var l = 1; l < lanes; l++) if (cost[n - 1, l] < cost[n - 1, end]) end = l; for (var k = n - 1; k >= 0; end = from[k, end], k--) best[k] = end;
            // A pitch that comes back should come back to the same fret.
            home = Enumerable.Range(0, n).GroupBy(k => (int)Math.Round(steps[at[k]].Pitch)).ToDictionary(g => g.Key, g => g.GroupBy(k => best[k]).MaxBy(x => x.Count())!.Key);
        }
        static double Move(double pitch, int lane, double time)
        {
            var far = Math.Abs(lane); if (Math.Abs(pitch) < .8) return far == 0 ? 0 : 1.6 + .3 * far; var size = Math.Abs(pitch); var should = size <= 4 ? 1 : size <= 9 ? 2 : 3;
            return (far == 0 ? .9 : Math.Sign(lane) != Math.Sign(pitch) ? 1.6 : .3 * Math.Abs(far - should)) + (far > 1 ? (far - 1) * (time < .2 ? 1 : time < .4 ? .45 : .1) : 0);
        }
        var chords = part is Chart.Part.Guitar or Chart.Part.Everything && level > 0; var o = new Pick[n]; var room = level switch { 1 => .5, 2 => .24, _ => .2 };
        // Whether a sound is a chord goes with its pitch, so it does not flicker on and off within a riff.
        var strong = at.GroupBy(i => (int)Math.Round(steps[i].Pitch)).ToDictionary(g => g.Key, g => g.Average(i => steps[i].Strength)); var typical = at.Average(i => steps[i].Strength);
        for (var k = 0; k < n; k++)
        {
            double next = Until(k), before = Until((k + n - 1) % n), held = Math.Min(steps[at[k]].Ring, next - Math.Max(.12, grid.Beat / (grid.Beat > .55 ? 8 : 4))); if (held < (part is Chart.Part.Bass or Chart.Part.Vocals ? .3 : Math.Max(.4, Math.Min(.6, grid.Beat * .9)))) held = 0;
            var bits = 1 << best[k]; if (chords && strong[(int)Math.Round(steps[at[k]].Pitch)] >= Math.Max(.85, typical * .97) && Math.Min(next, before) > room) { var other = best[k] + (held > 0 && level > 1 ? 2 : 1); if (other >= lanes) other = best[k] - 1; bits |= 1 << other; }
            o[k] = new(at[k], bits, held);
        }
        return o;
    }

    /// <summary>Checks the joins between riffs, and marks what can be hammered on: quick single notes that change fret.</summary>
    static void Tidy(List<Chart.Note> notes, int level, double beat, Chart.Part part)
    {
        for (var i = 1; i < notes.Count; i++) if (notes[i].At - notes[i - 1].At < Gap[level] * .85) notes.RemoveAt(i--);
        var quick = Math.Clamp(beat > .55 ? beat * .17 : beat * .34, .11, .19);
        for (var i = 0; i < notes.Count; i++)
        {
            var n = notes[i]; if (n.Held > 0 && i + 1 < notes.Count) { var room = notes[i + 1].At - n.At - .1; notes[i] = n = n with { Held = room < .3 ? 0 : Math.Min(n.Held, room) }; } if (i == 0 || part is Chart.Part.Drums or Chart.Part.Vocals) continue;
            if (n.At - notes[i - 1].At <= quick && BitOperations.PopCount((uint)n.Lanes) == 1 && (notes[i - 1].Lanes & 31 & n.Lanes) == 0) notes[i] = n with { Lanes = n.Lanes | Chart.Slur };
        }
    }
}
