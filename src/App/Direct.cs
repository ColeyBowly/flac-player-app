using System.Diagnostics;
using Faceplate.Engine;
using NAudio.CoreAudioApi;

namespace Faceplate.App;

// Direct for Spotify. Spotify plays into an output nobody listens to (VB-Audio Cable), Faceplate picks its sound up on the way there,
// before the cable's own driver touches it, and plays it through a second engine with the same output, volume and equalizer as files.
sealed partial class MainForm
{
    PlayerEngine? _direct; ProcessAudio? _passing; Spotify.Park? _park; long _quietSince, _startedAt, _parkAt; bool _givenUp;

    /// <summary>Finds the cable, unless it is itself what the user listens to.</summary>
    static Spotify.Park? FindPark(string? output)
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

    /// <summary>Called on every tick and whenever Spotify, the output or the settings change.</summary>
    async void PassOn()
    {
        try
        {
            if (Environment.TickCount64 - _parkAt > 3000)
            {
                _parkAt = Environment.TickCount64; var output = _cfg.DeviceId; var on = _cfg.Mode == OutputMode.Exclusive && !_givenUp;
                var park = on ? await Task.Run(() => FindPark(output)) : null; if (IsDisposed || _closing.IsCancellationRequested) return;
                if (park != _park) { _park = park; _engine.Configure(ForEngine(_cfg)); PushSpotify(); } await _spotify.ParkOn(park);
            }
            var ready = _park != null && _spotifyActive && _spotify.Parked ? _spotify.Audio : null; var playing = ready != null && _spotify.Now is { Playing: true };
            if (playing) _quietSince = 0; else if (_quietSince == 0) _quietSince = Environment.TickCount64;
            if (_passing != null && (ready != _passing || !playing && Environment.TickCount64 - _quietSince > 1500)) StopPassing(); // a moment's grace, so changing songs does not reopen the device
            if (_passing == null && playing)
            {
                if (_direct == null)
                {
                    _direct = new PlayerEngine(ForEngine(_cfg)); _direct.StatusChanged += () => Ui(PushSpotify);
                    _direct.TrackFailed += (_, m) => Ui(() => GiveUp(m));
                }
                _passing = ready; _startedAt = Environment.TickCount64; ready!.Begin(true); _direct.Configure(ForEngine(_cfg)); _direct.Play(new("spotify", "") { Live = ready }); PushSpotify();
            }
            else if (_passing is { } p && playing && Environment.TickCount64 - _startedAt > 8000) { if (p.Heard) _startedAt = Environment.TickCount64; else GiveUp("No sound arrived from Spotify."); }
        }
        catch (Exception e) { Store.Log(e); }
    }
    void StopPassing() { if (_passing is null) return; _passing.End(); _passing = null; _direct?.Stop(); PushSpotify(); }
    // Never leave Spotify playing where nobody can hear it.
    void GiveUp(string why)
    {
        _givenUp = true; StopPassing(); _park = null; _ = _spotify.ParkOn(null); PushSpotify();
        Toast(_spotify.Now?.From == "app" ? $"{why} Set Output back to your speakers in Spotify's settings." : $"{why} Spotify is back on the normal Windows output.", true);
    }
    void RetryPassing() { _givenUp = false; _parkAt = 0; PassOn(); }
}
