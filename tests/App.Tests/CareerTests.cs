using Faceplate.App;
using Xunit;

namespace App.Tests;

public class CareerTests
{
    static CareerTests()
    {
        if (Environment.GetEnvironmentVariable("FACEPLATE_DATA") is null)
            Environment.SetEnvironmentVariable("FACEPLATE_DATA", Directory.CreateTempSubdirectory("faceplate-tests").FullName);
    }
    readonly string file = $"career-{Guid.NewGuid():N}.json";
    readonly Track song = new() { Id = 7, Title = "Before" };
    readonly GameResult result = new("guitar", 2, 12000, .93, 51, false, 4);

    [Fact]
    public void BestRunPersistsThroughRetag()
    {
        var book = new Career(file);
        Assert.True(book.Record(song, result));
        Assert.False(book.Record(song, result with { Score = 180 }));
        Assert.True(book.Record(song, result with { Level = 3 }));
        Assert.True(book.Record(song, result with { Part = "bass" }));
        Assert.True(book.Record(song with { Id = 8 }, result));
        var rows = new Career(file).Rows(id => id == 7 ? song with { Title = "After" } : null).ToList();
        Assert.Equal(16, rows.Sum(x => x.Result.Stars));
        Assert.Equal(result, Assert.Single(rows, x => x.Title == "After" && x.Result.Level == 2 && x.Result.Part == "guitar").Result);
    }

    [Fact]
    public void CorruptionIsRecoverable()
    {
        var path = Path.Combine(Store.Data, file);
        File.WriteAllText(path, "[{");
        var book = new Career(file);
        Assert.Empty(book.Rows(_ => null));
        Assert.True(File.Exists(path + ".bad"));
        Assert.False(book.Record(song, result with { Accuracy = double.NaN }));
        Assert.False(book.Record(song, result with { Stars = 6 }));
        Assert.True(book.Record(song, result));
        File.WriteAllText(path, "[null,{}," + File.ReadAllText(path)[1..]);
        Assert.Equal(result, Assert.Single(new Career(file).Rows(_ => null)).Result);
    }
}
