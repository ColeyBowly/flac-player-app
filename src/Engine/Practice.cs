namespace Faceplate.Engine;

public sealed record PracticeLoop(double Start, double End, int Percent);

// WSOLA on the decoder thread, before either output path. The renderer clocks
// elapsed playback, including every repeat. Never accumulate rounded hop sizes.
internal sealed class PracticeDecoder : Decoder
{
    readonly Decoder file;
    readonly int channels, hop, radius, fade, percent;
    readonly long start, length;
    internal readonly long Period;
    readonly int[] input, tail, block;
    readonly double[] window;
    long position, origin;
    int buffered, offset, ready;
    bool padded;
    bool overlap;

    internal PracticeDecoder(Decoder source, PracticeLoop loop)
    {
        file = source;
        Format = file.Format;
        Lossless = file.Lossless;
        Codec = file.Codec;
        int rate = Format.SampleRate;
        channels = Format.Channels;
        percent = loop.Percent;
        if (!(loop.Start >= 0 && loop.End <= 901 && loop.End - loop.Start >= .2) ||
            percent is < 50 or > 100 || percent % 5 != 0) throw new ArgumentException("Invalid practice loop.");
        start = (long)Math.Round(loop.Start * rate);
        length = (long)Math.Round(loop.End * rate) - start;
        Period = (length * 100 + percent / 2) / percent;
        hop = rate / 60;
        radius = hop / 2;
        fade = rate / 250;
        input = new int[(hop * 2 + radius * 2) * channels];
        tail = new int[hop * channels];
        block = new int[tail.Length];
        window = new double[hop];
        for (int i = 0; i < hop; i++) window[i] = .5 - .5 * Math.Cos(i * Math.PI / hop);
        Seek(0);
    }

    public override void Dispose() => file.Dispose();
    public override void Seek(long frame)
    {
        position = frame % Period;
        origin = position * percent / 100;
        file.Seek(start + origin);
        buffered = ready = offset = 0;
        padded = overlap = false;
    }

    double Sample(int x) => Format.IsFloat ? BitConverter.Int32BitsToSingle(x) : x / 2147483648d;
    int Pack(double x) => Format.IsFloat ? BitConverter.SingleToInt32Bits((float)x) :
        (int)Math.Clamp(Math.Round(x * 2147483648d), int.MinValue, int.MaxValue);

    // Share one offset across channels so their relative phase never changes.
    // Search on a coarse grid first, then refine to a single frame.
    int Match(int target)
    {
        int step = Math.Max(1, hop / 160), best = target;
        double high = double.NegativeInfinity;
        void Try(int at)
        {
            double xx = 0, yy = 0, xy = 0;
            for (int i = 0; i < hop; i += step * 2)
            for (int c = 0; c < Math.Min(2, channels); c++)
            {
                double x = Sample(tail[i * channels + c]), y = Sample(input[(at + i) * channels + c]);
                xy += x * y; xx += x * x; yy += y * y;
            }
            double quality = 2 * xy / (xx + yy + 1e-16) - .01 * Math.Abs(at - target) / radius;
            if (quality > high) { high = quality; best = at; }
        }
        int limit = target + radius;
        for (int i = 0; i <= limit; i += step) Try(i);
        int coarse = best;
        for (int i = Math.Max(0, coarse - step + 1); i <= Math.Min(limit, coarse + step - 1); i++) Try(i);
        return best;
    }

    void Generate()
    {
        if (position == Period) Seek(0);
        long target = position * percent / 100;
        int discard = (int)Math.Max(0, target - radius - origin);
        if (discard > 0)
        {
            buffered -= discard;
            Array.Copy(input, discard * channels, input, 0, buffered * channels);
            origin += discard;
        }
        int capacity = input.Length / channels;
        int want = (int)Math.Min(capacity, length - origin);
        while (!padded && buffered < want)
        {
            int n = file.Read(input.AsSpan(buffered * channels, (want - buffered) * channels));
            if (n == 0)
            {
                if (origin + buffered == 0) throw new InvalidDataException("The practice section is empty.");
                break;
            }
            buffered += n;
        }
        // A grain may extend past the cut. Reflect inside the section so even
        // the tail of the preceding grain reaches the seam without a step.
        if (buffered < capacity)
        {
            for (int i = buffered; i < capacity; i++)
                Array.Copy(input, Math.Max(0, 2 * buffered - i - 1) * channels, input, i * channels, channels);
            padded = true;
        }
        buffered = capacity;
        int at = (int)(target - origin);
        if (overlap) at = Match(at);
        ready = (int)Math.Min(hop, Period - position);
        offset = 0;
        for (int i = 0; i < ready; i++)
        {
            long edge = Math.Min(position + i, Period - position - i - 1);
            double gain = edge >= fade ? 1 : .5 - .5 * Math.Cos(Math.PI * edge / fade);
            for (int c = 0; c < channels; c++)
            {
                int k = i * channels + c, raw = input[at * channels + k];
                if (!overlap && gain == 1) block[k] = raw;
                else
                {
                    double value = Sample(raw);
                    if (overlap) value = Sample(tail[k]) * (1 - window[i]) + value * window[i];
                    block[k] = Pack(value * gain);
                }
            }
        }
        if (percent != 100)
        {
            Array.Copy(input, (at + hop) * channels, tail, 0, tail.Length);
            overlap = true;
        }
        position += ready;
    }

    public override int Read(Span<int> output)
    {
        int frames = output.Length / channels, done = 0;
        while (done < frames)
        {
            if (offset == ready) Generate();
            int n = Math.Min(frames - done, ready - offset);
            block.AsSpan(offset * channels, n * channels).CopyTo(output[(done * channels)..]);
            offset += n;
            done += n;
        }
        return done;
    }
}
