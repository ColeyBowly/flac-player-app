using System.Text.Json;

namespace Faceplate.App;

sealed record ListeningSong(string Title, string Artist, string Album, string Service, string? Art = null, string? AlbumArtist = null);

// Each row is a delta. Local clock time is kept as heard, even after a change of time zone.
// Short field names keep this under a few hundred bytes per listen. No paths or remote URLs.
sealed record Listen(DateTime At, int Ms, bool Play, string T, string A, string B, string S, string? C, string? Band);

sealed class Listening(string path)
{
    public event Action? WriteFailed;
    bool _warned;
    ListeningSong? _song;
    string? _key;
    double _position, _duration, _heard, _pending;
    bool _playing, _counted;
    long _tick;
    DateTime _at;

    public void Observe(ListeningSong? song, string? key, bool playing, double position, double duration, DateTime local, long tick)
    {
        var elapsed = (tick - _tick) / 1000d;
        bool same = _song != null && song != null && key == _key;
        bool loop = same && _playing && _duration > 0 && _position > _duration - 1.5 && position < Math.Min(1.5, _position);
        if (_playing && elapsed is > 0 and <= 5)
        {
            var advance = position - _position;
            // Exclude stalls and seeking. The previous track can finish between two polls.
            if (same && !loop && advance > 0 && advance <= elapsed + .35)
                Add(Math.Min(advance, elapsed + .025), local);
            else if ((!same || loop) && _duration > 0 && _position + elapsed + .1 >= _duration)
                Add(Math.Clamp(_duration - _position, 0, elapsed), local);
        }
        if (!same || loop) End();
        else if (!playing && _playing) Flush();
        _song = song; _key = key; _playing = playing && song != null;
        _tick = tick; _position = position; _duration = duration;
        if (loop && playing && position > 0 && position <= elapsed) Add(position, local);
    }

    void Add(double seconds, DateTime end)
    {
        if (seconds <= 0) return;
        var from = end.AddSeconds(-seconds);
        if (from.Date != end.Date)
        {
            Part((end.Date - from).TotalSeconds, from); Flush();
            Part(end.TimeOfDay.TotalSeconds, end.Date);
        }
        else Part(seconds, from);
    }
    void Part(double seconds, DateTime from)
    {
        if (seconds <= 0) return;
        if (_pending > 0 && _at.Date != from.Date) Flush();
        if (_pending == 0) _at = from;
        _pending += seconds; _heard += seconds;
        var threshold = _duration > 0 ? Math.Min(240, _duration / 2) : 240;
        if (!_counted && _heard + 1e-6 >= threshold) { Flush(true); _counted = true; }
        else if (_pending >= 240) Flush();
    }

    Listen? Row(bool play = false) => _song is { } t && _pending >= .0005 ?
        new(DateTime.SpecifyKind(_at, DateTimeKind.Unspecified), (int)Math.Round(_pending * 1000), play, t.Title, t.Artist, t.Album, t.Service, t.Art, t.AlbumArtist) : null;
    void Flush(bool play = false)
    {
        if (Row(play) is { } row)
        {
            // A leading separator isolates a torn last write from the next complete row.
            try { File.AppendAllText(path, "\n" + JsonSerializer.Serialize(row, Store.Json)); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                Store.Log(e);
                if (!_warned) { _warned = true; WriteFailed?.Invoke(); }
            }
        }
        _pending = 0;
    }
    public void End()
    {
        Flush(); _song = null; _playing = _counted = false; _heard = 0;
    }
    public void Clear()
    {
        File.Delete(path); _pending = 0; End();
    }

    // Read a fixed prefix, then include the live delta without writing another checkpoint.
    public Task<Review> Read(int year)
    {
        var pending = Row();
        var stream = File.Exists(path) ? new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete) : null;
        long length = stream?.Length ?? 0;
        IEnumerable<Listen> Rows()
        {
            if (stream != null)
            {
                using var reader = new StreamReader(stream);
                while (length > 0 && reader.ReadLine() is { } line)
                {
                    length -= System.Text.Encoding.UTF8.GetByteCount(line) + 1;
                    if (line.Length == 0) continue;
                    Listen? row;
                    try { row = JsonSerializer.Deserialize<Listen>(line, Store.Json); }
                    catch (JsonException) { continue; }
                    if (row is { Ms: > 0 and <= 300000, T.Length: > 0, A: not null, B: not null, S: "local" or "spotify" or "apple" } && row.At.Year >= 1900)
                        yield return row;
                }
            }
            if (pending != null) yield return pending;
        }
        return Task.Run(() => { using (stream) return Review.Build(Rows(), year); });
    }
}

