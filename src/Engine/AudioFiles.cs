using System.Runtime.InteropServices;
using System.Security.Cryptography;
using NAudio.Wave;
using NAudio.MediaFoundation;
using NLayer;
using static System.Buffers.Binary.BinaryPrimitives;

namespace Faceplate.Engine;

// One 32-bit slot per interleaved sample. Integer PCM is left justified,
// floats are IEEE 754 bits. Read and Seek use frames, never bytes.
internal abstract class Decoder : IDisposable
{
    internal AudioFormat Format { get; init; } = null!;
    internal string Codec { get; init; } = "";
    internal bool Lossless { get; init; }
    internal long Total { get; set; }
    internal double Duration => (double)Total / Format.SampleRate;
    public abstract int Read(Span<int> output);
    public abstract void Seek(long frame);
    public abstract void Dispose();
    /// <summary>Opens a song so that rippers and tag editors can still write to it, but not while one of them is.</summary>
    internal static FileStream Shared(string path)
    {
        try { new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete).Dispose(); }
        catch (IOException e) when ((e.HResult & 0xFFFF) == 32) { throw new IOException($"{Path.GetFileName(path)} is still being written by another program. Try it again in a moment.", e); }
        return new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
    }
    internal static Decoder Open(TrackSource track)
    {
        if (track.Live is { } live) return new LiveDecoder(live);
        var file = Open(track.Path);
        try { return track.Practice is { } loop ? new PracticeDecoder(file, loop) : file; }
        catch { file.Dispose(); throw; }
    }
    internal static Decoder Open(string path) => Path.GetExtension(path).ToLowerInvariant() switch
    {
        ".flac" => new Flac(path),
        ".wav" or ".wave" => new WaveDecoder(path),
        ".mp3" => new Mp3(path),
        ".m4a" or ".mp4" or ".aac" or ".alac" => new Foundation(path),
        _ => throw new NotSupportedException("Unsupported audio file type.")
    };
    internal void Measure(CancellationToken ct)
    {
        if (Total > 0) return;
        int[] block = new int[16384];
        long length = 0;
        int n;
        while ((n = Read(block)) > 0)
        {
            ct.ThrowIfCancellationRequested();
            length += n;
        }
        Total = length;
        Seek(0);
    }
}

internal sealed class Mp3 : Decoder
{
    readonly MpegFile reader; readonly FileStream file;
    public Mp3(string path)
    {
        file = Shared(path);
        try { reader = new MpegFile(file); } catch { file.Dispose(); throw; }
        Codec = "MP3";
        Format = new(reader.SampleRate, 32, reader.Channels, true);
        // MpegFile's length, position and sample reads all use the same
        // trimmed timeline (Xing/LAME delay + synthesis latency and padding).
        Total = Math.Max(0, reader.Length / (4 * Format.Channels));
    }
    public override int Read(Span<int> output) =>
        reader.ReadSamples(MemoryMarshal.Cast<int, float>(output)) / Format.Channels;
    public override void Seek(long frame) => reader.Position = frame * Format.Channels * 4;
    public override void Dispose() { reader.Dispose(); file.Dispose(); }
}

