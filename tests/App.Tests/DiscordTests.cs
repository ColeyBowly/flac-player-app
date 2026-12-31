using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using Faceplate.App;
using Xunit;

namespace App.Tests;

public class DiscordTests
{
    static async Task<(int Op, JsonElement Body)> Hear(Stream s) { var h = new byte[8]; using var c = new CancellationTokenSource(8000); await s.ReadExactlyAsync(h, c.Token); var b = new byte[BitConverter.ToInt32(h, 4)]; await s.ReadExactlyAsync(b, c.Token); return (BitConverter.ToInt32(h), JsonDocument.Parse(b).RootElement); }
    static async Task Say(Stream s, int op, string body) { var b = Encoding.UTF8.GetBytes(body); await s.WriteAsync((byte[])[.. BitConverter.GetBytes(op), .. BitConverter.GetBytes(b.Length), .. b]); }

    [Fact]
    public async Task TellsDiscordAboutTheSongAndTakesItBackWhenPausedOrSwitchedOff()
    {
        var name = "faceplate-test-" + Guid.NewGuid().ToString("n") + "-"; using var server = new NamedPipeServerStream(name + "1", PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
        using var d = new Discord("42", name, .05); var song = new Discord.Song("Song", "Band", "Album", true, 10, 200); d.Show(false, song); d.Show(true, song); await server.WaitForConnectionAsync(new CancellationTokenSource(8000).Token);
        var (op, hello) = await Hear(server); Assert.Equal(0, op); Assert.Equal("42", hello.GetProperty("client_id").GetString()); await Say(server, 1, """{"evt":"READY"}""");
        var a = (await Hear(server)).Body.GetProperty("args").GetProperty("activity"); Assert.Equal("Song", a.GetProperty("details").GetString()); Assert.Equal("Band", a.GetProperty("state").GetString()); Assert.Equal(2, a.GetProperty("type").GetInt32());
        var t = a.GetProperty("timestamps"); Assert.Equal(200000, t.GetProperty("end").GetInt64() - t.GetProperty("start").GetInt64());
        await Say(server, 3, """{"n":1}"""); Assert.Equal(4, (await Hear(server)).Op); // still there
        d.Show(true, song with { Position = 10.4 }); d.Show(true, song with { Playing = false }); a = (await Hear(server)).Body.GetProperty("args"); Assert.False(a.TryGetProperty("activity", out var gone) && gone.ValueKind != JsonValueKind.Null);
        d.Show(true, song with { Title = "Next", Position = 0 }); Assert.Equal("Next", (await Hear(server)).Body.GetProperty("args").GetProperty("activity").GetProperty("details").GetString());
        d.Show(false, song); Assert.Equal("SET_ACTIVITY", (await Hear(server)).Body.GetProperty("cmd").GetString()); Assert.Equal(0, await server.ReadAsync(new byte[1])); // and hangs up
    }
    [Fact]
    public void KeepsLinesToWhatDiscordAccepts()
    {
        var s = new Discord.Song("X", "", new string('a', 300), true, 0, 0); var a = JsonSerializer.SerializeToElement(Discord.Activity(s, 5000)); Assert.Equal(2, a.GetProperty("details").GetString()!.Length); Assert.Equal(JsonValueKind.Null, a.GetProperty("state").ValueKind); Assert.Equal(128, a.GetProperty("assets").GetProperty("large_text").GetString()!.Length);
        Assert.Null(Discord.Activity(s with { Playing = false }, 0)); Assert.Null(Discord.Activity(null, 0));
    }
}
