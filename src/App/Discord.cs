using System.IO.Pipes;
using System.Text;
using System.Text.Json;

namespace Faceplate.App;

/// <summary>
/// Shows the song on the user's Discord profile, through the pipe Discord's own program listens on. Off unless switched on.
/// Discord takes five changes in twenty seconds, so they are held to one every four.
/// </summary>
sealed class Discord : IDisposable
{
    /// <summary>The public number of the Discord application whose name the profile shows. There is nothing to show until there is one.</summary>
    public const string App = "";
    public sealed record Song(string Title, string Artist, string Album, bool Playing, double Position, double Duration);
    readonly string _app, _pipe; readonly TimeSpan _rest; readonly CancellationTokenSource _stop = new(); readonly SemaphoreSlim _news = new(0, 1); readonly Task _work; readonly Lock _lock = new();
    Song? _song; long _at; bool _on; int _change; int _shown = -1;

    public Discord(string app = App, string pipe = "discord-ipc-", double restSeconds = 4) { _app = app; _pipe = pipe; _rest = TimeSpan.FromSeconds(restSeconds); _work = app == "" ? Task.CompletedTask : Task.Run(Work); }
    /// <summary>Call as often as convenient: only a new song, a pause or a jump is passed on.</summary>
    public void Show(bool on, Song? song)
    {
        if (_app == "") return; var now = Environment.TickCount64;
        lock (_lock)
        {
            var same = on == _on && (song is null ? _song is null : _song is { } was && was with { Position = 0, Duration = 0 } == song with { Position = 0, Duration = 0 } && Math.Abs(was.Duration - song.Duration) < 1 && (!song.Playing || Math.Abs(was.Position + (now - _at) / 1000d - song.Position) < 2));
            if (same) return; _on = on; _song = song; _at = now; _change++;
        }
        if (_news.CurrentCount == 0) try { _news.Release(); } catch (SemaphoreFullException) { }
    }
    /// <summary>What Discord is told. Nothing while paused. Discord wants 2 to 128 characters in a line.</summary>
    internal static object? Activity(Song? s, long nowMs)
    {
        if (s is not { Playing: true, Title.Length: > 0 }) return null; static string? Line(string t) => t.Trim() is { Length: > 0 } x ? x.Length > 128 ? x[..127] + "…" : x.PadRight(2, '\u200b') : null;
        var start = nowMs - (long)(s.Position * 1000); return new { type = 2, details = Line(s.Title), state = Line(s.Artist), timestamps = s.Duration > 0 ? new { start, end = (long?)(start + (long)(s.Duration * 1000)) } : new { start, end = (long?)null }, assets = new { large_image = "faceplate", large_text = Line(s.Album) } };
    }
    static async Task Send(Stream to, int op, object what, CancellationToken stop)
    {
        var body = JsonSerializer.SerializeToUtf8Bytes(what, new JsonSerializerOptions(Store.Json) { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull }); var all = new byte[8 + body.Length]; BitConverter.TryWriteBytes(all, op); BitConverter.TryWriteBytes(all.AsSpan(4), body.Length); body.CopyTo(all, 8); await to.WriteAsync(all, stop); await to.FlushAsync(stop);
    }
    static async Task<(int Op, string Body)> Hear(Stream from, CancellationToken stop)
    {
        var head = new byte[8]; await from.ReadExactlyAsync(head, stop); var n = BitConverter.ToInt32(head, 4); if (n is < 0 or > 1 << 20) throw new IOException("Discord said something unexpected."); var body = new byte[n]; await from.ReadExactlyAsync(body, stop); return (BitConverter.ToInt32(head), Encoding.UTF8.GetString(body));
    }
    async Task Work()
    {
        NamedPipeClientStream? pipe = null; var stop = _stop.Token;
        try
        {
            while (true)
            {
                // Without Discord there is nobody to tell, so look for it again now and then while music plays.
                bool on; Song? song; lock (_lock) { on = _on; song = _song; }
                if (pipe is null && !(on && song is { Playing: true })) { await _news.WaitAsync(stop); continue; }
                try
                {
                    if (pipe is null)
                    {
                        for (var i = 0; i < 10 && pipe is null; i++) { var p = new NamedPipeClientStream(".", _pipe + i, PipeDirection.InOut, PipeOptions.Asynchronous); try { await p.ConnectAsync(0, stop); pipe = p; } catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException) { p.Dispose(); } }
                        if (pipe is null) { await _news.WaitAsync(TimeSpan.FromSeconds(30), stop); continue; }
                        using var slow = CancellationTokenSource.CreateLinkedTokenSource(stop); slow.CancelAfter(5000); await Send(pipe, 0, new { v = 1, client_id = _app }, slow.Token); var (op, said) = await Hear(pipe, slow.Token); if (op != 1) throw new IOException("Discord turned the connection down: " + said[..Math.Min(200, said.Length)]); _shown = -1;
                        _ = Drain(pipe, stop);
                    }
                    int change; lock (_lock) { change = _change; on = _on; song = _song is { } s ? s with { Position = s.Position + (s.Playing ? (Environment.TickCount64 - _at) / 1000d : 0) } : null; }
                    var activity = on ? Activity(song, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()) : null;
                    if (change != _shown) { await Send(pipe, 1, new { cmd = "SET_ACTIVITY", nonce = Guid.NewGuid().ToString("n"), args = new Dictionary<string, object?> { ["pid"] = Environment.ProcessId, ["activity"] = activity } }, stop); _shown = change; await Task.Delay(_rest, stop); }
                    if (!on) { pipe.Dispose(); pipe = null; } else await _news.WaitAsync(stop);
                }
                catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException || e is OperationCanceledException && !stop.IsCancellationRequested) { Store.Log($"Discord: {e.Message}"); pipe?.Dispose(); pipe = null; await _news.WaitAsync(TimeSpan.FromSeconds(30), stop); }
            }
        }
        catch (OperationCanceledException) { }
        finally { pipe?.Dispose(); } // Discord clears the profile when the pipe closes
    }
    /// <summary>Discord answers every message and asks now and then whether anybody is there.</summary>
    static async Task Drain(Stream pipe, CancellationToken stop) { try { while (true) { var (op, body) = await Hear(pipe, stop); if (op == 3) await Send(pipe, 4, JsonSerializer.Deserialize<JsonElement>(body), stop); if (op == 2) { pipe.Dispose(); return; } } } catch (Exception) { pipe.Dispose(); } }
    public void Dispose() { _stop.Cancel(); try { _work.Wait(1000); } catch (AggregateException) { } }
}
