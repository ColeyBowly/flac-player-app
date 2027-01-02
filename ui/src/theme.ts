import { dress, looks } from './painted';
export type Finish = 'plain' | 'brushed' | 'grain' | 'wood' | 'gloss';
export type Digits = 'seg14' | 'seg7' | 'type';
/** Every set of rendered artwork, with the name it goes by in the settings. */
export const scenes = [['none', 'None'], ['machine', 'Machine'], ['tabby', 'Tabby'], ['space', 'Space'], ['dash', 'Dash'], ['startup', 'Startup'], ['aquarium', 'Aquarium'], ['arcade', 'Arcade'], ['helmet', 'Helmet'], ['haunted', 'Haunted'], ['lava', 'Lava'], ['cassette', 'Cassette deck'], ['pinball', 'Pinball table'], ['submarine', 'Submarine'], ['jukebox', 'Haunted jukebox'], ['neon', 'Neon city in the rain'], ['wizard', 'Wizard’s desk'], ['requiem', 'Requiem'], ['dumpling', 'Dumpling Club'], ['summit', 'Summit Line'], ['redline', 'Redline'], ['luna', 'Luna Silk'], ['letter', 'Dead Letter'], ['feather', 'Featherweight'], ['bluehour', 'Blue Hour'], ['kaiju', 'Kaiju Hour'], ['whale', 'Star Whale'], ['ronin', 'Crimson Ronin'], ['koi', 'Dragon Gate'], ['express', 'Bone Express'], ['bones', 'Bone Serenade']] as const;
/** Themes whose display, seek bar and trim are drawn by the code in painted/, and not rendered beforehand. */
export const painted = (scene?: string) => !!scene && Object.hasOwn(looks, scene);
export type Scene = typeof scenes[number][0];
export type Keys = 'raised' | 'flat' | 'pill';

export interface Theme {
  id: string; name: string;
  body: string; glass: string; glow: string; hot: string;
  finish: Finish; digits: Digits; keys: Keys;
  radius: number;      // 0..20 px
  bloom: number;       // 0..1
  width: number;       // type width, 75..125
  scene: Scene;        // rendered artwork: frame, buttons, knobs and backdrop
  fromCover: boolean;  // colours follow the playing album
  image?: string;      // file name inside the host's backgrounds folder
  imageStrength: number;
}

const t = (o: Partial<Theme> & Pick<Theme, 'id' | 'name' | 'body' | 'glass' | 'glow' | 'hot'>): Theme => ({
  finish: 'plain', digits: 'seg14', keys: 'raised', radius: 4, bloom: 0.5, width: 100, scene: 'none', fromCover: false, imageStrength: 0.5, ...o,
});

