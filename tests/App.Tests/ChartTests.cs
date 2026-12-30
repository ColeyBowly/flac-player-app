using System.Diagnostics;
using Faceplate.App;
using Faceplate.Engine;
using Xunit;
using Xunit.Abstractions;

public class ChartTests(ITestOutputHelper log)
{
    static ChartTests() { if (Environment.GetEnvironmentVariable("FACEPLATE_DATA") is null) Environment.SetEnvironmentVariable("FACEPLATE_DATA", Directory.CreateTempSubdirectory("faceplate-tests").FullName); }

    /// <summary>A plucked note at each time and pitch, with a drum on every beat.</summary>
    static float[] Play(double seconds, IEnumerable<(double At, double Hz, double Ring)> notes, IEnumerable<double> drums)
    {
        var pcm = new float[(int)(seconds * Chart.Rate)]; var r = new Random(1); void Add(int i, double v) { if (i < pcm.Length) pcm[i] += (float)v; }
        foreach (var (at, hz, ring) in notes) { var o = (int)(at * Chart.Rate); for (var i = 0; i < ring * 3 * Chart.Rate; i++) { var t = (double)i / Chart.Rate; var e = Math.Min(1, t / .002) * (t < ring ? 1 : Math.Exp(-(t - ring) * 30)); for (var h = 1; h <= 5; h++) Add(o + i, .12 / h * e * Math.Sin(2 * Math.PI * hz * h * t)); } }
        foreach (var at in drums) { var o = (int)(at * Chart.Rate); for (var i = 0; i < 6000; i++) { var t = (double)i / Chart.Rate; Add(o + i, .5 * Math.Exp(-t * 40) * Math.Sin(2 * Math.PI * 70 * t) + .15 * Math.Exp(-t * 200) * (r.NextDouble() - .5)); } }
        return pcm;
    }
    static Chart.Note[] Notes(Chart.Map m, int level) => [.. m.Levels[level]!.Chunk(3).Select(n => new Chart.Note(n[0], (int)n[1] & 31, n[2]))];

