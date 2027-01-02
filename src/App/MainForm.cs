using System.Runtime.InteropServices;
using System.Text.Json;
using Faceplate.Engine;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Windows.Media;

namespace Faceplate.App;

sealed class SettingsFile { public bool RecordHistory { get; set; } = true; public bool PauseMixes { get; set; } public string? Through { get; set; } /* the output services are sent through for Direct; null picks one */ public EngineSettings? Engine { get; set; } public JsonElement? Prefs { get; set; } public int[]? Bounds { get; set; } public bool Maximized { get; set; } public int[]? MiniAt { get; set; } }
sealed class SavedPlaylist { public string Id { get; set; } = ""; public string Name { get; set; } = ""; public List<string> Paths { get; set; } = []; }
sealed class PlaylistFile { public List<SavedPlaylist> Playlists { get; set; } = []; }

sealed partial class MainForm : Form
{
    readonly WebView2 _web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(0x23, 0x28, 0x2f) };
    readonly SettingsFile _settings = Store.Load<SettingsFile>("settings.json");
    readonly PlaylistFile _lists = Store.Load<PlaylistFile>("playlists.json");
    readonly Library _library = new(); readonly PlayerEngine _engine; readonly PlayQueue _queue; readonly AudioFiles _files = new();
    readonly System.Windows.Forms.Timer _tick = new() { Interval = 250 };
    readonly List<FileSystemWatcher> _watchers = []; readonly System.Windows.Forms.Timer _rescan = new() { Interval = 3000 };
    readonly Updates _updates = new(Store.CacheDir("update"), Updates.Mine, Updates.IsInstalled); readonly System.Windows.Forms.Timer _lookAgain = new() { Interval = 4 * 3600 * 1000 }; bool _reopen;
    readonly SemaphoreSlim _waveGate = new(2); CancellationTokenSource _closing = new();
    EngineSettings _cfg; VisualFeed? _feed; MediaKeys? _keys; string[] _args; bool _loaded, _mini, _full, _scanning, _scanAgain; Rectangle _normal; bool _wasMax; string _lastStatus = "";
    int _saveIn;
    readonly Listening _history = new(Path.Combine(Store.Data, "listening.jsonl"));
    readonly MixLibrary _mixes;
    StreamNow? _lastListen;
    bool _gaming;
    readonly Career _career = new();
    readonly Lyrics _lyrics = new(); readonly SpotifyApi _spotifyApi = new(); readonly Voice _voice; readonly Chart _chart; readonly GameSound _sound; readonly NoteMaker _notes = new(Path.Combine(AppContext.BaseDirectory, "notes"), Path.Combine(Store.Cache, "notes"), solos: new(Path.Combine(AppContext.BaseDirectory, "models"))); readonly Streaming[] _streams; Streaming _stream; bool _streamActive, _localWas; CancellationTokenSource? _voiceFor; CoreWebView2Environment? _env; Desk? _desk; readonly Discord _discord = new();

    public MainForm(string[] args)
    {
        _args = args;
        _history.WriteFailed += () => Toast("Could not save listening history. Check the available disk space.", true);
        _mixes = new(Path.Combine(Store.Cache, "mixes-v1.jsonl"), _closing.Token);
        _mixes.Pause(_settings.PauseMixes, false);
        // The first run starts quiet: direct output bypasses the Windows volume, so full scale could be very loud.
        // Direct is something to choose, because it silences every other program on the device.
        _cfg = _settings.Engine ?? new EngineSettings { VolumeDb = -20, Mode = OutputMode.Shared };
        _streams = [new(this, StreamSite.Spotify), new(this, StreamSite.Apple)]; _stream = _streams[0]; foreach (var s in _streams) s.Changed += () => StreamChanged(s); var models = Path.Combine(AppContext.BaseDirectory, "models"); _chart = new(_files, new(models), _notes); _sound = new(_files, new(models), Path.Combine(AppContext.BaseDirectory, "sounds"), new()); _voice = new(models, _files);
        _engine = new PlayerEngine(ForEngine(_cfg)); _queue = new(_engine, id => _library[id], () => _library.Tracks);
        var session = Store.Load<SessionFile>("session.json");
        _library.PruneLoose(t => session.Ids.Contains(t.Id) || _lists.Playlists.Any(p => p.Paths.Contains(t.Path, StringComparer.OrdinalIgnoreCase)));
        _queue.Restore(session);

        Text = "Faceplate"; Icon = System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath!); BackColor = _web.DefaultBackgroundColor; AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.Manual; FormBorderStyle = FormBorderStyle.Sizable;
        Controls.Add(_web);
        var wa = Screen.PrimaryScreen!.WorkingArea; var k = DeviceDpi / 96.0; int w = Math.Min(wa.Width, (int)(1240 * k)), h = Math.Min(wa.Height, (int)(820 * k));
        _normal = _settings.Bounds is [var x, var y, var bw, var bh] && Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(new(x + 40, y, Math.Max(1, bw - 80), 30))) ? new(x, y, bw, bh) : new(wa.X + (wa.Width - w) / 2, wa.Y + (wa.Height - h) / 2, w, h);
        Bounds = _normal; if (_settings.Maximized) WindowState = FormWindowState.Maximized;

        _engine.TrackStarted += s => Ui(() => { _queue.OnStarted(s); _keys?.Show(_queue.Current, _engine.Status.State); PushStatus(); });
        _engine.QueueEnded += () => Ui(() => { _queue.OnEnded(); PushStatus(); });
        _engine.TrackFailed += (s, m) => Ui(() => { Toast(m, true); _queue.OnFailed(s); PushStatus(); });
        _engine.StatusChanged += () => Ui(PushStatus);
        _engine.DevicesChanged += () => Ui(PushDevices);
        _queue.Changed += () => { Send("queue", _queue.View); _saveIn = 8; };
        _queue.Starting += () => { StopPassing(); if (!_streamActive) return; _streamActive = false; if (_stream.Now is { Playing: true }) _ = _stream.Press("pause"); PushStream(); };
        _tick.Tick += (_, _) => { PushStatus(); PassOn(); TellDiscord(); if (_saveIn > 0 && --_saveIn == 0) SaveAll(); };
        _rescan.Tick += (_, _) => { _rescan.Stop(); _ = ScanAsync(); };
        Load += async (_, _) => { try { await StartWeb(); } catch (Exception e) { Store.Log(e); CannotStart(e); Close(); } };
    }

    void CannotStart(Exception e)
    {
        if (File.Exists(Path.Combine(Pages, "index.html"))) MessageBox.Show(this, "Faceplate could not start its display. " + (e is WebView2RuntimeNotFoundException ? "Install the Microsoft Edge WebView2 Runtime and try again." : "Restart the computer and try again.") + "\n\n" + e.Message, "Faceplate");
        else if (MessageBox.Show(this, "Some of Faceplate's files are missing, probably because an update was cut off.\n\nDownload Faceplate again and run the installer to repair it. Your music, playlists and settings are kept.\n\nOpen the download page?", "Faceplate", MessageBoxButtons.YesNo) == DialogResult.Yes) OpenWeb(Updates.Newest);
    }
    static readonly string Pages = Path.Combine(AppContext.BaseDirectory, "ui");
    bool _inGame;
    /// <summary>The preamp belongs to the equalizer, so switching that off must leave the signal untouched.</summary>
    EngineSettings ForEngine(EngineSettings s) => s with { ReleaseOnPause = s.ReleaseOnPause || _park != null, // Spotify and files take turns with the device
        SongChange = _inGame ? SongChange.Off : s.SongChange, BufferMs = _inGame ? Math.Min(s.BufferMs, 40) : s.BufferMs, // a part has to go quiet soon after a miss
        VolumeDb = s.VolumeDb <= -100 ? double.NegativeInfinity : s.VolumeDb, PreampDb = s.EqEnabled ? s.PreampDb : 0 };
    void Ui(Action a) { if (!IsDisposed && IsHandleCreated) try { BeginInvoke(a); } catch (InvalidOperationException) { } }

    async Task StartWeb()
    {
        // Edge's new drawing engine (Graphite) is about six times slower at outlines on a graphics card that is busy with a game, and the themes and the stage are all outlines.
        var env = _env = await CoreWebView2Environment.CreateAsync(null, Store.CacheDir("web"), new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-features=SkiaGraphite"));
        await _web.EnsureCoreWebView2Async(env);
        var v = _web.CoreWebView2; var s = v.Settings;
        s.AreDefaultContextMenusEnabled = s.AreBrowserAcceleratorKeysEnabled = s.IsZoomControlEnabled = s.IsStatusBarEnabled = s.IsPinchZoomEnabled = s.IsSwipeNavigationEnabled = s.IsGeneralAutofillEnabled = false;
        s.AreDevToolsEnabled = false; s.IsNonClientRegionSupportEnabled = true;
        v.SetVirtualHostNameToFolderMapping("faceplate.example", Pages, CoreWebView2HostResourceAccessKind.DenyCors);
        ServeMedia(v);
        v.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith("https://faceplate.example/")) e.Cancel = true; };
        v.NewWindowRequested += (_, e) => e.Handled = true;
        v.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        v.WebMessageReceived += OnMessage;
        v.ProcessFailed += (_, e) => { Store.Log($"Display process failed: {e.ProcessFailedKind} {e.Reason}"); if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) Ui(() => { _loaded = false; v.Reload(); }); };
        _feed = new(_engine, v);
        _keys = new(Handle, b => Ui(() => { switch (b) { case SystemMediaTransportControlsButton.Play: if (_streamActive ? _stream.Now is { Playing: false } : _engine.Status.State != PlayState.Playing) Transport("toggle"); break; case SystemMediaTransportControlsButton.Pause: if (_streamActive) Transport("pause"); else _engine.Pause(); break; case SystemMediaTransportControlsButton.Next: Transport("next"); break; case SystemMediaTransportControlsButton.Previous: Transport("prev"); break; case SystemMediaTransportControlsButton.Stop: _queue.Stop(); break; } }));
        v.Navigate("https://faceplate.example/index.html");
        _tick.Start(); _updates.Changed += () => Ui(() => Send("update", _updates.View)); _notes.Changed += () => Ui(() => Send("notes", _notes.View)); _lookAgain.Tick += (_, _) => LookForUpdate(false); _lookAgain.Start();
    }

    void ServeMedia(CoreWebView2 v) { v.AddWebResourceRequestedFilter("https://media.faceplate/*", CoreWebView2WebResourceContext.All); v.WebResourceRequested += (_, e) => Serve(_env!, e); }
    void Serve(CoreWebView2Environment env, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var p = new Uri(e.Request.Uri).AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries).Select(Uri.UnescapeDataString).ToArray();
        var path = p switch
        {
            ["art", "s" or "l", var h] when h.All(char.IsAsciiHexDigit) => Library.ArtPath(p[1], h),
            ["spotify", var h] when h.All(char.IsAsciiHexDigit) => Path.Combine(Store.CacheDir("spotify"), h + ".jpg"),
            ["bg", var f] when Path.GetFileName(f) == f => Path.Combine(Store.Data, "backgrounds", f),
            _ => null,
        };
        try
        {
            if (path is null || !File.Exists(path)) { e.Response = env.CreateWebResourceResponse(null, 404, "Not found", "Access-Control-Allow-Origin: *"); return; }
            var type = Path.GetExtension(path).ToLowerInvariant() switch { ".png" => "image/png", ".webp" => "image/webp", ".gif" => "image/gif", ".bmp" => "image/bmp", _ => "image/jpeg" };
            e.Response = env.CreateWebResourceResponse(new MemoryStream(File.ReadAllBytes(path)), 200, "OK", $"Content-Type: {type}\nAccess-Control-Allow-Origin: *\nCache-Control: max-age=31536000");
        }
        catch (IOException) { e.Response = env.CreateWebResourceResponse(null, 404, "Not found", ""); }
    }

    // ---- Messages to the page ----
    void Send(string type, object? value) { if (_desk != null && type is "library" or "queue" or "status" or "stream") _desk?.Send(type, value); if (_loaded) _web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { t = type, v = value }, Store.Json)); }
    void Toast(string text, bool bad = false) => Send("toast", new { text, bad });
    void PushLibrary()
    {
        _mixes.Update(_library.Tracks);
        Send("library", new { tracks = _library.Tracks, folders = _library.Folders });
    }
    void PushLists() => Send("playlists", _lists.Playlists.Select(p => new { id = p.Id, name = p.Name, tracks = p.Paths.Select(x => _library.ByPath(x)?.Id).Where(i => i != null) }));
    void PushDevices() => Send("devices", _engine.GetDevices());
    void PushWindow() => Send("window", new { mini = _mini, full = _full, maximized = WindowState == FormWindowState.Maximized });
    void PushStatus()
    {
        if (!_loaded) return;
        var s = _engine.Status; var on = s.State == PlayState.Playing;
        if (on && !_localWas && _streamActive) { _streamActive = false; if (_stream.Now is { Playing: true }) _ = _stream.Press("pause"); PushStream(); }
        if (_settings.RecordHistory) Listen(s);
        _localWas = on; var json = JsonSerializer.Serialize(s with { PositionSec = Math.Floor(s.PositionSec) }, Store.Json);
        if (json == _lastStatus) return; _lastStatus = json;
        Send("status", s); _keys?.Show(_queue.Current, s.State);
    }

    void Listen(EngineStatus s)
    {
        if (_streamActive && _stream.Now is { } n)
        {
            // Use fresh service readings, not the extrapolated display clock during buffering.
            if (ReferenceEquals(n, _lastListen)) return;
            _lastListen = n;
            const string prefix = "https://media.faceplate/spotify/";
            var art = n.Art.StartsWith(prefix, StringComparison.Ordinal) ? "s:" + n.Art[prefix.Length..] : null;
            _history.Observe(new(n.Title, n.Artist, n.Album, _stream.Key, art), $"{_stream.Key}|{n.Artist}|{n.Title}", n.Playing, n.Position, n.Duration, DateTime.Now, Environment.TickCount64);
            return;
        }
        _lastListen = null;
        if (s.State != PlayState.Stopped && _queue.Playing(s.TrackId) is { } t)
            _history.Observe(new(t.Title, t.Artist, t.Album, "local", t.Art, t.AlbumArtist), s.TrackId, s.State == PlayState.Playing, s.PositionSec, s.DurationSec > 0 ? s.DurationSec : t.Dur, DateTime.Now, Environment.TickCount64);
        else _history.Observe(null, null, false, 0, 0, DateTime.Now, Environment.TickCount64);
    }

    // ---- Spotify and Apple Music ----
    void StreamChanged(Streaming s)
    {
        var on = s.Now is { Playing: true };
        if (on && !s.WasPlaying) // the newest thing to start wins
        {
            if (_stream != s) { StopPassing(); if (_stream.Now is { Playing: true }) _ = _stream.Press("pause"); _stream = s; _givenUp = false; }
            _streamActive = true; if (_engine.Status.State == PlayState.Playing) _engine.Pause();
        }
        s.WasPlaying = on; if (s != _stream) return;
        if (s.Now is null) _streamActive = false;
        PushStream(); PassOn();
    }
    void PushStream()
    {
        if (_feed != null) _feed.External = _streamActive && _stream.Now is { } n ? new(n.Playing, _stream.Position, n.Duration, System.Diagnostics.Stopwatch.GetTimestamp(), _passing != null ? _direct!.ReadVisual : s => { if (_stream.Audio is { } a) return a.Read(s); s.Clear(); return 48000; }) : null;
        Send("stream", new { service = _stream.Key, active = _streamActive, now = _stream.Now, direct = _passing != null, park = _park is { } p ? new { id = p.Id, name = p.Name } : null, through = _settings.Through, signal = _passing != null ? _direct!.Status.Signal : null, underruns = _passing != null ? _direct!.Status.Underruns : 0 });
    }
    void Transport(string what, double at = 0)
    {
        if (_streamActive) { _ = _stream.Press(what == "stop" ? "pause" : what, at); return; }
        switch (what) { case "toggle": _queue.Toggle(); break; case "stop": _queue.Stop(); break; case "next": _queue.Next(); break; case "prev": _queue.Prev(); break; case "seek": _queue.Seek(at); break; }
    }

    void TellDiscord()
    {
        if (Discord.App == "") return; var on = _settings.Prefs is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty("discord", out var v) && v.ValueKind == JsonValueKind.True; if (!on) { _discord.Show(false, null); return; }
        if (_streamActive && _stream.Now is { } n) _discord.Show(true, new(n.Title, n.Artist, n.Album, n.Playing, _stream.Position, n.Duration));
        else { var s = _engine.Status; _discord.Show(true, s.State != PlayState.Stopped && _queue.Playing(s.TrackId) is { } t ? new(t.Title, t.Artist, t.Album, s.State == PlayState.Playing, s.PositionSec, t.Dur) : null); }
    }

    // ---- The visualizer on the desktop ----
    void PushScreens() => Send("screens", Screen.AllScreens.Select((s, i) => new { id = s.DeviceName, name = $"Screen {i + 1}{(s.Primary ? ", main" : "")} ({s.Bounds.Width} x {s.Bounds.Height})" }));
    /// <summary>Opens, moves or closes the desktop's window to match the settings.</summary>
    void SetDesk()
    {
        var want = _settings.Prefs is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty("desk", out var d) && d.TryGetProperty("screen", out var v) ? v.GetString() ?? "" : ""; if ((_desk?.Where ?? "") == want || _env is null) return;
        if (_desk is { } old) { _desk = null; old.Close(); old.Dispose(); } if (want == "") { SeeFeed(); return; }
        var desk = _desk = new Desk(want, async (m, a) => m switch { "init" => new { prefs = _settings.Prefs, engine = _cfg }, "lyrics" => await Dispatch(m, a), _ => null }, ServeMedia, v => { _feed!.Post(v); _lastStatus = ""; PushLibrary(); Send("queue", _queue.View); PushStatus(); PushStream(); });
        desk.Rested += SeeFeed; desk.Lost += () => Ui(async () => { if (_desk != desk) return; _desk = null; desk.Dispose(); await Task.Delay(3000); if (_loaded) SetDesk(); });
        _ = OpenDesk(desk); SeeFeed();
    }
    async Task OpenDesk(Desk desk) { try { await desk.Open(_env!); } catch (Exception e) when (e is InvalidOperationException or COMException or ObjectDisposedException) { Store.Log($"Desktop: {e.Message}"); if (_desk == desk) Toast("The visualizer could not be put on the desktop.", true); } }
    void SeeFeed() { if (_feed != null) _feed.Visible = WindowState != FormWindowState.Minimized || _desk is { Resting: false }; }

    bool AutoUpdate => !(_settings.Prefs is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty("autoUpdate", out var v) && v.ValueKind == JsonValueKind.False);
    void LookForUpdate(bool asked) { if (asked || AutoUpdate) _ = Task.Run(() => _updates.Check(true, _closing.Token)); }

    // ---- Messages from the page ----
    async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        var id = 0;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson); var r = doc.RootElement; id = r.GetProperty("id").GetInt32(); var a = r.GetProperty("a").Clone(); var m = r.GetProperty("m").GetString()!;
            if (m == "drop") { await OpenFiles(e.AdditionalObjects.OfType<CoreWebView2File>().Select(f => f.Path).ToList()); return; }
            Reply(id, await Dispatch(m, a), null);
        }
        catch (UserError x) { Reply(id, null, x.Message); }
        catch (OperationCanceledException) { Reply(id, null, "Cancelled"); }
        catch (Exception x) { Store.Log(x); Reply(id, null, "Something went wrong: " + x.Message); }
    }
    void Reply(int id, object? value, string? error) { if (id > 0 && !IsDisposed) _web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { t = "r", id, v = value, e = error }, Store.Json)); }

    async Task<object?> Dispatch(string m, JsonElement a)
    {
        int Int(string k) => a.GetProperty(k).GetInt32(); string Str(string k) => a.GetProperty(k).GetString() ?? ""; Streaming Site() => _streams.First(s => s.Key == Str("site")); bool Bool(string k) => a.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.True;
        int[] Ids(string k) => a.GetProperty(k).Deserialize<int[]>() ?? []; Track Find() => _library[Int("id")] ?? throw new UserError("That track is no longer in your library.");
        switch (m)
        {
            case "init":
                _gaming = false; _mixes.Pause(_settings.PauseMixes, false);
                _loaded = true; _lastStatus = ""; _feed!.Post(_web.CoreWebView2);
                PushLibrary(); PushLists(); PushDevices(); PushWindow(); Send("queue", _queue.View); PushStatus(); PushStream(); Watch(); _ = ScanAsync();
                Send("notes", _notes.View); PushScreens(); SetDesk(); Send("update", _updates.View); if (_updates.View.State == "idle") LookForUpdate(false);
                if (_args.Length > 0) { var files = _args; _args = []; _ = OpenFiles(files); }
                return new { prefs = _settings.Prefs, engine = _cfg, discord = Discord.App != "" };
            case "updateCheck": LookForUpdate(true); return null;
            case "updateNow": if (!Updates.IsInstalled) { OpenWeb(Updates.Newest); return null; } if (_updates.View.State == "ready") { _reopen = true; Close(); } else LookForUpdate(true); return null;
            case "savePrefs": _settings.Prefs = a.GetProperty("prefs"); _saveIn = 4; SetDesk(); _desk?.Send("prefs", _settings.Prefs); return null;
            case "inGame": _inGame = Bool("on"); _engine.Configure(ForEngine(_cfg)); _engine.Game = _inGame ? _sound.Audio : null; if (_inGame) _ = _sound.Load(); else _sound.Stop(); return null;
            case "gameSound" when _inGame: { var t = Find(); var spans = a.GetProperty("chorus").Deserialize<double[][]>(Store.Json)!; if (t.Dur <= Chart.Longest) _sound.Prepare(t.Path, Enum.Parse<Chart.Part>(Str("part"), true), [.. spans.Where(s => s is [>= 0, _] && s[1] > s[0] && s[1] - s[0] < 120).Take(12).Select(s => (s[0], s[1]))], v => { if (v >= 1) Ui(() => Send("gameSound", t.Id)); }); return null; }
            case "gameSoundOff": _sound.Stop(); return null;
            case "gameCut": _sound.Audio.Cut = Bool("on") ? 1 : 0; return null;
            case "gameCrowd": _sound.Audio.Roar = (float)a.GetProperty("roar").GetDouble(); _sound.Audio.Sing = (float)a.GetProperty("sing").GetDouble(); return null;
            case "gameShout": _sound.Shout(Str("name"), (float)Math.Clamp(a.GetProperty("gain").GetDouble(), 0, 1)); return null;
            case "outline" when _inGame:
            {
                var t = Find();
                return await Task.Run(() => _files.Outline(t.Path, _closing.Token));
            }
            case "cue" when _inGame:
            {
                var t = Find();
                var delay = Math.Clamp(a.GetProperty("delay").GetDouble(), 0, 7000);
                var start = System.Diagnostics.Stopwatch.GetTimestamp() + (long)(delay * System.Diagnostics.Stopwatch.Frequency / 1000);
                _queue.Cue(t, Math.Clamp(a.GetProperty("from").GetDouble(), 0, t.Dur), start);
                return true;
            }
            case "configure":
            {
                var old = _cfg; _cfg = a.GetProperty("settings").Deserialize<EngineSettings>(Store.Json)!; _engine.Configure(ForEngine(_cfg)); _direct?.Configure(ForEngine(_cfg)); _saveIn = 4;
                if (old.Mode != _cfg.Mode || old.DeviceId != _cfg.DeviceId) { if (_cfg.Mode != OutputMode.Exclusive) StopPassing(); RetryPassing(); } return null;
            }
            case "playTracks": _queue.PlayTracks(Ids("ids"), Int("start"), Bool("shuffle") ? true : Bool("ordered") ? false : null); return null;
            case "enqueue": _queue.Enqueue(Ids("ids"), Bool("next"), a.TryGetProperty("at", out var at) ? at.GetInt32() : null); return null;
            case "playQ": _queue.Start(Int("q")); return null;
            case "removeQ": _queue.Remove(Ids("qs").ToHashSet()); return null;
            case "moveQ": _queue.Move(Int("q"), Int("to")); return null;
            case "clearQueue": _queue.Clear(); return null;
            case "toggle" or "stop" or "next" or "prev": Transport(m); return null;
            case "seek": Transport(m, a.GetProperty("sec").GetDouble()); return null;
            case "streamOpen": await Site().Open(_env!); return null;
            case "streamPlace": { int N(string k) => (int)Math.Round(a.GetProperty(k).GetDouble()); Site().Place(new(N("x"), N("y"), N("w"), N("h")), Bool("show")); return null; }
            case "streamNav": if (Bool("back")) Site().Back(); else Site().Forward(); return null;
            case "spotifyAccount": return _spotifyApi.View;
            case "spotifyConnect": await _spotifyApi.Connect(Str("clientId")); Activate(); return _spotifyApi.View;
            case "spotifyCancel": _spotifyApi.CancelSignIn(); return null;
            case "spotifyDisconnect": _spotifyApi.Disconnect(); return null;
            case "through": _settings.Through = a.GetProperty("id").GetString() is { Length: > 0 } way ? way : null; StopPassing(); RetryPassing(); PushStream(); SaveAll(); return null;
            case "cableSite": OpenWeb("https://vb-audio.com/Cable/"); return null;
            case "spotifyDashboard": OpenWeb("https://developer.spotify.com/dashboard"); return null;
            case "spotifyShow": if (Str("uri").Split(':') is ["spotify", "track", var song] && song.All(char.IsAsciiLetterOrDigit)) OpenWeb("https://open.spotify.com/track/" + song); return null;
            case "copyRoom": if (Str("code") is { Length: 15 } room && room.All(char.IsAsciiLetterOrDigit)) Clipboard.SetText(room); return true;
            case "copyRedirect": Clipboard.SetText(SpotifyApi.Redirect); return null;
            case "spotifyLists": return await _spotifyApi.Playlists();
            case "spotifyMatch": { var t = Find(); return await _spotifyApi.Match(t, await Task.Run(() => Library.Isrc(t.Path))); }
            case "spotifyAdd": return await _spotifyApi.Add([.. a.GetProperty("to").EnumerateArray().Select(l => (l.GetProperty("id").GetString()!, l.GetProperty("name").GetString() ?? ""))], a.GetProperty("uris").Deserialize<string[]>() ?? []);
            case "setShuffle": _queue.SetShuffle(Bool("on")); return null;
            case "setRepeat": _queue.SetRepeat(Enum.Parse<Repeat>(Str("mode"), true)); return null;
            case "addFolder":
                using (var d = new FolderBrowserDialog { Description = "Choose a music folder", UseDescriptionForTitle = true, InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyMusic) })
                    if (d.ShowDialog(this) == DialogResult.OK && _library.AddFolder(d.SelectedPath)) { _library.Save(); PushLibrary(); Watch(); _ = ScanAsync(); }
                return null;
            case "removeFolder": _library.RemoveFolder(Str("path")); PushLibrary(); PushLists(); Watch(); return null;
            case "rescan": _ = ScanAsync(); return null;
            case "lyrics":
            {
                var t = Int("id") > 0 ? Find() : new Track { Title = Str("title"), Artist = Str("artist"), Album = Str("album"), Dur = a.GetProperty("dur").GetDouble() };
                return await _lyrics.Find(t, Bool("online"), Bool("again"), _closing.Token);
            }
            case "voice":
            {
                _voiceFor?.Cancel(); if (Int("id") <= 0) return null; var t = Find(); if (Voice.Known(t) is { } known) return Convert.ToBase64String(known); if (!_voice.Ready) return "none";
                var stop = _voiceFor = CancellationTokenSource.CreateLinkedTokenSource(_closing.Token); var start = a.GetProperty("at").GetDouble();
                _ = Task.Run(() => { try { _voice.Find(t, start, (from, v) => Ui(() => { if (!stop.IsCancellationRequested) Send("voice", new { id = t.Id, from, v = Convert.ToBase64String(v) }); }), stop.Token); } catch (OperationCanceledException) { } catch (Exception e) { Store.Log($"Voice: {e.Message}"); } });
                return "";
            }
            case "career": return _career.Rows(id => _library[id]).ToArray();
            case "gameResult": return _career.Record(Find(), a.GetProperty("result").Deserialize<GameResult>(Store.Json)!);
            case "practice":
            {
                var t = Find();
                var loop = a.GetProperty("loop").Deserialize<PracticeLoop>(Store.Json)!;
                if (_streamActive || t.Dur > Chart.Longest || loop.End > t.Dur + .001) throw new UserError("Choose a section of a local song.");
                _queue.Practice(t, loop);
                return null;
            }
            case "endPractice": _queue.EndPractice(); return null;
            case "ticks": _queue.PlayAside(await Task.Run(Chart.Ticks)); return null;
            case "guitar": return Controllers.Guitar();
            case "notesGet": { var first = Str("part"); _ = Task.Run(() => _notes.Get(first, _closing.Token)); return null; }
            case "notesCancel": _notes.Cancel(); return null;
            case "notesRemove": await _notes.Remove(); return null;
            case "reportDetails":
            {
                var s = _passing != null ? _direct!.Status.Signal : _engine.Status.Signal; var log = Path.Combine(Store.Cache, "log.txt");
                return BugReport.Details([$"Faceplate {Updates.Mine}{(Updates.IsInstalled ? "" : ", not installed")}", $"Windows {Environment.OSVersion.Version}", $"Output {(_cfg.Mode == OutputMode.Exclusive ? "Direct" : "Shared")}, volume {_cfg.VolumeDb:0} dB, buffer {_cfg.BufferMs} ms, {(_cfg.DeviceId is null ? "Windows default device" : "chosen device")}{(s is null ? "" : $", {s.DeviceName}, now {s.ActualMode}{(s.FallbackReason is { } why ? $" ({why})" : "")}")}",
                    $"Silent output for streams {(_park != null ? $"{_park.Name}{(_settings.Through is null ? "" : ", chosen")}" : _cfg.Mode == OutputMode.Exclusive ? "not found or in use" : "not looked for")}", $"Playing {(_streamActive ? $"{_stream.Name} ({_stream.Now?.From ?? "nothing"}), {(_passing != null ? "through Direct" : "through Windows")}" : "files")}", $"Game notes {_notes.View.State}"],
                    File.Exists(log) ? string.Join('\n', File.ReadLines(log).TakeLast(60)) : "", _library.Folders);
            }
            case "report": { var said = Str("said"); var details = Str("details"); if (Str("to") == "github") OpenWeb(BugReport.Link(Updates.Project, said, details)); else Clipboard.SetText(BugReport.Whole(said, details)); return true; }
            case "autochartSite": OpenWeb("https://github.com/dvar0/autochart"); return null;
            case "chartKept": return _chart.Kept(Find(), Enum.Parse<Chart.Part>(Str("part"), true), Math.Clamp(Int("level"), 0, 3));
            case "chart": { var t = Find(); var shown = -1; return await _chart.Json(t, Enum.Parse<Chart.Part>(Str("part"), true), Math.Clamp(Int("level"), 0, 3), v => { var now = (int)(v * 50); if (now != shown) { shown = now; Ui(() => Send("splitting", new { id = t.Id, v })); } }, _closing.Token); }
            case "take": { var t = Find(); if (a.TryGetProperty("take", out var wanted)) _chart.Pick(t, wanted.GetInt32()); return _chart.Take(t); }
            case "waveform": return await Waveform(Find());
            case "verify": { var t = Find(); return await Task.Run(() => _files.Verify(t.Path, _closing.Token)); }
            case "reveal": System.Diagnostics.Process.Start("explorer.exe", $"/select,\"{Find().Path}\""); return null;
            case "addToPlaylists": return AddToPlaylists(Ids("ids"), a.GetProperty("to").Deserialize<string[]>() ?? [], a.GetProperty("create").GetString());
            case "history": return new { recording = _settings.RecordHistory, review = await _history.Read(Int("year")) };
            case "recordHistory":
                _settings.RecordHistory = Bool("on"); _history.End(); SaveAll(); return true;
            case "clearHistory": _history.Clear(); return true;
            case "saveReview":
                if (SaveAs("Faceplate " + Str("period") + ".png", "PNG image|*.png") is { } output)
                {
                    await File.WriteAllBytesAsync(output, Convert.FromBase64String(Str("png"))); Toast("Picture saved");
                }
                return null;
            case "mixProgress": return _mixes.Progress;
            case "mixGame": _gaming = Bool("on"); _mixes.Pause(_settings.PauseMixes, _gaming); return null;
            case "pauseMixes": _settings.PauseMixes = Bool("on"); _mixes.Pause(_settings.PauseMixes, _gaming); SaveAll(); return _mixes.Progress;
            case "makeMix": return await _mixes.Make(Str("kind"), Ids("ids").ToHashSet());
            case "savePlaylist": return SavePlaylist(a.GetProperty("playlist"));
            case "deletePlaylist": _lists.Playlists.RemoveAll(p => p.Id == Str("id")); SaveLists(); return null;
            case "importPlaylist": await ImportPlaylist(); return null;
            case "exportPlaylist":
            {
                var p = _lists.Playlists.FirstOrDefault(x => x.Id == Str("id")); if (p is null || SaveAs(p.Name, "M3U playlist|*.m3u8") is not { } file) return null;
                await File.WriteAllLinesAsync(file, ["#EXTM3U", .. p.Paths.SelectMany(x => _library.ByPath(x) is { } t ? new[] { $"#EXTINF:{(int)t.Dur},{t.Artist} - {t.Title}", x } : [x])]); Toast("Playlist exported"); return null;
            }
            case "exportTheme": if (SaveAs(Str("name"), "Faceplate theme|*.faceplate.json") is { } to) { await File.WriteAllTextAsync(to, Str("json")); Toast("Theme exported"); } return null;
            case "importTheme":
                if (Pick("Themes and Winamp skins|*.json;*.wsz;*.zip") is not { } theme) return null;
                try { return Path.GetExtension(theme).Equals(".json", StringComparison.OrdinalIgnoreCase) ? new { kind = "theme", text = await File.ReadAllTextAsync(theme) } : Skins.Read(theme); }
                catch (InvalidDataException) { throw new UserError("This file is not a Winamp 2 skin."); }
            case "pickBackground":
            {
                if (Pick("Pictures|*.jpg;*.jpeg;*.png;*.webp;*.gif;*.bmp") is not { } pic) return null;
                var name = Guid.NewGuid().ToString("n")[..12] + Path.GetExtension(pic).ToLowerInvariant(); File.Copy(pic, Path.Combine(Directory.CreateDirectory(Path.Combine(Store.Data, "backgrounds")).FullName, name)); return name;
            }
            case "window": WindowCommand(Str("cmd"), a); return null;
            default: throw new InvalidOperationException("Unknown request " + m);
        }
    }
    string? Pick(string filter) { using var d = new OpenFileDialog { Filter = filter }; return d.ShowDialog(this) == DialogResult.OK ? d.FileName : null; }
    string? SaveAs(string name, string filter) { using var d = new SaveFileDialog { Filter = filter, FileName = string.Concat(name.Split(Path.GetInvalidFileNameChars())) }; return d.ShowDialog(this) == DialogResult.OK ? d.FileName : null; }

    async Task<float[]?> Waveform(Track t)
    {
        const int buckets = 1200; var file = Path.Combine(Store.CacheDir("waves"), $"{Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{t.Path}|{t.Size}|{t.Modified}")))[..24]}.bin");
        await _waveGate.WaitAsync(_closing.Token);
        try
        {
            return await Task.Run(() =>
            {
                if (File.Exists(file) && new FileInfo(file).Length == buckets) return File.ReadAllBytes(file).Select(b => b / 255f).ToArray();
                try { var w = _files.Waveform(t.Path, buckets, _closing.Token); if (w.Length == buckets) File.WriteAllBytes(file, w.Select(v => (byte)Math.Clamp(v * 255, 0, 255)).ToArray()); return w; }
                catch (Exception e) when (e is not OperationCanceledException) { Store.Log($"Waveform: {e.Message}"); return null; }
            });
        }
        finally { _waveGate.Release(); }
    }

    // ---- Library ----
    async Task ScanAsync()
    {
        if (_scanning) { _scanAgain = true; return; }
        _scanning = true;
        try
        {
            do
            {
                _scanAgain = false; var folders = _library.Folders.ToList(); if (folders.Count == 0) break;
                var known = _library.Tracks.ToList(); long last = 0;
                if (known.Count == 0) Send("scan", "Looking for music…");
                var r = await Task.Run(() => Library.Scan(folders, known, s => { var n = Environment.TickCount64; if (n - Interlocked.Read(ref last) > 150) { Interlocked.Exchange(ref last, n); Ui(() => { if (_scanning) Send("scan", s); }); } }, _closing.Token));
                if (_library.Apply(r)) { PushLibrary(); PushLists(); }
            } while (_scanAgain);
        }
        catch (OperationCanceledException) { }
        catch (Exception e) { Store.Log(e); Toast("Could not finish reading your music: " + e.Message, true); }
        finally { _scanning = false; Send("scan", null); }
    }
    void Watch()
    {
        _watchers.ForEach(w => w.Dispose()); _watchers.Clear();
        foreach (var f in _library.Folders.Where(Directory.Exists))
            try
            {
                var w = new FileSystemWatcher(f) { IncludeSubdirectories = true, InternalBufferSize = 65536 }; void Hit() => Ui(() => { _rescan.Stop(); _rescan.Start(); });
                w.Created += (_, _) => Hit(); w.Deleted += (_, _) => Hit(); w.Renamed += (_, _) => Hit(); w.Changed += (_, e) => { if (Library.Supported(e.FullPath)) Hit(); }; w.Error += (_, _) => Hit();
                w.EnableRaisingEvents = true; _watchers.Add(w);
            }
            catch (Exception e) when (e is IOException or ArgumentException) { Store.Log(e.Message); }
    }

    public void OpenFromOutside(string[] files) => Ui(() => { if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); if (files.Length > 0) { if (_loaded) _ = OpenFiles(files); else _args = files; } });
    async Task<List<Track>> AddFiles(IEnumerable<string> paths)
    {
        var have = _library.Tracks.ToDictionary(t => t.Path, StringComparer.OrdinalIgnoreCase);
        var read = await Task.Run(() => Library.Expand(paths).Take(5000).Select(f => have.GetValueOrDefault(f) ?? Library.Read(f)).OfType<Track>().ToList());
        var ts = _library.AddLoose(read); PushLibrary(); return ts;
    }
    async Task OpenFiles(IReadOnlyList<string> paths)
    {
        var ts = await AddFiles(paths);
        if (ts.Count == 0) Toast("Faceplate plays FLAC, MP3, WAV and M4A files.", true); else _queue.PlayTracks([.. ts.Select(t => t.Id)], 0);
    }

    static void OpenWeb(string url) => System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true });
    /// <summary>Adds the tracks to several playlists at once, leaving out any they already have.</summary>
    object AddToPlaylists(int[] ids, string[] to, string? create)
    {
        var paths = ids.Select(i => _library[i]?.Path).OfType<string>().ToList(); var into = _lists.Playlists.Where(p => to.Contains(p.Id)).ToList();
        if (create != null) { var p = new SavedPlaylist { Id = Guid.NewGuid().ToString("n")[..10], Name = create }; _lists.Playlists.Add(p); into.Add(p); }
        var done = into.Select(p => { var fresh = paths.Except(p.Paths, StringComparer.OrdinalIgnoreCase).ToList(); p.Paths.AddRange(fresh); return new { name = p.Name, added = fresh.Count }; }).ToList();
        SaveLists(); return done;
    }
    string SavePlaylist(JsonElement e)
    {
        var id = e.GetProperty("id").GetString() ?? ""; var name = e.GetProperty("name").GetString() ?? "Playlist"; var paths = (e.GetProperty("tracks").Deserialize<int[]>() ?? []).Select(i => _library[i]?.Path).OfType<string>().ToList();
        var p = _lists.Playlists.FirstOrDefault(x => x.Id == id);
        if (p is null) _lists.Playlists.Add(p = new() { Id = Guid.NewGuid().ToString("n")[..10] });
        else paths.AddRange(p.Paths.Where(x => _library.ByPath(x) is null)); // keep entries whose drive is offline
        p.Name = name; p.Paths = paths; SaveLists(); return p.Id;
    }
    void SaveLists() { Store.Save("playlists.json", _lists); PushLists(); }
    async Task ImportPlaylist()
    {
        if (Pick("Playlists|*.m3u;*.m3u8") is not { } file) return;
        var dir = Path.GetDirectoryName(file)!; var paths = new List<string>();
        foreach (var l in await File.ReadAllLinesAsync(file)) if (l.Trim() is { Length: > 0 } s && s[0] != '#' && !s.Contains("://")) try { paths.Add(Path.GetFullPath(s, dir)); } catch (ArgumentException) { }
        var ts = await AddFiles(paths); if (ts.Count == 0) throw new UserError("None of the files in that playlist could be found.");
        _lists.Playlists.Add(new() { Id = Guid.NewGuid().ToString("n")[..10], Name = Path.GetFileNameWithoutExtension(file), Paths = [.. ts.Select(t => t.Path)] }); SaveLists();
        Toast(ts.Count == paths.Count ? "Playlist imported" : $"Imported {ts.Count} of {paths.Count} tracks. The others could not be found.");
    }

    void SaveAll()
    {
        _settings.Engine = _cfg; _settings.Bounds = [_normal.X, _normal.Y, _normal.Width, _normal.Height]; _settings.Maximized = _full || _mini ? _wasMax : WindowState == FormWindowState.Maximized;
        Store.Save("settings.json", _settings); Store.Save("session.json", _queue.Snapshot());
    }
    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (_mini) _settings.MiniAt = [Left, Top];
        if (_passing != null && _stream.Now?.From == "app") Task.Run(() => _stream.Press("pause")).Wait(500); // it would play on with nobody passing its sound along
        _history.End(); SaveAll(); _tick.Stop(); _closing.Cancel(); _loaded = false; _watchers.ForEach(w => w.Dispose()); Hide(); _desk?.Close(); _desk?.Dispose(); _discord.Dispose(); _feed?.Dispose(); foreach (var x in _streams) x.Dispose(); _voice.Dispose(); _direct?.Dispose(); _engine.Dispose(); base.OnFormClosing(e);
        if (_reopen || AutoUpdate && e.CloseReason == CloseReason.UserClosing) _updates.Install(_reopen);
    }

    // ---- Window ----
    void WindowCommand(string cmd, JsonElement a)
    {
        switch (cmd)
        {
            case "min": WindowState = FormWindowState.Minimized; break;
            case "close": BeginInvoke(Close); break;
            case "max": WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; break;
            case "full": if (_mini) SetMini(false); SetFull(!_full); break;
            case "mini": if (_full) SetFull(false); SetMini(!_mini); break;
            case "resize":
                var edge = a.GetProperty("edge").GetString() switch { "l" => 10, "r" => 11, "t" => 12, "tl" => 13, "tr" => 14, "b" => 15, "bl" => 16, "br" => 17, _ => 0 };
                if (edge > 0 && !_full && WindowState == FormWindowState.Normal) { ReleaseCapture(); PostMessage(Handle, 0xA1, edge, 0); }
                break;
        }
    }
    void SetFull(bool on)
    {
        if (on == _full) return;
        if (on) { _wasMax = WindowState == FormWindowState.Maximized; var s = Screen.FromControl(this); _full = true; if (_wasMax) WindowState = FormWindowState.Normal; Corners(false); Bounds = s.Bounds; TopMost = true; }
        else { TopMost = false; Bounds = _normal; Corners(true); _full = false; if (_wasMax) WindowState = FormWindowState.Maximized; }
        PushWindow();
    }
    void SetMini(bool on)
    {
        if (on == _mini) return; var k = DeviceDpi / 96.0;
        if (on)
        {
            _wasMax = WindowState == FormWindowState.Maximized; _mini = true; if (_wasMax) WindowState = FormWindowState.Normal;
            var size = new Size((int)(460 * k), (int)(196 * k)); var at = _settings.MiniAt is [var x, var y] ? new Point(x, y) : new Point(_normal.Right - size.Width, _normal.Top);
            var wa = Screen.FromPoint(at).WorkingArea; at = new(Math.Clamp(at.X, wa.Left, wa.Right - size.Width), Math.Clamp(at.Y, wa.Top, wa.Bottom - size.Height)); Bounds = new(at, size); TopMost = true;
        }
        else { _settings.MiniAt = [Left, Top]; TopMost = false; Bounds = _normal; _mini = false; if (_wasMax) WindowState = FormWindowState.Maximized; }
        PushWindow();
    }
    void Corners(bool round) { var v = round ? 2 : 1; DwmSetWindowAttribute(Handle, 33, ref v, 4); }
    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Corners(true); var m = new Margins { Bottom = 1 }; DwmExtendFrameIntoClientArea(Handle, ref m); SetWindowPos(Handle, 0, 0, 0, 0, 0, 0x27); }
    void Remember() { if (_loaded && !_full && !_mini && WindowState == FormWindowState.Normal && Width > 100) { _normal = Bounds; _saveIn = 4; } }
    protected override void OnMove(EventArgs e) { base.OnMove(e); Remember(); }
    protected override void OnResize(EventArgs e) { base.OnResize(e); Remember(); SeeFeed(); if (_loaded) PushWindow(); }

    protected override void WndProc(ref Message m)
    {
        switch (m.Msg)
        {
            case 0x83 when m.WParam != 0: // WM_NCCALCSIZE: the page draws the whole window
                if (IsZoomed(Handle) != 0) // Windows hangs a maximised window's frame off-screen, so pull the content back in
                {
                    // Ask about where the window is going, not where it is: it may be on its way to another screen.
                    var to = new int[4]; Marshal.Copy(m.LParam, to, 0, 4); var wa = Screen.FromRectangle(Rectangle.FromLTRB(to[0], to[1], to[2], to[3])).WorkingArea;
                    Marshal.Copy(new[] { wa.Left, wa.Top, wa.Right, wa.Bottom }, 0, m.LParam, 4);
                }
                m.Result = 0; return;
            case 0x24: // WM_GETMINMAXINFO: maximise to the work area, keep a usable minimum
                var i = Marshal.PtrToStructure<MinMax>(m.LParam); var s = Screen.FromHandle(Handle); var k = DeviceDpi / 96.0;
                i.MaxPos = new(s.WorkingArea.X - s.Bounds.X, s.WorkingArea.Y - s.Bounds.Y); i.MaxSize = new(s.WorkingArea.Width, s.WorkingArea.Height); i.MinTrack = _mini ? new((int)(380 * k), (int)(170 * k)) : new((int)(900 * k), (int)(600 * k));
                Marshal.StructureToPtr(i, m.LParam, false); m.Result = 0; return;
            case 0x2E0: // WM_DPICHANGED: a screen with another scale. The size Windows suggests was held to the old screen's minimum, so settle it again on the new one
                var r = new int[4]; Marshal.Copy(m.LParam, r, 0, 4); var scale = (double)(m.WParam & 0xFFFF) / DeviceDpi; base.WndProc(ref m); if (_full || _mini || WindowState != FormWindowState.Normal) return;
                var fit = Screen.FromRectangle(Rectangle.FromLTRB(r[0], r[1], r[2], r[3])).WorkingArea; int w = r[2] - r[0], h = r[3] - r[1]; if (w > fit.Width || h > fit.Height) { w = (int)(w * Math.Min(1, scale)); h = (int)(h * Math.Min(1, scale)); }
                Bounds = new(r[0], r[1], Math.Min(w, fit.Width), Math.Min(h, fit.Height)); return;
        }
        base.WndProc(ref m); if (m.Msg == 0x7E && _loaded) BeginInvoke(() => { PushScreens(); _desk?.Place(); }); // WM_DISPLAYCHANGE
    }
#pragma warning disable CS0649 // filled in by Windows
    struct MinMax { public Point Reserved, MaxSize, MaxPos, MinTrack, MaxTrack; }
#pragma warning restore CS0649
    struct Margins { public int Left, Right, Top, Bottom; }
    [LibraryImport("user32")] private static partial int ReleaseCapture();
    [LibraryImport("user32")] private static partial int IsZoomed(nint h);
    [LibraryImport("user32", EntryPoint = "PostMessageW")] private static partial int PostMessage(nint h, int m, nint w, nint l);
    [LibraryImport("user32")] private static partial int SetWindowPos(nint h, nint after, int x, int y, int w, int hh, uint flags);
    [LibraryImport("dwmapi")] private static partial int DwmSetWindowAttribute(nint h, int attr, ref int v, int size);
    [LibraryImport("dwmapi")] private static partial int DwmExtendFrameIntoClientArea(nint h, ref Margins m);
}
