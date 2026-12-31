using System.IO.Compression;
using System.Numerics;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Faceplate.App;

/// <summary>
/// Checks the notes against the guitar on its own, which the note maker has separated from the song and left as loudness by pitch and time.
/// It writes notes where a guitar plays and the networks wrote none, and moves the fret where they stay on one while the sound changes.
/// The weights were fitted to charts people made, and tested on songs that were left out.
/// </summary>
sealed class Ear
{
    const int Bands = 80, Top = 70; // how many bands say what a note sounds like
    readonly float[][] _guitar; readonly int _frames; readonly double _fps, _loud; readonly double[] _level; readonly float[] _all, _low, _high, _drums; readonly double _drumTop;
    public double Length => _frames / _fps;

    internal Ear(float[][] guitar, float[][] drums, double fps)
    {
        _guitar = guitar; _fps = fps; _frames = guitar[0].Length; (_all, _low, _high) = (Attacks(guitar, 0, Bands), Attacks(guitar, 0, 27), Attacks(guitar, 27, Bands)); _drums = Attacks(drums, 0, Bands); _drumTop = Percentile(_drums, 98) + 1e-6;
        _level = new double[_frames]; for (var t = 0; t < _frames; t++) { var e = 1e-12; for (var b = 0; b < Bands; b++) e += Math.Pow(10, guitar[b][t] / 10); _level[t] = 10 * Math.Log10(e); }
        _loud = Percentile(_level, 85);
    }

    // ---- what the note maker left behind ----
    /// <summary>Reads the tables the note maker keeps for a song. Null if there are none, or none we know.</summary>
    public static Ear? Load(string folder)
    {
        try
        {
            if (!Directory.Exists(folder) || new DirectoryInfo(folder).EnumerateFiles("mel-tables.bin", SearchOption.AllDirectories).MaxBy(f => f.LastWriteTimeUtc) is not { } file) return null;
            using var from = file.OpenRead(); return Decode(from);
        }
        catch (Exception e) when (e is IOException or InvalidDataException or JsonException or KeyNotFoundException or InvalidOperationException or UnauthorizedAccessException or FormatException) { Store.Log($"Guitar: {e.Message}"); return null; }
    }
    /// <summary>A length, a header in JSON, then every channel band by band: the change from the frame before in 1/256 dB, above a floor 80 dB below the peak.</summary>
    internal static Ear? Decode(Stream packed)
    {
        using var s = new GZipStream(packed, CompressionMode.Decompress); var four = new byte[4]; s.ReadExactly(four); var size = BitConverter.ToInt32(four); if (size is < 2 or > 1 << 20) return null; var head = new byte[size + size % 2]; s.ReadExactly(head);
        using var d = JsonDocument.Parse(head.AsMemory(0, size)); var h = d.RootElement; var names = h.GetProperty("channels").EnumerateArray().Select(c => c.GetString()).ToArray(); var shapes = h.GetProperty("shapes").EnumerateArray().Select(x => (Bands: x[0].GetInt32(), Frames: x[1].GetInt32())).ToArray();
        if (h.TryGetProperty("version", out var v) && v.GetInt32() != 1) return null; var floor = h.GetProperty("peak").GetDouble() - 80; float[][]? guitar = null, drums = null;
        for (var c = 0; c < names.Length; c++)
        {
            var (bands, frames) = shapes[c]; var row = new byte[frames * 2]; var o = new float[bands][];
            for (var b = 0; b < bands; b++) { s.ReadExactly(row); ushort q = 0; var x = o[b] = new float[frames]; for (var t = 0; t < frames; t++) { q += (ushort)(row[2 * t] | row[2 * t + 1] << 8); x[t] = (float)(floor + q / 256.0); } }
            if (names[c] == "guitar") guitar = o; else if (names[c] == "drums") drums = o; if (guitar != null && drums != null) break;
        }
        return guitar is { Length: Bands } && guitar[0].Length > 200 && drums?.Length == Bands ? new(guitar, drums, guitar[0].Length / (h.GetProperty("samples").GetDouble() / 22050)) : null;
    }

