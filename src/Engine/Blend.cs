namespace Faceplate.Engine;

// Only the incoming overlap is held in memory. Both decoders and the device
// keep their native format, and the ordinary integer path resumes at Resume.
internal sealed record Blend(TrackSource From, TrackSource To, long Start, long Head, long Resume, int Length, float[] Samples)
{
    internal long End => Start + Length;
    internal double Incoming(double frame) => Head + frame * (Resume - Head) / Length;

    internal static bool Allowed(TrackSource a, TrackSource b, EngineSettings settings) =>
        settings.SongChange != SongChange.Off && !b.Gapless && a.Id != b.Id && a.Live == null && b.Live == null;

    internal static Blend? Prepare(TrackSource a, TrackSource b, EngineSettings settings, CancellationToken stop)
    {
        if (!Allowed(a, b, settings)) return null;
        using var left = Decoder.Open(a);
        using var right = Decoder.Open(b);
        var f = left.Format;
        int rate = f.SampleRate, channels = f.Channels;
        if (f != right.Format || Math.Min(left.Total, right.Total) < 2L * rate) return null;
        bool beats = settings.SongChange == SongChange.OnBeat;
        var tail = Analyze(a.Path, left, true, beats, stop);
        var head = Analyze(b.Path, right, false, beats, stop);
        if (tail == null || head == null) return null;
        long end = tail.Edge, first = head.Edge;
        // Leave room for an unaltered middle even between two short songs.
        int length = (int)Math.Min(Math.Clamp(settings.BlendSeconds, 2, 12) * (long)rate,
            Math.Min(end, right.Total - first) / 3);
        if (length < rate / 2 || (long)length * channels > 24_000_000) return null;
        long start = end - length;
        double speed = 1;
        if (beats && tail.Period > 0 && head.Period > 0 &&
            Math.Abs(head.Period / tail.Period - 1) <= .04 && length >= 2 * tail.Period)
        {
            speed = head.Period / tail.Period;
            if (Math.Abs(speed - 1) * length < .003 * rate) speed = 1;
            double offset = (head.Downbeat - first) / speed;
            // Prefer the start of a sustained fade, within one blend of the
            // nominal start. Back up to a beat so we never fade into silence.
            double aim = Math.Clamp(tail.Fade - length / 2, start - length, start);
            long aligned = (long)Math.Round(tail.Downbeat - offset +
                Math.Floor((aim + offset - tail.Downbeat) / tail.Period) * tail.Period);
            if (aligned >= end / 3 && offset < length) start = aligned;
            else speed = 1;
        }
        int frames = (int)Math.Round(length * speed);
        if (first + frames >= right.Total) return null;
        var raw = new float[frames * channels];
        right.Seek(first);
        var block = new int[4096 * channels];
        for (int pos = 0; pos < raw.Length;)
        {
            stop.ThrowIfCancellationRequested();
            int n = right.Read(block.AsSpan(0, Math.Min(block.Length, raw.Length - pos))) * channels;
            if (n == 0) return null;
            for (int i = 0; i < n; i++) raw[pos++] = (float)Renderer.Number(block[i], f.IsFloat);
        }
        var samples = frames == length ? raw : Stretch(raw, f, length, stop);
        return new(a, b, start, first, first + frames, length, samples);
    }

    sealed record EdgeInfo(long Edge, long Fade, double Period, double Downbeat);
    // Cache only timings, never decoded songs. Replacing or retagging a file
    // invalidates its entry. The audio thread never consults this cache.
    static readonly Dictionary<(string, long, long, bool, bool), EdgeInfo> cache = new();
    static EdgeInfo? Analyze(string path, Decoder decoder, bool tail, bool beats, CancellationToken stop)
    {
        var file = new FileInfo(path);
        var key = (path, file.Length, file.LastWriteTimeUtc.Ticks, tail, beats);
        lock (cache) if (cache.TryGetValue(key, out var known)) return known;
        var f = decoder.Format;
        int rate = f.SampleRate, channels = f.Channels, hop = Math.Max(1, rate / 200);
        long origin = tail ? Math.Max(0, decoder.Total - 30L * rate) : 0;
        int count = (int)Math.Min(decoder.Total, 30L * rate);
        var energy = new double[(count + hop - 1) / hop];
        var block = new int[4096 * channels];
        int first = count, last = -1;
        if (origin > 0) decoder.Seek(origin);
        for (int pos = 0; pos < count;)
        {
            stop.ThrowIfCancellationRequested();
            int n = decoder.Read(block.AsSpan(0, Math.Min(4096, count - pos) * channels));
            if (n == 0) break;
            for (int i = 0; i < n; i++, pos++)
            {
                double power = 0;
                for (int c = 0; c < channels; c++)
                {
                    double x = Renderer.Number(block[i * channels + c], f.IsFloat);
                    power += x * x;
                }
                energy[pos / hop] += power;
                if (power < 1e-7) continue;
                first = Math.Min(first, pos);
                last = pos;
            }
        }
        if (last <= first) return null;
        long edge = origin + (tail ? last + 1 : first);
        long fade = edge;
        if (tail && beats)
        {
            // Half-second blocks below a quarter of the recent energy.
            // A single quiet beat or a break followed by a chorus won't count.
            int width = Math.Max(1, rate / (2 * hop)), at = (last + 1) / hop;
            int from = Math.Max(0, at - width * 36);
            double floor = energy[from..at].Sum() / Math.Max(1, at - from) * width * .25;
            while (at >= width && energy[(at - width)..at].Sum() < floor) at -= width;
            if (last - at * hop >= rate) fade = origin + at * hop;
        }
        var (period, bar) = beats ? Pulse(energy, rate, hop, stop) : default;
        var result = new EdgeInfo(edge, fade, period, origin + bar);
        lock (cache)
        {
            if (cache.Count >= 512) cache.Remove(cache.Keys.First());
            cache[key] = result;
        }
        return result;
    }

