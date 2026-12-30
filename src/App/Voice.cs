using System.Numerics;
using System.Security.Cryptography;
using System.Text;
using Faceplate.Engine;
using Microsoft.ML.OnnxRuntime;

namespace Faceplate.App;

/// <summary>
/// Finds the singing in a song, so a character can mouth it. Spleeter (Deezer, MIT) separates the voice, and only how loud and how open
/// it is gets kept: two bytes for every 1024 samples at 44.1 kHz. Each song is worked through once, on one idle-priority thread.
/// </summary>
sealed class Voice(string models, IAudioFiles files) : IDisposable
{
    public const int Size = 4096, Hop = 1024, Rate = 44100, Block = 512, Bins = 1024;
    InferenceSession? _voice; readonly Lock _gate = new();
    string Net => Path.Combine(models, "stems", "vocals.fp16.onnx");
    public bool Ready => File.Exists(Net);
    static string Cached(Track t) => Path.Combine(Store.CacheDir("voices"), Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{t.Path}|{t.Size}|{t.Modified}")))[..24] + ".bin");
    public static byte[]? Known(Track t) => File.Exists(Cached(t)) ? File.ReadAllBytes(Cached(t)) : null;

    /// <summary>Works outward from <paramref name="at"/> seconds and hands over each stretch as it is ready: first frame, then level and openness in turn.</summary>
    public void Find(Track t, double at, Action<int, byte[]> part, CancellationToken stop)
    {
        var done = new ManualResetEventSlim(); Exception? fault = null;
        var thread = new Thread(() => { try { Work(t, at, part, stop); } catch (Exception e) { fault = e; } finally { done.Set(); } }) { IsBackground = true, Priority = ThreadPriority.Lowest, Name = "Voice" };
        thread.Start(); done.Wait(); if (fault != null) throw fault;
    }
    void Work(Track t, double at, Action<int, byte[]> part, CancellationToken stop)
    {
        lock (_gate)
        {
            if (Known(t) is { } old) { part(0, old); return; }
            var pcm = files.Stereo(t.Path, Rate, stop); var frames = Math.Max(0, (pcm.Length / 2 - Size) / Hop + 1); if (frames == 0) return;
            var all = new byte[frames * 2]; var blocks = (frames + Block - 1) / Block; var from = Math.Clamp((int)(at * Rate / Hop / Block), 0, blocks - 1);
            for (var i = 0; i < blocks; i++) { stop.ThrowIfCancellationRequested(); var b = (from + i) % blocks; var got = Stretch(pcm, b * Block, Math.Min(Block, frames - b * Block)); got.CopyTo(all, b * Block * 2); part(b * Block, got); }
            File.WriteAllBytes(Cached(t), all);
        }
    }
    static InferenceSession Load(string path)
    {
        using var o = new SessionOptions { IntraOpNumThreads = 1, InterOpNumThreads = 1, ExecutionMode = ExecutionMode.ORT_SEQUENTIAL }; o.AddSessionConfigEntry("session.intra_op.allow_spinning", "0"); return new(path, o);
    }
    static readonly float[] Window = [.. Enumerable.Range(0, Size).Select(i => .5f - .5f * MathF.Cos(2 * MathF.PI * i / Size))];
    byte[] Stretch(float[] pcm, int first, int count)
    {
        _voice ??= Load(Net);
        // Both channels go through one transform, as the real and imaginary halves.
        var x = new float[2 * Block * Bins]; var z = new Complex[Size];
        for (var f = 0; f < count; f++)
        {
            var o = (first + f) * Hop * 2; for (var i = 0; i < Size; i++) z[i] = new(pcm[o + i * 2] * Window[i], pcm[o + i * 2 + 1] * Window[i]); Fft(z);
            for (var k = 0; k < Bins; k++) { var a = z[k]; var b = Complex.Conjugate(z[(Size - k) % Size]); x[f * Bins + k] = (float)((a + b) / 2).Magnitude; x[(Block + f) * Bins + k] = (float)((a - b) / 2).Magnitude; }
        }
        using var input = OrtValue.CreateTensorValueFromMemory(x, [2, 1, Block, Bins]); using var opt = new RunOptions();
        using var v = _voice.Run(opt, ["x"], [input], ["y"]); var vs = v[0].GetTensorDataAsSpan<float>();
        var got = new byte[count * 2]; int Bin(double hz) => (int)Math.Round(hz * Size / Rate); int lo = Bin(180), top = Bin(5000), open0 = Bin(550), open1 = Bin(1300), shut1 = Bin(500);
        for (var f = 0; f < count; f++)
        {
            double sum = 1e-12, open = 0, shut = 1e-9;
            for (var c = 0; c < 2; c++) for (var k = lo; k < top; k++)
            {
                var i = (c * Block + f) * Bins + k; double a = vs[i], b = Math.Max(0, x[i] - a), m = a * a / (a * a + b * b + 1e-10) * x[i]; m *= m; sum += m;
                if (k >= open0 && k < open1) open += m; else if (k < shut1) shut += m;
            }
            // Level: half a decibel a step, silence at 0. Openness: "ah" carries its strength higher up than "ee" and "oo".
            got[f * 2] = (byte)Math.Clamp((10 * Math.Log10(sum) + 60) * 2, 0, 255); got[f * 2 + 1] = (byte)(255 * open / (open + shut));
        }
        return got;
    }
    static readonly System.Collections.Concurrent.ConcurrentDictionary<int, Complex[]> Turns = new();
    internal static void Fft(Complex[] z)
    {
        var n = z.Length; var turn = Turns.GetOrAdd(n, n => [.. Enumerable.Range(0, n / 2).Select(k => Complex.FromPolarCoordinates(1, -2 * Math.PI * k / n))]);
        for (int i = 1, j = 0; i < n; i++) { var b = n >> 1; for (; (j & b) != 0; b >>= 1) j ^= b; j ^= b; if (i < j) (z[i], z[j]) = (z[j], z[i]); }
        for (var len = 2; len <= n; len <<= 1) { int h = len >> 1, step = n / len; for (var i = 0; i < n; i += len) for (var k = 0; k < h; k++) { ref var a = ref z[i + k]; ref var b = ref z[i + k + h]; var w = turn[k * step]; var v = new Complex(b.Real * w.Real - b.Imaginary * w.Imaginary, b.Real * w.Imaginary + b.Imaginary * w.Real); b = a - v; a += v; } }
    }
    public void Dispose() { if (_gate.TryEnter(2000)) try { _voice?.Dispose(); } finally { _gate.Exit(); } }
}