    // ---- hearing ----
    static double Percentile<T>(ReadOnlySpan<T> x, double p) where T : struct, INumber<T> { var s = x.ToArray(); Array.Sort(s); var at = p / 100 * (s.Length - 1); var i = (int)at; var a = double.CreateChecked(s[i]); return i + 1 < s.Length ? a + (double.CreateChecked(s[i + 1]) - a) * (at - i) : a; }
    static double Percentile<T>(T[] x, double p) where T : struct, INumber<T> => Percentile((ReadOnlySpan<T>)x, p);
    /// <summary>How much each moment gets louder, over some of the bands.</summary>
    static float[] Attacks(float[][] x, int from, int to)
    {
        var n = x[0].Length; var every = new float[x.Length * (long)n]; for (var b = 0; b < x.Length; b++) x[b].CopyTo(every, b * n); var top = Percentile(every, 99.5); var o = new float[n];
        for (var b = from; b < to; b++) { var r = x[b]; for (var t = 2; t < n; t++) o[t] += (float)Math.Max(0, Math.Clamp((r[t] - top + 50) / 50, 0, 1) - Math.Clamp((r[t - 2] - top + 50) / 50, 0, 1)); }
        for (var t = 0; t < n; t++) o[t] /= to - from; return o;
    }
    static double Logistic(double x) => 1 / (1 + Math.Exp(-x));
    static double Near(float[] x, int c) => Math.Max(x[c], Math.Max(x[c - 1], x[c + 1]));

    /// <summary>How sure it is that a note starts at each of these times, a 16th apart.</summary>
    double[] Starts(int[] ticks, double[] at, int res)
    {
        const int around = 65; double[] w = [-.309, 1.463, 1.994, -1.172, -.009, -.292, 1.835, 1.625, 1.401, -2.26]; var x = new double[at.Length][];
        for (var i = 0; i < at.Length; i++)
        {
            var c = Math.Clamp((int)Math.Round(at[i] * _fps), 4, _frames - 6); double Best(float[] v) => Percentile(v.AsSpan(Math.Max(0, c - around)..Math.Min(_frames, c + around)), 96) + 1e-3; var best = Best(_all);
            var half = Math.Max(2, (int)Math.Round((i + 1 < at.Length ? at[i + 1] - at[i] : .12) * _fps / 2)); double beside = Math.Max(_all[Math.Max(0, c - half)], _all[Math.Min(_frames - 1, c + half)]); var step = ticks[i] / (res / 4) % 4;
            x[i] = [Math.Min(1.5, Near(_all, c) / best), Math.Min(1.5, Near(_low, c) / Best(_low)), Math.Min(1.5, Near(_high, c) / Best(_high)), Math.Min(1.5, beside / best), 0, 0, Near(_drums, c) / _drumTop, step == 0 ? 1 : 0, step == 2 ? 1 : 0];
        }
        return [.. x.Select((v, i) => { v[4] = i > 0 ? x[i - 1][0] : 0; v[5] = i + 1 < x.Length ? x[i + 1][0] : 0; var s = w[9]; for (var k = 0; k < 9; k++) s += w[k] * v[k]; return Logistic(s); })];
    }

