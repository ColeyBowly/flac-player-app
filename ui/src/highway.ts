// The rhythm game's rules and its picture: notes coming down a neck towards five targets.
import gems from './scenes/gems.webp';
import { css } from './vis/types';
import { mix, type Palette, type RGB } from './theme';

/** bars: which beats start a bar, if known. stars: runs of power notes as start, end pairs in seconds. solos: guitar solos, the same way. made: written by the networks, for one level. */
export interface Chart { bpm: number; beats: number[]; bar: number; levels: (number[] | null)[]; bars?: number[] | null; stars?: number[] | null; solos?: number[] | null; made?: boolean }
/** slur: can be hammered on or pulled off. phrase: which run of power notes it belongs to, or -1. */
export interface Note { at: number; lanes: number; held: number; slur: boolean; phrase: number; got: number; end: number; gone: boolean; last: number }
export const LEVELS = ['Easy', 'Medium', 'Hard', 'Expert'], LANES = [3, 4, 5, 5], WINDOW = .1, SHARP = .042;
export const COLORS: RGB[] = [[40, 205, 90], [238, 54, 58], [250, 205, 40], [48, 128, 250], [250, 135, 30]];
const bits = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };

/** A guitar solo in a round. got and lost count its notes so far, and bonus is what it paid once it was over. */
export interface Solo { from: number; to: number; total: number; got: number; lost: number; over: number; bonus: number }
const SLUR = 32, LENIENT = .065;
/** In a note's lanes: strummed with no fret held, shown as a bar across the neck. */
export const OPEN = 64;
/** Keeps score. Times are seconds into the song. */
export class Round {
  progress = 0;
  get fullCombo() { return this.best === this.notes.length && this.hit > 0; }
  get snapshot() { return { score: Math.round(this.score), streak: this.streak, accuracy: this.accuracy, stars: this.stars, progress: this.progress }; }
  notes: Note[]; score = 0; streak = 0; best = 0; hit = 0; missed = 0; early: number[] = []; full: number; private first = 0;
  held: boolean[] = [false, false, false, false, false]; word = ''; wordAt = -9; onHit = (_lane: number, _sharp: boolean) => {}; onDrop = () => {}; onPower = (_on: boolean) => {};
  /** Power fills by finishing runs of glowing notes, and doubles the score while it burns down. */
  power = 0; burning = false; private phrases: { left: number; lost: boolean }[] = []; private was = 0; private beat: number;
  solos: Solo[] = [];
  /** Called when the part should go quiet: a note went by, a strum hit nothing, or a held note was let go. */
  onQuiet = (_why: 'miss' | 'stray' | 'release') => {};
  /** In a battle a finished run of glowing notes earns an attack in place of power. */
  onEarn: (() => void) | null = null;
  /** How many taps each snapped string still needs. Nothing can be played on one until then. */
  broken = [0, 0, 0, 0, 0]; onMend = (_lane: number) => {};
  private changed = -9; private struck = -9; private slurred = -9; private strumAt = -1;
  constructor(flat: number[], readonly lanes: number, readonly strum: boolean, chart: Chart, open = strum) {
    this.notes = []; for (let i = 0; i + 2 < flat.length; i += 3) this.notes.push({ at: flat[i], lanes: flat[i + 1] & OPEN ? (open ? OPEN : 1) : flat[i + 1] & 31, held: flat[i + 2], slur: strum && (flat[i + 1] & SLUR) > 0, phrase: -1, got: 0, end: 0, gone: false, last: 0 });
    let s = 0, k = 0; for (const n of this.notes) { k++; const x = Math.min(4, 1 + Math.floor(k / 10)); s += (100 * bits(n.lanes) + 100 * n.held) * x; } this.full = s; this.beat = 60 / chart.bpm;
    for (let i = 0; i + 1 < (chart.solos?.length ?? 0); i += 2) { const from = chart.solos![i] - .03, to = chart.solos![i + 1] - .03, total = this.notes.filter(n => n.at >= from && n.at < to).length; if (total >= 8) this.solos.push({ from, to, total, got: 0, lost: 0, over: 0, bonus: 0 }); }
    // Every quarter of a minute or so, two bars hold a run of power notes.
    if (chart.stars?.length) for (let i = 0; i + 1 < chart.stars.length; i += 2) this.phrase(chart.stars[i], chart.stars[i + 1]);
    else for (let every = Math.max(16, Math.round(15 / this.beat / 4) * 4), b = chart.bar + 8; b + 8 < chart.beats.length; b += every) this.phrase(chart.beats[b] - .03, chart.beats[b + 8] - .03);
  }
  /** The solo being played, or the one that has just ended. */
  solo(t: number) { for (const s of this.solos) if (t > s.from - 1.2 && (s.over ? t < s.over + 2.6 : t < s.to + 1)) return s; return null; }
  /** How much of the round's solo notes were hit, from 0 to 1, or nothing if it had none. */
  get soloed() { let n = 0, k = 0; for (const s of this.solos) { n += s.total; k += s.got; } return n ? k / n : null; }
  private inSolo(n: Note) { for (const s of this.solos) if (n.at >= s.from && n.at < s.to) return s; return null; }
  private phrase(from: number, to: number) { const run = this.notes.filter(n => n.at >= from && n.at < to); if (run.length < 3) return; for (const n of run) n.phrase = this.phrases.length; this.phrases.push({ left: run.length, lost: false }); }
  get base() { return Math.min(4, 1 + Math.floor(this.streak / 10)); }
  get times() { return this.base * (this.burning ? 2 : 1); }
  get accuracy() { const n = this.hit + this.missed; return n ? this.hit / n : 1; }
  /** Bonuses for solos are extra, so they never decide the stars. */
  get stars() { const r = this.full ? (this.score - this.solos.reduce((n, s) => n + s.bonus, 0)) / this.full : 0; return r > .9 ? 5 : r > .74 ? 4 : r > .55 ? 3 : r > .32 ? 2 : 1; }
  glows(n: Note) { return n.phrase >= 0 && !this.phrases[n.phrase].lost; }
  private drop() { if (this.streak >= 10) this.onDrop(); this.streak = 0; }
  private say(w: string, t: number) { this.word = w; this.wordAt = t; }
  private take(n: Note, lanes: number, t: number, slur = false) {
    const off = t - n.at, sharp = Math.abs(off) <= SHARP; if (!n.got && !slur) this.early.push(off); n.got |= lanes; this.struck = t; this.strumAt = -1; if (slur) this.slurred = t;
    if (n.got === n.lanes) {
      this.streak++; this.best = Math.max(this.best, this.streak); this.hit++; const solo = this.inSolo(n); if (solo) solo.got++; if (n.held) { n.end = n.at + n.held; n.last = t; }
      if (n.phrase >= 0) { const p = this.phrases[n.phrase]; if (--p.left === 0 && !p.lost && this.onEarn) this.onEarn(); else if (p.left === 0 && !p.lost) { this.power = Math.min(1, this.power + .25); this.onPower(false); } }
    }
    this.score += (sharp ? 100 : 60) * bits(lanes) * this.times; this.say(sharp ? 'Perfect' : off < 0 ? 'Early' : 'Late', t);
    if (lanes === OPEN) this.onHit(-1, sharp); for (let l = 0; l < 5; l++) if (lanes >> l & 1) this.onHit(l, sharp);
  }
  private *open(t: number) { for (let i = this.first; i < this.notes.length && this.notes[i].at < t + WINDOW; i++) { const n = this.notes[i]; if (!n.gone && n.got !== n.lanes && n.at > t - WINDOW) yield n; } }
  private get down() { let d = 0; for (let l = 0; l < this.lanes; l++) if (this.held[l]) d |= 1 << l; return d; }
  /** A single note only needs its own fret to be the highest one held. A chord needs exactly its own, and an open note none at all. */
  private fits(n: Note) { const d = this.down; if (n.lanes === OPEN) return d === 0; return n.lanes === d || bits(n.lanes) === 1 && d >= n.lanes && d < n.lanes * 2; }
  press(lane: number, t: number) {
    if (lane >= this.lanes) return; if (this.broken[lane]) { if (--this.broken[lane] === 0) this.onMend(lane); return; } this.held[lane] = true; if (this.strum) return this.fretted(t);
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
    if (t - this.slurred < .13) return; // strummed along with a hammer-on, which is no mistake
    if (this.strumAt >= 0) this.stray(t); this.strumAt = t;
  }
  /** Sets the power off, from half full. */
  ignite() { if (this.onEarn || this.burning || this.power < .5) return; this.burning = true; this.onPower(true); }
  /** Playing where nothing was asked for ends a streak, but tapping along in a gap costs nothing. */
  private stray(t: number) { for (let i = this.first; i < this.notes.length && this.notes[i].at < t + .45; i++) if (!this.notes[i].gone && this.notes[i].at > t - .3) { this.drop(); this.lose(t); this.say('Miss', t); this.onQuiet('stray'); return; } }
  private lose(t: number) { const n = this.notes.find(n => n.phrase >= 0 && n.got !== n.lanes && !n.gone && n.at > t - WINDOW); if (n && n.at < t + .2) this.phrases[n.phrase].lost = true; }
  update(t: number, auto: boolean, whammy = false) {
    const dt = Math.max(0, Math.min(.1, t - this.was)); this.was = t;
    if (this.burning && (this.power -= dt / (this.beat * 32)) <= 0) { this.power = 0; this.burning = false; } if (auto) this.ignite();
    if (this.strumAt >= 0 && t - this.strumAt > LENIENT) { this.strumAt = -1; this.stray(t); } if (this.strum && !auto) this.slur(t, .015);
    for (let i = this.first; i < this.notes.length; i++) {
      const n = this.notes[i]; if (n.at > t) break;
      if (auto && !n.got && !n.gone) this.take(n, n.lanes, n.at);
      if (n.got !== n.lanes && !n.gone && t > n.at + WINDOW) { n.gone = true; this.missed++; const solo = this.inSolo(n); if (solo) solo.lost++; if (n.phrase >= 0) this.phrases[n.phrase].lost = true; this.drop(); this.say('Miss', t); this.onQuiet('miss'); }
      if (n.end) {
        let on = auto; if (!on) { on = true; for (let l = 0; l < 5; l++) if (n.lanes >> l & 1 && !this.held[l]) on = false; }
        const to = Math.min(t, n.end); if (on && to > n.last) { this.score += (to - n.last) * 100 * this.times; if (whammy && this.glows(n)) this.power = Math.min(1, this.power + (to - n.last) / (this.beat * 24)); n.last = to; }
        // Letting go a touch early still counts as the whole note.
        if (!on && n.end - t < .15) { this.score += Math.max(0, n.end - n.last) * 100 * this.times; n.end = 0; } else if (!on || t >= n.end) { if (!on) this.onQuiet('release'); n.end = 0; }
      }
      if (i === this.first && t > n.at + n.held + .6) this.first++;
    }
    for (const s of this.solos) if (!s.over && s.got + s.lost === s.total) { s.over = Math.max(t, .01); s.bonus = s.got * 100; this.score += s.bonus; }
  }
  // Retain early hits, held frets and the streak when recycling a practice
  // block. At this point the last note in the old block is past its window.
  repeat(block: number) {
    const half = this.notes.length / 2;
    for (let i = 0; i < half; i++) {
      const a = this.notes[i], b = this.notes[i + half];
      a.gone = b.gone; a.got = b.got; a.last = b.last - block; a.end = Math.max(0, b.end - block);
      b.gone = false; b.got = b.last = b.end = 0;
    }
    this.first = 0; this.was -= block; this.struck -= block; this.changed -= block; this.slurred -= block;
    this.strumAt -= block; this.wordAt -= block; this.early.length = 0;
    for (const p of this.phrases) { p.left = 0; p.lost = false; }
    for (const n of this.notes) if (n.phrase >= 0) { const p = this.phrases[n.phrase]; if (n.got !== n.lanes) p.left++; if (n.gone) p.lost = true; }
  }
  /** Turns the single notes of a stretch into pairs. */
  double(from: number, to: number) { for (const n of this.notes) if (n.at >= from && n.at < to && !n.got && !n.gone && n.lanes !== OPEN && bits(n.lanes) === 1) { const up = n.lanes << 1; n.lanes |= up < 1 << this.lanes ? up : n.lanes >> 1; n.slur = false; } }
  /** Snaps the string that is needed soonest. */
  snap(t: number) { const n = this.notes.find(n => n.at > t + .6 && n.lanes !== OPEN); if (!n) return; const lane = 31 - Math.clz32(n.lanes); this.broken[lane] = 6; this.held[lane] = false; }
  /** Notes worth drawing at this moment. */
  *near(t: number, ahead: number) { for (let i = this.first; i < this.notes.length && this.notes[i].at < t + ahead; i++) yield this.notes[i]; }
}

