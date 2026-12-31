using System.Text.Json;
using Faceplate.App;
using Faceplate.Engine;
using Xunit;

public class PlayQueueTests
{
#pragma warning disable CS0067
    sealed class FakeEngine : IPlayerEngine
    {
        public TrackSource? Playing, Next; public PlayState State; public double Pos;
        public IReadOnlyList<OutputDevice> GetDevices() => [];
        public void Configure(EngineSettings s) { }
        public void Play(TrackSource t, double at = 0) { Playing = t; Next = null; State = PlayState.Playing; Pos = at; }
        public void SetNext(TrackSource? n) => Next = n;
        public void Pause() => State = PlayState.Paused; public void Resume() => State = PlayState.Playing; public void Stop() { State = PlayState.Stopped; Next = null; } public void Seek(double s) => Pos = s;
        public EngineStatus Status => new(State, State == PlayState.Stopped ? null : Playing?.Id, Pos, 100, null, 0, 0);
        public int ReadVisual(Span<float> s) => 44100;
        public event Action<TrackSource>? TrackStarted; public event Action? QueueEnded; public event Action<TrackSource, string>? TrackFailed; public event Action? StatusChanged; public event Action? DevicesChanged;
        public void Dispose() { }
    }
#pragma warning restore CS0067
    readonly FakeEngine _e = new(); readonly PlayQueue _q;
    public PlayQueueTests() => _q = new(_e, id => id is > 0 and < 100 ? new Track { Id = id, Path = $"{id}.flac" } : null);
    int[] Ids => [.. _q.Snapshot().Ids];
    int Q(int index) => JsonSerializer.SerializeToElement(_q.View).GetProperty("items")[index].GetProperty("q").GetInt32();
    void HandOver() { _e.Playing = _e.Next; _e.Next = null; _q.OnStarted(_e.Playing!); }

    [Fact] public void Practice_never_replaces_the_queue_or_its_clock()
    {
        _q.PlayTracks([1, 2], 0);
        var loop = new PracticeLoop(2, 8, 70);
        _q.Practice(_q.Current!, loop);
        _e.Pos = 360;
        Assert.Equal(loop, _e.Playing!.Practice);
        Assert.Null(_e.Next);
        Assert.Equal(0, _q.Snapshot().Position);
        _q.Toggle(); _q.Toggle();
        Assert.Equal(PlayState.Playing, _e.State);
        _q.EndPractice();
        Assert.Equal(PlayState.Stopped, _e.State);
        Assert.Equal([1, 2], Ids);
        _q.Toggle();
        Assert.Null(_e.Playing.Practice);
        Assert.Equal("2.flac", _e.Next!.Path);
    }

    [Fact] public void Preloads_each_following_track_for_gapless()
    {
        _q.PlayTracks([1, 2, 3], 0); Assert.Equal("1.flac", _e.Playing!.Path); Assert.Equal("2.flac", _e.Next!.Path);
        HandOver(); Assert.Equal(2, _q.Current!.Id); Assert.Equal("3.flac", _e.Next!.Path);
        HandOver(); Assert.Null(_e.Next);
    }
    [Fact] public void Album_order_is_protected_even_across_discs()
    {
        var album = new Track { Album = "Live", AlbumArtist = "Various", Disc = 1 };
        Track[] library = [album with { Id = 1, No = 1, Artist = "First" },
            album with { Id = 2, No = 2, Artist = "Second" }, album with { Id = 3, No = 1, Disc = 2 },
            album with { Id = 4, No = 2, AlbumArtist = "Other" }];
        var queue = new PlayQueue(_e, id => library[id - 1], () => library);
        queue.PlayTracks([1, 2, 3], 0);
        Assert.True(_e.Next!.Gapless);
        queue.Next();
        Assert.True(_e.Next!.Gapless);
        queue.PlayTracks([1, 3], 0);
        Assert.False(_e.Next!.Gapless);
        queue.PlayTracks([1, 4], 0);
        Assert.False(_e.Next!.Gapless);
        queue.PlayTracks([2, 1], 0);
        Assert.False(_e.Next!.Gapless);
    }
    [Fact] public void Missing_tracks_do_not_shift_the_chosen_one() { _q.PlayTracks([1, 500, 3, 4], 2); Assert.Equal("3.flac", _e.Playing!.Path); }
    [Fact] public void Repeat_one_loops_but_next_still_advances()
    {
        _q.PlayTracks([1, 2], 0); _q.SetRepeat(Repeat.One); Assert.Equal("1.flac", _e.Next!.Path); HandOver(); Assert.Equal("1.flac", _e.Next!.Path);
        _q.Next(); Assert.Equal("2.flac", _e.Playing!.Path);
    }
    [Fact] public void Repeat_all_wraps() { _q.PlayTracks([1, 2], 1); Assert.Null(_e.Next); _q.SetRepeat(Repeat.All); Assert.Equal("1.flac", _e.Next!.Path); }
    [Fact] public void Shuffle_keeps_the_playing_track_and_restores_order()
    {
        var all = Enumerable.Range(1, 50).ToArray(); _q.PlayTracks(all, 10); _q.SetShuffle(true);
        Assert.Equal(11, Ids[0]); Assert.NotEqual(all, Ids); Assert.Equal(all, Ids.Order());
        _q.SetShuffle(false); Assert.Equal(all, Ids);
    }
    [Fact] public void Play_next_goes_right_after_current_and_survives_unshuffle()
    {
        _q.PlayTracks([1, 2, 3], 0); _q.Enqueue([9, 8], true, null); Assert.Equal([1, 9, 8, 2, 3], Ids); Assert.Equal("9.flac", _e.Next!.Path);
        _q.SetShuffle(true); _q.SetShuffle(false); Assert.Equal([1, 9, 8, 2, 3], Ids);
    }
    [Fact] public void Moving_a_track_changes_what_is_preloaded() { _q.PlayTracks([1, 2, 3], 0); _q.Move(Q(2), 1); Assert.Equal([1, 3, 2], Ids); Assert.Equal("3.flac", _e.Next!.Path); }
    [Fact] public void Removing_the_playing_track_plays_the_one_after() { _q.PlayTracks([1, 2, 3], 0); _q.Remove(new HashSet<int> { Q(0), Q(1) }); Assert.Equal("3.flac", _e.Playing!.Path); Assert.Equal([3], Ids); }
    [Fact] public void Clear_keeps_the_playing_track() { _q.PlayTracks([1, 2, 3], 1); _q.Clear(); Assert.Equal([2], Ids); Assert.Null(_e.Next); Assert.Equal(PlayState.Playing, _e.State); }
    [Fact] public void Resumes_where_the_last_session_stopped()
    {
        _q.Restore(new() { Ids = [1, 2, 3], Current = 1, Position = 42 }); Assert.Equal(PlayState.Stopped, _e.State);
        Assert.Equal(42, _q.Snapshot().Position); _q.Toggle(); Assert.Equal("2.flac", _e.Playing!.Path); Assert.Equal(42, _e.Pos);
    }
    [Fact] public void Unplayable_files_are_skipped_without_looping_forever()
    {
        _q.SetRepeat(Repeat.All); _q.PlayTracks([1, 2, 3], 0); var plays = 0;
        while (plays < 50) { var t = _e.Playing!; _e.Stop(); _q.OnFailed(t); if (_e.State == PlayState.Stopped) break; plays++; }
        Assert.InRange(plays, 1, 3);
    }
    [Fact] public void Stop_forgets_the_position() { _q.PlayTracks([1, 2], 0); _e.Pos = 30; _q.Stop(); _q.Toggle(); Assert.Equal(0, _e.Pos); }
}
