using System.Numerics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Faceplate.Engine;

namespace Faceplate.App;

/// <summary>Turns a song into notes to play along to: finds every struck note, the beat under them, and how high each one sits.</summary>
sealed class Chart(IAudioFiles files, Stems stems)
{
    public enum Part { Everything, Guitar, Bass, Drums, Vocals }
    /// <summary>In lanes: this note can be hammered on or pulled off, without a new strum.</summary>
    public const int Slur = 32;
    /// <summary>One note: seconds, lanes as bits, seconds held (0 for a tap).</summary>
    public readonly record struct Note(double At, int Lanes, double Held);
    /// <summary>Levels run from easy to expert. Each is time, lanes, hold, time, lanes, hold and so on.</summary>
    public sealed record Map(double Bpm, double[] Beats, int Bar, double[][] Levels);
    public const int Rate = 44100, Size = 2048, Hop = 441, Longest = 15 * 60; const double Step = (double)Hop / Rate; const int Version = 2;
    public static readonly int[] Lanes = [3, 4, 5, 5];
    readonly SemaphoreSlim _one = new(1, 1);

    static string Cached(Track t, Part part) => Path.Combine(Store.CacheDir("charts"), Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{Version}|{t.Path}|{t.Size}|{t.Modified}")))[..24] + (part == Part.Everything ? "" : "-" + part.ToString().ToLowerInvariant()) + ".json");

    /// <summary>The map for one part of a song. The first time anything but the whole song is asked for, all four instruments are made together.</summary>
    public async Task<string> Json(Track t, Part part, Action<double> progress, CancellationToken stop)
    {
        if (t.Dur > Longest) throw new InvalidOperationException("The game works with songs up to 15 minutes long.");
        if (part != Part.Everything && !stems.Ready) throw new InvalidOperationException("This copy of Faceplate cannot take songs apart. Installing it again should fix that.");
        var file = Cached(t, part); await _one.WaitAsync(stop);
        try
        {
            if (!File.Exists(file)) await Task.Factory.StartNew(() =>
            {
                var pcm = files.Stereo(t.Path, Rate, stop); var mix = Mono(pcm); var beat = Beat.Find(mix, stop); void Save(Part p, float[] song) => File.WriteAllText(Cached(t, p), JsonSerializer.Serialize(Make(song, p, beat, stop), Store.Json));
                if (part == Part.Everything) { Save(part, mix); return; }
                var songs = stems.Split(pcm, v => progress(v * .93), stop); foreach (var (p, i) in new[] { (Part.Vocals, 0), (Part.Drums, 1), (Part.Bass, 2), (Part.Guitar, 3) }) Save(p, songs[i]);
            }, stop, TaskCreationOptions.LongRunning, TaskScheduler.Default);
            return await File.ReadAllTextAsync(file, stop);
        }
        finally { _one.Release(); }
    }
    /// <summary>A minute of clicks, three quarters of a second apart from the first at <see cref="TickStart"/>, to measure how late the sound is.</summary>
    public const double TickStart = 1.5, TickEvery = .75;
    public static string Ticks()
    {
        var file = Path.Combine(Store.CacheDir("charts"), "ticks-1.wav"); if (File.Exists(file)) return file; const int n = Rate * 60; var pcm = new short[n];
        for (var k = 0; TickStart + k * TickEvery < 59; k++) { var o = (int)Math.Round((TickStart + k * TickEvery) * Rate); for (var i = 0; i < Rate / 25; i++) { var t = (double)i / Rate; pcm[o + i] = (short)(11000 * Math.Min(1, t / .0008) * Math.Exp(-t * 110) * (Math.Sin(2 * Math.PI * 1200 * t) + .4 * Math.Sin(2 * Math.PI * 2700 * t))); } }
        var part = file + ".part"; using (var w = new BinaryWriter(File.Create(part))) { w.Write("RIFF"u8); w.Write(36 + n * 4); w.Write("WAVEfmt "u8); w.Write(16); w.Write((short)1); w.Write((short)2); w.Write(Rate); w.Write(Rate * 4); w.Write((short)4); w.Write((short)16); w.Write("data"u8); w.Write(n * 4); foreach (var v in pcm) { w.Write(v); w.Write(v); } }
        File.Move(part, file, true); return file;
    }
    public static float[] Mono(float[] pcm) { var o = new float[pcm.Length / 2]; for (var i = 0; i < o.Length; i++) o[i] = (pcm[i * 2] + pcm[i * 2 + 1]) * .5f; return o; }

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

    static double Loudness(float[] pcm) { double power = 0; foreach (var v in pcm) power += v * v; return Math.Sqrt(power / Math.Max(1, pcm.Length)); }
    /// <summary>Loudness of every band for every hundredth of a second, on a log scale. Frame f is centred on f hundredths.</summary>
    static float[] Listen(float[] pcm, int frames, double floor, CancellationToken stop)
    {
        var scale = (float)(1 / Math.Max(Math.Max(1e-4, floor), Loudness(pcm))); var o = new float[frames * Bands]; int n = pcm.Length;
        // Never every core: music is usually playing.
        Parallel.For(0, (frames + 1) / 2, new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, Math.Min(4, Environment.ProcessorCount / 2)), CancellationToken = stop }, () => new Complex[Size], (pair, _, z) =>
        {
            // Two moments share one transform, as its real and imaginary halves.
            float At(int f, int i) { var p = f * Hop - Size / 2 + i; return p >= 0 && p < n ? pcm[p] : 0; }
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
    /// <summary>The beat of the whole song, shared by every part of it. Loudness is the song's own, so a part that is barely there stays quiet.</summary>
    public sealed record Beat(double Bpm, double[] At, int Bar, double Loudness)
    {
        public static Beat Find(float[] mix, CancellationToken stop = default)
        {
            var frames = mix.Length / Hop + 1; if (frames < 100) return new(120, [], 0, 0); var s = Listen(mix, frames, 0, stop); var low = Struck(s, frames, 0, 16); var (bpm, pulse) = Pulse(Struck(s, frames, 0, Bands), stop);
            // A beat lands between frames, so fit each one through its neighbours to even out the hundredths.
            var beats = new double[pulse.Length]; for (var i = 0; i < beats.Length; i++) { int a = Math.Max(0, i - 4), b = Math.Min(beats.Length - 1, i + 4); a = Math.Max(a, i - (b - i)); b = Math.Min(b, i + (i - a)); double m = 0; for (var k = a; k <= b; k++) m += pulse[k]; beats[i] = m / (b - a + 1) * Step; }
            // Bars start on whichever beat of four has the most weight in the low end.
            var bar = 0; double heavy = -1; for (var p = 0; p < 4; p++) { double v = 0; for (var i = p; i < pulse.Length; i += 4) for (var k = -2; k <= 2; k++) if (pulse[i] + k is var f && f >= 0 && f < frames) v += low[f]; if (v > heavy) { heavy = v; bar = p; } }
            return new(bpm, beats, bar, Chart.Loudness(mix));
        }
    }
    sealed class Hit { public double At, Strength, Pitch, Ring, Weight; public int Lane, Drum; }
    /// <summary>One part's map. <paramref name="song"/> is mono at <see cref="Rate"/>.</summary>
    public static Map Make(float[] song, Part part = Part.Everything, Beat? beat = null, CancellationToken stop = default)
    {
        beat ??= Beat.Find(song, stop); var frames = song.Length / Hop + 1; var seconds = (double)song.Length / Rate; if (frames < 100 || Loudness(song) < beat.Loudness * .02) return new(Math.Round(beat.Bpm, 1), [.. beat.At.Select(b => Math.Round(b, 3))], beat.Bar, [[], [], [], []]);
        var s = Listen(song, frames, beat.Loudness * .25, stop); var hits = Hits(song, part, s, frames, beat.At, seconds); stop.ThrowIfCancellationRequested(); if (part == Part.Drums) Sort(hits, s, frames);
        return new(Math.Round(beat.Bpm, 1), [.. beat.At.Select(b => Math.Round(b, 3))], beat.Bar, [.. Enumerable.Range(0, 4).Select(l => Level(hits, l, 60 / beat.Bpm, part).SelectMany(n => new[] { Math.Round(n.At, 3), n.Lanes, Math.Round(n.Held, 2) }).ToArray())]);
    }

    static List<Hit> Hits(float[] song, Part part, float[] s, int frames, double[] beats, double seconds)
    {
        var struck = Struck(s, frames, 0, Bands); var hits = new List<Hit>(); var sums = new double[frames + 1]; for (var i = 0; i < frames; i++) sums[i + 1] = sums[i] + struck[i]; double Mean(int a, int b) { a = Math.Max(0, a); b = Math.Min(frames, b); return (sums[b] - sums[a]) / Math.Max(1, b - a); }
        var typical = struck.Where(v => v > 0).Order().ToArray(); var loud = typical.Length > 0 ? typical[(int)(typical.Length * .95)] : 1; var gain = new float[Bands]; var solo = part is Part.Bass or Part.Vocals;
        // How loud this part is moment to moment. What leaks in from the other instruments is quiet, and is not worth a note.
        var level = new float[frames]; for (var f = 0; f < frames; f++) { double e = 0; int a = Math.Max(0, f * Hop - Hop), b = Math.Min(song.Length, f * Hop + Hop); for (var i = a; i < b; i++) e += song[i] * song[i]; level[f] = (float)Math.Sqrt(e / Math.Max(1, b - a)); }
        var full = level.Order().ToArray()[(int)(frames * .95)]; var gate = part == Part.Everything ? 0 : full * (part == Part.Drums ? .1f : .13f);
        for (var f = 3; f < frames - 6; f++)
        {
            var v = struck[f]; var top = true; for (var k = -3; k <= 3 && top; k++) if (k != 0 && (k < 0 ? struck[f + k] > v : struck[f + k] >= v)) top = false; if (!top) continue;
            var here = Mean(f - 12, f + 12); var wide = Mean(f - 200, f + 200); if (v < here * 1.35 + loud * .02 || v < wide * .9) continue;
            float after = 0; for (var k = 0; k <= 6; k++) after = Math.Max(after, level[Math.Min(frames - 1, f + k)]); if (after < gate) continue;
            // Between frames: the top of the curve through the peak and its two neighbours.
            double a = struck[f - 1], c = struck[f + 1], bend = a - 2 * v + c, off = bend < 0 ? Math.Clamp(.5 * (a - c) / bend, -.5, .5) : 0;
            // Where the new sound sits, and how long it keeps ringing.
            double sum = 0, where = 0; int strong = 0; for (var b = 14; b < 58; b++) { float was = 0, now = 0; for (var k = 1; k <= 3; k++) { was = Math.Max(was, s[(f - k) * Bands + b]); now += s[Math.Min(frames - 1, f + k) * Bands + b] / 3; } var g = gain[b] = Math.Max(0, now - was); if (g > gain[strong]) strong = b; double w = g * g * g; sum += w; where += w * b; }
            var pitch = sum > 1e-4 ? where / sum : 14; if (solo && Tone(song, f * Hop + Hop, part == Part.Bass ? (38, 400) : (80, 900)) is > 0 and var hz) pitch = 9.6 * Math.Log2(hz / 40);
            var ring = 0;
            if (solo) { for (int k = 2, dip = 0; f + k < frames && k < 500 && dip < 5; k++) if (level[f + k] > after * .4f) { ring = k; dip = 0; } else dip++; }
            else if (part != Part.Drums) { float peak = 0; int b0 = Math.Max(0, strong - 1), b1 = Math.Min(Bands, strong + 2); float Level(int x) { float m = 0; for (var b = b0; b < b1; b++) m = Math.Max(m, s[x * Bands + b]); return m; } for (var k = 1; k <= 4; k++) peak = Math.Max(peak, Level(Math.Min(frames - 1, f + k))); for (int k = 1, dip = 0; f + k < frames && k < 500 && dip < 6; k++) if (Level(f + k) > peak - .4f) { ring = k; dip = 0; } else dip++; if (peak < .25f) ring = 0; }
            var at = (f + off) * Step + Late; if (at < .05 || at > seconds - .4) continue; hits.Add(new() { At = at, Strength = v / (wide + loud * .1), Pitch = pitch, Ring = ring * Step });
        }
        // Lean each note towards the grid when it is clearly meant to be on it, so runs look even. Anything else stays where it was played.
        foreach (var h in hits)
        {
            h.Weight = .3; if (beats.Length < 4 || h.At < beats[0] - .1 || h.At > beats[^1] + .1) { h.Weight = .5; continue; }
            var i = Math.Clamp(Array.BinarySearch(beats, h.At) is var j && j < 0 ? ~j - 1 : j, 0, beats.Length - 2); double span = beats[i + 1] - beats[i], u = (h.At - beats[i]) / span;
            var q = (int)Math.Round(u * 4); var gridAt = beats[i] + q / 4d * span; if (Math.Abs(gridAt - h.At) > Math.Min(.03, span * .09)) { if (part == Part.Vocals) h.Weight = .75; continue; } // singers slide around the beat
            h.At += (gridAt - h.At) * .6; h.Weight = (q & 3) == 0 ? 1 : (q & 1) == 0 ? .75 : .5;
        }
        return hits;
    }
    /// <summary>Added to every note. Measured with clicks at known times: the frames see a sound coming slightly before it lands.</summary>
    const double Late = .0055;

    /// <summary>The pitch of a single voice or string just after <paramref name="at"/>, or 0 when there is none to hear.</summary>
    static double Tone(float[] song, int at, (double Low, double High) range)
    {
        const int thin = 4, size = 640; const double rate = (double)Rate / thin; int lo = (int)(rate / range.High), hi = (int)(rate / range.Low); if (at + (size + hi) * thin >= song.Length) return 0;
        Span<float> x = stackalloc float[size + hi + 1]; for (var i = 0; i < x.Length; i++) { float v = 0; for (var k = 0; k < thin; k++) v += at + i * thin + k < song.Length ? song[at + i * thin + k] : 0; x[i] = v / thin; }
        Span<double> d = stackalloc double[hi + 2]; double run = 0; d[0] = 1; for (var lag = 1; lag <= hi; lag++) { double e = 0; for (var i = 0; i < size; i++) { var q = x[i] - x[i + lag]; e += q * q; } run += e; d[lag] = run > 1e-12 ? e * lag / run : 1; }
        d[hi + 1] = 9; int best = 0; for (var lag = lo; lag <= hi; lag++) { if (d[lag] < .18) { while (d[lag + 1] < d[lag]) lag++; best = lag; break; } if (best == 0 || d[lag] < d[best]) best = lag; } return d[best] < .45 ? rate / best : 0;
    }

    // ---- the drum kit ----
    /// <summary>Kick, snare, tom, hi-hat and cymbal, told apart by where each hit is loud and how long the top of it hangs.</summary>
    static void Sort(List<Hit> hits, float[] s, int frames)
    {
        // The low end is compared as plain loudness, where a snare's faint rumble cannot pass for a kick. The top is far quieter, so it stays on the log scale.
        double Rise(int f, int lo, int hi, bool plain) { double Of(float v) => plain ? Math.Pow(10, v) - 1 : v; double sum = 0; for (var b = lo; b < hi; b++) { float was = 0, now = 0; for (var k = 2; k <= 3; k++) was = Math.Max(was, s[Math.Max(0, f - k) * Bands + b]); for (var k = 0; k <= 2; k++) now = Math.Max(now, s[Math.Min(frames - 1, f + k) * Bands + b]); sum += Math.Max(0, Of(now) - Of(was)); } return sum / (hi - lo); }
        double Hang(int f) { double a = 0, b = 0; for (var k = 66; k < Bands; k++) { a += s[Math.Min(frames - 1, f + 1) * Bands + k]; b += s[Math.Min(frames - 1, f + 14) * Bands + k]; } return a > 0 ? b / a : 0; }
        if (hits.Count == 0) return; var x = hits.Select(h => { var f = (int)Math.Round((h.At - Late) / Step); return (Low: Rise(f, 0, 12, true), Body: Rise(f, 20, 34, true), Snap: Rise(f, 44, 64, false), Top: Rise(f, 70, Bands, false), Hang: Hang(f)); }).ToArray();
        double Strong(Func<(double Low, double Body, double Snap, double Top, double Hang), double> of) => Math.Max(.02, x.Select(of).Order().ToArray()[(int)(x.Length * .9)]); double low = Strong(v => v.Low), body = Strong(v => v.Body), snap = Strong(v => v.Snap), top = Strong(v => v.Top);
        for (var i = 0; i < x.Length; i++)
        {
            double l = x[i].Low / low, b = x[i].Body / body, n = x[i].Snap / snap, t = x[i].Top / top; var drum = 0; if (l > .35) drum |= 1; if (b > .35 && n > .5) drum |= 2; else if (b > .55 && b > l * 1.15 && n < .4 && t < .4) drum = drum & ~1 | 4;
            if (t > .35 && (drum & 2) == 0) drum |= x[i].Hang > .72 && t > .6 ? 16 : 8; if (drum == 0) drum = l >= Math.Max(b, t) ? 1 : b >= t ? 2 : 8; hits[i].Drum = drum; hits[i].Pitch = 0; if ((drum & 3) != 0) hits[i].Strength *= 1.15;
        }
    }

    // ---- the levels ----
    static List<Note> Level(List<Hit> hits, int level, double beat, Part part)
    {
        // The strongest notes choose first, and each keeps its neighbours at a playable distance.
        var gap = level switch { 0 => Math.Max(.42, Math.Min(.9, beat * .9)), 1 => .24, 2 => .16, _ => .085 }; var busiest = level switch { 0 => 7, 1 => 11, 2 => 17, _ => 29 }; var least = level switch { 0 => 1.1, 1 => 1, 2 => .9, _ => .75 } * (part == Part.Vocals ? 1.3 : 1); var grid = level switch { 0 => .75, 1 => .5, _ => 0 };
        var taken = new SortedDictionary<double, Hit>(); var times = new List<double>();
        foreach (var h in hits.Where(h => h.Weight >= grid && h.Strength * (.6 + .4 * h.Weight) >= least).OrderByDescending(h => h.Strength * (level < 2 ? h.Weight * h.Weight : .4 + .6 * h.Weight)))
        {
            var i = times.BinarySearch(h.At); if (i < 0) i = ~i; if (i > 0 && h.At - times[i - 1] < gap || i < times.Count && times[i] - h.At < gap) continue;
            int a = i, b = i; while (a > 0 && h.At - times[a - 1] < 2) a--; while (b < times.Count && times[b] - h.At < 2) b++; if (b - a >= busiest) continue; times.Insert(i, h.At); taken[h.At] = h;
        }
        var list = taken.Values.ToArray(); if (list.Length == 0) return []; if (part == Part.Drums) return [.. list.Select(h => new Note(h.At, Kit(h.Drum, level), 0))];
        int lanes = Lanes[level], run = 0; var firm = list.Select(h => h.Strength).Order().ToArray()[(int)(list.Length * (level == 1 ? .9 : .8))]; var soft = list.Select(h => h.Strength).Order().ToArray()[(int)(list.Length * .55)]; var notes = new List<Note>(); Hit? last = null;
        for (var i = 0; i < list.Length; i++)
        {
            // Lanes follow the tune: a note goes where it sits between the lowest and highest of its phrase, and the same sound stays put.
            var h = list[i]; double lo = double.MaxValue, hi = double.MinValue; for (var k = Math.Max(0, i - 8); k <= Math.Min(list.Length - 1, i + 8); k++) if (Math.Abs(list[k].At - h.At) < beat * 8) { lo = Math.Min(lo, list[k].Pitch); hi = Math.Max(hi, list[k].Pitch); }
            var want = hi - lo < 2.5 ? (int)Math.Clamp((h.Pitch - 8) / 40 * lanes, 0, lanes - 1) : (int)Math.Min(lanes - 1, (h.Pitch - lo) / (hi - lo) * lanes); var since = last is null ? 9 : h.At - last.At; var same = part is Part.Bass or Part.Vocals ? .5 : 1.2; // half a semitone and a bit, where the pitch is known
            if (last != null && since < beat * 4) { var step = h.Pitch - last.Pitch; if (Math.Abs(step) < same) want = last.Lane; else if (want == last.Lane) want = Math.Clamp(want + Math.Sign(step), 0, lanes - 1); }
            run = last != null && want == last.Lane ? run + 1 : 0; if (last != null && want == last.Lane && (since < .13 || run > 7)) { want = want + 1 < lanes && (notes.Count & 2) == 0 || want == 0 ? want + 1 : want - 1; run = 0; }
            h.Lane = want; var next = i + 1 < list.Length ? list[i + 1].At - h.At : 9; var bits = 1 << want;
            if (level > 0 && (part is Part.Everything or Part.Guitar) && h.Strength >= firm && Math.Min(since, next) > (level == 1 ? .5 : level == 2 ? .24 : .16)) { var other = want + (level > 1 && h.Pitch > 30 ? 2 : 1); if (other >= lanes) other = want - 1; bits |= 1 << other; }
            // A quick, softer step to another string right after a note is where a guitarist hammers on or pulls off.
            else if (part != Part.Vocals && last != null && since <= Math.Min(.19, beat * .36) && h.Strength < soft && (notes[^1].Lanes >> want & 1) == 0) bits |= Slur;
            var held = Math.Min(h.Ring, next - Math.Max(.12, beat / 4)); if (held < (solo(part) ? .3 : Math.Max(.4, beat * .9))) held = 0; notes.Add(new(h.At, bits, held)); last = h;
        }
        return notes;
        static bool solo(Part p) => p is Part.Bass or Part.Vocals;
    }
    /// <summary>Which targets a drum hit uses. Fewer targets share: easy has kick, snare and the metal, medium adds toms.</summary>
    static int Kit(int drum, int level)
    {
        if (level >= 2) return System.Numerics.BitOperations.PopCount((uint)drum) > 2 ? drum & (drum - 1) : drum;
        var metal = (drum & 24) != 0; if (level == 1) { var x = drum & 7 | (metal ? 8 : 0); return System.Numerics.BitOperations.PopCount((uint)x) > 2 ? x & 7 : x; }
        return (drum & 2) != 0 || (drum & 4) != 0 ? 2 : (drum & 1) != 0 ? 1 : 4;
    }
}
