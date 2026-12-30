using System.Diagnostics;
using System.Drawing;
using System.IO.Compression;
using System.Text.Json;
using Faceplate.App;
using Xunit;

public sealed class FileTests : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory("faceplate").FullName;
    public void Dispose() => Directory.Delete(_dir, true);
    string Flac(string relative, params string[] tags)
    {
        var path = Path.Combine(_dir, relative); Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var i = new ProcessStartInfo("ffmpeg") { CreateNoWindow = true };
        foreach (var a in (string[])["-v", "error", "-f", "lavfi", "-i", "sine=d=1:r=96000", "-sample_fmt", "s32", "-bits_per_raw_sample", "24", .. tags.SelectMany(t => new[] { "-metadata", t }), path]) i.ArgumentList.Add(a);
        using var p = Process.Start(i)!; p.WaitForExit(); Assert.Equal(0, p.ExitCode); return path;
    }

    [Fact] public void Reads_tags_and_true_format()
    {
        var t = Library.Read(Flac("a.flac", "title=Song", "artist=Band", "album=Record", "track=7", "date=2001", "REPLAYGAIN_TRACK_GAIN=-6.50 dB"))!;
        Assert.Equal(("Song", "Band", "Record", 7, 2001, 96000, 24), (t.Title, t.Artist, t.Album, t.No, t.Year, t.Rate, t.Bits)); Assert.Equal(-6.5, t.TrackGain);
    }
    [Fact] public void Untagged_rips_are_named_from_their_folders()
    {
        var t = Library.Read(Flac(@"Some Band\1989 - Some Record\03. Some Song.flac"))!;
        Assert.Equal(("Some Song", "Some Band", "Some Record", 3, 1989), (t.Title, t.Artist, t.Album, t.No, t.Year));
    }
    [Fact] public void Scan_finds_new_changed_and_deleted_files_but_spares_offline_folders()
    {
        var a = Flac(@"m\a.flac", "title=A"); var folder = Path.Combine(_dir, "m");
        var first = Library.Scan([folder], [], _ => { }, default); var known = first.Changed.Select((t, i) => t with { Id = i + 1 }).ToList(); Assert.Single(known);
        var same = Library.Scan([folder], known, _ => { }, default); Assert.Empty(same.Changed); Assert.Empty(same.Gone);
        Directory.Move(folder, folder + "-away"); Assert.Empty(Library.Scan([folder], known, _ => { }, default).Gone); Directory.Move(folder + "-away", folder);
        File.Delete(a); Assert.Equal([a], Library.Scan([folder], known, _ => { }, default).Gone);
    }
    [Fact] public void Winamp_skin_colors_are_read()
    {
        var path = Path.Combine(_dir, "My_Skin.wsz");
        using (var zip = ZipFile.Open(path, ZipArchiveMode.Create))
        {
            void Text(string n, string s) { using var w = new StreamWriter(zip.CreateEntry(n).Open()); w.Write(s); }
            Text("VISCOLOR.TXT", string.Join("\n", Enumerable.Range(0, 24).Select(i => $"{i},{i * 2},{i * 3}, // color {i}"))); Text("Pledit.txt", "[Text]\r\nNormal=#00FF80\r\nCurrent=#FFFFFF\r\n");
            using var bmp = new Bitmap(8, 8); using (var g = Graphics.FromImage(bmp)) g.Clear(Color.FromArgb(10, 20, 30));
            using var ms = new MemoryStream(); bmp.Save(ms, System.Drawing.Imaging.ImageFormat.Bmp); using var e = zip.CreateEntry("main.bmp").Open(); e.Write(ms.ToArray());
        }
        var r = JsonSerializer.SerializeToElement(Skins.Read(path)); string S(string k) => r.GetProperty(k).GetString()!;
        Assert.Equal(("My Skin", "#0a141e", "#000000", "#00ff80", "#030609"), (S("name"), S("body"), S("glass"), S("glow"), S("hot")));
    }
}
