using System.Collections.Concurrent;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Security.Cryptography;

namespace Faceplate.App;

public sealed record Track
{
    public int Id { get; init; }
    public string Path { get; init; } = "";
    public string Title { get; init; } = "";
    public string Artist { get; init; } = "";
    public string AlbumArtist { get; init; } = "";
    public string Album { get; init; } = "";
    public string Genre { get; init; } = "";
    public int Year { get; init; }
    public int No { get; init; }
    public int Disc { get; init; }
    public double Dur { get; init; }
    public string Codec { get; init; } = "";
    public int Rate { get; init; }
    public int Bits { get; init; }
    public int Ch { get; init; }
    public int Kbps { get; init; }
    public string? Art { get; init; }
    public double? TrackGain { get; init; }
    public double? AlbumGain { get; init; }
    public double? TrackPeak { get; init; }
    public double? AlbumPeak { get; init; }
    /// <summary>Opened directly rather than found in a music folder.</summary>
    public bool Loose { get; init; }
    public long Size { get; init; }
    public long Modified { get; init; }
}

sealed class LibraryFile { public List<string> Folders { get; set; } = []; public List<Track> Tracks { get; set; } = []; public int NextId { get; set; } = 1; }

/// <summary>Knows every track. Mutated on the UI thread only; scans work on a snapshot.</summary>
sealed class Library
{
    static readonly HashSet<string> Types = new(StringComparer.OrdinalIgnoreCase) { ".flac", ".mp3", ".wav", ".m4a" };
    readonly LibraryFile _file = Store.Load<LibraryFile>("library.json");
    readonly Dictionary<int, Track> _byId = [];
    readonly Dictionary<string, Track> _byPath = new(StringComparer.OrdinalIgnoreCase);
    public IReadOnlyList<string> Folders => _file.Folders;
    public IReadOnlyCollection<Track> Tracks => _byId.Values;
    public Track? this[int id] => _byId.GetValueOrDefault(id);
    public Track? ByPath(string path) => _byPath.GetValueOrDefault(path);

    public Library() { foreach (var t in _file.Tracks) Put(t); }
    void Put(Track t) { _byId[t.Id] = t; _byPath[t.Path] = t; }
    void Drop(Track t) { _byId.Remove(t.Id); _byPath.Remove(t.Path); }
    public void Save() { _file.Tracks = [.. _byId.Values]; Store.Save("library.json", _file); }

    public bool AddFolder(string path)
    {
        path = Path.GetFullPath(path);
        if (_file.Folders.Contains(path, StringComparer.OrdinalIgnoreCase)) return false;
        _file.Folders.Add(path); return true;
    }
    public void RemoveFolder(string path)
    {
        _file.Folders.RemoveAll(f => f.Equals(path, StringComparison.OrdinalIgnoreCase));
        foreach (var t in Tracks.Where(t => !t.Loose && !_file.Folders.Any(f => Inside(t.Path, f))).ToList()) Drop(t);
        Save();
    }
    static bool Inside(string path, string folder) => path.StartsWith(Path.TrimEndingDirectorySeparator(folder) + "\\", StringComparison.OrdinalIgnoreCase);

    /// <summary>Forgets directly opened files that nothing refers to any more.</summary>
    public void PruneLoose(Func<Track, bool> keep) { foreach (var t in Tracks.Where(t => t.Loose && !keep(t)).ToList()) Drop(t); }

