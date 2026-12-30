using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Faceplate.App;

public sealed record SpotifyList(string Id, string Name, int Count, string Owner);
/// <summary>A Spotify track that may be the same song. Sure means title, artist and length all agree.</summary>
public sealed record SpotifyHit(string Uri, string Title, string Artist, string Album, double Dur, bool Sure);
public sealed record SpotifyAdded(string Id, string Name, int Added, int Skipped, string? Error);
sealed class SpotifyAccount { public string ClientId { get; set; } = ""; public string Token { get; set; } = ""; public string UserId { get; set; } = ""; public string Name { get; set; } = ""; }

/// <summary>
/// The user's Spotify playlists, through Spotify's official Web API and the user's own client ID (PKCE, so there is no secret).
/// The refresh token is encrypted for this Windows user. Access tokens stay in memory.
/// </summary>
sealed class SpotifyApi(HttpMessageHandler? handler = null, Action<string>? browse = null)
{
    public const int Port = 43821; // the port in the address the user registers; Spotify accepts any port at sign-in
    public static readonly string Redirect = $"http://127.0.0.1:{Port}/callback";
    const string Scopes = "playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private";
#if DEBUG
    static readonly string? Fake = Environment.GetEnvironmentVariable("FACEPLATE_SPOTIFY_TEST");
#else
    const string? Fake = null;
#endif
    static readonly string Api = Fake ?? "https://api.spotify.com/v1", Accounts = Fake ?? "https://accounts.spotify.com";

