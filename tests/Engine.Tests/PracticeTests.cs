using Faceplate.Engine;
using Xunit;

namespace Engine.Tests;

public class PracticeTests
{
    const int Rate = 44100;
    sealed class Tone(bool floating) : Decoder
    {
        int frame;
        public static Tone Create(bool floating) => new(floating) { Format = new(Rate, 32, 2, floating) };
        public override void Dispose() { }
        public override void Seek(long at) => frame = (int)at;
        public override int Read(Span<int> output)
        {
            int n = Math.Min(317, output.Length / 2);
            for (int i = 0; i < n; i++, frame++)
            {
                float x = .7f * (float)Math.Sin(2 * Math.PI * 440 * frame / Rate);
                output[2*i] = floating ? BitConverter.SingleToInt32Bits(x) : (int)(x * int.MaxValue);
                output[2*i+1] = floating ? BitConverter.SingleToInt32Bits(-x) : -output[2*i];
            }
            return n;
        }
    }

    [Theory]
    [InlineData(50, false)]
    [InlineData(55, false)]
    [InlineData(60, true)]
    [InlineData(65, false)]
    [InlineData(70, true)]
    [InlineData(75, false)]
    [InlineData(80, true)]
    [InlineData(85, false)]
    [InlineData(90, true)]
    [InlineData(95, false)]
    [InlineData(100, true)]
    public void PitchDurationSeamAndStereo(int speed, bool floating)
    {
        using var loop = new PracticeDecoder(Tone.Create(floating), new(.101, 1.154, speed));
        int period = (int)Math.Round((Math.Round(1.154 * Rate) - Math.Round(.101 * Rate)) * 100 / speed);
        Assert.Equal(period, loop.Period);
        int[] data = new int[period * 4];
        Assert.Equal(period * 2, loop.Read(data));
        Assert.True(data.AsSpan(0, period * 2).SequenceEqual(data.AsSpan(period * 2)));
        double Value(int i) => floating ? BitConverter.Int32BitsToSingle(data[i]) : data[i] / (double)int.MaxValue;
        int cycles = 0;
        for (int i = 2; i < period * 2; i += 2)
        {
            if (Value(i) > 0 && Value(i - 2) <= 0) cycles++;
            Assert.InRange(Math.Abs(Value(i) + Value(i+1)), 0, 1e-7);
        }
        Assert.InRange(cycles * (double)Rate / period, 436, 444);
        for (int i = period - 200; i < period + 200; i++)
            Assert.InRange(Math.Abs(Value(i * 2) - Value(i * 2 - 2)), 0, .05);
    }

    sealed class MemorySink(int rate, OutputMode mode) : ISink
    {
        public EndpointFormat Format { get; } = new(rate, 2, 24, 24);
        public OutputMode Mode => mode;
        public string Name => "Test";
        public string? Fallback => null;
        public int BufferFrames => 240;
        public void Run(Renderer r) => throw new NotSupportedException();
        public void Dispose() { }
    }

    [Theory]
    [InlineData(OutputMode.Shared, 48000)]
    [InlineData(OutputMode.Exclusive, 44100)]
    public void ClockRunsAcrossRepeats(OutputMode mode, int rate)
    {
        var track = new TrackSource("practice", "") { Practice = new(.1, .45, 70) };
        var d = new PracticeDecoder(Tone.Create(false), track.Practice);
        using var output = new MemorySink(rate, mode);
        var converter = rate == Rate ? null : new Sinc(Rate, rate);
        using var feed = new Feed(track, d, 0, new(), output, converter?.Half ?? 0);
        var renderer = new Renderer(feed, output, converter, false);
        var bytes = new byte[output.Format.Bytes * rate / 10];
        for (int i = 1; i <= 15; i++)
        {
            while (feed.Fill()) { }
            renderer.Render(bytes);
            Assert.Equal(i * .1, renderer.At(renderer.Submitted).Seconds, 6);
            Assert.Contains(bytes, b => b != 0);
        }
        Assert.Equal(0, renderer.Underruns);
        Assert.False(feed.Plan.Path.BitPerfect);
    }

    [Fact]
    public void UnityCopiesSamplesOutsideFourMillisecondSeam()
    {
        using var loop = new PracticeDecoder(Tone.Create(false), new(.1, 1.1, 100));
        using var file = Tone.Create(false);
        file.Seek(Rate / 10);
        int[] expected = new int[Rate * 2], actual = new int[Rate * 2];
        for (int i = 0; i < expected.Length;) i += file.Read(expected.AsSpan(i)) * 2;
        loop.Read(actual);
        int edge = Rate / 250 * 2;
        Assert.True(expected.AsSpan(edge, expected.Length - 2 * edge).SequenceEqual(actual.AsSpan(edge, actual.Length - 2 * edge)));
        loop.Seek(Rate + 500);
        loop.Read(actual.AsSpan(0, 100));
        Assert.True(expected.AsSpan(1000, 100).SequenceEqual(actual.AsSpan(0, 100)));
    }
}
