using System.Runtime.InteropServices;
using Faceplate.Engine;
using Microsoft.Web.WebView2.Core;

namespace Faceplate.App;

/// <summary>Copies the audio being heard into memory the page can read, a few hundred times a second. Layout mirrors bridge.ts.</summary>
sealed unsafe class VisualFeed : IDisposable
{
    const int Frames = 4096, Header = 64, Slot = Frames * 2 * sizeof(float);
    readonly IPlayerEngine _engine; readonly CoreWebView2SharedBuffer _buffer; readonly byte* _p; readonly Thread _thread; volatile bool _stop;
    public volatile bool Visible = true;
    /// <summary>Set while another program is the one playing. Its position runs on from `At`.</summary>
    /// <summary>Fills the span with the latest stereo sound and returns its sample rate.</summary>
    public delegate int Listener(Span<float> stereo);
    public sealed record Outside(bool Playing, double Position, double Duration, long At, VisualFeed.Listener? Audio);
    public volatile Outside? External;

    public VisualFeed(IPlayerEngine engine, CoreWebView2 view)
    {
        _engine = engine;
        _buffer = view.Environment.CreateSharedBuffer(Header + Slot * 3);
        _p = (byte*)_buffer.Buffer; new Span<byte>(_p, Header + Slot * 3).Clear();
        _thread = new(Run) { IsBackground = true, Name = "Visual feed", Priority = ThreadPriority.AboveNormal }; _thread.Start();
    }
    public void Post(CoreWebView2 view) => view.PostSharedBufferToScript(_buffer, CoreWebView2SharedBufferAccess.ReadOnly, "{}");

    void Run()
    {
        var ints = (int*)_p; var dbls = (double*)_p; var raw = new float[Frames * 2]; var fine = false;
        while (!_stop)
        {
            if (External is { } x) { fine = Follow(x, fine, ints, dbls); continue; }
            var s = _engine.Status; var active = s.State == PlayState.Playing && Visible;
            if (active != fine) { if (active) timeBeginPeriod(1); else timeEndPeriod(1); fine = active; }
            dbls[2] = s.PositionSec; dbls[3] = s.DurationSec; ints[2] = (int)s.State;
            var slot = (ints[0] + 1) % 3; var dst = new Span<float>(_p + Header + slot * Slot, Frames * 2);
            if (active)
            {
                // Above 48 kHz, look further back and average down, so bass stays as detailed as at 44.1.
                var k = Math.Clamp((int)Math.Round((s.Signal?.Output?.SampleRate ?? s.Signal?.Source.SampleRate ?? 44100) / 48000.0), 1, 8);
                if (raw.Length != Frames * 2 * k) raw = new float[Frames * 2 * k];
                var rate = _engine.ReadVisual(raw);
                if (k == 1) raw.CopyTo(dst);
                else for (var i = 0; i < Frames; i++) { float l = 0, r = 0; for (var j = 0; j < k; j++) { l += raw[(i * k + j) * 2]; r += raw[(i * k + j) * 2 + 1]; } dst[i * 2] = l / k; dst[i * 2 + 1] = r / k; }
                ints[1] = rate / k;
            }
            else dst.Clear();
            Volatile.Write(ref ints[0], slot);
            Thread.Sleep(active ? 5 : 60);
        }
        if (fine) timeEndPeriod(1);
    }
    bool Follow(Outside x, bool fine, int* ints, double* dbls)
    {
        var active = x.Playing && Visible; if (active != fine) { if (active) timeBeginPeriod(1); else timeEndPeriod(1); }
        dbls[2] = x.Position + (x.Playing ? System.Diagnostics.Stopwatch.GetElapsedTime(x.At).TotalSeconds : 0); if (x.Duration > 0) dbls[2] = Math.Min(dbls[2], x.Duration);
        dbls[3] = x.Duration; ints[2] = x.Playing ? 1 : 2;
        var slot = (ints[0] + 1) % 3; var dst = new Span<float>(_p + Header + slot * Slot, Frames * 2);
        if (active && x.Audio is { } a) ints[1] = a(dst); else dst.Clear();
        Volatile.Write(ref ints[0], slot); Thread.Sleep(active ? 5 : 60); return active;
    }
    public void Dispose() { _stop = true; _thread.Join(500); _buffer.Dispose(); }
    [DllImport("winmm")] static extern uint timeBeginPeriod(uint ms);
    [DllImport("winmm")] static extern uint timeEndPeriod(uint ms);
}
