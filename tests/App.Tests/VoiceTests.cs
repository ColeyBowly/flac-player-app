using System.Diagnostics;
using Faceplate.App;
using Faceplate.Engine;
using Xunit;
using Xunit.Abstractions;

public class VoiceTests(ITestOutputHelper log)
{
    static VoiceTests() { if (Environment.GetEnvironmentVariable("FACEPLATE_DATA") is null) Environment.SetEnvironmentVariable("FACEPLATE_DATA", Directory.CreateTempSubdirectory("faceplate-tests").FullName); }
    static readonly string Models = Path.Combine(AppContext.BaseDirectory, "models");
    [Theory, InlineData("Sade — Diamond Life", "", "Sade", "Diamond Life"), InlineData("Sade", "", "Sade", ""), InlineData("A — B", "Real album", "A — B", "Real album")]
    public void Splits_the_Apple_apps_artist_field(string artist, string album, string wantArtist, string wantAlbum) => Assert.Equal((wantArtist, wantAlbum), Streaming.Split(artist, album));

    [Fact] public void Hears_no_voice_in_silence_and_finishes_a_short_file()
    {
        var file = Path.Combine(Directory.CreateTempSubdirectory().FullName, "quiet.wav"); using (var w = new BinaryWriter(File.Create(file))) { var n = 44100 * 4; w.Write("RIFF"u8); w.Write(36 + n); w.Write("WAVEfmt "u8); w.Write(16); w.Write((short)1); w.Write((short)2); w.Write(44100); w.Write(44100 * 4); w.Write((short)4); w.Write((short)16); w.Write("data"u8); w.Write(n); w.Write(new byte[n]); }
        using var v = new Voice(Models, new AudioFiles()); if (!v.Ready) return; var t = new Track { Path = file, Size = Random.Shared.Next() }; var got = 0; v.Find(t, 0, (_, b) => { got += b.Length / 2; Assert.All(b.Where((_, i) => i % 2 == 0), x => Assert.Equal(0, x)); }, default); Assert.InRange(got, 38, 43); Assert.NotNull(Voice.Known(t));
        Assert.ThrowsAny<OperationCanceledException>(() => v.Find(t with { Size = 1 }, 0, (_, _) => { }, new CancellationToken(true)));
    }

    /// <summary>Set FACEPLATE_VOICE_SONGS to a folder's text list to write the curves for real songs next to it.</summary>
    [Fact] public void RealSongs()
    {
        if (Environment.GetEnvironmentVariable("FACEPLATE_VOICE_SONGS") is not { Length: > 0 } list) return;
        using var v = new Voice(Models, new AudioFiles()); var i = 0;
        foreach (var p in File.ReadAllLines(list)) { var w = Stopwatch.StartNew(); double first = 0; var all = new SortedDictionary<int, byte[]>(); v.Find(new Track { Path = p, Size = Random.Shared.Next() }, 60, (a, b) => { if (first == 0) first = w.Elapsed.TotalSeconds; all[a] = b; }, default); File.WriteAllBytes(Path.Combine(Path.GetDirectoryName(list)!, $"v{i++}.bin"), [.. all.Values.SelectMany(x => x)]); log.WriteLine($"{Path.GetFileName(p)} first {first:0.0} s, all {w.Elapsed.TotalSeconds:0.0} s"); }
    }
}