    // ---- hearing at the sides ----
    /// <summary>The pitches in what differs between left and right, for the whole song. With a wide guitar this tells a change of note much better than loudness does.</summary>
    public Solos.Heard? Sides { get; set; }
    /// <summary>For every note: what was heard at the sides, how likely it is another than the one before, and if so, that it is higher. Null if there is nothing at the sides.</summary>
    internal (double[][] Heard, double[] Moves, double[] Rises)? Beside(double[] at)
    {
        if (Sides is not { Starts: { Length: > 200 } x } sides || at.Length < 2) return null;
        const double fps = 22050 / 256.0; const int keys = 88, bands = 60; var n = at.Length; var heard = new double[n][]; var gap = at.Select((t, i) => i == 0 ? 9 : t - at[i - 1]).ToArray();
        for (var i = 0; i < n; i++)
        {
            var end = Math.Min(at[i] + .25, i + 1 < n ? at[i + 1] : double.MaxValue); var a = Math.Clamp((int)Math.Round((at[i] - sides.From) * fps), 0, x.Length - 6); var z = Math.Max(a + 3, (int)Math.Min(x.Length - 1, (end - sides.From) * fps));
            var v = new double[keys]; for (var t = a + 1; t < z; t++) for (var k = 0; k < keys; k++) v[k] += x[t][k]; var usual = Percentile(v, 50); heard[i] = [.. v.Select(q => Math.Pow(Math.Max(0, q - usual) / (z - a - 1), 2))];
        }
        // One short note is hard to tell, so the quarter of a second before is also held against the one after.
        var u = heard.Select(Unit).ToArray(); double[][] before = new double[n][], after = new double[n][];
        for (var i = 0; i < n; i++)
        {
            double[] b = new double[keys], a = new double[keys]; void Add(double[] to, double[] v) { for (var k = 0; k < keys; k++) to[k] += v[k]; }
            for (var j = i; j < n && at[j] - at[i] < .24 && (j == i || gap[j] < .6); j++) Add(a, u[j]);
            for (var j = i - 1; j >= 0 && at[i] - at[j] <= .26 && gap[j + 1] < .6; j--) Add(b, u[j]);
            (before[i], after[i]) = (Unit(b), Unit(a));
        }
        var w = Sounds(at, bands); var s = w.Select(Unit).ToArray(); var (loud, pitch, around) = (Alike(s), Alike(u), Alike([.. before.Select((v, i) => Dot(v, after[i]))])); double[] moves = new double[n], rises = new double[n]; rises[0] = .5;
        for (var i = 0; i < n; i++)
        {
            moves[i] = Logistic(Dot(Move, [loud[i].Alike, loud[i].More, pitch[i].Alike, pitch[i].More, around[i].Alike, around[i].More, Math.Log(Math.Clamp(gap[i], .03, 1)), 1])); if (i == 0) continue;
            var (l, p, q) = (Shift(s[i - 1], s[i], 8), Shift(u[i - 1], u[i], 12), Shift(before[i], after[i], 12)); double Low(int a, int z) => (Middle(w[i], a, z) - Middle(w[i - 1], a, z)) / 5; double Step(double by) => Math.Clamp(by, -2, 2);
            rises[i] = Logistic(Dot(Rise, [l.Best, l.Mean, Low(0, bands), Low(0, 30), Low(20, bands), p.Best, p.Near, p.Mean, Step((Middle(heard[i], 0, keys) - Middle(heard[i - 1], 0, keys)) / 6), Step((Middle(heard[i], 0, 40) - Middle(heard[i - 1], 0, 40)) / 6),
                Step((Peak(heard[i]) - Peak(heard[i - 1])) / 8d), q.Best, q.Mean, Step((Middle(after[i], 0, keys) - Middle(before[i], 0, keys)) / 12), 1]));
        }
        return (u, moves, rises);
    }
    static readonly double[] Move = [-8.4418, 3.3302, -4.5804, 1.7003, 1.7194, -.6404, .572, 10.2429],
        Rise = [2.166, 3.7646, .6508, .2031, .0012, .3335, .7303, .6146, .2651, -.3647, -.1221, .4338, 1.3853, -.1253, .0498];
    /// <summary>Where the weight lies between two bands or keys.</summary>
    static double Middle(double[] w, int from, int to) { double m = 0, n = 1e-6; for (var k = from; k < to; k++) if (w[k] > 0) { m += w[k] * k; n += w[k]; } return m / n; }
    static int Peak(double[] v) => Array.IndexOf(v, v.Max());
    /// <summary>How well one sound fits the next when moved up, less how well when moved down: the best of all steps, the best of the near ones, and on average.</summary>
    static (double Best, double Near, double Mean) Shift(double[] a, double[] b, int most)
    {
        double[] up = new double[most], down = new double[most]; for (var d = 1; d <= most; d++) for (var k = d; k < a.Length; k++) { up[d - 1] += a[k - d] * b[k]; down[d - 1] += a[k] * b[k - d]; }
        return (up.Max() - down.Max(), up.Take(7).Max() - down.Take(7).Max(), up.Average() - down.Average());
    }

    /// <summary>What each note sounds like: how far each band stands out from its neighbours, which leaves the note and not the amplifier.</summary>
    double[][] Sounds(double[] at, int bands)
    {
        var o = new double[at.Length][];
        for (var i = 0; i < at.Length; i++)
        {
            var end = i + 1 < at.Length ? Math.Min(at[i] + .22, at[i + 1] - .01) : at[i] + .22; int a = Math.Clamp((int)Math.Round((at[i] + .02) * _fps), 0, _frames - 3), z = Math.Min(_frames, Math.Max(a + 2, (int)Math.Round(end * _fps)));
            var v = new double[bands]; for (var b = 0; b < bands; b++) { for (var t = a; t < z; t++) v[b] += _guitar[b][t]; v[b] /= z - a; } var floor = v.Max() - 45; for (var b = 0; b < bands; b++) v[b] = Math.Max(v[b], floor);
            var w = o[i] = new double[bands]; for (var b = 0; b < bands; b++) { double sum = 0; for (var k = Math.Max(0, b - 4); k <= Math.Min(bands - 1, b + 4); k++) sum += v[k]; w[b] = v[b] - sum / 9; }
        }
        return o;
    }
    static double[] Unit(double[] w) { var n = Math.Sqrt(w.Sum(v => v * v)) + 1e-9; return [.. w.Select(v => v / n)]; }
    static double Dot(double[] a, double[] b) { double s = 0; for (var i = 0; i < a.Length; i++) s += a[i] * b[i]; return s; }
    /// <summary>How alike each note is to the one before, and to what is usual around there.</summary>
    static (double Alike, double More)[] Alike(double[][] u)
    {
        return Alike(u.Select((v, i) => i == 0 ? 1 : Dot(v, u[i - 1])).ToArray());
    }
    static (double Alike, double More)[] Alike(double[] s)
    {
        return [.. s.Select((v, i) => (v, v - Percentile(s.AsSpan(Math.Max(0, i - 12)..Math.Min(s.Length, i + 13)), 50)))];
    }
    /// <summary>How likely it is that a note is higher than the one before, from which way its bands moved.</summary>
    static double Rises(double[] w0, double[] w1, double[] u0, double[] u1)
    {
        double up = double.MinValue, down = double.MinValue, ups = 0, downs = 0; for (var s = 1; s <= 8; s++) { double a = 0, b = 0; for (var k = 8; k < 62; k++) { a += u0[k - s] * u1[k]; b += u0[k + s] * u1[k]; } up = Math.Max(up, a); down = Math.Max(down, b); ups += a; downs += b; }
        double Moved(int a, int z) => Middle(w1, a, z) - Middle(w0, a, z);
        return Math.Clamp(Logistic(3.7619 * (up - down) + 10.2841 * (ups - downs) / 8 + .1546 * Moved(0, Top) + .084 * Moved(0, 30) - .0307 * Moved(20, Top) - .0964), .05, .95);
    }

