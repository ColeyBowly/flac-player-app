using Faceplate.Engine;

namespace Faceplate.App;

public enum Repeat { Off, All, One }
sealed class SessionFile { public List<int> Ids { get; set; } = []; public int Current { get; set; } = -1; public double Position { get; set; } public Repeat Repeat { get; set; } public bool Shuffle { get; set; } }

/// <summary>What plays, and what plays next. UI thread only.</summary>
sealed class PlayQueue(IPlayerEngine engine, Func<int, Track?> find, Func<IEnumerable<Track>>? library = null)
{
    sealed record Entry(int Q, int Id, double Order);
    readonly List<Entry> _items = [];
    bool _practice;
    int _nextQ = 1, _failures; int? _current; double _resumeAt; string? _preloaded;
    public bool Shuffle { get; private set; }
    public Repeat Repeat { get; private set; }
    public event Action? Changed;
    /// <summary>Raised just before a file starts or resumes, so anything else using the output can let go.</summary>
    public event Action? Starting;

    public object View => new { items = _items.Select(e => new { q = e.Q, id = e.Id }), current = _current, shuffle = Shuffle, repeat = Repeat.ToString().ToLowerInvariant() };
    public Track? Current => Index is var i and >= 0 ? find(_items[i].Id) : null;
    int Index => _current is { } q ? _items.FindIndex(e => e.Q == q) : -1;
    public Track? Playing(string? key) => int.TryParse(key, out var q) && q == _current ? Current : null;
    public bool Uses(int id) => _items.Any(e => e.Id == id);

    public SessionFile Snapshot() => new() { Ids = [.. _items.Select(e => e.Id)], Current = Index, Position = engine.Status.State == PlayState.Stopped || engine.Status.TrackId == "practice" ? _resumeAt : engine.Status.PositionSec, Repeat = Repeat, Shuffle = Shuffle };
    public void Restore(SessionFile s)
    {
        Add(s.Ids.Where(i => find(i) != null), _items.Count);
        // Indexes only line up when every track still exists.
        if (_items.Count == s.Ids.Count && s.Current >= 0 && s.Current < _items.Count) { _current = _items[s.Current].Q; _resumeAt = s.Position; }
        Repeat = s.Repeat; Shuffle = s.Shuffle;
    }

    void Add(IEnumerable<int> ids, int at)
    {
        var before = at > 0 ? _items[at - 1].Order : 0; var after = at < _items.Count ? _items[at].Order : before + 1e6;
        var list = ids.ToList(); var step = Shuffle ? 0 : (after - before) / (list.Count + 1); var tail = _items.Count == 0 ? 0 : _items.Max(e => e.Order);
        _items.InsertRange(at, list.Select((id, i) => new Entry(_nextQ++, id, step > 1e-9 ? before + step * (i + 1) : tail + i + 1)));
    }

    public void PlayTracks(IReadOnlyList<int> ids, int start, bool? shuffle = null)
    {
        var valid = ids.Where(i => find(i) != null).ToList(); if (valid.Count == 0) return;
        if (shuffle == true) start = Random.Shared.Next(valid.Count);
        var chosen = start >= 0 && start < ids.Count ? ids.Take(start).Count(i => find(i) != null) : 0;
        if (shuffle is { } s) Shuffle = s;
        _items.Clear(); for (var i = 0; i < valid.Count; i++) _items.Add(new(_nextQ++, valid[i], i));
        var q = _items[Math.Min(chosen, _items.Count - 1)].Q;
        if (Shuffle) Mix(q);
        Start(q);
    }
    void Mix(int? keepFirst)
    {
        var first = _items.Where(e => e.Q == keepFirst).ToList(); var rest = _items.Where(e => e.Q != keepFirst).ToArray();
        Random.Shared.Shuffle(rest); _items.Clear(); _items.AddRange(first); _items.AddRange(rest);
    }

    public void Enqueue(IReadOnlyList<int> ids, bool next, int? at)
    {
        var wasEmpty = _items.Count == 0;
        Add(ids.Where(i => find(i) != null), Math.Clamp(at ?? (next ? Index + 1 : _items.Count), 0, _items.Count));
        if (wasEmpty && _items.Count > 0) { _current = _items[0].Q; _resumeAt = 0; }
        Touch();
    }

    public void Cue(Track song, double at, long startAt)
    {
        if (Current?.Id != song.Id)
        {
            _items.Clear();
            _items.Add(new(_nextQ++, song.Id, 0)); _current = _items[0].Q;
        }
        Start(_current!.Value, at, startAt);
    }

    public void Start(int q, double at = 0, long startAt = 0)
    {
        if (_items.FirstOrDefault(e => e.Q == q) is not { } e || find(e.Id) is not { } t) return;
        _practice = false; _current = q; _resumeAt = 0; _preloaded = null;
        Starting?.Invoke(); engine.Play(Source(e, t) with { StartAt = startAt }, at); Touch();
    }
    /// <summary>Plays something that is not a song in the queue, and leaves the queue as it is.</summary>
    public void PlayAside(string path) { _practice = false; Starting?.Invoke(); _preloaded = null; engine.Play(new("aside", path)); }
    public void Practice(Track t, PracticeLoop loop)
    {
        Starting?.Invoke();
        _practice = true; _preloaded = null;
        engine.Play(new("practice", t.Path, t.TrackGain, t.AlbumGain, t.TrackPeak, t.AlbumPeak) { Practice = loop });
    }
    public void EndPractice() { if (_practice) Stop(); }
    static TrackSource Source(Entry e, Track t) => new(e.Q.ToString(), t.Path, t.TrackGain, t.AlbumGain, t.TrackPeak, t.AlbumPeak);

