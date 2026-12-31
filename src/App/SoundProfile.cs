using System.Numerics;

namespace Faceplate.App;

static class SoundProfile
{
    public const int Rate = 12000, Bands = 10, Pitches = 12, Count = 6 + 2 * Bands + Pitches;
    const int Size = 2048, Hop = Rate / 100;
    static readonly double[] Window = [.. Enumerable.Range(0, Size).Select(i => .5 - .5 * Math.Cos(2 * Math.PI * i / Size))];

    // Beat, level, dynamic range, brightness, attack strength, flatness,
    // then the mean and spread of the spectral envelope and a pitch class histogram.
    public static float[] Measure(float[] pcm, Action check)
    {
        if (pcm.Length < Hop) throw new InvalidDataException();
        var levels = new double[pcm.Length / Hop]; var onset = new double[levels.Length];
        double energy = 0, last = 0, attacks = 0;
        for (int frame = 0; frame < levels.Length; frame++)
        {
            if (frame % 100 == 0) check();
            double e = 0;
            for (int j = frame * Hop; j < (frame + 1) * Hop; j++) e += pcm[j] * pcm[j];
            energy += e; var rms = Math.Sqrt(e / Hop);
            levels[frame] = 20 * Math.Log10(1e-6 + rms);
            onset[frame] = Math.Max(0, rms - last); attacks += onset[frame] * onset[frame]; last = rms;
        }
        Array.Sort(levels);
        double power = energy / (levels.Length * Hop);
        var features = new float[Count];
        features[0] = Tempo(onset);
        features[1] = (float)(10 * Math.Log10(1e-12 + power));
        features[2] = (float)(levels[levels.Length * 9 / 10] - levels[levels.Length / 10]);
        features[4] = (float)Math.Sqrt(attacks / (1e-12 + energy / Hop));

        var fft = new Complex[Size]; var band = new double[Bands]; var sum = new double[Bands]; var sq = new double[Bands];
        var chroma = new double[Pitches]; double centroid = 0, flatness = 0; int frames = 0;
        for (int at = 0; at + Size <= Math.Max(Size, pcm.Length); at += Hop * 10)
        {
            check(); double level = 0;
            for (int j = 0; j < Size; j++)
            {
                var sample = at + j < pcm.Length ? pcm[at + j] : 0;
                level += sample * sample; fft[j] = sample * Window[j];
            }
            if (level < Math.Max(1e-10, power * Size * .01)) continue;
            Voice.Fft(fft); Array.Clear(band); double total = 0, moment = 0, log = 0;
            for (int k = 1; k < Size / 2; k++)
            {
                double hz = k * Rate / (double)Size, mag = fft[k].Magnitude;
                total += mag; moment += mag * hz; log += Math.Log(mag + 1e-10);
                int bin = Math.Clamp((int)(1.5 * Math.Log2(hz / 60)) + 1, 0, Bands - 1);
                band[bin] += mag;
                if (hz is >= 90 and <= 1500 && mag > fft[k - 1].Magnitude && mag >= fft[k + 1].Magnitude)
                    chroma[(int)Math.Round(69 + 12 * Math.Log2(hz / 440)) % 12] += mag;
            }
            if (total <= 0) continue;
            frames++; centroid += moment / total;
            flatness += Math.Exp(log / (Size / 2 - 1)) * (Size / 2 - 1) / total;
            for (int b = 0; b < Bands; b++)
            {
                double v = Math.Log(.0001 + band[b] / total);
                sum[b] += v; sq[b] += v * v;
            }
        }
        if (frames > 0)
        {
            features[3] = (float)(centroid / frames); features[5] = (float)(flatness / frames);
            for (int b = 0; b < Bands; b++)
            {
                double mean = sum[b] / frames;
                features[6 + b] = (float)mean;
                features[6 + Bands + b] = (float)Math.Sqrt(Math.Max(0, sq[b] / frames - mean * mean));
            }
            var notes = chroma.Sum();
            for (int i = 0; i < Pitches; i++) features[Count - Pitches + i] = (float)(chroma[i] / (1e-9 + notes));
        }
        return features;
    }

