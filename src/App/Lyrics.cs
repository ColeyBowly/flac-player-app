using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Faceplate.App;

public sealed record LyricLine(double T, string Text);
/// <summary>State is found, instrumental, missing or offline. Lines is set when the words are timed, Plain otherwise.</summary>
public sealed record LyricSheet(string State, List<LyricLine>? Lines, string? Plain, string From);

/// <summary>
/// Words for a song: a .lrc file beside it, then its own tags, then LRCLIB, a free public library that needs no account.
/// Only the title, artist, album and length are sent, and the answer is kept on disk so each song is asked for once.
/// </summary>
sealed class Lyrics(HttpMessageHandler? handler = null)
{
    sealed class Kept { public string State { get; set; } = ""; public string? Synced { get; set; } public string? Plain { get; set; } public DateTime At { get; set; } }
    readonly HttpClient _http = new(handler ?? new SocketsHttpHandler()) { Timeout = TimeSpan.FromSeconds(12), DefaultRequestHeaders = { { "User-Agent", "Faceplate/1.0" } } };

    public async Task<LyricSheet> Find(Track t, bool online, bool again, CancellationToken stop)
    {
        var own = t.Path == "" ? null : await Task.Run(() => Own(t.Path), stop); if (own?.Lines != null) return own;
        var web = await Web(t, online, again, stop); return web.State is "missing" or "offline" && own != null ? own : web;
    }

    static LyricSheet? Own(string path)
    {
        try { var beside = Path.ChangeExtension(path, ".lrc"); if (File.Exists(beside) && new FileInfo(beside).Length < 1_000_000 && Sheet(File.ReadAllText(beside), "The .lrc file beside the song") is { } s) return s; } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        LyricSheet? best = null;
        foreach (var text in Library.Lyrics(path)) if (Sheet(text, "The song's own tags") is { } s && (best is null || best.Lines is null && s.Lines != null)) best = s;
        return best;
    }
    static LyricSheet? Sheet(string? text, string from) => string.IsNullOrWhiteSpace(text) ? null : Parse(text) is { } l ? new("found", l, null, from) : new("found", null, text.Trim(), from);

    /// <summary>Reads LRC text. Null when it has no times in it.</summary>
    internal static List<LyricLine>? Parse(string text)
    {
        var shift = Regex.Match(text, @"\[offset:\s*([+-]?\d+)\s*\]", RegexOptions.IgnoreCase) is { Success: true } o ? int.Parse(o.Groups[1].Value) / 1000.0 : 0; var lines = new List<LyricLine>();
        foreach (var raw in text.Split('\n'))
        {
            var m = Regex.Match(raw.Trim(), @"^((?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+)(.*)$"); if (!m.Success) continue;
            var words = Regex.Replace(m.Groups[2].Value, @"<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>", ""); words = Regex.Replace(words, @"\s+", " ").Trim();
            foreach (Match s in Regex.Matches(m.Groups[1].Value, @"\[(\d+):(\d+)(?:[.:](\d+))?\]"))
                lines.Add(new(Math.Max(0, int.Parse(s.Groups[1].Value) * 60 + int.Parse(s.Groups[2].Value) + (s.Groups[3].Success ? double.Parse("0." + s.Groups[3].Value, CultureInfo.InvariantCulture) : 0) - shift), words));
        }
        return lines.Count == 0 ? null : [.. lines.OrderBy(l => l.T)];
    }

