using Faceplate.Engine;

namespace Faceplate.App;

/// <summary>
/// Prepares what the game does to a song's sound: a copy of the part being played, so it can go quiet when the player misses, a crowd that sings the choruses,
/// and the crowd's own noise. Nothing is written to disk. It is made again for each song, a few seconds for every minute of music.
/// </summary>
sealed class GameSound(IAudioFiles files, Stems stems, string sounds, GameAudio audio)
{
    readonly SemaphoreSlim _one = new(1, 1); CancellationTokenSource? _stop; readonly Dictionary<string, float[]> _sounds = []; Task? _loading;
    public GameAudio Audio => audio;

    /// <summary>Takes over from whatever was being prepared. The part and the singers join in as soon as they are ready, even in the middle of the song.</summary>
    public void Prepare(string path, Chart.Part part, (double From, double To)[] chorus, Action<double> progress)
    {
        Stop(); if (part == Chart.Part.Everything) part = Chart.Part.Guitar; if (!stems.Ready) return; var stop = (_stop = new()).Token;
        _ = Task.Run(async () =>
        {
            try
            {
                await _one.WaitAsync(stop);
                try
                {
                    Thread.CurrentThread.Priority = ThreadPriority.BelowNormal; var pcm = files.Stereo(path, GameAudio.Rate, stop); var rate = files.Probe(path).Format.SampleRate; var which = part switch { Chart.Part.Vocals => 0, Chart.Part.Drums => 1, Chart.Part.Bass => 2, _ => 3 };
                    var (l, r, voice) = stems.Take(pcm, which, progress, stop); pcm = []; if (stop.IsCancellationRequested) return;
                    audio.Part = new(path, [(0, Pack(l, r, rate))]); l = r = [];
                    if (chorus.Length > 0) { var o = new (long, short[])[chorus.Length]; for (var i = 0; i < o.Length; i++) { stop.ThrowIfCancellationRequested(); var (a, b) = Choir(voice, chorus[i].From, chorus[i].To, i); o[i] = ((long)Math.Round(Math.Max(0, (long)(chorus[i].From * GameAudio.Rate)) * (double)rate / GameAudio.Rate), Pack(a, b, rate)); } if (!stop.IsCancellationRequested) audio.Choir = new(path, o); }
                    progress(1);
                }
                finally { Thread.CurrentThread.Priority = ThreadPriority.Normal; _one.Release(); }
            }
            catch (OperationCanceledException) { }
            catch (Exception e) { Store.Log($"Game sound: {e.Message}"); }
        }, CancellationToken.None);
    }
    public void Stop() { _stop?.Cancel(); _stop = null; audio.Quiet(); audio.Part = audio.Choir = null; }

    /// <summary>16-bit stereo at the song's own rate, so every sample lines up with one of the file's.</summary>
    static short[] Pack(float[] l, float[] r, int rate)
    {
        var x = new float[l.Length * 2]; for (var i = 0; i < l.Length; i++) { x[i * 2] = l[i]; x[i * 2 + 1] = r[i]; } if (rate != GameAudio.Rate) x = NoteMaker.Resample(x, GameAudio.Rate, rate);
        var o = new short[x.Length]; for (var i = 0; i < x.Length; i++) o[i] = (short)Math.Clamp(Math.Round(x[i] * 32768), -32768, 32767); return o;
    }

    /// <summary>
    /// A crowd singing along, made from the singer: many copies, each from somewhere else in the room, a little late and never quite in tune.
    /// A small echo puts them all in the same hall.
    /// </summary>
    internal static (float[] Left, float[] Right) Choir(float[] voice, double from, double to, int seed)
    {
        const int rate = GameAudio.Rate, people = 22; int a = Math.Max(0, (int)(from * rate)), n = Math.Max(0, Math.Min(voice.Length, (int)(to * rate)) - a); var l = new float[n + rate]; var r = new float[n + rate]; var rnd = new Random(seed + 5); double heard = 0; for (var i = 0; i < n; i++) heard += voice[a + i] * (double)voice[a + i];
        for (var p = 0; p < people; p++)
        {
            double late = (.012 + .085 * rnd.NextDouble()) * rate, sway = (.0012 + .0022 * rnd.NextDouble()) * rate, speed = (.25 + .55 * rnd.NextDouble()) * 2 * Math.PI / rate, phase = rnd.NextDouble() * 7, side = rnd.NextDouble(), near = .5 + rnd.NextDouble(), warm = .16 + .3 * rnd.NextDouble(), low = 0, high = 0; double gl = Math.Cos(side * Math.PI / 2) * near, gr = Math.Sin(side * Math.PI / 2) * near;
            for (var i = 0; i < l.Length; i++) { var at = a + i - late + sway * Math.Sin(phase + speed * i); var k = (int)Math.Floor(at); double f = at - k, v = k >= a && k + 1 < Math.Min(voice.Length, a + n) ? voice[k] + (voice[k + 1] - voice[k]) * f : 0; low += (v - low) * warm; high += (low - high) * .03; v = low - high; l[i] += (float)(v * gl); r[i] += (float)(v * gr); }
        }
        foreach (var (x, delays) in new[] { (l, new[] { 1687, 2203, 2749 }), (r, [1801, 2347, 2551]) }) { var dry = (float[])x.Clone(); foreach (var d in delays) { var echo = new float[x.Length]; for (var i = 0; i < x.Length; i++) { echo[i] = dry[i] * .3f + (i >= d ? echo[i - d] * .66f : 0); if (i >= d) x[i] += echo[i - d] * .5f; } } }
        // About as loud as the singer was, whatever the copies did to each other. The game sets how much of it is heard.
        double made = 0; for (var i = 0; i < n; i++) made += (l[i] * (double)l[i] + r[i] * (double)r[i]) / 2; var gain = made > 0 ? (float)Math.Min(4, Math.Sqrt(heard / made)) : 0; int soft = rate * 2 / 5, tail = rate * 4 / 5;
        for (var i = 0; i < l.Length; i++) { var g = gain * Math.Min(1, (float)i / soft) * Math.Min(1, (float)(l.Length - 1 - i) / tail); l[i] *= g; r[i] *= g; } return (l, r);
    }

