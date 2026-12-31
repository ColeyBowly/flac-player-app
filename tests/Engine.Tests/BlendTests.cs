using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using Faceplate.Engine;
using Xunit;
using Xunit.Abstractions;

namespace Engine.Tests;

public class BlendTests(ITestOutputHelper log)
{
    const int Rate = 8000;
    static readonly EngineSettings Settings = new() { SongChange = SongChange.Blend, BlendSeconds = 2 };
    static TrackSource Song(Fixtures files, string id, Func<int, short> level, bool right = false,
        int seconds = 8, int rate = Rate, int bits = 16)
    {
        var path = files.PathFor(id + ".wav");
        using var w = new BinaryWriter(File.Create(path));
        int bytes = 2 * bits / 8, frames = seconds * rate;
        w.Write("RIFF"u8); w.Write(36 + frames * bytes); w.Write("WAVEfmt "u8); w.Write(16);
        w.Write((short)1); w.Write((short)2); w.Write(rate); w.Write(rate * bytes); w.Write((short)bytes);
        w.Write((short)bits); w.Write("data"u8); w.Write(frames * bytes);
        for (int i = 0; i < frames; i++)
        {
            if (bits == 24) w.Write((byte)0);
            w.Write(right ? (short)0 : level(i));
            if (bits == 24) w.Write((byte)0);
            w.Write(right ? level(i) : (short)0);
        }
        return new(id, path);
    }

    static (short[] Pcm, Renderer.Stamp Mid) Render(TrackSource a, TrackSource b, Blend? mix)
    {
        var sink = new FakeSink(new(Rate, 2, 16, 16));
        using var first = new Feed(a, Decoder.Open(a), 0, Settings, sink, 0);
        using var second = new Feed(b, Decoder.Open(b), (double)(mix?.Resume ?? 0) / Rate, Settings, sink, 0) { Intro = mix };
        first.Next = second;
        var r = new Renderer(first, sink, null, false);
        var output = new short[(int)((first.Info.Duration + second.Info.Duration) * Rate * 2)];
        var mid = mix == null ? 0 : mix.Start + mix.Length / 2 + 1;
        Renderer.Stamp stamp = default;
        for (int i = 0; i < output.Length; i += 256)
        {
            first.Fill(); second.Fill();
            r.Render(MemoryMarshal.AsBytes(output.AsSpan(i, Math.Min(256, output.Length - i))));
            if (i / 2 < mid && r.Submitted >= mid) stamp = r.At(mid);
        }
        Assert.Equal(0, r.Underruns);
        return (r.End < 0 ? output : output[..(int)(r.End * 2)], stamp);
    }

    [Fact]
    public void DirectIsExactOutsideOverlapAndSkipsOnlyEdgeSilence()
    {
        using var files = new Fixtures();
        var a = Song(files, "a", i => (short)(i < 7 * Rate ? 12000 : 0));
        var b = Song(files, "b", i => (short)(i < Rate ? 0 : 12000), true);
        var baseline = Render(a, b, null).Pcm;
        var expected = new short[16 * Rate * 2];
        for (int i = 0; i < 7 * Rate; i++) expected[2 * i] = expected[2 * (i + 9 * Rate) + 1] = 12000;
        Assert.True(expected.AsSpan().SequenceEqual(baseline));
        Assert.Null(Blend.Prepare(a, b, new(), default));
        Assert.Null(Blend.Prepare(a, b with { Gapless = true }, Settings, default));
        Assert.Null(Blend.Prepare(a, a, Settings, default));
        var mix = Assert.IsType<Blend>(Blend.Prepare(a, b, Settings, default));
        var (pcm, mid) = Render(a, b, mix);
        Assert.Equal(12 * Rate * 2, pcm.Length);
        Assert.Equal(b, mid.Info!.Track);
        Assert.InRange(mid.Seconds, 2, 2.001);
        Assert.True(pcm.AsSpan(0, 10 * Rate).SequenceEqual(baseline.AsSpan(0, 10 * Rate)));
        Assert.True(pcm.AsSpan(14 * Rate).SequenceEqual(baseline.AsSpan(22 * Rate)));
        for (int i = 10 * Rate; i <= 14 * Rate; i += 2)
        {
            Assert.InRange(Math.Sqrt((double)pcm[i] * pcm[i] + pcm[i + 1] * pcm[i + 1]), 11997, 12003);
            Assert.InRange(Math.Abs(pcm[i] - pcm[i - 2]), 0, 5);
            Assert.InRange(Math.Abs(pcm[i + 1] - pcm[i - 1]), 0, 5);
        }
    }

