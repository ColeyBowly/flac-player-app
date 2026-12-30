using System.Collections.Concurrent;
using System.Diagnostics;

namespace Faceplate.Engine;

public sealed class PlayerEngine : IPlayerEngine
{
    enum Op { Play, Next, Pause, Resume, Stop, Seek, Configure }
    readonly record struct Command(Op Op, TrackSource? Track = null, double Time = 0, EngineSettings? Settings = null);
    readonly ConcurrentQueue<Command> commands = new();
    readonly AutoResetEvent wake = new(false);
    readonly Func<AudioFormat, EngineSettings, ISink> open;
    readonly Thread worker;
    readonly DeviceWatcher? watcher;
    volatile OutputDevice[] devices = [];
    volatile EngineStatus snapshot = new(PlayState.Stopped, null, 0, 0, null, 0, 0);
    volatile Renderer? renderer;
    int disposed;

    // Everything below is owned by the decoder/control thread, except the
    // failure reported by the render thread and the explicitly shared renderer.
    EngineSettings settings;
    TrackSource? track, next, announced;
    Metadata? heard;
    Feed? feeding, queued;
    ISink? sink;
    Thread? rendering;
    volatile Exception? renderFailure;
    bool paused, reopen, fadeIn;
    double position;
    long totalUnderruns, totalClips;
    long lastPublish;

    public event Action<TrackSource>? TrackStarted;
    public event Action? QueueEnded;
    public event Action<TrackSource, string>? TrackFailed;
    public event Action? StatusChanged;
    public event Action? DevicesChanged;

    public PlayerEngine(EngineSettings settings) : this(settings, (f, s) => new Wasapi(f, s), true) { }

    internal PlayerEngine(EngineSettings settings, Func<AudioFormat, EngineSettings, ISink> factory, bool watchDevices = false)
    {
        this.settings = Copy(settings);
        open = factory;
        worker = new Thread(Work) { IsBackground = true, Name = "Faceplate decoder" };
        if (watchDevices) watcher = new(() => { try { wake.Set(); } catch (ObjectDisposedException) { } });
        worker.Start();
    }

    static EngineSettings Copy(EngineSettings settings) => settings with { EqBandsDb = settings.EqBandsDb.Take(10).ToArray() };
    public IReadOnlyList<OutputDevice> GetDevices() => devices;
    public EngineStatus Status => snapshot;
    public int ReadVisual(Span<float> stereo)
    {
        var r = renderer;
        if (r != null && snapshot.State == PlayState.Playing) return r.Visual(stereo);
        stereo.Clear();
        return snapshot.Signal?.Output?.SampleRate ?? 44100;
    }

    void Send(Command command)
    {
        if (Volatile.Read(ref disposed) != 0) return;
        commands.Enqueue(command);
        try { wake.Set(); } catch (ObjectDisposedException) { }
    }
    public void Configure(EngineSettings settings) => Send(new(Op.Configure, Settings: Copy(settings)));
    public void Play(TrackSource track, double startSec = 0) => Send(new(Op.Play, track, startSec));
    public void SetNext(TrackSource? next) => Send(new(Op.Next, next));
    public void Pause() => Send(new(Op.Pause));
    public void Resume() => Send(new(Op.Resume));
    public void Stop() => Send(new(Op.Stop));
    public void Seek(double seconds) => Send(new(Op.Seek, Time: seconds));
    internal bool WaitForShutdown(int milliseconds) => worker.Join(milliseconds);
    public void Dispose()
    {
        if (Interlocked.Exchange(ref disposed, 1) == 0)
        {
            try { wake.Set(); } catch (ObjectDisposedException) { }
            // Leave time for the fade-out, so quitting does not click.
            if (Thread.CurrentThread != worker) worker.Join(1000);
        }
    }

    static void Notify(Action? action)
    {
        try { action?.Invoke(); } catch (Exception) { /* A listener cannot stop playback. */ }
    }
    void Publish(EngineStatus status, bool force = false)
    {
        bool changed = force || status.State != snapshot.State || status.TrackId != snapshot.TrackId ||
            status.Signal != snapshot.Signal;
        snapshot = status;
        if (changed) Notify(StatusChanged);
    }

    void RefreshDevices()
    {
        if (watcher?.Latest is not { } found || ReferenceEquals(found, devices)) return;
        if (devices.AsSpan().SequenceEqual(found)) return;
        string? old = Array.Find(devices, d => d.IsDefault)?.Id;
        devices = found;
        Notify(DevicesChanged);
        if (track == null || sink == null) return;
        if (settings.DeviceId == null && old != Array.Find(found, d => d.IsDefault)?.Id)
        {
            position = snapshot.PositionSec;
            reopen = fadeIn = true;
        }
        else if (settings.DeviceId != null && !found.Any(d => d.Id == settings.DeviceId))
            throw new InvalidOperationException("The selected output was disconnected.");
    }