internal sealed class WaveDecoder : Decoder
{
    readonly WaveFileReader reader;
    readonly int bytes;
    readonly byte[] data = new byte[65536];
    public WaveDecoder(string path)
    {
        reader = new(path);
        try
        {
            var w = reader.WaveFormat;
            bool floating = w.Encoding == WaveFormatEncoding.IeeeFloat;
            int valid = w.BitsPerSample;
            if (w.Encoding == WaveFormatEncoding.Extensible)
            {
                ReadOnlySpan<byte> extra = w is WaveFormatExtraData e ? e.ExtraData : Serialize(w).AsSpan(22);
                var subtype = new Guid(extra.Slice(6, 16));
                floating = subtype == new Guid("00000003-0000-0010-8000-00aa00389b71");
                if (!floating && subtype != new Guid("00000001-0000-0010-8000-00aa00389b71"))
                    throw new InvalidDataException("Unsupported WAV encoding.");
                valid = ReadUInt16LittleEndian(extra);
            }
            else if (!floating && w.Encoding != WaveFormatEncoding.Pcm)
                throw new InvalidDataException("Expected PCM or floating-point WAV.");
            if (w.BitsPerSample is not (16 or 24 or 32) || (floating && w.BitsPerSample != 32) ||
                w.Channels is < 1 or > 8 || w.SampleRate < 1 || w.BlockAlign != w.Channels * w.BitsPerSample / 8)
                throw new InvalidDataException("Unsupported WAV format.");
            bytes = w.BitsPerSample / 8;
            Codec = "WAV";
            Lossless = true;
            Format = new(w.SampleRate, valid > 0 && valid <= w.BitsPerSample ? valid : w.BitsPerSample, w.Channels, floating);
            Total = reader.Length / w.BlockAlign;
        }
        catch { reader.Dispose(); throw; }
    }

    static byte[] Serialize(WaveFormat w)
    {
        using var m = new MemoryStream();
        using var b = new BinaryWriter(m);
        w.Serialize(b);
        return m.ToArray();
    }

    public override int Read(Span<int> output)
    {
        int n = Math.Min(output.Length, data.Length / bytes);
        n = reader.Read(data, 0, (n - n % Format.Channels) * bytes) / bytes;
        for (int i = 0; i < n; i++)
        {
            int j = i * bytes;
            output[i] = bytes switch
            {
                2 => ReadInt16LittleEndian(data.AsSpan(j)) << 16,
                3 => (data[j] << 8) | (data[j + 1] << 16) | (data[j + 2] << 24),
                _ => ReadInt32LittleEndian(data.AsSpan(j))
            };
        }
        return n / Format.Channels;
    }
    public override void Seek(long frame) => reader.Position = Math.Min(Total, frame) * bytes * Format.Channels;
    public override void Dispose() => reader.Dispose();
}

internal sealed class Foundation : Decoder
{
    sealed class Reader(string path) : MediaFoundationReader(path,
        new() { RequestFloatOutput = true, SingleReaderObject = true })
    {
        internal Guid NativeSubtype { get; private set; }
        protected override IMFSourceReader CreateReader(MediaFoundationReaderSettings settings)
        {
            var source = base.CreateReader(settings);
            try
            {
                source.GetNativeMediaType(MediaFoundationInterop.MF_SOURCE_READER_FIRST_AUDIO_STREAM, 0, out var native);
                try { NativeSubtype = new MediaType(native).SubType; }
                finally { Marshal.ReleaseComObject(native); }
            }
            catch (COMException) { /* Native subtype optional. Keep the container label. */ }
            return source;
        }
    }

    readonly Reader reader;
    readonly byte[] bytes = new byte[65536];

    public Foundation(string path)
    {
        reader = new Reader(path);
        var w = reader.WaveFormat;
        if (w.BitsPerSample != 32 || w.Channels is < 1 or > 8 || w.SampleRate < 1)
        {
            reader.Dispose();
            throw new InvalidDataException("Windows could not provide floating-point audio.");
        }
        Format = new(w.SampleRate, 32, w.Channels, true);
        Total = Math.Max(0, reader.Length / w.BlockAlign);
        // The Windows MP4 source exposes a container-specific ALAC subtype.
        Lossless = reader.NativeSubtype == AudioSubtypes.MFAudioFormat_ALAC ||
            reader.NativeSubtype == new Guid("616c6163-767a-494d-b478-f29d25dc9037");
        Codec = Lossless ? "ALAC" : reader.NativeSubtype == AudioSubtypes.MFAudioFormat_AAC
            ? "AAC" : Path.GetExtension(path).ToUpperInvariant().TrimStart('.');
    }
    public override int Read(Span<int> output)
    {
        int n = Math.Min(bytes.Length / 4, output.Length);
        int read = reader.Read(bytes, 0, (n - n % Format.Channels) * 4);
        if (reader.WaveFormat.Channels != Format.Channels || reader.WaveFormat.SampleRate != Format.SampleRate)
            throw new InvalidDataException("Audio format changed within the file.");
        bytes.AsSpan(0, read).CopyTo(MemoryMarshal.AsBytes(output));
        return read / (Format.Channels * 4);
    }
    public override void Seek(long frame) => reader.Position = frame * Format.Channels * 4;
    public override void Dispose() => reader.Dispose();
}

