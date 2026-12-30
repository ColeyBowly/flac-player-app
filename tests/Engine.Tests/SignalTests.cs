using Faceplate.Engine;
using Xunit;
using Xunit.Abstractions;

namespace Engine.Tests;

public class SignalTests(ITestOutputHelper log)
{
    [Theory]
    [InlineData(44100, 48000, 997)]
    [InlineData(44100, 48000, 20000)]
    [InlineData(48000, 44100, 20000)]
    [InlineData(96000, 44100, 22300)]
    [InlineData(192000, 48000, 24000)]
    [InlineData(96000, 44100, 30000)]
    public void Resampler(int input, int output, int frequency)
    {
        var sinc = new Sinc(input, output);
        double[] source = new double[input + 2 * sinc.Half];
        double phase = .732;
        for (int i = 0; i < source.Length; i++)
            source[i] = Math.Sin(2 * Math.PI * frequency * (i + 1 - sinc.Half) / input + phase);
        double residual = 0, projection = 0, quadrature = 0;
        double[] samples = new double[output];
        bool stop = frequency >= output / 2;
        for (int i = 0; i < output; i++)
        {
            long time = (long)i * input;
            double y = sinc.Filter(source.AsSpan((int)(time / output)), (int)(time % output));
            double ideal = stop ? 0 : Math.Sin(2 * Math.PI * frequency * i / output + phase);
            residual += (y - ideal) * (y - ideal);
            samples[i] = y;
            quadrature += y * Math.Cos(2 * Math.PI * frequency * i / output + phase);
            projection += ideal * y;
        }
        double error = 10 * Math.Log10(2 * residual / output);
        double response = 20 * Math.Log10(2 * projection / output);
        if (stop) log.WriteLine($"Alias {error:F2} dB");
        else
        {
            double noise = 0;
            for (int i = 0; i < output; i++)
            {
                double w = 2 * Math.PI * frequency * i / output + phase;
                double fundamental = (Math.Sin(w)*projection + Math.Cos(w)*quadrature) * 2 / output;
                noise += Math.Pow(samples[i] - fundamental, 2);
            }
            double thdn = 10 * Math.Log10(noise * output / (2 * (projection*projection + quadrature*quadrature)));
            log.WriteLine($"Gain error {response:G4} dB, THD+N {thdn:F2} dB, total error {error:F2} dB");
            Assert.True(thdn < -120);
            Assert.InRange(response, -.00001, .00001);
        }
        Assert.True(error < -120);
    }

    static readonly EndpointFormat format = new(48000, 2, 16, 16);
    static Plan PlanFor(EngineSettings settings) =>
        new(settings, new("", "", 6, null, .8), new(48000, 16, 2), "FLAC", true, format, OutputMode.Exclusive, "Test", null);

    [Fact]
    public void OutputFormats()
    {
        var choices = Wasapi.Candidates(new(44100, 24, 2), 48000).Select(w => w.Format).Distinct().ToArray();
        Assert.Equal(new EndpointFormat(44100, 2, 24, 24), choices[0]);
        Assert.Equal(new EndpointFormat(44100, 2, 32, 24), choices[1]);
        Assert.Equal(88200, choices.First(f => f.Rate != 44100).Rate);
        Assert.True(Array.FindIndex(choices, f => f.Rate == 88200) < Array.FindIndex(choices, f => f.Rate == 48000));
        Span<byte> word = stackalloc byte[4];
        Dsp.Pack(word, unchecked((int)0xfedcba00), 3);
        Assert.True(word[..3].SequenceEqual(new byte[] { 0xba, 0xdc, 0xfe }));
        Dsp.Pack(word, unchecked((int)0xfedcba00), 4);
        Assert.True(word.SequenceEqual(new byte[] { 0, 0xba, 0xdc, 0xfe }));
        Dsp.Pack(word, unchecked((int)0xfedcba98), 4);
        Assert.True(word.SequenceEqual(new byte[] { 0x98, 0xba, 0xdc, 0xfe }));
        var path = new Plan(new(), new("", ""), new(44100,16,2), "FLAC", true,
            new(48000,2,32,32,true), OutputMode.Shared, "Fake", "In use").Path;
        Assert.False(path.BitPerfect);
        Assert.True(path.Resampled);
        Assert.False(path.Dithered);
        Assert.Equal("In use", path.FallbackReason);
    }

    [Fact]
    public void Dither()
    {
        var dsp = new Dsp(format);
        double sum = 0, squares = 0;
        for (int i = 0; i < 500000; i++)
        {
            int v = dsp.Quantize(0, true) >> 16;
            sum += v;
            squares += v*v;
        }
        Assert.InRange(sum / 500000, -.005, .005);
        Assert.InRange(squares / 500000, .245, .255);
        Assert.Equal(0, dsp.Quantize(0, false));
        Assert.Equal(int.MinValue, dsp.Quantize(-1.2, true));
        Assert.Equal(1, dsp.Clipped);
    }

    [Fact]
    public void EqAndRamps()
    {
        var dsp = new Dsp(format);
        var bands = new double[10];
        bands[5] = 6;
        dsp.Update(PlanFor(new() { EqEnabled = true, EqBandsDb = bands }));
        double total = 0;
        Span<double> frame = stackalloc double[2];
        for (int i = 0; i < 48000; i++)
        {
            frame[0] = Math.Sin(2 * Math.PI * i / 48);
            dsp.Process(frame);
            if (i >= 24000) total += frame[0] * frame[0];
        }
        Assert.InRange(10 * Math.Log10(total / 12000), 5.99999, 6.00001);
        dsp.Update(PlanFor(new() { VolumeDb = double.NegativeInfinity }));
        double vol = 1;
        for (int i = 0; i < 480; i++)
        {
            frame[0] = .25;
            double next = dsp.Process(frame);
            Assert.InRange(vol - next, .002, .0021);
            vol = next;
        }
        Assert.Equal(0, vol);
        Assert.Equal(.25, frame[0]);
        Assert.True(PlanFor(new()).Path.BitPerfect);
        Assert.InRange(PlanFor(new() { ReplayGain = ReplayGainMode.Track }).Gain, 1.24999, 1.25001);
    }
}
