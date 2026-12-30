namespace Faceplate.Engine;

/// <summary>
/// Plays sound that arrives in real time. The program making it and the device playing it run on different clocks,
/// so the amount held in reserve is trimmed: in silence where possible, otherwise one frame at a time where it cannot be heard.
/// </summary>
internal sealed class LiveDecoder : Decoder
{
    readonly ILiveSource source; readonly int rate, target; readonly float[] block; long sinceSlip;
    internal long Trimmed, Padded, Slips;
    /// <summary>Frames decoded but not yet played. Set by the feed before each read.</summary>
    internal long Ahead;
    internal bool Playing;

    public LiveDecoder(ILiveSource source)
    {
        this.source = source; rate = source.Rate; target = Reserve(rate); block = new float[8192 * 2];
        Format = new(rate, 32, 2, true); Codec = source.Name; Lossless = false;
    }
    internal static int Reserve(int rate) => rate / 4;

    /// <summary>Zero means nothing has arrived yet, not the end.</summary>
    public override int Read(Span<int> output)
    {
        int room = Math.Min(output.Length, block.Length) / 2, n = source.Read(block.AsSpan(0, (room > 64 ? room - 1 : room) * 2)); // room to repeat a frame
        if (n == 0)
        {
            // Ran dry while playing: rebuild the reserve with silence, so one gap does not become a string of them.
            if (!Playing || Ahead > rate / 50) return 0;
            n = Math.Min(room, target); output[..(n * 2)].Clear(); Padded += n; return n;
        }
        var data = block.AsSpan(0, n * 2); long spare = Ahead + n - target;
        if (Playing && Math.Abs(spare) > rate / 10)
        {
            if (Silent(data))
            {
                if (spare > 0) { int cut = (int)Math.Min(n, spare); n -= cut; Trimmed += cut; if (n == 0) return 0; }
                else { int more = (int)Math.Min(room - n, -spare); block.AsSpan(n * 2, more * 2).Clear(); n += more; Padded += more; }
            }
            else if (Math.Abs(spare) > rate / 7 && (sinceSlip += n) > rate / 10 && n > 64 && n < room) { n = Slip(n, spare > 0); sinceSlip = 0; }
        }
        for (int i = 0; i < n * 2; i++) output[i] = BitConverter.SingleToInt32Bits(block[i]);
        return n;
    }
    static bool Silent(ReadOnlySpan<float> x) { foreach (var v in x) if (Math.Abs(v) > 1e-5f) return false; return true; }

    /// <summary>Drops or repeats one frame where the wave is closest to a straight line.</summary>
    int Slip(int n, bool drop)
    {
        int at = 2; double best = double.MaxValue;
        for (int i = 2; i < n - 2; i++)
        {
            double e = 0; for (int c = 0; c < 2; c++) e += Math.Abs(block[(i + 1) * 2 + c] - block[(i - 1) * 2 + c]) + Math.Abs(block[(i + 1) * 2 + c] - 2 * block[i * 2 + c] + block[(i - 1) * 2 + c]);
            if (e < best) { best = e; at = i; }
        }
        Slips++;
        if (drop) { Array.Copy(block, (at + 1) * 2, block, at * 2, (n - at - 1) * 2); return n - 1; }
        Array.Copy(block, at * 2, block, (at + 1) * 2, (n - at) * 2);
        for (int c = 0; c < 2; c++) block[(at + 1) * 2 + c] = (block[at * 2 + c] + block[(at + 2) * 2 + c]) / 2;
        return n + 1;
    }
    public override void Seek(long frame) { }
    public override void Dispose() { }
}
