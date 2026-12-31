using System.Diagnostics;
using Faceplate.Engine;
using NAudio.CoreAudioApi;

namespace Faceplate.App;

// Direct for Spotify and Apple Music. They play into an output nobody listens to (VB-Audio Cable), Faceplate picks the sound up on the way there,
// before the cable's own driver touches it, and plays it through a second engine with the same output, volume and equalizer as files.
sealed partial class MainForm
{
    PlayerEngine? _direct; ProcessAudio? _passing; Streaming.Park? _park; long _quietSince, _startedAt, _parkAt, _lostSince; bool _givenUp;

    /// <summary>Finds the cable, unless it is itself what the user listens to.</summary>
    static Streaming.Park? FindPark(string? output)
    {
        try
        {
            using var all = new MMDeviceEnumerator(); if (output is null) { using var d = all.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia); output = d.ID; }
            foreach (var d in all.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active)) using (d)
                if (d.FriendlyName.StartsWith("CABLE Input")) { using var c = d.AudioClient; return d.ID == output ? null : new(d.ID, "CABLE Input", c.MixFormat.SampleRate); }
        }
        catch (System.Runtime.InteropServices.COMException) { }
        return null;
    }

    /// <summary>Called on every tick and whenever a service, the output or the settings change.</summary>
    async void PassOn()
    {
        try
        {
            if (Environment.TickCount64 - _parkAt > 3000)
            {
                _parkAt = Environment.TickCount64; var output = _cfg.DeviceId; var on = _cfg.Mode == OutputMode.Exclusive && !_givenUp;
                var park = on ? await Task.Run(() => FindPark(output)) : null; if (IsDisposed || _closing.IsCancellationRequested) return;
                if (park != _park) { _park = park; _engine.Configure(ForEngine(_cfg)); PushStream(); } foreach (var x in _streams) await x.ParkOn(park);
            }
            var ready = _park != null && _streamActive && _stream.Parked ? _stream.Audio : null; var playing = ready != null && _stream.Now is { Playing: true };
            if (playing) _quietSince = 0; else if (_quietSince == 0) _quietSince = Environment.TickCount64;
            if (_passing != null && (ready != _passing || !playing && Environment.TickCount64 - _quietSince > 1500)) StopPassing(); // a moment's grace, so changing songs does not reopen the device
            // Its sound may have been sent away without us getting hold of all of it. Then nobody would hear it, so bring it back.
            if (_park == null || !_streamActive || ready != null || _stream.Now is not { Playing: true, From: "web" }) _lostSince = 0; else if (_lostSince == 0) _lostSince = Environment.TickCount64; else if (Environment.TickCount64 - _lostSince > 5000) { _lostSince = 0; GiveUp($"{_stream.Name} could not go through Direct."); }
            if (_passing == null && playing)
            {
                if (_direct == null)
                {
                    _direct = new PlayerEngine(ForEngine(_cfg)); _direct.StatusChanged += () => Ui(PushStream);
                    _direct.TrackFailed += (_, m) => Ui(() => GiveUp(m));
                }
                _passing = ready; _startedAt = Environment.TickCount64; ready!.Begin(true); _direct.Configure(ForEngine(_cfg)); _direct.Play(new("stream", "") { Live = ready }); PushStream();
            }
            else if (_passing is { } p && playing && Environment.TickCount64 - Math.Max(_startedAt, p.LastSound) > (p.LastSound > _startedAt ? 30000 : 8000)) { GiveUp($"No sound arrived from {_stream.Name}."); }
        }
        catch (Exception e) { Store.Log(e); }
    }
    void StopPassing() { if (_passing is null) return; _passing.End(); _passing = null; _direct?.Stop(); PushStream(); }
    // Never leave a service playing where nobody can hear it.
    void GiveUp(string why)
    {
        var s = _stream; var from = s.Now?.From; _ = Note(); async Task Note() { try { Store.Log($"Direct: {why} ({from}; {await s.Look()})"); } catch (Exception e) { Store.Log($"Direct: {why} ({from}; {e.Message})"); } }
        _givenUp = true; StopPassing(); _park = null; foreach (var x in _streams) _ = x.ParkOn(null); PushStream();
        Toast(_stream.Now?.From == "app" ? $"{why} Set the {_stream.Name} app's output back to your speakers." : $"{why} {_stream.Name} is back on the normal Windows output.", true);
    }
    void RetryPassing() { _givenUp = false; _parkAt = 0; PassOn(); }
}