    readonly HttpClient _http = new(handler ?? new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(10) }) { Timeout = TimeSpan.FromSeconds(20) };
    readonly SemaphoreSlim _refresh = new(1, 1); readonly SpotifyAccount _me = Store.Load<SpotifyAccount>("spotify.json");
    string _access = ""; DateTime _until; CancellationTokenSource? _signIn;

    public bool Connected => _me.Token != "";
    public object View => new { clientId = _me.ClientId, connected = Connected, name = _me.Name, redirect = Redirect };

    // ---- Signing in ----
    public async Task Connect(string clientId)
    {
        clientId = clientId.Trim();
        if (!Regex.IsMatch(clientId, "^[0-9a-fA-F]{32}$")) throw new UserError("That is not a Client ID. It is 32 letters and numbers, on your app's page in the Spotify dashboard.");
        _signIn?.Cancel(); using var stop = _signIn = new CancellationTokenSource(TimeSpan.FromMinutes(5));
        try
        {
            var verifier = Url64(RandomNumberGenerator.GetBytes(48)); var state = Url64(RandomNumberGenerator.GetBytes(18));
            using var door = Listen(); var redirect = $"http://127.0.0.1:{((IPEndPoint)door.LocalEndpoint).Port}/callback";
            var url = $"{Accounts}/authorize?" + Query(("client_id", clientId), ("response_type", "code"), ("redirect_uri", redirect), ("scope", Scopes), ("state", state),
                ("code_challenge_method", "S256"), ("code_challenge", Url64(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)))));
            (browse ?? (u => Process.Start(new ProcessStartInfo(u) { UseShellExecute = true })))(url);
            string code;
            try { code = await Answer(door, state, stop.Token); } catch (OperationCanceledException) { throw new UserError(_signIn == stop ? "Spotify sign-in was not finished. Try again." : "Cancelled"); }
            await Token(clientId, ("grant_type", "authorization_code"), ("code", code), ("redirect_uri", redirect), ("client_id", clientId), ("code_verifier", verifier));
            var me = await Ask(HttpMethod.Get, "/me"); _me.UserId = Text(me, "id"); _me.Name = Text(me, "display_name") is { Length: > 0 } n ? n : _me.UserId; Save();
        }
        finally { if (_signIn == stop) _signIn = null; }
    }
    public void CancelSignIn() => _signIn?.Cancel();
    public void Disconnect() { _me.Token = _me.UserId = _me.Name = _access = ""; Save(); }

    static TcpListener Listen()
    {
        try { var l = new TcpListener(IPAddress.Loopback, Port); l.Start(); return l; }
        catch (SocketException) { var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); return l; }
    }
    static async Task<string> Answer(TcpListener door, string state, CancellationToken stop)
    {
        while (true)
        {
            using var c = await door.AcceptTcpClientAsync(stop); using var limit = CancellationTokenSource.CreateLinkedTokenSource(stop); limit.CancelAfter(5000);
            try
            {
                var s = c.GetStream(); using var r = new StreamReader(s, Encoding.ASCII, false, 1024, true); var line = await r.ReadLineAsync(limit.Token) ?? "";
                while (await r.ReadLineAsync(limit.Token) is { Length: > 0 }) { }
                var path = line.Split(' ') is [_, var p, ..] ? p : ""; var q = path.StartsWith("/callback?") ? System.Web.HttpUtility.ParseQueryString(path[10..]) : null;
                var ours = q?["state"] == state; var code = ours ? q!["code"] : null;
                var text = !ours ? "Nothing to see here." : code != null ? "Faceplate is connected to Spotify. You can close this tab." : "Spotify was not connected. You can close this tab.";
                var body = Encoding.UTF8.GetBytes($"<!doctype html><meta charset=utf-8><title>Faceplate</title><body style=\"font:20px system-ui;display:grid;place-items:center;height:90vh\">{text}");
                await s.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 {(ours ? "200 OK" : "404 Not Found")}\r\nContent-Type: text/html\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n"), limit.Token); await s.WriteAsync(body, limit.Token);
                if (code != null) return code;
                if (ours) throw new UserError("Spotify was not connected, because access was declined.");
            }
            catch (IOException) { }
            catch (OperationCanceledException) when (!stop.IsCancellationRequested) { } // a silent connection, not the browser
        }
    }

    async Task Token(string clientId, params (string, string)[] form)
    {
        HttpResponseMessage r;
        try { r = await _http.PostAsync($"{Accounts}/api/token", new FormUrlEncodedContent(form.Select(f => KeyValuePair.Create(f.Item1, f.Item2)))); }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { throw new UserError("Spotify could not be reached. Check your connection."); }
        using (r)
        {
            var text = await r.Content.ReadAsStringAsync();
            if (!r.IsSuccessStatusCode)
            {
                if (text.Contains("invalid_grant")) { Disconnect(); throw new UserError("Your Spotify connection has expired. Connect again."); } // Spotify ends these after 180 days
                throw new UserError(text.Contains("invalid_client") ? "Spotify does not know that Client ID. Check it in the dashboard." : $"Spotify refused the sign-in ({(int)r.StatusCode}).");
            }
            using var d = JsonDocument.Parse(text); var j = d.RootElement; _access = Text(j, "access_token"); _until = DateTime.UtcNow.AddSeconds(j.GetProperty("expires_in").GetInt32() - 60); _me.ClientId = clientId;
            if (Text(j, "refresh_token") is { Length: > 0 } t) _me.Token = Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(t), null, DataProtectionScope.CurrentUser));
            Save();
        }
    }
    void Save() => Store.Save("spotify.json", _me);

    async Task<string> Access(string stale = "")
    {
        await _refresh.WaitAsync();
        try
        {
            if (!Connected) throw new UserError("Spotify is not connected.");
            if (_access == "" || _access == stale || DateTime.UtcNow > _until)
            {
                string t; try { t = Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(_me.Token), null, DataProtectionScope.CurrentUser)); }
                catch (Exception e) when (e is CryptographicException or FormatException) { Disconnect(); throw new UserError("Connect Spotify again."); }
                await Token(_me.ClientId, ("grant_type", "refresh_token"), ("refresh_token", t), ("client_id", _me.ClientId));
            }
            return _access;
        }
        finally { _refresh.Release(); }
    }

    sealed class Refused(HttpStatusCode code, string message) : UserError(message) { public readonly HttpStatusCode Code = code; }
    async Task<JsonElement> Ask(HttpMethod method, string path, object? body = null)
    {
        var token = await Access();
        for (var attempt = 0; ; attempt++)
        {
            using var q = new HttpRequestMessage(method, path.StartsWith("http") ? path : Api + path) { Headers = { Authorization = new AuthenticationHeaderValue("Bearer", token) } };
            if (body != null) q.Content = JsonContent.Create(body);
            HttpResponseMessage r;
            try { r = await _http.SendAsync(q); } catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { throw new UserError("Spotify could not be reached. Check your connection."); }
            using (r)
            {
                if (r.IsSuccessStatusCode) { var text = await r.Content.ReadAsStringAsync(); using var d = JsonDocument.Parse(text == "" ? "{}" : text); return d.RootElement.Clone(); }
                if (r.StatusCode == HttpStatusCode.Unauthorized && attempt == 0) { token = await Access(token); continue; }
                if (r.StatusCode == HttpStatusCode.TooManyRequests)
                {
                    var wait = r.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(2);
                    if (attempt < 3 && wait <= TimeSpan.FromSeconds(15)) { await Task.Delay(wait + TimeSpan.FromMilliseconds(200)); continue; }
                    throw new Refused(r.StatusCode, "Spotify asked Faceplate to slow down. Try again in a few minutes.");
                }
                Store.Log($"Spotify {method} {new Uri(q.RequestUri!.ToString()).AbsolutePath}: {(int)r.StatusCode}");
                throw new Refused(r.StatusCode, r.StatusCode == HttpStatusCode.Forbidden ? "Spotify did not allow that. The app you registered needs a Premium account." : $"Spotify answered with an error ({(int)r.StatusCode}).");
            }
        }
    }

    // ---- Playlists ----
    /// <summary>Playlists the user can add to, in Spotify's own order.</summary>
    public async Task<List<SpotifyList>> Playlists()
    {
        var all = new List<SpotifyList>();
        for (var at = 0; ; at += 50)
        {
            var page = await Ask(HttpMethod.Get, $"/me/playlists?limit=50&offset={at}");
            foreach (var p in Items(page))
            {
                var owner = p.TryGetProperty("owner", out var o) ? o : default; var mine = Text(owner, "id") == _me.UserId;
                if (!mine && !(p.TryGetProperty("collaborative", out var c) && c.ValueKind == JsonValueKind.True)) continue;
                var n = p.TryGetProperty("items", out var i) && i.ValueKind == JsonValueKind.Object || p.TryGetProperty("tracks", out i) && i.ValueKind == JsonValueKind.Object ? i.TryGetProperty("total", out var t) ? t.GetInt32() : 0 : 0;
                all.Add(new(Text(p, "id"), Text(p, "name"), n, mine ? "" : Text(owner, "display_name")));
            }
            if (!More(page)) return all;
        }
    }

    /// <summary>Adds the tracks to each playlist, leaving out any it already has. One failure does not stop the others.</summary>
    public async Task<List<SpotifyAdded>> Add(IEnumerable<(string Id, string Name)> lists, IReadOnlyList<string> uris)
    {
        var done = new List<SpotifyAdded>(); uris = [.. uris.Distinct().Where(u => Regex.IsMatch(u, "^spotify:track:[A-Za-z0-9]+$"))];
        foreach (var (id, name) in lists)
        {
            var added = 0;
            try
            {
                var have = await Contents(id); var fresh = uris.Where(u => !have.Contains(u)).ToList();
                foreach (var some in fresh.Chunk(100)) { await Ask(HttpMethod.Post, $"/playlists/{Uri.EscapeDataString(id)}/items", new { uris = some }); added += some.Length; }
                done.Add(new(id, name, added, uris.Count - fresh.Count, null));
            }
            catch (UserError e) { done.Add(new(id, name, added, 0, e.Message)); }
        }
        return done;
    }
    async Task<HashSet<string>> Contents(string id)
    {
        var have = new HashSet<string>();
        try
        {
            for (var at = 0; ; at += 100)
            {
                var page = await Ask(HttpMethod.Get, $"/playlists/{Uri.EscapeDataString(id)}/items?limit=100&offset={at}");
                foreach (var i in Items(page)) if ((i.TryGetProperty("item", out var t) || i.TryGetProperty("track", out t)) && t.ValueKind == JsonValueKind.Object) have.Add(Text(t, "uri"));
                if (!More(page)) return have;
            }
        }
        catch (Refused e) when (e.Code is HttpStatusCode.Forbidden or HttpStatusCode.NotFound) { return have; } // Spotify hides the contents of playlists owned by others
    }

    // ---- Finding the same song ----
    /// <summary>Best guesses first. Only a Sure one should be used without asking.</summary>
    public async Task<List<SpotifyHit>> Match(Track t, string isrc)
    {
        var found = new Dictionary<string, (SpotifyHit Hit, double Score)>(); var artist = Artists(t.Artist).FirstOrDefault() ?? ""; var title = Bare(t.Title);
        isrc = Regex.Replace(isrc, "[^A-Za-z0-9]", "").ToUpperInvariant();
        foreach (var q in new[] { isrc.Length == 12 ? $"isrc:{isrc}" : "", $"track:\"{Quote(title)}\" artist:\"{Quote(artist)}\"", $"{title} {artist}" }.Where(q => q != "").Distinct())
        {
            var r = await Ask(HttpMethod.Get, "/search?" + Query(("type", "track"), ("limit", "10"), ("q", q)));
            if (r.TryGetProperty("tracks", out var page))
                foreach (var x in Items(page))
                {
                    var artists = x.TryGetProperty("artists", out var l) && l.ValueKind == JsonValueKind.Array ? l.EnumerateArray().Select(a => Text(a, "name")).ToArray() : [];
                    var h = new SpotifyHit(Text(x, "uri"), Text(x, "name"), string.Join(", ", artists), x.TryGetProperty("album", out var al) ? Text(al, "name") : "", x.TryGetProperty("duration_ms", out var ms) ? ms.GetDouble() / 1000 : 0, false);
                    if (h.Uri == "" || found.ContainsKey(h.Uri)) continue;
                    var same = isrc != "" && x.TryGetProperty("external_ids", out var ids) && Text(ids, "isrc").Equals(isrc, StringComparison.OrdinalIgnoreCase);
                    var (score, sure) = Compare(t, h, artists, same); found[h.Uri] = (h with { Sure = sure }, score);
                }
            if (found.Values.Any(f => f.Hit.Sure)) break;
        }
        return [.. found.Values.OrderByDescending(f => f.Hit.Sure).ThenByDescending(f => f.Score).Where(f => f.Score > 25).Take(8).Select(f => f.Hit)];
    }

    internal static (double Score, bool Sure) Compare(Track t, SpotifyHit h, string[] artists, bool sameRecording)
    {
        var title = Alike(Plain(Bare(t.Title)), Plain(Bare(h.Title)));
        var mine = Artists(t.Artist).Concat(Artists(t.AlbumArtist)).Append(t.Artist).Select(Plain).Where(a => a != "").ToHashSet(); var artist = artists.Select(Plain).Any(mine.Contains) ? 1 : artists.Select(a => mine.Select(m => Alike(m, Plain(a))).DefaultIfEmpty().Max()).DefaultIfEmpty().Max();
        var off = t.Dur > 0 && h.Dur > 0 ? Math.Abs(t.Dur - h.Dur) : 5; var version = Versions(t.Title).SetEquals(Versions(h.Title)) || Versions(t.Title + " " + t.Album).SetEquals(Versions(h.Title + " " + h.Album));
        if (!sameRecording && Stage(t.Title + " " + t.Album) != Stage(h.Title + " " + h.Album)) version = false; // a concert album rarely says so in each title
        var score = title * 50 + artist * 30 + (off <= 3 ? 15 : off <= 8 ? 8 : off > 20 ? -15 : 0) + (Plain(Bare(t.Album)) == Plain(Bare(h.Album)) ? 6 : 0) + (sameRecording ? 20 : 0) - (version ? 0 : 30);
        return (score, version && artist > .85 && (title > .9 && off <= 8 || sameRecording && title > .5));
    }
    // Words that make it a different recording. "Remastered" is not one of them.
    static HashSet<string> Versions(string s) => [.. Regex.Matches(s.ToLowerInvariant(), @"\b(live|remix|acoustic|instrumental|demo|karaoke|cover|tribute|sped|slowed|nightcore|unplugged|orchestral|a ?cappella|radio edit|extended|8d)\b").Select(m => m.Value)];
    static bool Stage(string s) => Regex.IsMatch(s, @"\b(live|unplugged|karaoke|tribute)\b", RegexOptions.IgnoreCase);
    /// <summary>A title without its "(feat. …)", "[Remastered]" or " - 2011 Remaster".</summary>
    internal static string Bare(string s)
    {
        var b = Regex.Replace(s, @"\s*[\(\[][^\)\]]*[\)\]]", ""); b = Regex.Replace(b, @"\s+-\s+[^-]*\b(remaster(ed)?|version|mix|remix|edit|live|mono|stereo|demo|acoustic|instrumental)\b.*$", "", RegexOptions.IgnoreCase);
        b = Regex.Replace(b, @"\s+(feat\.?|ft\.?|featuring)\s.*$", "", RegexOptions.IgnoreCase).Trim(); return b == "" ? s.Trim() : b;
    }
    internal static IEnumerable<string> Artists(string s) => new[] { Regex.Replace(s, @"\s+[\(\[]?(feat\.?|ft\.?|featuring)\s.*$", "", RegexOptions.IgnoreCase) }.SelectMany(a => a.Split([";", ", ", " & ", " / ", " x "], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
    internal static string Plain(string s)
    {
        var b = new StringBuilder(); foreach (var c in s.Normalize(NormalizationForm.FormD)) if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) b.Append(c is '\'' or '’' or '.' ? "" : c == '&' ? " and " : char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c).ToString() : " ");
        var p = Regex.Replace(b.ToString(), @"\s+", " ").Trim(); return p.StartsWith("the ") && p.Length > 4 ? p[4..] : p == "" ? s.Trim() : p;
    }
    static double Alike(string a, string b)
    {
        if (a == b) return a == "" ? 0 : 1; var x = a.Split(' ').ToHashSet(); var y = b.Split(' ').ToHashSet(); return .89 * 2 * x.Intersect(y).Count() / (x.Count + y.Count);
    }

    static string Quote(string s) => s.Replace("\"", "");
    static string Url64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    static string Query(params (string K, string V)[] q) => string.Join('&', q.Select(p => p.K + "=" + Uri.EscapeDataString(p.V)));
    static string Text(JsonElement e, string k) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";
    static IEnumerable<JsonElement> Items(JsonElement page) => page.TryGetProperty("items", out var i) && i.ValueKind == JsonValueKind.Array ? i.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.Object) : [];
    static bool More(JsonElement page) => page.TryGetProperty("next", out var n) && n.ValueKind == JsonValueKind.String;
}
