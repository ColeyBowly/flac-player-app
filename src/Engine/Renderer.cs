using System.Diagnostics;
using System.Numerics;

namespace Faceplate.Engine;

internal interface ISink : IDisposable
{
    EndpointFormat Format { get; }
    string Name { get; }
    OutputMode Mode { get; }
    string? Fallback { get; }
    int BufferFrames { get; }
    void Run(Renderer renderer);
}

internal sealed record Metadata(TrackSource Track, AudioFormat Format, string Codec, bool Lossless, double InitialDuration)
{
    internal double Duration = InitialDuration;
}

// Single producer on the decoder thread. Only the renderer advances Consumed.
// Retain a half-kernel of history for the sinc interpolator at all times.
internal sealed class Feed : IDisposable
{
    readonly Decoder decoder;
    internal readonly Metadata Info;
    internal readonly int[] Data;
    internal readonly int Mask, Keep;
    internal readonly long First;
    internal long Written, Consumed;
    internal LiveDecoder? Live => decoder as LiveDecoder;
    internal volatile bool Eof;
    internal volatile Plan Plan;
    internal Feed? Next;
    internal Blend? Intro;
    internal volatile Feed? Blending;
    internal readonly bool Compatible;
    public Feed(TrackSource track, Decoder decoder, double start, EngineSettings settings, ISink sink, int keep, AudioFormat? previous = null)
    {
        this.decoder = decoder;
        var f = decoder.Format;
        Info = new(track, f, decoder.Codec, decoder.Lossless, decoder.Duration);
        Compatible = previous == null || previous == f;
        First = Math.Max(0, (long)Math.Round(start * f.SampleRate));
        if (decoder.Total > 0) First = Math.Min(First, decoder.Total);
        if (First > 0) decoder.Seek(First);
        Keep = keep;
        int target = Math.Max(f.SampleRate, (int)Math.Ceiling(3d * sink.BufferFrames * f.SampleRate / sink.Format.Rate));
        int capacity = (int)BitOperations.RoundUpToPowerOf2((uint)Math.Max(32768, target + 2 * keep));
        if (capacity <= 0 || capacity > 4194304) throw new NotSupportedException("Unsupported audio buffering size.");
        Data = new int[checked(capacity * f.Channels)];
        Mask = capacity - 1;
        Plan = MakePlan(settings, sink);
    }

    public Plan MakePlan(EngineSettings settings, ISink sink) =>
        new(settings, Info.Track, Info.Format, Info.Codec, Info.Lossless, sink.Format, sink.Mode, sink.Name, sink.Fallback);

    public bool Fill()
    {
        if (Eof) return false;
        int start = (int)Written & Mask;
        int free = (int)(Mask + 1 - Keep - Written + Volatile.Read(ref Consumed));
        int n = Math.Min(Math.Min(free, Mask + 1 - start), 8192);
        if (n <= 0) return false;
        int channels = Info.Format.Channels;
        if (Live is { } live) live.Ahead = Written - Volatile.Read(ref Consumed);
        int read = decoder.Read(Data.AsSpan(start * channels, n * channels));
        if (read == 0 && Live != null) return false;
        if (read == 0)
        {
            if (Info.Duration == 0) Volatile.Write(ref Info.Duration, (double)(First + Written) / Info.Format.SampleRate);
            Eof = true;
        }
        else Volatile.Write(ref Written, Written + read);
        return read != 0;
    }

    public void Dispose() => decoder.Dispose();
}

internal sealed class Renderer
{
    readonly EndpointFormat output;
    readonly AudioFormat input;
    internal volatile Feed Current;
    readonly Sinc? sinc;
    readonly Dsp dsp;
    readonly int width, fadeLength;
    readonly double[][] window;
    int cursor;
    Feed? lookahead;
    long loaded, index;
    int phase;
    long written, clock, clockTicks;
    internal volatile bool Halt, FadeOut;
    internal long End = -1, Faded = -1;
    int fade;
    bool starved;
    internal long Underruns;
    volatile GameAudio.Player? game;
    internal GameAudio? Game { set => game = value == null ? null : new(value, input.SampleRate, output.Rate); }
    internal long Clipped => Volatile.Read(ref dsp.Clipped);