    public static bool Supported(string path) => Types.Contains(Path.GetExtension(path));
    public static IEnumerable<string> Expand(IEnumerable<string> paths) => paths.SelectMany(p =>
        Directory.Exists(p) ? Files(p).OrderBy(x => x, StringComparer.OrdinalIgnoreCase) : File.Exists(p) && Supported(p) ? [Path.GetFullPath(p)] : Enumerable.Empty<string>());
    static IEnumerable<string> Files(string folder) => Directory.EnumerateFiles(folder, "*", new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.System }).Where(Supported);

    /// <summary>Adds files opened directly. Returns their tracks in order.</summary>
    public List<Track> AddLoose(IEnumerable<Track> read)
    {
        var result = new List<Track>();
        foreach (var t in read)
        {
            if (!_byPath.TryGetValue(t.Path, out var have)) Put(have = t with { Id = _file.NextId++, Loose = !_file.Folders.Any(f => Inside(t.Path, f)) });
            result.Add(have);
        }
        Save(); return result;
    }

    public sealed record ScanResult(List<Track> Changed, List<string> Gone);

    /// <summary>Reads new and changed files. Safe on any thread. Folders that are offline are left alone.</summary>
    public static ScanResult Scan(IReadOnlyList<string> folders, IReadOnlyCollection<Track> known, Action<string> progress, CancellationToken ct)
    {
        var have = new Dictionary<string, Track>(StringComparer.OrdinalIgnoreCase);
        foreach (var t in known) have[t.Path] = t;
        var online = folders.Where(Directory.Exists).ToList();
        var files = online.SelectMany(Files).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var work = files.Where(f =>
        {
            if (!have.TryGetValue(f, out var t) || t.Loose) return true;
            try { var i = new FileInfo(f); return i.Length != t.Size || i.LastWriteTimeUtc.Ticks != t.Modified; } catch (IOException) { return false; }
        }).ToList();
        var done = 0; var changed = new ConcurrentBag<Track>();
        Parallel.ForEach(work, new ParallelOptions { MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount / 2, 1, 6), CancellationToken = ct }, f =>
        {
            if (Read(f) is { } t) changed.Add(t);
            var n = Interlocked.Increment(ref done);
            if (n % 10 == 0 || n == work.Count) progress($"Read {n} of {work.Count} files");
        });
        var gone = known.Where(t => !t.Loose && online.Any(o => Inside(t.Path, o)) && !files.Contains(t.Path)).Select(t => t.Path).ToList();
        return new([.. changed.OrderBy(t => t.Path, StringComparer.OrdinalIgnoreCase)], gone);
    }

    public bool Apply(ScanResult r)
    {
        foreach (var p in r.Gone) if (_byPath.TryGetValue(p, out var t)) Drop(t);
        foreach (var t in r.Changed)
            if (_file.Folders.Any(f => Inside(t.Path, f))) Put(t with { Id = _byPath.TryGetValue(t.Path, out var old) ? old.Id : _file.NextId++, Loose = false });
        if (r.Changed.Count + r.Gone.Count == 0) return false;
        Save(); return true;
    }

    public static Track? Read(string path)
    {
        try
        {
            var info = new FileInfo(path);
            var ext = Path.GetExtension(path).ToLowerInvariant();
            var t = new Track { Path = path, Size = info.Length, Modified = info.LastWriteTimeUtc.Ticks, Title = Path.GetFileNameWithoutExtension(path), Artist = "Unknown artist", Album = Path.GetFileName(Path.GetDirectoryName(path)) ?? "", Codec = ext[1..].ToUpperInvariant() };
            t = FromFolders(t);
            try
            {
                using var f = TagLib.File.Create(new SharedFile(path));
                var g = f.Tag; var p = f.Properties;
                var codec = ext switch { ".m4a" => p.Codecs.Any(c => c.Description?.Contains("alac", StringComparison.OrdinalIgnoreCase) == true || c.Description?.Contains("lossless", StringComparison.OrdinalIgnoreCase) == true) ? "ALAC" : "AAC", _ => t.Codec };
                var artist = Text(g.JoinedPerformers) ?? Text(g.JoinedAlbumArtists) ?? t.Artist;
                t = t with
                {
                    Title = Text(g.Title) ?? t.Title, Artist = artist, AlbumArtist = Text(g.JoinedAlbumArtists) ?? "", Album = Text(g.Album) ?? t.Album, Genre = Text(g.JoinedGenres) ?? "",
                    Year = g.Year > 0 ? (int)g.Year : t.Year, No = g.Track > 0 ? (int)g.Track : t.No, Disc = (int)g.Disc, Dur = p.Duration.TotalSeconds, Codec = codec, Rate = p.AudioSampleRate, Ch = p.AudioChannels, Kbps = p.AudioBitrate,
                    Bits = codec is "MP3" or "AAC" ? 0 : p.BitsPerSample,
                    TrackGain = Num(g.ReplayGainTrackGain), AlbumGain = Num(g.ReplayGainAlbumGain), TrackPeak = Num(g.ReplayGainTrackPeak), AlbumPeak = Num(g.ReplayGainAlbumPeak),
                    Art = Art(g.Pictures.Where(x => x.Data?.Count > 0).OrderByDescending(x => x.Type == TagLib.PictureType.FrontCover).FirstOrDefault()?.Data.Data ?? FolderArt(path)),
                };
            }
            catch (Exception e) when (e is TagLib.CorruptFileException or TagLib.UnsupportedFormatException or ArgumentException or OverflowException or IndexOutOfRangeException or NullReferenceException) { Store.Log($"{path}: {e.Message}"); }
            return t;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Store.Log($"{path}: {e.Message}"); return null; }
    }
    /// <summary>Untagged rips usually sit in "Artist\\1989 - Album\\01. Title". Used only where tags are missing.</summary>
    static Track FromFolders(Track t)
    {
        var name = System.Text.RegularExpressions.Regex.Match(t.Title, @"^(\d{1,3})(?:\.\s*|\s+-\s+|\s+)(.+)$"); if (!name.Success) return t;
        var album = Path.GetDirectoryName(t.Path)!; var artist = Path.GetDirectoryName(album);
        var year = System.Text.RegularExpressions.Regex.Match(t.Album, @"^\(?((?:19|20)\d\d)\)?\s*-?\s*(.+)$");
        t = t with { No = int.Parse(name.Groups[1].Value), Title = name.Groups[2].Value };
        return year.Success ? t with { Year = int.Parse(year.Groups[1].Value), Album = year.Groups[2].Value, Artist = Text(Path.GetFileName(artist)) ?? t.Artist } : t;
    }
    /// <summary>Any words stored in the file, timed or not.</summary>
    public static List<string> Lyrics(string path)
    {
        try
        {
            using var f = TagLib.File.Create(new SharedFile(path)); var all = new List<string>();
            if (f.GetTag(TagLib.TagTypes.Xiph) is TagLib.Ogg.XiphComment x) foreach (var k in new[] { "SYNCEDLYRICS", "LYRICS", "UNSYNCEDLYRICS" }) all.AddRange(x.GetField(k));
            if (!string.IsNullOrWhiteSpace(f.Tag.Lyrics)) all.Add(f.Tag.Lyrics); return all;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or TagLib.CorruptFileException or TagLib.UnsupportedFormatException) { return []; }
    }
    /// <summary>The recording's international code, when the file is tagged with one.</summary>
    public static string Isrc(string path)
    {
        try { using var f = TagLib.File.Create(new SharedFile(path)); return f.Tag.ISRC ?? ""; } catch (Exception e) when (e is IOException or UnauthorizedAccessException or TagLib.CorruptFileException or TagLib.UnsupportedFormatException) { return ""; }
    }
    /// <summary>Reads without locking the file, so tag editors and other players can use it at the same time.</summary>
    sealed class SharedFile(string path) : TagLib.File.IFileAbstraction
    {
        public string Name => path;
        public Stream ReadStream { get; } = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        public Stream WriteStream => throw new NotSupportedException();
        public void CloseStream(Stream s) => s.Dispose();
    }
    static string? Text(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    static double? Num(double d) => double.IsFinite(d) ? d : null;

    static byte[]? FolderArt(string path)
    {
        var dir = Path.GetDirectoryName(path)!;
        foreach (var n in new[] { "cover.jpg", "folder.jpg", "front.jpg", "cover.png", "folder.png" })
            if (File.Exists(Path.Combine(dir, n))) return File.ReadAllBytes(Path.Combine(dir, n));
        return null;
    }

    static readonly ConcurrentDictionary<string, Lazy<bool>> Pics = new();
    public static string ArtPath(string size, string hash) => Path.Combine(Store.CacheDir("art"), $"{hash}-{size}.jpg");
    static string? Art(byte[]? data)
    {
        if (data is null) return null;
        var hash = Convert.ToHexString(SHA256.HashData(data))[..20];
        return Pics.GetOrAdd(hash, _ => new(() =>
        {
            if (File.Exists(ArtPath("s", hash)) && File.Exists(ArtPath("l", hash))) return true;
            try
            {
                using var ms = new MemoryStream(data); using var img = Image.FromStream(ms);
                Shrink(img, 320, ArtPath("s", hash)); Shrink(img, 1200, ArtPath("l", hash)); return true;
            }
            catch (Exception e) when (e is ArgumentException or OutOfMemoryException or System.Runtime.InteropServices.ExternalException or IOException) { Store.Log($"Cover art: {e.Message}"); return false; }
        })).Value ? hash : null;
    }
    static void Shrink(Image img, int max, string path)
    {
        var k = Math.Min(1.0, max / (double)Math.Max(img.Width, img.Height));
        using var b = new Bitmap(Math.Max(1, (int)(img.Width * k)), Math.Max(1, (int)(img.Height * k)), PixelFormat.Format24bppRgb);
        using (var g = Graphics.FromImage(b)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.DrawImage(img, new Rectangle(0, 0, b.Width, b.Height)); }
        using var q = new EncoderParameters(1); q.Param[0] = new(System.Drawing.Imaging.Encoder.Quality, 90L);
        b.Save(path + ".tmp", ImageCodecInfo.GetImageEncoders().First(e => e.FormatID == ImageFormat.Jpeg.Guid), q);
        File.Move(path + ".tmp", path, true);
    }
}