    [Theory]
    [InlineData(120, 124)]
    [InlineData(123, 119)]
    [InlineData(98, 101)]
    public void BeatsLandTogether(int slow, int fast)
    {
        using var files = new Fixtures();
        static short Click(int i, int bpm, int delay)
        {
            double t = (i - delay) * bpm / (60d * Rate);
            return t < 0 || t - Math.Floor(t) > .012 ? (short)0 : (short)((int)t % 4 == 0 ? 18000 : 10000);
        }
        var a = Song(files, "out", i => Click(i, slow, 1733), seconds: 24);
        var b = Song(files, "in", i => Click(i, fast, 2911), true, 24);
        var cfg = Settings with { SongChange = SongChange.OnBeat, BlendSeconds = 6 };
        var mix = Assert.IsType<Blend>(Blend.Prepare(a, b, cfg, default));
        Assert.InRange((double)(mix.Resume - mix.Head) / mix.Length, (double)slow / fast - .002, (double)slow / fast + .002);
        var pcm = Render(a, b, mix).Pcm;
        double max = 0;
        int clicks = 0;
        for (int i = (int)mix.Start + Rate / 4; i < mix.End - Rate / 10; i++)
        {
            if (pcm[2 * i + 1] < 400) continue;
            int near = i - Rate / 25;
            while (near < i + Rate / 25 && pcm[2 * near] < 100) near++;
            max = Math.Max(max, 1000d * Math.Abs(near - i) / Rate);
            clicks++;
            i += Rate / 5;
        }
        log.WriteLine($"{slow} to {fast} BPM, {clicks} clicks, maximum miss {max:F2} ms");
        Assert.True(clicks >= 8);
        Assert.True(max < 15);
    }

    [Fact]
    public void BeatModeNeedsTwoCloseConfidentPulsesAndFollowsTheFade()
    {
        using var files = new Fixtures();
        var cfg = Settings with { SongChange = SongChange.OnBeat, BlendSeconds = 4 };
        var a = Song(files, "out", i => (short)(i % 4000 < 80 ? 15000 : 1000), seconds: 20);
        var b = Song(files, "in", i => (short)(i % 3900 < 80 ? 15000 : 1000), true, 20);
        var fading = Song(files, "fade", i => (short)((i % 4000 < 80 ? 15000 : 1000) / (i < Rate * 15 ? 1 : 8)), seconds: 20);
        var plain = Song(files, "flat", _ => 1234, seconds: 20);
        var distant = Song(files, "fast", i => (short)(i % 3200 < 80 ? 15000 : 1000), seconds: 20);
        foreach (var target in new[] { plain, distant })
        {
            var normal = Blend.Prepare(a, target, cfg with { SongChange = SongChange.Blend }, default)!;
            var fallback = Blend.Prepare(a, target, cfg, default)!;
            Assert.Equal(normal.Start, fallback.Start);
            Assert.Equal(normal.Resume, fallback.Resume);
            Assert.True(normal.Samples.AsSpan().SequenceEqual(fallback.Samples));
        }
        var hardEnd = Blend.Prepare(a, b, cfg, default)!;
        var fade = Blend.Prepare(fading, b, cfg, default)!;
        Assert.True(fade.Start < hardEnd.Start - Rate);
        Assert.InRange(fade.Start, 12 * Rate, 14 * Rate);
    }

    [Fact]
    public void TempoAdjustmentKeepsPitchAndJoinsTheUnchangedWave()
    {
        using var files = new Fixtures();
        var a = Song(files, "out", i => (short)(i % 4000 < 48 ? 15000 : 0), seconds: 18);
        static short Wave(long i) => (short)(i % 3871 < 48 ? 15000 : 5000 * Math.Sin(2 * Math.PI * 440 * i / Rate));
        var b = Song(files, "in", i => Wave(i), true, 18);
        var mix = Blend.Prepare(a, b, Settings with { SongChange = SongChange.OnBeat, BlendSeconds = 5 }, default)!;
        Assert.InRange((double)(mix.Resume - mix.Head) / mix.Length, .965, .97);
        int crossings = 0;
        for (int i = 3; i < mix.Samples.Length; i += 2)
            if (mix.Samples[i - 2] < 0 && mix.Samples[i] >= 0) crossings++;
        Assert.InRange(crossings / 5d, 431, 442);
        var pcm = Render(a, b, mix).Pcm;
        int join = (int)mix.End * 2 + 1;
        // A drum hit can land right on the join. Measure only added discontinuity.
        int step = Wave(mix.Resume) - Wave(mix.Resume - 1);
        Assert.InRange(Math.Abs(pcm[join] - pcm[join - 2] - step), 0, 2);
        for (int i = 0; i < Rate; i++) Assert.Equal(Wave(mix.Resume + i), pcm[join + 2 * i]);
    }

