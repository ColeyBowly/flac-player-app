using System.Buffers.Binary;
using System.Numerics;
using System.Runtime.CompilerServices;
using static System.Buffers.Binary.BinaryPrimitives;

namespace Faceplate.Engine;

// Bytes stay in the input window until consumed. CRC covers the raw encoded
// frame, including the header checksum, but excluding the final two bytes.
internal sealed class Flac : Decoder
{
    const int Window = 65536;
    readonly FileStream file;
    readonly byte[] buffer = new byte[Window + 8];
    int size, at, bit, crcStart;
    ushort crc;
    readonly long[] samples;
    readonly int maxBlock;
    readonly long firstFrame;
    readonly List<(long sample, long offset)> points = [];
    internal readonly byte[] Digest;
    int count, used;
    long position;
    long Offset => file.Position - size + at;
    static readonly ushort[] crcTable = BuildTable();

    static ushort[] BuildTable()
    {
        var table = new ushort[256];
        for (int i = 0; i < 256; i++)
        {
            int c = i << 8;
            for (int k = 0; k < 8; k++) c = (c << 1) ^ ((c & 0x8000) != 0 ? 0x8005 : 0);
            table[i] = (ushort)c;
        }
        return table;
    }

    public Flac(string path)
    {
        file = File.OpenRead(path);
        try
        {
            Codec = "FLAC";
            Lossless = true;
            Span<byte> header = stackalloc byte[34];
            file.ReadExactly(header[..4]);
            while (header[..3].SequenceEqual("ID3"u8))
            {
                file.ReadExactly(header[4..10]);
                int length = 0;
                foreach (byte b in header[6..10])
                {
                    Require(b < 128);
                    length = length * 128 + b;
                }
                file.Position += length + ((header[5] & 16) == 0 ? 0 : 10);
                file.ReadExactly(header[..4]);
            }
            Require(header[..4].SequenceEqual("fLaC"u8));
            file.ReadExactly(header[..4]);
            bool last = header[0] >= 128;
            Require((ReadUInt32BigEndian(header) & 0x7fffffff) == 34);
            file.ReadExactly(header);
            maxBlock = ReadUInt16BigEndian(header[2..]);
            Require(maxBlock >= 16 && ReadUInt16BigEndian(header) is >= 16 and var min && min <= maxBlock);
            ulong fields = ReadUInt64BigEndian(header[10..]);
            Format = new((int)(fields >> 44), (int)(fields >> 36 & 31) + 1, (int)(fields >> 41 & 7) + 1);
            Require(Format.BitDepth >= 4 && Format.SampleRate != 0);
            Total = (long)(fields & 0xfffffffff);
            Digest = header[18..].ToArray();
            while (!last)
            {
                file.ReadExactly(header[..4]);
                last = header[0] >= 128;
                int len = (int)(ReadUInt32BigEndian(header) & 0xffffff);
                if ((header[0] & 127) == 3)
                {
                    Require(len % 18 == 0);
                    for (; len > 0; len -= 18)
                    {
                        file.ReadExactly(header[..18]);
                        long s = ReadInt64BigEndian(header), o = ReadInt64BigEndian(header[8..]);
                        if (s >= 0 && o >= 0 && (points.Count == 0 || points[^1].sample < s)) points.Add((s, o));
                    }
                }
                else file.Position += len;
            }
            firstFrame = file.Position;
            Require(firstFrame < file.Length);
            samples = new long[maxBlock * Format.Channels];
        }
        catch { file.Dispose(); throw; }
    }

    public override void Dispose() => file.Dispose();

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    static void Require(bool valid)
    {
        if (!valid) throw new InvalidDataException("Invalid FLAC header or frame.");
    }

    void Accumulate()
    {
        ushort c = crc;
        for (int i = crcStart; i < at; i++) c = (ushort)((c << 8) ^ crcTable[(c >> 8) ^ buffer[i]]);
        crc = c;
        crcStart = at;
    }

