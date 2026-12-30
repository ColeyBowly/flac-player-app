using System.Diagnostics;
using Faceplate.App;
using Faceplate.Engine;
using Xunit;
using Xunit.Abstractions;

public class StemsTests(ITestOutputHelper log)
{
    static StemsTests() { if (Environment.GetEnvironmentVariable("FACEPLATE_DATA") is null) Environment.SetEnvironmentVariable("FACEPLATE_DATA", Directory.CreateTempSubdirectory("faceplate-tests").FullName); }
    static readonly Stems Splitter = new(Path.Combine(AppContext.BaseDirectory, "models"));
    static double Db(IEnumerable<float> x) => 10 * Math.Log10(x.Average(v => (double)v * v) + 1e-12);

    [Fact] public void The_parts_add_up_to_the_song_and_drums_go_to_the_drums()
    {
        if (!Splitter.Ready) return; const int rate = 44100; var pcm = new float[rate * 15 * 2]; var r = new Random(3);
        for (var i = 0; i < pcm.Length / 2; i++) { double t = (double)i / rate, u = t % .5, bass = .2 * Math.Sin(2 * Math.PI * 55 * t) + .08 * Math.Sin(2 * Math.PI * 110 * t), hit = Math.Exp(-u * 25) * (.5 * Math.Sin(2 * Math.PI * (60 + 60 * Math.Exp(-u * 40)) * u) + .25 * (r.NextDouble() - .5)); pcm[i * 2] = (float)(bass + hit); pcm[i * 2 + 1] = (float)(bass * .8 + hit); }
        var last = 0d; var p = Splitter.Split(pcm, v => last = v, default); Assert.Equal(1, last, 3); var left = new float[pcm.Length / 2]; for (var i = 0; i < left.Length; i++) left[i] = p.Sum(s => s[i]) - (pcm[i * 2] + pcm[i * 2 + 1]) / 2;
        log.WriteLine($"left over {Db(left):0} dB, {string.Join(", ", p.Select((s, i) => $"{Stems.Names[i]} {Db(s):0}"))}"); Assert.True(Db(left) < -45); // only the sound below 10 Hz is let go
        double Hits(float[] s) => Db(Enumerable.Range(2, 26).SelectMany(k => s.Skip((int)(k * .5 * rate)).Take(2000))) - Db(Enumerable.Range(2, 26).SelectMany(k => s.Skip((int)((k * .5 + .35) * rate)).Take(2000))); Assert.True(Hits(p[1]) > Hits(p[2]) + 6);
        Assert.ThrowsAny<OperationCanceledException>(() => Splitter.Split(pcm, _ => { }, new CancellationToken(true)));
    }
    /// <summary>Set FACEPLATE_STEM_SONGS to a text list of songs to write the parts of each next to it, as 32-bit mono.</summary>
    [Fact] public void RealSongs()
    {
        if (Environment.GetEnvironmentVariable("FACEPLATE_STEM_SONGS") is not { Length: > 0 } list) return; var n = 0;
        foreach (var f in File.ReadAllLines(list)) { var pcm = new AudioFiles().Stereo(f, 44100, default); var w = Stopwatch.StartNew(); var p = Splitter.Split(pcm, _ => { }, default); log.WriteLine($"{Path.GetFileName(f)}: {w.Elapsed.TotalSeconds:0.0} s for {pcm.Length / 88200} s, {string.Join(", ", p.Select((s, i) => $"{Stems.Names[i]} {Db(s):0}"))}"); for (var i = 0; i < 4; i++) File.WriteAllBytes(Path.Combine(Path.GetDirectoryName(list)!, $"s{n}-{Stems.Names[i]}.raw"), System.Runtime.InteropServices.MemoryMarshal.AsBytes(p[i].AsSpan()).ToArray()); n++; }
    }
}
