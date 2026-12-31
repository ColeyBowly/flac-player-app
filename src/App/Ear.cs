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
        var s = u.Select((v, i) => i == 0 ? 1 : Dot(v, u[i - 1])).ToArray(); return [.. s.Select((v, i) => (v, v - Percentile(s.AsSpan(Math.Max(0, i - 12)..Math.Min(s.Length, i + 13)), 50)))];
    }
    /// <summary>How likely it is that a note is higher than the one before, from which way its bands moved.</summary>
    static double Rises(double[] w0, double[] w1, double[] u0, double[] u1)
    {
        double up = double.MinValue, down = double.MinValue, ups = 0, downs = 0; for (var s = 1; s <= 8; s++) { double a = 0, b = 0; for (var k = 8; k < 62; k++) { a += u0[k - s] * u1[k]; b += u0[k + s] * u1[k]; } up = Math.Max(up, a); down = Math.Max(down, b); ups += a; downs += b; }
        double Middle(double[] w, int a, int z) { double m = 0, n = 1e-6; for (var k = a; k < z; k++) if (w[k] > 0) { m += w[k] * k; n += w[k]; } return m / n; } double Moved(int a, int z) => Middle(w1, a, z) - Middle(w0, a, z);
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
            var hits = 0; for (var t = i + 2; t < z - 2; t++) { if (_all[t] <= .5 * usual) continue; var top = true; for (var k = Math.Max(i, t - 4); top && k < Math.Min(z, t + 5); k++) top = _all[k] <= _all[t]; if (top) hits++; } if (hits < (level == 0 ? 1.2 : 2) * (b - a)) continue; // it only rings
            // Of all 16ths, the surest ones that leave room for each other, and rather those on the half beats. Closer than eight a second it is mostly guessing, and easier levels want fewer.
            var space = level switch { 0 => .7, 1 => .35, _ => .116 };
            var step = res / 4; var ticks = new List<int>(); for (var t = 0; sec(t) < b - .1; t += step) if (sec(t) > a + (g == 0 ? .02 : .1) && sec(t) * _fps < _frames - 8) ticks.Add(t); if (ticks.Count < 4) continue;
            var at = ticks.Select(t => sec(t)).ToArray(); var p = Starts([.. ticks], at, res); var keep = new List<int>();
            foreach (var k in Enumerable.Range(0, p.Length).Where(k => p[k] > .37).OrderByDescending(k => p[k] + (ticks[k] / step % 2 == 0 ? .15 : 0) + (level < 2 && ticks[k] % res == 0 ? .3 : 0))) if (keep.TrueForAll(q => Math.Abs(at[q] - at[k]) >= space)) keep.Add(k);
            keep.Sort(); if (keep.Count < Math.Max(4, (level == 0 ? .6 : .8) * (b - a))) continue;
            var starts = keep.Select(k => at[k]).ToArray(); var lanes = Lanes(starts, Chart.Lanes[level]);
            for (var k = 0; k < keep.Count; k++)
            {
                var next = k + 1 < keep.Count ? starts[k + 1] : b; var held = 0; if (next - starts[k] > .45) { int f = Frame(starts[k] + .06), last = Frame(next - .1), e = f; while (e < last && _level[e] > _level[f] - 12) e++; var until = e / _fps; if (until - starts[k] > .35) while (ticks[keep[k]] + held + step / 2 is var t && sec(t) < until) held += step / 2; }
                made[ticks[keep[k]]] = new(1 << lanes[k], 0, held); added++;
            }
        }
        return added;
    }
    /// <summary>Frets for single notes, from what they sound like: they move when the sound does, in the direction it does, and come back to where they were when it does.</summary>
    internal int[] Lanes(double[] at, int top)
    {
        var w = Sounds(at, Top); var u = w.Select(Unit).ToArray(); var alike = Alike(u); double[] near = [0, 0, -.5, -1.2, -2.5]; var mid = (top - 1) / 2.0 - (top == 5 ? .5 : 0); double Middle(int l) => -.08 * Math.Abs(l - mid);
        var beams = Enumerable.Range(0, top).Select(l => (Score: Middle(l), Way: new[] { l })).ToList();
        for (var i = 1; i < at.Length; i++)
        {
            var gap = at[i] - at[i - 1]; var moves = Math.Clamp(Logistic(-13.6682 * alike[i].Alike + 6.3253 * alike[i].More + .6837 * Math.Log(Math.Clamp(gap, .03, 1)) + 13.9774), .02, .98); var rises = Rises(w[i - 1], w[i], u[i - 1], u[i]);
            var like = new List<(int Note, double How)>(); for (var j = Math.Max(0, i - 8); j < i - 1; j++) if (at[i] - at[j] < 2.2 && Dot(u[i], u[j]) is var m && m > .8) like.Add((j, .4 * (m - .8) / .2));
            var next = new List<(double Score, int[] Way)>(beams.Count * top); // the .4 is because a move has to share its odds between the ways to go, and would lose to staying too often
            foreach (var (score, way) in beams) for (var l = 0; l < top; l++)
            {
                var d = l - way[^1]; var q = gap >= .6 ? Math.Log(.2) + .4 * near[Math.Abs(d)] : d == 0 ? Math.Log(1 - moves) : .4 + Math.Log(moves) + Math.Log(d > 0 ? rises : 1 - rises) + near[Math.Abs(d)]; foreach (var (j, how) in like) q += way[j] == l ? how : -how;
                next.Add((score + q + Middle(l), [.. way, l]));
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
        // Only where the chart's own changes of fret already go with changes of sound. In other songs the sound says little, and it would be wrong more often than right.
        var near = Enumerable.Range(1, at.Length - 1).Where(i => at[i] - at[i - 1] < .6).ToArray(); if (Agree([.. near.Select(i => (-alike[i].Alike, frets[i] != frets[i - 1]))]) < .69) return 0;
        for (var i = 1; i < at.Length; i++)
        {
            var gap = at[i] - at[i - 1]; if (frets[i] != frets[i - 1] || gap is >= .6 or < .09 || leave(at[i])) continue;
            double[] x = [0, alike[i].Alike, 0, alike[i].More, Math.Log(gap), BitOperations.PopCount((uint)frets[i]) > 1 ? 1 : 0]; var s = 1.53; for (var k = 0; k < x.Length; k++) s += weight[k] * (x[k] - mean[k]) / spread[k]; if (Logistic(s) <= .6) continue;
            var end = i + 1; while (end < at.Length && frets[end] == frets[i] && at[end] - at[end - 1] < .6) end++; var rises = Rises(w[i - 1], w[i], u[i - 1], u[i]); var was = frets[i]; var best = 0; var how = double.MinValue;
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
