using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Windows.Media.Control;

namespace Faceplate.App;

public sealed record StreamNow(bool Playing, string Title, string Artist, string Album, string Art, double Position, double Duration, string From);

/// <summary>A music service with a web player and a Windows app. Apps are recognised by the start or a part of their Windows id.</summary>
sealed record StreamSite(string Key, string Name, string Home, string[] AppIds, string[] Processes, string[] Links)
{
    public static readonly StreamSite Spotify = new("spotify", "Spotify", "https://open.spotify.com", ["spotify"], ["Spotify"], ["spotify:"]);
    public static readonly StreamSite Apple = new("apple", "Apple Music", "https://music.apple.com", ["applemusic", "itunes"], ["AppleMusic", "iTunes"], ["music:", "musics:", "itms:", "itmss:"]);
}

/// <summary>
/// A service's own web player in a tab, plus its desktop app when that is what is playing. Uses no developer key:
/// the page is the service's, signed in by the user, and the desktop app is reached through Windows' media controls.
/// UI thread only, except where noted.
/// </summary>
sealed class Streaming : IDisposable
{
    // Runs in the service's page. Sound goes to the output Faceplate chose, so it can be picked up there.
    const string Common = """
        (() => { // The site holds the microphone permission while its sound goes to another output (see Route), so no page or frame gets to use it.
          const no = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); if (window.MediaDevices) MediaDevices.prototype.getUserMedia = no;
          Navigator.prototype.webkitGetUserMedia = (_, __, f) => f?.(new DOMException('Permission denied', 'NotAllowedError')); delete window.webkitSpeechRecognition; delete window.SpeechRecognition;
          if (window.__faceplate || top !== window) return; const s = navigator.mediaSession, keys = {}; let pos = null, was = false, seen = 0, sink = '', moved = []; const heard = new Set(), players = new Set(), mixers = new Set(), mixed = new WeakSet(), asleep = new WeakSet(), play = HTMLMediaElement.prototype.play;
          // Plays through the output Faceplate chose, so it can be picked up there. Never waits long: a page's player must not hang on this.
          const soon = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]), mute = p => !!p.srcObject && !p.srcObject.getAudioTracks?.().length; // drawings that only look like a player
          HTMLMediaElement.prototype.play = function () { if (mute(this)) return play.call(this); heard.delete(this); heard.add(this); if (heard.size > 30) heard.delete([...heard].find(p => p.paused)); const own = !mixed.has(this), wait = () => new Promise(r => { moved.push(r); setTimeout(r, 1500); }); if (own) players.add(this);
            return (own ? this.sinkId === sink : !open().some(left)) ? play.call(this) : (own ? soon(this.setSinkId(sink).catch(wait), 2000) : wait()).then(() => play.call(this)); };
          // A page can play through a mixer of its own, as Spotify does for its equalizer. Then the mixer's output counts and the player's does not.
          const Mixer = window.AudioContext, feed = Mixer.prototype.createMediaElementSource, Source = window.MediaElementAudioSourceNode, mix = e => { mixed.add(e); players.delete(e); };
          window.AudioContext = class AudioContext extends Mixer { constructor(o) { super(o); mixers.add(this); }
            suspend() { asleep.add(this); return super.suspend(); } resume() { asleep.delete(this); return super.resume(); } };
          // Changing a mixer's output can leave it paused.
          const move = async p => { if (p.sinkId === sink) return; tries.set(p, (tries.get(p) ?? 0) + 1); await p.setSinkId(sink); if (mixers.has(p) && !asleep.has(p)) await p.resume(); };
          const tries = new WeakMap(), left = p => !!sink && p.sinkId !== sink && (tries.get(p) ?? 0) < 3;
          const all = () => [...players].filter(p => !mute(p) || !players.delete(p)).concat(open()), sounds = p => p.tagName ? !p.paused && !p.muted && p.volume > 0 && !p.error : p.state === 'running';
          Mixer.prototype.createMediaElementSource = function (e) { const n = feed.call(this, e); mix(e); return n; };
          window.MediaElementAudioSourceNode = class MediaElementAudioSourceNode extends Source { constructor(c, o) { super(c, o); mix(o.mediaElement); } };
          const open = () => [...mixers].filter(c => c.state !== 'closed' || !mixers.delete(c));
          const set = s.setActionHandler.bind(s), state = s.setPositionState.bind(s);
          s.setActionHandler = (a, f) => { keys[a] = f; return set(a, f); };
          s.setPositionState = p => { pos = p && p.duration ? { ...p, at: performance.now() } : null; return state(p); };
          window.__faceplate = {
            async route(name) { try { const id = name ? (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === 'audiooutput' && d.label.startsWith(name))?.deviceId : ''; if (id == null) return false;
              if (sink !== id) all().forEach(p => tries.delete(p)); sink = id; await Promise.all(all().map(p => soon(move(p).catch(() => {}), 1200))); moved.splice(0).forEach(f => f()); return !id || this.parked(); } catch { return false; } },
            // The player the song comes from: the longest one running, or else the last one that ran. Clips that loop under a cover are short and muted.
            song() { const a = [...heard].filter(p => !p.error && p.duration > 0 && (!p.muted || p.duration > 60)), on = a.filter(p => !p.paused && !p.ended).sort((x, y) => y.duration - x.duration); return on[0] ?? a.at(-1); },
            // Everything that can be heard goes where it should.
            left() { return all().some(left); },
            parked() { const a = all(); return !!sink && a.every(p => p.sinkId === sink || !sounds(p)); },
            look() { return all().map(p => `${p.tagName ?? 'mixer'} ${p.state ?? (p.error ? 'error' : p.paused ? 'paused' : p.muted ? 'muted' : 'playing')} ${p.sinkId === sink ? 'there' : 'not there'}`).join(', '); } };
          //BODY
        })();
        """;
    // Remembers the handlers the player gives the browser for media keys, so our buttons can press the same ones.
    const string SpotifyPage = """
          Object.assign(window.__faceplate, {
            // The page names the song for the media keys, but does not say there whether it plays or how far it is. Its player knows both.
            now() { const m = s.metadata; if (!m || !m.title) return null; const p = this.song(), playing = s.playbackState === 'playing' || s.playbackState === 'none' && !!p && !p.paused && !p.ended, art = [...(m.artwork ?? [])].at(-1)?.src ?? '';
              // Hold the clock where it was if the page pauses or resumes without reporting its position.
              if (pos && playing !== was) { if (was && pos.at < seen) pos.position += (performance.now() - pos.at) / 1000 * (pos.playbackRate || 1); pos.at = performance.now(); } was = playing; seen = performance.now();
              return { playing, title: m.title, artist: m.artist, album: m.album, art, position: pos ? pos.position + (playing ? (performance.now() - pos.at) / 1000 * (pos.playbackRate || 1) : 0) : p?.currentTime ?? 0, duration: pos ? pos.duration : p && isFinite(p.duration) ? p.duration : 0, from: 'web' }; },
            press(a, x) { if (keys[a]) { keys[a]({ action: a, ...x }); return true; } return false; } });
        """;
    // Apple's page carries its public player object, MusicKit, which reports whole seconds; the audio element knows the time more finely.
    const string ApplePage = """
          const kit = () => { try { return window.MusicKit?.getInstance(); } catch { return null; } };
          Object.assign(window.__faceplate, {
            now() { const m = kit(), n = m?.nowPlayingItem; if (!n || !n.title) return null; const at = m.currentPlaybackTime || 0, el = [...players].find(p => !p.paused && Math.abs(p.currentTime - at) < 1.6) ?? [...players].find(p => p.paused && Math.abs(p.currentTime - at) < 1.6);
              return { playing: !!m.isPlaying, title: n.title, artist: n.artistName ?? '', album: n.albumName ?? '', art: (n.artworkURL ?? '').replace('{w}', 600).replace('{h}', 600).replace('{f}', 'jpg'), position: el ? el.currentTime : at, duration: m.currentPlaybackDuration || 0, from: 'web' }; },
            press(a, x) { const m = kit(); if (!m) return false; const f = { play: () => m.play(), pause: () => m.pause(), nexttrack: () => m.skipToNextItem(), previoustrack: () => m.skipToPreviousItem(), seekto: () => m.seekToTime(x.seekTime) }[a]; Promise.resolve(f?.()).catch(() => {}); return !!f; } });
        """;
    string Hook => Common.Replace("//BODY", _site.Key == "apple" ? ApplePage : SpotifyPage);
    readonly StreamSite _site; public string Key => _site.Key; public string Name => _site.Name; public bool WasPlaying;
    readonly Control _parent; readonly System.Windows.Forms.Timer _poll = new() { Interval = 500 };
    WebView2? _web; Task? _opening; GlobalSystemMediaTransportControlsSessionManager? _windows; bool _busy; string _artKey = ""; string _art = ""; Rectangle _bounds; bool _show; long _at; ProcessAudio? _audio; int _webPid;
    public StreamNow? Now { get; private set; }
    public event Action? Changed;
    public bool Opened => _web != null;
    /// <summary>Safe on any thread.</summary>
    public ProcessAudio? Audio => Volatile.Read(ref _audio);
    public double Position => Now is { } n ? Math.Min(n.Duration > 0 ? n.Duration : double.MaxValue, n.Position + (n.Playing ? Stopwatch.GetElapsedTime(_at).TotalSeconds : 0)) : 0;

