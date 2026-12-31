using Faceplate.App;
using Faceplate.Engine;
using Xunit;

namespace App.Tests;

public class GameSoundTests
{
    static float[] Tone(double seconds, params double[] hz) { var o = new float[(int)(seconds * 44100)]; foreach (var h in hz) for (var i = 0; i < o.Length; i++) o[i] += (float)(.2 * Math.Sin(2 * Math.PI * h * i / 44100)); return o; }
    static double Rms(IEnumerable<float> x) => Math.Sqrt(x.Average(v => (double)v * v));

    [Fact]
    public void TheCrowdSingsOnlyInTheChorusAndAsLoudAsTheSinger()
    {
        var voice = Tone(6, 440); var (l, r) = GameSound.Choir(voice, 2, 4, 0); Assert.Equal(3 * 44100, l.Length); Assert.InRange(Rms(l[30000..80000]) / Rms(voice), .5, 1.6); Assert.Equal(0, l[0]); Assert.InRange(Math.Abs(l[^1]), 0, .001); Assert.DoesNotContain(l, float.IsNaN); Assert.NotEqual(l[40000], r[40000]);
    }
    [Fact]
    public void ALoopHasNoSeam()
    {
        var rnd = new Random(1); double low = 0; var x = new float[44100 * 2 * 3]; for (var i = 0; i < x.Length; i++) { low += (rnd.NextDouble() - .5 - low) * .02; x[i] = (float)low; } var o = GameSound.Joined(x, 44100); Assert.Equal(44100 * 2 * 2, o.Length);
        double Step(int i) => Math.Abs(o[i] - o[(i - 2 + o.Length) % o.Length]); var usual = Enumerable.Range(2, 60000).Max(Step); Assert.InRange(Step(0), 0, usual); Assert.InRange(Step(1), 0, usual);
    }
    [Fact]
    public void TakingAPartOutLeavesTheRest()
    {
        var stems = new Stems(Path.Combine(AppContext.BaseDirectory, "models")); if (!stems.Ready) return; // fetched by build.ps1
        var a = Tone(3, 220, 440, 660); var pcm = new float[a.Length * 2]; for (var i = 0; i < a.Length; i++) { pcm[i * 2] = a[i]; pcm[i * 2 + 1] = a[i] * .5f; }
        // Whatever the four are, together they are the song, on each side.
        var l = new float[a.Length]; var r = new float[a.Length]; for (var s = 0; s < 4; s++) { var (x, y, _) = stems.Take(pcm, s, _ => { }, default); for (var i = 0; i < l.Length; i++) { l[i] += x[i]; r[i] += y[i]; } }
        for (var i = 5000; i < l.Length - 5000; i += 97) { Assert.InRange(l[i] - pcm[i * 2], -.002, .002); Assert.InRange(r[i] - pcm[i * 2 + 1], -.002, .002); }
    }
}
