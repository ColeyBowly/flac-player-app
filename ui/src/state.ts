import { looks } from './painted';
import { signal, computed, effect, batch } from '@preact/signals';
import { call, on } from './bridge';
import { applyTheme, colorsFromCover, palette, presets, resolve, type Theme } from './theme';

export interface Track {
  id: number; path: string; title: string; artist: string; albumArtist: string; album: string; year: number; no: number; disc: number;
  dur: number; codec: string; rate: number; bits: number; ch: number; kbps: number; art: string | null; genre: string; loose?: boolean; url?: string;
}
export interface Status {
  state: 'Stopped' | 'Playing' | 'Paused'; positionSec: number; durationSec: number; underruns: number; clippedSamples: number;
  signal: null | {
    codec: string; lossless: boolean; source: Fmt; output: Fmt | null; actualMode: 'Exclusive' | 'Shared'; deviceName: string;
    bitPerfect: boolean; resampled: boolean; dithered: boolean; changes: string[]; fallbackReason: string | null;
  };
}
export interface Fmt { sampleRate: number; bitDepth: number; channels: number; isFloat: boolean }
export interface Playlist { id: string; name: string; tracks: number[] }
export interface EngineCfg {
  deviceId: string | null; mode: 'Exclusive' | 'Shared'; bufferMs: number; volumeDb: number; eqEnabled: boolean; eqBandsDb: number[];
  preampDb: number; replayGain: 'Off' | 'Track' | 'Album'; releaseOnPause: boolean;
  songChange: 'Off' | 'Blend' | 'OnBeat'; blendSeconds: number;
}
export interface VisPrefs { id: string; gain: number; fall: number; bars: number; detail: number; milkSecs: number; milkPreset: string; fps: number }
/** level 0 to 3. speed stretches how long notes are in view. shift is how late the sound is, and video how late the picture is, in milliseconds. camera runs from 0, low, to 1, high. */
/** pads: for each controller that was set up by hand, its five frets, strum up and down, and the power button. */
export type Part = 'everything' | 'guitar' | 'bass' | 'drums' | 'vocals';
export interface GamePrefs { stage?: boolean; crowd?: boolean; cut?: boolean; boss?: number; gem?: number; road?: number; part: Part; pads: Record<string, number[]>; level: number; speed: number; shift: number; video: number; lefty: boolean; camera: number; strum: boolean; keys: string[]; best: Record<string, { score: number; stars: number }> }
export interface Prefs { game: GamePrefs; themeId: string; custom: Theme[]; vis: VisPrefs; glassHeight: number; sideWidth: number; eqPresets: { name: string; bands: number[]; preamp: number }[]; miniTop: boolean; visByTheme: boolean; themeVis: Record<string, string>; lyricShow: boolean; lyricOnline: boolean; lyricShift: Record<string, number>; autoUpdate: boolean; discord: boolean; desk: { screen: string; title: boolean; words: boolean } }
export type Side = 'queue' | 'lyrics' | 'eq' | 'visual' | 'theme' | 'settings';
export type Mix = { kind: 'mix'; mode: 'calm' | 'energy' | 'night' | 'like'; name: string; ids: number[] };
export type View = Mix | { kind: 'history' } | { kind: 'albums' } | { kind: 'artists' } | { kind: 'tracks' } | { kind: 'playlists' } | { kind: 'album'; key: string } | { kind: 'artist'; name: string } | { kind: 'playlist'; id: string };

export const defaultPrefs: Prefs = {
  themeId: 'silverface', custom: [], glassHeight: 270, sideWidth: 360, eqPresets: [], miniTop: true, visByTheme: true, themeVis: {}, lyricShow: true, lyricOnline: true, lyricShift: {}, autoUpdate: true, discord: false, desk: { screen: '', title: true, words: false },
  game: { part: 'everything', pads: {}, level: 1, speed: 1, shift: 0, video: 0, lefty: false, camera: .3, strum: false, keys: ['a', 's', 'j', 'k', 'l'], best: {} },
  vis: { id: 'spectrum', gain: 1, fall: 0.5, bars: 64, detail: 0.5, milkSecs: 25, milkPreset: '', fps: 0 },
};

