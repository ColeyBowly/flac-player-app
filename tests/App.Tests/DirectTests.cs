using Faceplate.App;
using Xunit;

namespace App.Tests;

public class DirectTests
{
    static readonly (string, string)[] Outputs = [("dac", "Speakers (DAC)"), ("cable", "CABLE Input (VB-Audio Virtual Cable)"), ("steam", "Speakers (Steam Streaming Speakers)"), ("tv", "TV")];

    [Theory]
    [InlineData("dac", null, null, "steam")] // the cable may be somebody's soundboard
    [InlineData("dac", null, "cable", "cable")] // the service's app was set to it earlier
    [InlineData("steam", null, null, "cable")]
    [InlineData("dac", "tv", null, "tv")]
    [InlineData("tv", "tv", null, null)] // never the one being listened to
    [InlineData("dac", "gone", null, null)] // nor another one behind the user's back
    public void SendsServicesThroughAnOutputNobodyHears(string listening, string? chosen, string? app, string? through) => Assert.Equal(through, MainForm.PickPark(Outputs, listening, chosen, d => d == app));

    [Fact]
    public void NeedsASilentOutput() => Assert.Null(MainForm.PickPark([("dac", "Speakers (DAC)"), ("tv", "TV")], "dac", null));

    [Theory, InlineData(64), InlineData(150)]
    public void HidesTheJoinWhereSoundWentMissing(int at)
    {
        // The wave jumps from its top to its bottom part way into the piece, smeared a little as Windows' converter does.
        var x = new float[960]; for (var i = 0; i < 480; i++) { var k = Math.Clamp((i - at + 4) / 8.0, 0, 1); var w = 2 * Math.PI * 517.3 / 48000; x[2 * i] = x[2 * i + 1] = (float)(.5 * ((1 - k) * Math.Sin(w * (i - at) + Math.PI / 2) + k * Math.Sin(w * (i - at) - Math.PI / 2))); }
        var was = (float[])x.Clone(); double Step(float[] y) => Enumerable.Range(1, 479).Max(i => Math.Abs(y[2 * i] - y[2 * i - 2]));
        ProcessAudio.Mend(x); Assert.True(Step(was) > .1); Assert.True(Step(x) < .04, $"{Step(x)}"); Assert.Equal(was[..(2 * (at - 12))], x[..(2 * (at - 12))]); Assert.Equal(was[(2 * (at + 260))..], x[(2 * (at + 260))..]);
    }
}