    // Output-frame history includes underrun silence so that the clock cannot
    // accidentally advance the file position during a starvation interval.
    internal readonly record struct Stamp(Metadata? Info, double Seconds, Plan? Plan, float L, float R, bool Transition, Blend? Mix = null);
    readonly Stamp[] history;
    readonly int mask;
    internal long Submitted => Volatile.Read(ref written);

    internal Renderer(Feed first, ISink sink, Sinc? converter, bool fadeIn)
    {
        input = first.Info.Format;
        output = sink.Format;
        width = output.Container / 8;
        Current = first;
        sinc = converter;
        dsp = new(output);
        fadeLength = Math.Max(1, output.Rate / 200);
        fade = fadeIn ? 0 : fadeLength;
        window = new double[input.Channels][];
        if (sinc != null)
        {
            loaded = 1 - sinc.Half;
            for (int c = 0; c < input.Channels; c++) window[c] = new double[sinc.Half * 4];
        }
        int capacity = (int)BitOperations.RoundUpToPowerOf2((uint)(Math.Max(output.Rate / 2, sink.BufferFrames * 4) + 16384));
        history = new Stamp[capacity];
        mask = capacity - 1;
    }

    internal void Clock(long heard)
    {
        Volatile.Write(ref clock, Math.Min(heard, Submitted));
        Volatile.Write(ref clockTicks, Stopwatch.GetTimestamp());
    }

    internal long Audible
    {
        get
        {
            long tick = Volatile.Read(ref clockTicks);
            if (tick == 0) return 0;
            long elapsed = (long)(Stopwatch.GetElapsedTime(tick).TotalSeconds * output.Rate);
            return Math.Clamp(Volatile.Read(ref clock) + elapsed, 0, Submitted);
        }
    }

    internal Stamp At(long end) => end > 0 ? history[(int)(end - 1) & mask] : default;

    internal int Visual(Span<float> stereo)
    {
        long end = Audible;
        int n = stereo.Length / 2;
        stereo.Clear();
        int first = (int)Math.Max(0, n - Math.Min(end, history.Length / 2));
        for (int i = first; i < n; i++)
        {
            var v = history[(int)(end - n + i) & mask];
            stereo[i * 2] = v.L;
            stereo[i * 2 + 1] = v.R;
        }
        return output.Rate;
    }

    internal static double Number(int raw, bool floating)
    {
        if (!floating) return raw / 2147483648d;
        float f = BitConverter.Int32BitsToSingle(raw);
        return float.IsFinite(f) ? f : 0;
    }

    void Mix(Span<double> frame, Blend mix, long at)
    {
        int i = (int)(at - mix.Start);
        if ((uint)i >= mix.Length) return;
        var (b, a) = Math.SinCos(Math.PI * .5 * i / (mix.Length - 1));
        for (int c = 0; c < input.Channels; c++)
            frame[c] = a * frame[c] + b * mix.Samples[i * input.Channels + c];
    }

    // Mirrored sliding input window. Keep phase, history and filters across
    // track changes. The last half-window may already belong to the next file.
    void Convert(Feed feed, long limit, Span<double> frame, GameAudio.Player? playing)
    {
        int half = sinc!.Half;
        var next = feed.Blending ?? Volatile.Read(ref feed.Next);
        if (loaded > limit && !ReferenceEquals(next, lookahead))
        {
            // SetNext may replace data already prefetched into the right wing.
            cursor = (cursor + 2 * half - (int)(loaded - limit)) % (2 * half);
            loaded = limit;
        }
        lookahead = next;
        while (loaded <= index + half)
        {
            Feed? from = feed;
            long offset = loaded;
            if (offset >= limit)
            {
                from = next is { Compatible: true } ? next : null;
                offset -= limit;
                if (from != null && offset >= Volatile.Read(ref from.Written)) from = null;
            }
            int start = from == null ? 0 : ((int)offset & from.Mask) * input.Channels;
            for (int c = 0; c < input.Channels; c++)
                frame[c] = offset < 0 || from == null ? 0 : Number(from.Data[start+c], input.IsFloat);
            if (from == feed && next?.Intro is { } mix) Mix(frame, mix, feed.First + offset);
            if (from != null && offset >= 0) playing?.Song(frame, from.Info.Track.Path, from.First + offset);
            for (int c = 0; c < input.Channels; c++)
                window[c][cursor] = window[c][cursor + 2 * half] = frame[c];
            if (++cursor == 2 * half) cursor = 0;
            loaded++;
        }
        for (int c = 0; c < input.Channels; c++) frame[c] = sinc.Filter(window[c].AsSpan(cursor), phase);
    }

