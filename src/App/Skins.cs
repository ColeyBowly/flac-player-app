using System.IO.Compression;
using System.Text.RegularExpressions;

namespace Faceplate.App;

/// <summary>Reads the colours out of a classic Winamp 2 skin.</summary>
static partial class Skins
{
    public static object Read(string path)
    {
        using var zip = ZipFile.OpenRead(path);
        byte[]? Get(string name)
        {
            var e = zip.Entries.FirstOrDefault(x => x.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
            if (e is null || e.Length > 8_000_000) return null;
            using var s = e.Open(); using var m = new MemoryStream(); s.CopyTo(m); return m.ToArray();
        }
        string? Text(string name) => Get(name) is { } b ? System.Text.Encoding.Latin1.GetString(b) : null;
        var vis = Rgb().Matches(Text("viscolor.txt") ?? "").Select(m => Hex(int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value))).ToList();
        var list = Text("pledit.txt") ?? "";
        string? Ple(string key) => Regex.Match(list, @"^\s*" + key + @"\s*=\s*#?([0-9a-f]{6})", RegexOptions.IgnoreCase | RegexOptions.Multiline) is { Success: true } m ? "#" + m.Groups[1].Value.ToLowerInvariant() : null;
        string? body = null;
        if (Get("main.bmp") is { } bmp)
            try
            {
                using var ms = new MemoryStream(bmp); using var img = new Bitmap(ms); long r = 0, g = 0, b = 0, n = 0;
                for (var y = 0; y < img.Height; y += 2) for (var x = 0; x < img.Width; x += 2) { var c = img.GetPixel(x, y); r += c.R; g += c.G; b += c.B; n++; }
                body = Hex((int)(r / n), (int)(g / n), (int)(b / n));
            }
            catch (ArgumentException) { }
        if (body is null && vis.Count == 0) throw new UserError("This file is not a Winamp 2 skin.");
        return new { kind = "skin", name = Path.GetFileNameWithoutExtension(path).Replace('_', ' '), body = body ?? "#3b3d5a", glass = vis.ElementAtOrDefault(0) ?? Ple("NormalBG") ?? "#000000", glow = Ple("Normal") ?? vis.ElementAtOrDefault(14) ?? "#1fe01f", hot = vis.ElementAtOrDefault(3) ?? Ple("Current") ?? "#f2c21b" };
    }
    static string Hex(int r, int g, int b) => $"#{Math.Clamp(r, 0, 255):x2}{Math.Clamp(g, 0, 255):x2}{Math.Clamp(b, 0, 255):x2}";
    [GeneratedRegex(@"^\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})", RegexOptions.Multiline)] private static partial Regex Rgb();
}

/// <summary>A failure whose message is written for the user.</summary>
sealed class UserError(string message) : Exception(message);
