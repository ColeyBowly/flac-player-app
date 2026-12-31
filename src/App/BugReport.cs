using System.Text;
using System.Text.RegularExpressions;

namespace Faceplate.App;

/// <summary>Writes what somebody ran into, with the facts needed to look into it. It is made to be read by strangers: no names, no addresses, no song files.</summary>
static partial class BugReport
{
    [GeneratedRegex(@"(?:[A-Za-z]:|\\)\\[^\r\n""<>|?*:]*?\.(flac|mp3|wav|m4a|aac|ogg|opus|lrc|m3u8?|wsz)\b", RegexOptions.IgnoreCase)] private static partial Regex Music();
    [GeneratedRegex(@"[A-Za-z]:\\Users\\[^\\\r\n""<>|?*:]+", RegexOptions.IgnoreCase)] private static partial Regex Home();
    [GeneratedRegex(@"[\w.+-]+@[\w-]+\.[\w.-]+")] private static partial Regex Mail();
    [GeneratedRegex(@"(https?://[^\s?#]+)[?#]\S*")] private static partial Regex Query();

    /// <summary>Takes out what could tell who sent it or what they listen to.</summary>
    public static string Clean(string text, IEnumerable<string>? folders = null)
    {
        foreach (var f in (folders ?? []).Where(f => f.Length > 3).OrderByDescending(f => f.Length)) text = text.Replace(f, @"M:\music", StringComparison.OrdinalIgnoreCase);
        text = Music().Replace(text, "(a song).$1"); text = Home().Replace(text, "(home)"); text = Mail().Replace(text, "(address)"); text = Query().Replace(text, "$1");
        return Environment.UserName.Length > 2 ? Regex.Replace(text, $@"(?<!\w){Regex.Escape(Environment.UserName)}(?!\w)", "(user)", RegexOptions.IgnoreCase) : text;
    }

    /// <summary>The facts and the end of the log, ready to read or send.</summary>
    public static string Details(IEnumerable<string> facts, string log, IEnumerable<string> folders)
    {
        var lines = Clean(log, folders).Replace("\r", "").Split('\n', StringSplitOptions.RemoveEmptyEntries).TakeLast(40).Select(l => l.Length > 300 ? l[..300] + "…" : l).ToList();
        while (lines.Sum(l => l.Length + 1) > 3000) lines.RemoveAt(0);
        return string.Join('\n', facts.Select(f => "- " + Clean(f, folders))) + "\n\nLog:\n" + (lines.Count > 0 ? string.Join('\n', lines) : "(empty)");
    }

    public static string Whole(string said, string details) => $"What happened:\n{said.Trim()}\n\nDetails:\n{details}\n";

    /// <summary>GitHub's form for a new report, filled in. Links stop working near 8,000 characters, so the oldest log lines go first.</summary>
    public static string Link(string project, string said, string details)
    {
        said = said.Trim(); if (said.Length > 1500) said = said[..1500] + "…"; var title = said.Split('\n')[0].Trim(); if (title.Length > 80) title = title[..80] + "…";
        var at = details.IndexOf("\nLog:\n", StringComparison.Ordinal); var (facts, log) = at < 0 ? (details, new List<string>()) : (details[..at], details[(at + 6)..].Split('\n').ToList());
        while (true)
        {
            var body = new StringBuilder(said).Append("\n\n").Append(facts.Trim()); if (log.Count > 0) body.Append("\n\n```\n").Append(string.Join('\n', log)).Append("\n```");
            var url = $"https://github.com/{project}/issues/new?title={Uri.EscapeDataString(title)}&body={Uri.EscapeDataString(body.ToString())}";
            if (url.Length < 7500 || log.Count == 0) return url; log.RemoveAt(0);
        }
    }
}