public sealed class AudioFiles : IAudioFiles
{
    public AudioInfo Probe(string path)
    {
        using var d = Decoder.Open(path);
        d.Measure(default);
        return new(d.Codec, d.Lossless, d.Format, d.Duration,
            d.Duration == 0 ? 0 : (int)Math.Round(new FileInfo(path).Length * .008 / d.Duration));
    }

    public float[] Waveform(string path, int buckets, CancellationToken ct)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(buckets);
        ct.ThrowIfCancellationRequested();
        using var d = Decoder.Open(path);
        d.Measure(ct);
        var peaks = new float[buckets];
        var data = new int[16384];
        long frame = 0;
        int n;
        while ((n = d.Read(data)) > 0)
        {
            ct.ThrowIfCancellationRequested();
            int index = 0;
            for (int i = 0; i < n; i++, frame++)
            {
                int bucket = (int)Math.Min(buckets - 1, frame * buckets / Math.Max(1, d.Total));
                for (int c = 0; c < d.Format.Channels; c++)
                {
                    int raw = data[index++];
                    float v = d.Format.IsFloat ? BitConverter.Int32BitsToSingle(raw) : raw / 2147483648f;
                    if (float.IsFinite(v)) peaks[bucket] = Math.Max(peaks[bucket], Math.Min(1, Math.Abs(v)));
                }
            }
        }
        return peaks;
    }

    /// <summary>First minute in 20 ms steps. Only whole dB of energy survives, no samples or phase.</summary>
    public int[] Outline(string path, CancellationToken ct)
    {
        using var d = Decoder.Open(path);
        int channels = d.Format.Channels, rate = d.Format.SampleRate, frames = 0, count = 0;
        var data = new int[16384]; var levels = new List<int>(3000);
        double sum = 0;
        while (levels.Count < 3000)
        {
            ct.ThrowIfCancellationRequested();
            int n = d.Read(data); if (n == 0) break;
            for (int i = 0; i < n && levels.Count < 3000; i++)
            {
                for (int c = 0; c < channels; c++)
                {
                    int raw = data[i * channels + c];
                    double v = d.Format.IsFloat ? BitConverter.Int32BitsToSingle(raw) : raw / 2147483648d;
                    if (double.IsFinite(v)) sum += v * v;
                }
                count += channels;
                if (++frames * 50L < (levels.Count + 1) * rate) continue;
                levels.Add((int)Math.Clamp(Math.Round(80 + 10 * Math.Log10(sum / count + 1e-8)), 0, 80));
                count = 0; sum = 0;
            }
        }
        return [.. levels];
    }

    public float[] Stereo(string path, int rate, CancellationToken ct) => Stereo(path, rate, ct, out _);
    /// <summary>With a rate of 0 the samples come as they are, and <paramref name="native"/> says what their rate is.</summary>
    public float[] Stereo(string path, int rate, CancellationToken ct, out int native)
    {
        using var d = Decoder.Open(path); native = d.Format.SampleRate; if (rate == 0) rate = native;
        int ch = d.Format.Channels, n; var all = new List<float>((int)Math.Min(int.MaxValue / 8, Math.Max(0, d.Total) * 2 + 65536)); var data = new int[16384];
        while ((n = d.Read(data)) > 0)
        {
            ct.ThrowIfCancellationRequested();
            for (int i = 0; i < n; i++) for (int c = 0; c < 2; c++) { int raw = data[i * ch + (ch > 1 ? c : 0)]; float v = d.Format.IsFloat ? BitConverter.Int32BitsToSingle(raw) : raw / 2147483648f; all.Add(float.IsFinite(v) ? v : 0); }
        }
        if (d.Format.SampleRate == rate) return [.. all];
        // Averages over the new sample's span, or interpolates when going up. Plenty for looking at a voice below 5 kHz.
        double step = (double)d.Format.SampleRate / rate; int from = all.Count / 2; var o = new float[(int)(from / step) * 2];
        for (int i = 0; i < o.Length / 2; i++)
        {
            if ((i & 0xFFFF) == 0) ct.ThrowIfCancellationRequested();
            double at = i * step; int a = (int)at, b = step > 1 ? Math.Min(from, Math.Max(a + 1, (int)(at + step))) : a + 1; float u = (float)(at - a);
            for (int c = 0; c < 2; c++)
                if (step > 1) { float s = 0; for (int k = a; k < b; k++) s += all[k * 2 + c]; o[i * 2 + c] = s / (b - a); }
                else o[i * 2 + c] = all[a * 2 + c] * (1 - u) + all[Math.Min(from - 1, a + 1) * 2 + c] * u;
        }
        return o;
    }

    /// <summary>Bounded mono excerpts for library analysis, independent of playback. Check between decoder blocks.</summary>
    public float[] Excerpts(string path, int rate, Action check)
    {
        using var d = Decoder.Open(path);
        int hz = d.Format.SampleRate, ch = d.Format.Channels;
        int sections = d.Duration >= 60 ? 3 : 1, seconds = sections == 3 ? 16 : 60;
        var result = new float[rate * seconds * sections]; var raw = new int[16384]; int length = 0;
        for (int section = 0; section < sections; section++)
        {
            check();
            if (sections > 1) d.Seek((long)((d.Duration * (.2 + .3 * section) - seconds / 2) * hz));
            int phase = 0, count = 0, end = length + seconds * rate; double sum = 0;
            while (length < end)
            {
                check(); var n = d.Read(raw); if (n == 0) break;
                for (int i = 0; i < n && length < end; i++)
                {
                    for (int c = 0; c < Math.Min(2, ch); c++)
                    {
                        int bits = raw[i * ch + c];
                        float sample = d.Format.IsFloat ? BitConverter.Int32BitsToSingle(bits) : bits / 2147483648f;
                        if (float.IsFinite(sample)) sum += sample;
                        count++;
                    }
                    phase += rate;
                    if (phase < hz) continue;
                    while (phase >= hz && length < end) { result[length++] = (float)(sum / count); phase -= hz; }
                    sum = count = 0;
                }
            }
        }
        Array.Resize(ref result, length);
        return result;
    }

    public VerifyResult Verify(string path, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        try
        {
            using var d = new Flac(path);
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.MD5);
            int[] pcm = new int[32768];
            byte[] raw = new byte[4 * pcm.Length];
            int depth = d.Format.BitDepth, width = (depth + 7) / 8;
            int n;
            while ((n = d.Read(pcm)) > 0)
            {
                ct.ThrowIfCancellationRequested();
                int offset = 0;
                for (int i = 0; i < n * d.Format.Channels; i++)
                {
                    int value = pcm[i] >> (32 - depth);
                    for (int j = 0; j < width; j++) raw[offset++] = (byte)(value >> (8 * j));
                }
                hash.AppendData(raw, 0, offset);
            }
            if (!d.Digest.AsSpan().ContainsAnyExcept((byte)0)) return new(null, "No damage found. This file carries no checksum to compare with.");
            return hash.GetHashAndReset().AsSpan().SequenceEqual(d.Digest)
                ? new(true, "File is intact. Every sample matches its checksum.") : new(false, "This file is damaged. Its audio does not match its checksum.");
        }
        catch (Exception e) when (e is InvalidDataException or EndOfStreamException or OverflowException)
        { return new(false, "This file is damaged. " + e.Message); }
    }
}
