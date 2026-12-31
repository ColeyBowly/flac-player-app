using System.Numerics;
using Microsoft.ML.OnnxRuntime;

namespace Faceplate.App;

/// <summary>
/// Takes a finished song apart into singing, drums, bass and everything else, which in most bands is guitars and keys. Spleeter (Deezer, MIT)
/// says how much of every moment and pitch belongs to each, and the song itself is shared out by that, so the four always add up to the original.
/// </summary>
sealed class Stems(string models)
{
    public static readonly string[] Names = ["vocals", "drums", "bass", "other"];
    const int Size = 4096, Hop = 1024, Block = 512, Bins = 1024, Pad = Size - Hop;
    string File(string name) => Path.Combine(models, "stems", name + ".fp16.onnx");
    public bool Ready => Names.All(n => System.IO.File.Exists(File(n)));
    static readonly double[] Window = [.. Enumerable.Range(0, Size).Select(i => .5 - .5 * Math.Cos(2 * Math.PI * i / Size))];

    /// <summary>Stereo in, both channels in turn at 44.1 kHz. Four mono songs out, in the order of <see cref="Names"/>.</summary>
    public float[][] Split(float[] pcm, Action<double> progress, CancellationToken stop) => Work(pcm, -1, progress, stop);
    /// <summary>The left and right of one of the four, and all the singing in mono.</summary>
    public (float[] Left, float[] Right, float[] Vocals) Take(float[] pcm, int which, Action<double> progress, CancellationToken stop) { var o = Work(pcm, which, progress, stop); return (o[0], o[1], o[2]); }
    float[][] Work(float[] pcm, int which, Action<double> progress, CancellationToken stop)
    {
        // A few threads, not all of them: something else may be running.
        var threads = Math.Clamp(Environment.ProcessorCount / 3, 1, 6); using var o = new SessionOptions { IntraOpNumThreads = threads, InterOpNumThreads = 1, EnableCpuMemArena = false }; o.AddSessionConfigEntry("session.intra_op.allow_spinning", "0");
        var nets = new List<InferenceSession>(); var par = new ParallelOptions { MaxDegreeOfParallelism = threads, CancellationToken = stop };
        try
        {
            foreach (var n in Names) nets.Add(new(File(n), o));
            int length = pcm.Length / 2, frames = (Pad + length + Hop - 1) / Hop; var songs = Names.Select(_ => new float[length]).ToArray(); if (length == 0) return songs;
            var z = new Complex[Block][]; var made = new Complex[Block * 2][]; for (var i = 0; i < Block; i++) { z[i] = new Complex[Size]; made[i] = new Complex[Size]; made[Block + i] = new Complex[Size]; } var x = new float[2 * Block * Bins];
            for (var first = 0; first < frames; first += Block)
            {
                stop.ThrowIfCancellationRequested(); var count = Math.Min(Block, frames - first); Array.Clear(x);
                Parallel.For(0, count, par, f =>
                {
                    // Left and right share one transform, as its real and imaginary halves.
                    var at = (first + f) * Hop - Pad; var y = z[f]; for (var i = 0; i < Size; i++) { var p = at + i; y[i] = p >= 0 && p < length ? new(pcm[p * 2] * Window[i], pcm[p * 2 + 1] * Window[i]) : default; } Voice.Fft(y);
                    for (var k = 0; k < Bins; k++) { var a = y[k]; var b = Complex.Conjugate(y[(Size - k) % Size]); x[f * Bins + k] = (float)((a + b) / 2).Magnitude; x[(Block + f) * Bins + k] = (float)((a - b) / 2).Magnitude; }
                });
                var est = new float[4][]; using (var input = OrtValue.CreateTensorValueFromMemory(x, [2, 1, Block, Bins])) using (var run = new RunOptions())
                    for (var s = 0; s < 4; s++) { stop.ThrowIfCancellationRequested(); using var y = nets[s].Run(run, ["x"], [input], ["y"]); est[s] = y[0].GetTensorDataAsSpan<float>().ToArray(); progress((first + count * (s + 1) / 4d) / frames); }
                Parallel.For(0, count, par, f =>
                {
                    // Two of the four go back through each transform. Above what the network looks at, a moment's average share carries on up.
                    Complex[] one = made[f], two = made[Block + f]; Array.Clear(one); Array.Clear(two); Span<double> l = stackalloc double[4], r = stackalloc double[4], ml = stackalloc double[4], mr = stackalloc double[4];
                    for (var k = 1; k < Size / 2; k++)
                    {
                        if (k < Bins) { double tl = 1e-10, tr = 1e-10; for (var s = 0; s < 4; s++) { double a = est[s][f * Bins + k], b = est[s][(Block + f) * Bins + k]; tl += l[s] = a * a; tr += r[s] = b * b; } for (var s = 0; s < 4; s++) { ml[s] += l[s] = (l[s] + 2.5e-11) / tl; mr[s] += r[s] = (r[s] + 2.5e-11) / tr; } }
                        else if (k == Bins) for (var s = 0; s < 4; s++) { l[s] = ml[s] / (Bins - 1); r[s] = mr[s] / (Bins - 1); }
                        var p = z[f][k]; var q = Complex.Conjugate(z[f][Size - k]); Complex left = (p + q) / 2, right = (p - q) / new Complex(0, 2);
                        Complex a0 = left * l[0] + right * r[0], a1 = left * l[1] + right * r[1], a2 = left * l[2] + right * r[2], a3 = left * l[3] + right * r[3]; var i = Complex.ImaginaryOne; if (which >= 0) { a2 = a0; a0 = left * l[which] * 2; a1 = right * r[which] * 2; a3 = 0; }
                        // Swapping the halves turns a forward transform into the way back.
                        Complex u = a0 + i * a1, v = Complex.Conjugate(a0) + i * Complex.Conjugate(a1), g = a2 + i * a3, h = Complex.Conjugate(a2) + i * Complex.Conjugate(a3);
                        one[k] = new(u.Imaginary, u.Real); one[Size - k] = new(v.Imaginary, v.Real); two[k] = new(g.Imaginary, g.Real); two[Size - k] = new(h.Imaginary, h.Real);
                    }
                    Voice.Fft(one); Voice.Fft(two);
                });
                for (var f = 0; f < count; f++)
                {
                    var at = (first + f) * Hop - Pad; Complex[] one = made[f], two = made[Block + f];
                    for (var i = Math.Max(0, -at); i < Size && at + i < length; i++) { var w = Window[i] / (Size * 3d); songs[0][at + i] += (float)(one[i].Imaginary * w); songs[1][at + i] += (float)(one[i].Real * w); songs[2][at + i] += (float)(two[i].Imaginary * w); songs[3][at + i] += (float)(two[i].Real * w); }
                }
            }
            return songs;
        }
        finally { nets.ForEach(n => n.Dispose()); }
    }
}
