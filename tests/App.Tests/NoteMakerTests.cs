using System.Net;
using System.Security.Cryptography;
using Faceplate.App;
using Xunit;

namespace App.Tests;

public class NoteMakerTests
{
    static NoteMakerTests() { if (Environment.GetEnvironmentVariable("FACEPLATE_DATA") is null) Environment.SetEnvironmentVariable("FACEPLATE_DATA", Directory.CreateTempSubdirectory("faceplate-tests").FullName); }
    static string Song(string track, string notes, string sync = "  0 = TS 4\n  0 = B 120000") => $"[Song]\r\n{{\r\n  Resolution = 192\r\n}}\n[SyncTrack]\n{{\n{sync}\n}}\n[{track}]\n{{\n{notes}\n}}\n";
    static (double At, int Lanes, double Held)[] Notes(Chart.Map m, int level) => [.. m.Levels[level]!.Chunk(3).Select(n => (n[0], (int)n[1], n[2]))];

    [Fact]
    public void The_low_end_goes_and_the_rest_stays_where_it_was()
    {
        const int rate = 44100; float[] Tone(double hz) { var x = new float[rate * 2]; for (var i = 0; i < rate; i++) x[2 * i] = x[2 * i + 1] = (float)(.5 * Math.Sin(2 * Math.PI * hz * i / rate)); return x; }
        double Left(double hz) { var was = Tone(hz); var x = Tone(hz); NoteMaker.Thin(x, rate, 150); double a = 0, b = 0; for (var i = rate / 2; i < rate * 3 / 2; i++) { a += was[i] * was[i]; b += x[i] * x[i]; } return 10 * Math.Log10(b / a); }
        Assert.True(Left(55) < -25); Assert.True(Left(98) < -20); Assert.InRange(Left(330), -.5, .5); Assert.InRange(Left(2000), -.1, .1);
        var click = new float[rate * 2]; click[rate] = click[rate + 1] = 1; NoteMaker.Thin(click, rate, 150); Assert.Equal(rate / 2, Enumerable.Range(0, rate).MaxBy(i => Math.Abs(click[2 * i])));
    }

    [Fact]
    public void The_version_picked_for_a_song_is_remembered_and_keeps_its_own_notes()
    {
        var chart = new Chart(new Faceplate.Engine.AudioFiles(), new Stems("nowhere")); Track a = new() { Path = $"C:/{Guid.NewGuid()}.flac", Size = 1, Modified = 2 }, b = a with { Path = $"C:/{Guid.NewGuid()}.flac" };
        Assert.Equal(0, chart.Take(a)); chart.Pick(a, 1); Assert.Equal(1, chart.Take(a)); Assert.Equal(0, chart.Take(b)); chart.Pick(a, 99); Assert.Equal(NoteMaker.Takes - 1, chart.Take(a)); chart.Pick(a, 0); Assert.Equal(0, chart.Take(a));
        string Name(Chart.Part p) => Path.GetFileName(chart.Made(a, p, 3)); var (guitar, bass) = (Name(Chart.Part.Guitar), Name(Chart.Part.Bass)); chart.Pick(a, 2); Assert.NotEqual(guitar, Name(Chart.Part.Guitar)); Assert.Equal(bass, Name(Chart.Part.Bass)); chart.Pick(a, 0); Assert.Equal(guitar, Name(Chart.Part.Guitar));
    }

