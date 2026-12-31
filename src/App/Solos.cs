using System.Numerics;
using Microsoft.ML.OnnxRuntime;

namespace Faceplate.App;

/// <summary>
/// Guitar solos need more care than the rest of a song. The networks that write the notes hear when a solo's notes come, but wander off its melody
/// and change speed in the middle of a run. So a solo is written twice more carefully: its rhythm is settled between two drafts, preferring a run that
/// keeps going evenly, and its frets follow the melody that Basic Pitch (Spotify, Apache-2.0) hears. Weighed against solos charted by people.
/// </summary>
sealed class Solos(string models) : IDisposable
{
    /// <summary>What is written at one tick of a chart: frets, whether it is tapped, and how long it is held.</summary>
    public readonly record struct Mark(int Bits, int Marks, int Held);
    /// <summary>For every frame, how surely each key of a piano starts and sounds. <paramref name="From"/> is the time of the first frame.</summary>
    public sealed record Heard(double From, float[][] Starts, float[][] Sounds);

    // ---- listening ----
    const int Rate = 22050, Hop = 256, Length = 43844, Frames = 172, Spare = 30, Keys = 88; const double Fps = (double)Rate / Hop;
    InferenceSession? _net; readonly Lock _gate = new(); string Net => Path.Combine(models, "pitch", "nmp.onnx");
    public bool Ready => File.Exists(Net);
    public void Dispose() { lock (_gate) { _net?.Dispose(); _net = null; } }

    /// <summary>Finds the pitches in a stretch of a song. <paramref name="pcm"/> is the whole song in stereo.</summary>
    public Heard Hear(float[] pcm, int rate, double from, double to, CancellationToken stop)
    {
        from = Math.Max(0, from); var a = Math.Min(pcm.Length / 2, (int)(from * rate)); var b = Math.Clamp((int)(to * rate), a, pcm.Length / 2); var x = Chart.Mono(NoteMaker.Resample(pcm[(a * 2)..(b * 2)], rate, Rate));
        return Hear(x, (double)a / rate, stop);
    }
    /// <summary>
    /// The same for a whole song, but only what differs between left and right. Rock guitars are recorded wide, while the voice, bass and drums are in the middle and vanish.
    /// Null if the song is as good as mono.
    /// </summary>
    public Heard? Sides(float[] pcm, int rate, CancellationToken stop)
    {
        var s = NoteMaker.Resample(pcm, rate, Rate); var x = new float[s.Length / 2]; double wide = 0, all = 0;
        for (var i = 0; i < x.Length; i++) { float l = s[i * 2], r = s[i * 2 + 1]; x[i] = (l - r) * .5f; wide += x[i] * x[i]; all += l * l + r * r; }
        return wide > .002 * all ? Hear(x, 0, stop) : null;
    }
    Heard Hear(float[] x, double from, CancellationToken stop)
    {
        int lead = Spare / 2 * Hop, step = Length - Spare * Hop, n = x.Length / Hop + Frames; var starts = new float[n][]; var sounds = new float[n][]; for (var i = 0; i < n; i++) { starts[i] = new float[Keys]; sounds[i] = new float[Keys]; }
        lock (_gate)
        {
            _net ??= Load(Net); using var opt = new RunOptions(); var part = new float[Length];
            for (var at = 0; at < x.Length + lead; at += step)
            {
                stop.ThrowIfCancellationRequested(); for (var i = 0; i < Length; i++) { var k = at + i - lead; part[i] = k >= 0 && k < x.Length ? x[k] : 0; }
                using var input = OrtValue.CreateTensorValueFromMemory(part, [1, Length, 1]); using var got = _net.Run(opt, [_net.InputNames[0]], [input], ["StatefulPartitionedCall:2", "StatefulPartitionedCall:1"]);
                // A window does not begin on a whole frame, so each is put where its own time says.
                var first = (int)Math.Round((double)at / Hop); var s = got[0].GetTensorDataAsSpan<float>(); var h = got[1].GetTensorDataAsSpan<float>();
                for (var f = 0; f < Frames - Spare && first + f < n; f++) { var o = (f + Spare / 2) * Keys; s.Slice(o, Keys).CopyTo(starts[first + f]); h.Slice(o, Keys).CopyTo(sounds[first + f]); }
            }
        }
        return new(from, starts, sounds);
    }
    static InferenceSession Load(string path) { using var o = new SessionOptions { IntraOpNumThreads = 2, InterOpNumThreads = 1 }; o.AddSessionConfigEntry("session.intra_op.allow_spinning", "0"); return new(path, o); }

