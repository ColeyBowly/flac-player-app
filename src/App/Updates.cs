using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;

namespace Faceplate.App;

/// <summary>State is idle, checking, current, available, downloading, ready or failed.</summary>
public sealed record UpdateView(string State, string Version, string? Next, string? Notes, double Progress, string? Problem, bool Installed);

/// <summary>
/// Finds new versions among the project's GitHub releases, which are built from every push to master. The installer is downloaded
/// over HTTPS, compared with the checksum GitHub lists for it, and run without questions when the user asks or when the app closes.
/// </summary>
sealed class Updates(string folder, Version current, bool installed, HttpMessageHandler? handler = null)
{
    public const string Project = "ColeyBowly/flac-player-app", Setup = "Faceplate-Setup.exe", Newest = "https://github.com/" + Project + "/releases/latest";
    public static readonly Version Mine = Assembly.GetExecutingAssembly().GetName().Version is { } v ? new(v.Major, v.Minor, Math.Max(0, v.Build)) : new(1, 0, 0);
    /// <summary>Only a copy put there by the installer can replace itself.</summary>
    public static bool IsInstalled => File.Exists(Path.Combine(AppContext.BaseDirectory, "unins000.exe"));
    readonly HttpClient _http = new(handler ?? new SocketsHttpHandler()) { Timeout = TimeSpan.FromMinutes(30), DefaultRequestHeaders = { { "User-Agent", "Faceplate" } } };
    readonly SemaphoreSlim _gate = new(1); string? _file; Offer? _offer;
    sealed record Offer(Version Version, string Url, string Digest, long Size, string Notes);
    public event Action? Changed;
    public UpdateView View { get; private set; } = new("idle", current.ToString(3), null, null, 0, null, installed);
    void Show(string state, double progress = 0, string? problem = null) { View = new(state, current.ToString(3), _offer?.Version.ToString(3), _offer?.Notes, progress, problem, installed); Changed?.Invoke(); }

    /// <summary>Looks for a newer version and, with <paramref name="fetch"/>, downloads it too.</summary>
    public async Task Check(bool fetch, CancellationToken stop)
    {
        if (!await _gate.WaitAsync(0, stop)) return;
        try
        {
            if (View.State == "ready" && File.Exists(_file)) return;
            Show("checking");
            using (var q = new HttpRequestMessage(HttpMethod.Get, $"https://api.github.com/repos/{Project}/releases/latest"))
            {
                q.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json")); using var quick = CancellationTokenSource.CreateLinkedTokenSource(stop); quick.CancelAfter(20000);
                using var r = await _http.SendAsync(q, quick.Token); if (r.StatusCode == HttpStatusCode.NotFound) { _offer = null; Show("current"); return; }
                r.EnsureSuccessStatusCode(); using var d = JsonDocument.Parse(await r.Content.ReadAsStringAsync(quick.Token)); _offer = Read(d.RootElement);
            }
            if (_offer is null || _offer.Version <= current) { _offer = null; Show("current"); return; }
            if (!fetch || !installed) { Show("available"); return; }
            await Fetch(_offer, stop); Show("ready");
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested) { }
        catch (Exception e) when (e is HttpRequestException or IOException or JsonException or OperationCanceledException or UnauthorizedAccessException or InvalidDataException or KeyNotFoundException or InvalidOperationException) { Store.Log($"Update: {e.Message}"); Show("failed", 0, e is InvalidDataException ? e.Message : "Could not reach the update server."); }
        finally { _gate.Release(); }
    }
    static Offer? Read(JsonElement r)
    {
        if (!Version.TryParse(r.GetProperty("tag_name").GetString()?.TrimStart('v'), out var v)) return null;
        foreach (var a in r.GetProperty("assets").EnumerateArray())
            if (a.GetProperty("name").GetString() == Setup && a.TryGetProperty("digest", out var d) && d.GetString() is { } hash && hash.StartsWith("sha256:") && a.GetProperty("browser_download_url").GetString() is { } url && url.StartsWith($"https://github.com/{Project}/"))
                return new(new(v.Major, v.Minor, Math.Max(0, v.Build)), url, hash[7..], a.GetProperty("size").GetInt64(), r.TryGetProperty("body", out var b) ? b.GetString() ?? "" : "");
        return null;
    }
    async Task Fetch(Offer o, CancellationToken stop)
    {
        Directory.CreateDirectory(folder); var file = Path.Combine(folder, $"Faceplate-{o.Version.ToString(3)}.exe"); foreach (var old in Directory.GetFiles(folder)) if (old != file) File.Delete(old);
        if (File.Exists(file) && await Matches(file, o, stop)) { _file = file; return; }
        Show("downloading"); var part = file + ".part";
        using (var r = await _http.GetAsync(o.Url, HttpCompletionOption.ResponseHeadersRead, stop))
        {
            r.EnsureSuccessStatusCode(); await using var from = await r.Content.ReadAsStreamAsync(stop); await using var to = File.Create(part); var buffer = new byte[81920]; long done = 0; var shown = 0; int n;
            while ((n = await from.ReadAsync(buffer, stop)) > 0) { await to.WriteAsync(buffer.AsMemory(0, n), stop); done += n; if (done > o.Size) break; var now = (int)(done * 50 / o.Size); if (now != shown) { shown = now; Show("downloading", (double)done / o.Size); } }
        }
        if (!await Matches(part, o, stop)) { File.Delete(part); throw new InvalidDataException("The download was damaged. Try again."); }
        File.Move(part, file, true); _file = file;
    }
    static async Task<bool> Matches(string file, Offer o, CancellationToken stop) { await using var s = File.OpenRead(file); return s.Length == o.Size && Convert.ToHexString(await SHA256.HashDataAsync(s, stop)).Equals(o.Digest, StringComparison.OrdinalIgnoreCase); }

    /// <summary>Starts the installer, which waits for this copy to close. Call right before closing. Somebody waiting for the new version sees its progress.</summary>
    public bool Install(bool reopen)
    {
        if (View.State != "ready" || _file is null || !installed) return false;
        try { using var p = Process.Start(new ProcessStartInfo(_file, $"/{(reopen ? "SILENT" : "VERYSILENT")} /SUPPRESSMSGBOXES /NORESTART /REOPEN={(reopen ? 1 : 0)}") { UseShellExecute = false, WorkingDirectory = folder }); return p != null; }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException) { Store.Log($"Update: {e.Message}"); return false; }
    }
}
