using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Faceplate.Engine;
using Xunit;

namespace Engine.Tests;

internal sealed class FakeSink(EndpointFormat format, int size = 257) : ISink
{
    public EndpointFormat Format => format;
    public string Name => "In-memory";
    public OutputMode Mode => OutputMode.Exclusive;
    public string? Fallback => null;
    public int BufferFrames => size;
    internal readonly byte[] Capture = new byte[format.Rate * format.Bytes * 3];
    internal int Count;
    internal volatile bool Closed;
    public void Run(Renderer renderer)
    {
        var buffer = new byte[size * Format.Bytes];
        long origin = Stopwatch.GetTimestamp();
        while (!renderer.Halt)
        {
            renderer.Clock(Math.Max(0, renderer.Submitted - size));
            renderer.Render(buffer);
            if (Count + buffer.Length <= Capture.Length)
            {
                buffer.CopyTo(Capture, Count);
                Count += buffer.Length;
            }
            double delay = (double)renderer.Submitted / format.Rate - Stopwatch.GetElapsedTime(origin).TotalSeconds;
            if (delay > 0) Thread.Sleep((int)(delay*1000));
        }
    }
    public void Dispose() => Closed = true;
}

public class PlaybackTests
{
    [Fact]
    public void CountdownPreparesTheFileButHoldsTheFirstSample()
    {
        using var fixture = new Fixtures();
        var path = fixture.Generate("count", "sine=r=44100:f=500:d=0.9", "-ac 2 -sample_fmt s16");
        var outline = new AudioFiles().Outline(path, default);
        Assert.Equal(45, outline.Length);
        Assert.All(outline, x => Assert.InRange(x, 55, 62));
        var sink = new FakeSink(new(44100, 2, 16, 16));
        using var player = new PlayerEngine(new(), (_, _) => sink);
        long at = Stopwatch.GetTimestamp() + Stopwatch.Frequency / 2;
        player.Play(new("game", path) { StartAt = at });
        Assert.True(SpinWait.SpinUntil(() => player.Status.Signal != null, 2000));
        Assert.Equal(0, sink.Count);
        Assert.True(SpinWait.SpinUntil(() => Volatile.Read(ref sink.Count) > 0, 2000));
        Assert.True(Stopwatch.GetTimestamp() >= at);
        Assert.True(player.Status.Signal!.BitPerfect);
    }

    [Fact]
    public void GaplessLateReplacement()
    {
        using var fixture = new Fixtures();
        string source = fixture.Generate("all", "anoisesrc=r=44100:d=0.75:seed=17", "-ac 2 -sample_fmt s16");
        string a = fixture.PathFor("first.flac"), b = fixture.PathFor("second.flac");
        Fixtures.Run($"-i \"{source}\" -af atrim=end_sample=22439 \"{a}\"");
        Fixtures.Run($"-i \"{source}\" -af atrim=start_sample=22439 \"{b}\"");
        var expected = fixture.Reference(source).Select(x => (short)(x >> 16)).ToArray();
        var sink = new FakeSink(new(44100, 2, 16, 16));
        using var end = new ManualResetEventSlim();
        using var player = new PlayerEngine(new(), (_, _) => sink);
        var played = new ConcurrentQueue<string>();
        player.TrackStarted += t => played.Enqueue(t.Id);
        player.TrackFailed += (_, msg) => played.Enqueue(msg);
        player.QueueEnded += end.Set;
        player.Play(new("a", a));
        player.SetNext(new("discard", source));
        Assert.True(SpinWait.SpinUntil(() => player.Status.PositionSec > .35, 3000));
        Assert.True(player.Status.Signal!.BitPerfect);
        player.SetNext(new("b", b));
        Assert.True(end.Wait(3000));
        Assert.Equal(new[] { "a", "b" }, played.ToArray());
        Assert.Equal(0, player.Status.Underruns);
        Assert.True(MemoryMarshal.AsBytes(expected.AsSpan()).SequenceEqual(sink.Capture.AsSpan(0, expected.Length*2)));
    }

