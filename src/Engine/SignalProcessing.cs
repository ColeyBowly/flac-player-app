using System.Numerics;
using static System.Buffers.Binary.BinaryPrimitives;

namespace Faceplate.Engine;

internal readonly record struct EndpointFormat(int Rate, int Channels, int Container, int Valid, bool Float = false)
{
    internal int Bytes => Channels * Container / 8;
    internal AudioFormat Public => new(Rate, Valid, Channels, Float);
}

// Linear phase, Kaiser-windowed sinc. Use the exact rational phase lattice
// for common rates, with interpolation between kernels for large coprime ratios.
internal sealed class Sinc
{
    readonly double[][] kernels;
    readonly int rate, phases;
    internal readonly int Half;

    public Sinc(int input, int output)
    {
        rate = output;
        int a = input, b = output;
        while (b != 0) (a, b) = (b, a % b);
        double ratio = Math.Min(1, (double)output / input);
        if (ratio < 1d / 64) throw new NotSupportedException("Sample-rate ratio exceeds 64:1.");
        Half = 8 * (int)Math.Ceiling(28 / ratio);
        phases = Math.Min(output / a, Math.Min(2048, 2_000_000 / Half));
        kernels = new double[phases + 1][];
        double fc = ratio * .954;
        for (int p = 0; p <= phases; p++)
        {
            double sum = 0;
            var row = kernels[p] = new double[Half * 2];
            for (int i = 0; i < row.Length; i++)
            {
                double x = i + 1 - Half - (double)p / phases;
                double t = x / Half;
                double window = I0(15.5 * Math.Sqrt(Math.Max(0, 1 - t * t)));
                double h = x == 0 ? fc : Math.Sin(Math.PI * x * fc) / (Math.PI * x);
                sum += row[i] = h * window;
            }
            for (int i = 0; i < row.Length; i++) row[i] /= sum;
        }
    }

    static double I0(double x)
    {
        double sum = 1, term = 1;
        for (int i = 1; i < 48; i++)
        {
            term *= x * x / (4 * i * i);
            sum += term;
            if (term < sum * 1e-17) break;
        }
        return sum;
    }

    static double Dot(ReadOnlySpan<double> samples, double[] row)
    {
        var v = Vector<double>.Zero;
        for (int i = 0; i < row.Length; i += Vector<double>.Count)
            v += new Vector<double>(samples[i..]) * new Vector<double>(row, i);
        return Vector.Sum(v);
    }

    internal double Filter(ReadOnlySpan<double> samples, int fraction)
    {
        long n = (long)fraction * phases;
        int phase = (int)(n / rate);
        long remainder = n % rate;
        double result = Dot(samples, kernels[phase]);
        return remainder == 0 ? result : result + (Dot(samples, kernels[phase+1]) - result) * remainder / rate;
    }
}

internal readonly record struct Peak(double B0, double B1, double B2, double A1, double A2)
{
    public static Peak At(double gain, double frequency, int rate)
    {
        if (frequency >= rate / 2d) return new(1, 0, 0, 0, 0);
        double w = 2 * Math.PI * frequency / rate;
        double a = Math.Pow(10, gain / 40);
        double alpha = Math.Sin(w) / (2 * Math.Sqrt(2)); // one octave, Q = sqrt(2)
        double scale = 1 / (1 + alpha / a);
        double middle = -2 * Math.Cos(w) * scale;
        return new((1 + alpha * a) * scale, middle, (1 - alpha * a) * scale, middle, (1 - alpha / a) * scale);
    }

    public Peak Towards(Peak target, double k) =>
        new(B0 + k*(target.B0-B0), B1 + k*(target.B1-B1), B2 + k*(target.B2-B2),
            A1 + k*(target.A1-A1), A2 + k*(target.A2-A2));
}

internal sealed class Plan
{
    internal readonly double Gain, Volume;
    internal readonly Peak[] Peaks = new Peak[10];
    internal readonly bool Equalize, Process, Reduce;
    internal readonly SignalPath Path;
    SignalPath? blending;
    internal SignalPath Blending => blending ??= Path with
    {
        BitPerfect = false, Dithered = Path.Output?.IsFloat == false && Volume != 0,
        Changes = ["Blending songs", .. Path.Changes]
    };