export const ready = signal(false);
export const tracks = signal<Track[]>([]);
export const folders = signal<string[]>([]);
export const scanning = signal<string | null>(null);
export const playlists = signal<Playlist[]>([]);
export const queue = signal<{ q: number; id: number }[]>([]);
export const currentQ = signal<number | null>(null);
export const shuffle = signal(false);
export const repeat = signal<'off' | 'all' | 'one'>('off');
export const status = signal<Status>({ state: 'Stopped', positionSec: 0, durationSec: 0, underruns: 0, clippedSamples: 0, signal: null });
export const devices = signal<{ id: string; name: string; isDefault: boolean }[]>([]);
export const engine = signal<EngineCfg>({ deviceId: null, mode: 'Exclusive', bufferMs: 100, volumeDb: -20, eqEnabled: false, eqBandsDb: Array(10).fill(0), preampDb: 0, replayGain: 'Off', releaseOnPause: true, songChange: 'Off', blendSeconds: 6 });
export const prefs = signal<Prefs>(defaultPrefs);
export const side = signal<Side>('queue');
export const view = signal<View>({ kind: 'albums' });
export const search = signal('');
export interface StreamNow { playing: boolean; title: string; artist: string; album: string; art: string; position: number; duration: number; from: 'web' | 'app' }
/** What Spotify or Apple Music is playing. direct: Faceplate is playing its sound itself. park: the silent output it is picked up from. through: the one the user chose, if any. */
export type Service = 'spotify' | 'apple';
export const SERVICES: Record<Service, string> = { spotify: 'Spotify', apple: 'Apple Music' };
export const stream = signal<{ service: Service; active: boolean; now: StreamNow | null; direct: boolean; park: { id: string; name: string } | null; through: string | null; signal: Status['signal']; underruns: number }>({ service: 'spotify', active: false, now: null, direct: false, park: null, through: null, signal: null, underruns: 0 });
export const update = signal<{ state: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'failed'; version: string; next: string | null; notes: string | null; progress: number; problem: string | null; installed: boolean }>({ state: 'idle', version: '', next: null, notes: null, progress: 0, problem: null, installed: false });
export const tab = signal<'local' | Service>('local');
/** This page is the one behind the desktop icons. It shows what the player's own page tells it, and never saves anything. */
export const desk = location.search === '?desk', resting = signal(false);
export const screens = signal<{ id: string; name: string }[]>([]);
/** Whether this build can talk to Discord. */
export const canDiscord = signal(false);
export const mini = signal(false);
export const full = signal(false);
export const maximized = signal(false);
export const toast = signal<{ text: string; bad: boolean; n: number } | null>(null);
export const cover = signal<Partial<Theme> | null>(null);

export const byId = computed(() => new Map(tracks.value.map(t => [t.id, t])));
export const playing = computed(() => stream.value.active ? !!stream.value.now?.playing : status.value.state === 'Playing');
export const current = computed((): Track | null => {
  const s = stream.value.now;
  if (stream.value.active && s) return { id: -1, path: '', title: s.title, artist: s.artist, albumArtist: s.artist, album: s.album, year: 0, no: 0, disc: 0, dur: s.duration, codec: '', rate: 0, bits: 0, ch: 2, kbps: 0, art: null, genre: '', url: s.art }; const e = queue.value.find(x => x.q === currentQ.value); return e ? byId.value.get(e.id) ?? null : null; });
export const allThemes = computed(() => [...presets, ...prefs.value.custom]);
export const baseTheme = computed(() => allThemes.value.find(t => t.id === prefs.value.themeId) ?? presets[0]);
export const theme = computed(() => resolve(baseTheme.value, cover.value));
export const pal = computed(() => palette(theme.value));

export const artUrl = (t: { art: string | null; url?: string } | null | undefined, size: 's' | 'l' = 's') => t?.url ? t.url : t?.art ? `https://media.faceplate/art/${size}/${t.art}` : '';

let toastN = 0, toastTimer = 0;
export function say(text: string, bad = false) {
  toast.value = { text, bad, n: ++toastN };
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => (toast.value = null), bad ? 8000 : 3500);
}
/** Calls the host and shows any failure to the user. */
export async function act<T = any>(m: string, a: Record<string, unknown> = {}): Promise<T | undefined> {
  try { return await call<T>(m, a); } catch (e) { say((e as Error).message, true); }
}

let prefTimer = 0;
export function setPrefs(p: Partial<Prefs>) {
  if (desk) return; prefs.value = { ...prefs.value, ...p };
  clearTimeout(prefTimer); prefTimer = window.setTimeout(() => act('savePrefs', { prefs: prefs.value }), 300);
}
export const setVis = (v: Partial<VisPrefs>) => setPrefs({ vis: { ...prefs.value.vis, ...v } });
export function setEngine(p: Partial<EngineCfg>) { engine.value = { ...engine.value, ...p }; act('configure', { settings: engine.value }); }

