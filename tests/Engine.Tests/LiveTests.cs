using Faceplate.Engine;
using Xunit;
using Xunit.Abstractions;

namespace Engine.Tests;

public class LiveTests(ITestOutputHelper log)
{
    /// <summary>A program playing a tone on a clock of its own.</summary>
    sealed class Program(double hz = 440) : ILiveSource
    {
        public string Name => "Test"; public int Rate => 48000; public long Made, Taken; public long QuietFrom = long.MaxValue, QuietTo;
        public float At(long i) => i >= QuietFrom && i < QuietTo ? 0 : (float)(.25 * Math.Sin(2 * Math.PI * hz * i / Rate));
        public int Read(Span<float> x) { int n = (int)Math.Min(x.Length / 2, Volatile.Read(ref Made) - Taken); for (int i = 0; i < n; i++) x[2 * i] = x[2 * i + 1] = At(Taken + i); Taken += n; return n; }
    }

    [Theory, InlineData(200), InlineData(-200), InlineData(0)]
    public void KeepsItsReserveForAnHourOnAnotherClock(int partsPerMillion)
    {
        var p = new Program(); using var d = new LiveDecoder(p); var buffer = new int[16384]; double made = 0; long written = 0, consumed = 0; float last = 0, jump = 0; long low = long.MaxValue, high = 0;
        for (long tick = 0; tick < 360000; tick++) // 10 ms each
        {
            made += 480 * (1 + partsPerMillion / 1e6); p.Made = (long)made; d.Ahead = written - consumed; int n = d.Read(buffer); written += n;
            for (int i = 0; i < n; i++) { var v = BitConverter.Int32BitsToSingle(buffer[2 * i]); if (written > n) jump = Math.Max(jump, Math.Abs(v - last)); last = v; }
            if (!d.Playing) { if (written >= 12000) d.Playing = true; continue; }
            consumed += 480; low = Math.Min(low, written - consumed); high = Math.Max(high, written - consumed);
        }
        log.WriteLine($"{partsPerMillion} ppm: reserve {low / 48.0:F0} to {high / 48.0:F0} ms, {d.Slips} single frames, {d.Trimmed} trimmed, {d.Padded} padded, largest step {jump:F4}");
        Assert.InRange(low, 48 * 50, 12200); Assert.InRange(high, 11800, 48 * 420); Assert.True(jump < .25 * 2 * Math.PI * 440 / 48000 * 1.6); if (partsPerMillion == 0) Assert.Equal(0, d.Slips);
    }

    [Fact]
    public void CorrectsInSilenceWithoutTouchingTheMusic()
    {
        var p = new Program { QuietFrom = 48000, QuietTo = 96000 }; using var d = new LiveDecoder(p) { Playing = true, Ahead = 40000 }; var x = new int[2048]; p.Made = 1000; Assert.Equal(1000, d.Read(x)); // music is left alone
        Assert.Equal(p.At(500), BitConverter.Int32BitsToSingle(x[1000])); p.Taken = 50000; p.Made = 51000; Assert.Equal(0, d.Read(x)); Assert.Equal(1000, d.Trimmed); Assert.Equal(0, d.Slips);
        d.Ahead = 1000; p.Made = 51500; Assert.True(d.Read(x) > 500); Assert.True(d.Padded > 0);
    }

    [Fact]
    public void ReadsTheLastFrameBeforeTheBufferWraps() { var p = new Program { Made = 5 }; using var d = new LiveDecoder(p) { Playing = true, Ahead = 12000 }; Assert.Equal(1, d.Read(new int[2])); }

    [Fact]
    public void PlaysThroughTheEngineUnchangedAndSurvivesASilentStart()
    {
        var p = new Program(); FakeSink? sink = null; using var player = new PlayerEngine(new(), (_, _) => sink = new FakeSink(new(48000, 2, 24, 24)));
        using var stop = new CancellationTokenSource(); var clock = new Thread(() => { Thread.Sleep(200); var sw = System.Diagnostics.Stopwatch.StartNew(); while (!stop.IsCancellationRequested) { Volatile.Write(ref p.Made, (long)(sw.Elapsed.TotalSeconds * 48000)); Thread.Sleep(5); } }) { IsBackground = true }; clock.Start();
        player.Play(new("live", "") { Live = p }); Thread.Sleep(1600); var status = player.Status; var seen = new float[2048]; player.ReadVisual(seen); stop.Cancel(); player.Stop();
        Assert.Equal(PlayState.Playing, status.State); Assert.Equal(0, status.Underruns); Assert.Contains(seen, v => v > .2f); Assert.False(status.Signal!.BitPerfect);
        int Sample(int i) => (sink!.Capture[i * 6] << 8 | sink.Capture[i * 6 + 1] << 16 | sink.Capture[i * 6 + 2] << 24) >> 8;
        Assert.True(sink!.Count / 6 > 40000); for (int i = 1000; i < 40000; i++) Assert.True(Math.Abs(Sample(i) - p.At(i) * 8388608) <= 2, $"frame {i}");
    }
}