    [Theory, InlineData(96), InlineData(128), InlineData(171)] public void Finds_the_beat_and_lands_every_note_on_time(double bpm)
    {
        var beat = 60 / bpm; double[] scale = [220, 262, 330, 440, 523, 440, 330, 262]; var notes = Enumerable.Range(0, (int)(28 / (beat / 2))).Select(i => (At: 1 + i * beat / 2, Hz: scale[i % 8], Ring: .08)).ToArray();
        var m = Chart.Make(Play(30, notes, Enumerable.Range(0, (int)(28 / beat)).Select(i => 1 + i * beat))); var tempo = m.Bpm < bpm * .75 ? m.Bpm * 2 : m.Bpm; Assert.InRange(tempo, bpm * .985, bpm * 1.015); // half time is as good for playing
        var got = Notes(m, 3); var off = notes.Select(n => got.Length == 0 ? 9 : got.Select(g => g.At - n.At).MinBy(Math.Abs)).ToArray(); var mean = off.Where(o => Math.Abs(o) < .05).Average(); log.WriteLine($"{m.Bpm} bpm, {got.Length} of {notes.Length} notes, {mean * 1000:0.0} ms, worst {off.Where(o => Math.Abs(o) < .05).Max(Math.Abs) * 1000:0.0} ms");
        Assert.True(off.Count(o => Math.Abs(o) < .02) > notes.Length * .95); Assert.InRange(mean, -.006, .006); Assert.InRange(got.Length, notes.Length * .95, notes.Length * 1.05);
        var beats = m.Beats.Where(b => b is > 2 and < 28).ToArray(); Assert.All(beats, b => { var u = (b - 1) / beat; Assert.InRange(Math.Abs(u - Math.Round(u)) * beat, 0, .02); });
    }
    [Fact] public void The_calibration_clicks_are_where_the_screen_expects_them()
    {
        var b = File.ReadAllBytes(Chart.Ticks()); var x = Enumerable.Range(0, (b.Length - 44) / 4).Select(i => Math.Abs((int)BitConverter.ToInt16(b, 44 + i * 4))).ToArray(); var at = new List<double>();
        for (var i = 0; i < x.Length; i++) if (x[i] > 2000) { at.Add((double)i / Chart.Rate); i += Chart.Rate / 4; }
        Assert.Equal(60, x.Length / Chart.Rate); Assert.InRange(at.Count, 70, 80); for (var k = 0; k < at.Count; k++) Assert.InRange(at[k] - (Chart.TickStart + k * Chart.TickEvery), 0, .001);
    }
    [Fact] public void Follows_the_tune_and_the_level()
    {
        double[] scale = [165, 220, 330, 440, 587, 784]; var notes = Enumerable.Range(0, 100).Select(i => (At: 1 + i * .25, Hz: scale[i % 6], Ring: .1)).ToArray(); var m = Chart.Make(Play(28, notes, Enumerable.Range(0, 50).Select(i => 1 + i * .5)));
        var up = 0; var all = 0; var x = Notes(m, 3); int Lane(int bits) => System.Numerics.BitOperations.TrailingZeroCount(bits); for (var i = 1; i < x.Length; i++) { var k = (int)Math.Round((x[i].At - 1) / .25) % 6; if (k == 0) continue; all++; if (Lane(x[i].Lanes) >= Lane(x[i - 1].Lanes)) up++; }
        Assert.True(up > all * .85, $"{up} of {all} rising notes rise"); var counts = Enumerable.Range(0, 4).Select(l => Notes(m, l).Length).ToArray(); log.WriteLine(string.Join(" ", counts)); Assert.True(counts[0] < counts[1] && counts[1] <= counts[2] && counts[2] <= counts[3]);
        for (var l = 0; l < 4; l++) Assert.All(Notes(m, l), n => { Assert.InRange(n.Lanes, 1, (1 << Chart.Lanes[l]) - 1); Assert.InRange(System.Numerics.BitOperations.PopCount((uint)n.Lanes), 1, 2); });
    }
    [Fact] public void A_riff_is_charted_the_same_way_every_time()
    {
        // Two bars that take turns, with small slips in timing as a person makes them.
        const double beat = .5; double[][] riffs = [[82, 82, 165, 82, 196, 82, 165, 147], [220, 0, 220, 262, 0, 262, 294, 0]]; var r = new Random(5); var notes = new List<(double, double, double)>();
        for (var b = 0; b < 16; b++) for (var i = 0; i < 8; i++) if (riffs[b / 2 % 2][i] is > 0 and var hz) notes.Add((1 + b * 2 + i * .25 + (r.NextDouble() - .5) * .012, hz, .1));
        var m = Chart.Make(Play(35, notes, Enumerable.Range(0, 64).SelectMany(i => Enumerable.Repeat(1 + i * beat, i % 4 == 0 ? 3 : 1))), Chart.Part.Guitar);
        for (var level = 0; level < 4; level++)
        {
            string Bar(int b) => string.Join(" ", Notes(m, level).Where(n => n.At > 1 + b * 2 - .06 && n.At < 3 + b * 2 - .06).Select(n => $"{Math.Round((n.At - 1 - b * 2) / .125)}:{n.Lanes}")); var bars = Enumerable.Range(1, 14).Select(b => (Kind: b / 2 % 2, Is: Bar(b))).ToArray(); log.WriteLine($"level {level}: {bars[1].Is} | {bars[3].Is}");
            foreach (var kind in bars.GroupBy(b => b.Kind)) Assert.True(kind.GroupBy(b => b.Is).Max(g => g.Count()) >= kind.Count() - 1, $"level {level}: " + string.Join(" | ", kind.Select(b => b.Is)));
        }
        // The low string stays on one fret while the tune moves above it.
        var low = Notes(m, 3).Where(n => (n.At - 1) % 8 < 3.9 && (int)Math.Round((n.At - 1) % 2 / .25) is 0 or 1 or 3 or 5).Select(n => n.Lanes).GroupBy(l => l).ToArray(); Assert.True(low.Max(g => g.Count()) > low.Sum(g => g.Count()) * .8);
    }
    [Fact] public void No_level_asks_for_more_than_hands_can_do()
    {
        var r = new Random(9); var m = Chart.Make(Play(40, Enumerable.Range(0, 420).Select(i => (1 + i * .09, 110 * Math.Pow(2, r.Next(25) / 12d), .05)), Enumerable.Range(0, 80).Select(i => 1 + i * .45)), Chart.Part.Guitar);
        foreach (var (level, gap, most) in new[] { (0, .5, 2d), (1, .27, 3.6), (2, .15, 6.2), (3, .07, 9.5) }) { var n = Notes(m, level); for (var i = 1; i < n.Length; i++) Assert.True(n[i].At - n[i - 1].At > gap, $"level {level}: {n[i].At - n[i - 1].At:0.000} s apart"); var busy = Enumerable.Range(0, 38).Max(t => n.Count(x => x.At >= t && x.At < t + 2)) / 2d; log.WriteLine($"level {level}: busiest {busy}/s"); Assert.True(busy <= most); }
    }
    [Fact] public void Long_notes_are_held() { var m = Chart.Make(Play(26, Enumerable.Range(0, 12).Select(i => (1 + i * 2d, i % 2 == 0 ? 330d : 440d, 1.5)), [])); var held = Notes(m, 2).Count(n => n.Held is > 1 and < 1.9); Assert.InRange(held, 9, 13); }
    [Fact] public void Copes_with_silence_and_scraps() { Assert.All(Chart.Make(new float[Chart.Rate * 20]).Levels, l => Assert.Empty(l!)); Assert.All(Chart.Make(new float[500]).Levels, l => Assert.Empty(l!)); Assert.ThrowsAny<OperationCanceledException>(() => Chart.Make(new float[Chart.Rate * 20], stop: new CancellationToken(true))); }

