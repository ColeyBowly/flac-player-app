using System.Collections.Concurrent;

namespace Faceplate.Engine;

/// <summary>
/// What the game does to the song while it plays. The player's own instrument is taken out while they are missing, by subtracting a copy of just that part,
/// and a crowd can be heard on top. When none of that is going on the song passes through untouched, bit for bit.
/// The levels may be set from any thread. Everything that changes per sample belongs to the output thread.
/// </summary>
public sealed class GameAudio
{
    /// <summary>Sound that runs along with one song, as stretches of 16-bit stereo at that song's own rate.</summary>
    public sealed record Layer(string Path, (long At, short[] Stereo)[] Spans);
    public const int Rate = 44100;

    volatile Layer? part, choir;
    volatile float cut, sing, roar;
    volatile float[]? loop;
    readonly ConcurrentQueue<(float[] Sound, float Gain)> shouts = new();

    public Layer? Part { get => part; set => part = value; }
    public Layer? Choir { get => choir; set => choir = value; }
    /// <summary>1 takes the part out of the song, 0 leaves the song alone.</summary>
    public float Cut { set => cut = Math.Clamp(value, 0, 1); }
    public float Sing { set => sing = Math.Clamp(value, 0, 2); }
    public float Roar { set => roar = Math.Clamp(value, 0, 2); }
    /// <summary>The noise a crowd makes all the time. It should already join up end to end.</summary>
    public float[]? Loop { set => loop = value; }
    public void Shout(float[] stereo, float gain) { if (shouts.Count < 16 && stereo.Length > 1) shouts.Enqueue((stereo, gain)); }
    public void Quiet() { cut = sing = roar = 0; shouts.Clear(); }

    struct Voice { internal float[]? Sound; internal float Gain; internal double At; }
    /// <summary>The moving parts, one set for each time the output is opened.</summary>
    internal sealed class Player(GameAudio game, int input, int output)
    {
        readonly Voice[] voices = new Voice[8];
        readonly double down = 1 / (.012 * input), up = 1 / (.006 * input), slow = 1 / (.35 * input), slower = 1 / (.5 * output), step = (double)Rate / output;
        double cutNow, singNow, roarNow, at;
        int partSpan, choirSpan;
        internal bool Idle => cutNow == 0 && game.cut == 0 && singNow == 0 && game.sing == 0 && NoCrowd;
        bool NoCrowd { get { if (roarNow != 0 || game.roar != 0 || !game.shouts.IsEmpty) return false; foreach (ref var v in voices.AsSpan()) if (v.Sound != null) return false; return true; } }

        static double Move(double now, double to, double step) => now < to ? Math.Min(to, now + step) : Math.Max(to, now - step);
        static bool Find(Layer? layer, string path, long frame, ref int span, out short[] data, out int i)
        {
            data = []; i = 0; if (layer == null || layer.Path != path) return false; var all = layer.Spans; if (all.Length == 0) return false; if (span >= all.Length) span = 0;
            // Playing on finds the same stretch or the next one. A jump looks through them all, and there are only a few.
            for (int k = 0; k < all.Length; k++) { var (at, s) = all[span]; long d = frame - at; if (d >= 0 && d * 2 + 1 < s.Length) { data = s; i = (int)d * 2; return true; } span = span + 1 == all.Length ? 0 : span + 1; }
            return false;
        }

        /// <summary>Changes one frame of the song itself, before any change of rate.</summary>
        internal void Song(Span<double> frame, string path, long at)
        {
            cutNow = Move(cutNow, game.cut, cutNow < game.cut ? down : up); singNow = Move(singNow, game.sing, slow);
            if (cutNow > 0 && Find(game.part, path, at, ref partSpan, out var p, out var i)) Add(frame, p[i] / 32768d, p[i + 1] / 32768d, -cutNow);
            if (singNow > 0 && Find(game.choir, path, at, ref choirSpan, out p, out i)) Add(frame, p[i] / 32768d, p[i + 1] / 32768d, singNow);
        }
        static void Add(Span<double> frame, double l, double r, double gain) { if (frame.Length == 1) frame[0] += (l + r) / 2 * gain; else { frame[0] += l * gain; frame[1] += r * gain; } }

        /// <summary>Adds the crowd to one frame on its way out.</summary>
        internal void Crowd(Span<double> frame)
        {
            while (game.shouts.TryDequeue(out var s)) { int k = 0; for (int i = 0; i < voices.Length; i++) { if (voices[i].Sound == null) { k = i; break; } if (voices[i].At > voices[k].At) k = i; } voices[k] = new() { Sound = s.Sound, Gain = s.Gain }; }
            double l = 0, r = 0; roarNow = Move(roarNow, game.roar, slower);
            if (roarNow > 0 && game.loop is { Length: > 3 } loop) { int n = loop.Length / 2; if (at >= n) at %= n; Read(loop, at, (int)at + 1 == n ? 0 : (int)at + 1, roarNow, ref l, ref r); at += step; if (at >= n) at -= n; }
            foreach (ref var v in voices.AsSpan())
            {
                if (v.Sound == null) continue; if ((int)v.At + 1 >= v.Sound.Length / 2) { v.Sound = null; continue; } Read(v.Sound, v.At, (int)v.At + 1, v.Gain, ref l, ref r); v.At += step;
            }
            if (l != 0 || r != 0) Add(frame, l, r, 1);
        }
        static void Read(float[] s, double at, int next, double gain, ref double l, ref double r) { int i = (int)at; double f = at - i; l += (s[i * 2] + (s[next * 2] - s[i * 2]) * f) * gain; r += (s[i * 2 + 1] + (s[next * 2 + 1] - s[i * 2 + 1]) * f) * gain; }

        /// <summary>A loud song with a crowd on top would clip, so the very top is rounded off instead.</summary>
        internal static double Soft(double x) { var a = Math.Abs(x); return a <= .88 ? x : Math.Sign(x) * (.88 + .12 * Math.Tanh((a - .88) / .12)); }
    }
}