export const presets: Theme[] = [
  t({ id: 'silverface', name: 'Silverface', body: '#c2c6c9', glass: '#06171a', glow: '#7af5df', hot: '#ff7d4f', finish: 'brushed' }),
  t({ id: 'bluedial', name: 'Blue dial', body: '#cdbb92', glass: '#062443', glow: '#a5dcff', hot: '#ffb95e', finish: 'brushed', digits: 'type', radius: 8, width: 112 }),
  t({ id: 'nightrack', name: 'Night rack', body: '#23282f', glass: '#120b04', glow: '#ffb22e', hot: '#ff4d3d', finish: 'grain', keys: 'flat' }),
  t({ id: 'ninetyseven', name: 'Ninety-seven', body: '#3b3d5a', glass: '#000000', glow: '#1fe01f', hot: '#f2c21b', radius: 0, bloom: 0.1, digits: 'seg7', width: 88 }),
  t({ id: 'walnut', name: 'Walnut', body: '#6a3f27', glass: '#1c1209', glow: '#ffe3ad', hot: '#ff7541', finish: 'wood', radius: 6, digits: 'type' }),
  t({ id: 'bondi', name: 'Bondi', body: '#2aa3b5', glass: '#03303a', glow: '#eafff6', hot: '#ffa53e', finish: 'gloss', keys: 'pill', radius: 18, width: 108 }),
  t({ id: 'blacklight', name: 'Blacklight', body: '#46308c', glass: '#13062f', glow: '#ff86e3', hot: '#74f1ff', finish: 'gloss', bloom: 0.9, radius: 10 }),
  t({ id: 'pocketlcd', name: 'Pocket LCD', body: '#5a5e63', glass: '#aebd9d', glow: '#1d2a1a', hot: '#7a2413', bloom: 0, radius: 6, digits: 'seg7', width: 92 }),
  t({ id: 'hive', name: 'Hive', scene: 'machine', body: '#3b4640', glass: '#210e0c', glow: '#ffab9c', hot: '#ff4b38', digits: 'seg7', keys: 'flat', radius: 3, width: 88, bloom: 0.6 }),
  t({ id: 'tabby', name: 'Lazy tabby', scene: 'tabby', body: '#f2b066', glass: '#2c1408', glow: '#ffd089', hot: '#ff8a4c', digits: 'type', keys: 'flat', radius: 12, width: 110 }),
  t({ id: 'space', name: 'Deep space', scene: 'space', body: '#161d38', glass: '#040814', glow: '#b3e0ff', hot: '#ff9c4a', keys: 'flat', radius: 8, bloom: 0.7 }),
  t({ id: 'dash', name: 'Dash 2001', scene: 'dash', body: '#12240f', glass: '#041003', glow: '#a9ec6c', hot: '#dcff4a', digits: 'type', keys: 'flat', radius: 14, width: 106, bloom: 0.8 }),
  t({ id: 'startup', name: 'Startup 2000', scene: 'startup', body: '#141826', glass: '#030718', glow: '#a3caff', hot: '#8dffc4', digits: 'type', keys: 'flat', radius: 4, bloom: 0.7 }),
  t({ id: 'aquarium', name: 'Aquarium', scene: 'aquarium', body: '#0f3f4e', glass: '#021924', glow: '#a2f0ff', hot: '#ff9d52', digits: 'type', keys: 'flat', radius: 14, width: 108, bloom: 0.6 }),
  t({ id: 'arcade', name: 'Arcade', scene: 'arcade', body: '#1c1233', glass: '#0a0418', glow: '#ff7ad9', hot: '#ffd23e', digits: 'seg7', keys: 'flat', radius: 6, width: 92, bloom: 0.9 }),
  t({ id: 'helmet', name: 'Robot helmet', scene: 'helmet', body: '#1c1d21', glass: '#060607', glow: '#ffd482', hot: '#ff5a48', keys: 'flat', radius: 8, bloom: 0.7 }),
  t({ id: 'haunted', name: 'Haunted TV', scene: 'haunted', body: '#20261f', glass: '#070b0a', glow: '#c4ebcd', hot: '#ff6a5a', digits: 'seg7', keys: 'flat', radius: 3, width: 84 }),
  t({ id: 'lava', name: 'Lava lamp', scene: 'lava', body: '#4a2310', glass: '#1d0904', glow: '#ffb964', hot: '#ff6a42', digits: 'type', keys: 'flat', radius: 16, width: 112, bloom: 0.6 }),
  t({ id: 'cassette', name: 'Cassette deck', scene: 'cassette', body: '#292626', glass: '#110e0d', glow: '#ffe1a3', hot: '#ff8c55', digits: 'seg7', keys: 'flat', radius: 4, width: 96 }),
  t({ id: 'pinball', name: 'Pinball table', scene: 'pinball', body: '#162652', glass: '#080f29', glow: '#ffdf60', hot: '#ff7467', digits: 'seg7', keys: 'flat', radius: 9, width: 110 }),
  t({ id: 'submarine', name: 'Submarine', scene: 'submarine', body: '#10353a', glass: '#031b1c', glow: '#6fffd3', hot: '#ffc153', digits: 'type', keys: 'flat', radius: 13, width: 102 }),
  t({ id: 'jukebox', name: 'Haunted jukebox', scene: 'jukebox', body: '#281527', glass: '#100719', glow: '#86ffdb', hot: '#ff78b4', digits: 'seg14', keys: 'flat', radius: 13, width: 94 }),
  t({ id: 'neon', name: 'Neon city in the rain', scene: 'neon', body: '#131331', glass: '#07071e', glow: '#64e9ff', hot: '#ff65a4', digits: 'seg7', keys: 'flat', radius: 6, width: 87 }),
  t({ id: 'wizard', name: 'Wizard’s desk', scene: 'wizard', body: '#2e1939', glass: '#110b20', glow: '#e2b8ff', hot: '#ffc470', digits: 'type', keys: 'flat', radius: 11, width: 101 }),
  t({ id: 'requiem', name: 'Requiem', scene: 'requiem', body: '#191417', glass: '#130e11', glow: '#f1c47b', hot: '#ff6a78', digits: 'type', keys: 'flat', radius: 4, width: 102, bloom: 0.5 }),
  t({ id: 'dumpling', name: 'Dumpling Club', scene: 'dumpling', body: '#f5ead3', glass: '#8c180f', glow: '#ffecbf', hot: '#ffd778', digits: 'type', keys: 'pill', radius: 18, width: 108, bloom: 0.2 }),
  t({ id: 'summit', name: 'Summit Line', scene: 'summit', body: '#164047', glass: '#112d38', glow: '#f4e8c9', hot: '#ff8a5c', digits: 'type', keys: 'flat', radius: 7, width: 108, bloom: 0.1 }),
  t({ id: 'redline', name: 'Redline', scene: 'redline', body: '#16191c', glass: '#111417', glow: '#d5dce0', hot: '#ff793b', digits: 'type', keys: 'flat', radius: 5, width: 90, bloom: 0.3 }),
  t({ id: 'luna', name: 'Luna Silk', scene: 'luna', body: '#123731', glass: '#0a2826', glow: '#ecc983', hot: '#ffb9ae', digits: 'type', keys: 'pill', radius: 16, width: 104, bloom: 0.4 }),
  t({ id: 'letter', name: 'Dead Letter', scene: 'letter', body: '#dcd9cd', glass: '#171719', glow: '#f2f0e4', hot: '#e8f544', digits: 'type', keys: 'flat', radius: 0, width: 82, bloom: 0 }),
  t({ id: 'feather', name: 'Featherweight', scene: 'feather', body: '#181532', glass: '#150f31', glow: '#8ae5fb', hot: '#ffd44a', digits: 'seg7', keys: 'flat', radius: 3, width: 92, bloom: 0.6 }),
  t({ id: 'bluehour', name: 'Blue Hour', scene: 'bluehour', body: '#0d264a', glass: '#0a1e3f', glow: '#e3f4ff', hot: '#f3cb85', digits: 'type', keys: 'flat', radius: 8, width: 100, bloom: 0.3 }),
  t({ id: 'kaiju', name: 'Kaiju Hour', scene: 'kaiju', body: '#0d1626', glass: '#09101d', glow: '#86f2e2', hot: '#ff6384', digits: 'type', keys: 'flat', radius: 5, width: 96, bloom: 0.6 }),
  t({ id: 'whale', name: 'Star Whale', scene: 'whale', body: '#100d2e', glass: '#0a0820', glow: '#d5dcff', hot: '#ffaef0', digits: 'type', keys: 'pill', radius: 16, width: 104, bloom: 0.5 }),
  t({ id: 'ronin', name: 'Crimson Ronin', scene: 'ronin', body: '#eee4d2', glass: '#17110f', glow: '#f6ead6', hot: '#ff5a45', digits: 'type', keys: 'flat', radius: 2, width: 98, bloom: 0.2 }),
  t({ id: 'koi', name: 'Dragon Gate', scene: 'koi', body: '#0c2c35', glass: '#08222a', glow: '#ffe3ae', hot: '#ff8a4d', digits: 'type', keys: 'pill', radius: 12, width: 100, bloom: 0.4 }),
  t({ id: 'express', name: 'Bone Express', scene: 'express', body: '#161413', glass: '#0c100e', glow: '#b9ffd0', hot: '#ff9747', digits: 'type', keys: 'flat', radius: 4, width: 94, bloom: 0.6 }),
  t({ id: 'bones', name: 'Bone Serenade', scene: 'bones', body: '#2b1142', glass: '#1d0b30', glow: '#ffd592', hot: '#ff74bb', digits: 'type', keys: 'pill', radius: 14, width: 106, bloom: 0.4 }),
  t({ id: 'cover', name: 'Album cover', body: '#4a5058', glass: '#0c1014', glow: '#dfe8f0', hot: '#ffb066', finish: 'grain', keys: 'flat', radius: 8, fromCover: true, digits: 'type' }),
];