    [Fact] public void Tells_the_drums_apart()
    {
        var pcm = new float[Chart.Rate * 34]; var r = new Random(2); var beat = .5; var want = new List<(double At, int Drum)>();
        void Hit(double at, Func<double, double> f, double len) { var o = (int)(at * Chart.Rate); for (var i = 0; i < len * Chart.Rate; i++) pcm[o + i] += (float)f((double)i / Chart.Rate); } double was = 0; double Noise() { var x = r.NextDouble() - .5; var y = x - was; was = x; return y; } // rising noise, all top
        for (var i = 0; i < 60; i++) { var at = 1 + i * beat; if (i % 2 == 0) { Hit(at, t => .7 * Math.Exp(-t * 22) * Math.Sin(2 * Math.PI * (50 * t + 1.2 * (1 - Math.Exp(-t * 60)))), .25); want.Add((at, 1)); } else { Hit(at, t => .4 * Math.Exp(-t * 25) * Math.Sin(2 * Math.PI * 200 * t) + .5 * Math.Exp(-t * 22) * (r.NextDouble() - .5), .25); want.Add((at, 2)); } Hit(at + beat / 2, t => .25 * Math.Exp(-t * 70) * Noise(), .1); want.Add((at + beat / 2, 8)); }
        var x = Notes(Chart.Make(pcm, Chart.Part.Drums), 3); foreach (var d in new[] { 1, 2, 8 }) { var all = want.Where(w => w.Drum == d).ToArray(); var right = all.Count(w => x.Any(n => Math.Abs(n.At - w.At) < .025 && (n.Lanes & d) != 0)); var wrong = x.Count(n => (n.Lanes & d) != 0 && !all.Any(w => Math.Abs(n.At - w.At) < .025)); log.WriteLine($"{d}: {right} of {all.Length}, {wrong} wrong"); Assert.True(right > all.Length * .9 && wrong < all.Length * .1); }
    }
    [Fact] public void Quick_runs_can_be_hammered_and_slow_ones_not()
    {
        double[] scale = [220, 277, 330, 440, 554, 440, 330, 277]; int[] Slurs(double step, Chart.Part p) { var m = Chart.Make(Play(24, Enumerable.Range(0, (int)(20 / step)).Select(i => (1 + i * step, scale[i % 8], step * .5)), Enumerable.Range(0, 40).Select(i => 1 + i * .5)), p); return [m.Levels[3]!.Chunk(3).Count(n => ((int)n[1] & Chart.Slur) != 0), m.Levels[3]!.Length / 3]; }
        var quick = Slurs(.125, Chart.Part.Everything); var slow = Slurs(.5, Chart.Part.Everything); log.WriteLine($"{quick[0]} of {quick[1]} quick, {slow[0]} of {slow[1]} slow"); Assert.True(quick[0] > quick[1] * .4); Assert.Equal(0, slow[0]); Assert.Equal(0, Slurs(.125, Chart.Part.Drums)[0]);
    }

