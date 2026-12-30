// The rhythm game's rules and its picture: notes coming down a neck towards five targets.
import { css } from './vis/types';
import { mix, type Palette, type RGB } from './theme';

export interface Chart { bpm: number; beats: number[]; bar: number; levels: number[][] }
/** slur: can be hammered on or pulled off. phrase: which run of power notes it belongs to, or -1. */
export interface Note { at: number; lanes: number; held: number; slur: boolean; phrase: number; got: number; end: number; gone: boolean; last: number }
export const LEVELS = ['Easy', 'Medium', 'Hard', 'Expert'], LANES = [3, 4, 5, 5], WINDOW = .1, SHARP = .042;
export const COLORS: RGB[] = [[40, 205, 90], [238, 54, 58], [250, 205, 40], [48, 128, 250], [250, 135, 30]];
const bits = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };

const SLUR = 32, LENIENT = .065;
/** Keeps score. Times are seconds into the song. */
export class Round {
  notes: Note[]; score = 0; streak = 0; best = 0; hit = 0; missed = 0; early: number[] = []; full: number; private first = 0;
  held: boolean[] = [false, false, false, false, false]; word = ''; wordAt = -9; onHit = (_lane: number, _sharp: boolean) => {}; onDrop = () => {}; onPower = (_on: boolean) => {};
  /** Power fills by finishing runs of glowing notes, and doubles the score while it burns down. */
  power = 0; burning = false; private phrases: { left: number; lost: boolean }[] = []; private was = 0; private beat: number;
  private changed = -9; private struck = -9; private slurred = -9; private strumAt = -1;
  constructor(flat: number[], readonly lanes: number, readonly strum: boolean, chart: Chart) {
    this.notes = []; for (let i = 0; i + 2 < flat.length; i += 3) this.notes.push({ at: flat[i], lanes: flat[i + 1] & 31, held: flat[i + 2], slur: strum && (flat[i + 1] & SLUR) > 0, phrase: -1, got: 0, end: 0, gone: false, last: 0 });
    let s = 0, k = 0; for (const n of this.notes) { k++; const x = Math.min(4, 1 + Math.floor(k / 10)); s += (100 * bits(n.lanes) + 100 * n.held) * x; } this.full = s; this.beat = 60 / chart.bpm;
    // Every quarter of a minute or so, two bars hold a run of power notes.
    for (let every = Math.max(16, Math.round(15 / this.beat / 4) * 4), b = chart.bar + 8; b + 8 < chart.beats.length; b += every) { const run = this.notes.filter(n => n.at >= chart.beats[b] - .03 && n.at < chart.beats[b + 8] - .03); if (run.length < 3) continue; for (const n of run) n.phrase = this.phrases.length; this.phrases.push({ left: run.length, lost: false }); }
  }
  get base() { return Math.min(4, 1 + Math.floor(this.streak / 10)); }
  get times() { return this.base * (this.burning ? 2 : 1); }
  get accuracy() { const n = this.hit + this.missed; return n ? this.hit / n : 1; }
  get stars() { const r = this.full ? this.score / this.full : 0; return r > .9 ? 5 : r > .74 ? 4 : r > .55 ? 3 : r > .32 ? 2 : r > .1 ? 1 : 0; }
  glows(n: Note) { return n.phrase >= 0 && !this.phrases[n.phrase].lost; }
  private drop() { if (this.streak >= 10) this.onDrop(); this.streak = 0; }
  private say(w: string, t: number) { this.word = w; this.wordAt = t; }
  private take(n: Note, lanes: number, t: number, slur = false) {
    const off = t - n.at, sharp = Math.abs(off) <= SHARP; if (!n.got && !slur) this.early.push(off); n.got |= lanes; this.struck = t; this.strumAt = -1; if (slur) this.slurred = t;
    if (n.got === n.lanes) {
      this.streak++; this.best = Math.max(this.best, this.streak); this.hit++; if (n.held) { n.end = n.at + n.held; n.last = t; }
      if (n.phrase >= 0) { const p = this.phrases[n.phrase]; if (--p.left === 0 && !p.lost) { this.power = Math.min(1, this.power + .25); this.onPower(false); } }
    }
    this.score += (sharp ? 100 : 60) * bits(lanes) * this.times; this.say(sharp ? 'Perfect' : off < 0 ? 'Early' : 'Late', t);
    for (let l = 0; l < 5; l++) if (lanes >> l & 1) this.onHit(l, sharp);
  }
  private *open(t: number) { for (let i = this.first; i < this.notes.length && this.notes[i].at < t + WINDOW; i++) { const n = this.notes[i]; if (!n.gone && n.got !== n.lanes && n.at > t - WINDOW) yield n; } }
  private get down() { let d = 0; for (let l = 0; l < this.lanes; l++) if (this.held[l]) d |= 1 << l; return d; }
  /** A single note only needs its own fret to be the highest one held. A chord needs exactly its own. */
  private fits(n: Note) { const d = this.down; return n.lanes === d || bits(n.lanes) === 1 && d >= n.lanes && d < n.lanes * 2; }
  press(lane: number, t: number) {
    if (lane >= this.lanes) return; this.held[lane] = true; if (this.strum) return this.fretted(t);
    for (const n of this.open(t)) if ((n.lanes & ~n.got) >> lane & 1) return this.take(n, 1 << lane, t);
    this.stray(t);
  }
  release(lane: number, t: number) { this.held[lane] = false; if (this.strum && lane < this.lanes) this.fretted(t); }
  /** Changing frets finishes a strum that came a hair too soon, or plays a hammer-on or pull-off by itself. */
  private fretted(t: number) { this.changed = t; if (this.strumAt >= 0) for (const n of this.open(t)) if (this.fits(n)) return this.take(n, n.lanes, t); this.slur(t, WINDOW); }
  private slur(t: number, ahead: number) {
    for (let i = this.first; i < this.notes.length && this.notes[i].at <= t + ahead; i++) { const n = this.notes[i]; if (n.gone || n.got === n.lanes || n.at <= t - WINDOW) continue; const p = this.notes[i - 1]; if (n.slur && p && p.got === p.lanes && this.changed > this.struck - .001 && this.fits(n)) this.take(n, n.lanes, t, true); return; }
  }
  /** One flick of the strum bar plays whatever is held. */
  strike(t: number) {
    for (const n of this.open(t)) if (this.fits(n)) return this.take(n, n.lanes, t);
    if (t - this.slurred < .09) return; // strummed along with a hammer-on, which is no mistake
    if (this.strumAt >= 0) this.stray(t); this.strumAt = t;
  }
  /** Sets the power off, from half full. */
  ignite() { if (this.burning || this.power < .5) return; this.burning = true; this.onPower(true); }
  /** Playing where nothing was asked for ends a streak, but tapping along in a gap costs nothing. */
  private stray(t: number) { for (let i = this.first; i < this.notes.length && this.notes[i].at < t + .45; i++) if (!this.notes[i].gone && this.notes[i].at > t - .3) { this.drop(); this.lose(t); this.say('Miss', t); return; } }
  private lose(t: number) { const n = this.notes.find(n => n.phrase >= 0 && n.got !== n.lanes && !n.gone && n.at > t - WINDOW); if (n && n.at < t + .2) this.phrases[n.phrase].lost = true; }
  update(t: number, auto: boolean, whammy = false) {
    const dt = Math.max(0, Math.min(.1, t - this.was)); this.was = t;
    if (this.burning && (this.power -= dt / (this.beat * 32)) <= 0) { this.power = 0; this.burning = false; } if (auto) this.ignite();
    if (this.strumAt >= 0 && t - this.strumAt > LENIENT) { this.strumAt = -1; this.stray(t); } if (this.strum && !auto) this.slur(t, .015);
    for (let i = this.first; i < this.notes.length; i++) {
      const n = this.notes[i]; if (n.at > t) break;
      if (auto && !n.got && !n.gone) this.take(n, n.lanes, n.at);
      if (n.got !== n.lanes && !n.gone && t > n.at + WINDOW) { n.gone = true; this.missed++; if (n.phrase >= 0) this.phrases[n.phrase].lost = true; this.drop(); this.say('Miss', t); }
      if (n.end) {
        let on = auto; if (!on) { on = true; for (let l = 0; l < 5; l++) if (n.lanes >> l & 1 && !this.held[l]) on = false; }
        const to = Math.min(t, n.end); if (on && to > n.last) { this.score += (to - n.last) * 100 * this.times; if (whammy && this.glows(n)) this.power = Math.min(1, this.power + (to - n.last) / (this.beat * 24)); n.last = to; }
        // Letting go a touch early still counts as the whole note.
        if (!on && n.end - t < .15) { this.score += Math.max(0, n.end - n.last) * 100 * this.times; n.end = 0; } else if (!on || t >= n.end) n.end = 0;
      }
      if (i === this.first && t > n.at + n.held + .6) this.first++;
    }
  }
  /** Notes worth drawing at this moment. */
  *near(t: number, ahead: number) { for (let i = this.first; i < this.notes.length && this.notes[i].at < t + ahead; i++) yield this.notes[i]; }
}

