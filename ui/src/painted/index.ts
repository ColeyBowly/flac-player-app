import type { Audio } from '../vis/audio';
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

/**
 * Spots the moment a song breaks loose. What followed 20,000 beats in 24 songs showed which changes are the start of something
 * louder and which are only a loud note: a tenth of a second after a beat the sound is set against the last half second, three seconds and
 * twelve seconds, in four parts from low to high, and has to stand out more than anything else has lately.
 */
const SPANS = [.4, 3, 12], SIGNS = [2.2, .9, 3.4, .1, 4.7, 3.9, 1.1, 4.9, 2.3, 12.6, -3.4, 2.7, .3, -1.2, -4.1], GATHERS = [6.4, 1.1, 6, 6.8], Q = N / 4;
class Swell {
  private past = SPANS.map(() => new Float32Array(N)); private was = SPANS.map(() => new Float32Array(N)); private sum = new Float32Array(N); private held = 0; private age = -1; private played = 0; private bar = 2.5; private rest = 16; private loud = 0; private usual = 0; private sway = .05;
  hear(now: Float32Array, all: number, m: Moment) {
    const { past, was, sum } = this, { dt } = m; m.drop = false; if (!m.on) { m.rush *= Math.exp(-dt * 2); return; }
    this.played += dt; this.rest += dt; const low = .9 - clamp((this.rest - 30) / 60) * .8; this.bar = low + (this.bar - low) * Math.exp(-dt * .028);
    if (m.hit && this.age < 0) { past.forEach((p, i) => was[i].set(p)); sum.fill(0); this.held = 0; this.age = 0; }
    if (this.age >= 0) { for (let i = 0; i < N; i++) sum[i] += now[i] * dt; this.held += dt; if ((this.age += dt) >= .1) { this.age = -1; const s = this.stands(); if (s > this.bar && this.rest > 16 && this.played > 6) { m.drop = true; this.rest = 0; this.bar = Math.max(2.5, s); } } }
    past.forEach((p, k) => { const e = 1 - Math.exp(-Math.max(dt / SPANS[k], dt / this.played)); for (let i = 0; i < N; i++) p[i] += (now[i] - p[i]) * e; });
    // How big the music is right now, next to how loud and how quiet this song has been so far.
    const to = (sec: number) => 1 - Math.exp(-Math.max(dt / sec, Math.min(.5, dt / this.played))); this.loud += (all - this.loud) * to(1); this.usual += (all - this.usual) * to(60); this.sway += (Math.abs(this.loud - this.usual) - this.sway) * (1 - Math.exp(-dt / 30));
    m.rush += (clamp(.5 + (this.loud - this.usual) / (this.sway * 4 + .03)) - m.rush) * (1 - Math.exp(-dt * 2.5));
  }
  private stands() {
    const { was, sum, held } = this; let s = -1;
    for (let k = 0; k < 3; k++) { let off = 0; for (let q = 0; q < 4; q++) { let d = 0; for (let i = q * Q; i < q * Q + Q; i++) { const x = sum[i] / held - was[k][i]; d += x / Q; off += Math.abs(x) / N; } s += d * SIGNS[k * 5 + q]; } s += off * SIGNS[k * 5 + 4]; }
    for (let q = 0; q < 4; q++) { let d = 0; for (let i = q * Q; i < q * Q + Q; i++) d += (was[0][i] - was[1][i]) / Q; s += d * GATHERS[q]; } return s;
  }
}
/**
 * What a scene gets to see of the music. Loud modern songs sit near the top of every meter all the time, so each part is measured
 * against its own last second or two: how loud it is sets where things rest, and what changes moves them.
 */
