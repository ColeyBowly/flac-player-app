using System.Numerics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Faceplate.Engine;

namespace Faceplate.App;

/// <summary>Turns a song into notes to play along to: finds every struck note, the beat under them, and how high each one sits.</summary>
sealed class Chart(IAudioFiles files)
{
    /// <summary>One note: seconds, lanes as bits, seconds held (0 for a tap).</summary>
    public readonly record struct Note(double At, int Lanes, double Held);
    /// <summary>Levels run from easy to expert. Each is time, lanes, hold, time, lanes, hold and so on.</summary>
    public sealed record Map(double Bpm, double[] Beats, int Bar, double[][] Levels);
    public const int Rate = 44100, Size = 2048, Hop = 441, Longest = 15 * 60; const double Step = (double)Hop / Rate; const int Version = 1;
    public static readonly int[] Lanes = [3, 4, 5, 5];
    readonly SemaphoreSlim _one = new(1, 1);

    public async Task<string> Json(Track t, CancellationToken stop)
    {
        if (t.Dur > Longest) throw new InvalidOperationException("The game works with songs up to 15 minutes long.");
        var file = Path.Combine(Store.CacheDir("charts"), Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{Version}|{t.Path}|{t.Size}|{t.Modified}")))[..24] + ".json");
        await _one.WaitAsync(stop);
        try
        {
            if (File.Exists(file)) return await File.ReadAllTextAsync(file, stop);
            var json = await Task.Run(() => JsonSerializer.Serialize(Make(files.Stereo(t.Path, Rate, stop), stop), Store.Json), stop);
            await File.WriteAllTextAsync(file, json, stop); return json;
        }
        finally { _one.Release(); }
    }

    // ---- listening ----
    const int Bands = 84; // not quite ten to the octave, from 40 Hz to 16 kHz
    static readonly (int From, float[] Weight)[] Filters = Triangles();
    static (int, float[])[] Triangles()
    {
        var all = new (int, float[])[Bands]; double Hz(double b) => 40 * Math.Pow(2, b / 9.6);
        for (var b = 0; b < Bands; b++)
        {
            double lo = Hz(b - 1) * Size / Rate, mid = Hz(b) * Size / Rate, hi = Math.Max(mid + 1, Hz(b + 1) * Size / Rate); lo = Math.Min(lo, mid - 1); int from = Math.Max(1, (int)Math.Ceiling(lo)), to = Math.Min(Size / 2 - 1, (int)hi);
            var w = new float[Math.Max(1, to - from + 1)]; float sum = 0; for (var i = 0; i < w.Length; i++) { var k = from + i; w[i] = (float)Math.Max(0, k <= mid ? (k - lo) / (mid - lo) : (hi - k) / (hi - mid)); sum += w[i]; }
            if (sum <= 0) { w[0] = 1; sum = 1; } for (var i = 0; i < w.Length; i++) w[i] /= sum; all[b] = (from, w);
        }
        return all;
    }
    static readonly float[] Window = [.. Enumerable.Range(0, Size).Select(i => .5f - .5f * MathF.Cos(2 * MathF.PI * i / Size))];

    /// <summary>Loudness of every band for every hundredth of a second, on a log scale. Frame f is centred on f hundredths.</summary>
    static float[] Listen(float[] pcm, int frames, CancellationToken stop)
    {
        double power = 0; foreach (var v in pcm) power += v * v; var scale = (float)(1 / Math.Max(1e-4, Math.Sqrt(power / Math.Max(1, pcm.Length)))); var o = new float[frames * Bands]; int n = pcm.Length / 2;
        // Never every core: music is usually playing.
        Parallel.For(0, (frames + 1) / 2, new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, Math.Min(4, Environment.ProcessorCount / 2)), CancellationToken = stop }, () => new Complex[Size], (pair, _, z) =>
        {
            // Two moments share one transform, as its real and imaginary halves.
            float At(int f, int i) { var p = f * Hop - Size / 2 + i; return p >= 0 && p < n ? (pcm[p * 2] + pcm[p * 2 + 1]) * .5f : 0; }
            int a = pair * 2, b = a + 1; for (var i = 0; i < Size; i++) z[i] = new(At(a, i) * Window[i], At(b, i) * Window[i]); Voice.Fft(z);
            Span<float> x = stackalloc float[Size / 2], y = stackalloc float[Size / 2];
            for (var k = 1; k < Size / 2; k++) { var p = z[k]; var q = Complex.Conjugate(z[Size - k]); x[k] = (float)((p + q) / 2).Magnitude; y[k] = (float)((p - q) / 2).Magnitude; }
            for (var d = 0; d < Bands; d++) { var (from, w) = Filters[d]; float s = 0, t = 0; for (var i = 0; i < w.Length && from + i < Size / 2; i++) { s += x[from + i] * w[i]; t += y[from + i] * w[i]; } o[a * Bands + d] = MathF.Log10(1 + s * scale); if (b < frames) o[b * Bands + d] = MathF.Log10(1 + t * scale); }
            return z;
        }, _ => { });
        return o;
    }
    /// <summary>How much is newly struck at each moment. Comparing with the loudest neighbouring band a moment ago ignores vibrato and slides.</summary>
    static float[] Struck(float[] s, int frames, int lo, int hi)
    {
        var o = new float[frames]; const int back = 2;
        for (var f = back; f < frames; f++) { float sum = 0; for (var b = lo; b < hi; b++) { var p = (f - back) * Bands + b; var was = Math.Max(s[p], Math.Max(b > 0 ? s[p - 1] : 0, b + 1 < Bands ? s[p + 1] : 0)); sum += Math.Max(0, s[f * Bands + b] - was); } o[f] = sum / (hi - lo); }
        return o;
    }

    // ---- the beat ----
    /// <summary>Finds the pulse, then walks the song placing a beat wherever the music agrees while keeping the spacing steady.</summary>
    static (double Bpm, int[] Beats) Pulse(float[] struck, CancellationToken stop)
    {
        int n = struck.Length; var o = new double[n]; const int around = 40; double run = 0; var sums = new double[n + 1]; for (var i = 0; i < n; i++) sums[i + 1] = run += struck[i];
        for (var i = 0; i < n; i++) { int a = Math.Max(0, i - around), b = Math.Min(n, i + around + 1); o[i] = Math.Max(0, struck[i] - (sums[b] - sums[a]) / (b - a)); }
        var dev = Math.Sqrt(o.Sum(v => v * v) / Math.Max(1, n)); if (dev < 1e-6) return (120, []); for (var i = 0; i < n; i++) o[i] = Math.Min(4, o[i] / dev);
        double best = 0, bpm = 120;
        // Tenths of a beat per minute matter over a whole song, so match against several beats at once with fractional spacing.
        var smooth = new double[n]; for (var i = 1; i < n - 1; i++) smooth[i] = o[i] * .5 + (o[i - 1] + o[i + 1]) * .25; var corr = new double[1300]; for (var lag = 20; lag < corr.Length && lag < n; lag++) { double c = 0; for (var i = lag; i < n; i++) c += smooth[i] * smooth[i - lag]; corr[lag] = c / (n - lag); }
        var flat = corr.Skip(20).Take(n - 21).Average(); for (var i = 0; i < corr.Length; i++) corr[i] -= flat;
        stop.ThrowIfCancellationRequested(); double Corr(double lag) { var i = (int)lag; return i + 1 >= corr.Length ? 0 : corr[i] + (corr[i + 1] - corr[i]) * (lag - i); }
        for (var q = 60d; q <= 200; q += .25) { var p = 6000 / q; double c = 0; for (var k = 1; k <= 4; k++) c += Corr(p * k); c += Corr(p / 2) * 2 + Corr(p / 4) * 1.5; if (c <= 0) continue; var prior = Math.Log2(q / 122) / .75; c *= Math.Exp(-.5 * prior * prior); if (c > best) { best = c; bpm = q; } }
        var period = 6000 / bpm; var score = new double[n]; var from = new int[n]; int near = (int)(period * .7), far = (int)(period * 1.4); var cost = new double[far + 1]; for (var d = Math.Max(1, near); d <= far; d++) { var l = Math.Log(d / period); cost[d] = -140 * l * l; }
        for (var i = 0; i < n; i++) { double top = 0; from[i] = -1; for (var d = Math.Max(1, near); d <= far && d <= i; d++) { var v = score[i - d] + cost[d]; if (v > top) { top = v; from[i] = i - d; } } score[i] = smooth[i] + top; }
        var at = n - 1; for (var i = Math.Max(0, n - far); i < n; i++) if (score[i] > score[at]) at = i; var beats = new List<int>(); for (; at >= 0; at = from[at]) beats.Add(at); beats.Reverse(); return (bpm, [.. beats]);
    }

    // ---- the notes ----
    sealed class Hit { public double At, Strength, Pitch, Ring, Weight; public int Lane; }
    public static Map Make(float[] pcm, CancellationToken stop = default)
    {
        var frames = pcm.Length / 2 / Hop + 1; var seconds = pcm.Length / 2d / Rate; if (frames < 100) return new(120, [], 0, [[], [], [], []]);
        var s = Listen(pcm, frames, stop); var struck = Struck(s, frames, 0, Bands); var low = Struck(s, frames, 0, 16); var (bpm, pulse) = Pulse(struck, stop);
        // A beat lands between frames, so fit each one through its neighbours to even out the hundredths.
        var beats = new double[pulse.Length]; for (var i = 0; i < beats.Length; i++) { int a = Math.Max(0, i - 4), b = Math.Min(beats.Length - 1, i + 4); a = Math.Max(a, i - (b - i)); b = Math.Min(b, i + (i - a)); double m = 0; for (var k = a; k <= b; k++) m += pulse[k]; beats[i] = m / (b - a + 1) * Step; }
        // Bars start on whichever beat of four has the most weight in the low end.
        var bar = 0; double heavy = -1; for (var p = 0; p < 4; p++) { double v = 0; for (var i = p; i < pulse.Length; i += 4) for (var k = -2; k <= 2; k++) if (pulse[i] + k is var f && f >= 0 && f < frames) v += low[f]; if (v > heavy) { heavy = v; bar = p; } }
        var hits = Hits(s, struck, frames, beats, seconds); stop.ThrowIfCancellationRequested();
        return new(Math.Round(bpm, 1), [.. beats.Select(b => Math.Round(b, 3))], bar, [.. Enumerable.Range(0, 4).Select(l => Level(hits, l, 60 / bpm).SelectMany(n => new[] { Math.Round(n.At, 3), n.Lanes, Math.Round(n.Held, 2) }).ToArray())]);
    }

    static List<Hit> Hits(float[] s, float[] struck, int frames, double[] beats, double seconds)
    {
        var hits = new List<Hit>(); var sums = new double[frames + 1]; for (var i = 0; i < frames; i++) sums[i + 1] = sums[i] + struck[i]; double Mean(int a, int b) { a = Math.Max(0, a); b = Math.Min(frames, b); return (sums[b] - sums[a]) / Math.Max(1, b - a); }
        var typical = struck.Where(v => v > 0).Order().ToArray(); var loud = typical.Length > 0 ? typical[(int)(typical.Length * .95)] : 1; var gain = new float[Bands];
        for (var f = 3; f < frames - 6; f++)
        {
            var v = struck[f]; var top = true; for (var k = -3; k <= 3 && top; k++) if (k != 0 && (k < 0 ? struck[f + k] > v : struck[f + k] >= v)) top = false; if (!top) continue;
            var here = Mean(f - 12, f + 12); var wide = Mean(f - 200, f + 200); if (v < here * 1.35 + loud * .02 || v < wide * .9) continue;
            // Between frames: the top of the curve through the peak and its two neighbours.
            double a = struck[f - 1], c = struck[f + 1], bend = a - 2 * v + c, off = bend < 0 ? Math.Clamp(.5 * (a - c) / bend, -.5, .5) : 0;
            // Where the new sound sits, and how long it keeps ringing.
            double sum = 0, where = 0; int strong = 0; for (var b = 14; b < 58; b++) { float was = 0, now = 0; for (var k = 1; k <= 3; k++) { was = Math.Max(was, s[(f - k) * Bands + b]); now += s[Math.Min(frames - 1, f + k) * Bands + b] / 3; } var g = gain[b] = Math.Max(0, now - was); if (g > gain[strong]) strong = b; double w = g * g * g; sum += w; where += w * b; }
            var pitch = sum > 1e-4 ? where / sum : 14; var ring = 0; { float full = 0; int b0 = Math.Max(0, strong - 1), b1 = Math.Min(Bands, strong + 2); float Level(int x) { float m = 0; for (var b = b0; b < b1; b++) m = Math.Max(m, s[x * Bands + b]); return m; } for (var k = 1; k <= 4; k++) full = Math.Max(full, Level(Math.Min(frames - 1, f + k))); for (int k = 1, dip = 0; f + k < frames && k < 500 && dip < 6; k++) if (Level(f + k) > full - .4f) { ring = k; dip = 0; } else dip++; if (full < .25f) ring = 0; }
            var at = (f + off) * Step + Late; if (at < .05 || at > seconds - .4) continue; hits.Add(new() { At = at, Strength = v / (wide + loud * .1), Pitch = pitch, Ring = ring * Step });
        }
        // Lean each note towards the grid when it is clearly meant to be on it, so runs look even. Anything else stays where it was played.
        foreach (var h in hits)
        {
            h.Weight = .3; if (beats.Length < 4 || h.At < beats[0] - .1 || h.At > beats[^1] + .1) { h.Weight = .5; continue; }
            var i = Math.Clamp(Array.BinarySearch(beats, h.At) is var j && j < 0 ? ~j - 1 : j, 0, beats.Length - 2); double span = beats[i + 1] - beats[i], u = (h.At - beats[i]) / span;
            var q = (int)Math.Round(u * 4); var gridAt = beats[i] + q / 4d * span; if (Math.Abs(gridAt - h.At) > Math.Min(.03, span * .09)) continue;
            h.At += (gridAt - h.At) * .6; h.Weight = (q & 3) == 0 ? 1 : (q & 1) == 0 ? .75 : .5;
        }
        return hits;
    }
    /// <summary>Added to every note. Measured with clicks at known times: the frames see a sound coming slightly before it lands.</summary>
    const double Late = .0055;

    static List<Note> Level(List<Hit> hits, int level, double beat)
    {
        // The strongest notes choose first, and each keeps its neighbours at a playable distance.
        var gap = level switch { 0 => Math.Max(.42, Math.Min(.9, beat * .9)), 1 => .24, 2 => .16, _ => .085 }; var busiest = level switch { 0 => 7, 1 => 11, 2 => 17, _ => 29 }; var least = level switch { 0 => 1.1, 1 => 1, 2 => .9, _ => .75 }; var grid = level switch { 0 => .75, 1 => .5, _ => 0 };
        var taken = new SortedDictionary<double, Hit>(); var times = new List<double>();
        foreach (var h in hits.Where(h => h.Weight >= grid && h.Strength * (.6 + .4 * h.Weight) >= least).OrderByDescending(h => h.Strength * (level < 2 ? h.Weight * h.Weight : .4 + .6 * h.Weight)))
        {
            var i = times.BinarySearch(h.At); if (i < 0) i = ~i; if (i > 0 && h.At - times[i - 1] < gap || i < times.Count && times[i] - h.At < gap) continue;
            int a = i, b = i; while (a > 0 && h.At - times[a - 1] < 2) a--; while (b < times.Count && times[b] - h.At < 2) b++; if (b - a >= busiest) continue; times.Insert(i, h.At); taken[h.At] = h;
        }
        var list = taken.Values.ToArray(); if (list.Length == 0) return []; int lanes = Lanes[level], run = 0; var firm = list.Select(h => h.Strength).Order().ToArray()[(int)(list.Length * (level == 1 ? .9 : .8))];
        var notes = new List<Note>(); Hit? last = null;
        for (var i = 0; i < list.Length; i++)
        {
            // Lanes follow the tune: a note goes where it sits between the lowest and highest of its phrase, and the same sound stays put.
            var h = list[i]; double lo = double.MaxValue, hi = double.MinValue; for (var k = Math.Max(0, i - 8); k <= Math.Min(list.Length - 1, i + 8); k++) if (Math.Abs(list[k].At - h.At) < beat * 8) { lo = Math.Min(lo, list[k].Pitch); hi = Math.Max(hi, list[k].Pitch); }
            var want = hi - lo < 2.5 ? (int)Math.Clamp((h.Pitch - 8) / 40 * lanes, 0, lanes - 1) : (int)Math.Min(lanes - 1, (h.Pitch - lo) / (hi - lo) * lanes); var since = last is null ? 9 : h.At - last.At;
            if (last != null && since < beat * 4) { var step = h.Pitch - last.Pitch; if (Math.Abs(step) < 1.2) want = last.Lane; else if (want == last.Lane) want = Math.Clamp(want + Math.Sign(step), 0, lanes - 1); }
            run = last != null && want == last.Lane ? run + 1 : 0; if (last != null && want == last.Lane && (since < .13 || run > 7)) { want = want + 1 < lanes && (notes.Count & 2) == 0 || want == 0 ? want + 1 : want - 1; run = 0; }
            h.Lane = want; var next = i + 1 < list.Length ? list[i + 1].At - h.At : 9; var bits = 1 << want;
            if (level > 0 && h.Strength >= firm && Math.Min(since, next) > (level == 1 ? .5 : level == 2 ? .24 : .16)) { var other = want + (level > 1 && h.Pitch > 30 ? 2 : 1); if (other >= lanes) other = want - 1; bits |= 1 << other; }
            var held = Math.Min(h.Ring, next - Math.Max(.12, beat / 4)); if (held < Math.Max(.4, beat * .9)) held = 0; notes.Add(new(h.At, bits, held)); last = h;
        }
        return notes;
    }
}
