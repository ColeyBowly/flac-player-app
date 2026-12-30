<img src="assets/icon.svg" width="64" height="64" alt="">

# Faceplate

A Windows music player for FLAC (and MP3, WAV, M4A) with direct-to-DAC playback, live visualizers and themes you can take apart. Built in the spirit of Winamp.

## Install

Download [Faceplate-Setup.exe](https://github.com/ColeyBowly/flac-player-app/releases/latest/download/Faceplate-Setup.exe) and run it. Needs Windows 10 2004 or later. Windows may warn that it does not know the app, because it is not signed: choose **More info**, then **Run anyway**.

Faceplate then keeps itself up to date. It downloads new versions in the background, shows an **Update** button, and otherwise installs them when you close it. The switch for this is under Output.

## Build and run

Needs [Node](https://nodejs.org) and the .NET 10 SDK.

    powershell -ExecutionPolicy Bypass -File build.ps1
    publish\Faceplate\Faceplate.exe

Every push to `master` that changes more than text files is built, tested and released by GitHub (`.github/workflows/release.yml`), and installed copies pick it up within a few hours. `setup.iss` is the installer. Open files by dropping them on the window or passing them on the command line.

## Sound

- **Direct** output opens the device in WASAPI exclusive mode at the file's own sample rate, skipping the Windows mixer.
- With volume at Full, and the equalizer and loudness options off, the file's samples reach the device unchanged. The display then says **Bit-perfect**. If anything alters the signal, it says what.
- Volume, EQ and loudness run in 64-bit and are dithered on the way out.
- Tracks of the same format play gaplessly.
- First launch starts in **Shared** at -20 dB, because direct output ignores the Windows volume slider. Turn your amp or headphones down before choosing Full.
- While Direct is playing, other apps are silent on that device. The **Direct** button beside the volume switches it on and off.

## Spotify

The Spotify tab is Spotify's own web player: sign in there as you would in a browser. If the Spotify desktop app is playing instead, Faceplate shows and controls that. Either way the transport buttons, media keys and visualizers follow whatever started last. 

With Direct on and [VB-Audio Cable](https://vb-audio.com/Cable/) installed, Spotify goes through Direct too, with the same volume, equalizer and visualizers. The tab does this by itself. For the desktop app, set its Output to "CABLE Input" (Settings, Playback) and leave its own Exclusive Mode off, because Faceplate cannot hear it there. The cable only gives Spotify somewhere silent to play: Faceplate takes the sound from Windows before the cable's driver, which resamples badly. It holds a quarter of a second in reserve and matches the two clocks by trimming silence, or single frames when there is none. Without the cable, or in Shared, Spotify plays through Windows as usual.

Right-click songs and choose **Add to playlists** to tick any number of playlists at once, including your Spotify ones. Spotify playlists need a one-time setup, which the picker walks you through: create an app in the [Spotify dashboard](https://developer.spotify.com/dashboard) (this needs Premium) with the redirect URI `http://127.0.0.1:43821/callback`, then paste its Client ID. Songs are matched by recording code, title, artist and length, and Faceplate asks when it is not sure. The sign-in is stored encrypted for your Windows account.

## Apple Music

The Apple Music tab is Apple's own web player: sign in there with your Apple Account. Playback, the display, lyrics, visualizers and Direct work as they do for Spotify, and the Apple Music app is picked up too. Adding songs to Apple playlists is not included, because Apple's playlist access needs a paid developer membership.

## Lyrics

The Lyrics tab follows the song and jumps to any line you click. The current line also shows over the visualizer and in full screen (L hides it). Words come from a `.lrc` file beside the song, then the song's own tags, then [LRCLIB](https://lrclib.net), a free public library. An online lookup sends the title, artist, album and length, and can be turned off under Options in the tab.

## Game

**Game** (or G) turns the song you picked into a five-lane rhythm game. Faceplate listens to the whole file first and finds the struck notes, the beat and the tune. Bars that sound alike are treated as one riff and always get the same notes, the frets go up and down with the tune, and the easier levels keep the beat and drop the detail. Pick the whole song, or just its guitar, bass, drums or vocals: the first time, the song is taken apart in the background, which takes 10 to 20 seconds. It works with your own files only, because streams cannot be read ahead.

- Keys are A S J K L and can be changed.
- Stars fill the power bar. From half full, Space doubles the score until it runs out.
- **Strum** plays like a guitar: hold the frets and strum with the up or down arrow. Notes with a plain white top and no black ring can be hammered on or pulled off without a strum.
- **Lefty flip** mirrors the neck. **Camera** sets how far you look down on it, and is on the pause screen too, where you can see it change.
- **Calibrate** measures how late your sound and your screen are: tap along to clicks, then to notes, and check or adjust the two numbers before saving.
- Guitar controllers are recognised by themselves when Windows sees them as one. Tilt or Back sets off the power, and the whammy bar fills it on held stars. **Set up controller** teaches Faceplate any other kind.

## Sculpted themes

The pieces on the frame react to the music, and each theme brings its own visualizer unless **Match the theme** is off in Visuals.

The skull in Hive sings along. Faceplate separates the voice from each song once, in the background, with [Spleeter](https://github.com/deezer/spleeter) (MIT, in the [ONNX conversion](https://huggingface.co/Best-Practice/spleeter-4stems-onnx) by Best-Practice, Apache-2.0), and keeps only how open the mouth should be. Streams cannot be looked at ahead, so there it follows the middle of the mix and the timed lyrics.

Hive, Lazy tabby, Deep space and Dash 2001 use artwork modelled in Blender by `art/make_skins.py`. The notes and buttons in the game come from `art/make_gems.py`. Run `art/render.ps1` to render them again.

## Layout

| Path | What it is |
| --- | --- |
| `src/Engine` | Decoding, DSP and WASAPI output. `Contract.cs` is its public surface. |
| `src/App` | Window, library, queue, media keys |
| `art` | Generator for the sculpted themes |
| `ui` | Interface, themes and visualizers (Preact, WebGL) |
| `tests` | `dotnet test tests/Engine.Tests` and `dotnet test tests/App.Tests` (ffmpeg must be on PATH) |

Settings are in `%APPDATA%\Faceplate`. Covers, waveforms and the log are in `%LOCALAPPDATA%\Faceplate` and can be deleted at any time.

Milkdrop presets are rendered by [Butterchurn](https://github.com/jberg/butterchurn) (MIT). The segment clock uses [DSEG](https://github.com/keshikan/DSEG) and the interface uses Archivo (both OFL).