    // Standard FLAC/WAVE ordering. Preserve discrete channels when possible.
    // Fold center and surrounds at -3 dB, omit LFE, normalize for headroom.
    internal static void Map(ReadOnlySpan<double> source, Span<double> dest)
    {
        if (source.Length <= dest.Length)
        {
            dest.Clear();
            source.CopyTo(dest);
            if (source.Length == 1 && dest.Length > 1) dest[1] = source[0];
            if (source.Length == 7 && dest.Length == 8)
            {
                dest[4] = dest[5] = source[4] * .7071067811865476;
                dest[6] = source[5]; dest[7] = source[6];
            }
            if (source.Length == 4 && dest.Length >= 6)
            {
                dest[4] = source[2]; dest[5] = source[3]; dest[2] = dest[3] = 0;
            }
            if (source.Length == 5 && dest.Length >= 6)
            {
                dest[4] = source[3]; dest[5] = source[4]; dest[3] = 0;
            }
            return;
        }
        const double k = .7071067811865476;
        if (source.Length >= 6 && dest.Length >= 5)
        {
            dest.Clear();
            source[..3].CopyTo(dest);
            if (dest.Length >= 6) dest[3] = source[3];
            int rear = dest.Length == 5 ? 3 : 4;
            if (source.Length == 6)
            {
                dest[rear] = source[4]; dest[rear+1] = source[5];
            }
            else if (dest.Length == 7)
            {
                dest[4] = (source[4] + source[5]) * .5;
                dest[5] = source[6]; dest[6] = source[7];
            }
            else
            {
                dest[rear] = (source[^2] + k*source[4]) / (1+k);
                dest[rear+1] = (source[^1] + k*source[source.Length == 7 ? 4 : 5]) / (1+k);
            }
            return;
        }
        double l = source[0], r = source[1], scale = 1;
        if (source.Length is 3 or >= 5)
        {
            l += k*source[2]; r += k*source[2]; scale += k;
        }
        if (source.Length >= 4)
        {
            l += k*source[^2]; r += k*source[^1]; scale += k;
            if (source.Length == 7) { l += .5*source[4]; r += .5*source[4]; scale += .5; }
            if (source.Length == 8) { l += k*source[4]; r += k*source[5]; scale += k; }
        }
        dest.Clear();
        if (dest.Length == 1) dest[0] = (l + r) / (2 * scale);
        else { dest[0] = l / scale; dest[1] = r / scale; }
    }