    internal Plan(EngineSettings settings, TrackSource track, AudioFormat source, string codec, bool lossless,
        EndpointFormat output, OutputMode mode, string device, string? fallback)
    {
        List<string> changes = [];
        bool resample = source.SampleRate != output.Rate;
        bool mix = source.Channels != output.Channels;
        if (track.Practice is { } loop) changes.Add($"Practice loop at {loop.Percent}%");
        if (!lossless) changes.Add("Lossy source file");
        if (mode == OutputMode.Shared) changes.Add("Windows shared mixer");
        if (resample) changes.Add($"Resampled to {output.Rate} Hz");
        if (mix) changes.Add($"{source.Channels} to {output.Channels} channels");
        var (db, peak) = settings.ReplayGain switch
        {
            ReplayGainMode.Track => (track.TrackGainDb, track.TrackPeak),
            ReplayGainMode.Album when track.AlbumGainDb.HasValue => (track.AlbumGainDb, track.AlbumPeak ?? track.TrackPeak),
            ReplayGainMode.Album => (track.TrackGainDb, track.TrackPeak),
            _ => (null, null)
        };
        double rg = db.HasValue && double.IsFinite(db.Value) ? Math.Clamp(db.Value, -100, 60) : 0;
        if (db.HasValue && peak is > 0 && double.IsFinite(peak.Value))
            rg = Math.Min(rg, -20 * Math.Log10(peak.Value));
        if (rg != 0) changes.Add($"ReplayGain {rg:+0.0;-0.0} dB");
        double preamp = double.IsFinite(settings.PreampDb) ? Math.Clamp(settings.PreampDb, -120, 36) : 0;
        if (preamp != 0) changes.Add($"Preamp {preamp:+0.0;-0.0} dB");
        Gain = Math.Pow(10, (rg + preamp) / 20);
        double volume = double.IsNaN(settings.VolumeDb) ? 0 : Math.Min(0, settings.VolumeDb);
        Volume = Math.Pow(10, volume / 20);
        if (volume != 0) changes.Add(Volume == 0 ? "Muted" : $"Volume at {volume:F1} dB");
        for (int i = 0; i < Peaks.Length; i++)
        {
            double gain = settings.EqEnabled && i < settings.EqBandsDb.Count ? settings.EqBandsDb[i] : 0;
            gain = double.IsFinite(gain) ? Math.Clamp(gain, -12, 12) : 0;
            double frequency = 31.25 * (1 << i);
            Peaks[i] = Peak.At(gain, frequency, output.Rate);
            Equalize |= gain != 0 && frequency < output.Rate * .5;
        }
        if (Equalize) changes.Add("Equalizer");
        Process = Equalize || Gain != 1 || Volume != 1;
        Reduce = !output.Float && (source.IsFloat || source.BitDepth > output.Valid);
        if (Reduce) changes.Add($"Reduced to {output.Valid} bits");
        if (source.IsFloat || output.Float) changes.Add("Floating-point path");
        // Pure duplication, reordering and zero padding introduce no rounding error.
        bool matrix = source.Channels > output.Channels || (source.Channels == 7 && output.Channels == 8);
        bool dither = Volume != 0 && !output.Float && (Reduce || Process || resample || matrix);
        if (dither) changes.Add("Dithered");
        Path = new(codec, lossless, source, output.Public, mode, device, changes.Count == 0, resample, dither, changes, fallback);
    }
}

internal sealed class Dsp
{
    struct History
    {
        double x1, x2, y1, y2;
        internal double Apply(double x, in Peak p)
        {
            double y = p.B0*x + p.B1*x1 + p.B2*x2 - p.A1*y1 - p.A2*y2;
            x2 = x1; x1 = x; y2 = y1; y1 = Math.Abs(y) < 1e-300 ? 0 : y;
            return y1;
        }
    }
    readonly History[] history;
    readonly Peak[] peaks = new Peak[10];
    readonly int ramp;
    readonly EndpointFormat format;
    Plan? target;
    int remaining;
    bool eq;
    double gain, volume;
    uint random = 0xc583a745;
    internal long Clipped;
    internal bool Changing => remaining > 0;

    internal Dsp(EndpointFormat output)
    {
        format = output;
        ramp = Math.Max(1, output.Rate / 100);
        history = new History[10 * output.Channels];
    }

    internal void Update(Plan plan)
    {
        if (ReferenceEquals(plan, target)) return;
        if (target == null)
        {
            plan.Peaks.CopyTo(peaks, 0);
            gain = plan.Gain;
            volume = plan.Volume;
            eq = plan.Equalize;
        }
        else if (gain != plan.Gain || volume != plan.Volume ||
            (eq || plan.Equalize) && !peaks.AsSpan().SequenceEqual(plan.Peaks))
        {
            eq |= plan.Equalize;
            remaining = ramp;
        }
        target = plan;
    }

    internal double Process(Span<double> frame)
    {
        if (remaining > 0)
        {
            var plan = target!;
            if (remaining == 1)
            {
                plan.Peaks.CopyTo(peaks, 0);
                gain = plan.Gain;
                volume = plan.Volume;
                eq = plan.Equalize;
                if (!eq) Array.Clear(history);
            }
            else
            {
                double k = 1d / remaining;
                gain += (plan.Gain - gain) * k;
                volume += (plan.Volume - volume) * k;
                if (eq)
                    for (int i = 0; i < 10; i++) peaks[i] = peaks[i].Towards(plan.Peaks[i], k);
            }
            remaining--;
        }
        for (int c = 0; c < frame.Length; c++)
        {
            double x = frame[c] * gain;
            if (eq)
                for (int j = 0; j < 10; j++) x = history[c * 10 + j].Apply(x, peaks[j]);
            frame[c] = x;
        }
        return volume;
    }

    double Uniform()
    {
        uint n = random;
        n ^= n << 13; n ^= n >> 17; n ^= n << 5;
        random = n;
        return n / 4294967296d;
    }

    internal int Quantize(double sample, bool dither)
    {
        if (sample > 1 || sample < -1) Clipped++;
        if (format.Float) return BitConverter.SingleToInt32Bits((float)Math.Clamp(sample, -1, 1));
        long scale = 1L << (format.Valid - 1);
        double x = sample * scale;
        if (dither) x += Uniform() - Uniform();
        long q = (long)Math.Clamp(Math.Round(x), -scale, scale - 1);
        return (int)(q << (32 - format.Valid));
    }

    internal static void Pack(Span<byte> bytes, int value, int width)
    {
        switch (width)
        {
            case 2: WriteInt16LittleEndian(bytes, (short)(value >> 16)); break;
            case 3: bytes[0] = (byte)(value >> 8); bytes[1] = (byte)(value >> 16); bytes[2] = (byte)(value >> 24); break;
            case 4: WriteInt32LittleEndian(bytes, value); break;
        }
    }
}
