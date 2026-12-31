using System.Diagnostics;
using System.Runtime.InteropServices;
using Faceplate.Engine;
using Xunit;
using Xunit.Abstractions;

namespace Engine.Tests;

internal sealed class Fixtures : IDisposable
{
    readonly string folder = Directory.CreateTempSubdirectory().FullName;
    public string PathFor(string name) => Path.Combine(folder, name);
    public void Dispose() => Directory.Delete(folder, true);
    public string Generate(string stem, string signal, string options, string extension = ".flac")
    {
        var path = PathFor(stem + extension);
        Run($"-f lavfi -i \"{signal}\" {options} \"{path}\"");
        return path;
    }

    public static void Run(string command)
    {
        using var p = Process.Start(new ProcessStartInfo("ffmpeg", "-nostdin -v error -y " + command)
        { UseShellExecute = false, CreateNoWindow = true, RedirectStandardError = true })!;
        string errors = p.StandardError.ReadToEnd();
        p.WaitForExit();
        Assert.True(p.ExitCode == 0, errors);
    }

    public int[] Reference(string path)
    {
        var output = PathFor("ref.raw");
        Run($"-i \"{path}\" -f s32le \"{output}\"");
        return MemoryMarshal.Cast<byte,int>(File.ReadAllBytes(output)).ToArray();
    }
}

public class DecodeTests(ITestOutputHelper log)
{
    [Fact]
    public void AnalysisReadsBoundedMonoAndCanBeInterrupted()
    {
        using var files = new Fixtures();
        var path = files.Generate("excerpt", "sine=frequency=440:sample_rate=44100:duration=61", "-ac 2");
        var audio = new AudioFiles();
        var samples = audio.Excerpts(path, 12000, () => { });
        Assert.Equal(48 * 12000, samples.Length);
        Assert.InRange(samples.Max(), .08f, .10f);
        int checks = 0;
        Assert.Throws<OperationCanceledException>(() => audio.Excerpts(path, 12000, () => { if (++checks == 5) throw new OperationCanceledException(); }));
    }

    [Fact]
    public void LevelsAndSeeks()
    {
        using var files = new Fixtures();
        for (int level = 0; level <= 12; level++)
        {
            int rate = new[] { 44100, 48000, 96000, 192000 }[level % 4];
            int bits = new[] {16, 24, 32}[level % 3];
            int ch = new[] {2, 1, 6}[level % 3];
            string signal = (level % 5) switch
            {
                0 => $"anoisesrc=d=0.5:r={rate}:seed=98",
                1 => $"anullsrc=d=0.5:r={rate}",
                2 => $"aevalsrc=if(lt(mod(n\\,37)\\,19)\\,1\\,-1):s={rate}:d=0.5",
                _ => $"sine=f=997:r={rate}:d=0.5"
            };
            var path = files.Generate("level" + level, signal,
                $"-ac {ch} -sample_fmt {(bits == 16 ? "s16" : "s32")} -bits_per_raw_sample {bits} -strict -2 -compression_level {level}");
            Check(files, path);
        }
    }

    static void Check(Fixtures files, string path)
    {
        var expected = files.Reference(path);
        using var d = new Flac(path);
        int c = d.Format.Channels;
        var actual = new int[expected.Length + c];
        Assert.Equal(expected.Length / c, d.Read(actual));
        Assert.True(expected.AsSpan().SequenceEqual(actual.AsSpan(0, expected.Length)));
        var rng = new Random(61);
        for (int i = 0; i < 16; i++)
        {
            int frame = rng.Next(expected.Length / c);
            d.Seek(frame);
            int n = d.Read(actual.AsSpan(0, 777 * c));
            Assert.Equal(Math.Min(777, expected.Length / c - frame), n);
            Assert.True(expected.AsSpan(frame * c, n * c).SequenceEqual(actual.AsSpan(0, n * c)));
        }
        Assert.True(new AudioFiles().Verify(path, default).Match);
    }