    // Like Chart.Pulse, correlate attacks over several beats and use the
    // heaviest of four phases for the bar. Here we need a stable local clock
    // at an edge, so reject weak fits instead of extrapolating a game grid.
    static (double Period, double Bar) Pulse(double[] energy, int rate, int hop, CancellationToken stop)
    {
        int n = energy.Length;
        var onset = new double[n];
        double total = 0;
        for (int i = 0; i < n; i++)
        {
            double rise = Math.Max(0, Math.Sqrt(energy[i]) - (i == 0 ? 0 : Math.Sqrt(energy[i - 1])));
            onset[i] += rise;
            if (i > 0) onset[i - 1] += rise * .5;
            if (i + 1 < n) onset[i + 1] += rise * .5;
        }
        foreach (var x in onset) total += x * x;
        if (total < 1e-6) return default;
        int lo = Math.Max(1, (int)(.30 * rate / hop)), hi = Math.Min(n / 5, rate / hop);
        var corr = new double[4 * hi + 2];
        for (int lag = lo; lag < corr.Length && lag < n; lag++)
        {
            if (lag % 32 == 0) stop.ThrowIfCancellationRequested();
            double sum = 0;
            for (int i = lag; i < n; i++) sum += onset[i] * onset[i - lag];
            corr[lag] = sum / total;
        }
        double best = 0, period = 0;
        for (double p = lo; p <= hi; p += .125)
        {
            double score = 0;
            for (int k = 1; k <= 4; k++)
            {
                int j = (int)(k * p);
                score += corr[j] + (k * p - j) * (corr[j + 1] - corr[j]);
            }
            if (score > best) (best, period) = (score, p);
        }
        if (best < .60) return default;
        // Fit through actual transients to remove accumulated rounding error.
        double peak = onset.Max(), weight = 0, anchor = 0;
        List<int> hits = [];
        for (int i = 0; i < n; i++)
            if (onset[i] >= peak * .1 && (i == 0 || onset[i] > onset[i - 1]) && (i + 1 == n || onset[i] >= onset[i + 1])) hits.Add(i);
        foreach (int i in hits.OrderByDescending(i => onset[i]).Take(96))
        {
            stop.ThrowIfCancellationRequested();
            double score = 0;
            foreach (int j in hits)
                if (Math.Abs(Math.IEEERemainder(j - i, period)) < 3) score += onset[j];
            if (score > weight) (weight, anchor) = (score, i);
        }
        var beats = new Dictionary<int, int>();
        foreach (int i in hits)
        {
            int k = (int)Math.Round((i - anchor) / period);
            if (Math.Abs(i - anchor - k * period) > 4) continue;
            if (!beats.TryGetValue(k, out int prev) || onset[i] > onset[prev]) beats[k] = i;
        }
        if (beats.Count < 6 || beats.Count < (beats.Keys.Max() - beats.Keys.Min()) * .55 ||
            beats.Values.Sum(i => onset[i] * onset[i]) < total * .12) return default;
        double mean = beats.Keys.Average(), center = beats.Values.Average();
        period = beats.Sum(b => (b.Key - mean) * (b.Value - center)) / beats.Keys.Sum(k => (k - mean) * (k - mean));
        int first = beats.Keys.Min();
        var accents = new double[4];
        foreach (var (k, i) in beats) accents[(k - first) % 4] += onset[i];
        int bar = Array.IndexOf(accents, accents.Max());
        return (period * hop, (center + (first + bar - mean) * period) * hop);
    }

    // Waveform-similarity overlap-add. Copy grains at native pitch, choosing
    // one common offset for every channel. Pin both ends to the original PCM.
    static float[] Stretch(float[] input, AudioFormat format, int length, CancellationToken stop)
    {
        int ch = format.Channels, frames = input.Length / ch, hop = Math.Max(1, format.SampleRate / 40);
        var output = new float[length * ch];
        input.AsSpan(0, 2 * hop * ch).CopyTo(output);
        for (int dst = hop; dst < length - hop; dst += hop)
        {
            stop.ThrowIfCancellationRequested();
            bool last = dst + 3 * hop >= length;
            int target = last ? frames - (length - dst) : (int)Math.Round((double)dst * frames / length);
            int source = target;
            double best = double.NegativeInfinity;
            int search = last ? 0 : hop / 5, stride = Math.Max(1, format.SampleRate / 8000);
            for (int shift = -search; shift <= search; shift += Math.Max(1, stride / 2))
            {
                double dot = 0, power = 1e-12;
                for (int j = 0; j < hop; j += stride)
                for (int c = 0; c < ch; c++)
                {
                    double x = output[(dst + j) * ch + c], y = input[(target + shift + j) * ch + c];
                    dot += x * y;
                    power += x * x + y * y;
                }
                double score = 2 * dot / power - .02 * Math.Abs(shift) / hop;
                if (score > best) (best, source) = (score, target + shift);
            }
            for (int j = 0; j < hop; j++)
            {
                float w = (float)(.5 - .5 * Math.Cos(Math.PI * j / hop));
                for (int c = 0; c < ch; c++)
                {
                    int k = (dst + j) * ch + c;
                    output[k] += w * (input[(source + j) * ch + c] - output[k]);
                }
            }
            input.AsSpan((source + hop) * ch, (last ? length - dst - hop : hop) * ch).CopyTo(output.AsSpan((dst + hop) * ch));
            if (last) break;
        }
        return output;
    }
}