interface Spark { x: number; y: number; vx: number; vy: number; life: number; c: RGB }
const sprite = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); return c; };
const oval = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };
/** A gem: dark metal seat, coloured collar with a lit rim, and a pale cap. Drawn once, large, then scaled. */
const gem = (c: RGB, slur = false) => sprite(256, 150, g => {
  const dark = mix(c, [0, 0, 0], .62), lite = mix(c, [255, 255, 255], .55);
  oval(g, 128, 92, 122, 52); let f = g.createLinearGradient(0, 60, 0, 146); f.addColorStop(0, '#6d7278'); f.addColorStop(.45, '#25282c'); f.addColorStop(1, '#0a0b0c'); g.fillStyle = f; g.fill();
  oval(g, 128, 78, 108, 48); f = g.createLinearGradient(20, 0, 236, 0); f.addColorStop(0, css(dark)); f.addColorStop(.3, css(c)); f.addColorStop(.5, css(lite)); f.addColorStop(.7, css(c)); f.addColorStop(1, css(dark)); g.fillStyle = f; g.fill();
  oval(g, 128, 64, 104, 43); f = g.createLinearGradient(0, 20, 0, 108); f.addColorStop(0, css(lite)); f.addColorStop(.4, css(c)); f.addColorStop(1, css(mix(c, [0, 0, 0], .3))); g.fillStyle = f; g.fill();
  // Hammer-ons have a wide lit cap with no dark ring.
  if (slur) { oval(g, 128, 58, 74, 29); f = g.createRadialGradient(128, 56, 6, 128, 58, 76); f.addColorStop(0, '#fff'); f.addColorStop(.6, '#fff'); f.addColorStop(1, css(lite, .2)); g.fillStyle = f; g.fill(); return; }
  oval(g, 128, 62, 52, 21); g.fillStyle = '#15171a'; g.fill(); oval(g, 128, 56, 46, 18); f = g.createLinearGradient(0, 38, 0, 76); f.addColorStop(0, '#fff'); f.addColorStop(1, '#b9c0c6'); g.fillStyle = f; g.fill();
});
const target = (c: RGB, down: boolean) => sprite(256, 150, g => {
  oval(g, 128, 82, 124, 54); let f = g.createLinearGradient(0, 28, 0, 136); f.addColorStop(0, '#9aa1a8'); f.addColorStop(.5, '#3a3e43'); f.addColorStop(1, '#121315'); g.fillStyle = f; g.fill();
  oval(g, 128, 78, 106, 44); g.fillStyle = css(down ? c : mix(c, [0, 0, 0], .35)); g.fill();
  oval(g, 128, 80, 82, 33); f = g.createRadialGradient(128, 84, 4, 128, 80, 84); if (down) { f.addColorStop(0, '#fff'); f.addColorStop(.5, css(mix(c, [255, 255, 255], .4))); f.addColorStop(1, css(c)); } else { f.addColorStop(0, '#2b2e32'); f.addColorStop(1, '#0b0c0d'); } g.fillStyle = f; g.fill();
});
const glow = (c: RGB) => sprite(128, 128, g => { const f = g.createRadialGradient(64, 64, 0, 64, 64, 64); f.addColorStop(0, css(mix(c, [255, 255, 255], .75))); f.addColorStop(.25, css(c, .75)); f.addColorStop(1, css(c, 0)); g.fillStyle = f; g.fillRect(0, 0, 128, 128); });