    [Fact]
    public void UnknownLengthId3AndDamage()
    {
        using var files = new Fixtures();
        var path = files.Generate("original", "anoisesrc=d=1:r=44100:seed=31", "-ac 2 -sample_fmt s16");
        byte[] bytes = File.ReadAllBytes(path);
        byte[] copy = (byte[])bytes.Clone();
        copy[21] &= 240;
        copy.AsSpan(22, 4).Clear();
        byte[] tag = [73, 68, 51, 4, 0, 0, 0, 0, 0, 0];
        File.WriteAllBytes(path, [..tag, ..copy]);
        Assert.Equal(1, new AudioFiles().Probe(path).DurationSec);
        Check(files, path);
        bytes[^12] ^= 1;
        File.WriteAllBytes(path, bytes);
        Assert.False(new AudioFiles().Verify(path, default).Match);
        File.WriteAllBytes(path, bytes[..^64]);
        Assert.False(new AudioFiles().Verify(path, default).Match);
    }

    [Fact]
    public void Mp3TrimAndWaveFormats()
    {
        using var files = new Fixtures();
        foreach (string encoding in new[] { "pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_f32le", "libmp3lame" })
        {
            bool mp3 = encoding == "libmp3lame";
            var path = files.Generate(encoding, "sine=f=997:r=44100:d=1", $"-ac 2 -c:a {encoding}", mp3 ? ".mp3" : ".wav");
            using var d = Decoder.Open(path);
            Assert.Equal(44100, d.Total);
            var data = new int[90000];
            int frames = 0, n;
            while ((n = d.Read(data.AsSpan(2 * frames))) > 0) frames += n;
            Assert.Equal(44100, frames);
            if (mp3)
            {
                var reference = files.Reference(path);
                for (int i = 0; i < 88200; i++)
                    Assert.InRange(Math.Abs(BitConverter.Int32BitsToSingle(data[i]) - reference[i] / 2147483648d), 0, .0001);
            }
            else if (!d.Format.IsFloat)
                Assert.True(files.Reference(path).AsSpan().SequenceEqual(data.AsSpan(0, 88200)));
        }
    }

    [Theory]
    [InlineData("aac", ".m4a")]
    [InlineData("aac", ".aac")]
    [InlineData("alac", ".m4a")]
    public void WindowsDecoders(string codec, string suffix)
    {
        using var files = new Fixtures();
        var path = files.Generate("example", "sine=f=420:r=44100:d=0.5", $"-ac 2 -c:a {codec}", suffix);
        using var d = Decoder.Open(path);
        Assert.Equal(44100, d.Format.SampleRate);
        Assert.Equal(codec == "alac", d.Lossless);
        var buffer = new int[16384];
        int count = 0, read;
        while ((read = d.Read(buffer)) > 0) count += read;
        Assert.InRange(count, 20000, 26000);
        Assert.InRange(new AudioFiles().Waveform(path, 32, default).Max(), .04f, .3f);
    }

    [Fact]
    public void Speed()
    {
        using var files = new Fixtures();
        var path = files.Generate("speed", "aevalsrc=0.2*sin(9200*t)+0.1*sin(120*t)|0.3*cos(870*t):s=44100:d=30", "-sample_fmt s16");
        using var d = new Flac(path);
        int[] buffer = new int[32768];
        while (d.Read(buffer) > 0) { }
        d.Seek(0);
        var sw = Stopwatch.StartNew();
        long before = GC.GetAllocatedBytesForCurrentThread();
        while (d.Read(buffer) > 0) { }
        long allocations = GC.GetAllocatedBytesForCurrentThread() - before;
        log.WriteLine($"{30 / sw.Elapsed.TotalSeconds:F1}x, {allocations} allocated bytes");
        Assert.Equal(0, allocations);
    }

    [Fact]
    public void OptionalLibrary()
    {
        var root = Environment.GetEnvironmentVariable("FACEPLATE_VERIFY_FOLDER");
        if (string.IsNullOrEmpty(root)) return;
        int count = 0;
        double seconds = 0;
        var sw = Stopwatch.StartNew();
        foreach (var file in Directory.EnumerateFiles(root, "*.flac", SearchOption.AllDirectories))
        {
            var api = new AudioFiles();
            seconds += api.Probe(file).DurationSec;
            Assert.True(api.Verify(file, default).Match);
            count++;
        }
        log.WriteLine($"{count} files verified @ {seconds / sw.Elapsed.TotalSeconds:F1}x including MD5");
    }
}