    void Work()
    {
        try
        {
            while (Volatile.Read(ref disposed) == 0)
            {
                try
                {
                    RefreshDevices();
                    if (renderer != null && !paused) Observe();
                    for (int i = 0; i < 128 && commands.TryDequeue(out var command); i++) Handle(command);
                    if (reopen)
                    {
                        Close(true);
                        reopen = false;
                    }
                    if (track == null)
                    {
                        if (snapshot.State != PlayState.Stopped)
                            Publish(new(PlayState.Stopped, null, 0, 0, null, totalUnderruns, totalClips));
                        wake.WaitOne(250);
                        continue;
                    }
                    if (renderer == null && (!paused || snapshot.TrackId != track.Id)) Start();
                    if (paused)
                    {
                        if (renderer != null && !renderer.FadeOut)
                        {
                            Fade();
                            Observe(true);
                        }
                        if (settings.ReleaseOnPause && sink?.Mode == OutputMode.Exclusive) Close(false);
                        if (snapshot.State != PlayState.Paused || snapshot.PositionSec != position)
                            Publish(snapshot with { State = PlayState.Paused, PositionSec = position }, true);
                        wake.WaitOne(100);
                        continue;
                    }
                    if (renderer == null) continue;
                    if (renderer.FadeOut)
                    {
                        renderer.FadeOut = false;
                        Volatile.Write(ref renderer.Faded, -1);
                    }
                    if (renderFailure != null) throw renderFailure;
                    if (rendering != null && !rendering.IsAlive) throw new InvalidOperationException("Audio output stopped unexpectedly.");
                    if (Pump()) continue;
                    wake.WaitOne(4);
                }
                catch (Exception e)
                {
                    var failed = track;
                    Close(false);
                    track = next = null;
                    paused = reopen = false;
                    Publish(new(PlayState.Stopped, null, 0, 0, null, totalUnderruns, totalClips), true);
                    if (failed != null) Notify(() => TrackFailed?.Invoke(failed, Wasapi.Explain(e)));
                }
            }
        }
        finally
        {
            watcher?.Dispose();
            Close(true);
            wake.Dispose();
        }
    }

    void Handle(Command c)
    {
        switch (c.Op)
        {
            case Op.Play:
                track = c.Track;
                next = announced = null;
                position = double.IsFinite(c.Time) ? Math.Max(0, c.Time) : 0;
                paused = false;
                reopen = true;
                fadeIn = position > 0;
                break;
            case Op.Next:
                next = track != null ? c.Track : null;
                break;
            case Op.Pause:
                if (track != null) paused = true;
                break;
            case Op.Resume:
                if (paused) fadeIn = true;
                paused = false;
                break;
            case Op.Stop:
                track = next = announced = null;
                paused = false;
                reopen = true;
                break;
            case Op.Seek:
                if (track != null && double.IsFinite(c.Time))
                {
                    position = Math.Max(0, c.Time);
                    if (snapshot.TrackId == track.Id && snapshot.DurationSec > 0) position = Math.Min(position, snapshot.DurationSec);
                    reopen = fadeIn = true;
                }
                break;
            case Op.Configure:
                var s = c.Settings!;
                if (s.DeviceId != settings.DeviceId || s.Mode != settings.Mode || s.BufferMs != settings.BufferMs)
                {
                    if (track != null && !reopen) position = snapshot.PositionSec;
                    reopen = fadeIn = true;
                }
                settings = s;
                if (feeding != null && !reopen)
                {
                    feeding.Plan = feeding.MakePlan(s, sink!);
                    if (queued != null) queued.Plan = queued.MakePlan(s, sink!);
                }
                break;
        }
    }

    void Start()
    {
        var decoder = Decoder.Open(track!);
        try
        {
            var input = decoder.Format;
            sink = open(input, settings);
            var converter = input.SampleRate == sink.Format.Rate ? null : new Sinc(input.SampleRate, sink.Format.Rate);
            feeding = new Feed(track!, decoder, position, settings, sink, converter?.Half ?? 0);
            position = (double)feeding.First / input.SampleRate;
            renderer = new Renderer(feeding, sink, converter, fadeIn);
            heard = null;
            fadeIn = false;
            Publish(new(paused ? PlayState.Paused : PlayState.Playing, track!.Id, position,
                decoder.Duration, feeding.Plan!.Path, totalUnderruns, totalClips), true);
        }
        catch
        {
            if (feeding == null) decoder.Dispose();
            throw;
        }
    }

    void StartRendering()
    {
        var r = renderer!;
        var device = sink!;
        renderFailure = null;
        rendering = new Thread(() =>
        {
            try { device.Run(r); }
            catch (Exception e) { if (ReferenceEquals(renderer, r)) renderFailure = e; }
            finally
            {
                try { device.Dispose(); } catch (Exception) { }
            }
        }) { IsBackground = true, Name = "Faceplate WASAPI" };
        rendering.Start();
        if (feeding?.Live is { } live) live.Playing = true;
    }