export const POWER: RGB = [70, 190, 255];
/** A burst of fire, worked out once as a strip of frames: noise rising through a tongue shape that tears apart as it dies. */
const FRAMES = 20, FW = 80, FH = 136, LIFE = .46;
const rough = (x: number, y: number) => { const h = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }, i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
let shape: Float32Array | null = null;
const flameShape = () => { if (shape) return shape; const o = shape = new Float32Array(FRAMES * FW * FH);
  for (let k = 0; k < FRAMES; k++) { const u = k / (FRAMES - 1), tall = Math.min(1, .35 + u * 4) * (1 - .25 * u), tear = Math.max(0, u - .4) / .6;
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) { const y = 1 - j / FH, x = i / FW * 2 - 1, n = rough(x * 2.4 + 9, y * 3.2 - u * 6) * .62 + rough(x * 5.5, y * 7 - u * 11 + 40) * .38, h = y / tall; if (h >= 1) continue;
      const wide = .78 * (1 - h) ** .62 * (.55 + .45 * Math.min(1, h * 7)), v = (1 - Math.abs(x + (n - .5) * 1.1 * h) / Math.max(.01, wide)) * (1.15 - h * .75) + (n - .5) * .9 * h - tear * (.35 + n * .95); o[(k * FH + j) * FW + i] = Math.max(0, Math.min(1, v)) * Math.min(1, (1 - Math.abs(x)) * 6); } }
  return o; };
