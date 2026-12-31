using System.Collections.Concurrent;
using System.Text.Json;
using Faceplate.Engine;

namespace Faceplate.App;

/// <summary>One worker. A game or a manual pause parks even a partly decoded track.</summary>
sealed class MixLibrary(string cache, CancellationToken stop)
{
    sealed record Profile(int Id, long Modified, long Size, float[] Values);
    readonly ConcurrentDictionary<int, Profile> _profiles = new();
    readonly ManualResetEventSlim _run = new(false);
    readonly AutoResetEvent _changed = new(false);
    volatile Track[] _songs = [];
    volatile HashSet<int> _wanted = [];
    volatile int _ready, _failed;
    bool _started, _paused, _gaming;
    public record Status(int Total, int Ready, int Failed, bool Paused, bool Gaming);
    public Status Progress => new(_songs.Length, _ready, _failed, _paused, _gaming);

    public void Pause(bool paused, bool gaming)
    {
        _paused = paused; _gaming = gaming;
        if (paused || gaming) _run.Reset(); else _run.Set();
    }
    public void Update(IEnumerable<Track> songs)
    {
        _songs = [.. songs.Where(t => !t.Loose)]; _ready = _failed = 0;
        _changed.Set();
        if (_started) return;
        _started = true;
        new Thread(Work) { IsBackground = true, Priority = ThreadPriority.Lowest, Name = "Smart mixes" }.Start();
    }
    void Check() { stop.ThrowIfCancellationRequested(); _run.Wait(stop); }
    float[]? Values(Track song) => _profiles.TryGetValue(song.Id, out var p) && p.Size == song.Size && p.Modified == song.Modified ? p.Values : null;
    void Work()
    {
        try
        {
            using var registration = stop.Register(() => _changed.Set());
            try
            {
                if (File.Exists(cache)) foreach (var line in File.ReadLines(cache))
                {
                    stop.ThrowIfCancellationRequested();
                    try
                    {
                        if (JsonSerializer.Deserialize<Profile>(line) is { Values.Length: SoundProfile.Count } p && p.Values.All(float.IsFinite)) _profiles[p.Id] = p;
                    }
                    catch (JsonException) { }
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Store.Log(e); }
            var files = new AudioFiles();
            while (_changed.WaitOne())
            {
                stop.ThrowIfCancellationRequested(); var songs = _songs; var wanted = _wanted;
                var todo = songs.Where(t => Values(t) == null).OrderByDescending(t => wanted.Contains(t.Id)).ToArray();
                _ready = songs.Length - todo.Length; _failed = 0;
                foreach (var t in todo)
                {
                    Check(); if (_songs != songs || _wanted != wanted) break;
                    Profile p;
                    try
                    {
                        var samples = files.Excerpts(t.Path, SoundProfile.Rate, Check);
                        var v = SoundProfile.Measure(samples, Check);
                        if (!v.All(float.IsFinite)) throw new InvalidDataException();
                        p = new(t.Id, t.Modified, t.Size, v);
                    }
                    catch (Exception e) when (e is not OperationCanceledException) { _failed++; continue; }
                    _profiles[t.Id] = p;
                    try { File.AppendAllText(cache, "\n" + JsonSerializer.Serialize(p)); }
                    catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Store.Log(e); }
                    if (songs == _songs) _ready++;
                }
            }
        }
        catch (OperationCanceledException) { }
    }

    public Task<int[]> Make(string kind, HashSet<int> seeds)
    {
        var songs = _songs;
        if (kind == "like" && songs.Any(t => seeds.Contains(t.Id) && Values(t) == null) && !_wanted.SetEquals(seeds))
        {
            _wanted = seeds; _changed.Set();
        }
        return Task.Run(() =>
        {
            var pool = songs.Select(t => (Song: t, Features: Values(t))).Where(p => p.Features != null).Select(p => (p.Song, p.Features!)).ToArray();
            return SmartMix.Make(pool, kind, seeds, Random.Shared);
        }, stop);
    }
}