sealed record Ranked(string Name, string By, string? Art, int Plays, double Seconds);
sealed class Review
{
    public SortedSet<int> Years { get; } = [];
    public double Seconds { get; private set; }
    public int Plays { get; private set; }
    public int Songs { get; private set; }
    public int Days { get; private set; }
    public int Run { get; private set; }
    public DateOnly Busiest { get; private set; }
    public double Peak { get; private set; }
    public double[] Months { get; } = new double[12];
    public Ranked[] Tracks { get; private set; } = [];
    public Ranked[] Artists { get; private set; } = [];
    public Ranked[] Albums { get; private set; } = [];
    public List<string> Facts { get; } = [];
    public List<Listen> Recent { get; } = [];
    public static Review Build(IEnumerable<Listen> rows, int year)
    {
        var r = new Review();
        var days = new SortedDictionary<DateOnly, double>();
        var tracks = new Dictionary<(string, string), Ranked>(); var artists = new Dictionary<string, Ranked>(); var albums = new Dictionary<(string, string), Ranked>();
        var hours = new double[24]; var first = new Dictionary<(string, string), DateOnly>(); int longest = 0; string? favourite = null;
        static void Add<K>(Dictionary<K, Ranked> list, K key, string name, string by, Listen row) where K : notnull
        {
            if (name.Length == 0) return;
            var prev = list.GetValueOrDefault(key);
            list[key] = new(name, by, prev?.Art ?? row.C, (prev?.Plays ?? 0) + 1, (prev?.Seconds ?? 0) + row.Ms / 1000d);
        }
        static Ranked[] Top(IEnumerable<Ranked> list) => [.. list.OrderByDescending(x => x.Plays).ThenByDescending(x => x.Seconds).Take(5)];
        foreach (var row in rows)
        {
            r.Years.Add(row.At.Year); if (year != 0 && row.At.Year != year) continue;
            var day = DateOnly.FromDateTime(row.At); double seconds = row.Ms / 1000d;
            days[day] = days.GetValueOrDefault(day) + seconds; r.Seconds += seconds;
            r.Months[row.At.Month - 1] += seconds; hours[row.At.Hour] += seconds;
            if (!row.Play) continue;
            r.Plays++; var song = (row.T, row.A); string band = string.IsNullOrEmpty(row.Band) ? row.A : row.Band;
            Add(tracks, song, row.T, row.A, row); Add(artists, row.A, row.A, "", row); Add(albums, (row.B, band), row.B, band, row);
            if (r.Recent.Count == 30) r.Recent.RemoveAt(0); r.Recent.Add(row);
            first.TryAdd(song, day); int span = day.DayNumber - first[song].DayNumber;
            if (span > longest) { longest = span; favourite = row.T; }
        }
        r.Recent.Reverse(); r.Songs = tracks.Count; r.Days = days.Count;
        r.Tracks = Top(tracks.Values); r.Artists = Top(artists.Values); r.Albums = Top(albums.Values);
        int last = -1, run = 0;
        foreach (var (day, time) in days)
        {
            if (time > r.Peak) { r.Peak = time; r.Busiest = day; }
            run = day.DayNumber == last + 1 ? run + 1 : 1; last = day.DayNumber; r.Run = Math.Max(r.Run, run);
        }
        if (r.Days >= 7 && r.Plays >= 20)
        {
            if (longest >= 30) r.Facts.Add($"You came back to “{favourite}” {longest} days after its first play in this period.");
            double late = hours.Take(5).Sum() / r.Seconds;
            if (late > .15) r.Facts.Add($"{late:P0} of your listening happened between midnight and 5 am.");
            int once = tracks.Values.Count(t => t.Plays == 1);
            if (once >= 10) r.Facts.Add($"You played {once:N0} songs just once. That’s {once / (double)r.Songs:P0} of the songs you heard.");
            if (r.Artists.FirstOrDefault() is { Plays: >= 5 } top && artists.Count >= 5)
                r.Facts.Add($"{top.Name} accounted for {top.Plays / (double)r.Plays:P0} of your plays.");
        }
        return r;
    }
}