    [Fact]
    public void TempoChangesAreFollowed()
    {
        var m = NoteMaker.Read(Song("ExpertSingle", "  0 = N 0 0\n  384 = N 1 0\n  768 = N 2 192", "  0 = TS 4\n  0 = B 120000\n  384 = B 60000"), "guitar", 3);
        Assert.Equal([0, 1, 3], Notes(m, 3).Select(n => n.At)); Assert.Equal(1, Notes(m, 3)[2].Held); Assert.True(m.Made); Assert.Null(m.Levels[0]);
    }
    [Fact]
    public void BarsFollowTheTimeSignature()
    {
        var m = NoteMaker.Read(Song("ExpertSingle", "  0 = N 0 0\n  1920 = N 1 0", "  0 = TS 3\n  0 = B 120000\n  1152 = TS 4"), "guitar", 3);
        Assert.Equal([0, 3, 6, 10, 14], m.Bars!.Take(5));
    }
    [Fact]
    public void QuickNotesThatChangeFretAreHammeredOn()
    {
        // Same fret, a sixteenth later on another, a forced strum, a forced hammer-on far apart, and a chord.
        var n = Notes(NoteMaker.Read(Song("ExpertSingle", "  0 = N 0 0\n  48 = N 0 0\n  96 = N 1 0\n  144 = N 2 0\n  144 = N 5 0\n  384 = N 3 0\n  384 = N 5 0\n  432 = N 0 0\n  432 = N 1 0"), "guitar", 3), 3);
        Assert.Equal([1, 1, 2 | Chart.Slur, 4, 8 | Chart.Slur, 3], n.Select(x => x.Lanes));
    }
    [Fact]
    public void PowerIsRead()
    {
        var m = NoteMaker.Read(Song("ExpertDoubleBass", "  0 = S 2 192\n  0 = N 0 0\n  384 = N 4 0"), "bass", 3); Assert.Equal([1, 16], Notes(m, 3).Select(n => n.Lanes)); Assert.Equal(2, m.Stars!.Length);
    }
    [Fact]
    public void OpenNotesBecomeGreenAndTheRiffMakesRoom()
    {
        // Two beats each: open with green and a chord above it, open with orange in use, open with green free, and no open at all.
        var n = Notes(NoteMaker.Read(Song("ExpertDoubleBass", "  0 = N 7 0\n  96 = N 0 0\n  192 = N 1 0\n  192 = N 3 0\n  384 = N 7 0\n  480 = N 0 0\n  576 = N 4 0\n  768 = N 7 0\n  960 = N 2 0\n  1152 = N 0 0\n  1344 = N 1 0"), "bass", 3), 3);
        Assert.Equal([1, 2, 4 | 16, 1, 1, 16, 1, 4, 1, 2], n.Select(x => x.Lanes));
    }
    [Fact]
    public void OpenNotesStayWithinTheFretsOfALevel()
    {
        // Easy has three frets. The first two beats leave its third free, the next two do not.
        var n = Notes(NoteMaker.Read(Song("EasySingle", "  0 = N 7 0\n  192 = N 1 0\n  192 = N 0 0\n  384 = N 7 0\n  576 = N 0 0\n  576 = N 2 0"), "guitar", 0), 0);
        Assert.Equal([1, 6, 1, 5], n.Select(x => x.Lanes));
    }
    [Fact]
    public void DrumsGoToTheRightTargets()
    {
        // Kick with a hi-hat, snare, tom, crash. The mark for a second kick pedal is not a note.
        var n = Notes(NoteMaker.Read(Song("ExpertDrums", "  0 = N 0 0\n  0 = N 2 0\n  0 = N 66 0\n  96 = N 32 0\n  192 = N 1 0\n  384 = N 3 0\n  576 = N 4 0\n  576 = N 68 0"), "drums", 3), 3);
        Assert.Equal([1 | 8, 2, 4, 16], n.Select(x => x.Lanes));
    }
    [Fact]
    public void EasyKeepsTheBeatAndItsThreeFrets()
    {
        // Eighths at 120: every quarter of a second. Only the beats are left, half a second apart.
        var n = Notes(NoteMaker.Read(Song("EasySingle", string.Join('\n', Enumerable.Range(0, 32).Select(i => $"  {i * 96} = N {i % 5} 0"))), "guitar", 0), 0);
        Assert.Equal(16, n.Length); Assert.All(n, x => Assert.Equal(0, x.At % .5)); Assert.All(n, x => Assert.InRange(x.Lanes, 1, 7));
    }
    [Fact]
    public void HeldNotesEndBeforeTheNext()
    {
        var n = Notes(NoteMaker.Read(Song("ExpertSingle", "  0 = N 0 384\n  192 = N 1 40"), "guitar", 3), 3); Assert.Equal(.44, n[0].Held, 2); Assert.Equal(0, n[1].Held);
    }
    [Theory, InlineData(44100, 22050), InlineData(48000, 44100), InlineData(22050, 44100)]
    public void ResamplingKeepsATone(int from, int to)
    {
        var pcm = new float[from * 2]; for (var i = 0; i < from; i++) pcm[i * 2] = pcm[i * 2 + 1] = (float)Math.Sin(2 * Math.PI * 5000 * i / from); var o = NoteMaker.Resample(pcm, from, to); Assert.Equal(to * 2, o.Length);
        double miss = 0; for (var i = 2000; i < to - 2000; i++) miss = Math.Max(miss, Math.Abs(o[i * 2] - Math.Sin(2 * Math.PI * 5000 * i / to))); Assert.True(miss < .003, $"{miss}");
    }
    [Fact]
    public void ResamplingLeavesNoFalseTones()
    {
        var pcm = new float[44100 * 2]; for (var i = 0; i < 44100; i++) pcm[i * 2] = pcm[i * 2 + 1] = (float)Math.Sin(2 * Math.PI * 14000 * i / 44100); var o = NoteMaker.Resample(pcm, 44100, 22050); Assert.True(o.Skip(4000).Take(30000).Max(Math.Abs) < .002);
    }

