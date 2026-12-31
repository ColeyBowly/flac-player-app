using Faceplate.App;
using Xunit;

namespace App.Tests;

public class SolosTests
{
    const int Res = 192; static double Sec(double t) => t / Res * .5; // 120 beats a minute
    static SortedDictionary<int, Solos.Mark> Notes(IEnumerable<int> at, Func<int, int> bits) { var o = new SortedDictionary<int, Solos.Mark>(); var i = 0; foreach (var t in at) o[t] = new(bits(i++), 0, 0); return o; }
    static Solos.Heard Tune(double[] at, int[] keys)
    {
        var fps = 22050 / 256d; var n = (int)((at[^1] + 2) * fps); float[][] Blank() => [.. Enumerable.Range(0, n).Select(_ => new float[88])]; var a = Blank(); var b = Blank();
        for (var i = 0; i < at.Length; i++) { var f = (int)Math.Round(at[i] * fps); a[f][keys[i] - 21] = 1; for (var k = f; k < Math.Min(n, f + 6); k++) b[k][keys[i] - 21] = 1; } return new(0, a, b);
    }

    [Fact]
    public void AnUnevenRunIsMadeSteady()
    {
        // Sixteenths for four beats, with one missing in the surer draft and two pushed out of place in the other.
        int[] even = [.. Enumerable.Range(0, 32).Select(i => i * 48)]; int[] pushed = [.. even.Select(t => t == 480 ? 464 : t == 528 ? 544 : t)], thin = [.. even.Where(t => t != 480)];
        Assert.Equal(even, Solos.Steady([thin, pushed], 0, 32 * 48, Res, Sec, .056));
    }
    [Fact]
    public void NothingComesFasterThanFingersCan()
    {
        var wild = Enumerable.Range(0, 96).Select(i => i * 16).ToArray(); var o = Solos.Steady([wild, wild], 0, 96 * 16, Res, Sec, .085);
        Assert.True(o.Length > 10); Assert.All(o.Zip(o.Skip(1)), p => Assert.True(Sec(p.Second - p.First) >= .085));
    }
    [Fact]
    public void ASilentBarStaysSilent()
    {
        int[] at = [0, 48, 96, 144, 192, 240, 288, 336, 1152, 1200, 1248, 1296]; var o = Solos.Steady([at, at], 0, 1536, Res, Sec, .056); Assert.DoesNotContain(o, t => t is > 336 and < 1152); Assert.Contains(1152, o);
    }
    [Fact]
    public void FretsRiseAndFallWithTheMelody()
    {
        int[] at = [.. Enumerable.Range(0, 24).Select(i => i * 48)]; int[] keys = [.. at.Select((_, i) => 64 + 2 * (i % 8 < 4 ? i % 8 : 8 - i % 8))]; var t = at.Select(x => Sec(x)).ToArray();
        // The drafts only ever repeat one fret, so all movement has to come from the tune.
        var draft = Notes(at, _ => 4); var o = Solos.Frets(at, t, [draft, draft], Solos.Melody(t, Tune(t, keys)));
        var right = Enumerable.Range(1, at.Length - 1).Count(i => Math.Sign(o[i] - o[i - 1]) == Math.Sign(keys[i] - keys[i - 1])); Assert.True(right >= 20, string.Join(' ', o)); Assert.All(o, f => Assert.InRange(f, 0, 4));
    }
    [Fact]
    public void OnlyTheSoloIsRewritten()
    {
        var notes = Notes(Enumerable.Range(0, 64).Select(i => i * 48), i => i % 2 == 0 ? 1 : 2); var before = notes.ToArray(); var second = Notes(Enumerable.Range(16, 32).Select(i => i * 48), i => 1 << i % 5);
        Solos.Shape(notes, second, 768, 2304, Res, Sec, .056, null);
        Assert.Equal(before.Where(n => n.Key is < 768 or >= 2304), notes.Where(n => n.Key is < 768 or >= 2304)); Assert.NotEqual(before.Where(n => n.Key is >= 768 and < 2304), notes.Where(n => n.Key is >= 768 and < 2304)); Assert.All(notes.Values, n => Assert.NotEqual(0, n.Bits));
    }
    [Fact]
    public void AChordBothDraftsAgreeOnIsKept()
    {
        var notes = Notes(Enumerable.Range(0, 16).Select(i => i * 48), i => i == 8 ? 6 : 1 << i % 4); var second = new SortedDictionary<int, Solos.Mark>(notes); Solos.Shape(notes, second, 0, 768, Res, Sec, .056, null); Assert.Equal(6, notes[384].Bits);
    }
    [Fact]
    public void SolosAreFoundInAChart()
    {
        string Track(string name) => $"[{name}]\n{{\n  384 = E solo\n" + string.Join('\n', Enumerable.Range(0, 32).Select(i => $"  {i * 48} = N {i % 5} 0")) + "\n  1152 = E soloend\n}\n"; const string head = "[Song]\n{\n  Resolution = 192\n}\n[SyncTrack]\n{\n  0 = TS 4\n  0 = B 120000\n}\n";
        Assert.Equal([1, 3], NoteMaker.Read(head + Track("ExpertSingle"), "guitar", 3).Solos!); Assert.Empty(NoteMaker.Read(head + Track("ExpertDoubleBass"), "bass", 3).Solos!);
    }
    [Fact]
    public void ANoteIsHeardWhereItIsPlayed()
    {
        var models = Path.Combine(AppContext.BaseDirectory, "models"); using var s = new Solos(models); if (!s.Ready) return; // fetched by build.ps1
        // Plucks at 440 and 660 Hz, far enough in to need a second window.
        const int rate = 44100; var pcm = new float[rate * 8]; foreach (var (at, hz) in new[] { (.5, 440d), (2.75, 660d) }) for (var i = 0; i < rate * .6; i++) { var k = (int)(at * rate) + i; var v = (float)(.3 * Math.Exp(-i / (rate * .25)) * Enumerable.Range(1, 5).Sum(h => Math.Sin(2 * Math.PI * hz * h * i / rate) / h)); pcm[k * 2] += v; pcm[k * 2 + 1] += v; }
        var o = s.Hear(pcm, rate, 0, 4, default); foreach (var (at, key) in new[] { (.5, 69), (2.75, 76) }) { var best = Enumerable.Range(0, o.Starts.Length).MaxBy(f => o.Starts[f][key - 21]); Assert.InRange(o.From + best * 256d / 22050 - at, -.04, .04); Assert.True(o.Starts[best][key - 21] > .4); }
    }
}