export type RGB = [number, number, number];
export const hex2rgb = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
export const rgb2hex = (c: RGB) => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const lum = (c: RGB) => { const f = c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
export const contrast = (a: RGB, b: RGB) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const WHITE: RGB = [255, 255, 255], BLACK: RGB = [0, 0, 0];
/** Pushes a colour towards black or white until it can be read on the background. */
export function readable(c: RGB, bg: RGB, min: number): RGB {
  const to = contrast(WHITE, bg) > contrast(BLACK, bg) ? WHITE : BLACK;
  for (let k = 0; k <= 1; k += 0.08) { const m = mix(c, to, k); if (contrast(m, bg) >= min) return m; }
  return to;
}

export interface Palette { glass: RGB; glow: RGB; hot: RGB; bloom: number; light: boolean }

/** A painted scene is the background itself and keeps its color whatever the album, so the writing has to go on matching it. Only the accents follow. */
export function resolve(th: Theme, cover: Partial<Theme> | null): Theme { return th.fromCover && cover ? { ...th, ...cover, ...painted(th.scene) && { body: th.body, glass: th.glass } } : th; }
export function palette(th: Theme): Palette {
  const glass = hex2rgb(th.glass);
  return { glass, glow: hex2rgb(th.glow), hot: hex2rgb(th.hot), bloom: th.bloom, light: lum(glass) > 0.3 };
}

export function applyTheme(th: Theme) {
  const s = document.documentElement.style, body = hex2rgb(th.body), glass = hex2rgb(th.glass);
  const darkBody = contrast(WHITE, body) > contrast(BLACK, body);
  const ink = readable(mix(body, darkBody ? WHITE : BLACK, 0.86), body, 7);
  const well = mix(body, darkBody ? BLACK : WHITE, darkBody ? 0.28 : 0.42);
  const set = (k: string, v: string) => s.setProperty(k, v);
  set('--body', th.body);
  set('--ink', rgb2hex(ink));
  set('--ink2', rgb2hex(readable(mix(ink, body, 0.32), well, 4.6)));
  set('--well', rgb2hex(well));
  set('--hi', rgb2hex(mix(body, WHITE, darkBody ? 0.16 : 0.6)));
  set('--lo', rgb2hex(mix(body, BLACK, darkBody ? 0.45 : 0.32)));
  set('--key', rgb2hex(mix(body, WHITE, darkBody ? 0.09 : 0.3)));
  set('--sel', rgb2hex(mix(well, ink, 0.14)));
  set('--glass', th.glass);
  set('--glow', rgb2hex(readable(hex2rgb(th.glow), glass, 5)));
  set('--glow2', rgb2hex(readable(mix(hex2rgb(th.glow), glass, 0.38), glass, 4.5)));
  set('--hot', rgb2hex(readable(hex2rgb(th.hot), glass, 4.5)));
  set('--hotbody', rgb2hex(readable(hex2rgb(th.hot), body, 3)));
  set('--radius', th.radius + 'px');
  set('--bloom', String(lum(glass) > 0.3 ? 0 : th.bloom));
  set('--stretch', th.width + '%');
  set('--digits', th.digits === 'seg14' ? 'DSEG14' : th.digits === 'seg7' ? 'DSEG7' : "'Archivo Variable'");
  set('--image', th.image ? `url("https://media.faceplate/bg/${encodeURIComponent(th.image)}")` : 'none');
  set('--imageon', String(th.image ? th.imageStrength : 0));
  const d = document.documentElement.dataset;
  d.scene = th.scene ?? 'none'; const own = painted(th.scene); document.documentElement.toggleAttribute('data-painted', own); document.documentElement.toggleAttribute('data-sculpted', !own && d.scene !== 'none'); dress(s, d.scene); d.finish = th.finish; d.keys = th.keys; d.digits = th.digits; d.tone = darkBody ? 'dark' : 'light';
}

/** Picks theme colours out of album art. */
export async function colorsFromCover(url: string): Promise<Partial<Theme> | null> {
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = url; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 48;
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, 48, 48);
    const px = g.getImageData(0, 0, 48, 48).data;
    const bins = new Map<number, { n: number; c: RGB }>();
    for (let i = 0; i < px.length; i += 4) {
      const k = (px[i] >> 5) << 6 | (px[i + 1] >> 5) << 3 | px[i + 2] >> 5;
      const b = bins.get(k) ?? { n: 0, c: [0, 0, 0] as RGB };
      b.n++; b.c[0] += px[i]; b.c[1] += px[i + 1]; b.c[2] += px[i + 2]; bins.set(k, b);
    }
    const cols = [...bins.values()].map(b => {
      const r = b.c.map(v => v / b.n) as RGB, mx = Math.max(...r), mn = Math.min(...r);
      return { n: b.n, c: r, sat: mx ? (mx - mn) / mx : 0, val: mx / 255 };
    }).sort((a, b) => b.n - a.n);
    const main = cols[0];
    const vivid = [...cols].sort((a, b) => b.sat * b.val * Math.sqrt(b.n) - a.sat * a.val * Math.sqrt(a.n));
    const glow = vivid[0], dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const hot = vivid.find(v => dist(v.c, glow.c) > 110) ?? cols.find(v => dist(v.c, glow.c) > 110) ?? glow;
    const body = lum(main.c) > 0.75 ? mix(main.c, BLACK, 0.12) : lum(main.c) < 0.015 ? mix(main.c, WHITE, 0.1) : main.c;
    const glass = mix(glow.c, BLACK, 0.88);
    return { body: rgb2hex(body), glass: rgb2hex(glass), glow: rgb2hex(readable(glow.c, glass, 7)), hot: rgb2hex(readable(hot.c, glass, 6)) };
  } catch { return null; }
}