    void Preload()
    {
        if (queued?.Info.Track == next) return;
        var owner = feeding!;
        var requested = next;
        Feed? replacement = null;
        if (requested != null)
        {
            Decoder? decoder = null;
            try
            {
                decoder = Decoder.Open(requested);
                replacement = new(requested, decoder, 0, settings, sink!, owner.Keep, owner.Info.Format);
                replacement.Fill();
            }
            catch (Exception e)
            {
                decoder?.Dispose();
                replacement = null;
                next = null;
                Notify(() => TrackFailed?.Invoke(requested, e.Message));
            }
        }
        // Keep the existing track playable while opening its replacement.
        // The consumer claims the successor by replacing Next with the owner.
        if (Interlocked.CompareExchange(ref owner.Next, replacement, queued) != queued)
        {
            replacement?.Dispose();
            return;
        }
        queued?.Dispose();
        queued = replacement;
    }

    bool Pump()
    {
        var r = renderer!;
        var current = r.Current;
        if (current != feeding)
        {
            feeding!.Dispose();
            feeding = current;
            queued = null;
            if (next == current.Info.Track) next = null;
        }
        bool filled = current.Fill();
        long ahead = current.Written - Volatile.Read(ref current.Consumed);
        int target = (int)Math.Ceiling(2d * sink!.BufferFrames * current.Info.Format.SampleRate / sink.Format.Rate) + current.Keep;
        // Decoding is hundreds of times faster than playback, so a deep start costs about a millisecond.
        if (rendering == null) target = Math.Max(target, Math.Min(current.Info.Format.SampleRate / 2, (current.Mask + 1) / 2));
        if (rendering == null && current!.Live != null) target = LiveDecoder.Reserve(current.Info.Format.SampleRate);
        if (current.Eof || ahead >= target || rendering != null && queued?.Info.Track != next)
        {
            Preload();
            if (rendering == null) StartRendering();
            if (queued is { Compatible: true } pending)
            {
                try { filled |= pending.Fill(); }
                catch (Exception e)
                {
                    if (Interlocked.CompareExchange(ref current.Next, null, pending) != pending) throw;
                    queued = null;
                    next = null;
                    pending.Dispose();
                    Notify(() => TrackFailed?.Invoke(pending.Info.Track, e.Message));
                }
            }
        }
        long end = Volatile.Read(ref r.End);
        if (end >= 0 && r.Audible >= end)
        {
            Observe(true);
            var successor = next;
            Close(false);
            track = successor;
            next = null;
            position = 0;
            fadeIn = false;
            if (track == null)
            {
                Publish(new(PlayState.Stopped, null, 0, 0, null, totalUnderruns, totalClips), true);
                Notify(QueueEnded);
            }
            return true;
        }
        return filled;
    }

    void Observe(bool force = false)
    {
        var r = renderer!;
        if (!force && Stopwatch.GetElapsedTime(lastPublish).TotalMilliseconds < 8) return;
        lastPublish = Stopwatch.GetTimestamp();
        var stamp = r.At(r.Audible);
        if (stamp.Info == null || stamp.Plan == null) return;
        var info = stamp.Info;
        track = info.Track;
        position = stamp.Seconds;
        bool started = announced?.Id != track.Id || (heard != null && !ReferenceEquals(heard, info));
        heard = info;
        var signal = stamp.Plan.Path;
        if (stamp.Transition && signal.BitPerfect)
            signal = signal with { BitPerfect = false, Dithered = true, Changes = new[] { "Gain or EQ transition" } };
        Publish(new(paused ? PlayState.Paused : PlayState.Playing, track.Id, position, info.Duration,
            signal, totalUnderruns + Volatile.Read(ref r.Underruns), totalClips + r.Clipped));
        if (started)
        {
            announced = track;
            Notify(() => TrackStarted?.Invoke(info.Track));
        }
    }

    void Fade()
    {
        var r = renderer!;
        if (rendering == null || r.FadeOut || r.Faded >= 0) return;
        r.FadeOut = true;
        long started = Stopwatch.GetTimestamp();
        while (rendering.IsAlive && Stopwatch.GetElapsedTime(started).TotalMilliseconds < 750)
        {
            long end = Volatile.Read(ref r.Faded);
            if (end >= 0 && r.Audible >= end) break;
            Thread.Sleep(1);
        }
    }

    void Close(bool fade)
    {
        var r = renderer;
        if (r != null)
        {
            if (fade) Fade();
            if (track != null && next == null && heard != null && ReferenceEquals(heard.Track, track) &&
                !ReferenceEquals(heard, r.Current.Info)) next = r.Current.Info.Track;
            r.Halt = true;
            rendering?.Join(300);
            totalUnderruns += r.Underruns;
            totalClips += r.Clipped;
        }
        if (rendering == null)
            try { sink?.Dispose(); } catch (Exception) { }
        try { feeding?.Dispose(); } catch (Exception) { }
        try { queued?.Dispose(); } catch (Exception) { }
        feeding = queued = null;
        renderer = null;
        rendering = null;
        sink = null;
        renderFailure = null;
    }
}
