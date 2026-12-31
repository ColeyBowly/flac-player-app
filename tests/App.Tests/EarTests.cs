using System.IO.Compression;
using System.Text;
using Faceplate.App;
using Xunit;

namespace App.Tests;

public class EarTests
{
    const double Fps = 22050 / 512.0; const int Res = 192; static double Sec(double tick) => tick / Res * .5; // 120 beats a minute

    /// <summary>A guitar that plays the given bands at the given times, each note dying away, and a drum that is never heard.</summary>
    static float[][] Guitar(IEnumerable<(double At, int Band)> notes, double length)
    {
        var n = (int)(length * Fps); var x = Enumerable.Range(0, 80).Select(_ => Enumerable.Repeat(-60f, n).ToArray()).ToArray();
        foreach (var (at, band) in notes) for (var t = (int)Math.Round(at * Fps); t < Math.Min(n, (at + .19) * Fps); t++) foreach (var (b, less) in new[] { (band, 0), (band + 12, 6), (band + 19, 10), (band + 24, 14) }) if (b < 80) x[b][t] = (float)Math.Max(x[b][t], -5 - less - 40 * (t / Fps - at));
        return x;
    }
    static float[][] Quiet(double length) => Guitar([], length);
    static SortedDictionary<int, Solos.Mark> Chart(int fromBeat, int toBeat) { var o = new SortedDictionary<int, Solos.Mark>(); for (var t = fromBeat * Res; t < toBeat * Res; t += Res / 2) o[t] = new(1 << t / Res % 4, 0, 0); return o; }

    [Fact]
    public void WritesNotesWhereAGuitarPlaysAndThereAreNone()
    {
        var song = Enumerable.Range(0, 160).Select(i => (i * .25, 20 + i / 2 % 4 * 5)); var ear = new Ear(Guitar(song, 40), Quiet(40), Fps); var made = Chart(20, 80); var had = made.Keys.ToHashSet(); // the first ten seconds are empty
        Assert.InRange(ear.Fill(made, Res, Sec, 3), 30, 42); var added = made.Keys.Where(t => !had.Contains(t)).ToArray(); Assert.All(added, t => Assert.True(t < 20 * Res && t % (Res / 2) == 0, $"{t}"));
        Assert.True(added.Select(t => made[t].Bits).Distinct().Count() > 1); Assert.Equal(0, ear.Fill(made, Res, Sec, 3)); // and nothing is left to do
        var easy = Chart(20, 80); ear.Fill(easy, Res, Sec, 0); Assert.All(easy.Where(n => !had.Contains(n.Key)), n => Assert.InRange(n.Value.Bits, 1, 4));
    }

    [Fact]
    public void LeavesItEmptyWhereNoGuitarPlays()
    {
        var song = Enumerable.Range(40, 120).Select(i => (i * .25, 20 + i / 2 % 4 * 5)); var ear = new Ear(Guitar(song, 40), Quiet(40), Fps); var made = Chart(20, 80); var count = made.Count; Assert.Equal(0, ear.Fill(made, Res, Sec, 3)); Assert.Equal(count, made.Count);
        // One long chord that only rings is not a part to play either.
        var rings = new Ear(Guitar(song, 40).Select((b, i) => { if (i is 20 or 32) for (var t = 10; t < 9.5 * Fps; t++) b[t] = -8; return b; }).ToArray(), Quiet(40), Fps); Assert.Equal(0, rings.Fill(made, Res, Sec, 3));
    }

    [Fact]
    public void FillsALongEndingButNotTheLastFewSeconds()
    {
        // The chart stops at 20 s. The guitar goes on, and the last 14 seconds are silent.
        int Added(double plays) { var song = Enumerable.Range(0, (int)(plays * 4)).Select(i => (i * .25, 20 + i / 2 % 4 * 5)); var ear = new Ear(Guitar(song, plays + 14), Quiet(plays + 14), Fps); var made = Chart(0, 40); var n = ear.Fill(made, Res, Sec, 3); Assert.True(Sec(made.Keys.Max()) < plays + .1); return n; }
        Assert.InRange(Added(32), 40, 50); Assert.Equal(0, Added(24));
    }