    [Fact]
    public void ResampledBlendUsesOneClockAndAllocatesNothingInRender()
    {
        using var files = new Fixtures();
        var a = Song(files, "a", _ => 10000);
        var b = Song(files, "b", _ => 10000, true);
        var mix = Blend.Prepare(a, b, Settings, default)!;
        var sink = new FakeSink(new(11025, 2, 32, 32, true));
        var sinc = new Sinc(Rate, sink.Format.Rate);
        using var first = new Feed(a, Decoder.Open(a), 5, Settings, sink, sinc.Half);
        using var second = new Feed(b, Decoder.Open(b), 2, Settings, sink, sinc.Half) { Intro = mix };
        first.Next = second;
        var renderer = new Renderer(first, sink, sinc, false);
        var block = new float[256];
        long allocated = 0;
        for (int i = 0; i < 350; i++)
        {
            first.Fill(); second.Fill();
            long before = GC.GetAllocatedBytesForCurrentThread();
            renderer.Render(MemoryMarshal.AsBytes(block.AsSpan()));
            if (i > 0) allocated += GC.GetAllocatedBytesForCurrentThread() - before;
            if (i < 2) continue;
            for (int j = 0; j < block.Length; j += 2)
                Assert.InRange(Math.Sqrt(block[j] * block[j] + block[j + 1] * block[j + 1]), .304, .307);
            var now = renderer.At(renderer.Submitted);
            double t = (double)renderer.Submitted / sink.Format.Rate;
            Assert.Equal(t <= 2 ? a : b, now.Info!.Track);
            Assert.Equal(t <= 2 ? t + 5 : t - 1, now.Seconds, 6);
        }
        Assert.Equal(0, allocated);
        Assert.Equal(0, renderer.Underruns);
    }

    sealed class Stream : ILiveSource
    {
        public string Name => "live";
        public int Rate => 8000;
        public int Read(Span<float> stereo) => throw new InvalidOperationException();
    }

    [Fact]
    public void DifferentFormatsAndTinyTracksDoNotBlend()
    {
        using var files = new Fixtures();
        var a = Song(files, "a", _ => 1234);
        var live = new TrackSource("stream", "") { Live = new Stream() };
        Assert.Null(Blend.Prepare(live, a, Settings, default));
        Assert.Null(Blend.Prepare(a, live, Settings, default));
        foreach (var b in new[] { Song(files, "rate", _ => 321, rate: 16000),
            Song(files, "bits", _ => 321, bits: 24), Song(files, "tiny", _ => 321, seconds: 1) })
            Assert.Null(Blend.Prepare(a, b, Settings, default));
        var shortMix = Blend.Prepare(a, Song(files, "short", _ => 321, seconds: 3), Settings, default);
        Assert.Equal(Rate, shortMix!.Length);
    }