class Listener {
  m: Moment; private now = new Float32Array(N); private v = new Float32Array(N); private slow = new Float32Array(N); private fast = new Float32Array(N); private usual = new Map<string, number>(); private heard = -1; private flux = .02; private since = 1; private swell = new Swell();
  constructor() { const v = this.v; this.m = { t: 0, dt: 0, on: false, bass: 0, mid: 0, treb: 0, voice: 0, left: 0, right: 0, beat: 0, beats: 0, hit: false, rush: 0, drop: false, band: u => { const x = clamp(u) * (N - 1), i = Math.floor(x); return lerp(v[i], v[Math.min(N - 1, i + 1)], x - i); } }; }
  private part(name: string, x: number, swing: number) { const u = this.usual.get(name) ?? x, n = u + (x - u) * (1 - Math.exp(-this.m.dt * .8)); this.usual.set(name, n); return clamp(n * .7 + (x - n) * swing); }
  hear(a: Audio, dt: number, gain: number) {
    const { m, now, v, slow, fast } = this; m.t += dt; m.dt = dt; m.on = Math.max(a.peakL, a.peakR) > .0005; a.bands(now, gain);
    const fall = Math.exp(-dt * 6), rise = 1 - Math.exp(-dt * 45), settle = 1 - Math.exp(-dt), follow = 1 - Math.exp(-dt * 16); let more = 0, near = 0, all = 0;
    for (let i = 0; i < 6; i++) near += now[i];
    for (let i = 0; i < N; i++) {
      all += now[i] / N; more += Math.max(0, now[i] - fast[i]) / N; fast[i] += (now[i] - fast[i]) * follow; slow[i] += (now[i] - slow[i]) * settle;
      // A note stands out from the ones beside it, and from what was there before.
      near += (now[i + 6] ?? 0) - (now[i - 7] ?? 0); const beside = near / (Math.min(N, i + 7) - Math.max(0, i - 6));
      const to = clamp(slow[i] * .55 + (now[i] - slow[i]) * 2.3 + (now[i] - beside) * 2); v[i] = to > v[i] ? v[i] + (to - v[i]) * rise : Math.max(to, v[i] * fall);
    }
    // A kick drum is not always to be heard in a wall of guitars, so a jump in the whole sound counts as a beat too,
    // and a smaller one will do when the last beat was a while ago.
    this.since += dt; const kick = this.heard >= 0 && a.beats !== this.heard, wait = clamp(2.1 - this.since * 1.3, .95, 1.8), jump = more > this.flux * wait + .006; this.heard = a.beats; this.flux += (more - this.flux) * (1 - Math.exp(-dt * 1.5));
    m.hit = m.on && (kick || jump) && this.since > .24; if (m.hit) { m.beats++; m.beat = 1; this.since = 0; } else m.beat *= Math.exp(-dt * 5);
    this.swell.hear(now, all, m);
    m.bass = this.part('bass', clamp(a.bass), 3); m.mid = this.part('mid', clamp(a.mid), 3.4); m.treb = this.part('treb', clamp(a.treb), 3.4); m.voice = this.part('voice', clamp(a.voice), 3);
    m.left = this.part('left', clamp(a.rmsL * a.lift * 2.4), 2.4); m.right = this.part('right', clamp(a.rmsR * a.lift * 2.4), 2.4); return m;
  }
}
function make(look: Look, c: HTMLCanvasElement): Vis {
  const k = c.getContext('2d', { alpha: false })!, keep = new Kept(), paint = look.start(keep), ear = new Listener(); if (import.meta.env.DEV || import.meta.env.VITE_PEEK) Object.assign(window, { ear });
  return { frame(a, dt, _, o) { const m = ear.hear(a, dt, o.gain); show(k, v => { keep.fit(); paint(v, m); }); film(k, look.grain); } };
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
  const band = (u: number) => clamp(.82 - u * .5 + .2 * Math.sin(u * 23 + 1)), m: Moment = { t, dt: 1 / 30, on: true, bass: .7, mid: .6, treb: .45, voice: .5, left: .7, right: .62, beat: .6, beats: 5, hit: false, rush: .6, drop: false, band };
  const keep = new Kept(), paint = looks[scene].start(keep); show(c, v => { for (let i = 0; i < 12; i++) { keep.fit(); paint(v, m); m.t += m.dt; } });
}
export { g };
