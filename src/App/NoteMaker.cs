using System.Diagnostics;
using System.Formats.Tar;
using System.Globalization;
using System.IO.Compression;
using System.Numerics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Faceplate.Engine;

namespace Faceplate.App;

/// <summary>State is none, downloading, ready or failed. Sizes are bytes still to fetch, Parts are the instruments that can be played already.</summary>
public sealed record NotesView(string State, double Progress, long Left, string[] Parts, string? Problem);

/// <summary>
/// Notes written by networks that learned from charts people made: Autochart's Fretformer 3. Autochart is a separate program that comes with Faceplate
/// and is started for one song at a time. The networks and what they run on are large, so they are fetched only when somebody asks for them.
/// </summary>
sealed partial class NoteMaker(string home, string folder, HttpMessageHandler? handler = null, string? decoder = null, Solos? solos = null)
{
    sealed record Item(string Group, string Path, string Url, long Size, string Sha256);
    public static readonly string[] Levels = ["easy", "medium", "hard", "expert"]; static readonly string[] Instruments = ["guitar", "drums", "bass"];
    /// <summary>What build.ps1 took from Autochart, laid out as it is there.</summary>
    readonly string _engine = Path.Combine(home, "engine", "engine");
    readonly Item[] _items = File.Exists(Path.Combine(home, "files.json")) ? JsonSerializer.Deserialize<Item[]>(File.ReadAllText(Path.Combine(home, "files.json")), Store.Json)! : [];
    readonly SemaphoreSlim _one = new(1, 1); CancellationTokenSource? _fetching; string? _problem; double _progress; string[]? _parts;
    public event Action? Changed;

    // ---- getting it ----
    string Place(string path) => Path.Combine(folder, path.Replace('/', Path.DirectorySeparatorChar));
    /// <summary>Files are checked when they arrive, so being there at the right size is enough afterwards. An archive leaves a small mark once unpacked.</summary>
    bool Has(Item i) => i.Path.EndsWith(".tgz") ? File.Exists(Place(i.Path) + ".done") : new FileInfo(Place(i.Path)) is { Exists: true } f && f.Length == i.Size;
    string[] Parts => _parts ??= _items.Length > 0 && File.Exists(Path.Combine(_engine, "bin", "autochart-engine.cjs")) && _items.Where(i => i.Group is "run" or "listen").All(Has) ? [.. Instruments.Where(p => _items.Where(i => i.Group == p).All(Has))] : [];
    public bool Can(string part) => Parts.Contains(part);
    public NotesView View => new(_fetching != null ? "downloading" : _items.Length > 0 && Parts.Length == Instruments.Length ? "ready" : _problem != null ? "failed" : "none", _progress, _items.Where(i => !Has(i)).Sum(i => i.Size), Parts, _problem);

