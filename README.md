<img src="assets/icon.svg" width="64" height="64" alt="">

# Faceplate

A Windows music player for FLAC (and MP3, WAV, M4A) with direct-to-DAC playback, live visualizers and themes you can take apart. Built in the spirit of Winamp.

## Build and run

Needs Windows 10 2004 or later, [Node](https://nodejs.org) and the .NET 10 SDK.

    powershell -ExecutionPolicy Bypass -File build.ps1
    publish\Faceplate\Faceplate.exe

Open files by dropping them on the window or passing them on the command line.

## Sound

- **Direct** output opens the device in WASAPI exclusive mode at the file's own sample rate, skipping the Windows mixer.
- With volume at Full, and the equalizer and loudness options off, the file's samples reach the device unchanged. The display then says **Bit-perfect**. If anything alters the signal, it says what.
- Volume, EQ and loudness run in 64-bit and are dithered on the way out.
- Tracks of the same format play gaplessly.
- First launch starts at -20 dB, because direct output ignores the Windows volume slider. Turn your amp or headphones down before choosing Full.
- While Direct is playing, other apps are silent on that device. Choose **Shared** under Output to mix with them.

## Layout

| Path | What it is |
| --- | --- |
| `src/Engine` | Decoding, DSP and WASAPI output. `Contract.cs` is its public surface. |
| `src/App` | Window, library, queue, media keys |
| `ui` | Interface, themes and visualizers (Preact, WebGL) |
| `tests` | `dotnet test tests/Engine.Tests` and `dotnet test tests/App.Tests` (ffmpeg must be on PATH) |

Settings are in `%APPDATA%\Faceplate`. Covers, waveforms and the log are in `%LOCALAPPDATA%\Faceplate` and can be deleted at any time.

Milkdrop presets are rendered by [Butterchurn](https://github.com/jberg/butterchurn) (MIT). The segment clock uses [DSEG](https://github.com/keshikan/DSEG) and the interface uses Archivo (both OFL).