    const int Low = 57, High = 98, Notes = High - Low;
    /// <summary>For each note after the first, how likely the melody fell, stayed or rose to get there. Every path through the pitches counts, by how well it was heard.</summary>
    public static double[][] Melody(double[] t, Heard h)
    {
        const double sure = 15; int n = t.Length; var fit = new double[n][];
        for (var i = 0; i < n; i++)
        {
            var e = Math.Min(t[i] + .25, i + 1 < n ? t[i + 1] : t[i] + .25); int j = (int)Math.Round((t[i] - h.From) * Fps), q = Math.Max(j + 4, (int)((e - h.From) * Fps) + 1); var v = new double[Notes]; float[] At(float[][] x, int f) => x[Math.Clamp(f, 0, x.Length - 1)];
            for (var k = 0; k < Notes; k++) { double hit = 0, ring = 0; for (var f = j - 1; f < j + 4; f++) hit = Math.Max(hit, At(h.Starts, f)[k + Low - 21]); for (var f = j + 1; f < q; f++) ring += At(h.Sounds, f)[k + Low - 21]; v[k] = hit + ring / (q - j - 1); }
            var top = v.Max(); for (var k = 0; k < Notes; k++) v[k] = Math.Exp(sure * (v[k] - top)); fit[i] = v;
        }
        // Small steps are free and leaps cost a little. In a quick run, playing the same note again does too.
        double[] Moves(bool quick) => [.. Enumerable.Range(0, Notes).Select(d => Math.Exp(sure * (-.06 * Math.Min(Math.Max(0, d - 4), 14) - (quick && d == 0 ? .25 : 0))))]; double[] calm = Moves(false), fast = Moves(true), free = [.. Enumerable.Repeat(1d, Notes)];
        double[] Cost(int i) => t[i] - t[i - 1] is var g && g < .13 ? fast : g < .6 ? calm : free; static void Even(double[] v) { var s = v.Sum() + 1e-300; for (var k = 0; k < v.Length; k++) v[k] /= s; }
        var ahead = new double[n][]; ahead[0] = [.. fit[0]]; Even(ahead[0]);
        for (var i = 1; i < n; i++) { var c = Cost(i); var v = new double[Notes]; for (var k = 0; k < Notes; k++) { double s = 0; for (var p = 0; p < Notes; p++) s += ahead[i - 1][p] * c[Math.Abs(k - p)]; v[k] = s * fit[i][k]; } Even(v); ahead[i] = v; }
        var o = new double[n][]; var after = Enumerable.Repeat(1d, Notes).ToArray();
        for (var i = n - 1; i > 0; i--)
        {
            var c = Cost(i); var way = new double[3]; var back = new double[Notes];
            for (var p = 0; p < Notes; p++) for (var k = 0; k < Notes; k++) { var v = c[Math.Abs(k - p)] * fit[i][k] * after[k]; back[p] += v; way[Math.Sign(k - p) + 1] += ahead[i - 1][p] * v; }
            Even(way); Even(back); o[i] = way; after = back;
        }
        o[0] = [1 / 3d, 1 / 3d, 1 / 3d]; return o;
    }