    bool AlbumContinues(Track next)
    {
        if (Current is not { No: > 0 } current || string.IsNullOrWhiteSpace(current.Album)) return false;
        static string Artist(Track t) => string.IsNullOrWhiteSpace(t.AlbumArtist) ? t.Artist : t.AlbumArtist;
        bool SameAlbum(Track t) => string.Equals(current.Album, t.Album, StringComparison.OrdinalIgnoreCase) &&
            string.Equals(Artist(current), Artist(t), StringComparison.OrdinalIgnoreCase);
        if (!SameAlbum(next)) return false;
        int disc = Math.Max(1, current.Disc);
        if (Math.Max(1, next.Disc) == disc) return next.No == current.No + 1;
        if (next.Disc != disc + 1 || next.No != 1) return false;
        // A playlist might omit the last track. Check the whole library.
        return !(library?.Invoke() ?? _items.Select(e => find(e.Id)).OfType<Track>())
            .Any(t => t.No > current.No && Math.Max(1, t.Disc) == disc && SameAlbum(t));
    }

    int? Following(bool manual)
    {
        if (_items.Count == 0) return null;
        var i = Index;
        if (Repeat == Repeat.One && !manual && i >= 0) return _items[i].Q;
        if (i + 1 < _items.Count) return _items[i + 1].Q;
        return Repeat == Repeat.All || (manual && Repeat == Repeat.One) ? _items[0].Q : null;
    }
    /// <summary>Tells the engine what follows, so the hand-over can be gapless.</summary>
    void Touch()
    {
        var q = Following(false); var e = q is { } x ? _items.First(i => i.Q == x) : null; var t = e is null ? null : find(e.Id);
        var id = t is null ? null : e!.Q.ToString();
        if (id != _preloaded || id is null) { _preloaded = id; engine.SetNext(t is null ? null : Source(e!, t) with { Gapless = AlbumContinues(t) }); }
        Changed?.Invoke();
    }

    public void Toggle()
    {
        switch (engine.Status.State)
        {
            case PlayState.Playing: engine.Pause(); break;
            case PlayState.Paused: Starting?.Invoke(); engine.Resume(); break;
            default: if (_items.Count > 0) Start(_current ?? _items[0].Q, _resumeAt); break;
        }
    }
    public void Stop() { _practice = false; _resumeAt = 0; engine.Stop(); _preloaded = null; Changed?.Invoke(); }
    public void Next() { if (Following(true) is { } q) Start(q); }
    public void Prev()
    {
        if (engine.Status is { State: not PlayState.Stopped, PositionSec: > 3 }) { engine.Seek(0); return; }
        var i = Index; if (_items.Count == 0) return;
        Start(_items[i > 0 ? i - 1 : Repeat == Repeat.All ? _items.Count - 1 : 0].Q);
    }
    public void Seek(double sec) { if (engine.Status.State == PlayState.Stopped) _resumeAt = sec; else engine.Seek(sec); }

    public void Remove(ISet<int> qs)
    {
        var i = Index; var playing = engine.Status.State != PlayState.Stopped; var hit = _current is { } c && qs.Contains(c);
        var follow = hit ? _items.Skip(i + 1).FirstOrDefault(e => !qs.Contains(e.Q)) : null;
        _items.RemoveAll(e => qs.Contains(e.Q));
        if (hit && follow is null) { _current = _items.Count > 0 ? _items[0].Q : null; Stop(); }
        else if (hit) { if (playing) { Start(follow!.Q); return; } _current = follow!.Q; _resumeAt = 0; }
        Touch();
    }
    public void Clear() => Remove(_items.Where(e => e.Q != _current || engine.Status.State == PlayState.Stopped).Select(e => e.Q).ToHashSet());
    public void Move(int q, int to)
    {
        var from = _items.FindIndex(e => e.Q == q); if (from < 0) return;
        var e = _items[from]; _items.RemoveAt(from); if (to > from) to--;
        _items.Insert(Math.Clamp(to, 0, _items.Count), e);
        if (!Shuffle) for (var i = 0; i < _items.Count; i++) _items[i] = _items[i] with { Order = i };
        Touch();
    }
    public void SetShuffle(bool on)
    {
        if (on == Shuffle) return; Shuffle = on;
        if (on) Mix(_current); else _items.Sort((a, b) => a.Order.CompareTo(b.Order));
        Touch();
    }
    public void SetRepeat(Repeat r) { Repeat = r; Touch(); }

    // Engine events, already marshalled to the UI thread.
    public void OnStarted(TrackSource s)
    {
        if (!int.TryParse(s.Id, out var q) || engine.Status.TrackId is { } now && now != s.Id) return;
        _failures = 0; if (_items.All(e => e.Q != q)) return;
        _current = q; _preloaded = null; Touch();
    }
    public void OnEnded() { _resumeAt = 0; _preloaded = null; if (_items.Count > 0 && Following(false) is null) _current = _items[0].Q; Changed?.Invoke(); }
    public void OnFailed(TrackSource s)
    {
        if (++_failures > _items.Count || engine.Status.State != PlayState.Stopped || !int.TryParse(s.Id, out var q) || q != _current) return;
        var i = Index; if (i >= 0 && i + 1 < _items.Count) Start(_items[i + 1].Q);
    }
}