    /// <summary>Fetches whatever is missing, the wanted instrument first. Stopping keeps finished files, and a file half done carries on where it stopped.</summary>
    public async Task Get(string first, CancellationToken closing)
    {
        if (_fetching != null || _items.Length == 0) return; using var stop = _fetching = CancellationTokenSource.CreateLinkedTokenSource(closing); _problem = null; _progress = 0; Changed?.Invoke();
        try
        {
            var todo = _items.Where(i => !Has(i)).OrderBy(i => i.Group == "run" ? 0 : i.Group == "listen" ? 1 : i.Group == first ? 2 : 3).ToArray(); long all = todo.Sum(i => i.Size), done = 0; var shown = -1;
            var room = new DriveInfo(Path.GetFullPath(Directory.CreateDirectory(folder).FullName)).AvailableFreeSpace; if (room < all + 500_000_000) throw new InvalidDataException($"There is not enough free space. This needs {(all + 500_000_000) / 1e9:0.0} GB.");
            using var http = new HttpClient(handler ?? new SocketsHttpHandler(), handler is null) { Timeout = Timeout.InfiniteTimeSpan, DefaultRequestHeaders = { { "User-Agent", "Faceplate" } } };
            foreach (var i in todo)
            {
                await Fetch(http, i, n => { done += n; var now = (int)(done * 200 / Math.Max(1, all)); if (now == shown) return; shown = now; _progress = Math.Clamp((double)done / all, 0, 1); Changed?.Invoke(); }, stop.Token);
                if (i.Path.EndsWith(".tgz")) await Task.Run(() => Unpack(Place(i.Path)), stop.Token); _parts = null; if (Parts.Length > 0) Changed?.Invoke();
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested) { }
        catch (Exception e) when (e is HttpRequestException or IOException or UnauthorizedAccessException or InvalidDataException or OperationCanceledException) { Store.Log($"Notes: {e.Message}"); _problem = e is InvalidDataException ? e.Message : "The download stopped. Try again to carry on where it left off."; }
        finally { _fetching = null; _parts = null; Changed?.Invoke(); }
    }
    public void Cancel() { try { _fetching?.Cancel(); } catch (ObjectDisposedException) { } }

    async Task Fetch(HttpClient http, Item i, Action<long> got, CancellationToken stop)
    {
        var file = Place(i.Path); var part = file + ".part"; Directory.CreateDirectory(Path.GetDirectoryName(file)!); long have = 0;
        for (var tries = 0; ; tries++)
        {
            try
            {
                var at = File.Exists(part) ? new FileInfo(part).Length : 0; if (at > i.Size) { File.Delete(part); at = 0; }
                if (at < i.Size)
                {
                    using var q = new HttpRequestMessage(HttpMethod.Get, i.Url); if (at > 0) q.Headers.Range = new(at, null); using var slow = CancellationTokenSource.CreateLinkedTokenSource(stop); slow.CancelAfter(60000);
                    using var r = await http.SendAsync(q, HttpCompletionOption.ResponseHeadersRead, slow.Token); r.EnsureSuccessStatusCode(); if (at > 0 && r.StatusCode != System.Net.HttpStatusCode.PartialContent) at = 0;
                    if (at != have) { got(at - have); have = at; }
                    await using var from = await r.Content.ReadAsStreamAsync(slow.Token); await using var to = new FileStream(part, at > 0 ? FileMode.Append : FileMode.Create, FileAccess.Write); var buffer = new byte[1 << 17]; int n;
                    while ((n = await from.ReadAsync(buffer, slow.Token)) > 0) { slow.CancelAfter(60000); await to.WriteAsync(buffer.AsMemory(0, n), stop); have += n; got(n); if (have > i.Size) break; }
                }
                else if (have != at) { got(at - have); have = at; }
                string sum; await using (var s = File.OpenRead(part)) sum = s.Length == i.Size ? Convert.ToHexStringLower(await SHA256.HashDataAsync(s, stop)) : ""; if (sum == i.Sha256) { File.Move(part, file, true); return; }
                if (sum != "") File.Delete(part); throw new IOException($"{i.Path} did not arrive whole.");
            }
            catch (Exception e) when (tries < 3 && !stop.IsCancellationRequested && e is HttpRequestException or IOException or OperationCanceledException && tries < 3 && !stop.IsCancellationRequested) { await Task.Delay(1000 << tries, stop); }
        }
    }
    /// <summary>Packages hold files for every system. Only the ones for this kind of PC are kept.</summary>
    static void Unpack(string file)
    {
        var to = file[..^4]; if (Directory.Exists(to)) Directory.Delete(to, true); var root = Path.GetFullPath(to) + Path.DirectorySeparatorChar;
        using (var z = new GZipStream(File.OpenRead(file), CompressionMode.Decompress)) using (var tar = new TarReader(z))
            while (tar.GetNextEntry() is { } e)
            {
                if (e.EntryType is not (TarEntryType.RegularFile or TarEntryType.V7RegularFile) || !e.Name.StartsWith("package/")) continue; var name = e.Name[8..]; if (name.StartsWith("bin/") && !name.Contains("/win32/x64/")) continue;
                var path = Path.GetFullPath(Path.Combine(root, name)); if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("The download was damaged. Try again."); Directory.CreateDirectory(Path.GetDirectoryName(path)!); e.ExtractToFile(path, true);
            }
        File.WriteAllText(file + ".done", ""); File.Delete(file);
    }
    /// <summary>Takes it all off the disk again. Notes already written stay.</summary>
    public async Task Remove() { Cancel(); await _one.WaitAsync(); try { _parts = []; if (Directory.Exists(folder)) await Task.Run(() => Directory.Delete(folder, true)); _problem = null; } finally { _parts = null; _one.Release(); Changed?.Invoke(); } }

    // ---- using it ----
    /// <summary>Has one instrument charted at one level. Listening to the song is remembered, so the first request takes the longest.</summary>
    /// <param name="take">Which of the <see cref="Takes"/> to write. Chance decides a lot, above all whether strummed chords become chords or only their lowest
    /// string, and nothing in the sound says which a person would have picked. So the player can go through a few. Every second one is made without the low end.</param>
    public async Task<Chart.Map> Write(string song, string id, string part, int level, Action<double> progress, CancellationToken stop, int take = 0)
    {
        await _one.WaitAsync(stop); var key = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(id))); var high = take % 2 == 1; var seed = take switch { 2 => 11, 3 => 23, _ => 7 }; var cache = Path.Combine(folder, "work"); var o = Path.Combine(cache, "out");
        try
        {
            if (Directory.Exists(o)) Directory.Delete(o, true); string heard = Path.Combine(cache, "songs", key[..16]), split = Path.Combine(heard, high ? "stems-high" : "stems"), beats = Path.Combine(heard, "beats"); foreach (var d in new[] { o, split, beats }) Directory.CreateDirectory(d);
            // Only the last few songs are remembered.
            Directory.SetLastWriteTimeUtc(heard, DateTime.UtcNow); foreach (var old in new DirectoryInfo(Path.Combine(cache, "songs")).GetDirectories().OrderByDescending(d => d.LastWriteTimeUtc).Skip(12)) old.Delete(true);
            using var manifest = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(_engine, "manifest.json"), stop)); var name = $"autochart.fretformer.v3-{part}-onnx"; var maker = manifest.RootElement.GetProperty("generators").EnumerateArray().First(g => g.GetProperty("id").GetString() == name);
            // Easy guitar comes out busier than the official charts unless about one note a second is asked for.
            // Left alone, busy guitar parts stay on one fret for longer than people write them.
            var knobs = new Dictionary<string, int>(); if (part == "guitar" && level != 1) knobs["movement"] = level == 0 ? 2 : 4;
            var lead = part == "guitar" && level >= 2; var pair = part == "guitar" && level == 1; var share = lead ? .88 : pair ? .7 : 1;
            async Task<string> Make(string o, double temperature, object? inpaint, Action<double> progress, bool expert = false, bool whole = false)
            {
                var cut = high && !whole; var sum = cut ? Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(id + "|high"))) : key;
                Directory.CreateDirectory(o); var ask = new { difficulty = Levels[expert ? 3 : level], temperature, topP = .98, seed, seedMode = "fixed", knobs = expert ? new() { ["movement"] = 4 } : knobs, nps = level == 0 && part == "guitar" ? 1 : (int?)null, guidanceScale = 2, timingRaw = true };
                var job = Path.Combine(o, "job.json"); await File.WriteAllTextAsync(job, JsonSerializer.Serialize(new
                {
                    schemaVersion = 1, jobId = "faceplate", generatorId = name, generatorLabel = maker.GetProperty("label").GetString(), generator = maker, engineVersion = manifest.RootElement.GetProperty("engineVersion").GetString(), audioPath = song, audioSha256 = sum, originalAudioSha256 = sum,
                    sourceTransform = new { kind = "original", leadInSilenceSeconds = 0, leadInSilenceMs = 0, key = "lead-in:0", label = "" }, outputDir = o, cacheDir = cache, demucsWorkspace = whole ? Path.Combine(heard, "stems") : split, timingWorkspace = beats, title = "Song", metadata = new { title = "Song", artist = "" }, difficulty = Levels[expert ? 3 : level],
                    generation = new { generatorId = name, controls = ask, resolved = ask }, hardwareMode = "auto", engine = new { platform = "win32", runtime = maker.GetProperty("runtime"), modelsFolder = Path.Combine(folder, "models"), modelRoots = new[] { Path.Combine(folder, "models") } }, inpaint, createdAt = 0,
                }), stop);
                var go = new ProcessStartInfo(Path.Combine(folder, "node.exe"), [Path.Combine(_engine, "bin", "autochart-engine.cjs"), "generate", "--job", job]) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = folder };
                go.Environment["NODE_PATH"] = Path.Combine(folder, "node_modules"); go.Environment["AUTOCHART_FFMPEG_PATH"] = decoder ?? Environment.ProcessPath; go.Environment[LowCut] = cut ? "150" : ""; go.Environment.Remove("NODE_OPTIONS"); go.Environment.Remove("ELECTRON_RUN_AS_NODE");
                using var p = Process.Start(go) ?? throw new InvalidOperationException("The note maker did not start."); try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
                using var _ = stop.Register(() => { try { p.Kill(true); } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { } }); var last = ""; var errors = p.StandardError.ReadToEndAsync(CancellationToken.None);
                while (await p.StandardOutput.ReadLineAsync(CancellationToken.None) is { } line) if (Tell(line, ref last) is { } v) progress(v);
                await p.WaitForExitAsync(CancellationToken.None); stop.ThrowIfCancellationRequested(); var file = Path.Combine(o, "chart", "notes.chart");
                if (p.ExitCode != 0 || !File.Exists(file)) { var said = await errors; throw new InvalidOperationException($"The note maker stopped ({p.ExitCode}). {last} {said[Math.Max(0, said.Length - 600)..]}"); }
                return await File.ReadAllTextAsync(file, stop);
            }
            // The beat is always found in the whole song, so every take and instrument shares it.
            if (high && !Directory.EnumerateFiles(beats, "beats.json", SearchOption.AllDirectories).Any()) { Directory.CreateDirectory(Path.Combine(heard, "stems")); await Make(Path.Combine(o, "whole"), .95, null, v => progress(v * .5), whole: true); }
            var text = await Make(o, .95, null, v => progress(v * share)); if (Ear.MendBeats(beats)) text = await Make(Path.Combine(o, "again"), .95, null, v => progress(v * share)); // rare, and then right for every part and level
            var ear = part == "guitar" ? await Task.Run(() => Ear.Load(split), stop) : null; float[]? pcm = null; var rate = 0;
            if (part == "guitar" && solos?.Ready == true)
                try { await Task.Run(() => { pcm = new AudioFiles().Stereo(song, 0, stop, out rate); if (ear != null) ear.Sides = solos.Sides(pcm, rate, stop); }, stop); } catch (Exception e) when (e is InvalidOperationException or IOException or Microsoft.ML.OnnxRuntime.OnnxRuntimeException) { Store.Log($"Sides: {e.Message}"); }
            var runs = lead ? Runs(text, level) : [];
            if (pair) try { return Read(text, part, level, ear: ear, expert: await Make(Path.Combine(o, "expert"), .95, null, v => progress(share + (1 - share) * Math.Max(0, v - .5) * 2), true)); } catch (InvalidOperationException e) { Store.Log($"Chords: {e.Message}"); }
            if (runs.Length == 0) return Read(text, part, level, ear: ear);
            // Solos are drawn again on their own, this time without chance, and then both drafts and the melody are weighed against each other. The song can be played without that.
            string? again = null; var tunes = new Solos.Heard?[runs.Length];
            try
            {
                again = await Make(Path.Combine(o, "solo"), 0, new { chartText = text, difficulty = Levels[level], regions = runs.Select(r => new { startTick = r.From, endTick = r.To }), knobs, tries = 1, seed }, v => progress(share + (1 - share) * v * .9));
                if (solos?.Ready == true && pcm != null) tunes = await Task.Run(() => runs.Select(r => (Solos.Heard?)solos.Hear(pcm, rate, r.Start - 1, r.End + 1.5, stop)).ToArray(), stop);
            }
            catch (Exception e) when (e is InvalidOperationException or IOException or Microsoft.ML.OnnxRuntime.OnnxRuntimeException) { Store.Log($"Solo: {e.Message}"); }
            return Read(text, part, level, again, tunes, ear);
        }
        finally { _one.Release(); }
    }
    static readonly Dictionary<string, double> Stages = new() { ["demucs"] = .04, ["timing"] = .3, ["transcription"] = .55, ["chart"] = .98 };
    static double? Tell(string line, ref string last)
    {
        try
        {
            using var d = JsonDocument.Parse(line); var e = d.RootElement; var type = e.GetProperty("type").GetString();
            if (type == "error" && e.TryGetProperty("message", out var m)) last = m.GetString() ?? ""; if (type == "stage" && Stages.TryGetValue(e.GetProperty("stage").GetString() ?? "", out var v)) return v;
            if (type == "inpaint_progress" && e.TryGetProperty("done", out var c) && e.TryGetProperty("total", out var all) && all.GetDouble() > 0) return .55 + .42 * Math.Min(1, c.GetDouble() / all.GetDouble());
            return type == "partial_chart" && e.TryGetProperty("committedBeats", out var a) && e.TryGetProperty("totalBeats", out var b) && b.GetDouble() > 0 ? .55 + .42 * Math.Min(1, a.GetDouble() / b.GetDouble()) : null;
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException) { return null; }
    }

    // ---- reading what it wrote ----
    [GeneratedRegex(@"\[(\w+)\]\s*\{([^}]*)\}")] private static partial Regex Section();
    /// <summary>Turns a .chart file, which counts in ticks of a beat, into seconds and the game's lanes.</summary>
    public static Chart.Map Read(string text, string part, int level, string? again = null, Solos.Heard?[]? heard = null, Ear? ear = null, string? expert = null)
    {
        var sections = Section().Matches(text).ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value); IEnumerable<(int At, string[] What)> Lines(string name) => NoteMaker.Lines(sections, name);
        var (res, Sec) = Clock(sections);

        var drums = part == "drums"; var track = Track(part, level); var made = Marks(Lines(track), drums); var stars = new List<double>(); foreach (var (t, w) in Lines(track)) if (w is ["S", "2", var run]) stars.AddRange([Math.Round(Sec(t) - .02, 3), Math.Round(Sec(t + int.Parse(run)) - .02, 3)]);
        var runs = part == "guitar" ? Runs(text, level) : [];
        if (level >= 2 && (again != null || heard != null))
        {
            var second = again is null ? null : Marks(NoteMaker.Lines(Section().Matches(again).ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value), track), false);
            for (var i = 0; i < runs.Length; i++) Solos.Shape(made, second, runs[i].From, runs[i].To, res, Sec, level == 3 ? .056 : .085, heard is { } all && i < all.Length ? all[i] : null);
        }
        ear?.Fill(made, res, Sec, level);
        var at = Thin([.. made.Where(n => n.Value.Bits != 0)], n => Sec(n.Key), n => n.Key % (4 * res) == 0 ? 0 : n.Key % (2 * res) == 0 ? 1 : n.Key % res == 0 ? 2 : n.Key % (res / 2) == 0 ? 3 : 4, (part, level) switch { ("guitar", 0) => .4, ("guitar", 2) => .15, ("drums", 0) => .3, ("drums", 2) => .13, (_, 0) => .5, (_, 1) => .25, _ => 0 });
        if (part == "guitar") at = Calm(at, n => Sec(n.Key), n => n.Key, n => n.Value.Bits); var o = new List<double>(at.Length * 3); int top = Chart.Lanes[level], was = 0, wasAt = -99999; var frets = drums ? [] : Frets(at, n => n.Key / (2 * res), n => n.Value.Bits, top);
        if (level > 0) ear?.Follow([.. at.Select(n => Sec(n.Key))], frets, top, t => runs.Any(r => t >= r.Start && t < r.End));
        if (level == 1 && part == "guitar" && expert != null) { var full = Marks(NoteMaker.Lines(Section().Matches(expert).ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value), Track(part, 3)), false); Pair([.. at.Select(n => n.Key)], frets, top, [.. full.Select(n => (n.Key, n.Value.Bits & 31))], res / 12); }
        // On the easier levels people only hold notes that really ring, and leave more time to reach the next one.
        var (least, rest) = part != "guitar" ? (.2, .06) : level switch { 0 => (.7, .25), 1 => (.4, .15), 2 => (.2, .1), _ => (.2, .06) };
        for (var i = 0; i < at.Length; i++)
        {
            var (t, (bits, marks, ticks)) = (at[i].Key, at[i].Value); int lanes; double held = 0;
            if (drums) { var kit = bits & 3; for (var l = 2; l < 5; l++) if ((bits >> l & 1) == 1) kit |= (marks >> l - 2 & 1) == 0 ? 4 : l == 2 ? 8 : 16; lanes = Chart.Kit(kit, level); }
            else
            {
                lanes = frets[i];
                // Quick single notes that change fret can be hammered on. The chart can turn that around for a note, or mark it as a tap.
                var quick = t - wasAt <= res * 65 / 192 && BitOperations.PopCount((uint)lanes) == 1 && (lanes & was) == 0; if ((marks & 8) != 0) quick = !quick; if ((marks & 16) != 0) quick = true;
                held = Sec(t + ticks) - Sec(t); if (i + 1 < at.Length) held = Math.Min(held, Sec(at[i + 1].Key) - Sec(t) - rest); if (held < least) held = 0; was = lanes; wasAt = t; if (quick && i > 0) lanes |= Chart.Slur;
            }
            o.AddRange([Math.Round(Sec(t), 3), lanes, Math.Round(held, 2)]);
        }
        // Beats, and which of them start a bar.
        var end = at.Length > 0 ? at[^1].Key + 8 * res : 0; var bars = new HashSet<int>(); var signs = Lines("SyncTrack").Where(l => l.What[0] == "TS").Select(l => (l.At, Top: int.Parse(l.What[1]))).ToList(); if (signs.Count == 0) signs.Add((0, 4));
        for (var i = 0; i < signs.Count; i++) for (var t = signs[i].At; t < (i + 1 < signs.Count ? signs[i + 1].At : end); t += Math.Max(1, signs[i].Top) * res) bars.Add((int)Math.Round((double)t / res));
        var beats = Enumerable.Range(0, end / res).Select(b => Math.Round(Sec(b * res), 3)).ToArray(); var gaps = beats.Zip(beats.Skip(1), (a, b) => b - a).Order().ToArray(); var levels = new double[4][]; levels[level] = [.. o];
        return new(Math.Round(60 / (gaps.Length > 0 ? gaps[gaps.Length / 2] : .5), 1), beats, bars.Count > 0 ? bars.Min() : 0, levels!) { Bars = [.. bars.Where(b => b < beats.Length).Order()], Stars = [.. stars], Solos = [.. runs.SelectMany(r => new[] { Math.Round(r.Start, 3), Math.Round(r.End, 3) })], Made = true };
    }
    static string Track(string part, int level) => char.ToUpperInvariant(Levels[level][0]) + Levels[level][1..] + (part == "drums" ? "Drums" : part == "bass" ? "DoubleBass" : "Single");
    static IEnumerable<(int At, string[] What)> Lines(Dictionary<string, string> sections, string name) { if (sections.TryGetValue(name, out var s)) foreach (var l in s.Split('\n')) if (l.Split('=', 2) is [var at, var what] && int.TryParse(at.Trim(), out var t)) yield return (t, what.Trim().Split(' ')); }
    static SortedDictionary<int, Solos.Mark> Marks(IEnumerable<(int At, string[] What)> lines, bool drums)
    {
        var made = new SortedDictionary<int, Solos.Mark>();
        foreach (var (t, w) in lines)
        {
            if (w is not ["N", var kind, var held]) continue; var k = int.Parse(kind); var (bits, marks, h) = made.GetValueOrDefault(t);
            if (k < 5 || k == 7 && !drums) { bits |= 1 << k; h = Math.Max(h, int.Parse(held)); } else if (k is 5 or 6 or (>= 66 and <= 68)) marks |= 1 << (k > 60 ? k - 66 : k - 2); made[t] = new(bits, marks, h);
        }
        return made;
    }
    /// <summary>The solos the networks found, on whole beats and in seconds.</summary>
    static (int From, int To, double Start, double End)[] Runs(string text, int level)
    {
        var sections = Section().Matches(text).ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value); var (res, sec) = Clock(sections); var o = new List<(int, int, double, double)>(); var from = -1; var lines = Lines(sections, Track("guitar", level)).ToArray();
        foreach (var (t, w) in lines)
            if (w is ["E", var e] && e.Trim('"') is "solo" or "soloend") { if (e.Trim('"') == "solo") from = t / res * res; else if (from >= 0) { var to = (t + res - 1) / res * res; if (lines.Count(l => l.At >= from && l.At < to && l.What[0] == "N") >= 8) o.Add((from, to, sec(from), sec(to))); from = -1; } }
        return [.. o];
    }
    /// <summary>How many ticks make a beat, and what turns a tick into seconds.</summary>
    static (int Res, Func<double, double> Sec) Clock(Dictionary<string, string> sections)
    {
        double Num(string s) => double.Parse(s, CultureInfo.InvariantCulture); IEnumerable<(int At, string[] What)> Lines(string name) => NoteMaker.Lines(sections, name);
        var res = sections["Song"].Split('\n').Select(l => l.Split('=')).Where(l => l[0].Trim() == "Resolution").Select(l => int.Parse(l[1].Trim())).First();
        var tempo = new List<(int Tick, double At, double Beat)>(); foreach (var (t, w) in Lines("SyncTrack")) if (w[0] == "B" && Num(w[1]) > 0) { var beat = 60000 / Num(w[1]); tempo.Add((t, tempo.Count == 0 ? 0 : tempo[^1].At + (t - tempo[^1].Tick) * tempo[^1].Beat / res, beat)); }
        if (tempo.Count == 0) tempo.Add((0, 0, .5)); double Sec(double tick) { int lo = 0, hi = tempo.Count; while (lo + 1 < hi) { var m = lo + hi >> 1; if (tempo[m].Tick <= tick) lo = m; else hi = m; } return tempo[lo].At + (tick - tempo[lo].Tick) * tempo[lo].Beat / res; }
        return (res, Sec);
    }

    /// <summary>
    /// The networks write far more open notes than people do, who start a riff's lowest note on green. So open notes become green, and where green was in use
    /// the other notes of those two beats move up a fret if there is room, which keeps the shape of the riff.
    /// </summary>
    static int[] Frets<T>(T[] notes, Func<T, int> run, Func<T, int> bits, int top)
    {
        var o = notes.Select(n => { var lanes = 0; for (var l = 0; l < 5; l++) if ((bits(n) >> l & 1) == 1) lanes |= 1 << Math.Min(l, top - 1); return lanes; }).ToArray();
        for (int a = 0, b; a < o.Length; a = b)
        {
            var used = 0; var open = false; for (b = a; b < o.Length && run(notes[b]) == run(notes[a]); b++) { used |= o[b]; open |= o[b] == 0; }
            var up = open && (used & 1) != 0 && used < 1 << top - 1 ? 1 : 0; for (var i = a; i < b; i++) o[i] = o[i] == 0 ? 1 : o[i] << up;
        }
        return o;
    }

    /// <summary>
    /// The networks write far fewer chords on Medium than people do, and not always in the right places. On Expert they know them well, so Medium has its
    /// chords where Expert has them: a single note gets a second one next to it, and a chord nobody plays there becomes its lowest note.
    /// </summary>
    internal static void Pair(int[] at, int[] frets, int top, (int At, int Lanes)[] expert, int near)
    {
        for (int i = 0, e = 0; i < at.Length && expert.Length > 0; i++)
        {
            while (e + 1 < expert.Length && Math.Abs(expert[e + 1].At - at[i]) <= Math.Abs(expert[e].At - at[i])) e++;
            if (Math.Abs(expert[e].At - at[i]) > near || frets[i] == 0) continue; var full = (uint)expert[e].Lanes; var chord = BitOperations.PopCount(full) > 1; var mine = BitOperations.PopCount((uint)frets[i]) > 1;
            if (chord && !mine) { var low = Math.Min(BitOperations.Log2((uint)frets[i]), top - 2); var wide = Math.Clamp(BitOperations.Log2(full) - BitOperations.TrailingZeroCount(full), 1, Math.Min(2, top - 1 - low)); frets[i] = 1 << low | 1 << low + wide; }
            else if (mine && !chord) frets[i] &= -frets[i];
        }
    }

    /// <summary>Spreads the notes of the easier levels out to what official charts allow, letting the strong beats keep theirs.</summary>
    static T[] Thin<T>(T[] notes, Func<T, double> at, Func<T, int> rank, double gap)
    {
        if (gap <= 0) return notes; var t = notes.Select(at).ToArray(); var keep = new bool[notes.Length];
        foreach (var i in Enumerable.Range(0, notes.Length).OrderBy(i => rank(notes[i]))) { var free = true; for (var k = i - 1; free && k >= 0 && t[k] > t[i] - gap + .01; k--) free = !keep[k]; for (var k = i + 1; free && k < t.Length && t[k] < t[i] + gap - .01; k++) free = !keep[k]; keep[i] = free; }
        return [.. notes.Where((_, i) => keep[i])];
    }

    /// <summary>
    /// The networks sometimes write a long blur of one note faster than anyone charts it: 17 a second for a minute. People write such a passage at half the
    /// speed, so every other note goes. Short bursts stay as they are.
    /// </summary>
    internal static T[] Calm<T>(T[] notes, Func<T, double> at, Func<T, int> tick, Func<T, int> shape)
    {
        var keep = Enumerable.Repeat(true, notes.Length).ToArray();
        for (int a = 0, b; a < notes.Length; a = b)
        {
            for (b = a + 1; b < notes.Length && shape(notes[b]) == shape(notes[a]) && at(notes[b]) - at(notes[b - 1]) < .1; b++) ;
            var n = b - a; if (n < 8) continue; var rate = (n - 1) / (at(notes[b - 1]) - at(notes[a])); if (!(rate >= 15 || n >= 20 && rate > 12.5)) continue;
            var steps = Enumerable.Range(a + 1, n - 1).Select(i => tick(notes[i]) - tick(notes[i - 1])).Order().ToArray(); var step = Math.Max(1, steps[steps.Length / 2]);
            for (var i = a; i < b; i++) keep[i] = (int)Math.Round((double)tick(notes[i]) / step) % 2 == 0;
        }
        return [.. notes.Where((_, i) => keep[i])];
    }

    // ---- lending it a decoder ----
    /// <summary>
    /// Autochart asks ffmpeg for a song's sound. Faceplate can read everything it plays, so it answers in ffmpeg's place:
    /// started with -i file -ar rate -ac channels -f f32le - it writes the samples to standard output.
    /// </summary>
    const string LowCut = "FACEPLATE_LOWCUT"; public const int Takes = 4;
    /// <summary>Turns everything below a pitch down by 30 dB without moving anything in time. Stereo, in place.</summary>
    public static void Thin(float[] pcm, int rate, double hz)
    {
        Parallel.For(0, 2, side =>
        {
            var low = new double[pcm.Length / 2]; for (var i = 0; i < low.Length; i++) low[i] = pcm[i * 2 + side];
            // A fourth order Butterworth low pass, there and back again.
            for (var way = 0; way < 2; way++)
            {
                foreach (var q in new[] { .5412, 1.3066 })
                {
                    double w = 2 * Math.PI * hz / rate, a = Math.Sin(w) / (2 * q), c = Math.Cos(w), g = 1 + a, b = (1 - c) / 2 / g, a1 = -2 * c / g, a2 = (1 - a) / g, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
                    for (var i = 0; i < low.Length; i++) { var x = low[i]; var y = b * (x + 2 * x1 + x2) - a1 * y1 - a2 * y2; (x2, x1, y2, y1) = (x1, x, y1, y); low[i] = y; }
                }
                Array.Reverse(low);
            }
            for (var i = 0; i < low.Length; i++) pcm[i * 2 + side] -= (float)(low[i] * .9684);
        });
    }
    public static bool Decode(string[] args)
    {
        if (args is not [.., "-f", "f32le", "-"]) return false; string After(string flag) => args[Array.IndexOf(args, flag) + 1];
        var whole = new AudioFiles().Stereo(After("-i"), 0, default, out var rate); if (int.TryParse(Environment.GetEnvironmentVariable(LowCut), out var hz)) Thin(whole, rate, hz);
        var pcm = Resample(whole, rate, int.Parse(After("-ar"))); if (After("-ac") == "1") pcm = Chart.Mono(pcm);
        using var to = Console.OpenStandardOutput(); to.Write(System.Runtime.InteropServices.MemoryMarshal.AsBytes(pcm.AsSpan())); return true;
    }
    /// <summary>Changes the rate of stereo sound with a windowed sinc, which leaves no false tones behind.</summary>
    public static float[] Resample(float[] pcm, int from, int to)
    {
        if (from == to) return pcm; int n = pcm.Length / 2, count = (int)((long)n * to / from); var o = new float[count * 2]; const int wings = 24, fine = 512; var cut = Math.Min(1, (double)to / from) * .97; var span = wings / cut;
        var table = new double[(int)(span * fine) + 2]; for (var i = 0; i < table.Length; i++) { var x = (double)i / fine; var w = x >= span ? 0 : .42 + .5 * Math.Cos(Math.PI * x / span) + .08 * Math.Cos(2 * Math.PI * x / span); table[i] = w * (x < 1e-9 ? cut : Math.Sin(Math.PI * x * cut) / (Math.PI * x)); }
        Parallel.For(0, (count + 65535) / 65536, new ParallelOptions { MaxDegreeOfParallelism = 4 }, block =>
        {
            for (var i = block * 65536; i < Math.Min(count, (block + 1) * 65536); i++)
            {
                var at = (double)i * from / to; double l = 0, r = 0; for (int k = Math.Max(0, (int)Math.Ceiling(at - span)), end = Math.Min(n - 1, (int)(at + span)); k <= end; k++) { var x = Math.Abs(k - at) * fine; var j = (int)x; var w = table[j] + (table[Math.Min(table.Length - 1, j + 1)] - table[j]) * (x - j); l += pcm[k * 2] * w; r += pcm[k * 2 + 1] * w; }
                o[i * 2] = (float)l; o[i * 2 + 1] = (float)r;
            }
        });
        return o;
    }
}
