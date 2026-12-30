using System.Net;
using System.Text;
using Faceplate.App;
using Xunit;

public class LyricsTests
{
    static LyricsTests() { if (Environment.GetEnvironmentVariable("FACEPLATE_DATA") is null) Environment.SetEnvironmentVariable("FACEPLATE_DATA", Directory.CreateTempSubdirectory("faceplate-tests").FullName); }
    sealed class Server(Func<string, string?> answer) : HttpMessageHandler
    {
        public int Asked;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage q, CancellationToken stop) { Asked++; var a = answer(q.RequestUri!.PathAndQuery); if (a == "down") throw new HttpRequestException("down"); return Task.FromResult(new HttpResponseMessage(a is null ? HttpStatusCode.NotFound : HttpStatusCode.OK) { Content = new StringContent(a ?? "{}", Encoding.UTF8, "application/json") }); }
    }
    static Track Song(string title) => new() { Title = title, Artist = "Band", Album = "Record", Dur = 200 };

    [Fact] public void Reads_times_repeats_offsets_and_word_marks()
    {
        var l = Lyrics.Parse("[ti:Song]\n[offset:+500]\n[00:10.50][01:00.5]Chorus\n[00:05]<00:05.10>First <00:05.90> line\r\n[00:08.00]\nno time")!;
        Assert.Equal([4.5, 7.5, 10, 60], l.Select(x => x.T)); Assert.Equal(["First line", "", "Chorus", "Chorus"], l.Select(x => x.Text)); Assert.Null(Lyrics.Parse("just\nwords"));
    }
    [Fact] public async Task Asks_once_and_remembers()
    {
        var s = new Server(_ => "{\"syncedLyrics\":\"[00:01.00]Hi\",\"plainLyrics\":\"Hi\",\"duration\":200}"); var t = Song("Once " + Guid.NewGuid()); var y = new Lyrics(s);
        Assert.Equal("Hi", (await y.Find(t, true, false, default)).Lines![0].Text); Assert.NotNull((await y.Find(t, true, false, default)).Lines); Assert.NotNull((await y.Find(t, false, false, default)).Lines); Assert.Equal(1, s.Asked);
    }
    [Fact] public async Task Never_uses_times_from_a_different_length()
    {
        var name = "Edit " + Guid.NewGuid().ToString("n"); string X(double d, string w) => $"{{\"trackName\":\"{name}\",\"duration\":{d},\"syncedLyrics\":\"[00:01.00]{w}\"}}";
        var y = new Lyrics(new Server(p => p.Contains("/get") ? null : $"[{X(260, "long")}]")); var r = await y.Find(Song(name), true, false, default); Assert.Null(r.Lines); Assert.Equal("long", r.Plain);
        r = await new Lyrics(new Server(p => p.Contains("/get") ? null : $"[{X(260, "long")},{X(201, "right")}]")).Find(Song(name), true, true, default); Assert.Equal("right", r.Lines![0].Text);
    }
    [Fact] public async Task Stays_quiet_when_told_not_to_look_online() { var s = new Server(_ => null); Assert.Equal("missing", (await new Lyrics(s).Find(Song("Quiet " + Guid.NewGuid()), false, false, default)).State); Assert.Equal(0, s.Asked); }
    [Fact] public async Task An_outage_is_not_remembered_as_missing()
    {
        var t = Song("Outage " + Guid.NewGuid()); Assert.Equal("offline", (await new Lyrics(new Server(_ => "down")).Find(t, true, false, default)).State);
        Assert.Equal("found", (await new Lyrics(new Server(_ => "{\"plainLyrics\":\"Back\"}")).Find(t, true, false, default)).State);
    }
    [Fact] public async Task A_file_beside_the_song_wins()
    {
        var d = Directory.CreateTempSubdirectory().FullName; File.WriteAllText(Path.Combine(d, "a.lrc"), "[00:02.00]Mine"); File.WriteAllBytes(Path.Combine(d, "a.flac"), [1, 2, 3]); var s = new Server(_ => null);
        Assert.Equal("Mine", (await new Lyrics(s).Find(Song("x") with { Path = Path.Combine(d, "a.flac") }, true, false, default)).Lines![0].Text); Assert.Equal(0, s.Asked); Directory.Delete(d, true);
    }
}