    /// <summary>Reads the crowd's sounds once, and makes the clank of a string struck at the wrong time.</summary>
    public Task Load() => _loading ??= Task.Run(() =>
    {
        try
        {
            foreach (var f in Directory.GetFiles(sounds, "*.mp3")) { var x = files.Stereo(f, GameAudio.Rate, default); lock (_sounds) _sounds[Path.GetFileNameWithoutExtension(f)] = x; }
            lock (_sounds) { if (_sounds.TryGetValue("roar", out var roar)) audio.Loop = Joined(roar, GameAudio.Rate); for (var i = 0; i < 3; i++) _sounds["clank" + i] = Clank(i); _sounds["zap"] = Zap(false); _sounds["smash"] = Zap(true); }
        }
        catch (Exception e) when (e is IOException or InvalidDataException or UnauthorizedAccessException) { Store.Log($"Game sound: {e.Message}"); }
    });
    public void Shout(string name, float gain) { lock (_sounds) if (_sounds.TryGetValue(name, out var s)) audio.Shout(s, gain); }

    /// <summary>Lays the end over the beginning, so it can go round without a seam.</summary>
    internal static float[] Joined(float[] x, int fade)
    {
        int n = x.Length / 2 - fade; if (n <= fade) return x; var o = x[..(n * 2)]; for (var i = 0; i < fade; i++) { var (b, a) = Math.SinCos(Math.PI / 2 * i / fade); for (var c = 0; c < 2; c++) o[i * 2 + c] = (float)(x[i * 2 + c] * b + x[(n + i) * 2 + c] * a); } return o;
    }
    /// <summary>An attack on its way out, or one that has just landed.</summary>
    static float[] Zap(bool landed)
    {
        const int rate = GameAudio.Rate; var n = (int)(rate * (landed ? .9 : .5)); var o = new float[n * 2]; var rnd = new Random(3); double turn = 0, crackle = 0;
        for (var i = 0; i < n; i++) { var t = (double)i / rate; var hz = landed ? 150 * Math.Exp(-t * 5) + 38 : 240 + 2600 * t; turn += 2 * Math.PI * hz / rate; crackle += (rnd.NextDouble() * 2 - 1 - crackle) * (landed ? .25 : .6); var v = Math.Tanh((Math.Sin(turn) + .5 * Math.Sin(turn * 2.01) + crackle * (landed ? 2.2 * Math.Exp(-t * 9) : .8)) * 1.4) * Math.Exp(-t * (landed ? 4.5 : 7)) * Math.Min(1, i / 60d) * Math.Min(1, (n - i) / 900d) * .42; o[i * 2] = o[i * 2 + 1] = (float)v; }
        return o;
    }
    static float[] Clank(int seed)
    {
        const int rate = GameAudio.Rate; var n = rate / 6; var o = new float[n * 2]; var rnd = new Random(seed + 1); double pitch = 170 + seed * 38, last = 0; double[] tones = [1, 2.01, 3.03, 4.09, 5.2, 7.4];
        for (var i = 0; i < n; i++) { var t = (double)i / rate; double v = 0; for (var k = 0; k < tones.Length; k++) v += Math.Sin(2 * Math.PI * pitch * tones[k] * t + k) * Math.Exp(-t * (26 + 9 * k)) / (1 + k * .6); last += (rnd.NextDouble() * 2 - 1 - last) * .5; v = Math.Tanh((v * .5 + last * 1.6 * Math.Exp(-t * 70)) * 1.6) * Math.Min(1, i / 30d) * Math.Min(1, (n - i) / 400d) * .3; o[i * 2] = o[i * 2 + 1] = (float)v; }
        return o;
    }
}
