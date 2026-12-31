using Faceplate.App;
using Xunit;

namespace App.Tests;

public class MixTests
{
    static float[] Tone(int frequency, double gain, bool pulse = false) => SoundProfile.Measure(
        [.. Enumerable.Range(0, 8 * SoundProfile.Rate).Select(i => (float)(gain * Math.Sin(2 * Math.PI * frequency * i / SoundProfile.Rate) * (pulse && i % 6000 >= 1200 ? .01 : 1)))], () => { });

    [Fact] public void Measures_pitch_brightness_level_dynamics_and_attacks()
    {
        var middle = Tone(440, .5); var high = Tone(1760, .25); var beat = Tone(440, .5, true);
        Assert.InRange(middle[1], -9.1, -8.9);
        Assert.InRange(high[1] - middle[1], -6.1, -5.9);
        Assert.InRange(middle[3], 435, 445); Assert.True(high[3] > 1700);
        Assert.Equal(9, Array.IndexOf(middle[^12..], middle[^12..].Max()));
        Assert.InRange(beat[0], 119, 121); Assert.True(beat[2] > 30); Assert.True(beat[4] > middle[4]);
        Assert.All(Tone(440, 0), v => Assert.True(float.IsFinite(v)));
    }

    [Fact] public async Task Pauses_for_games_and_reuses_finished_work_after_restart()
    {
        var folder = Directory.CreateTempSubdirectory();
        var path = Path.Combine(folder.FullName, "tone.wav"); var cache = Path.Combine(folder.FullName, "profiles");
        try
        {
            using (var w = new BinaryWriter(File.Create(path)))
            {
                w.Write("RIFF"u8); w.Write(24036); w.Write("WAVEfmt "u8); w.Write(16); w.Write((short)1); w.Write((short)1);
                w.Write(12000); w.Write(24000); w.Write((short)2); w.Write((short)16); w.Write("data"u8); w.Write(24000);
                for (int i = 0; i < 12000; i++) w.Write((short)(8000 * Math.Sin(i * .2)));
            }
            var t = new Track { Id = 1, Path = path, Modified = 1, Size = 24044 };
            using var first = new CancellationTokenSource();
            var mixes = new MixLibrary(cache, first.Token);
            mixes.Pause(false, true); mixes.Update([t]);
            await Task.Delay(120); Assert.False(File.Exists(cache));
            mixes.Pause(true, false); await Task.Delay(120); Assert.False(File.Exists(cache));
            mixes.Pause(false, false);
            Assert.True(SpinWait.SpinUntil(() => mixes.Progress.Ready == 1, 5000));
            first.Cancel(); File.Delete(path); File.AppendAllText(cache, "\n{");
            using var next = new CancellationTokenSource();
            var reopened = new MixLibrary(cache, next.Token);
            reopened.Pause(true, false); reopened.Update([t]);
            Assert.True(SpinWait.SpinUntil(() => reopened.Progress.Ready == 1, 5000));
            Assert.Equal(1, Assert.Single(await reopened.Make("calm", [])));
            reopened.Update([t with { Modified = 2 }]); reopened.Pause(false, false);
            Assert.True(SpinWait.SpinUntil(() => reopened.Progress.Failed == 1, 5000));
            Assert.Empty(await reopened.Make("calm", [])); next.Cancel();
        }
        finally { folder.Delete(true); }
    }

    [Fact] public void Neighbours_stay_close_without_repeats_or_three_by_one_artist()
    {
        var pool = Enumerable.Range(1, 90).Select(i => (new Track { Id = i, Artist = i % 4 == 0 ? "B" : "A" },
            Enumerable.Repeat(i > 30 ? 100f : i * .01f, SoundProfile.Count).ToArray())).ToArray();
        int[] Mix(int seed) => SmartMix.Make(pool, "like", [1], new Random(seed));
        var mix = Mix(1);
        Assert.InRange(mix.Length, 6, 25); Assert.DoesNotContain(1, mix); Assert.Distinct(mix);
        Assert.All(mix.Take(6), id => Assert.True(id <= 30));
        for (int i = 2; i < mix.Length; i++) Assert.True(mix[(i - 2)..(i + 1)].Select(id => pool[id - 1].Item1.Artist).Distinct().Count() > 1);
        Assert.NotEqual(mix, Mix(2));
        foreach (var p in pool) p.Item2[0] *= 10000;
        Assert.Equal(mix, Mix(1));
        Assert.Empty(SmartMix.Make(pool, "like", [999], new Random()));
        Assert.Equal(2, SmartMix.Make(pool.Where(p => p.Item1.Artist == "A").ToArray(), "calm", [], new Random()).Length);
    }
}