const suits: Record<string, string> = { machine: 'hive', tabby: 'yarn', space: 'warp', dash: 'reactor', startup: 'towers', aquarium: 'jellyfish', arcade: 'pixels', helmet: 'lights', haunted: 'ghost', lava: 'lava', cassette: 'tape', pinball: 'bumpers', submarine: 'sonar', jukebox: 'spirits', neon: 'downpour', wizard: 'spell', ...Object.fromEntries(Object.keys(looks).map(k => [k, k])) };
/** Each theme brings its own visualizer, or the one last used with it. */
export function setTheme(id: string, more: Partial<Prefs> = {}) {
  const p = prefs.value; if (id === p.themeId) return; if (!p.visByTheme) { setPrefs({ ...more, themeId: id }); return; }
  const next = [...presets, ...(more.custom ?? p.custom)].find(t => t.id === id), vis = p.themeVis[id] ?? suits[next?.scene ?? ''] ?? (p.vis.id === suits[baseTheme.value.scene] ? 'spectrum' : p.vis.id);
  setPrefs({ ...more, themeId: id, themeVis: { ...p.themeVis, [p.themeId]: p.vis.id }, vis: { ...p.vis, id: vis } });
}

/** Editing a built-in theme makes a copy, so the originals always survive. */
export function editTheme(p: Partial<Theme>) {
  const b = baseTheme.value, own = prefs.value.custom.some(t => t.id === b.id);
  if (own) setPrefs({ custom: prefs.value.custom.map(t => t.id === b.id ? { ...t, ...p } : t) });
  else {
    const start = b.fromCover && p.fromCover === undefined ? { ...theme.value, fromCover: !('body' in p || 'glass' in p || 'glow' in p || 'hot' in p) } : b;
    const copy = { ...start, name: `My ${b.name}`, ...p, id: 'u' + Date.now().toString(36) };
    setPrefs({ custom: [...prefs.value.custom, copy], themeId: copy.id });
  }
}

on('library', v => batch(() => { tracks.value = v.tracks; folders.value = v.folders; }));
on('scan', v => (scanning.value = v));
on('playlists', v => (playlists.value = v));
on('queue', v => batch(() => { queue.value = v.items; currentQ.value = v.current; shuffle.value = v.shuffle; repeat.value = v.repeat; }));
on('status', v => (status.value = v));
export const splitting = signal({ id: 0, v: 0 });
on('splitting', v => (splitting.value = v));
on('update', v => (update.value = v));
/** The networks that write the game's notes, which are a separate download. */
export const notes = signal<{ state: 'none' | 'downloading' | 'ready' | 'failed'; progress: number; left: number; parts: string[]; problem: string | null }>({ state: 'none', progress: 0, left: 0, parts: [], problem: null });
on('notes', v => (notes.value = v));
on('devices', v => (devices.value = v));
on('toast', v => say(v.text, v.bad));
on('stream', v => (stream.value = v));
on('window', v => batch(() => { mini.value = v.mini; full.value = v.full; maximized.value = v.maximized; }));
on('engine', v => (engine.value = v));
on('screens', v => (screens.value = v));
on('rest', v => (resting.value = v));
const whole = (p: any): Prefs => ({ ...defaultPrefs, ...p, vis: { ...defaultPrefs.vis, ...p.vis }, desk: { ...defaultPrefs.desk, ...p.desk }, game: { ...defaultPrefs.game, video: p.game?.shift ?? 0, ...p.game } });
on('prefs', v => (prefs.value = whole(v)));

// Back and forward through the library, like a browser.
let past: View[] = [view.peek()], at = 0, stepping = false;
export const canBack = signal(false), canForward = signal(false);
effect(() => { const v = view.value; if (!stepping && v !== past[at]) { past = [...past.slice(0, at + 1), v].slice(-100); at = past.length - 1; } canBack.value = at > 0; canForward.value = at < past.length - 1; });
export function step(by: 1 | -1) {
  if (tab.value !== 'local') { act('streamNav', { site: tab.value, back: by < 0 }); return; }
  if (!past[at + by]) return; at += by; stepping = true; view.value = past[at]; stepping = false; canBack.value = at > 0; canForward.value = at < past.length - 1;
}

export async function start() {
  effect(() => applyTheme(theme.value));
  effect(() => { document.title = current.value ? `${current.value.title}, ${current.value.artist}` : 'Faceplate'; });
  let want = '';
  effect(() => {
    const url = artUrl(current.value);
    if (url === want) return; want = url;
    if (!url) { cover.value = null; return; }
    colorsFromCover(url).then(c => { if (want === url) cover.value = c; });
  });
  const init = await act('init');
  if (init) batch(() => {
    if (init.prefs) prefs.value = whole(init.prefs);
    engine.value = init.engine; canDiscord.value = !!init.discord;
  });
  ready.value = true;
}

export const fmtTime = (s: number) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
export const kHz = (r: number) => (r / 1000).toFixed(r % 1000 ? 1 : 0) + ' kHz';