    static float Tempo(double[] onset)
    {
        double mean = onset.Average(), best = 0; int lag = 0;
        for (int k = 30; k <= 100; k++)
        {
            double score = 0;
            for (int i = k; i < onset.Length; i++) score += (onset[i] - mean) * (onset[i - k] - mean);
            if (score > best) { best = score; lag = k; }
        }
        return lag == 0 ? 0 : 6000f / lag;
    }
}

static class SmartMix
{
    // Equalize each dimension over this library, clip outliers and share the
    // weight within a family so the twelve pitches don't get twelve votes.
    static double Weight(int i) => i switch
    {
        0 => .08, 1 => .12, 2 => .1, 3 => .10, 4 => .09, 5 => .09,
        < 6 + SoundProfile.Bands => .20 / SoundProfile.Bands,
        < 6 + 2 * SoundProfile.Bands => .14 / SoundProfile.Bands,
        _ => .08 / SoundProfile.Pitches,
    };
    static double Distance(double[] a, double[] b)
    {
        double d = 0;
        for (int i = 0; i < a.Length; i++) { double x = a[i] - b[i]; d += Weight(i) * x * x; }
        return Math.Sqrt(d);
    }

    public static int[] Make((Track Song, float[] Features)[] pool, string kind, HashSet<int> seeds, Random random)
    {
        if (pool.Length == 0) return [];
        var songs = pool.Select(p => (p.Song, Z: new double[SoundProfile.Count])).ToArray();
        var basis = songs.Where(s => seeds.Contains(s.Song.Id)).ToArray();
        if (kind == "like" && basis.Length == 0) return [];
        var centre = new double[SoundProfile.Count];
        for (int i = 0; i < centre.Length; i++)
        {
            double mean = pool.Average(p => (double)p.Features[i]);
            double sd = Math.Sqrt(pool.Average(p => Math.Pow(p.Features[i] - mean, 2)));
            for (int j = 0; j < pool.Length; j++) songs[j].Z[i] = Math.Clamp((pool[j].Features[i] - mean) / Math.Max(sd, 1e-6), -2.5, 2.5);
            if (basis.Length > 0) centre[i] = basis.Average(s => s.Z[i]);
        }
        double Fit(double[] z) => kind switch
        {
            "calm" => (z[0] + z[1] + z[3] + 2 * z[4]) / 5,
            "energy" => -(2 * z[0] + z[1] - z[2] + z[3] + 2 * z[4]) / 7,
            "night" => (z[0] + Math.Abs(z[1]) + 2 * z[3] + z[5] + z[2]) / 6,
            _ => Distance(z, centre),
        };
        var ranked = songs.Where(s => !seeds.Contains(s.Song.Id)).Select(s => (s.Song, s.Z, Fit: Fit(s.Z)))
            .OrderBy(s => s.Fit).Take(Math.Clamp(songs.Length / 3, 8, 100)).ToList();
        var result = new List<int>(); string? prev = null, before = null; double[]? last = null;
        while (result.Count < 25 && ranked.Count > 0)
        {
            int pick = -1; double best = double.MaxValue;
            for (int i = 0; i < ranked.Count; i++)
            {
                var s = ranked[i]; bool same = s.Song.Artist.Equals(prev, StringComparison.OrdinalIgnoreCase);
                if (same && string.Equals(prev, before, StringComparison.OrdinalIgnoreCase)) continue;
                double score = s.Fit + (last == null ? 0 : .55 * Distance(last, s.Z)) + (same ? .14 : 0) + random.NextDouble() * .23;
                if (score < best) { best = score; pick = i; }
            }
            if (pick < 0) break;
            var next = ranked[pick]; ranked.RemoveAt(pick);
            result.Add(next.Song.Id); before = prev; prev = next.Song.Artist; last = next.Z;
        }
        return [.. result];
    }
}
