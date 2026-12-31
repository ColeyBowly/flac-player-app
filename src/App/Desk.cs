using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Faceplate.App;

/// <summary>
/// The visualizer behind the desktop icons. Windows keeps the wallpaper and the icons in one window, Progman, and can be asked to split them;
/// this window is then slipped in between. It takes no clicks and no focus, and rests while something covers its screen.
/// </summary>
sealed partial class Desk : Form
{
    readonly WebView2 _web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black }; readonly Func<string, JsonElement, Task<object?>> _ask; readonly Action<CoreWebView2> _prepare, _ready; readonly System.Windows.Forms.Timer _look = new() { Interval = 700 };
    public string Where { get; } bool _loaded, _closing; public bool Resting { get; private set; } public event Action? Rested; public event Action? Lost;

    public Desk(string screen, Func<string, JsonElement, Task<object?>> ask, Action<CoreWebView2> prepare, Action<CoreWebView2> ready)
    {
        Where = screen; _ask = ask; _prepare = prepare; _ready = ready; Text = "Faceplate desktop"; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; BackColor = Color.Black; Controls.Add(_web);
        Bounds = Target.Bounds; _look.Tick += (_, _) => Look();
    }
    Screen Target => Screen.AllScreens.FirstOrDefault(s => s.DeviceName == Where) ?? Screen.PrimaryScreen!;
    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x80; return p; } } // no focus, not in Alt+Tab

    public async Task Open(CoreWebView2Environment env)
    {
        Show(); Place(); await _web.EnsureCoreWebView2Async(env); if (_closing) return; var v = _web.CoreWebView2; v.Settings.AreDefaultContextMenusEnabled = v.Settings.AreDevToolsEnabled = v.Settings.IsStatusBarEnabled = false; v.IsMuted = true;
        v.SetVirtualHostNameToFolderMapping("faceplate.example", Path.Combine(AppContext.BaseDirectory, "ui"), CoreWebView2HostResourceAccessKind.DenyCors);
        _prepare(v); v.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith("https://faceplate.example/")) e.Cancel = true; }; v.NewWindowRequested += (_, e) => e.Handled = true;
        v.ProcessFailed += (_, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) try { BeginInvoke(() => { _loaded = false; v.Reload(); }); } catch (InvalidOperationException) { } };
        v.WebMessageReceived += async (_, e) =>
        {
            using var d = JsonDocument.Parse(e.WebMessageAsJson); var id = d.RootElement.GetProperty("id").GetInt32(); var m = d.RootElement.GetProperty("m").GetString()!; object? got = null; string? bad = null;
            if (m == "init") { _loaded = true; _ready(v); if (Resting) Send("rest", true); }
            try { got = await _ask(m, d.RootElement.GetProperty("a").Clone()); } catch (Exception x) when (x is not OutOfMemoryException) { bad = x.Message; }
            Send("r", got, id, bad);
        };
        _web.Focus(); v.Navigate("https://faceplate.example/index.html?desk"); _look.Start();
    }
    public void Send(string type, object? value, int id = 0, string? error = null) { if (_loaded && !_closing && !IsDisposed) _web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { t = type, id, v = value, e = error }, Store.Json)); }

    /// <summary>Puts the window on its screen, between the wallpaper and the icons.</summary>
    public void Place()
    {
        var b = Target.Bounds; var shell = FindWindow("Progman", null); if (shell == 0) { Bounds = b; SetWindowPos(Handle, 1, b.X, b.Y, b.Width, b.Height, 0x10); return; } // another shell: at the very back will do
        SendMessageTimeout(shell, 0x52C, 0xD, 1, 0, 1000, out _); var icons = FindWindowEx(shell, 0, "SHELLDLL_DefView", null); nint home = shell, under = icons;
        if (icons == 0 || FindWindowEx(shell, 0, "WorkerW", null) == 0) // before Windows 11 24H2 the wallpaper gets a window of its own, right after the one with the icons
        {
            nint wall = 0; EnumWindows((h, _) => { if (FindWindowEx(h, 0, "SHELLDLL_DefView", null) != 0 && FindWindowEx(0, h, "WorkerW", null) is var w && w != 0) wall = w; return true; }, 0); if (wall != 0) { home = wall; under = 0; }
        }
        if (GetParent(Handle) != home)
        {
            SetWindowLong(Handle, -16, GetWindowLong(Handle, -16) & ~unchecked((nint)0x80000000) | 0x40000000); // a child now
            if (home == shell) { SetWindowLong(Handle, -20, GetWindowLong(Handle, -20) | 0x80000); SetLayeredWindowAttributes(Handle, 0, 255, 2); } // the new desktop only draws children that are layered
            SetParent(Handle, home);
        }
        var at = new Point(b.X, b.Y); ScreenToClient(home, ref at); SetWindowPos(Handle, under, at.X, at.Y, b.Width, b.Height, 0x10 | 0x40);
    }

    /// <summary>Rests while a window covers the screen, so a game or a film gets the whole graphics card.</summary>
    void Look()
    {
        if (_closing) return; var full = Target.WorkingArea; var covered = false; var one = new char[64];
        EnumWindows((h, _) =>
        {
            if (h == Handle || IsWindowVisible(h) == 0 || IsIconic(h) != 0 || DwmGetWindowAttribute(h, 14, out var cloaked, 4) == 0 && cloaked != 0 || (GetWindowLong(h, -20) & (0x20 | 0x80)) != 0 || DwmGetRect(h, 9, out var r, 16) != 0) return true;
            if (r.L > full.Left || r.T > full.Top || r.R < full.Right || r.B < full.Bottom) return true; var name = new string(one, 0, GetClassName(h, one, one.Length)); if (name is "Progman" or "WorkerW") return true; covered = true; return false;
        }, 0);
        if (covered != Resting) { Resting = covered; Send("rest", covered); Rested?.Invoke(); }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x84) { m.Result = -1; return; } // clicks fall through to the desktop
        base.WndProc(ref m); if (m.Msg == 0x82 && !_closing) Lost?.Invoke(); // Explorer restarted and took this window with it
    }
    protected override void OnFormClosing(FormClosingEventArgs e) { _closing = true; _look.Dispose(); base.OnFormClosing(e); }
    protected override void Dispose(bool disposing) { _closing = true; if (disposing) { _look.Dispose(); _web.Dispose(); } base.Dispose(disposing); }

    delegate bool Each(nint h, nint l); struct Box { public int L, T, R, B; }
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint FindWindow(string cls, string? name);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint FindWindowEx(nint parent, nint after, string cls, string? name);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(nint h, [Out] char[] name, int max);
    [DllImport("user32", EntryPoint = "SendMessageTimeoutW")] static extern nint SendMessageTimeout(nint h, int m, nint w, nint l, uint flags, uint ms, out nint result);
    [DllImport("user32")] static extern bool EnumWindows(Each each, nint l);
    [DllImport("user32", EntryPoint = "GetWindowLongPtrW")] static extern nint GetWindowLong(nint h, int what);
    [DllImport("user32", EntryPoint = "SetWindowLongPtrW")] static extern nint SetWindowLong(nint h, int what, nint v);
    [DllImport("user32")] static extern int SetLayeredWindowAttributes(nint h, uint key, byte alpha, uint flags);
    [DllImport("user32")] static extern nint SetParent(nint h, nint parent);
    [DllImport("user32")] static extern nint GetParent(nint h);
    [DllImport("user32")] static extern int ScreenToClient(nint h, ref Point p);
    [DllImport("user32")] static extern int IsWindowVisible(nint h);
    [DllImport("user32")] static extern int IsIconic(nint h);
    [DllImport("user32")] static extern int SetWindowPos(nint h, nint after, int x, int y, int w, int hh, uint flags);
    [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(nint h, int what, out int v, int size);
    [DllImport("dwmapi", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetRect(nint h, int what, out Box v, int size);
}
