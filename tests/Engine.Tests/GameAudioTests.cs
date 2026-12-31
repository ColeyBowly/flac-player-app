using System.Runtime.InteropServices;
using Faceplate.Engine;
using Xunit;

namespace Engine.Tests;

public class GameAudioTests
{
    // Runs the engine into memory, changing the game's levels at set moments, and gives back 16-bit stereo.
    static short[] Play(string path, GameAudio game, int rate, params (double At, Action Do)[] steps)
    {
        var sink = new FakeSink(new(rate, 2, 16, 16)); using var player = new PlayerEngine(new() { Mode = OutputMode.Exclusive }, (_, _) => sink) { Game = game }; player.Play(new("7", path));
        foreach (var (at, act) in steps) { Assert.True(SpinWait.SpinUntil(() => sink.Count / 4d / rate >= at, 5000)); act(); } Assert.True(SpinWait.SpinUntil(() => sink.Count / 4d / rate >= 1.4, 5000)); return MemoryMarshal.Cast<byte, short>(sink.Capture.AsSpan(0, sink.Count)).ToArray();
    }
    static short[] File16(string path) { var x = new AudioFiles().Stereo(path, 44100, default); return [.. x.Select(v => (short)Math.Round(v * 32768))]; }
    static double Rms(ReadOnlySpan<short> x) { double s = 0; foreach (var v in x) s += (double)v * v; return Math.Sqrt(s / x.Length); }

    [Fact]
    public void ASongIsUntouchedUntilThePlayerMissesAndAfterwards()
    {
        using var f = new Fixtures(); var path = f.Generate("a", "sine=f=330:r=44100:d=1.6", "-ac 2 -sample_fmt s16"); var song = File16(path); var game = new GameAudio { Part = new(path, [(0, song)]) };
        var o = Play(path, game, 44100, (.4, () => game.Cut = 1), (.9, () => game.Cut = 0)); int At(double t) => (int)(t * 44100) * 2;
        // The part is the whole song here, so taking it out leaves only the dither.
        Assert.Equal(song[At(.05)..At(.38)], o[At(.05)..At(.38)]); Assert.True(Rms(o.AsSpan(At(.6), 8000)) < 3); Assert.Equal(song[At(1.15)..At(1.35)], o[At(1.15)..At(1.35)]);
        var jump = Enumerable.Range(At(.35) / 2, (At(1.1) - At(.35)) / 2).Max(i => Math.Abs(o[i * 2] - o[i * 2 - 2])); var usual = Enumerable.Range(4000, 4000).Max(i => Math.Abs(song[i * 2] - song[i * 2 - 2])); Assert.InRange(jump, 0, usual * 1.2);
    }
    [Fact]
    public void ThePartComesOutWhenTheOutputRunsAtAnotherRate()
    {
        using var f = new Fixtures(); var path = f.Generate("a", "sine=f=330:r=44100:d=1.6", "-ac 2 -sample_fmt s16"); var game = new GameAudio { Part = new(path, [(0, File16(path))]) };
        var o = Play(path, game, 48000, (.4, () => game.Cut = 1)); Assert.True(Rms(o.AsSpan((int)(.1 * 48000) * 2, 8000)) > 1000); Assert.True(Rms(o.AsSpan((int)(.8 * 48000) * 2, 8000)) < 4);
    }
    [Fact]
    public void AnotherSongIsLeftAlone()
    {
        using var f = new Fixtures(); var path = f.Generate("a", "sine=f=330:r=44100:d=1.6", "-ac 2 -sample_fmt s16"); var song = File16(path); var game = new GameAudio { Part = new("elsewhere.flac", [(0, song)]), Cut = 1 };
        var o = Play(path, game, 44100); Assert.InRange(Rms(o.AsSpan(20000, 8000)) / Rms(song.AsSpan(20000, 8000)), .99, 1.01);
    }
    [Fact]
    public void TheCrowdIsHeardOnceAndNeverClips()
    {
        using var f = new Fixtures(); var path = f.Generate("a", "sine=f=330:r=44100:d=1.6,volume=17dB", "-ac 2 -sample_fmt s16"); var song = File16(path); var game = new GameAudio(); var shout = Enumerable.Repeat(.5f, 8820 * 2).ToArray();
        var o = Play(path, game, 44100, (.3, () => game.Shout(shout, 1))); int first = 0; while (first < 100000 && o[first] == song[first]) first++;
        Assert.InRange(first / 88200d, .25, .6); Assert.True(o.Max() < 32767); var end = first + 2 * 8820 + 2000; Assert.Equal(song[end..(end + 10000)], o[end..(end + 10000)]);
    }
    [Fact]
    public void StretchesOfTheChoirPlayInTheirPlace()
    {
        using var f = new Fixtures(); var path = f.Generate("a", "anullsrc=r=44100:cl=stereo:d=1.6", "-sample_fmt s16"); short[] Tone(short v) => [.. Enumerable.Repeat(v, 8820)]; var game = new GameAudio { Choir = new(path, [(22050, Tone(1000)), (44100, Tone(3000))]), Sing = 1 };
        var o = Play(path, game, 44100); short Near(double t) => o[(int)(t * 44100) * 2]; Assert.InRange(Near(.55), 990, 1010); Assert.InRange(Near(.8), -2, 2); Assert.InRange(Near(1.05), 2990, 3010); Assert.InRange(Near(.3), -2, 2);
    }
}
