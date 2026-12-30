using Faceplate.Engine;
using Xunit;
using System.Security.Cryptography;
using static System.Buffers.Binary.BinaryPrimitives;

namespace Engine.Tests;

// ffmpeg generally encodes at 16 or 24 bits. Build independent vectors at
// uncommon depths, with an explicit variable-block index and a seek point.
public class FlacVectors
{
    sealed class Bits
    {
        readonly List<byte> data = [];
        int bit;
        public void Add(long value, int length)
        {
            for (int i = length - 1; i >= 0; i--)
            {
                if (bit == 0) data.Add(0);
                data[^1] |= (byte)(((value >> i) & 1) << (7 - bit));
                bit = (bit + 1) % 8;
            }
        }
        public void Checksum(int width, int polynomial)
        {
            bit = 0;
            int crc = 0;
            foreach (var b in data)
            {
                crc ^= b << (width - 8);
                for (int k = 0; k < 8; k++)
                    crc = (crc << 1) ^ ((crc & (1 << (width - 1))) != 0 ? polynomial : 0);
            }
            Add(crc, width);
        }
        public byte[] Bytes() => data.ToArray();
    }

    [Theory]
    [InlineData(4)]
    [InlineData(8)]
    [InlineData(12)]
    [InlineData(16)]
    [InlineData(20)]
    [InlineData(24)]
    [InlineData(32)]
    public void DepthsAndModes(int depth)
    {
        int[] lengths = [37, 31, 26, 29];
        List<byte> pcm = [], encoded = [];
        List<int> expected = [];
        int offset = 0, seek = 0;
        long full = 1L << (depth - 1);
        for (int j = 0; j < lengths.Length; j++)
        {
            int n = lengths[j];
            if (j == 2) seek = encoded.Count;
            int mode = new[] {10, 8, 9, 1}[j];
            var bits = new Bits();
            bits.Add(0xfff9, 16);
            bits.Add(0x60, 8);
            bits.Add(mode << 4, 8);
            bits.Add(offset, 8);
            bits.Add(n - 1, 8);
            bits.Checksum(8, 7);
            var a = new long[n];
            var b = new long[n];
            for (int i = 0; i < n; i++)
            {
                long l = j == 0 ? (i % 2 == 0 ? full - 1 : -full) : (i % 4 - 2) * 2;
                long r = j == 0 ? (i % 2 == 0 ? -full : full - 1) : (i % 3 - 1) * 2;
                a[i] = mode == 10 ? (l + r) >> 1 : mode == 9 ? l - r : l;
                b[i] = mode is 8 or 10 ? l - r : r;
                foreach (long v in new[] {l, r})
                {
                    expected.Add((int)(v << (32 - depth)));
                    for (int k = 0; k < (depth + 7) / 8; k++) pcm.Add((byte)(v >> (k * 8)));
                }
            }
            for (int channel = 0; channel < 2; channel++)
            {
                var values = channel == 0 ? a : b;
                int width = depth + ((channel == 0 ? mode == 9 : mode is 8 or 10) ? 1 : 0);
                if (j < 2)
                {
                    bits.Add(2 + j, 8); // verbatim, optionally waste one bit
                    if (j == 1) bits.Add(1, 1);
                    foreach (var v in values) bits.Add(v >> j, width - j);
                }
                else
                {
                    bits.Add(16, 8); // fixed order 0
                    bits.Add(1, 2); // Rice2
                    bits.Add(0, 4);
                    bits.Add(j == 2 ? 31 : 2, 5);
                    if (j == 2) bits.Add(5, 5);
                    foreach (var v in values)
                    {
                        if (j == 2) bits.Add(v, 5);
                        else
                        {
                            long u = (v << 1) ^ (v >> 63);
                            bits.Add(1, (int)(u >> 2) + 1);
                            bits.Add(u, 2);
                        }
                    }
                }
            }
            bits.Checksum(16, 0x8005);
            encoded.AddRange(bits.Bytes());
            offset += n;
        }

        byte[] info = new byte[34], point = new byte[18];
        WriteUInt16BigEndian(info, 26);
        WriteUInt16BigEndian(info.AsSpan(2), 37);
        WriteInt64BigEndian(info.AsSpan(10), (44100L << 44) | (1L << 41) | ((long)(depth - 1) << 36) | (uint)offset);
        MD5.HashData(pcm.ToArray()).CopyTo(info, 18);
        WriteInt64BigEndian(point, 68);
        WriteInt64BigEndian(point.AsSpan(8), seek);
        WriteUInt16BigEndian(point.AsSpan(16), 26);
        using var fixture = new Fixtures();
        string path = fixture.PathFor("custom.flac");
        byte[] all = [.. "fLaC"u8, 0, 0, 0, 34, .. info, 131, 0, 0, 18, .. point, .. encoded];
        File.WriteAllBytes(path, all);
        using (var decoder = new Flac(path))
        {
            Assert.Equal(depth, decoder.Format.BitDepth);
            var actual = new int[expected.Count];
            Assert.Equal(offset, decoder.Read(actual));
            Assert.Equal(expected.ToArray(), actual);
            decoder.Seek(73);
            Assert.Equal(offset - 73, decoder.Read(actual));
            Assert.True(actual.AsSpan(0, (offset - 73)*2).SequenceEqual(expected.ToArray().AsSpan(146)));
        }
        Assert.True(new AudioFiles().Verify(path, default).Match);
        Assert.Equal(expected.ToArray(), fixture.Reference(path));
        all[70] ^= 1;
        File.WriteAllBytes(path, all);
        Assert.Contains("CRC-8", new AudioFiles().Verify(path, default).Message);
    }
}
