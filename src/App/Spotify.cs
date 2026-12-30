using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Windows.Media.Control;

namespace Faceplate.App;

public sealed record SpotifyNow(bool Playing, string Title, string Artist, string Album, string Art, double Position, double Duration, string From);

/// <summary>
/// Spotify's own web player in a tab, plus the desktop app when that is what is playing. Uses no developer key:
/// the page is Spotify's, signed in by the user, and the desktop app is reached through Windows' media controls.
/// UI thread only, except where noted.
/// </summary>
sealed class Spotify : IDisposable
{
    // Remembers the handlers the player gives the browser for media keys, so our buttons can press the same ones.
    const string Hook = """
        (() => { if (window.__faceplate || top !== window) return; const s = navigator.mediaSession, keys = {}; let pos = null, was = false, seen = 0, sink = '', moved = []; const players = new Set(), play = HTMLMediaElement.prototype.play;
          // Plays through the output Faceplate chose, so it can be picked up there.
          HTMLMediaElement.prototype.play = function () { players.add(this); return this.sinkId === sink ? play.call(this) : this.setSinkId(sink).catch(() => new Promise(r => { moved.push(r); setTimeout(r, 1500); })).then(() => play.call(this)); };
          const set = s.setActionHandler.bind(s), state = s.setPositionState.bind(s);
          s.setActionHandler = (a, f) => { keys[a] = f; return set(a, f); };
          s.setPositionState = p => { pos = p && p.duration ? { ...p, at: performance.now() } : null; return state(p); };
          const text = id => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '', secs = t => t.replace('-', '').split(':').reduce((a, b) => a * 60 + +b, 0) || 0;
          window.__faceplate = {
            async route(name) { try { const id = name ? (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === 'audiooutput' && d.label.startsWith(name))?.deviceId : ''; if (id == null) return false;
              sink = id; for (const p of players) await p.setSinkId(sink); moved.splice(0).forEach(f => f()); return true; } catch { return false; } },
            parked() { return !!sink && [...players].every(p => p.sinkId === sink); },
            now() { const m = s.metadata; if (!m || !m.title) return null; const playing = s.playbackState === 'playing', art = [...(m.artwork ?? [])].at(-1)?.src ?? '';
              // Hold the clock where it was if the page pauses or resumes without reporting its position.
              if (pos && playing !== was) { if (was && pos.at < seen) pos.position += (performance.now() - pos.at) / 1000 * (pos.playbackRate || 1); pos.at = performance.now(); } was = playing; seen = performance.now();
              return { playing, title: m.title, artist: m.artist, album: m.album, art, position: pos ? pos.position + (playing ? (performance.now() - pos.at) / 1000 * (pos.playbackRate || 1) : 0) : secs(text('playback-position')), duration: pos ? pos.duration : secs(text('playback-duration')), from: 'web' }; },
            press(a, x) { if (keys[a]) { keys[a]({ action: a, ...x }); return true; } return false; } }; })();
        """;
    readonly Control _parent; readonly System.Windows.Forms.Timer _poll = new() { Interval = 500 };
    WebView2? _web; Task? _opening; GlobalSystemMediaTransportControlsSessionManager? _windows; bool _busy; string _artKey = ""; string _art = ""; Rectangle _bounds; bool _show; long _at; ProcessAudio? _audio; int _webPid;
    public SpotifyNow? Now { get; private set; }
    public event Action? Changed;
    public bool Opened => _web != null;
    /// <summary>Safe on any thread.</summary>
    public ProcessAudio? Audio => Volatile.Read(ref _audio);
    public double Position => Now is { } n ? Math.Min(n.Duration > 0 ? n.Duration : double.MaxValue, n.Position + (n.Playing ? Stopwatch.GetElapsedTime(_at).TotalSeconds : 0)) : 0;

    public Spotify(Control parent)
    {
        _parent = parent; _poll.Tick += async (_, _) => { if (_busy) return; _busy = true; try { await Poll(); } catch (Exception e) { Store.Log($"Spotify: {e.Message}"); } finally { _busy = false; } };
        _poll.Start();
    }

