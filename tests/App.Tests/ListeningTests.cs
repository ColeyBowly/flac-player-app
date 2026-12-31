using Faceplate.App;
using Xunit;

namespace App.Tests;

public sealed class ListeningTests : IDisposable
{
    readonly string _file = Path.GetTempFileName();
    readonly Listening _history;
    readonly DateTime _start = new(2025, 12, 31, 23, 59, 58, DateTimeKind.Local);
    public ListeningTests() => _history = new(_file);
    public void Dispose() => File.Delete(_file);

    void Poll(int seconds, double position, double duration = 10, bool playing = true, string service = "local") =>
        _history.Observe(new("Song", "Group", "Record", service), service, playing, position, duration, _start.AddSeconds(seconds), seconds * 1000L);

    [Theory, InlineData(10, 5, "local"), InlineData(900, 240, "spotify"), InlineData(0, 240, "apple")]
    public async Task Counts_one_play_only_after_the_threshold(int duration, int threshold, string service)
    {
        for (int i = 0; i < threshold; i++) Poll(i, i, duration, true, service);
        Assert.Equal(0, (await _history.Read(0)).Plays);
        for (int i = threshold; i <= threshold + 2; i++) Poll(i, i, duration, true, service);
        _history.End(); var r = await _history.Read(0);
        Assert.Equal(service, Assert.Single(r.Recent).S);
        Assert.Equal(threshold + 2, r.Seconds);
    }

    [Fact] public async Task Ignores_seeks_pauses_sleep_and_stalls()
    {
        Poll(0, 0); Poll(1, 1); Poll(2, 8); Poll(3, 8); Poll(4, 8, playing: false);
        Poll(30, 8); Poll(31, 3); Poll(32, 4); Poll(100, 9);
        var r = await _history.Read(0); Assert.Equal(2, r.Seconds); Assert.Equal(0, r.Plays);
        _history.End(); Assert.Equal(2, (await _history.Read(0)).Seconds);
    }

    [Fact] public async Task Splits_local_days_and_credits_the_year_when_the_play_qualified()
    {
        Poll(0, 0); Poll(1, 1); Poll(4, 4); Poll(5, 5); Poll(6, 6);
        var prior = await _history.Read(2025); var next = await _history.Read(2026);
        Assert.Equal(2, prior.Months[11]); Assert.Equal(0, prior.Plays);
        Assert.Equal(4, next.Months[0]); Assert.Equal(1, next.Plays);
        var all = await _history.Read(0);
        Assert.Equal(2, all.Run); Assert.Equal(new DateOnly(2026, 1, 1), all.Busiest);
    }

    [Fact] public async Task Repeats_count_and_a_torn_write_cannot_hide_the_following_play()
    {
        for (int i = 0; i < 20; i++) Poll(i, i % 10);
        _history.End(); File.AppendAllText(_file, "\n{}\n{\"at\":\"2026");
        for (int i = 20; i < 26; i++) Poll(i, i - 20);
        var r = await new Listening(_file).Read(0);
        Assert.Equal(3, r.Plays); Assert.Equal(1, r.Songs); Assert.Equal(24, r.Seconds);
        _history.Clear(); Assert.False(File.Exists(_file)); Assert.Equal(0, (await _history.Read(0)).Seconds);
    }
}
