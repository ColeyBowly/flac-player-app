using System.Runtime.InteropServices;

using Faceplate.Engine;

namespace Faceplate.App;

/// <summary>
/// Listens to the sound one program is playing, for the visualizers and for playing it on through Direct.
/// Keeps a few seconds in memory and never stores or sends it.
/// </summary>
sealed unsafe class ProcessAudio : IDisposable, ILiveSource
{
    readonly float[] _ring = new float[Frames * 2]; const int Frames = 262144; long _written, _read; volatile bool _live; volatile bool _stop; public readonly int Pid; public string? Error { get; private set; }

    public int Rate { get; } public string Name { get; }
    public ProcessAudio(int pid, int rate, string name) { Pid = pid; Name = name; Rate = rate; new Thread(Run) { IsBackground = true, Name = "Program audio", Priority = ThreadPriority.Highest }.Start(); }

    /// <summary>Starts handing the sound over in order. With catchUp, goes back to where the sound began, up to a second and a half ago.</summary>
    public void Begin(bool catchUp)
    {
        _live = true; var end = Volatile.Read(ref _written); _read = end; if (!catchUp) return;
        for (var i = Math.Max(0, end - Rate * 3); i < end; i++) if (_ring[i & (_ring.Length - 1)] != 0) { _read = i & ~1L; return; }
    }
    public void End() => _live = false;
    /// <summary>How often Windows threw sound away because it was not fetched in time.</summary>
    public int Lost => Volatile.Read(ref _lost); int _lost;
    /// <summary>When something other than silence last came through, on the TickCount64 clock. 0 is never.</summary>
    public long LastSound => Volatile.Read(ref _sound); long _sound;
    int ILiveSource.Read(Span<float> stereo)
    {
        var end = Volatile.Read(ref _written); if (end - _read > _ring.Length - Rate) _read = end - Rate; // fell far behind
        var n = (int)Math.Min(stereo.Length & ~1, end - _read); for (var i = 0; i < n; i++) stereo[i] = _ring[(_read + i) & (_ring.Length - 1)];
        _read += n; return n / 2;
    }

    public int Read(Span<float> stereo)
    {
        var end = Volatile.Read(ref _written); var from = end - stereo.Length;
        for (var i = 0; i < stereo.Length; i++) { var p = from + i; stereo[i] = p < 0 ? 0 : _ring[p & (_ring.Length - 1)]; }
        return Rate;
    }