    public Streaming(Control parent, StreamSite site)
    {
        _parent = parent; _site = site; _poll.Tick += async (_, _) => { if (_busy) return; _busy = true; try { await Poll(); } catch (Exception e) { Store.Log($"{Name}: {e.Message}"); } finally { _busy = false; } };
        _poll.Start();
    }

    public void Place(Rectangle r, bool show) { _bounds = r; _show = show && r.Width > 50 && r.Height > 50; if (_web is null) return; if (_show) { _web.Bounds = r; _web.BringToFront(); } _web.Visible = _show; }
    public Task Open(CoreWebView2Environment env) => _opening ??= OpenCore(env);
    async Task OpenCore(CoreWebView2Environment env)
    {
        var w = new WebView2 { Visible = false, Bounds = _bounds, DefaultBackgroundColor = Color.FromArgb(18, 18, 18), ZoomFactor = .8 }; _parent.Controls.Add(w);
        try
        {
            var o = env.CreateCoreWebView2ControllerOptions(); o.ProfileName = _site.Key; await w.EnsureCoreWebView2Async(env, o);
            var v = w.CoreWebView2; v.Settings.IsWebMessageEnabled = v.Settings.AreHostObjectsAllowed = v.Settings.AreDevToolsEnabled = v.Settings.IsStatusBarEnabled = false;
            v.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith("https://")) e.Cancel = true; };
            v.LaunchingExternalUriScheme += (_, e) => e.Cancel = !_site.Links.Any(l => e.Uri.StartsWith(l));
            v.PermissionRequested += (_, e) => { if (e.PermissionKind is CoreWebView2PermissionKind.Microphone or CoreWebView2PermissionKind.Camera or CoreWebView2PermissionKind.Geolocation) e.State = CoreWebView2PermissionState.Deny; };
            await v.AddScriptToExecuteOnDocumentCreatedAsync(Hook); await v.Profile.SetPermissionStateAsync(CoreWebView2PermissionKind.Microphone, _site.Home, CoreWebView2PermissionState.Deny); _webPid = (int)v.BrowserProcessId; v.Navigate(_site.Home + "/"); _web = w; Place(_bounds, _show);
        }
        catch { _parent.Controls.Remove(w); w.Dispose(); _opening = null; throw; }
    }
    public void Back() { if (_web?.CoreWebView2 is { CanGoBack: true } v) v.GoBack(); }
    public void Forward() { if (_web?.CoreWebView2 is { CanGoForward: true } v) v.GoForward(); }

    async Task<GlobalSystemMediaTransportControlsSession?> App()
    {
#if DEBUG
        if (Environment.GetEnvironmentVariable("FACEPLATE_NO_APPS") != null) return null; // a test copy must not touch what the user is playing
#endif
        _windows ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        return _windows.GetSessions().FirstOrDefault(s => _site.AppIds.Any(id => s.SourceAppUserModelId.Contains(id, StringComparison.OrdinalIgnoreCase)));
    }
    async Task Poll()
    {
        StreamNow? web = null, app = null;
        if (_park is { } park && _web?.CoreWebView2 is { } w) { var at = await w.ExecuteScriptAsync("window.__faceplate ? +__faceplate.parked() + 2 * __faceplate.left() : 0"); _webParked = at == "1" || await Route(park.Name); } // 1 is all there, with nothing left to try
        if (_web?.CoreWebView2 is { } v) { var json = await v.ExecuteScriptAsync("window.__faceplate?.now() ?? null"); if (json is not (null or "null" or "")) web = JsonSerializer.Deserialize<StreamNow>(json, Store.Json); }
        if (web is not { Playing: true } && await App() is { } s)
        {
            var i = await s.TryGetMediaPropertiesAsync(); var t = s.GetTimelineProperties(); var on = s.GetPlaybackInfo().PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            if (!string.IsNullOrEmpty(i.Title))
            {
                if (_artKey != i.Title + i.Artist) { _art = await SaveArt(i); if (_art != "") _artKey = i.Title + i.Artist; }
                var pos = t.Position.TotalSeconds + (on && t.LastUpdatedTime.Year > 2000 ? Math.Clamp((DateTimeOffset.Now - t.LastUpdatedTime).TotalSeconds, 0, 3600) : 0);
                var (artist, album) = Split(i.Artist, i.AlbumTitle); app = new(on, i.Title, artist, album, _art, pos, t.EndTime.TotalSeconds, "app");
            }
        }
        _appParked = app is { Playing: true } ? _park is { } cable && await Task.Run(() => AppIsOn(cable.Id, _site.Processes)) : _appParked && app != null;
        var was = Now; Now = web is { Playing: true } ? web : app is { Playing: true } ? app : web ?? app; _at = Stopwatch.GetTimestamp(); Listen();
        if (was is null != Now is null || was is { } a && Now is { } b && (a with { Position = 0 } != b with { Position = 0 } || Math.Abs(b.Position - a.Position) > 2.5)) Changed?.Invoke();
    }
    /// <summary>The Apple Music app puts "Artist — Album" in the artist field and leaves the album empty.</summary>
    internal static (string Artist, string Album) Split(string artist, string album) => album == "" && artist.IndexOf(" — ", StringComparison.Ordinal) is > 0 and var at ? (artist[..at], artist[(at + 3)..]) : (artist, album);
    static async Task<string> SaveArt(GlobalSystemMediaTransportControlsSessionMediaProperties i)
    {
        if (i.Thumbnail is null) return "";
        using var r = await i.Thumbnail.OpenReadAsync(); using var m = new MemoryStream(); await r.AsStreamForRead().CopyToAsync(m); if (m.Length is 0 or > 5_000_000) return "";
        var name = Convert.ToHexString(SHA256.HashData(m.GetBuffer().AsSpan(0, (int)m.Length)))[..20]; var path = Path.Combine(Store.CacheDir("spotify"), name + ".jpg");
        if (!File.Exists(path)) { foreach (var old in new DirectoryInfo(Store.CacheDir("spotify")).GetFiles().OrderByDescending(f => f.LastWriteTime).Skip(40)) old.Delete(); await File.WriteAllBytesAsync(path, m.ToArray()); }
        return $"https://media.faceplate/spotify/{name}";
    }
    // ---- Playing on through Direct ----
    /// <summary>The unused output that the service plays into when Faceplate passes its sound on.</summary>
    public sealed record Park(string Id, string Name, int Rate);
    Park? _park; bool _webParked, _appParked; readonly SemaphoreSlim _routing = new(1, 1);
    /// <summary>Null leaves it on the normal output.</summary>
    public async Task ParkOn(Park? park)
    {
        if (_park?.Id != park?.Id || _park?.Rate != park?.Rate) { _park = park; _webParked = false; _audio?.Dispose(); Volatile.Write(ref _audio, null); if (park is null) await Route(""); }
    }
    /// <summary>What is playing now is going to the parking output, so it is ours to play.</summary>
    public bool Parked => _park != null && Now is { } n && (n.From == "web" ? _webParked : _appParked);
    /// <summary>What the page plays through, for the log when something goes wrong.</summary>
    public async Task<string> Look() => _web?.CoreWebView2 is { } v ? await v.ExecuteScriptAsync("window.__faceplate?.look() ?? null") : "closed";
    async Task<bool> Route(string name)
    {
        // One at a time and none left out: the call that brings the sound back must never be lost. One that is out of date by its turn does nothing.
        await _routing.WaitAsync();
        try
        {
            if (_web?.CoreWebView2 is not { } v || name != (_park?.Name ?? "")) return false;
            // Browsers let a page name an output, and keep a mixer running on it, only while the page may use the microphone. So that is allowed for as long
            // as the sound goes elsewhere. The hook above keeps every page from opening the microphone.
            await v.Profile.SetPermissionStateAsync(CoreWebView2PermissionKind.Microphone, _site.Home, name != "" ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny);
            var r = await v.CallDevToolsProtocolMethodAsync("Runtime.evaluate", JsonSerializer.Serialize(new { expression = $"window.__faceplate?.route({JsonSerializer.Serialize(name)}) ?? false", awaitPromise = true, returnByValue = true }));
            return r.Contains("\"value\":true");
        }
        finally { _routing.Release(); }
    }
    /// <summary>Safe on any thread.</summary>
    public bool AppPlaysInto(string device)
    {
#if DEBUG
        if (Environment.GetEnvironmentVariable("FACEPLATE_NO_APPS") != null) return false;
#endif
        return AppIsOn(device, _site.Processes);
    }
    /// <summary>Whether the app has sound open on that output.</summary>
    static bool AppIsOn(string device, string[] processes)
    {
        using var all = new NAudio.CoreAudioApi.MMDeviceEnumerator(); using var d = all.GetDevice(device); var s = d.AudioSessionManager.Sessions; var ids = processes.SelectMany(Process.GetProcessesByName).Select(p => { using (p) return p.Id; }).ToHashSet();
        for (var i = 0; i < s.Count; i++) using (var x = s[i]) if (x.State == NAudio.CoreAudioApi.Interfaces.AudioSessionState.AudioSessionStateActive && ids.Contains((int)x.GetProcessID)) return true;
        return false;
    }

    void Listen()
    {
        // With a parking output, keep listening between songs, so the first moment of the next one is not lost.
        var pid = _park is null && Now is not { Playing: true } ? 0 : (Now?.From ?? (_web != null ? "web" : "app")) == "web" ? _webPid : _site.Processes.Select(Root).FirstOrDefault(p => p > 0);
        if (pid == (_audio?.Pid ?? 0)) return;
        _audio?.Dispose(); Volatile.Write(ref _audio, pid > 0 ? new ProcessAudio(pid, _park?.Rate ?? 48000, Name) : null);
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
