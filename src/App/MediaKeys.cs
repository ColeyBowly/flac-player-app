using Faceplate.Engine;
using Windows.Media;
using Windows.Storage;
using Windows.Storage.Streams;

namespace Faceplate.App;

/// <summary>Keyboard media keys and the Windows now-playing card.</summary>
sealed class MediaKeys
{
    readonly SystemMediaTransportControls _c; string? _shown;
    public MediaKeys(IntPtr window, Action<SystemMediaTransportControlsButton> pressed)
    {
        _c = SystemMediaTransportControlsInterop.GetForWindow(window);
        _c.IsPlayEnabled = _c.IsPauseEnabled = _c.IsNextEnabled = _c.IsPreviousEnabled = _c.IsStopEnabled = true;
        _c.ButtonPressed += (_, e) => pressed(e.Button);
    }
    public async void Show(Track? t, PlayState state)
    {
        try
        {
            _c.PlaybackStatus = state switch { PlayState.Playing => MediaPlaybackStatus.Playing, PlayState.Paused => MediaPlaybackStatus.Paused, _ => MediaPlaybackStatus.Stopped };
            if (t is null || t.Path == _shown) return;
            _shown = t.Path;
            var d = _c.DisplayUpdater; d.Type = MediaPlaybackType.Music; d.MusicProperties.Title = t.Title; d.MusicProperties.Artist = t.Artist; d.MusicProperties.AlbumTitle = t.Album; d.Thumbnail = null;
            if (t.Art != null)
            {
                var file = await StorageFile.GetFileFromPathAsync(Library.ArtPath("s", t.Art));
                if (_shown != t.Path) return;
                d.Thumbnail = RandomAccessStreamReference.CreateFromFile(file);
            }
            d.Update();
        }
        catch (Exception e) { Store.Log($"Media controls: {e.Message}"); }
    }
}
