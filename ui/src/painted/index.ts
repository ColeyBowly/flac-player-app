import type { Vis, VisDef } from '../vis/types';
import { clamp, g, Kept, lerp, onto, seed, rand, type G } from './brush';
import type { Look, Moment, View } from './look';

import.meta.glob('./scenes/*.css', { eager: true });
const files = import.meta.glob<Look>('./scenes/*.ts', { eager: true, import: 'default' });
export const looks: Record<string, Look> = Object.fromEntries(Object.values(files).map(l => [l.scene, l]));

const H = 334, LEAST = 660, N = 72;
/** Shows a scene on a canvas of any shape: as tall as it fits, and never narrower than its middle. */
export function show(c: G, draw: (v: View) => void) {
  const W = c.canvas.width, T = c.canvas.height, k = Math.min(T / H, W / LEAST), w = W / k, h = T / k, v = { l: 450 - w / 2, r: 450 + w / 2, top: H - h, w, h };
  c.setTransform(k, 0, 0, k, -v.l * k, -v.top * k); onto(c, () => draw(v)); c.setTransform(1, 0, 0, 1, 0, 0);
}
const films = new Map<number, HTMLCanvasElement>();
function film(c: G, strength: number) {
  let f = films.get(strength); if (!f) { f = document.createElement('canvas'); f.width = 240; f.height = 180; const k = f.getContext('2d')!, d = k.createImageData(240, 180); seed(334); for (let i = 0; i < d.data.length; i += 4) { const v = rand() > .5 ? 255 : 0; d.data.set([v, v, v, rand() * strength], i); } k.putImageData(d, 0, 0); films.set(strength, f); }
  c.fillStyle = c.createPattern(f, 'repeat')!; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
}

function make(look: Look, c: HTMLCanvasElement): Vis {
  const k = c.getContext('2d', { alpha: false })!, keep = new Kept(), paint = look.start(keep), now = new Float32Array(N), v = new Float32Array(N);
  const m: Moment = { t: 0, dt: 0, on: false, bass: 0, mid: 0, treb: 0, voice: 0, left: 0, right: 0, beat: 0, beats: 0, hit: false, band: u => { const x = clamp(u) * (N - 1), i = Math.floor(x); return lerp(v[i], v[Math.min(N - 1, i + 1)], x - i); } };
  let heard = -1;
  return { frame(a, dt, _, o) {
    a.bands(now, o.gain); const drop = Math.exp(-dt * 5.5); for (let i = 0; i < N; i++) v[i] = Math.min(1, Math.max(now[i], v[i] * drop));
    m.t += dt; m.dt = dt; m.hit = heard >= 0 && a.beats !== heard; heard = a.beats; if (m.hit) m.beats++; m.beat = a.beat; m.bass = clamp(a.bass); m.mid = clamp(a.mid); m.treb = clamp(a.treb); m.voice = clamp(a.voice);
    m.left = clamp(a.rmsL * a.lift * 2.4); m.right = clamp(a.rmsR * a.lift * 2.4); m.on = Math.max(a.peakL, a.peakR) > .0005;
    show(k, view => { keep.fit(); paint(view, m); }); film(k, look.grain);
  } };
}
/** Each painted theme's display can be picked with any theme, like every other visual. */
export const paintings: VisDef[] = Object.values(looks).map(l => ({ id: l.scene, name: l.name, hint: l.hint, uses: ['gain'], make: c => make(l, c) }));

const kept = new Map<string, string>();
function picture(name: string, w: number, h: number, draw: (c: G) => void) { let p = kept.get(name); if (!p) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); kept.set(name, p = `url(${c.toDataURL('image/webp', .9)})`); } return p; }
export const knob = (scene: string) => picture('knob ' + scene, 84, 84, c => { c.setTransform(84 / 64, 0, 0, 84 / 64, 42, 42); onto(c, looks[scene].knob); });
/** One drawn corner, mirrored to all four. */
const border = (scene: string, part: 'frame' | 'panel') => picture(part + ' ' + scene, 216, 216, c => { for (const x of [1, -1]) for (const y of [1, -1]) { c.save(); c.beginPath(); c.rect(x > 0 ? 0 : 108, y > 0 ? 0 : 108, 108, 108); c.clip(); c.setTransform(3 * x, 0, 0, 3 * y, x > 0 ? 0 : 216, y > 0 ? 0 : 216); onto(c, looks[scene][part]); c.restore(); } });
/** Hands a theme's drawn parts to the stylesheet. */
export function dress(s: CSSStyleDeclaration, scene: string) { if (looks[scene]) { s.setProperty('--thumb', knob(scene)); s.setProperty('--frame', border(scene, 'frame')); s.setProperty('--panel', border(scene, 'panel')); } else for (const k of ['--thumb', '--frame', '--panel']) s.removeProperty(k); }
/** The scene in the middle of a song, for the list of themes and wherever else a picture of it is wanted. */
export const portrait = (scene: string, w = 220, h = 150) => picture(`${scene} ${w} ${h}`, w, h, c => still(c, scene));
export function still(c: G, scene: string, t = 3.1) {
  const band = (u: number) => clamp(.82 - u * .5 + .2 * Math.sin(u * 23 + 1)), m: Moment = { t, dt: 1 / 30, on: true, bass: .7, mid: .6, treb: .45, voice: .5, left: .7, right: .62, beat: .6, beats: 5, hit: false, band };
  const keep = new Kept(), paint = looks[scene].start(keep); show(c, v => { for (let i = 0; i < 12; i++) { keep.fit(); paint(v, m); m.t += m.dt; } });
}
export { g };