const fire = (c: RGB, cold = false) => sprite(FW * FRAMES, FH, g => { const f = flameShape(), im = g.createImageData(FW * FRAMES, FH), low: RGB = cold ? [20, 70, 255] : mix([255, 60, 8], c, .45), mid: RGB = cold ? [60, 180, 255] : [255, 138, 24], high: RGB = cold ? [190, 240, 255] : [255, 226, 128];
  for (let k = 0; k < FRAMES; k++) for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) { const v = f[(k * FH + j) * FW + i]; if (v <= 0) continue; const q = v < .3 ? mix(low, mid, v / .3) : v < .62 ? mix(mid, high, (v - .3) / .32) : mix(high, [255, 255, 255], (v - .62) / .38), o = (j * FW * FRAMES + k * FW + i) * 4; im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = Math.min(1, v * 3.6) * 255; }
  g.putImageData(im, 0, 0); });

export class Neck {
  private g; private gems = COLORS.map(c => gem(c)); private slurs = COLORS.map(c => gem(c, true)); private dull = gem([92, 96, 102]); private up = COLORS.map(c => target(c, false)); private down = COLORS.map(c => target(c, true)); private glows = COLORS.map(glow); private halo = glow(POWER); private fires = COLORS.map(c => fire(c)); private blue = fire(POWER, true); private flames: { lane: number; age: number; size: number; flip: number }[] = []; private burst = 0;
  private sparks: Spark[] = []; private flash = [0, 0, 0, 0, 0]; private shake = 0; private W = 0; private H = 0; private pop = 0;
  constructor(private c: HTMLCanvasElement) { this.g = c.getContext('2d')!; }
  hit(lane: number, sharp: boolean, lanes: number) {
    this.flash[lane] = 1; this.pop = 1; this.flames.push({ lane, age: 0, size: sharp ? 1 : .72, flip: Math.random() < .5 ? -1 : 1 }); if (this.flames.length > 40) this.flames.shift(); const x = this.x(lane + .5, 0, lanes), y = this.y(0), u = this.H / 900;
    for (let i = 0; i < (sharp ? 14 : 7); i++) { const a = -Math.PI / 2 + (Math.random() - .5) * 1.9, v = (240 + Math.random() * 420) * u; this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .5 + Math.random() * .35, c: COLORS[lane] }); }
  }
  drop() { this.shake = 1; }
  power(on: boolean) { this.burst = on ? 1 : .55; }
  // Distance d runs from 0 at the targets to 1 where notes appear. Everything shrinks the way it would down a real neck.
  private s(d: number) { return 1 / (1 + Math.max(-.22, d) * 3.1); }
  private y(d: number) { const top = this.H * .13; return top + (this.H * .85 - top) * this.s(d); }
  private get half() { return Math.min(this.W * .33, this.H * .47); }
  private x(lane: number, d: number, lanes: number) { return this.W / 2 + (lane / lanes * 2 - 1) * this.half * (lanes / 5) ** .5 * this.s(d); }
  private strip(a: number, b: number, d0: number, d1: number, lanes: number) { const g = this.g; g.beginPath(); g.moveTo(this.x(a, d0, lanes), this.y(d0)); g.lineTo(this.x(b, d0, lanes), this.y(d0)); g.lineTo(this.x(b, d1, lanes), this.y(d1)); g.lineTo(this.x(a, d1, lanes), this.y(d1)); g.closePath(); }
  draw(t: number, dt: number, r: Round, chart: Chart, ahead: number, p: Palette, beat: number, keys: string[] | null) {
    const c = this.c, g = this.g, ratio = Math.min(2, devicePixelRatio || 1), W = Math.max(2, Math.round(c.clientWidth * ratio)), H = Math.max(2, Math.round(c.clientHeight * ratio)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } this.W = W; this.H = H;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); this.shake *= Math.exp(-dt * 9); if (this.shake > .02) g.translate(Math.sin(t * 90) * this.shake * H * .006, 0);
    const n = r.lanes, hot = r.base === 4 || r.burning, dark = p.light ? mix(p.glow, [0, 0, 0], .72) : mix(p.glass, [0, 0, 0], .55), glowing: RGB = p.light ? [225, 232, 215] : p.glow, edge: RGB = r.burning ? POWER : hot ? (p.light ? [255, 150, 90] as RGB : p.hot) : glowing, near = -.2;
    // Neck, frets on the beat, and strings.
    this.strip(0, n, near, 1, n); g.fillStyle = css(dark, .86); g.fill();
    if (hot) { const f = g.createLinearGradient(0, this.y(1), 0, this.y(near)); f.addColorStop(0, css(edge, 0)); f.addColorStop(1, css(edge, (r.burning ? .24 : .1) + .12 * beat)); g.fillStyle = f; g.fill(); }
    for (let l = 0; l < n; l++) if (r.held[l] || this.flash[l] > .02) { this.strip(l, l + 1, near, 1, n); const f = g.createLinearGradient(0, this.y(.75), 0, this.y(0)); f.addColorStop(0, css(COLORS[l], 0)); f.addColorStop(1, css(COLORS[l], Math.max(r.held[l] ? .22 : 0, this.flash[l] * .42))); g.fillStyle = f; g.fill(); }
    let i = 0, hi = chart.beats.length; while (i < hi) { const m = i + hi >> 1; if (chart.beats[m] < t - ahead * .25) i = m + 1; else hi = m; }
    for (; i < chart.beats.length && chart.beats[i] < t + ahead; i++) { const d = (chart.beats[i] - t) / ahead, bar = (i - chart.bar) % 4 === 0, s = this.s(d); if (d < near) continue; g.beginPath(); g.moveTo(this.x(0, d, n), this.y(d)); g.lineTo(this.x(n, d, n), this.y(d)); g.strokeStyle = css(glowing, bar ? .5 : .2); g.lineWidth = (bar ? 5 : 2.500) * s * H / 900; g.stroke(); }
    for (let l = 1; l < n; l++) { g.beginPath(); g.moveTo(this.x(l, near, n), this.y(near)); g.lineTo(this.x(l, 1, n), this.y(1)); g.strokeStyle = css(glowing, .16); g.lineWidth = 1.5 * H / 900; g.stroke(); }
    for (const side of [0, n]) { const w = .045 * (side ? 1 : -1); this.strip(side, side + w * n / 5, near, 1, n); const f = g.createLinearGradient(0, this.y(1), 0, this.y(near)); f.addColorStop(0, css(edge, .25)); f.addColorStop(1, css(mix(edge, [255, 255, 255], .25 * beat), .95)); g.fillStyle = f; g.fill(); }
    const lane = this.x(1, 0, n) - this.x(0, 0, n), list = [...r.near(t, ahead)].reverse();
    // Held notes lie on the neck, under everything else.
    for (const q of list) if (q.held) { const on = q.end > 0, d1 = Math.min(1, (q.at + q.held - t) / ahead), d0 = on ? 0 : Math.max(near, (q.at - t) / ahead), over = q.got === q.lanes && !on; if (d1 <= d0 || over) continue;
      for (let l = 0; l < n; l++) if (q.lanes >> l & 1) { this.strip(l + .38, l + .62, d0, d1, n); g.fillStyle = q.gone ? 'rgba(90,94,100,.6)' : css(on ? mix(COLORS[l], [255, 255, 255], .35 + .25 * beat) : COLORS[l], .88); g.fill(); if (on) { this.flash[l] = Math.max(this.flash[l], .55); if (!this.flames.some(f => f.lane === l && f.age < LIFE * .42)) this.flames.push({ lane: l, age: LIFE * .12, size: .62, flip: Math.random() < .5 ? -1 : 1 }); } } }
    for (let l = 0; l < n; l++) { const x = this.x(l + .5, 0, n), y = this.y(0), w = lane * .96, h = w * .586, press = r.held[l] || this.flash[l] > .4 ? h * .06 : 0; g.drawImage((r.held[l] || this.flash[l] > .4 ? this.down : this.up)[l], x - w / 2, y - h * .54 + press, w, h);
      if (!press && keys) { g.font = `720 ${h * .36}px 'Archivo Variable',sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.82)'; g.fillText(keys[l], x, y + h * .01, w * .5); } }
    for (const q of list) { const d = (q.at - t) / ahead; if (d < near || q.got === q.lanes) continue; const s = this.s(d), w = lane * s * .9, h = w * .586; g.globalAlpha = Math.min(1, (1 - d) * 5) * (q.gone ? Math.max(0, 1 + d * 5) : 1);
      const ls: number[] = []; for (let l = 0; l < n; l++) if ((q.lanes & ~q.got) >> l & 1) ls.push(l);
      if (ls.length > 1) { const y = this.y(d); g.fillStyle = q.gone ? '#555' : '#e8ecef'; g.fillRect(this.x(ls[0] + .5, d, n), y - h * .1, this.x(ls[ls.length - 1] + .5, d, n) - this.x(ls[0] + .5, d, n), h * .16); }
      if (!q.gone && r.glows(q)) { g.globalCompositeOperation = 'lighter'; const a = g.globalAlpha; g.globalAlpha = a * (.6 + .4 * beat); for (const l of ls) { const z = w * 1.75; g.drawImage(this.halo, this.x(l + .5, d, n) - z / 2, this.y(d) - h * .2 - z * .32, z, z * .64); } g.globalAlpha = a; g.globalCompositeOperation = 'source-over'; }
      for (const l of ls) g.drawImage(q.gone ? this.dull : (q.slur ? this.slurs : this.gems)[l], this.x(l + .5, d, n) - w / 2, this.y(d) - h * .62, w, h); g.globalAlpha = 1; }
    // Light on top.
    g.globalCompositeOperation = 'lighter';
    for (let l = 0; l < n; l++) if ((this.flash[l] *= Math.exp(-dt * 8)) > .02) { const k = this.flash[l], w = lane * (1.1 + (1 - k) * 1.3); g.globalAlpha = k; g.drawImage(this.glows[l], this.x(l + .5, 0, n) - w / 2, this.y(0) - w * .62, w, w); }
    for (let k = this.flames.length - 1; k >= 0; k--) { const f = this.flames[k]; if ((f.age += dt) >= LIFE) { this.flames.splice(k, 1); continue; } const w = lane * 1.25 * (.75 + .25 * f.size), h = lane * 1.9 * f.size, x = this.x(f.lane + .5, 0, n), y = this.y(0) + lane * .13, at = Math.min(FRAMES - 1, Math.floor(f.age / LIFE * FRAMES)), im = r.burning ? this.blue : this.fires[f.lane];
      g.save(); g.translate(x, y); g.scale(f.flip, 1); g.drawImage(im, at * FW, 0, FW, FH, -w / 2, -h, w, h); g.restore(); }
    if ((this.burst *= Math.exp(-dt * 4)) > .02) { this.strip(0, n, near, 1, n); g.fillStyle = css(POWER, this.burst * .55); g.fill(); }
    for (let k = this.sparks.length - 1; k >= 0; k--) { const s = this.sparks[k]; if ((s.life -= dt) <= 0) { this.sparks.splice(k, 1); continue; } s.vy += H * 1.5 * dt; s.x += s.vx * dt; s.y += s.vy * dt; g.globalAlpha = Math.min(1, s.life * 3); const z = H * .012; g.drawImage(this.glows[COLORS.indexOf(s.c)], s.x - z, s.y - z, z * 2, z * 2); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    this.pop *= Math.exp(-dt * 10); const age = t - r.wordAt; if (age < .5 && age >= -.1) { g.globalAlpha = Math.min(1, (.5 - age) * 5); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `750 ${H * (.036 + .006 * this.pop)}px 'Archivo Variable',sans-serif`; g.fillStyle = r.word === 'Miss' ? '#ff6a5e' : r.word === 'Perfect' ? '#fff' : css(glowing); g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = H * .007; g.lineJoin = 'round'; const y = H * .95; g.strokeText(r.word, W / 2, y); g.fillText(r.word, W / 2, y); g.globalAlpha = 1; }
  }
}