    // ---- when the notes come ----
    static double Alike(int[] a, int[] b, int near)
    {
        if (a.Length == 0 || b.Length == 0) return a.Length == b.Length ? 1 : 0; var used = new bool[b.Length]; var hits = 0;
        foreach (var x in a) for (var j = 0; j < b.Length; j++) if (!used[j] && Math.Abs(x - b[j]) <= near) { used[j] = true; hits++; break; }
        return 2d * hits / (a.Length + b.Length);
    }
    /// <summary>
    /// Settles the rhythm half a beat at a time, from what the drafts wrote there and from every even spacing. The first draft counts most.
    /// Keeping one spacing going is worth something, and nothing may come quicker than <paramref name="quickest"/> seconds apart.
    /// </summary>
    public static int[] Steady(int[][] drafts, int from, int to, int res, Func<double, double> sec, double quickest)
    {
        int h = res / 2, count = (to - from + h - 1) / h; if (count <= 0) return []; var options = new List<(int[] At, double Worth)>[count]; var pace = new double[count];
        for (var i = 0; i < count; i++)
        {
            var t0 = from + i * h; pace[i] = (sec(t0 + h) - sec(t0)) / h; var here = drafts.Select(d => d.Where(t => t >= t0 && t < t0 + h).Select(t => t - t0).ToArray()).ToArray();
            var all = here.Concat(new[] { h / 4, h / 3, h / 2, 2 * h / 3, h }.Select(e => { var p = ((-t0 % e) + e) % e; return Enumerable.Range(0, h).Where(x => x >= p && (x - p) % e == 0).ToArray(); })).DistinctBy(x => string.Join(',', x));
            var fine = all.Where(x => !x.Zip(x.Skip(1), (a, b) => (b - a) * pace[i] < quickest).Any(bad => bad)).Select(x => (x, here.Average(d => Alike(x, d, h / 10)) + .5 * Alike(x, here[0], h / 10))).ToList(); options[i] = fine.Count > 0 ? fine : [([], 0)];
        }
        double Join(int[] x, int[] y, double pace)
        {
            if (x.Length == 0 || y.Length == 0) return 0; var g = h - x[^1] + y[0]; if (g * pace < quickest) return -9; int a = x.Length > 1 ? x[^1] - x[^2] : 0, b = y.Length > 1 ? y[1] - y[0] : 0; bool Same(int v) => Math.Abs(v - g) <= h / 24;
            return a > 0 && b > 0 ? Same(a) && Same(b) ? .35 : 0 : a + b > 0 && Same(a + b) ? .175 : 0;
        }
        var worth = options[0].Select(o => o.Worth).ToArray(); var came = new int[count][];
        for (var i = 1; i < count; i++)
        {
            var next = new double[options[i].Count]; came[i] = new int[next.Length];
            for (var k = 0; k < next.Length; k++) { var best = double.MinValue; for (var j = 0; j < worth.Length; j++) if (worth[j] + Join(options[i - 1][j].At, options[i][k].At, pace[i]) is var v && v > best) { best = v; came[i][k] = j; } next[k] = best + options[i][k].Worth; }
            worth = next;
        }
        var pick = Array.IndexOf(worth, worth.Max()); var o = new List<int>(); for (var i = count - 1; i >= 0; i--) { var t0 = from + i * h; o.AddRange(options[i][pick].At.Reverse().Select(p => t0 + p)); if (i > 0) pick = came[i][pick]; }
        o.Reverse(); return [.. o];
    }