    void Fill()
    {
        Accumulate();
        size -= at;
        if (size > 0) Buffer.BlockCopy(buffer, at, buffer, 0, size);
        at = crcStart = 0;
        size += file.ReadAtLeast(buffer.AsSpan(size, Window - size), Window - size, false);
        buffer.AsSpan(size, 8).Clear();
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    ulong Peek()
    {
        if (at + 8 > size && size == Window) Fill();
        return ReadUInt64BigEndian(buffer.AsSpan(at)) << bit;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    void Advance(int bits)
    {
        int next = bit + bits;
        bit = next & 7;
        at += next >> 3;
        if (at > size || (at == size && bit != 0)) throw new EndOfStreamException("Truncated FLAC frame.");
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    long Bits(int n)
    {
        var value = Peek() >> (64 - n);
        Advance(n);
        return (long)value;
    }

    long Signed(int n)
    {
        long value = (long)Peek() >> (64 - n);
        Advance(n);
        return value;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    long Unary()
    {
        long zeros = 0;
        while (true)
        {
            int n = BitOperations.LeadingZeroCount(Peek());
            if (n < 57)
            {
                Advance(n + 1);
                return zeros + n;
            }
            Advance(57);
            zeros += 57;
            Require(zeros <= uint.MaxValue);
        }
    }

    void Residual(Span<long> data, int order)
    {
        int width = (int)Bits(2) + 4;
        int partitions = 1 << (int)Bits(4);
        int len = data.Length / partitions;
        Require(width <= 5 && len * partitions == data.Length && len >= order);
        for (int p = 0; p < partitions; p++)
        {
            int rice = (int)Bits(width);
            int end = (p + 1) * len;
            int i = Math.Max(p * len, order);
            if (rice == (1 << width) - 1)
            {
                int raw = (int)Bits(5);
                for (; i < end; i++) data[i] = raw == 0 ? 0 : Signed(raw);
                continue;
            }
            for (; i < end; i++)
            {
                long v = Unary();
                if (rice > 0) v = (v << rice) | Bits(rice);
                data[i] = (v >> 1) ^ -(v & 1);
            }
        }
    }

    void Subframe(Span<long> data, int bits)
    {
        Require(Bits(1) == 0);
        int type = (int)Bits(6);
        int wasted = Bits(1) == 0 ? 0 : checked((int)Unary() + 1);
        bits -= wasted;
        Require(bits > 0);
        if (type == 0) data.Fill(Signed(bits));
        else if (type == 1)
        {
            for (int i = 0; i < data.Length; i++) data[i] = Signed(bits);
        }
        else
        {
            Require(type is >= 8 and <= 12 or >= 32);
            int order = type >= 32 ? type - 31 : type - 8;
            Require(order <= data.Length);
            for (int i = 0; i < order; i++) data[i] = Signed(bits);
            if (type < 32)
            {
                Residual(data, order);
                // Integrate successive finite differences using the warmup values.
                for (int k = order; k > 0; k--)
                {
                    long sum = k switch
                    {
                        4 => data[3] - 3 * data[2] + 3 * data[1] - data[0],
                        3 => data[order-1] - 2 * data[order-2] + data[order-3],
                        2 => data[order-1] - data[order-2],
                        _ => data[order-1]
                    };
                    for (int i = order; i < data.Length; i++) data[i] = sum += data[i];
                }
            }
            else
            {
                int precision = (int)Bits(4) + 1;
                int shift = (int)Signed(5);
                Require(precision <= 15 && shift >= 0);
                Span<long> coefficients = stackalloc long[32];
                for (int i = 0; i < order; i++) coefficients[i] = Signed(precision);
                Residual(data, order);
                for (int i = order; i < data.Length; i++)
                {
                    long sum = 0;
                    for (int j = 0; j < order; j++) sum += coefficients[j] * data[i - j - 1];
                    data[i] += sum >> shift;
                }
            }
        }
        if (wasted != 0)
            for (int i = 0; i < data.Length; i++) data[i] <<= wasted;
    }

    long Frame()
    {
        if (size - at < 32) Fill();
        int start = crcStart = at;
        crc = 0;
        Require(Bits(15) == 0x7ffc);
        bool variable = Bits(1) != 0;
        int block = (int)Bits(4), rate = (int)Bits(4), mode = (int)Bits(4);
        int depth = (int)Bits(3) switch { 0 => Format.BitDepth, 1 => 8, 2 => 12, 4 => 16, 5 => 20, 6 => 24, 7 => 32, _ => 0 };
        Require(Bits(1) == 0 && depth == Format.BitDepth && mode <= 10 && (mode < 8 ? mode + 1 : 2) == Format.Channels);
        int lead = (int)Bits(8);
        long index = lead;
        if (lead >= 128)
        {
            int n = BitOperations.LeadingZeroCount((uint)(~lead & 255)) - 24;
            Require(n >= 2 && n <= (variable ? 7 : 6));
            index = lead & (127 >> n);
            for (int i = 1; i < n; i++)
            {
                Require(Bits(2) == 2);
                index = (index << 6) | Bits(6);
            }
        }
        count = block switch
        {
            0 => 0, 1 => 192, <= 5 => 576 << (block - 2), 6 => (int)Bits(8) + 1,
            7 => (int)Bits(16) + 1, _ => 256 << (block - 8)
        };
        int hz = rate switch
        {
            0 => Format.SampleRate, 1 => 88200, 2 => 176400, 3 => 192000, 4 => 8000,
            5 => 16000, 6 => 22050, 7 => 24000, 8 => 32000, 9 => 44100, 10 => 48000,
            11 => 96000, 12 => (int)Bits(8)*1000, 13 => (int)Bits(16), 14 => (int)Bits(16)*10, _ => 0
        };
        Require(count > 0 && count <= maxBlock && hz == Format.SampleRate);
        int h = 0;
        for (int i = start; i < at; i++)
        {
            h ^= buffer[i];
            for (int j = 0; j < 8; j++) h = ((h << 1) ^ ((h & 128) != 0 ? 7 : 0)) & 255;
        }
        if (Bits(8) != h) throw new InvalidDataException("FLAC header CRC-8 mismatch.");
        for (int c = 0; c < Format.Channels; c++)
            Subframe(samples.AsSpan(c * count, count), depth + ((mode == 9 && c == 0) || (mode is 8 or 10 && c == 1) ? 1 : 0));
        if (bit != 0) Require(Bits(8 - bit) == 0);
        Accumulate();
        ushort expected = crc;
        if (Bits(16) != expected) throw new InvalidDataException("FLAC frame CRC-16 mismatch.");
        if (mode >= 8)
        {
            for (int i = 0; i < count; i++)
            {
                long a = samples[i], b = samples[i + count];
                if (mode == 8) samples[i + count] = a - b;
                else if (mode == 9) samples[i] = a + b;
                else
                {
                    long right = a - (b >> 1);
                    samples[i] = right + b;
                    samples[i + count] = right;
                }
            }
        }
        used = 0;
        return variable ? index : index * maxBlock;
    }

    public override int Read(Span<int> output)
    {
        int channels = Format.Channels, shift = 32 - Format.BitDepth;
        int written = 0;
        while (output.Length >= channels)
        {
            if (used == count)
            {
                if (position == Total && Total != 0) break;
                if (Offset == file.Length)
                {
                    if (Total != 0) throw new EndOfStreamException("FLAC ended before its declared sample count.");
                    Total = position;
                    break;
                }
                Require(Frame() == position && (Total == 0 || position + count <= Total));
            }
            int frames = Math.Min(count - used, output.Length / channels);
            for (int c = 0; c < channels; c++)
            {
                int offset = c * count + used;
                for (int i = 0; i < frames; i++)
                    output[i * channels + c] = (int)samples[offset + i] << shift;
            }
            position += frames;
            used += frames;
            written += frames;
            output = output[(frames * channels)..];
        }
        return written;
    }

    void Reset(long offset)
    {
        file.Position = offset;
        count = used = size = at = bit = crcStart = 0;
    }

    // Probe only CRC-validated frames. A false sync in residual data must
    // never be allowed to establish a seek position.
    bool Scan(long offset, long limit, out long sample)
    {
        Reset(offset);
        while (Offset < limit)
        {
            if (size - at < 2) Fill();
            if (size - at < 2) break;
            if (buffer[at] == 255 && (buffer[at + 1] & 254) == 248)
            {
                var candidate = Offset;
                try { sample = Frame(); return true; }
                catch (Exception ex) when (ex is InvalidDataException or EndOfStreamException or OverflowException)
                { Reset(candidate + 1); }
            }
            else at++;
        }
        sample = 0;
        return false;
    }

    public override void Seek(long frame)
    {
        frame = Math.Max(0, Total == 0 ? frame : Math.Min(frame, Total));
        long lo = firstFrame, hi = file.Length, origin = 0;
        foreach (var point in points)
        {
            if (point.sample > frame) break;
            if (point.offset < file.Length - firstFrame)
                (lo, origin) = (firstFrame + point.offset, point.sample);
        }
        if (origin > 0)
        {
            if (!Scan(lo, lo + 1, out var found) || found != origin) (lo, origin) = (firstFrame, 0);
        }
        while (hi - lo > 32768 && frame - origin > maxBlock)
        {
            long mid = lo + ((hi - lo) >> 1);
            if (!Scan(mid, hi, out long start) || start > frame) hi = mid;
            else
            {
                lo = Offset;
                origin = start + count;
                if (frame < origin)
                {
                    used = (int)(frame - start);
                    position = frame;
                    return;
                }
            }
        }
        Reset(lo);
        position = origin;
        while (position < frame && Offset < file.Length)
        {
            Require(Frame() == position);
            used = (int)Math.Min(frame - position, count);
            position += used;
        }
        if (position < frame && Total != 0) throw new EndOfStreamException();
    }
}