    [Theory]
    [InlineData(44100, false)]
    [InlineData(48000, true)]
    public void NoAllocationAndVisualClock(int rate, bool effect)
    {
        using var fixture = new Fixtures();
        string path = fixture.Generate("tone", "sine=r=44100:f=500:d=0.9", "-ac 2 -sample_fmt s16");
        var output = new FakeSink(new(rate, 2, 24, 24));
        var cfg = new EngineSettings { VolumeDb = effect ? -20 : 0, EqEnabled = effect, EqBandsDb = [1, 2, 3] };
        var converter = effect ? new Sinc(44100, rate) : null;
        using var feed = new Feed(new("a", path), new Flac(path), 0, cfg, output, converter?.Half ?? 0);
        while (feed.Fill()) { }
        var r = new Renderer(feed, output, converter, false);
        var buffer = new byte[output.Format.Bytes * 512];
        var visual = new float[8192];
        r.Render(buffer);
        r.Visual(visual);
        // .NET sometimes allocates once by itself when code runs for the first time. Anything playback allocates would show in every round.
        long allocated = long.MaxValue;
        for (int round = 0; round < 3; round++)
        {
            long before = GC.GetAllocatedBytesForCurrentThread();
            for (int i = 0; i < 15; i++)
            {
                r.Render(buffer);
                r.Visual(visual);
            }
            allocated = Math.Min(allocated, GC.GetAllocatedBytesForCurrentThread() - before);
        }
        Assert.Equal(0, allocated);
        Assert.True(visual.AsSpan().IndexOfAnyExcept(0f) < 0);
        r.Clock(8192);
        r.Visual(visual);
        Assert.InRange(visual.Max(), .05, .2);
        Assert.InRange(r.At(8192).Seconds, 8192d / rate - 1e-8, 8192d / rate + 1e-8);
    }

    [Fact]
    public void PauseSeekAndSettings()
    {
        using var fixture = new Fixtures();
        var path = fixture.Generate("a", "sine=r=48000:d=2", "-ac 2 -sample_fmt s16");
        var sink = new FakeSink(new(48000, 2, 16, 16));
        var opens = 0;
        using var p = new PlayerEngine(new(), (_, _) =>
        {
            Interlocked.Increment(ref opens);
            return new FakeSink(sink.Format);
        });
        p.Play(new("a", path));
        Assert.True(SpinWait.SpinUntil(() => p.Status.PositionSec > .05, 2000));
        p.Configure(new() { VolumeDb = -12, EqEnabled = true, EqBandsDb = [2] });
        Assert.True(SpinWait.SpinUntil(() => p.Status.Signal?.Dithered == true, 2000));
        Assert.Equal(1, opens);
        p.Pause();
        Assert.True(SpinWait.SpinUntil(() => p.Status.State == PlayState.Paused, 2000));
        p.Seek(1.25);
        Assert.True(SpinWait.SpinUntil(() => p.Status.PositionSec == 1.25, 2000));
        var zero = new float[8192];
        p.ReadVisual(zero);
        Assert.True(zero.AsSpan().IndexOfAnyExcept(0f) < 0);
        p.Resume();
        Assert.True(SpinWait.SpinUntil(() => p.Status.PositionSec > 1.3, 2000));
        p.Stop();
        Assert.True(SpinWait.SpinUntil(() => p.Status.State == PlayState.Stopped, 2000));
    }

    [Fact]
    public void ContinuousResamplingAcrossSplit()
    {
        using var f = new Fixtures();
        string whole = f.Generate("continuous", "sine=r=44100:d=0.41:f=3997", "-ac 2 -sample_fmt s16");
        string a = f.PathFor("a.flac"), b = f.PathFor("b.flac");
        Fixtures.Run($"-i \"{whole}\" -af atrim=end_sample=8913 \"{a}\"");
        Fixtures.Run($"-i \"{whole}\" -af atrim=start_sample=8913 \"{b}\"");
        var sink = new FakeSink(new(48000, 2, 32, 32, true));
        var sinc = new Sinc(44100, 48000);
        Feed Loaded(string path)
        {
            var feed = new Feed(new(path, path), new Flac(path), 0, new(), sink, sinc.Half);
            while (feed.Fill()) { }
            return feed;
        }
        using var first = Loaded(a);
        using var second = Loaded(b);
        using var reference = Loaded(whole);
        first.Next = second;
        var split = new Renderer(first, sink, sinc, false);
        var single = new Renderer(reference, sink, sinc, false);
        byte[] joined = new byte[21000 * 8], expected = new byte[joined.Length];
        split.Render(joined);
        single.Render(expected);
        Assert.Equal(19680, split.End);
        Assert.Equal(single.End, split.End);
        Assert.True(joined.AsSpan().SequenceEqual(expected));
    }

