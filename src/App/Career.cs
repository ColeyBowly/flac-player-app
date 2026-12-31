namespace Faceplate.App;

sealed record GameResult(string Part, int Level, int Score, double Accuracy, int Streak, bool FullCombo, int Stars)
{
    public bool Valid() => Part is "everything" or "guitar" or "bass" or "drums" or "vocals"
        && Level is >= 0 and <= 3 && Score >= 0 && Accuracy is >= 0 and <= 1 && Streak >= 0 && Stars is >= 1 and <= 5;
}

sealed class Career
{
    // Library IDs survive rescans and tag changes. Keep the last known label
    // for songs that have since been removed from the library.
    internal sealed record Entry(int Id, string Title, string Artist, GameResult Result);
    readonly Dictionary<(int, string, int), Entry> best = [];
    readonly string file;

    public Career(string file = "career.json")
    {
        this.file = file;
        foreach (var row in Store.Load<List<Entry>>(file))
            if (row is { Id: > 0, Title: not null, Artist: not null, Result: not null } && row.Result.Valid()) Keep(row);
    }

    bool Keep(Entry row)
    {
        var r = row.Result;
        var key = (row.Id, r.Part, r.Level);
        if (best.TryGetValue(key, out var was) && (r.Score, r.FullCombo, r.Accuracy, r.Streak)
            .CompareTo((was.Result.Score, was.Result.FullCombo, was.Result.Accuracy, was.Result.Streak)) <= 0) return false;
        best[key] = row;
        return true;
    }

    public bool Record(Track t, GameResult result)
    {
        if (!result.Valid() || !Keep(new(t.Id, t.Title, t.Artist, result))) return false;
        Store.Save(file, best.Values.ToArray());
        return true;
    }

    public IEnumerable<Entry> Rows(Func<int, Track?> find)
    {
        foreach (var row in best.Values)
            yield return find(row.Id) is { } t ? row with { Title = t.Title, Artist = t.Artist } : row;
    }
}