const HEX = /^#[0-9a-f]{6}$/i;
/** Accepts a shared theme file, ignoring anything malformed. */
export function parseTheme(text: string): Theme {
  const o = JSON.parse(text), base = presets[0];
  for (const k of ['body', 'glass', 'glow', 'hot']) if (!HEX.test(o?.[k])) throw new Error('This file is not a Faceplate theme.');
  const num = (v: any, a: number, b: number, d: number) => typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : d;
  const one = <T,>(v: any, list: T[], d: T) => list.includes(v) ? v as T : d;
  return {
    id: 'u' + Date.now().toString(36), name: String(o.name || 'Imported theme').slice(0, 40),
    body: o.body, glass: o.glass, glow: o.glow, hot: o.hot,
    finish: one<Finish>(o.finish, ['plain', 'brushed', 'grain', 'wood', 'gloss'], base.finish),
    digits: one<Digits>(o.digits, ['seg14', 'seg7', 'type'], base.digits),
    keys: one<Keys>(o.keys, ['raised', 'flat', 'pill'], base.keys),
    scene: one<Scene>(o.scene, scenes.map(s => s[0]), 'none'),
    radius: num(o.radius, 0, 20, 4), bloom: num(o.bloom, 0, 1, 0.5), width: num(o.width, 75, 125, 100),
    fromCover: o.fromCover === true, imageStrength: 0.5,
  };
}