    [Fact]
    public void MovesTheFretWhenTheSoundChanges()
    {
        int[] tune = [0, 0, 1, 1, 2, 2, 1, 1]; var bands = Enumerable.Range(0, 80).Select(i => 18 + tune[i % 8] * 4).ToArray(); var at = bands.Select((_, i) => i * .25).ToArray(); var ear = new Ear(Guitar(at.Zip(bands), 21), Quiet(21), Fps);
        var right = Enumerable.Range(0, 80).Select(i => 1 << tune[i % 8]).ToArray(); var frets = (int[])right.Clone(); for (var i = 42; i < 44; i++) frets[i] = 1; // stuck on green while the sound goes up
        Assert.Equal(1, ear.Follow(at, frets, 5, _ => false)); Assert.Equal(right, frets);
        for (var i = 42; i < 44; i++) frets[i] = 1; Assert.Equal(0, ear.Follow(at, frets, 5, _ => true)); // solos are left to those who know better
        // Where frets have nothing to do with the sound, it keeps out of it.
        var random = new Random(4); var other = right.Select(_ => 1 << random.Next(2)).ToArray(); var was = (int[])other.Clone(); Assert.Equal(0, ear.Follow(at, other, 5, _ => false)); Assert.Equal(was, other);
    }

    [Fact]
    public void HearsAtTheSidesWhatLoudnessDoesNotTell()
    {
        // A steady tone covers the guitar, and only a trace of its tune is left. At the sides it is plain to hear.
        int[] tune = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 1, 1, 1, 1]; var at = Enumerable.Range(0, 64).Select(i => i * .25).ToArray(); const double fps = 22050 / 256.0;
        var starts = Enumerable.Range(0, (int)(17 * fps)).Select(f => { var x = new float[88]; var i = Math.Min(63, (int)(f / fps / .25)); foreach (var k in new[] { 24, 31, 36 }) x[k + 5 * tune[i % 16]] = .6f; return x; }).ToArray();
        var tone = Guitar(at.Select(t => (t, 20)), 17); var trace = Guitar(at.Select((t, i) => (t, 33 + 3 * tune[i % 16])), 17); Ear Make(Solos.Heard? sides) => new([.. tone.Zip(trace, (a, b) => a.Zip(b, (x, y) => Math.Max(x, y - 24)).ToArray())], Quiet(17), Fps) { Sides = sides };
        int Wrong(Solos.Heard? sides) { var way = Make(sides).Lanes(at, 5); return Enumerable.Range(1, 63).Count(i => Math.Sign(tune[i % 16] - tune[(i - 1) % 16]) != Math.Sign(way[i] - way[i - 1])); }
        Assert.InRange(Wrong(null), 8, 63); Assert.Equal(0, Wrong(new(0, starts, starts)));
    }

    [Fact]
    public void ALongStayBreaksUp()
    {
        // Nothing changes at all, and still nobody wants forty of the same.
        var at = Enumerable.Range(0, 40).Select(i => i * .125).ToArray(); var x = new float[88]; x[30] = .6f; var all = Enumerable.Repeat(x, 600).ToArray(); var hum = Enumerable.Range(0, 80).Select(b => Enumerable.Repeat(b == 20 ? -5f : -60, 400).ToArray()).ToArray();
        var way = new Ear(hum, Quiet(400 / Fps), Fps) { Sides = new(0, all, all) }.Lanes(at, 5); Assert.All(way, l => Assert.InRange(l, 0, 4));
    }

    [Fact]
    public void CopiesARiffFromWhereItComesBack()
    {
        // Ten seconds of a tune that never repeats itself, then the same again, and then something else. People wrote it down the second time.
        var random = new Random(3); int[] tune = [.. Enumerable.Range(0, 20).Select(_ => random.Next(12))], other = [.. Enumerable.Range(0, 80).Select(_ => random.Next(12))]; const double fps = 22050 / 256.0; int Key(double t) => t < 20 ? tune[(int)(t / .5) % 20] : other[(int)((t - 20) / .5) % 80];
        Solos.Heard Heard(Func<double, int> key) { var x = Enumerable.Range(0, (int)(60 * fps)).Select(f => { var v = new float[88]; v[30 + key(f / fps)] = .6f; return v; }).ToArray(); return new(0, x, x); }
        var song = Enumerable.Range(0, 240).Select(i => (i * .25, 20 + i / 2 % 4 * 5)); SortedDictionary<int, Solos.Mark> made = Chart(20, 40), rest = Chart(40, 120); for (var i = 0; i < 20; i++) { made.Remove((20 + i) * Res + Res / 2); made[(20 + i) * Res] = new(1 << tune[i] % 5 | 1 << (tune[i] + 1) % 5, 0, Res / 2); } foreach (var (t, m) in rest) made[t] = m;
        var ear = new Ear(Guitar(song, 60), Quiet(60), Fps) { Sides = Heard(Key) }; Assert.Equal(20, ear.Fill(made, Res, Sec, 3)); for (var i = 0; i < 20; i++) Assert.Equal(made[(20 + i) * Res].Bits, made[i * Res].Bits);
        // When it does not come back, it has to listen for itself.
        var alone = Chart(20, 120); new Ear(Guitar(song, 60), Quiet(60), Fps) { Sides = Heard(t => t < 10 ? tune[(int)(t / .5)] : other[(int)(t / .5) % 80]) }.Fill(alone, Res, Sec, 3); Assert.All(alone.Where(n => n.Key < 20 * Res), n => Assert.True(n.Value.Bits is 1 or 2 or 4 or 8 or 16));
    }

    [Fact]
    public void AChordThatNeverChangesBecomesAFewLongNotes()
    {
        var song = Enumerable.Range(0, 160).Select(i => (i * .25, i < 40 ? 20 : 20 + i / 2 % 4 * 5)); var made = Chart(20, 80); new Ear(Guitar(song, 40), Quiet(40), Fps).Fill(made, Res, Sec, 3);
        var added = made.Where(n => n.Key < 20 * Res).ToArray(); Assert.InRange(added.Length, 4, 8); Assert.All(added, n => Assert.True(n.Value.Held >= Res, $"{n}"));
    }

    [Fact]
    public void ReadsTheTablesOfTheNoteMaker()
    {
        var song = Enumerable.Range(0, 160).Select(i => (i * .25, 20 + i / 2 % 4 * 5)); var sounds = new[] { Quiet(40), Quiet(40), Quiet(40), Guitar(song, 40), Quiet(40), Quiet(40) }; var n = sounds[0][0].Length;
        var shapes = string.Join(",", sounds.Select(_ => $"[80,{n}]")); var head = Encoding.UTF8.GetBytes($$"""{"channels":["drums","bass","vocals","guitar","other","piano"],"samples":{{n * 512}},"peak":0,"shapes":[{{shapes}}],"version":1}"""); if (head.Length % 2 == 0) head = [.. head, (byte)' ']; // so that padding is needed
        using var raw = new MemoryStream(); using (var z = new GZipStream(raw, CompressionLevel.Fastest, true)) { z.Write(BitConverter.GetBytes(head.Length)); z.Write(head); z.WriteByte(0); foreach (var x in sounds) foreach (var row in x) { ushort was = 0; foreach (var v in row) { var q = (ushort)Math.Round((v + 80) * 256); z.Write(BitConverter.GetBytes((ushort)(q - was))); was = q; } } }
        raw.Position = 0; var ear = Ear.Decode(raw)!; Assert.Equal(40, ear.Length, .1); var made = Chart(20, 80); Assert.InRange(ear.Fill(made, Res, Sec, 3), 30, 42);
        var folder = Directory.CreateTempSubdirectory("ear"); try { Assert.Null(Ear.Load(Path.Combine(folder.FullName, "none"))); Directory.CreateDirectory(Path.Combine(folder.FullName, "a", "b")); File.WriteAllText(Path.Combine(folder.FullName, "a", "b", "mel-tables.bin"), "not a table"); Assert.Null(Ear.Load(folder.FullName)); } finally { folder.Delete(true); }
    }

    [Fact]
    public void CarriesTheSteadyBeatBackOverAQuietBeginning()
    {
        double[] song = [.. Enumerable.Range(30, 200).Select(i => .05 + i * .24)]; double[] led = [.. Enumerable.Range(0, 27).Select(i => song[0] - (27 - i) * .269).Where(t => t >= 0)]; double[] all = [.. led, .. song];
        var b = Ear.Mend(all, led.Length)!; Assert.Equal(230, b.Length); for (var i = 0; i < b.Length; i++) Assert.Equal(.05 + i * .24, b[i], .002);
        Assert.Null(Ear.Mend(all, 2)); Assert.Null(Ear.Mend([.. Enumerable.Range(0, 230).Select(i => .05 + i * .24)], 30)); // short, or right already
        var folder = Directory.CreateTempSubdirectory("beats");
        try
        {
            var file = Path.Combine(folder.FullName, "x", "beats.json"); Directory.CreateDirectory(Path.GetDirectoryName(file)!); var s = System.Text.Json.JsonSerializer.Serialize(new { beatTimes = all, smoothedBeatTimes = all, rawBeatTimes = song, downbeatTimes = song.Where((_, i) => i % 4 == 0), nLeadIn = led.Length }); File.WriteAllText(file, s);
            Assert.True(Ear.MendBeats(folder.FullName)); Assert.False(Ear.MendBeats(folder.FullName)); using var d = System.Text.Json.JsonDocument.Parse(File.ReadAllText(file)); Assert.Equal(230, d.RootElement.GetProperty("beatTimes").GetArrayLength()); Assert.Equal(200, d.RootElement.GetProperty("rawBeatTimes").GetArrayLength()); Assert.Equal(50, d.RootElement.GetProperty("downbeatTimes").GetArrayLength());
        }
        finally { folder.Delete(true); }
    }
}