    /// <summary>Set FACEPLATE_CHART_PARTS to a folder of parts written by StemsTests, as 32-bit mono, to write each instrument's map next to them.</summary>
    [Fact] public void RealParts()
    {
        if (Environment.GetEnvironmentVariable("FACEPLATE_CHART_PARTS") is not { Length: > 0 } dir) return; float[] Load(string f) => System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(File.ReadAllBytes(f)).ToArray();
        var lines = new System.Collections.Concurrent.ConcurrentDictionary<int, string>(); Parallel.For(0, Directory.GetFiles(dir, "s*-bass.raw").Length, new ParallelOptions { MaxDegreeOfParallelism = 4 }, i =>
        {
            var said = new List<string>(); var parts = Stems.Names.Select(n => Load($"{dir}/s{i}-{n}.raw")).ToArray(); var mix = new float[parts[0].Length]; for (var k = 0; k < mix.Length; k++) mix[k] = parts.Sum(p => p[k]); var w = Stopwatch.StartNew(); var beat = Chart.Beat.Find(mix);
            foreach (var (p, song) in new[] { (Chart.Part.Everything, mix), (Chart.Part.Guitar, parts[3]), (Chart.Part.Bass, parts[2]), (Chart.Part.Drums, parts[1]), (Chart.Part.Vocals, parts[0]) })
            {
                var m = Chart.Make(song, p, beat); File.WriteAllText($"{dir}/m{i}-{p}.json", System.Text.Json.JsonSerializer.Serialize(m)); var frames = song.Length / Chart.Hop + 1; var hits = Chart.Hits(song, p, Chart.Listen(song, frames, beat.Loudness * .25, default), frames, (double)song.Length / Chart.Rate); if (hits.Count == 0) continue;
                // How many notes have a sound under them, and how many of the strongest sounds have a note.
                var at = hits.Select(h => h.At).ToArray(); double Near(double[] x, double t) { var k = Array.BinarySearch(x, t); if (k < 0) k = ~k; return Math.Min(k < x.Length ? x[k] - t : 9, k > 0 ? t - x[k - 1] : 9); } var strong = hits.OrderByDescending(h => h.Strength).Take(hits.Count / 4).ToArray();
                said.Add($"song {i} {p}: " + string.Join("  ", Enumerable.Range(0, 4).Select(l => { var n = Notes(m, l).Select(x => x.At).ToArray(); return n.Length == 0 ? "none" : $"{n.Count(t => Near(at, t) < .045) * 100 / n.Length}% real, {strong.Count(h => Near(n, h.At) < .06) * 100 / Math.Max(1, strong.Length)}% of strong"; })));
            }
            said.Add($"song {i}: {beat.Bpm} bpm, {w.ElapsedMilliseconds} ms"); lines[i] = string.Join("\n", said);
        }); foreach (var l in lines.OrderBy(l => l.Key)) log.WriteLine(l.Value);
    }

    /// <summary>Set FACEPLATE_CHART_SONGS to a text list of songs to print how well each map sits on its music.</summary>
    [Fact] public void RealSongs()
    {
        if (Environment.GetEnvironmentVariable("FACEPLATE_CHART_SONGS") is not { Length: > 0 } list) return; var i = 0;
        foreach (var p in File.ReadAllLines(list))
        {
            var pcm = Chart.Mono(new AudioFiles().Stereo(p, Chart.Rate, default)); var w = Stopwatch.StartNew(); var m = Chart.Make(pcm); var ms = w.ElapsedMilliseconds; var len = (double)pcm.Length / Chart.Rate; var x = Notes(m, 3); var on = 0; foreach (var n in x) { var j = Array.FindLastIndex(m.Beats, b => b <= n.At + .03); if (j < 0 || j + 1 >= m.Beats.Length) continue; var u = (n.At - m.Beats[j]) / (m.Beats[j + 1] - m.Beats[j]) * 4; if (Math.Abs(u - Math.Round(u)) < .12) on++; }
            var gaps = m.Beats.Zip(m.Beats.Skip(1), (a, b) => b - a).Order().ToArray(); log.WriteLine($"{Path.GetFileNameWithoutExtension(p)}: {ms} ms, {m.Bpm} bpm (beats {60 / gaps[gaps.Length / 20]:0.0} to {60 / gaps[gaps.Length / 2]:0.0} to {60 / gaps[^(gaps.Length / 20 + 1)]:0.0}), {on * 100 / Math.Max(1, x.Length)}% on the grid by chance 24%");
            for (var l = 0; l < 4; l++) { var n = Notes(m, l); log.WriteLine($"   {n.Length} notes, {n.Length / len:0.0}/s, lanes {string.Join("/", Enumerable.Range(0, Chart.Lanes[l]).Select(k => n.Count(a => (a.Lanes >> k & 1) == 1)))}, pairs {n.Count(a => (a.Lanes & (a.Lanes - 1)) != 0)}, held {n.Count(a => a.Held > 0)}"); }
            File.WriteAllText(Path.Combine(Path.GetDirectoryName(list)!, $"chart{i++}.json"), System.Text.Json.JsonSerializer.Serialize(m));
        }
    }
}