    // ---- notes where there were none ----
    /// <summary>Writes notes where the guitar plays on its own account for a while and the chart is empty.</summary>
    public int Fill(SortedDictionary<int, Solos.Mark> made, int res, Func<double, double> sec, int level)
    {
        var notes = made.Where(n => n.Value.Bits != 0).Select(n => (At: sec(n.Key), End: sec(n.Key + n.Value.Held))).ToArray(); if (notes.Length < 20) return 0; // nothing to go by
        int Frame(double s) => Math.Clamp((int)(s * _fps), 0, _frames - 4); var usual = Percentile(notes.Select(n => { var c = Frame(n.At); var m = 0f; for (var t = Math.Max(0, c - 2); t < c + 4; t++) m = Math.Max(m, _all[t]); return m; }).ToArray(), 50); var shortest = level switch { 0 => 4, 1 => 2.8, _ => 2 }; var added = 0;
        for (var g = 0; g <= notes.Length; g++)
        {
            double a = g == 0 ? 0 : notes[g - 1].End, b = g < notes.Length ? notes[g].At : Length - .3; if (b - a < shortest) continue; int i = Frame(a + .15), z = Frame(b - .1);
            // Silence at either end does not count, such as the end of the song.
            if (z - i > 20 && _level[i] < _loud - 22) { while (i < z && _level[i] < _loud - 22) i++; a = Math.Max(a, i / _fps - .15); } if (z - i > 20 && _level[z - 1] < _loud - 22) { while (z > i && _level[z - 1] < _loud - 22) z--; b = Math.Min(b, z / _fps + .1); } if (z - i < 20 || b - a < (g == notes.Length ? 8 : shortest)) continue; // people rarely chart what still rings and crackles after the last note
            var there = _level[i..z]; if (Percentile(there, 50) < _loud - 17.5 || there.Count(e => e > _loud - 22) < .7 * there.Length) continue; // no guitar
            if (Again(made, res, sec, a, b) is var copied && copied > 0) { added += copied; continue; }
            var hits = 0; for (var t = i + 2; t < z - 2; t++) { if (_all[t] <= .5 * usual) continue; var top = true; for (var k = Math.Max(i, t - 4); top && k < Math.Min(z, t + 5); k++) top = _all[k] <= _all[t]; if (top) hits++; } if (hits < (level == 0 ? 1.2 : 2) * (b - a)) continue; // it only rings
            // Of all 16ths, the surest ones that leave room for each other, and rather those on the half beats. Easier levels want fewer.
            const double sure = .37;
            var step = res / 4; var ticks = new List<int>(); for (var t = 0; sec(t) < b - .1; t += step) if (sec(t) > a + (g == 0 ? .02 : .1) && sec(t) * _fps < _frames - 8) ticks.Add(t); if (ticks.Count < 4) continue;
            var at = ticks.Select(t => sec(t)).ToArray(); var p = Starts([.. ticks], at, res);
            // Closer than eight a second it is mostly guessing. If hardly anything is picked between the half beats, people write no more than the half beats, as over a tune that rings.
            var quick = Enumerable.Range(0, p.Length).Where(k => ticks[k] / step % 2 == 1).Select(k => (double)Near(_all, Math.Clamp((int)Math.Round(at[k] * _fps), 1, _frames - 2))).DefaultIfEmpty(0).Average() > usual ? .116 : .2;
            List<int> Pick(double space, double beat)
            {
                var o = new List<int>(); foreach (var k in Enumerable.Range(0, p.Length).Where(k => p[k] > sure).OrderByDescending(k => p[k] + (ticks[k] / step % 2 == 0 ? .15 : 0) + (ticks[k] % res == 0 ? beat : 0))) if (o.TrueForAll(q => Math.Abs(at[q] - at[k]) >= space)) o.Add(k); o.Sort(); return o;
            }
            var keep = Pick(level switch { 0 => .7, 1 => .35, _ => quick }, level < 2 ? .3 : 0); if (keep.Count < Math.Max(4, (level == 0 ? .6 : .8) * (b - a))) continue;
            var starts = keep.Select(k => at[k]).ToArray();
            // A tune is easier to follow note by note, so the easier levels take their frets from all of it.
            var full = level < 2 && Sides != null ? Pick(quick, 0) : keep; var tune = Lanes([.. full.Select(k => at[k])], Chart.Lanes[level]); var lanes = keep.Select(k => tune[full.IndexOf(full.MinBy(q => Math.Abs(q - k)))]).ToArray();
            // Where nothing moves for long it is one chord that rings or is strummed. Nobody wants forty of the same, so that becomes a few long notes.
            var rings = new bool[keep.Count]; for (int k = 0, e; k < keep.Count; k = e)
            {
                for (e = k + 1; e < keep.Count && lanes[e] == lanes[k] && starts[e] - starts[e - 1] < .6; e++) ; if (e - k < 8) continue; var last = starts[k]; rings[k] = true;
                for (var j = k + 1; j < e; j++) if (starts[j] - last > 1.4 && ticks[keep[j]] % (2 * res) == 0) { last = starts[j]; rings[j] = true; } else keep[j] = -1;
            }
            var left = Enumerable.Range(0, keep.Count).Where(k => keep[k] >= 0).ToArray(); (keep, starts, lanes, rings) = ([.. left.Select(k => keep[k])], [.. left.Select(k => starts[k])], [.. left.Select(k => lanes[k])], [.. left.Select(k => rings[k])]);
            for (var k = 0; k < keep.Count; k++)
            {
                var next = k + 1 < keep.Count ? starts[k + 1] : b; var held = 0; if (next - starts[k] > .45) { int f = Frame(starts[k] + .06), last = Frame(next - .1), e = f; while (e < last && (rings[k] || _level[e] > _level[f] - 12)) e++; var until = e / _fps; if (until - starts[k] > .35) while (ticks[keep[k]] + held + step / 2 is var t && sec(t) < until) held += step / 2; }
                made[ticks[keep[k]]] = new(1 << lanes[k], 0, held); added++;
            }
        }
        return added;
    }
    /// <summary>
    /// A riff usually comes back, often louder and clearer than where nobody dared to write it. Finds where else the song sounds like the empty stretch and writes the same notes here, as people do.
    /// Returns how many, or none if nothing is alike enough or there is nothing to copy there.
    /// </summary>
    int Again(SortedDictionary<int, Solos.Mark> made, int res, Func<double, double> sec, double a, double b)
    {
        if ((_tones ??= Tones()) is not { } x) return 0; const double fps = 22050 / 256.0 / Every; int Frame(double s) => Math.Clamp((int)(s * fps), 0, x.Length - 1); var step = res / 4; int Tick(double s) { var t = 0; while (sec(t + step) <= s) t += step; return s - sec(t) < sec(t + step) - s ? t : t + step; }
        // Noise at one end can hide it, such as a run-up to the drums, so each two thirds are also tried alone.
        foreach (var (p, q) in new[] { (a, b), (a, a + .65 * (b - a)), (b - .65 * (b - a), b) })
        {
            int i = Frame(p), n = Frame(q) - i, near = (int)(1.5 * fps); if (n < 2 * fps || x.Length < 4 * n) continue;
            var own = 0d; for (var t = 0; t < n; t++) own += Dot(x[i + t], x[i + t]); var all = x.Select(v => Dot(v, v)).ToArray(); var there = all.Take(n).Sum(); var fit = new double[x.Length - n];
            Parallel.For(0, fit.Length, s => { double m = 0; for (var t = 0; t < n; t++) m += Dot(x[i + t], x[s + t]); fit[s] = m; });
            for (var s = 0; s < fit.Length; s++) { fit[s] /= Math.Sqrt(own * there) + 1e-9; there += all[s + n] - all[s]; if (Math.Abs(s - i) < near) fit[s] = 0; }
            var mean = fit.Average(); var spread = Math.Sqrt(fit.Average(v => (v - mean) * (v - mean))) + 1e-9; var best = fit.Max(); if (!(best > .5 && best > 4 * spread || best > .8)) continue;
            // Of the places alike, the one whose notes go best with what is picked here, and rather whole bars away.
            (double Score, (int At, Solos.Mark Value)[] Notes) choice = (double.MinValue, []); int first = Tick(a), last = Tick(b); var grid = new List<int>(); for (var t = first; t < last; t += step) if (sec(t) * _fps < _frames - 8) grid.Add(t); if (grid.Count < 8) return 0; var starts = Starts([.. grid], [.. grid.Select(t => sec(t))], res); var sure = starts.Sum();
            foreach (var s in Enumerable.Range(1, fit.Length - 2).Where(s => fit[s] > .7 * best && fit[s] >= fit[s - 1] && fit[s] > fit[s + 1]).OrderByDescending(s => fit[s]).Take(8))
            {
                // It has to fall on a beat at both ends, so at the same speed.
                var away = (s - i) / fps; int from = Tick(p), to = Tick(q); if (p + away < 0) continue; var by = (int)Math.Round((Tick(sec(from) + away) - from) / (double)res) * res; if (Math.Abs(sec(from + by) - sec(from) - away) > .08 || Math.Abs(sec(to + by) - sec(to) - away) > .08) continue;
                var notes = made.Where(m => m.Value.Bits != 0 && m.Key - by is var t && t >= first && t <= last && sec(t) >= a && sec(t) < b - .09).Select(m => (At: m.Key - by, m.Value)).ToArray();
                if (notes.Length < Math.Max(4, .6 * (b - a)) || notes.Zip(notes.Skip(1), (u, v) => sec(v.At) - sec(u.At) - (sec(u.At + u.Value.Held) - sec(u.At))).Append(sec(notes[0].At) - a).Append(b - sec(notes[^1].At + notes[^1].Value.Held)).Max() > 2) continue; // as empty there
                var score = fit[s] + 2 * notes.Sum(m => starts[Math.Clamp((m.At - first + step / 2) / step, 0, starts.Length - 1)]) / (notes.Length + sure) + (by % (4 * res) == 0 ? .05 : 0); if (score > choice.Score) choice = (score, notes);
            }
            foreach (var (at, note) in choice.Notes) made[at] = note with { Held = Math.Min(note.Held, Math.Max(0, last - at - step / 2)) }; if (choice.Notes.Length > 0) return choice.Notes.Length;
        }
        return 0;
    }
    const int Every = 4; float[][]? _tones;
    /// <summary>For the whole song, which of the twelve tones stand out against what is usual around there, so that it does not matter how the guitar is recorded.</summary>
    float[][]? Tones()
    {
        if (Sides is not { Sounds: { Length: > 2000 } sounds }) return null; var n = sounds.Length / Every; var x = new float[n][];
        for (var t = 0; t < n; t++) { var v = x[t] = new float[12]; for (var k = 0; k < 88; k++) { var m = 0f; for (var f = 0; f < Every; f++) m += MathF.Sqrt(Math.Max(0, sounds[t * Every + f][k])); v[k % 12] += m / Every; } }
        var wide = (int)(3 * 22050 / 256.0 / Every); var o = new float[n][]; for (var t = 0; t < n; t++) o[t] = new float[12];
        for (var k = 0; k < 12; k++) { double sum = 0; int a = 0, b = 0; for (var t = 0; t < n; t++) { while (b < Math.Min(n, t + wide)) sum += x[b++][k]; while (a < t - wide) sum -= x[a++][k]; o[t][k] = (float)(x[t][k] - sum / (b - a)); } }
        return o;
    }
    static double Dot(float[] a, float[] b) { var s = 0f; for (var i = 0; i < a.Length; i++) s += a[i] * b[i]; return s; }

