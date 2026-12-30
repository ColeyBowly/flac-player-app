using System.Net;
using System.Security.Cryptography;
using Faceplate.App;
using Xunit;

public class UpdatesTests
{
    static UpdatesTests() { if (Environment.GetEnvironmentVariable("FACEPLATE_DATA") is null) Environment.SetEnvironmentVariable("FACEPLATE_DATA", Directory.CreateTempSubdirectory("faceplate-tests").FullName); }
    static readonly byte[] File = [.. Enumerable.Range(0, 300_000).Select(i => (byte)(i * 7))];
    sealed class GitHub(string tag, string? hash = null, string host = "https://github.com/" + Updates.Project) : HttpMessageHandler
    {
        public int Downloads; public bool Down;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage q, CancellationToken stop)
        {
            if (Down) throw new HttpRequestException("down");
            if (q.RequestUri!.Host == "api.github.com") return Ok(new StringContent($$"""{"tag_name":"{{tag}}","body":"- New","assets":[{"name":"notes.txt"},{"name":"{{Updates.Setup}}","size":{{File.Length}},"digest":"sha256:{{hash ?? Convert.ToHexString(SHA256.HashData(File)).ToLowerInvariant()}}","browser_download_url":"{{host}}/releases/download/{{tag}}/{{Updates.Setup}}"}]}"""));
            Downloads++; return Ok(new ByteArrayContent(File));
        }
        static Task<HttpResponseMessage> Ok(HttpContent c) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = c });
    }
    static string Temp => Directory.CreateTempSubdirectory().FullName;

    [Theory, InlineData("v1.0.12", "ready"), InlineData("v1.0.9", "current"), InlineData("v1.0.2", "current"), InlineData("v1.1.0", "ready"), InlineData("nightly", "current")]
    public async Task Takes_only_newer_versions(string tag, string want) { var u = new Updates(Temp, new(1, 0, 9), true, new GitHub(tag)); await u.Check(true, default); Assert.Equal(want, u.View.State); }

    [Fact] public async Task Downloads_once_and_clears_old_installers()
    {
        var d = Temp; System.IO.File.WriteAllText(Path.Combine(d, "Faceplate-1.0.8.exe"), "old"); var g = new GitHub("v1.0.10"); var u = new Updates(d, new(1, 0, 9), true, g);
        await u.Check(true, default); await u.Check(true, default); await new Updates(d, new(1, 0, 9), true, g).Check(true, default); Assert.Equal(1, g.Downloads); Assert.Equal(File, System.IO.File.ReadAllBytes(Assert.Single(Directory.GetFiles(d))));
    }
    [Fact] public async Task Refuses_a_download_that_does_not_match() { var d = Temp; var u = new Updates(d, new(1, 0, 9), true, new GitHub("v1.0.10", new string('0', 64))); await u.Check(true, default); Assert.Equal("failed", u.View.State); Assert.Empty(Directory.GetFiles(d)); Assert.False(u.Install(false)); }
    [Fact] public async Task Ignores_files_hosted_elsewhere() { var g = new GitHub("v1.0.10", null, "https://example.com/x"); var u = new Updates(Temp, new(1, 0, 9), true, g); await u.Check(true, default); Assert.Equal("current", u.View.State); Assert.Equal(0, g.Downloads); }
    [Fact] public async Task A_copy_that_was_not_installed_only_hears_about_it() { var g = new GitHub("v1.0.10"); var u = new Updates(Temp, new(1, 0, 9), false, g); await u.Check(true, default); Assert.Equal("available", u.View.State); Assert.Equal(0, g.Downloads); }
    [Fact] public async Task Being_offline_is_not_fatal() { var g = new GitHub("v1.0.10") { Down = true }; var u = new Updates(Temp, new(1, 0, 9), true, g); await u.Check(true, default); Assert.Equal("failed", u.View.State); g.Down = false; await u.Check(true, default); Assert.Equal("ready", u.View.State); }
}