const LINE = .86;
interface Spark { x: number; y: number; vx: number; vy: number; life: number; c: RGB }
const sprite = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); return c; };
/** The notes and fret buttons, rendered by art/make_gems.py: five colours across, one kind to a row, each cell 2.4 by 2 of a note's radius. */
const sheet = new Image(); sheet.src = gems; const CELL = 320, CELLH = 1867 / 7, KIND = { gem: 0, slur: 1, star: 2, starSlur: 3, up: 4, down: 5, dull: 6 };
/** The face of the neck: dark wood in the theme's colour, with grain that runs along it and joins up end to end. */
const wood = (dark: RGB, light: RGB) => sprite(512, 1024, g => {
  g.fillStyle = css(dark); g.fillRect(0, 0, 512, 1024); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { const x = rnd() * 512, w = .5 + rnd() * 2.6, k = rnd(), a = 1 + Math.floor(rnd() * 2), p = rnd() * 6.28, z = 2 + rnd() * 7; g.strokeStyle = k < .55 ? `rgba(0,0,0,${.1 + rnd() * .22})` : css(light, .02 + rnd() * .055); g.lineWidth = w; g.beginPath(); for (let y = 0; y <= 1024; y += 32) g.lineTo(x + Math.sin(y / 1024 * 6.2832 * a + p) * z, y); g.stroke(); }
  for (const y of [256, 768]) { g.save(); g.translate(256, y); g.fillStyle = css(light, .1); g.strokeStyle = css(light, .2); g.lineWidth = 2; g.beginPath(); g.moveTo(0, -54); g.lineTo(34, 0); g.lineTo(0, 54); g.lineTo(-34, 0); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  const f = g.createLinearGradient(0, 0, 512, 0); f.addColorStop(0, 'rgba(0,0,0,.6)'); f.addColorStop(.09, 'rgba(0,0,0,0)'); f.addColorStop(.91, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,.6)'); g.fillStyle = f; g.fillRect(0, 0, 512, 1024);
});
const glow = (c: RGB) => sprite(128, 128, g => { const f = g.createRadialGradient(64, 64, 0, 64, 64, 64); f.addColorStop(0, css(mix(c, [255, 255, 255], .75))); f.addColorStop(.25, css(c, .75)); f.addColorStop(1, css(c, 0)); g.fillStyle = f; g.fillRect(0, 0, 128, 128); });

export const POWER: RGB = [70, 190, 255], OPENED: RGB = [168, 74, 232];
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

const surfaces: RGB[] = [[0, 0, 0], [13, 38, 51], [54, 19, 44], [25, 43, 70], [32, 17, 55]];
function surface(style: number, dark: RGB, light: RGB) {
  if (!style) return wood(dark, light);
  return sprite(512, 1024, g => {
    g.fillStyle = css(surfaces[style]); g.fillRect(0, 0, 512, 1024);
    g.strokeStyle = css(light, .15); g.lineWidth = 2;
    for (let y = -256; y <= 1280; y += 128) for (let x = 0; x < 512; x += 128) {
      g.beginPath();
      if (style === 1) { g.moveTo(x + 28, y); g.lineTo(x + 28, y + 52); g.lineTo(x + 88, y + 92); g.lineTo(x + 88, y + 128); g.stroke(); g.beginPath(); g.arc(x + 28, y, 6, 0, Math.PI * 2); }
      if (style === 2) { g.moveTo(x, y); g.lineTo(x + 128, y + 128); g.moveTo(x + 128, y); g.lineTo(x, y + 128); }
      if (style === 3) { g.moveTo(x, y); g.lineTo(x + 128, y + 128); g.lineTo(x + 64, y); g.fillStyle = css(light, .055); g.fill(); }
      if (style === 4) g.ellipse(x, y, 100, 32, -.4, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

export class Neck {
  gem = 0; road = 0;
  /** What a battle does to the neck. */
  trouble = { shake: false, dark: false };
  private accent(l: number, x: number, y: number, z: number) {
    const g = this.g;
    g.save(); g.translate(x, y - .16 * z * this.squash); g.scale(z, z * this.squash);
    g.beginPath();
    if (this.gem === 1) g.ellipse(0, 0, 1.11, .86, 0, 0, Math.PI * 2);
    if (this.gem === 2) g.roundRect(-1.04, -.76, 2.08, 1.52, .18);
    if (this.gem === 3) { g.moveTo(0, -.99); g.lineTo(1.2, 0); g.lineTo(0, .99); g.lineTo(-1.2, 0); g.closePath(); }
    if (this.gem === 4) { g.moveTo(-.66, -.76); g.lineTo(1.2, -.76); g.lineTo(.66, .76); g.lineTo(-1.2, .76); g.closePath(); }
    g.fillStyle = this.gem === 1 ? '#0b0d15' : css(COLORS[l]); g.fill(); g.lineWidth = .09;
    g.strokeStyle = css(mix(COLORS[l], [255, 255, 255], .46)); g.stroke(); g.restore();
  }
  private g; private face: HTMLCanvasElement | null = null; private faceOf = ''; private flip = false; private glows = COLORS.map(glow); private halo = glow(POWER); private fires = COLORS.map(c => fire(c)); private blue = fire(POWER, true); private flames: { lane: number; age: number; size: number; flip: number }[] = []; private burst = 0;
  private sparks: Spark[] = []; private flash = [0, 0, 0, 0, 0]; private shake = 0; private wave = 0; private W = 0; private H = 0; private pop = 0;
  constructor(private c: HTMLCanvasElement) { this.g = c.getContext('2d')!; }
  hit(lane: number, sharp: boolean, lanes: number) {
    if (lane < 0) { this.pop = 1; this.wave = 1; for (let l = 0; l < lanes; l++) this.flames.push({ lane: l, age: 0, size: sharp ? .8 : .6, flip: Math.random() < .5 ? -1 : 1 }); return; }
    this.flash[lane] = 1; this.pop = 1; this.flames.push({ lane, age: 0, size: sharp ? 1 : .72, flip: Math.random() < .5 ? -1 : 1 }); if (this.flames.length > 40) this.flames.shift(); const x = this.x(lane + .5, 0, lanes), y = this.y(0), u = this.H / 900;
    for (let i = 0; i < (sharp ? 14 : 7); i++) { const a = -Math.PI / 2 + (Math.random() - .5) * 1.9, v = (240 + Math.random() * 420) * u; this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .5 + Math.random() * .35, c: COLORS[lane] }); }
  }
  clear() { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.c.width, this.c.height); }
  drop() { this.shake = 1; }
  power(on: boolean) { this.burst = on ? 1 : .55; }
  // Distance d runs from 0 at the buttons to 1 where notes appear. fall is how fast things shrink with distance: a low camera looks along the neck, a high one down on it.
  // rise then puts the buttons at LINE and the far end at the top, whatever the angle.
  private fall = 1.8; private rise = 1.26;
  private barsOf: Chart | null = null; private bars: Set<number> | null = null;
  private aim(height: number) { this.fall = 2.4 * .375 ** height; this.rise = (LINE - .05) * (1 + this.fall) / this.fall; }
  private s(d: number) { return 1 / (1 + Math.max(-.2, d) * this.fall); }
  private y(d: number) { return this.H * (LINE + this.rise * (this.s(d) - 1)); }
  /** Which distance a height on the screen is at, and how large things are there. */
  private at(y: number) { const s = 1 + (y / this.H - LINE) / this.rise; return [(1 / s - 1) / this.fall, s] as const; }
  /** How round a circle on the neck looks, against the angle the pieces were rendered from. */
  private get squash() { return this.rise / 1.4; }
  private get half() { return Math.min(this.W * .36, this.H * .43); }
  private x(lane: number, d: number, lanes: number) { return this.W / 2 + ((this.flip ? lanes - lane : lane) / lanes * 2 - 1) * this.half * (lanes / 5) ** .6 * this.s(d); }
  /** Draws one piece standing on the neck. Size is its radius on screen. */
  private piece(kind: number, colour: number, x: number, y: number, size: number) { if (sheet.complete && sheet.naturalWidth) this.g.drawImage(sheet, colour * CELL, kind * CELLH, CELL, CELLH, x - size * 1.2, y - size * this.squash, size * 2.4, size * 2 * this.squash); }
  /** An open note: a rounded bar the width of the neck, lit from above like the other pieces. */
  private open(d: number, z: number, n: number, c: RGB, slur: boolean) {
    const g = this.g, a = this.x(.06, d, n), b = this.x(n - .06, d, n), x = Math.min(a, b), w = Math.abs(b - a), y = this.y(d), h = z * .5 * this.squash, tall = z * .26, bar = (top: number, high: number, fill: string | CanvasGradient, inset = 0) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x + inset, top, w - inset * 2, high, high / 2); g.fill(); };
    bar(y - h * .3, h * 1.3, 'rgba(0,0,0,.5)'); bar(y - h / 2, h, css(mix(c, [0, 0, 0], .62))); const f = g.createLinearGradient(0, y - h / 2 - tall, 0, y + h / 2 - tall); f.addColorStop(0, css(mix(c, [255, 255, 255], .5))); f.addColorStop(.35, css(c)); f.addColorStop(1, css(mix(c, [0, 0, 0], .3))); bar(y - h / 2 - tall, h, f); bar(y - h * .28 - tall, h * .3, slur ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.4)', w * .04);
  }
  private strip(a: number, b: number, d0: number, d1: number, lanes: number) { const g = this.g; g.beginPath(); g.moveTo(this.x(a, d0, lanes), this.y(d0)); g.lineTo(this.x(b, d0, lanes), this.y(d0)); g.lineTo(this.x(b, d1, lanes), this.y(d1)); g.lineTo(this.x(a, d1, lanes), this.y(d1)); g.closePath(); }
  draw(t: number, dt: number, r: Round, chart: Chart, ahead: number, p: Palette, beat: number, keys: string[] | null, flip = false, height = .3) {
    const c = this.c, g = this.g, ratio = Math.min(2, devicePixelRatio || 1), W = Math.max(2, Math.round(c.clientWidth * ratio)), H = Math.max(2, Math.round(c.clientHeight * ratio)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } this.W = W; this.H = H; this.flip = flip; this.aim(height); const round = this.squash;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingQuality = 'medium'; this.shake *= Math.exp(-dt * 9); if (this.shake > .02) g.translate(Math.sin(t * 90) * this.shake * H * .006, 0); const jolt = this.trouble.shake, dark_ = this.trouble.dark; if (jolt && !matchMedia('(prefers-reduced-motion: reduce)').matches) g.translate(Math.sin(t * 61) * H * .011, Math.sin(t * 47) * H * .006);
    const n = r.lanes, hot = r.base === 4 || r.burning, dark = p.light ? mix(p.glow, [18, 18, 18], .55) : mix(mix(p.glass, p.glow, .1), [0, 0, 0], .4), glowing: RGB = p.light ? [225, 232, 215] : p.glow, edge: RGB = r.burning ? POWER : hot ? (p.light ? [255, 150, 90] as RGB : p.hot) : glowing, near = -.19, u = H / 900, key = this.road + ':' + dark.join() + glowing.join();
    if (!this.face || this.faceOf !== key) { this.face = surface(this.road, dark, glowing); this.faceOf = key; }
    // The neck goes by in thin slices, each the width it has at that distance.
    const top = Math.max(0, Math.floor(this.y(1))), slice = Math.max(2, Math.round(H / 300)); g.globalAlpha = .97;
    for (let y = top; y < H; y += slice) { const [d, k] = this.at(y), [d2] = this.at(y + slice), w = this.half * (n / 5) ** .6 * k, v = ((t / ahead + d) * .8 % 1 + 1) % 1 * 1024, h = Math.max(1, (d - d2) * .8 * 1024); g.drawImage(this.face, 0, Math.min(1023 - h, Math.max(0, 1024 - v)), 512, h, W / 2 - w, y, w * 2, slice + .6); }
    g.globalAlpha = 1;
    if (hot) { this.strip(0, n, near, 1, n); const f = g.createLinearGradient(0, this.y(1), 0, this.y(near)); f.addColorStop(0, css(edge, .04)); f.addColorStop(1, css(edge, (r.burning ? .3 : .12) + .12 * beat)); g.fillStyle = f; g.fill(); }
    for (let l = 0; l < n; l++) if (r.held[l] || this.flash[l] > .02) { this.strip(l, l + 1, near, 1, n); const f = g.createLinearGradient(0, this.y(.9), 0, this.y(0)); f.addColorStop(0, css(COLORS[l], 0)); f.addColorStop(1, css(COLORS[l], Math.max(r.held[l] ? .26 : 0, this.flash[l] * .45))); g.fillStyle = f; g.fill(); }
    // Metal frets on every beat, heavier on the first of a bar, and a string under each lane.
    if (this.barsOf !== chart) { this.barsOf = chart; this.bars = chart.bars ? new Set(chart.bars) : null; } const bars = this.bars;
    let i = 0, hi = chart.beats.length; while (i < hi) { const m = i + hi >> 1; if (chart.beats[m] < t - ahead * .2) i = m + 1; else hi = m; }
    for (; i < chart.beats.length && chart.beats[i] < t + ahead; i++) { const d = (chart.beats[i] - t) / ahead, bar = bars ? bars.has(i) : (i - chart.bar) % 4 === 0, s = this.s(d); if (d < near) continue; const y = this.y(d), a = this.x(0, d, n), b = this.x(n, d, n), h = (bar ? 9 : 5) * s * u; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(Math.min(a, b), y + h * .3, Math.abs(b - a), h); const f = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); f.addColorStop(0, bar ? '#e9edf0' : '#9aa0a6'); f.addColorStop(.35, bar ? '#b3b9bf' : '#73787e'); f.addColorStop(1, '#2b2e32'); g.fillStyle = f; g.globalAlpha = bar ? .95 : .7; g.fillRect(Math.min(a, b), y - h / 2, Math.abs(b - a), h); g.globalAlpha = 1; }
    for (let l = 0; l < n; l++) { const w = .011 * n / 5; this.strip(l + .5 + w * .6, l + .5 + w * 3, near, 1, n); g.fillStyle = 'rgba(0,0,0,.4)'; g.fill(); this.strip(l + .5 - w, l + .5 + w, near, 1, n); g.fillStyle = 'rgba(205,212,218,.55)'; g.fill(); }
    // Rails: dark metal outside, a bright ridge, and a lit inner edge.
    for (const side of [0, n]) { const o = side ? 1 : -1, w = n / 5; for (const [a, b, q] of [[0, .15, '#17191c'], [.035, .12, '#7d848b'], [.05, .085, '#e4e8eb']] as const) { this.strip(side + a * o * w, side + b * o * w, near, 1, n); g.fillStyle = q; g.fill(); } this.strip(side - .022 * o * w, side + .03 * o * w, near, 1, n); g.fillStyle = css(mix(edge, [255, 255, 255], .35 * beat), .95); g.fill(); }
    const lane = Math.abs(this.x(1, 0, n) - this.x(0, 0, n)), size = lane * .47, list = [...r.near(t, ahead)].reverse();
    // Held notes lie on the neck, under everything else.
    for (const q of list) if (q.held) { const on = q.end > 0, d1 = Math.min(1, (q.at + q.held - t) / ahead), d0 = on ? 0 : Math.max(near, (q.at - t) / ahead), over = q.got === q.lanes && !on; if (d1 <= d0 || over) continue;
      if (q.lanes === OPEN) { this.strip(.12, n - .12, d0, d1, n); g.fillStyle = css(q.gone ? [90, 94, 100] : on ? mix(OPENED, [255, 255, 255], .25 + .25 * beat) : OPENED, on ? .5 : .32); g.fill(); continue; }
      for (let l = 0; l < n; l++) if (q.lanes >> l & 1) { const col: RGB = q.gone ? [90, 94, 100] : r.glows(q) ? mix(COLORS[l], POWER, .55) : COLORS[l]; this.strip(l + .35, l + .65, d0, d1, n); g.fillStyle = css(mix(col, [0, 0, 0], .6), .95); g.fill(); this.strip(l + .4, l + .6, d0, d1, n); g.fillStyle = css(on ? mix(col, [255, 255, 255], .3 + .3 * beat) : col, .95); g.fill(); this.strip(l + .46, l + .5, d0, d1, n); g.fillStyle = 'rgba(255,255,255,.4)'; g.fill();
        if (on) { this.flash[l] = Math.max(this.flash[l], .55); if (!this.flames.some(f => f.lane === l && f.age < LIFE * .42)) this.flames.push({ lane: l, age: LIFE * .12, size: .62, flip: Math.random() < .5 ? -1 : 1 }); } } }
    for (let l = 0; l < n; l++) { const x = this.x(l + .5, 0, n), y = this.y(0), press = r.held[l] || this.flash[l] > .4; g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(x, y + size * .12, size * 1.12, size * .84 * round, 0, 0, 6.2832); g.fill(); this.piece(press ? KIND.down : KIND.up, l, x, y, size);
      if (r.broken[l]) { g.strokeStyle = '#ff4b38'; g.lineWidth = size * .16; g.lineCap = 'round'; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(x - size * .55, y - size * .5 * round * k); g.lineTo(x + size * .55, y + size * .5 * round * k); g.stroke(); } g.font = `780 ${size * .8}px 'Archivo Variable',sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = size * .16; g.strokeStyle = '#000c'; g.fillStyle = '#fff'; const taps = 'Tap ' + r.broken[l]; g.strokeText(taps, x, y - size * 1.5); g.fillText(taps, x, y - size * 1.5); }
      else if (!press && keys) { g.font = `720 ${size * .52}px 'Archivo Variable',sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(keys[flip ? n - 1 - l : l], x, y - size * .25 * round, size * .85); } }
    for (const q of list) { const d = (q.at - t) / ahead; if (d < near || q.got === q.lanes) continue; const s = this.s(d), z = size * s, y = this.y(d), star = r.glows(q); g.globalAlpha = Math.min(1, (1 - d) * 7) * (q.gone ? Math.max(0, 1 + d * 5) : 1) * (jolt && Math.sin(t * 23 + q.at * 40) > .1 ? .3 : 1) * (dark_ ? Math.max(0, Math.min(1, (.4 - d) * 7)) : 1);
      if (q.lanes === OPEN) this.open(d, z, n, q.gone ? [96, 100, 106] : star ? POWER : OPENED, q.slur);
      for (let l = 0; l < n; l++) if ((q.lanes & ~q.got) >> l & 1) { const x = this.x(l + .5, d, n), a = g.globalAlpha; g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.ellipse(x, y + z * .1, z * (star ? .82 : 1.05), z * (star ? .6 : .78) * round, 0, 0, 6.2832); g.fill();
        if (!q.gone && star) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = a * (.55 + .45 * beat); g.drawImage(this.halo, x - z * 1.9, y - z * 1.5 * round, z * 3.8, z * 2.9 * round); g.globalAlpha = a; g.globalCompositeOperation = 'source-over'; }
        if (this.gem && !q.gone && !star) { this.accent(l, x, y, z); this.piece(q.slur ? KIND.slur : KIND.gem, l, x, y, z * .8); }
        else if (q.gone || r.broken[l]) this.piece(KIND.dull, 0, x, y, z); else this.piece(star ? (q.slur ? KIND.starSlur : KIND.star) : q.slur ? KIND.slur : KIND.gem, l, x, y, z); } g.globalAlpha = 1; }
    // Light on top.
    g.globalCompositeOperation = 'lighter';
    if ((this.wave *= Math.exp(-dt * 8)) > .02) { this.strip(0, n, -.06, .16, n); const f = g.createLinearGradient(0, this.y(.16), 0, this.y(0)); f.addColorStop(0, css(OPENED, 0)); f.addColorStop(1, css(OPENED, this.wave * .8)); g.fillStyle = f; g.fill(); }
    for (let l = 0; l < n; l++) if ((this.flash[l] *= Math.exp(-dt * 8)) > .02) { const k = this.flash[l], w = lane * (1.1 + (1 - k) * 1.3); g.globalAlpha = k; g.drawImage(this.glows[l], this.x(l + .5, 0, n) - w / 2, this.y(0) - w * .58, w, w); }
    for (let k = this.flames.length - 1; k >= 0; k--) { const f = this.flames[k]; if ((f.age += dt) >= LIFE) { this.flames.splice(k, 1); continue; } const w = lane * 1.25 * (.75 + .25 * f.size), h = lane * 1.9 * f.size, x = this.x(f.lane + .5, 0, n), y = this.y(0) + lane * .2, at = Math.min(FRAMES - 1, Math.floor(f.age / LIFE * FRAMES)), im = r.burning ? this.blue : this.fires[f.lane];
      g.save(); g.translate(x, y); g.scale(f.flip, 1); g.drawImage(im, at * FW, 0, FW, FH, -w / 2, -h, w, h); g.restore(); }
    if ((this.burst *= Math.exp(-dt * 4)) > .02) { this.strip(0, n, near, 1, n); g.fillStyle = css(POWER, this.burst * .55); g.fill(); }
    for (let k = this.sparks.length - 1; k >= 0; k--) { const s = this.sparks[k]; if ((s.life -= dt) <= 0) { this.sparks.splice(k, 1); continue; } s.vy += H * 1.5 * dt; s.x += s.vx * dt; s.y += s.vy * dt; g.globalAlpha = Math.min(1, s.life * 3); const z = H * .012; g.drawImage(this.glows[COLORS.indexOf(s.c)], s.x - z, s.y - z, z * 2, z * 2); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    this.pop *= Math.exp(-dt * 10); const age = t - r.wordAt; if (age < .5 && age >= -.1) { g.globalAlpha = Math.min(1, (.5 - age) * 5); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `750 ${H * (.036 + .006 * this.pop)}px 'Archivo Variable',sans-serif`; g.fillStyle = r.word === 'Miss' ? '#ff6a5e' : r.word === 'Perfect' ? '#fff' : css(glowing); g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = H * .007; g.lineJoin = 'round'; const y = H * .965; g.strokeText(r.word, W / 2, y); g.fillText(r.word, W / 2, y); g.globalAlpha = 1; }
  }
}