    async Task<LyricSheet> Web(Track t, bool online, bool again, CancellationToken stop)
    {
        const string from = "LRCLIB"; if (t.Title == "" || t.Artist is "" or "Unknown artist") return new("missing", null, null, from);
        var file = Path.Combine(Store.CacheDir("lyrics"), Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{t.Artist}\n{t.Title}\n{t.Album}\n{Math.Round(t.Dur / 4)}")))[..24] + ".json");
        LyricSheet Show(Kept k) => k.State != "found" ? new(k.State, null, null, from) : Sheet(k.Synced, from) ?? Sheet(k.Plain, from) ?? new("missing", null, null, from);
        if (!again && File.Exists(file)) try { if (JsonSerializer.Deserialize<Kept>(File.ReadAllText(file), Store.Json) is { } k && (k.State != "missing" || DateTime.UtcNow - k.At < TimeSpan.FromDays(7) || !online)) return Show(k); } catch (Exception e) when (e is IOException or JsonException) { }
        if (!online) return new("missing", null, null, from);
        try
        {
            var title = SpotifyApi.Bare(t.Title); var artist = SpotifyApi.Artists(t.Artist).FirstOrDefault() ?? t.Artist; Kept? hit = null;
            string Q(params (string K, string V)[] q) => string.Join('&', q.Select(p => p.K + "=" + Uri.EscapeDataString(p.V)));
            if (t.Album != "" && t.Dur > 0) hit = Read(await Ask("get?" + Q(("artist_name", t.Artist), ("track_name", t.Title), ("album_name", t.Album), ("duration", Math.Round(t.Dur).ToString(CultureInfo.InvariantCulture))), stop));
            if (hit?.Synced is null && hit?.State != "instrumental" && await Ask("search?" + Q(("track_name", title), ("artist_name", artist)), stop) is { ValueKind: JsonValueKind.Array } found) hit = Choose(t, found) ?? hit;
            hit ??= new() { State = "missing" }; hit.At = DateTime.UtcNow; await File.WriteAllTextAsync(file, JsonSerializer.Serialize(hit, Store.Json), stop); return Show(hit);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or IOException || e is OperationCanceledException && !stop.IsCancellationRequested) { return new("offline", null, null, from); }
    }
    async Task<JsonElement?> Ask(string what, CancellationToken stop)
    {
        using var r = await _http.GetAsync("https://lrclib.net/api/" + what, stop); if (r.StatusCode == HttpStatusCode.NotFound) return null; r.EnsureSuccessStatusCode();
        using var d = JsonDocument.Parse(await r.Content.ReadAsStringAsync(stop)); return d.RootElement.Clone();
    }
    static string? Text(JsonElement e, string k) => e.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String && v.GetString() is { Length: > 0 } s ? s : null;
    static Kept? Read(JsonElement? e)
    {
        if (e is not { ValueKind: JsonValueKind.Object } x) return null; var synced = Text(x, "syncedLyrics"); var plain = Text(x, "plainLyrics");
        return synced != null || plain != null ? new() { State = "found", Synced = synced, Plain = plain } : x.TryGetProperty("instrumental", out var i) && i.ValueKind == JsonValueKind.True ? new() { State = "instrumental" } : null;
    }
    /// <summary>The same song at the same length, timed words first. Timed words for another length would drift, so only their text is used.</summary>
    static Kept? Choose(Track t, JsonElement all)
    {
        var title = SpotifyApi.Plain(SpotifyApi.Bare(t.Title)); (Kept Hit, double Score)? best = null;
        foreach (var x in all.EnumerateArray())
        {
            if (Read(x) is not { } k || SpotifyApi.Plain(SpotifyApi.Bare(Text(x, "trackName") ?? "")) != title) continue;
            var off = t.Dur > 0 && x.TryGetProperty("duration", out var d) && d.ValueKind == JsonValueKind.Number ? Math.Abs(d.GetDouble() - t.Dur) : 99;
            if (off > 3) { if (k.State != "found") continue; k.Plain ??= k.Synced is null ? null : string.Join('\n', Parse(k.Synced)?.Select(l => l.Text) ?? []); k.Synced = null; if (string.IsNullOrWhiteSpace(k.Plain)) continue; }
            var score = (k.Synced != null ? 100 : 0) - Math.Min(off, 60); if (best is null || score > best.Value.Score) best = (k, score);
        }
        return best?.Hit;
    }
}