    sealed class Shelf(byte[] data, int breakAt) : HttpMessageHandler
    {
        public readonly List<long> From = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage q, CancellationToken stop)
        {
            var at = (int)(q.Headers.Range?.Ranges.First().From ?? 0); From.Add(at); var first = From.Count == 1 && breakAt > 0; var body = data[at..(first ? breakAt : data.Length)];
            return Task.FromResult(new HttpResponseMessage(at > 0 ? HttpStatusCode.PartialContent : HttpStatusCode.OK) { Content = new ByteArrayContent(body) });
        }
    }
    static (NoteMaker, string, Shelf) Setup(byte[] data, byte[] promised, int breakAt)
    {
        var root = Path.Combine(Path.GetTempPath(), "fp-notes-" + Guid.NewGuid().ToString("n")); Directory.CreateDirectory(Path.Combine(root, "home")); var shelf = new Shelf(data, breakAt);
        File.WriteAllText(Path.Combine(root, "home", "files.json"), $$"""[{"group":"guitar","path":"models/a.onnx","url":"https://example.test/a","size":{{promised.Length}},"sha256":"{{Convert.ToHexStringLower(SHA256.HashData(promised))}}"}]""");
        return (new(Path.Combine(root, "home"), Path.Combine(root, "data"), shelf), root, shelf);
    }
    [Fact]
    public async Task ABrokenDownloadCarriesOn()
    {
        var data = RandomNumberGenerator.GetBytes(50000); var (m, root, shelf) = Setup(data, data, 20000);
        try { await m.Get("guitar", default); Assert.Equal([0, 20000], shelf.From); Assert.Equal(data, File.ReadAllBytes(Path.Combine(root, "data", "models", "a.onnx"))); Assert.Equal(0, m.View.Left); await m.Remove(); Assert.False(Directory.Exists(Path.Combine(root, "data"))); }
        finally { Directory.Delete(root, true); }
    }
    [Fact]
    public async Task AWrongFileIsNeverKept()
    {
        var (m, root, _) = Setup(new byte[5000], RandomNumberGenerator.GetBytes(5000), 0); using var stop = new CancellationTokenSource(2500);
        try { await m.Get("guitar", stop.Token); Assert.Empty(Directory.GetFiles(Path.Combine(root, "data"), "a.onnx", SearchOption.AllDirectories)); Assert.Equal(5000, m.View.Left); }
        finally { Directory.Delete(root, true); }
    }

    [Fact]
    public void ABlurOfOneNoteIsHalvedAndShortBurstsStay()
    {
        // 192 ticks are half a second here, so 12 ticks apart is 32 a second and 30 is 12.8.
        int Left(int count, int apart) => Notes(NoteMaker.Read(Song("ExpertSingle", string.Join('\n', Enumerable.Range(0, count).Select(i => $"  {i * apart} = N 2 0"))), "guitar", 3), 3).Length;
        Assert.Equal(20, Left(40, 24)); Assert.Equal(20, Left(40, 30)); Assert.Equal(12, Left(12, 30)); Assert.Equal(7, Left(7, 24)); Assert.Equal(40, Left(40, 48));
        var walk = Notes(NoteMaker.Read(Song("ExpertSingle", string.Join('\n', Enumerable.Range(0, 40).Select(i => $"  {i * 24} = N {i % 4} 0"))), "guitar", 3), 3); Assert.Equal(40, walk.Length);
    }

    [Fact]
    public void EasierLevelsOnlyHoldNotesThatRing()
    {
        double[] Held(string track, int level) => [.. Notes(NoteMaker.Read(Song(track, "  0 = N 0 150\n  384 = N 1 230\n  768 = N 2 384\n  1536 = N 1 0"), "guitar", level), level).Select(n => n.Held)];
        Assert.Equal([0, 0, 1, 0], Held("EasySingle", 0)); Assert.Equal([0, .6, 1, 0], Held("MediumSingle", 1)); Assert.Equal([.39, .6, 1, 0], Held("ExpertSingle", 3));
    }

    [Fact]
    public void MediumHasItsChordsWhereExpertHasThem()
    {
        var expert = Song("ExpertSingle", "  0 = N 0 0\n  0 = N 1 0\n  384 = N 3 0\n  768 = N 1 0\n  768 = N 4 0"); var medium = Song("MediumSingle", "  0 = N 3 0\n  384 = N 1 0\n  384 = N 2 0\n  768 = N 1 0\n  1536 = N 0 0\n  1536 = N 1 0");
        Assert.Equal([12, 2, 10, 3], Notes(NoteMaker.Read(medium, "guitar", 1, expert: expert), 1).Select(n => n.Lanes & 31)); Assert.Equal([8, 6, 2, 3], Notes(NoteMaker.Read(medium, "guitar", 1), 1).Select(n => n.Lanes & 31));
    }
}