    // ---- where they are played ----
    /// <summary>
    /// Chooses the frets of a whole solo at once. They go the way the melody was heard to go and the way the drafts went, stay near where the drafts had them,
    /// and move like a hand does: to a fret nearby, seldom the same one twice in a quick run, and not turning back at every note.
    /// </summary>
    public static int[] Frets(int[] at, double[] t, IReadOnlyDictionary<int, Mark>[] drafts, double[][]? melody)
    {
        const int wide = 5; int n = at.Length; if (n == 0) return []; static int Fret(int bits) => Math.Max(0, 31 - BitOperations.LeadingZeroCount((uint)((bits & 31) | 1)));
        double[] near = [0, 0, -.5, -1.2, -2.5]; var worth = new double[wide, 3]; var came = new (int, int)[n, wide, 3];
        double Pull(int i, int f) => drafts.Sum(d => d.TryGetValue(at[i], out var m) && Fret(m.Bits) == f ? .5 / drafts.Length : 0); for (var f = 0; f < wide; f++) for (var d = 0; d < 3; d++) worth[f, d] = d == 1 ? Pull(0, f) : -1e9;
        for (var i = 1; i < n; i++)
        {
            var gap = t[i] - t[i - 1]; var quick = gap < .16 ? 1 : gap < .3 ? .6 : .25; var way = new double[3]; Array.Fill(way, .04 * drafts.Length);
            foreach (var d in drafts) if (d.TryGetValue(at[i], out var m) && d.TryGetValue(at[i - 1], out var w)) way[Math.Sign(Fret(m.Bits) - Fret(w.Bits)) + 1]++;
            var sum = way.Sum(); for (var k = 0; k < 3; k++) way[k] = Math.Log(way[k] / sum) + (melody is null ? 0 : 1.5 * Math.Log(melody[i][k] + .05)); var next = new double[wide, 3]; for (var f = 0; f < wide; f++) for (var d = 0; d < 3; d++) next[f, d] = -1e9;
            for (var f = 0; f < wide; f++) for (var d = 0; d < 3; d++) for (var to = 0; to < wide; to++)
            {
                var s = Math.Sign(to - f) + 1; var v = worth[f, d]; if (v < -1e8) continue;
                if (gap < .6) v += way[s] + .6 * quick * (to == f ? -1.6 : near[Math.Abs(to - f)] - (d != 1 && s == 2 - d && f is > 0 and < wide - 1 ? .35 : 0)); v += Pull(i, to); if (v > next[to, s]) { next[to, s] = v; came[i, to, s] = (f, d); }
            }
            worth = next;
        }
        int x = 0, y = 1; for (var f = 0; f < wide; f++) for (var d = 0; d < 3; d++) if (worth[f, d] > worth[x, y]) (x, y) = (f, d);
        var o = new int[n]; for (var i = n - 1; i >= 0; i--) { o[i] = x; if (i > 0) (x, y) = came[i, x, y]; } return o;
    }

    /// <summary>Rewrites one solo in place, between two ticks. <paramref name="second"/> is a surer draft of the same bars, if there is one.</summary>
    public static void Shape(SortedDictionary<int, Mark> notes, IReadOnlyDictionary<int, Mark>? second, int from, int to, int res, Func<double, double> sec, double quickest, Heard? heard)
    {
        Dictionary<int, Mark> Part(IEnumerable<KeyValuePair<int, Mark>> all) => all.Where(n => n.Key >= from && n.Key < to && n.Value.Bits != 0).ToDictionary(); var first = Part(notes); if (first.Count < 8) return;
        IReadOnlyDictionary<int, Mark>[] drafts = second != null && Part(second) is { } s && s.Count > first.Count / 3 ? [s, first] : [first]; var h = res / 2; int lo = from / h * h, hi = (to + h - 1) / h * h;
        var at = Steady([.. drafts.Select(d => d.Keys.Order().ToArray())], lo, hi, res, sec, quickest).Where(t => t >= from && t < to).ToArray(); if (at.Length < 8) return;
        var t = at.Select(x => sec(x)).ToArray(); var frets = Frets(at, t, drafts, heard is null ? null : Melody(t, heard)); foreach (var k in first.Keys) notes.Remove(k);
        for (var i = 0; i < at.Length; i++)
        {
            var from2 = drafts.Select(d => d.GetValueOrDefault(at[i])).Where(m => m.Bits != 0).ToArray(); var chord = from2.Length == drafts.Length && from2.All(m => BitOperations.PopCount((uint)(m.Bits & 31)) > 1);
            notes[at[i]] = new(chord ? from2[0].Bits : 1 << frets[i], from2.Length > 0 ? from2[0].Marks & 16 : 0, from2.Length > 0 ? from2[0].Held : 0);
        }
    }
}