    /// <summary>Frets for single notes, from what they sound like: they move when the sound does, in the direction it does, and come back to where they were when it does.</summary>
    internal int[] Lanes(double[] at, int top)
    {
        // Without anything at the sides, loudness has to do. That knows less, and a move is worth more there, because its odds are shared between the ways to go and it would lose to staying.
        var beside = Beside(at); var w = Sounds(at, Top); var u = beside?.Heard ?? [.. w.Select(Unit)]; var alike = Alike(u); var worth = beside is null ? .4 : .1; double[] near = [0, 0, -.5, -1.2, -2.5]; var mid = (top - 1) / 2.0 - (top == 5 ? .5 : 0); double Centre(int l) => -.08 * Math.Abs(l - mid);
        var beams = Enumerable.Range(0, top).Select(l => (Score: Centre(l), Way: new[] { l })).ToList();
        for (var i = 1; i < at.Length; i++)
        {
            var gap = at[i] - at[i - 1]; var moves = Math.Clamp(beside?.Moves[i] ?? Logistic(-13.6682 * alike[i].Alike + 6.3253 * alike[i].More + .6837 * Math.Log(Math.Clamp(gap, .03, 1)) + 13.9774), .02, .98); var rises = beside is { } b ? Math.Clamp(b.Rises[i], .05, .95) : Rises(w[i - 1], w[i], u[i - 1], u[i]);
            var like = new List<(int Note, double How)>(); for (var j = Math.Max(0, i - 8); j < i - 1; j++) if (at[i] - at[j] < 2.2 && Dot(u[i], u[j]) is var m && m > .8) like.Add((j, .4 * (m - .8) / .2));
            var next = new List<(double Score, int[] Way)>(beams.Count * top);
            foreach (var (score, way) in beams)
            {
                // After six of the same, every further one costs, so that a long stay breaks up where a change is most likely.
                var stay = 1; while (stay < 6 && stay < i && way[i - 1 - stay] == way[i - 1] && at[i - stay] - at[i - stay - 1] < .6) stay++; var tired = beside != null && stay == 6 ? .3 : 0;
                for (var l = 0; l < top; l++)
                {
                    var d = l - way[^1]; var q = gap >= .6 ? Math.Log(.2) + .4 * near[Math.Abs(d)] : d == 0 ? Math.Log(1 - moves) : worth + Math.Log(moves) + Math.Log(d > 0 ? rises : 1 - rises) + near[Math.Abs(d)]; foreach (var (j, how) in like) q += way[j] == l ? how : -how; if (d == 0) q -= tired;
                    next.Add((score + q + Centre(l), [.. way, l]));
                }
            }
            beams = [.. next.OrderByDescending(n => n.Score).Take(30)];
        }
        return beams[0].Way;
    }

