using System.Net;
using System.Text;
using System.Text.Json;
using Faceplate.App;
using Xunit;

public class SpotifyApiTests
{
    static SpotifyApiTests() { if (Environment.GetEnvironmentVariable("FACEPLATE_DATA") is null) Environment.SetEnvironmentVariable("FACEPLATE_DATA", Directory.CreateTempSubdirectory("faceplate-tests").FullName); }
    sealed class Server(Func<HttpRequestMessage, string, object?> answer) : HttpMessageHandler
    {
        public readonly List<string> Seen = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage q, CancellationToken stop)
        {
            var body = q.Content is null ? "" : await q.Content.ReadAsStringAsync(stop); lock (Seen) Seen.Add($"{q.Method} {q.RequestUri!.PathAndQuery} {body}");
            var a = q.RequestUri.AbsolutePath == "/api/token" ? new { access_token = "a" + Seen.Count, refresh_token = "secret-refresh", expires_in = 3600 } : answer(q, body);
            return a as HttpResponseMessage ?? new(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(a), Encoding.UTF8, "application/json") };
        }
    }
    const string Client = "0123456789abcdef0123456789abcdef";
    /// <summary>Plays the browser: follows the sign-in address and returns to the app.</summary>
    static async Task<SpotifyApi> Connected(Server s, string? answer = null)
    {
        var api = new SpotifyApi(s, url =>
        {
            var q = System.Web.HttpUtility.ParseQueryString(new Uri(url).Query);
            _ = Task.Run(async () => { using var h = new HttpClient(); var back = q["redirect_uri"]!; Assert.Equal(HttpStatusCode.NotFound, (await h.GetAsync(back + "?code=evil&state=wrong")).StatusCode); await h.GetAsync(back + $"?{answer ?? "code=good"}&state={q["state"]}"); });
        });
        await api.Connect(Client); return api;
    }
    static object Me => new { id = "me", display_name = "Me" };
    static HttpResponseMessage Fail(int code) => new((HttpStatusCode)code) { Content = new StringContent("{}") };

    [Fact] public async Task Signs_in_and_keeps_the_token_encrypted()
    {
        var s = new Server((q, _) => Me); var api = await Connected(s);
        Assert.True(api.Connected); Assert.Contains(s.Seen, x => x.Contains("code=good") && x.Contains("code_verifier=")); Assert.DoesNotContain(s.Seen, x => x.Contains("evil"));
        Assert.DoesNotContain("secret-refresh", File.ReadAllText(Path.Combine(Store.Data, "spotify.json"))); Assert.True(new SpotifyApi(s).Connected);
        api.Disconnect(); Assert.False(new SpotifyApi(s).Connected);
    }
    [Fact] public async Task Declining_is_reported() => await Assert.ThrowsAnyAsync<Exception>(() => Connected(new((_, _) => Me), "error=access_denied"));

    [Fact] public async Task Lists_every_page_of_playlists_the_user_can_change()
    {
        object P(string id, string owner, bool shared = false) => new { id, name = id, collaborative = shared, owner = new { id = owner, display_name = owner }, items = new { total = 7 } };
        var api = await Connected(new((q, _) => q.RequestUri!.AbsolutePath.EndsWith("/me") ? Me : q.RequestUri.Query.Contains("offset=0") ? new { items = new[] { P("a", "me"), null, P("b", "them") }, next = "more" } : new { items = new[] { P("c", "them", true) }, next = (string?)null }));
        var l = await api.Playlists(); Assert.Equal(["a", "c"], l.Select(x => x.Id)); Assert.Equal(7, l[0].Count); Assert.Equal("them", l[1].Owner);
    }
    [Fact] public async Task Adds_to_several_skipping_songs_already_there_and_surviving_a_failure()
    {
        var s = new Server((q, _) => q.RequestUri!.AbsolutePath switch { var p when p.EndsWith("/me") => Me, var p when p.Contains("/bad/") && q.Method == HttpMethod.Post => Fail(500), _ => q.Method == HttpMethod.Post ? new { snapshot_id = "x" } : new { items = new object[] { new { item = new { uri = "spotify:track:1" } }, new { item = (object?)null } }, next = (string?)null } });
        var api = await Connected(s); var r = await api.Add([("one", "One"), ("bad", "Bad"), ("two", "Two")], ["spotify:track:1", "spotify:track:2", "spotify:track:2", "junk"]);
        Assert.Equal([1, 0, 1], r.Select(x => x.Added)); Assert.Equal([1, 0, 1], r.Select(x => x.Skipped)); Assert.NotNull(r[1].Error);
        Assert.Contains(s.Seen, x => x.StartsWith("POST /v1/playlists/two/items") && x.EndsWith("{\"uris\":[\"spotify:track:2\"]}"));
    }
    [Fact] public async Task Renews_a_rejected_token_and_waits_when_told_to()
    {
        var n = 0; var s = new Server((q, _) => { if (q.RequestUri!.AbsolutePath.EndsWith("/me")) return Me; if (++n == 1) return Fail(401); if (n == 2) { var r = Fail(429); r.Headers.Add("Retry-After", "0"); return r; } return new { items = Array.Empty<object>() }; });
        var api = await Connected(s); Assert.Empty(await api.Playlists()); Assert.Equal(3, n); Assert.Contains(s.Seen, x => x.Contains("grant_type=refresh_token"));
    }
    [Fact] public async Task Finds_the_studio_version_first()
    {
        object T(string id, string name, string album, int ms) => new { uri = "spotify:track:" + id, name, duration_ms = ms, artists = new[] { new { name = "Slipknot" } }, album = new { name = album } };
        var api = await Connected(new((q, _) => q.RequestUri!.AbsolutePath.EndsWith("/me") ? Me : new { tracks = new { items = new[] { T("live", "Psychosocial - Live", "Day of the Gusano", 283000), T("ok", "Psychosocial", "All Hope Is Gone", 284000) } } }));
        var h = await api.Match(new Track { Title = "Psychosocial", Artist = "Slipknot", Album = "All Hope Is Gone", Dur = 283 }, ""); Assert.Equal("spotify:track:ok", h[0].Uri); Assert.True(h[0].Sure); Assert.False(h[1].Sure);
    }

    [Theory]
    [InlineData("Gematria (The Killing Name)", "Slipknot", "", 361, "Gematria (The Killing Name)", "Slipknot", "", 362, true)]
    [InlineData("Blackbird (Remastered 2009)", "The Beatles", "", 138, "Blackbird - Remastered 2009", "Beatles", "", 138, true)]
    [InlineData("Déjà Vu", "Beyoncé feat. JAY-Z", "", 240, "Deja Vu (feat. Jay-Z)", "Beyoncé", "", 240, true)]
    [InlineData("Thunderstruck", "AC/DC", "", 292, "Thunderstruck", "AC/DC", "", 292, true)]
    [InlineData("Hurt", "Johnny Cash", "", 218, "Hurt", "Nine Inch Nails", "", 218, false)]
    [InlineData("Hurt", "Johnny Cash", "", 218, "Hurt (Karaoke Version)", "Johnny Cash", "", 218, false)]
    [InlineData("Alive", "Pearl Jam", "Live on Two Legs", 341, "Alive", "Pearl Jam", "Ten", 341, false)]
    [InlineData("One", "Metallica", "", 447, "One", "Metallica", "", 300, false)]
    public void Only_the_same_recording_is_sure(string title, string artist, string album, double dur, string title2, string artist2, string album2, double dur2, bool sure) =>
        Assert.Equal(sure, SpotifyApi.Compare(new Track { Title = title, Artist = artist, Album = album, Dur = dur }, new("u", title2, artist2, album2, dur2, false), [artist2], false).Sure);
}