    void Run()
    {
        // Windows holds only a few hundredths of a second for us and then drops the rest, which is heard as a pop. So a busy PC must not make this thread wait.
        var ahead = AvSetMmThreadCharacteristics("Pro Audio", out _); IAudioClient? client = null; ICapture? capture = null; using var ready = new AutoResetEvent(false);
        try
        {
            var p = stackalloc int[3] { 1, Pid, 0 }; // process loopback, target, include its child processes
            var v = new PropVariant { Type = 65, Size = 12, Data = (nint)p }; var done = new Completed();
            Marshal.ThrowExceptionForHR(ActivateAudioInterfaceAsync("VAD\\Process_Loopback", typeof(IAudioClient).GUID, v, done, out var op));
            if (!done.Signal.WaitOne(5000)) throw new TimeoutException("Windows did not answer.");
            op.GetActivateResult(out var hr, out var o); Marshal.ThrowExceptionForHR(hr); client = (IAudioClient)o;
            var f = new WaveFormat { Tag = 3, Channels = 2, Rate = Rate, ByteRate = Rate * 8, Align = 8, Bits = 32 };
            Marshal.ThrowExceptionForHR(client.Initialize(0, 0x20000 | 0x40000 | 0x80000000 | 0x08000000, 200000, 0, f, 0));
            client.SetEventHandle(ready.SafeWaitHandle.DangerousGetHandle()); client.GetService(typeof(ICapture).GUID, out var s); capture = (ICapture)s; client.Start();
            var quiet = 0; long due = 0; // when the next piece should have been made. Windows says nothing when it drops one, but the times then jump.
            while (!_stop)
            {
                // Windows sends nothing while the program is silent, so fill in the silence.
                if (!ready.WaitOne(40)) { if (!_live && ++quiet < 40) Push(null, Rate / 25); continue; }
                quiet = 0;
                while (!_stop && capture.GetNextPacketSize(out var n) == 0 && n > 0)
                {
                    if (capture.GetBuffer(out var data, out n, out var flags, out _, out var made) != 0) break;
                    Push((flags & 2) != 0 ? null : (float*)data, n, due > 0 && Math.Abs(made - due) > 20000); if (_live && due > 0 && made - due is > 20000 and < 2000000) Volatile.Write(ref _lost, _lost + 1); /* longer is silence */ due = made + n * 10000000L / Rate; capture.ReleaseBuffer(n);
                }
            }
            client.Stop();
        }
        catch (Exception e) { Error = e.Message; Store.Log($"Program audio: {e.Message}"); }
        finally { if (ahead != 0) AvRevertMmThreadCharacteristics(ahead); if (capture != null) Marshal.ReleaseComObject(capture); if (client != null) Marshal.ReleaseComObject(client); }
    }
    void Push(float* data, int frames, bool gap = false)
    {
        if (gap && data != null) { var mended = new Span<float>(data, frames * 2).ToArray(); Mend(mended); fixed (float* m = mended) Push(m, frames); return; }
        var at = _written; for (var i = 0; i < frames * 2; i++) _ring[(at + i) & (_ring.Length - 1)] = data == null ? 0 : data[i];
        Volatile.Write(ref _written, at + frames * 2); if (data != null && new ReadOnlySpan<float>(data, frames * 2).ContainsAnyExcept(0f)) Volatile.Write(ref _sound, Environment.TickCount64);
    }
    /// <summary>Hides the join where a piece is missing. Windows' own converter runs a little behind and smears the break, so it lies some way into the piece
    /// after the gap. What comes after it starts at the level of what came before and slides back to its own, so there is no click.</summary>
    internal static void Mend(Span<float> x)
    {
        const int half = 10, slide = 240; int n = x.Length / 2, at = 0; float worst = 0;
        for (var i = half + 1; i < n - half - slide; i++) { var e = Math.Abs(x[2 * i] - 2 * x[2 * i - 2] + x[2 * i - 4]) + Math.Abs(x[2 * i + 1] - 2 * x[2 * i - 1] + x[2 * i - 3]); if (e > worst) { worst = e; at = i; } }
        if (at == 0) return;
        for (var c = 0; c < 2; c++)
        {
            var before = x[2 * (at - half) + c]; var off = before - x[2 * (at + half) + c];
            for (var i = -half; i < half; i++) x[2 * (at + i) + c] = before;
            for (var i = 0; i < slide; i++) x[2 * (at + half + i) + c] += off * (.5f + .5f * MathF.Cos(MathF.PI * i / slide));
        }
    }
    public void Dispose() => _stop = true;

    [ComVisible(true)] sealed class Completed : ICompleted { public readonly ManualResetEvent Signal = new(false); public void ActivateCompleted(IOperation op) => Signal.Set(); }
    [StructLayout(LayoutKind.Sequential)] struct PropVariant { public ushort Type, R1, R2, R3; public int Size; public nint Data; }
    [StructLayout(LayoutKind.Sequential, Pack = 2)] struct WaveFormat { public ushort Tag, Channels; public int Rate, ByteRate; public ushort Align, Bits, Extra; }
    [DllImport("avrt.dll", CharSet = CharSet.Unicode)] static extern nint AvSetMmThreadCharacteristics(string name, out uint index);
    [DllImport("avrt.dll")] static extern bool AvRevertMmThreadCharacteristics(nint handle);
    [DllImport("mmdevapi", CharSet = CharSet.Unicode)] static extern int ActivateAudioInterfaceAsync(string device, in Guid iid, in PropVariant p, ICompleted handler, out IOperation op);
    [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ICompleted { void ActivateCompleted(IOperation op); }
    [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IOperation { void GetActivateResult(out int hr, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        [PreserveSig] int Initialize(int mode, uint flags, long duration, long period, in WaveFormat f, nint session);
        void GetBufferSize(out int n); void GetStreamLatency(out long l); void GetCurrentPadding(out int n); [PreserveSig] int IsFormatSupported(int mode, in WaveFormat f, nint closest);
        void GetMixFormat(out nint f); void GetDevicePeriod(out long a, out long b); void Start(); void Stop(); void Reset(); void SetEventHandle(nint h); void GetService(in Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    }
    [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICapture { [PreserveSig] int GetBuffer(out nint data, out int frames, out int flags, out long pos, out long qpc); [PreserveSig] int ReleaseBuffer(int n); [PreserveSig] int GetNextPacketSize(out int n); }
}