    // ---- frets that follow the sound ----
    /// <summary>Where notes repeat a fret and the sound clearly changes, moves the rest of the repeat to a fret beside it. Whole shapes move, so chords stay chords.</summary>
    public int Follow(double[] at, int[] frets, int top, Func<double, bool> leave)
    {
        if (at.Length < 8) return 0; var w = Sounds(at, Top); var u = w.Select(Unit).ToArray(); var alike = Alike([.. Sounds(at, 60).Select(Unit)]); var moved = 0;
        double[] mean = [.659, .735, .449, -.023, -1.685, .237], spread = [.474, .182, .358, .137, .432, .425], weight = [-.78, -2.09, 2.0, .16, .28, -.54];
        // What is heard at the sides goes by the same rule, and has to be surer still.
        var beside = Beside(at);
        // Only where the chart's own changes of fret already go with changes of sound. In other songs the sound says little, and it would be wrong more often than right.
        var near = Enumerable.Range(1, at.Length - 1).Where(i => at[i] - at[i - 1] < .6).ToArray(); bool Goes(Func<int, double> sound, double least) => Agree([.. near.Select(i => (sound(i), frets[i] != frets[i - 1]))]) >= least;
        var loudness = Goes(i => -alike[i].Alike, .69); if (beside is { } own && !Goes(i => own.Moves[i], .82)) beside = null; if (!loudness && beside is null) return 0;
        for (var i = 1; i < at.Length; i++)
        {
            var gap = at[i] - at[i - 1]; if (frets[i] != frets[i - 1] || gap is >= .6 or < .09 || leave(at[i])) continue;
            double[] x = [0, alike[i].Alike, 0, alike[i].More, Math.Log(gap), BitOperations.PopCount((uint)frets[i]) > 1 ? 1 : 0]; var s = 1.53; for (var k = 0; k < x.Length; k++) s += weight[k] * (x[k] - mean[k]) / spread[k]; if (!(loudness && Logistic(s) > .6 || beside?.Moves[i] > .8)) continue;
            var end = i + 1; while (end < at.Length && frets[end] == frets[i] && at[end] - at[end - 1] < .6) end++; var rises = beside is { } b ? Math.Clamp(b.Rises[i], .05, .95) : Rises(w[i - 1], w[i], u[i - 1], u[i]); var was = frets[i]; var best = 0; var how = double.MinValue;
            foreach (var to in new[] { was << 1, (was & 1) == 0 ? was >> 1 : 0 })
            {
                if (to == 0 || to >= 1 << top || end < at.Length && at[end] - at[end - 1] < .6 && frets[end] == to) continue; // no room, or it would only move the repeat along
                var q = Math.Log(to > was ? rises : 1 - rises); for (var j = Math.Max(0, i - 8); j < i - 1; j++) if (at[i] - at[j] < 2.2 && Dot(u[i], u[j]) is var m && m > .8) q += .4 * (m - .8) / .2 * (frets[j] == to ? 1 : -1); if (q > how) (best, how) = (to, q);
            }
            if (best == 0) continue; for (var k = i; k < end; k++) frets[k] = best; moved++;
        }
        return moved;
    }

