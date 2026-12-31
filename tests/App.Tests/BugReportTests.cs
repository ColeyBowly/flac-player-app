using Faceplate.App;
using Xunit;

namespace App.Tests;

public class BugReportTests
{
    [Fact]
    public void LeavesOutNamesAddressesAndSongs()
    {
        var t = BugReport.Clean("""
            2026-01-01T10:00:00 C:\Users\Sam Smith\Music\Some Band\01. Zanzibar.flac: FLAC stream not found
            D:\Tunes\Private\x.mp3 and \\server\share\b c.m4a failed for sam@example.com
               at Faceplate.App.MainForm.StartWeb() in C:\Users\Sam Smith\code\MainForm.cs:line 5
            GET https://example.com/v1/items?token=abc&x=1: 500
            E:\Odd Folder\cover.jpg
            """, [@"E:\Odd Folder"]);
        foreach (var bad in new[] { "Sam", "Some Band", "Zanzibar", "Tunes", "Private", "server", "example.com for", "sam@", "token", "Odd Folder" }) Assert.DoesNotContain(bad, t, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("(a song).flac: FLAC stream not found", t); Assert.Contains("MainForm.cs:line 5", t); Assert.Contains("https://example.com/v1/items", t); Assert.Contains("10:00:00", t);
    }

    [Fact]
    public void KeepsTheNewestOfALongLogAndALinkThatWorks()
    {
        var log = string.Join("\n", Enumerable.Range(0, 500).Select(i => $"line {i} " + new string('é', 90)));
        var d = BugReport.Details(["Faceplate 1.2.3", "Windows 11"], log, []);
        Assert.Contains("- Faceplate 1.2.3", d); Assert.Contains("line 499 ", d); Assert.DoesNotContain("line 400 ", d); Assert.InRange(d.Length, 1000, 3300);
        var url = BugReport.Link("a/b", "No sound & a crash\nsecond line", d);
        Assert.InRange(url.Length, 1000, 7500); Assert.StartsWith("https://github.com/a/b/issues/new?title=No%20sound%20%26%20a%20crash&body=", url); Assert.Contains("line%20499", url); Assert.Equal(url, new Uri(url).AbsoluteUri);
        Assert.Contains("(empty)", BugReport.Details(["x"], "", []));
    }
}
