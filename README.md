<img src="assets/icon.svg" width="64" height="64" alt="">

# Faceplate

A Windows music player for FLAC (and MP3, WAV, M4A) with direct-to-DAC playback, live visualizers and themes you can take apart. Built in the spirit of Winamp.

## Install

Download [Faceplate-Setup.exe](https://github.com/ColeyBowly/flac-player-app/releases/latest/download/Faceplate-Setup.exe) and run it. Needs Windows 10 2004 or later. Windows may warn that it does not know the app, because it is not signed: choose **More info**, then **Run anyway**.

Faceplate then keeps itself up to date. It downloads new versions in the background, shows an **Update** button, and otherwise installs them when you close it. The switch for this is under Output.

## Something wrong?

**Report a bug**, under Output, collects the version, sound settings and the end of the log, leaving out names, addresses and song files. Copy the report into a message, or open it as an issue here. Nothing is sent by itself.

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

Under **Output → Song changes**, choose **Blend** for a 2–12 second crossfade or **On the beat** to line up similar tempos without changing pitch. If the beat is unclear, songs blend normally. The default is **Off**. Albums in order, repeat one, manual skips, streams, the game and changes of file format keep their usual playback. The blend itself isn’t bit-perfect. Everything outside it stays bit-perfect when Direct would otherwise be bit-perfect.

## Spotify

The Spotify tab is Spotify's own web player: sign in there as you would in a browser. If the Spotify desktop app is playing instead, Faceplate shows and controls that. Either way the transport buttons, media keys and visualizers follow whatever started last. 

With Direct on, Spotify goes through Direct too, with the same volume, equalizer and visualizers. Its sound has to pass through an output nobody hears: Faceplate uses the silent one that Steam installs, or [VB-Audio Cable](https://vb-audio.com/Cable/) (free; unzip it, run `VBCABLE_Setup_x64` as administrator, restart), or any you pick under **Output → Send them through**. If a virtual cable carries your soundboard or calls, pick another, or people there will hear your music. The tab does this by itself. For the desktop app, set its Output to the one shown there (Settings, Playback) and leave its own Exclusive Mode off, because Faceplate cannot hear it there. The cable only gives Spotify somewhere silent to play: Faceplate takes the sound from Windows before the cable's driver, which resamples badly. It holds a quarter of a second in reserve and matches the two clocks by trimming silence, or single frames when there is none. Without the cable, or in Shared, Spotify plays through Windows as usual.

Right-click songs and choose **Add to playlists** to tick any number of playlists at once, including your Spotify ones. Spotify playlists need a one-time setup, which the picker walks you through: create an app in the [Spotify dashboard](https://developer.spotify.com/dashboard) (this needs Premium) with the redirect URI `http://127.0.0.1:43821/callback`, then paste its Client ID. Songs are matched by recording code, title, artist and length, and Faceplate asks when it is not sure. The sign-in is stored encrypted for your Windows account.

## Apple Music

The Apple Music tab is Apple's own web player: sign in there with your Apple Account. Playback, the display, lyrics, visualizers and Direct work as they do for Spotify, with the same silent output. The Apple Music app is picked up too, but for Direct its output has to be set to that one in Windows' Volume mixer. Adding songs to Apple playlists is not included, because Apple's playlist access needs a paid developer membership.

## History and smart mixes

**History** in the library shows your year or all time and saves a picture in the current theme. It counts a play after half the song or four minutes, whichever comes first. Listening time includes shorter listens. Recording starts on, stays on this computer and can be turned off or cleared in History.

Right-click a song, album or artist for **More like this**, or open **Playlists** for Calm, Energetic and Late night. Faceplate compares the sound of files in your music folders locally. Analysis pauses during games. You can pause it yourself under Playlists and save any mix as a regular playlist.

## Lyrics

The Lyrics tab follows the song and jumps to any line you click. The current line also shows over the visualizer and in full screen (L hides it). Words come from a `.lrc` file beside the song, then the song's own tags, then [LRCLIB](https://lrclib.net), a free public library. An online lookup sends the title, artist, album and length, and can be turned off under Options in the tab.

## Game

**Game** (or G) turns the song you picked into a five-lane rhythm game. It works with your own files only, because streams cannot be read ahead.

**Play with a friend** lets two players share a room code, pick their instruments and levels and start together. Each PC needs a local copy of the same recording. Apple Music streams won’t work. [Trystero](https://github.com/dmotz/trystero) (MIT) finds the other PC through public relays using the code to encrypt signalling. Your friend and the relay can see your internet address. The PCs compare song hashes and a short loudness outline, then share notes and scores directly over WebRTC. No music files are sent. Some networks block direct connections. If you disconnect during a song, you can finish alone.

The guitar, bass and drum notes come from networks that learned from charts people made by hand. **Built with [Autochart](https://github.com/dvar0/autochart).** They run on your PC after one download of 1.6 GB, offered in the game's menu. The first instrument of a song then takes 15 to 25 seconds on a gaming graphics card (35 or more without one), and the others are quicker. Faceplate then listens to the guitar on its own: it writes notes where one plays and the networks left none, and moves the fret when the sound changes. **Remove them** under Output frees the space. If the guitar seems to follow the wrong part, **Guitar notes** in the game's menu writes it again in three other ways, and Faceplate remembers your pick for that song.

Guitar solos on Hard and Expert are drawn a second time on their own. Faceplate then steadies their rhythm and moves the frets with the melody, which it hears with [Basic Pitch](https://github.com/spotify/basic-pitch) by Spotify. In the game a solo gets its own lights, a running score and a bonus.

The stage goes with your theme: a reef in Aquarium, a rooftop in Neon city, a library in Wizard's desk. The band plays the notes of the song's chart, and the guitarist steps forward for solos. The crowd cheers long streaks, sings along to choruses that have timed lyrics and turns on you when you keep missing. **Mute my part when I miss** takes your instrument out of the song until your next hit. It needs a few seconds for each minute of music, so it can join in after the song has started. **Stage**, **Crowd** and the mute can each be turned off in setup or while paused.

**Boss battle** sets you against the computer, or against a friend if the host ticks **Battle**. Finish a run of glowing notes to earn an attack and press power (Space) to use it: broken string, double notes, overload, lefty flip, lights out or speed up. Missing drains your crowd meter, and whoever runs out first loses. Battles do not count towards Career.

Without that download, and always for vocals, Faceplate uses simpler notes of its own. It takes the song apart, finds the struck notes, the beat and the tune, and gives bars that sound alike the same notes.

**Practice** lets you drag a loop over the note overview and slow it to 50% without changing pitch. Press Esc to edit the loop. Practice and watch runs never count. **Career** keeps your best run for each song, instrument and difficulty. Stars unlock note and highway styles.

- Keys are A S J K L and can be changed.
- Stars fill the power bar. From half full, Space doubles the score until it runs out.
- **Strum** plays like a guitar: hold the frets and strum with the up or down arrow. Notes with a plain white top and no black ring can be hammered on or pulled off without a strum.
- **Lefty flip** mirrors the neck. **Camera** sets how far you look down on it, and is on the pause screen too, where you can see it change.
- **Calibrate** measures how late your sound and your screen are: tap along to clicks, then to notes, and check or adjust the two numbers before saving.
- Guitar controllers are recognised by themselves when Windows sees them as one. Tilt or Back sets off the power, and the whammy bar fills it on held stars. **Set up controller** teaches Faceplate any other kind.

## On the desktop

Under **Visuals → On the desktop**, pick a screen and the visualizer plays behind its icons, with the song and lyrics if you want them. It rests while a window or a game covers that screen, and your wallpaper is back when Faceplate closes.

## Painted themes

Requiem, Dumpling Club, Summit Line, Redline, Luna Silk, Dead Letter, Featherweight, Blue Hour, Kaiju Hour, Star Whale, Crimson Ronin, Dragon Gate, Bone Express and Bone Serenade are drawn live in `ui/src/painted` instead of from pictures. Each scene is one file plus its colors, and each display can also be picked on its own in Visuals. With `npm run dev` running, `/looks.html` shows all of them with made-up music.

## Sculpted themes

The pieces on the frame react to the music, and each theme brings its own visualizer unless **Match the theme** is off in Visuals.

The skull in Hive sings along. Faceplate separates the voice from each song once, in the background, with [Spleeter](https://github.com/deezer/spleeter) (MIT, in the [ONNX conversion](https://huggingface.co/Best-Practice/spleeter-4stems-onnx) by Best-Practice, Apache-2.0), and keeps only how open the mouth should be. Streams cannot be looked at ahead, so there it follows the middle of the mix and the timed lyrics.

Hive, Lazy tabby, Deep space, Dash 2001, Startup 2000, Aquarium, Arcade, Robot helmet, Haunted TV and Lava lamp use artwork modelled in Blender by `art/make_skins.py` and `art/more_skins.py`. The arcade sign spells out the song that is playing. The notes and buttons in the game come from `art/make_gems.py`. The band, Kit, Sol, Dex and Rue, are 3D figures moved live by `ui/src/band.ts`; `art/band` gives their models a skeleton and builds their instruments. Run `art/render.ps1` to render them again.

Six more sets come from `art/night_skins.py`. The cassette winds from one reel to the other as the song plays. Pinball flippers kick on the beat, the submarine listens for echoes, and a ghost changes the jukebox record. In Neon city a train crosses the skyline in the rain. On the wizard's desk a quill writes beside a sleeping owl.

## Licences of the game's notes

- [Autochart](https://github.com/dvar0/autochart)'s engine is AGPL-3.0. Faceplate ships it unchanged and runs it as a separate program. `build.ps1` pins the version, and its licences sit beside it in `notes/engine`.
- Its networks, Fretformer 3, are under the Fretformer 3 Model License 1.0: **non-commercial use only**, with "Built with Autochart" shown.
- The beat finder is md_beat_this by Francesco Foscarin, Filip Korzeniowski and Richard Vogl (Moises AI), under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), converted to ONNX.
- [Basic Pitch](https://github.com/spotify/basic-pitch) is Copyright 2022 Spotify AB, under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). Faceplate ships its network unchanged.
- The crowd's sounds are recordings from Freesound, all [CC0](https://creativecommons.org/publicdomain/zero/1.0/): [160493](https://freesound.org/s/160493/) by Bansemer, [730908](https://freesound.org/s/730908/) by SoundBiterSFX, [130568](https://freesound.org/s/130568/) by benfree, [324369](https://freesound.org/s/324369/) by Zihris and [557189](https://freesound.org/s/557189/) by Julien_Matthey.
- They run on [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT) and [Node.js](https://nodejs.org) (MIT).

So Faceplate with these notes must stay free: no selling it, and no ads in it.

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