    // Called only by the output thread. No decoder calls, locks, callbacks or
    // managed allocations. The sink owns the span for exactly this call.
    internal void Render(Span<byte> bytes)
    {
        Span<double> src = stackalloc double[input.Channels];
        Span<double> frame = stackalloc double[output.Channels];
        int n = bytes.Length / output.Bytes;
        long baseFrame = written;
        Feed feed = Current;
        // A practice loop runs on a clock of its own, which nothing else is lined up with.
        var game = feed.Info.Track.Practice == null ? this.game : null;
        if (game is { Idle: true }) game = null;
        for (int i = 0; i < n; i++)
        {
            long absolute = baseFrame + i;
            bool eof = feed.Eof;
            long limit = Volatile.Read(ref feed.Written);
            // Claim the preloaded file before the first mixed sample, including
            // the right wing of the resampler. Queue edits can still win up to here.
            var partner = feed.Blending;
            if (Faded < 0 && partner == null && Volatile.Read(ref feed.Next) is { Intro: { } intro } pending &&
                feed.First + index + feed.Keep >= intro.Start &&
                Interlocked.CompareExchange(ref feed.Next, feed, pending) == pending)
                feed.Blending = partner = pending;
            if (partner?.Intro is { } blend && blend.End - feed.First <= limit)
            {
                limit = blend.End - feed.First;
                eof = true;
            }
            if (Faded < 0 && eof && index >= limit && (partner ?? Volatile.Read(ref feed.Next)) is { Compatible: true } upcoming)
            {
                if (partner != null || Interlocked.CompareExchange(ref feed.Next, feed, upcoming) == upcoming)
                {
                    Volatile.Write(ref End, -1);
                    if (sinc != null && loaded > limit && !ReferenceEquals(upcoming, lookahead))
                    {
                        cursor = (cursor + 2 * sinc.Half - (int)(loaded - limit)) % (2 * sinc.Half);
                        loaded = limit;
                    }
                    index -= limit;
                    loaded -= limit;
                    lookahead = null;
                    Current = feed = upcoming;
                    partner = null;
                    eof = feed.Eof;
                    limit = Volatile.Read(ref feed.Written);
                }
            }
            if (Faded >= 0 || index >= limit || (!eof && index + (sinc?.Half ?? 0) >= limit))
            {
                if (Faded < 0)
                {
                    if (FadeOut) Volatile.Write(ref Faded, absolute);
                    else if (eof) Interlocked.CompareExchange(ref End, absolute, -1);
                    else if (!starved) { Underruns++; starved = true; }
                }
                bytes.Clear();
                var previous = At(absolute) with { L = 0, R = 0 };
                for (; i < n; i++) history[(int)(baseFrame + i) & mask] = previous;
                break;
            }
            starved = false;
            var mix = partner?.Intro;
            long at = feed.First + index;
            if (mix != null && at < mix.Start) mix = null;
            bool incoming = mix != null && at - mix.Start >= mix.Length / 2;
            var owner = incoming ? partner! : feed;
            var plan = owner.Plan;
            dsp.Update(plan);
            if (FadeOut) fade = Math.Max(0, fade - 1);
            else if (fade < fadeLength) fade++;
            bool changing = dsp.Changing || fade != fadeLength || mix != null;
            bool direct = !changing && game == null && !plan.Process && !plan.Reduce && sinc == null &&
                !input.IsFloat && !output.Float && input.Channels == output.Channels;
            int start = ((int)index & feed.Mask) * input.Channels;
            float l, r;
            if (direct)
            {
                for (int c = 0; c < input.Channels; c++)
                    Dsp.Pack(bytes[(width*c)..], feed.Data[start+c], width);
                l = feed.Data[start] / 2147483648f;
                r = input.Channels == 1 ? l : feed.Data[start+1] / 2147483648f;
            }
            else
            {
                if (sinc == null)
                {
                    for (int c = 0; c < input.Channels; c++) src[c] = Number(feed.Data[start+c], input.IsFloat);
                    if (mix != null) Mix(src, mix, at);
                    game?.Song(src, owner.Info.Track.Path, at);
                }
                else Convert(feed, limit, src, game);
                Map(src, frame);
                game?.Crowd(frame);
                double gain = dsp.Process(frame) * fade / fadeLength;
                if (game != null) for (int c = 0; c < frame.Length; c++) frame[c] = GameAudio.Player.Soft(frame[c]);
                l = (float)Math.Clamp(frame[0], -1, 1);
                r = frame.Length == 1 ? l : (float)Math.Clamp(frame[1], -1, 1);
                for (int c = 0; c < frame.Length; c++)
                {
                    int value = gain == 0 ? 0 : dsp.Quantize(frame[c] * gain, plan.Path.Dithered || changing || game != null);
                    Dsp.Pack(bytes[(width*c)..], value, width);
                }
            }
            phase += input.SampleRate;
            index += phase / output.Rate;
            phase %= output.Rate;
            double pos = feed.First + index + (double)phase / output.Rate;
            if (incoming) pos = mix!.Incoming(pos - mix.Start);
            history[(int)absolute & mask] = new(owner.Info, pos / input.SampleRate, plan, l, r, changing, mix);
            bytes = bytes[output.Bytes..];
            if (fade == 0) Volatile.Write(ref Faded, absolute + 1);
        }
        Volatile.Write(ref feed.Consumed, index);
        Volatile.Write(ref written, baseFrame + n);
    }
}