    public void Place(Rectangle r, bool show) { _bounds = r; _show = show && r.Width > 50 && r.Height > 50; if (_web is null) return; if (_show) { _web.Bounds = r; _web.BringToFront(); } _web.Visible = _show; }
    public Task Open(CoreWebView2Environment env) => _opening ??= OpenCore(env);
    async Task OpenCore(CoreWebView2Environment env)
    {
        var w = new WebView2 { Visible = false, Bounds = _bounds, DefaultBackgroundColor = Color.FromArgb(18, 18, 18), ZoomFactor = .8 }; _parent.Controls.Add(w);
        try
        {
            var o = env.CreateCoreWebView2ControllerOptions(); o.ProfileName = "spotify"; await w.EnsureCoreWebView2Async(env, o);
            var v = w.CoreWebView2; v.Settings.IsWebMessageEnabled = v.Settings.AreHostObjectsAllowed = v.Settings.AreDevToolsEnabled = v.Settings.IsStatusBarEnabled = false;
            v.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith("https://")) e.Cancel = true; };
            v.LaunchingExternalUriScheme += (_, e) => e.Cancel = !e.Uri.StartsWith("spotify:");
            v.PermissionRequested += (_, e) => { if (e.PermissionKind is CoreWebView2PermissionKind.Microphone or CoreWebView2PermissionKind.Camera or CoreWebView2PermissionKind.Geolocation) e.State = CoreWebView2PermissionState.Deny; };
            await v.AddScriptToExecuteOnDocumentCreatedAsync(Hook); _webPid = (int)v.BrowserProcessId; v.Navigate("https://open.spotify.com/"); _web = w; Place(_bounds, _show);
        }
        catch { _parent.Controls.Remove(w); w.Dispose(); _opening = null; throw; }
    }
    public void Back() { if (_web?.CoreWebView2 is { CanGoBack: true } v) v.GoBack(); }
    public void Forward() { if (_web?.CoreWebView2 is { CanGoForward: true } v) v.GoForward(); }

    async Task<GlobalSystemMediaTransportControlsSession?> App()
    {
        _windows ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        return _windows.GetSessions().FirstOrDefault(s => s.SourceAppUserModelId.Contains("spotify", StringComparison.OrdinalIgnoreCase));
    }
    async Task Poll()
    {
        SpotifyNow? web = null, app = null;
        if (_park is { } park && _web?.CoreWebView2 is { } w) { _webParked = await w.ExecuteScriptAsync("window.__faceplate?.parked() ?? false") == "true"; if (!_webParked) _webParked = await Route(park.Name); }
        if (_web?.CoreWebView2 is { } v) { var json = await v.ExecuteScriptAsync("window.__faceplate?.now() ?? null"); if (json is not (null or "null" or "")) web = JsonSerializer.Deserialize<SpotifyNow>(json, Store.Json); }
        if (web is not { Playing: true } && await App() is { } s)
        {
            var i = await s.TryGetMediaPropertiesAsync(); var t = s.GetTimelineProperties(); var on = s.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            if (!string.IsNullOrEmpty(i.Title))
            {
                if (_artKey != i.Title + i.Artist) { _art = await SaveArt(i); if (_art != "") _artKey = i.Title + i.Artist; }
                var pos = t.Position.TotalSeconds + (on && t.LastUpdatedTime.Year > 2000 ? Math.Clamp((DateTimeOffset.Now - t.LastUpdatedTime).TotalSeconds, 0, 3600) : 0);
                app = new(on, i.Title, i.Artist, i.AlbumTitle, _art, pos, t.EndTime.TotalSeconds, "app");
            }
        }
        _appParked = app is { Playing: true } ? _park is { } cable && await Task.Run(() => AppIsOn(cable.Id)) : _appParked && app != null;
        var was = Now; Now = web is { Playing: true } ? web : app is { Playing: true } ? app : web ?? app; _at = Stopwatch.GetTimestamp(); Listen();
        if (was is null != Now is null || was is { } a && Now is { } b && (a with { Position = 0 } != b with { Position = 0 } || Math.Abs(b.Position - a.Position) > 2.5)) Changed?.Invoke();
    }
    static async Task<string> SaveArt(GlobalSystemMediaTransportControlsSessionMediaProperties i)
    {
        if (i.Thumbnail is null) return "";
        using var r = await i.Thumbnail.OpenReadAsync(); using var m = new MemoryStream(); await r.AsStreamForRead().CopyToAsync(m); if (m.Length is 0 or > 5_000_000) return "";
        var name = Convert.ToHexString(SHA256.HashData(m.GetBuffer().AsSpan(0, (int)m.Length)))[..20]; var path = Path.Combine(Store.CacheDir("spotify"), name + ".jpg");
        if (!File.Exists(path)) { foreach (var old in new DirectoryInfo(Store.CacheDir("spotify")).GetFiles().OrderByDescending(f => f.LastWriteTime).Skip(40)) old.Delete(); await File.WriteAllBytesAsync(path, m.ToArray()); }
        return $"https://media.faceplate/spotify/{name}";
    }
    // ---- Playing on through Direct ----
    /// <summary>The unused output that Spotify plays into when Faceplate passes its sound on.</summary>
    public sealed record Park(string Id, string Name, int Rate);
    Park? _park; bool _webParked, _appParked, _asking;
    /// <summary>Null leaves Spotify on the normal output.</summary>
    public async Task ParkOn(Park? park)
    {
        if (_park?.Id != park?.Id || _park?.Rate != park?.Rate) { _park = park; _webParked = false; _audio?.Dispose(); Volatile.Write(ref _audio, null); if (park is null) await Route(""); }
    }
    /// <summary>What is playing now is going to the parking output, so it is ours to play.</summary>
    public bool Parked => _park != null && Now is { } n && (n.From == "web" ? _webParked : _appParked);
    async Task<bool> Route(string name)
    {
        if (_web?.CoreWebView2 is not { } v || _asking) return false;
        _asking = true;
        try
        {
            // Browsers only tell a page the names of outputs while it may use the microphone, so that is allowed for the moment of the question.
            // Nothing opens the microphone, and the permission is taken back at once.
            if (name != "") await v.Profile.SetPermissionStateAsync(CoreWebView2PermissionKind.Microphone, "https://open.spotify.com", CoreWebView2PermissionState.Allow);
            var r = await v.CallDevToolsProtocolMethodAsync("Runtime.evaluate", JsonSerializer.Serialize(new { expression = $"window.__faceplate?.route({JsonSerializer.Serialize(name)}) ?? false", awaitPromise = true, returnByValue = true }));
            return r.Contains("\"value\":true");
        }
        finally { if (name != "") await v.Profile.SetPermissionStateAsync(CoreWebView2PermissionKind.Microphone, "https://open.spotify.com", CoreWebView2PermissionState.Deny); _asking = false; }
    }
    /// <summary>Whether the Spotify app has sound open on the parking output.</summary>
    static bool AppIsOn(string device)
    {
        using var all = new NAudio.CoreAudioApi.MMDeviceEnumerator(); using var d = all.GetDevice(device); var s = d.AudioSessionManager.Sessions; var ids = Process.GetProcessesByName("Spotify").Select(p => { using (p) return p.Id; }).ToHashSet();
        for (var i = 0; i < s.Count; i++) using (var x = s[i]) if (x.State == NAudio.CoreAudioApi.Interfaces.AudioSessionState.AudioSessionStateActive && ids.Contains((int)x.GetProcessID)) return true;
        return false;
    }

    void Listen()
    {
        // With a parking output, keep listening between songs, so the first moment of the next one is not lost.
        var pid = _park is null && Now is not { Playing: true } ? 0 : (Now?.From ?? (_web != null ? "web" : "app")) == "web" ? _webPid : Root("Spotify");
        if (pid == (_audio?.Pid ?? 0)) return;
        _audio?.Dispose(); Volatile.Write(ref _audio, pid > 0 ? new ProcessAudio(pid, _park?.Rate ?? 48000) : null);
    }
    static int Root(string name)
    {
        var all = Process.GetProcessesByName(name);
        try { return all.OrderBy(p => { try { return p.StartTime; } catch (Exception) { return DateTime.MaxValue; } }).FirstOrDefault()?.Id ?? 0; } finally { foreach (var p in all) p.Dispose(); }
    }

    public async Task Press(string action, double at = 0)
    {
        if (Now is not { } n) return;
        if (n.From == "web" && _web?.CoreWebView2 is { } v)
        {
            var a = action switch { "toggle" => n.Playing ? "pause" : "play", "pause" => "pause", "next" => "nexttrack", "prev" => "previoustrack", _ => "seekto" };
            await v.ExecuteScriptAsync($"window.__faceplate?.press('{a}', {{ seekTime: {at.ToString(System.Globalization.CultureInfo.InvariantCulture)} }})");
        }
        else if (await App() is { } s)
            _ = action switch { "toggle" => await s.TryTogglePlayPauseAsync(), "pause" => await s.TryPauseAsync(), "next" => await s.TrySkipNextAsync(), "prev" => await s.TrySkipPreviousAsync(), _ => await s.TryChangePlaybackPositionAsync((long)(at * 1e7)) };
    }
    public void Dispose() { _poll.Dispose(); _audio?.Dispose(); _web?.Dispose(); }
}