    [Fact]
    public void ChangedRateReopensAndRepeatCanUseSameId()
    {
        using var f = new Fixtures();
        var a = f.Generate("a", "sine=r=44100:d=0.16", "-ac 2 -sample_fmt s16");
        var b = f.Generate("b", "sine=r=48000:d=0.16", "-ac 2 -sample_fmt s16");
        var rates = new ConcurrentQueue<int>();
        var heard = new ConcurrentQueue<string>();
        using var done = new ManualResetEventSlim();
        using var player = new PlayerEngine(new(), (source, _) =>
        {
            rates.Enqueue(source.SampleRate);
            return new FakeSink(new(source.SampleRate, 2, 16, 16));
        });
        player.QueueEnded += done.Set;
        player.TrackStarted += t =>
        {
            heard.Enqueue(t.Id);
            if (heard.Count == 2) player.SetNext(new("second", b));
        };
        player.Play(new("first", a));
        player.SetNext(new("first", a));
        Assert.True(done.Wait(3000));
        Assert.Equal(new[] { "first", "first", "second" }, heard.ToArray());
        Assert.Equal(new[] { 44100, 48000 }, rates.ToArray());
    }

    sealed class Invalidated : ISink
    {
        public EndpointFormat Format => new(44100, 2, 16, 16);
        public string Name => "Invalidated";
        public OutputMode Mode => OutputMode.Exclusive;
        public string? Fallback => null;
        public int BufferFrames => 256;
        public void Dispose() { }
        public void Run(Renderer renderer) => throw new COMException("Device lost", unchecked((int)0x88890004));
    }

    [Fact]
    public void DeviceLossStopsAndReports()
    {
        using var f = new Fixtures();
        var path = f.Generate("a", "sine=r=44100:d=0.15", "-ac 2 -sample_fmt s16");
        using var player = new PlayerEngine(new(), (_, _) => new Invalidated());
        string? message = null;
        player.TrackFailed += (_, error) => Volatile.Write(ref message, error);
        player.Play(new("a", path));
        Assert.True(SpinWait.SpinUntil(() => Volatile.Read(ref message) != null, 2500));
        Assert.Contains("disconnected", message);
        Assert.Equal(PlayState.Stopped, player.Status.State);
    }

    [Fact]
    public void ConcurrentCommands()
    {
        using var files = new Fixtures();
        var path = files.Generate("stress", "sine=r=44100:d=1", "-ac 2 -sample_fmt s16");
        var sinks = new ConcurrentBag<FakeSink>();
        var errors = new ConcurrentQueue<string>();
        using var player = new PlayerEngine(new(), (_, _) =>
        {
            var sink = new FakeSink(new(44100, 2, 16, 16));
            sinks.Add(sink);
            return sink;
        });
        var song = new TrackSource("one", path);
        player.TrackFailed += (_, error) => errors.Enqueue(error);
        player.Play(song);
        Assert.True(SpinWait.SpinUntil(() => player.Status.PositionSec > .03, 2000));
        Parallel.For(0, 6, thread =>
        {
            Random rng = new(thread);
            float[] outData = new float[8192];
            for (int i = 0; i < 240; i++)
            {
                switch (rng.Next(9))
                {
                    case 0: player.Play(song); break;
                    case 1: player.SetNext(new("two", path)); break;
                    case 2: player.Seek(rng.NextDouble()); break;
                    case 3: player.Pause(); break;
                    case 4: player.Resume(); break;
                    case 5: player.Stop(); break;
                    case 6: player.Configure(new() { VolumeDb = -rng.Next(80) }); break;
                    case 7: player.SetNext(null); break;
                    case 8: player.ReadVisual(outData); break;
                }
                if (i % 5 == 0) Thread.Sleep(2);
                if (i == 235) player.Dispose();
            }
        });
        Assert.True(player.WaitForShutdown(3000));
        Assert.All(sinks, sink => Assert.True(sink.Closed));
        Assert.Empty(errors);
    }

    [Theory, InlineData(".flac"), InlineData(".mp3")]
    public void SongsStayWritableWhileOpenAndHalfWrittenOnesAreRefused(string kind)
    {
        using var f = new Fixtures(); string path = f.Generate("share", "sine=frequency=440:duration=1", "", kind);
        using (Decoder.Open(path)) using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite)) { }
        using var ripper = new FileStream(path, FileMode.Open, FileAccess.Write, FileShare.Read);
        Assert.Contains("still being written", Assert.Throws<IOException>(() => Decoder.Open(path)).Message);
    }
}
