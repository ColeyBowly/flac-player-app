namespace Faceplate.Engine;

// The public surface shared by the audio engine and the app. Keep it stable.

public enum OutputMode { Exclusive, Shared }
public enum PlayState { Stopped, Playing, Paused }
public enum ReplayGainMode { Off, Track, Album }
public enum SongChange { Off, Blend, OnBeat }

public sealed record OutputDevice(string Id, string Name, bool IsDefault);

/// <summary>Id is chosen by the caller and is unique per queue entry.</summary>
public sealed record TrackSource(string Id, string Path, double? TrackGainDb = null, double? AlbumGainDb = null,
    double? TrackPeak = null, double? AlbumPeak = null)
{
    public PracticeLoop? Practice { get; init; }
    /// <summary>For a shared game countdown. Prepare immediately, but hold output until this Stopwatch timestamp.</summary>
    public long StartAt { get; init; }
    /// <summary>Set to play sound as it arrives from another program instead of a file.</summary>
    public ILiveSource? Live { get; init; }
    /// <summary>The queue has identified this as the next track of the same album.</summary>
    public bool Gapless { get; init; }
}

/// <summary>Stereo sound arriving in real time. Read never blocks and returns the frames copied, 0 when none are waiting.</summary>
public interface ILiveSource { string Name { get; } int Rate { get; } int Read(Span<float> stereo); }

public sealed record EngineSettings
{
    /// <summary>Null follows the Windows default output, including when it changes.</summary>
    public string? DeviceId { get; init; }
    public OutputMode Mode { get; init; } = OutputMode.Exclusive;
    public int BufferMs { get; init; } = 100;
    /// <summary>0 = exact unity (no processing at all). Negative attenuates. double.NegativeInfinity mutes.</summary>
    public double VolumeDb { get; init; }
    public bool EqEnabled { get; init; }
    /// <summary>Ten gains in dB (-12..12) at 31.25, 62.5, 125, 250, 500, 1k, 2k, 4k, 8k, 16k Hz.</summary>
    public IReadOnlyList<double> EqBandsDb { get; init; } = new double[10];
    public double PreampDb { get; init; }
    public ReplayGainMode ReplayGain { get; init; } = ReplayGainMode.Off;
    /// <summary>Close an exclusive device shortly after pausing so other programs get their sound back.</summary>
    public bool ReleaseOnPause { get; init; } = true;
    public SongChange SongChange { get; init; }
    public int BlendSeconds { get; init; } = 6;
}

public sealed record AudioFormat(int SampleRate, int BitDepth, int Channels, bool IsFloat = false);

/// <summary>What is truly happening to the signal, for display. Never claim more than is known.</summary>
public sealed record SignalPath(
    string Codec, bool Lossless, AudioFormat Source, AudioFormat? Output,
    OutputMode ActualMode, string DeviceName,
    /// <summary>True only when source samples reach WASAPI in exclusive mode numerically unchanged (zero padding allowed).</summary>
    bool BitPerfect,
    bool Resampled, bool Dithered,
    /// <summary>Plain-English reasons the path is not bit-perfect, e.g. "Volume at -12.0 dB". Empty when BitPerfect.</summary>
    IReadOnlyList<string> Changes,
    /// <summary>Set when exclusive was requested but could not be used, with the reason.</summary>
    string? FallbackReason);

public sealed record EngineStatus(PlayState State, string? TrackId, double PositionSec, double DurationSec,
    SignalPath? Signal, long Underruns, long ClippedSamples);

public sealed record AudioInfo(string Codec, bool Lossless, AudioFormat Format, double DurationSec, int BitrateKbps);

/// <summary>Match is null when the file carries no checksum.</summary>
public sealed record VerifyResult(bool? Match, string Message);

public interface IPlayerEngine : IDisposable
{
    IReadOnlyList<OutputDevice> GetDevices();
    /// <summary>Applies live. Volume and EQ changes must be click-free and must not reopen the device.</summary>
    void Configure(EngineSettings settings);
    /// <summary>Starts this track now, replacing the current one and clearing any queued next.</summary>
    void Play(TrackSource track, double startSec = 0);
    /// <summary>Preloads the track that follows for gapless playback. Null clears it. May be called repeatedly.</summary>
    void SetNext(TrackSource? next);
    void Pause();
    void Resume();
    void Stop();
    void Seek(double seconds);
    /// <summary>Cheap, thread-safe snapshot. Position is what is audible now, not what was buffered.</summary>
    EngineStatus Status { get; }
    /// <summary>
    /// Copies the most recent audible stereo audio (interleaved L,R float, -1..1), post-DSP but before volume,
    /// ending at the sample being heard now. Fills the span with zeros when not playing.
    /// Never blocks the audio thread. Returns the sample rate.
    /// </summary>
    int ReadVisual(Span<float> stereo);

    // Raised on a background thread, never the audio thread.
    /// <summary>The track has become audible (including gapless hand-over).</summary>
    event Action<TrackSource>? TrackStarted;
    /// <summary>The last queued track finished and nothing was preloaded.</summary>
    event Action? QueueEnded;
    /// <summary>A track could not be opened or decoded. The engine is stopped, or moved on if a next was loaded.</summary>
    event Action<TrackSource, string>? TrackFailed;
    event Action? StatusChanged;
    event Action? DevicesChanged;
}

public interface IAudioFiles
{
    AudioInfo Probe(string path);
    /// <summary>Peak per bucket (0..1) over the whole file, for the seek bar.</summary>
    float[] Waveform(string path, int buckets, CancellationToken ct);
    /// <summary>The whole song as interleaved stereo at the given rate, for analysis rather than listening.</summary>
    float[] Stereo(string path, int rate, CancellationToken ct);
    /// <summary>Decodes a FLAC completely and compares it with its stored MD5.</summary>
    VerifyResult Verify(string path, CancellationToken ct);
}
// Implementations: `public sealed class PlayerEngine(EngineSettings settings) : IPlayerEngine` and `public sealed class AudioFiles : IAudioFiles`.
