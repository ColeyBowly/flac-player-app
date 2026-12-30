using Faceplate.Engine;
using NAudio.CoreAudioApi;
using NAudio.Wave;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Xunit;
using Xunit.Abstractions;

namespace Engine.Tests;

public class CableTests(ITestOutputHelper log)
{
    [Fact]
    public void OptionalExclusiveCable()
    {
        var renderId = Environment.GetEnvironmentVariable("FACEPLATE_CABLE_RENDER");
        var captureId = Environment.GetEnvironmentVariable("FACEPLATE_CABLE_CAPTURE");
        if (string.IsNullOrEmpty(renderId) || string.IsNullOrEmpty(captureId)) return;
        using var enumerator = new MMDeviceEnumerator();
        using var output = enumerator.GetDevice(renderId);
        using var input = enumerator.GetDevice(captureId);
        Assert.Equal("CABLE Input (VB-Audio Virtual Cable)", output.FriendlyName);
        Assert.Equal("CABLE Output (VB-Audio Virtual Cable)", input.FriendlyName);
        Assert.Equal(DataFlow.Render, output.DataFlow);
        Assert.Equal(DataFlow.Capture, input.DataFlow);
        Assert.False(Wasapi.List().Single(d => d.Id == renderId).IsDefault);
        const int rate = 48000;
        var format = new WaveFormatExtensible(rate, 16, 2);
        var pcm = new short[rate * 2];
        Random rng = new(173);
        for (int i = rate / 4; i < pcm.Length - rate / 4; i++)
            pcm[i] = (short)rng.Next(-63, 64); // peak below -54 dBFS
        using var files = new Fixtures();
        string path = files.PathFor("low.wav");
        using (var writer = new WaveFileWriter(path, format))
        {
            var raw = MemoryMarshal.AsBytes(pcm.AsSpan()).ToArray();
            writer.Write(raw, 0, raw.Length);
        }
        using var capture = input.AudioClient;
        log.WriteLine($"Capture mix {capture.MixFormat}");
        capture.Initialize(AudioClientShareMode.Exclusive, AudioClientStreamFlags.None, 500000, 0, new WaveFormatExtensible(rate, 24, 2), Guid.Empty);
        log.WriteLine("Capture initialized");
        var captureClient = capture.AudioCaptureClient;
        EngineSettings cfg = new() { DeviceId = renderId, Mode = OutputMode.Exclusive, BufferMs = 50 };
        using var sink = new Wasapi(new(rate, 16, 2), cfg, allowShared: false);
        Assert.Equal(new EndpointFormat(rate, 2, 24, 24), sink.Format);
        Assert.Equal(OutputMode.Exclusive, sink.Mode);
        using var feed = new Feed(new("test", path), new WaveDecoder(path), 0, cfg, sink, 0);
        while (feed.Fill()) { }
        Assert.All(feed.Data, x => Assert.InRange(x >> 16, -63, 63));
        var renderer = new Renderer(feed, sink, null, false);
        var actual = new int[rate * 6]; // whole 24-bit words, so stray low bits would show
        var packet = new byte[rate * 6];
        int count = 0;
        Exception? error = null;
        var thread = new Thread(() =>
        {
            try { sink.Run(renderer); }
            catch (Exception e) { error = e; }
        }) { IsBackground = true };
        capture.Start();
        thread.Start();
        try
        {
            var sw = Stopwatch.StartNew();
            while (thread.IsAlive && sw.Elapsed.TotalSeconds < 1.45)
            {
                while (captureClient.GetNextPacketSize() > 0)
                {
                    var address = captureClient.GetBuffer(out int frames, out var flags);
                    if (!flags.HasFlag(AudioClientBufferFlags.Silent))
                    {
                        Marshal.Copy(address, packet, 0, frames * 6);
                        for (int i = 0; i < frames * 2; i++)
                            actual[count + i] = (packet[i * 3] << 8 | packet[i * 3 + 1] << 16 | packet[i * 3 + 2] << 24) >> 8;
                    }
                    count += frames * 2;
                    captureClient.ReleaseBuffer(frames);
                }
                Thread.Sleep(2);
            }
        }
        finally
        {
            renderer.Halt = true;
            capture.Stop();
            Assert.True(thread.Join(2500));
        }
        if (error != null) throw new Exception("Render failed", error);
        ReadOnlySpan<int> expected = pcm.Skip(rate / 4).Take(rate * 3 / 2).Select(x => x << 8).ToArray();
        var received = actual.AsSpan(0, count);
        int offset = received.IndexOf(expected[..64]);
        log.WriteLine($"Sent {expected.Length/2} active stereo frames, captured {count/2}, first match {offset/2}, clock {renderer.Audible}.");
        Assert.True(offset >= 0, "No exact sync word in the exclusive capture.");
        int mismatch = received.Slice(offset, expected.Length).CommonPrefixLength(expected);
        Assert.Equal(expected.Length, mismatch);
    }
}