    /// <summary>How often a pair picked at random, one that is so and one that is not, is told apart by its value. Half is chance.</summary>
    internal static double Agree((double Value, bool So)[] x)
    {
        int yes = x.Count(v => v.So), no = x.Length - yes; if (yes == 0 || no == 0) return 0; double ranks = 0; var i = 1; foreach (var (_, so) in x.OrderBy(v => v.Value)) { if (so) ranks += i; i++; } return (ranks - yes * (yes + 1.0) / 2) / ((double)yes * no);
    }

    // ---- the beat before the drums come in ----
    /// <summary>
    /// Before the first beat it can hear, the note maker carries the first ones backwards, and those are its least certain. If that runs at another speed than the song,
    /// a quiet beginning lands off the beat. This carries the first steady stretch backwards instead. True if the file was changed.
    /// </summary>
    public static bool MendBeats(string folder)
    {
        try
        {
            if (!Directory.Exists(folder) || new DirectoryInfo(folder).EnumerateFiles("beats.json", SearchOption.AllDirectories).MaxBy(f => f.LastWriteTimeUtc) is not { } file) return false;
            var j = JsonNode.Parse(File.ReadAllText(file.FullName))!.AsObject(); var beats = Mend([.. j["beatTimes"]!.AsArray().Select(b => (double)b!)], (int?)j["nLeadIn"] ?? 0); if (beats is null) return false;
            JsonArray Write(IEnumerable<double> x) => [.. x.Select(b => (JsonNode)Math.Round(b, 4))]; var bars = j["downbeatTimes"] is JsonArray d ? d.Select(b => (double)b!).Select(b => beats.MinBy(x => Math.Abs(x - b))).Distinct().Order().ToArray() : null;
            j["beatTimes"] = Write(beats); if (j.ContainsKey("smoothedBeatTimes")) j["smoothedBeatTimes"] = Write(beats); if (bars != null) j["downbeatTimes"] = Write(bars); j["nLeadIn"] = 0; var part = file.FullName + ".part"; File.WriteAllText(part, j.ToJsonString()); File.Move(part, file.FullName, true); return true;
        }
        catch (Exception e) when (e is IOException or JsonException or InvalidOperationException or FormatException or UnauthorizedAccessException or NullReferenceException) { Store.Log($"Beats: {e.Message}"); return false; }
    }
    /// <summary>Null if the lead-in is short or right.</summary>
    internal static double[]? Mend(double[] beats, int lead)
    {
        if (lead < 4 || beats.Length - lead < 30) return null; var led = (beats[lead] - beats[0]) / lead; var b = beats[lead..]; var every = b.Zip(b.Skip(1), (x, y) => y - x).ToArray(); var from = -1;
        for (var s = 0; from < 0 && s < Math.Min(40, every.Length - 16); s++) { var m = Percentile(every.AsSpan(s, 16), 50); if (every.Skip(s).Take(16).Count(e => Math.Abs(e - m) < .05 * m) > 13) from = s; } if (from < 0) return null;
        var y = b.Skip(from).Take(24).ToArray(); var (beat, first) = Line(Enumerable.Range(0, y.Length).ToArray(), y); var off = y.Select((v, i) => Math.Abs(v - beat * i - first)).ToArray(); var most = 2.5 * Percentile(off, 50) + .004; var good = Enumerable.Range(0, y.Length).Where(i => off[i] < most).ToArray(); (beat, first) = Line(good, [.. good.Select(i => y[i])]);
        if (beat < .2 || Math.Abs(led - beat) < .03 * beat) return null; var before = new List<double>(); for (var t = first - beat; t > -.02; t -= beat) before.Add(Math.Max(0, t)); before.Reverse(); for (var i = 0; i < y.Length; i++) if (!good.Contains(i)) b[from + i] = first + beat * i; return [.. before, .. b[from..]]; // stray ones among the first go to where the rest say they belong
    }
    static (double Slope, double At) Line(int[] x, double[] y) { double mx = x.Average(), my = y.Average(), a = 0, n = 0; for (var i = 0; i < x.Length; i++) { a += (x[i] - mx) * (y[i] - my); n += (x[i] - mx) * (x[i] - mx); } return (a / n, my - a / n * mx); }
}