    [Theory]
    [InlineData(SongChange.Off, false, 16)]
    [InlineData(SongChange.Blend, true, 16)]
    [InlineData(SongChange.OnBeat, false, 24)]
    public void EngineKeepsTheOriginalSamplesAtProtectedBoundaries(SongChange mode, bool album, int bits)
    {
        using var files = new Fixtures();
        var a = Song(files, "a", i => (short)(i + 1), seconds: 2);
        var b = Song(files, "b", i => (short)(i + 70), true, 2, bits: bits) with { Gapless = album };
        var sinks = new ConcurrentQueue<FakeSink>();
        using var done = new ManualResetEventSlim();
        using var p = new PlayerEngine(Settings with { SongChange = mode }, (format, _) =>
        {
            var sink = new FakeSink(new(Rate, 2, format.BitDepth, format.BitDepth), 64);
            sinks.Enqueue(sink);
            return sink;
        });
        p.QueueEnded += done.Set;
        p.Play(a);
        p.SetNext(b);
        Assert.True(done.Wait(6000));
        Assert.Equal(bits == 16 ? 1 : 2, sinks.Count);
        var first = sinks.First().Capture.AsSpan();
        // FakeSink holds three seconds, enough for the entire boundary.
        var second = bits == 16 ? first[(Rate * 2 * 4)..] : sinks.Last().Capture;
        for (int i = 0; i < 2 * Rate; i++) Assert.Equal(i + 1, BitConverter.ToInt16(first[(4 * i)..]));
        for (int i = 0; i < Rate; i++) Assert.Equal(i + 70, BitConverter.ToInt16(second[((2 * i + 2) * (bits / 8) - 2)..]));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Interruptions(bool during)
    {
        using var files = new Fixtures();
        var a = Song(files, "a", _ => 16000, seconds: 4);
        var b = Song(files, "b", _ => 12000, true, 4);
        var c = Song(files, "c", _ => 9000, seconds: 4);
        var events = new ConcurrentQueue<string>();
        var errors = new ConcurrentQueue<string>();
        int opens = 0;
        using var p = new PlayerEngine(Settings, (f, _) =>
        {
            Interlocked.Increment(ref opens);
            return new FakeSink(new(f.SampleRate, 2, 16, 16), 64);
        });
        p.TrackStarted += t => events.Enqueue(t.Id);
        p.TrackFailed += (_, msg) => errors.Enqueue(msg);
        void Wait(Func<EngineStatus, bool> condition)
        {
            Assert.True(SpinWait.SpinUntil(() => condition(p.Status), 3000), $"{p.Status} {string.Join(", ", errors)}");
            Assert.Empty(errors);
        }
        void Begin()
        {
            p.Stop();
            Wait(s => s.State == PlayState.Stopped);
            events.Clear();
            p.Play(a, 2.1);
            p.SetNext(b);
            Wait(s => s.TrackId == a.Id && s.PositionSec > (during ? 2.85 : 2.42));
            Assert.Equal(!during, p.Status.Signal!.BitPerfect);
        }
        Begin();
        p.Pause();
        Wait(s => s.State == PlayState.Paused);
        double at = p.Status.PositionSec;
        p.Resume();
        Wait(s => s.State == PlayState.Playing && s.PositionSec > at + .04);
        Wait(s => s.TrackId == b.Id);
        Assert.InRange(p.Status.PositionSec, .65, .8);
        Assert.Contains("Blending songs", p.Status.Signal!.Changes);
        var visual = new float[64];
        p.ReadVisual(visual);
        Assert.InRange(visual[^2], .25f, .4f);
        Assert.InRange(visual[^1], .2f, .35f);
        p.SetNext(c);
        p.Pause();
        Wait(s => s.State == PlayState.Paused);
        p.Resume();
        Wait(s => s.State == PlayState.Playing && s.PositionSec > .85);
        Assert.Contains("Blending songs", p.Status.Signal!.Changes);
        Wait(s => s.Signal?.BitPerfect == true);
        Assert.Equal(new[] { "a", "b" }, events.ToArray());
        p.Seek(2.15);
        Wait(s => s.TrackId == c.Id);
        Assert.Equal(new[] { "a", "b", "c" }, events.ToArray());

        Begin();
        p.Seek(.2);
        Wait(s => s.TrackId == a.Id && s.PositionSec is > .2 and < .5 && s.Signal!.BitPerfect);
        Begin();
        p.Play(c);
        Wait(s => s.TrackId == c.Id);
        Assert.InRange(p.Status.PositionSec, 0, .1);
        Assert.DoesNotContain("b", events);
        Begin();
        p.SetNext(null);
        Wait(s => s.State == PlayState.Stopped);
        Assert.DoesNotContain("b", events);
        Begin();
        p.SetNext(c);
        Wait(s => s.TrackId == c.Id);
        Assert.DoesNotContain("b", events);
        Begin();
        int opened = opens;
        p.Configure(Settings with { DeviceId = "other" });
        Wait(s => opens > opened && s.TrackId == b.Id);
        Assert.InRange(p.Status.PositionSec, .65, .8);
        Assert.Equal(new[] { "a", "b" }, events.ToArray());
        p.SetNext(b);
        Wait(s => s.TrackId == b.Id && s.Signal!.BitPerfect && s.PositionSec is > .8 and < 1.3);
        Begin();
        p.Stop();
        Wait(s => s.State == PlayState.Stopped);
        Assert.DoesNotContain("b", events);
    }
}
