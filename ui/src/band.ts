// The band on stage. Every musician is a set of sculpted body parts from art/band.py, moved by a small skeleton:
// arms and legs find their own elbows and knees, heads come in several real angles, hair and coats trail behind.
import guitaristArt from './scenes/band/guitarist.webp';
import guitaristRim from './scenes/band/guitarist-rim.webp';
import bassistArt from './scenes/band/bassist.webp';
import bassistRim from './scenes/band/bassist-rim.webp';
import drummerArt from './scenes/band/drummer.webp';
import drummerRim from './scenes/band/drummer-rim.webp';
import singerArt from './scenes/band/singer.webp';
import singerRim from './scenes/band/singer-rim.webp';

/** Seconds since the last note of an instrument, its lanes as bits (guitar and bass: 1 green to 16 orange; drums: 1 kick, 2 snare, 4 toms, 8 hi-hat, 16 crash), whether it still sounds, and seconds until the next one. */
export interface Hit { ago: number; lanes: number; held: boolean; next: number }
export interface Moment {
  t: number; dt: number;
  /** 1 on the beat, falling to 0, and which beat it is. */
  beat: number; count: number;
  energy: number; solo: number; sing: number; fail: number;
  /** Reduced motion, and a PC that struggles. */
  calm: boolean; low: boolean;
  hits: { guitar: Hit; bass: Hit; drums: Hit };
}
export type RGB = [number, number, number];

/** x, y, width and height on the sheet, the joint inside the picture, where that joint rests on the body (units, y down, feet at 0), and for limbs their length and resting angle. */
type Cut = readonly number[];
type Cuts = Record<string, Cut>;
// parts: written by art/band.py
const PARTS: Record<string, { scale: number; parts: Cuts }> = {
  guitarist: { scale: 20, parts: { mane: [0, 919, 356, 251, 177.5, 84.53, 0, -27.6], tailL: [797, 637, 120, 264, 82.42, 44.39, -1.3, -13.4], tailR: [919, 637, 119, 264, 37.17, 44.4, 1.3, -13.4], thighL: [699, 919, 110, 174, 71.1, 33.78, -1.55, -13, 6.092, 1.931], shinL: [922, 919, 68, 156, 39.29, 25, -3.7, -7.3, 5.607, 1.714], footL: [63, 1172, 93, 61, 69.58, 22.3, -4.5, -1.75], thighR: [811, 919, 109, 174, 37.19, 33.79, 1.55, -13, 6.092, 1.21], shinR: [992, 919, 69, 156, 29.05, 24.95, 3.7, -7.3, 5.607, 1.428], footR: [158, 1172, 93, 61, 23.17, 22.3, 4.5, -1.75], torso: [1068, 0, 169, 299, 84.51, 252.46, 0, -13, 9.6, -1.571], guitar: [762, 339, 401, 281, 275.99, 149.95, 0.9, -15.3], palm: [0, 1172, 61, 79, 38.67, 22.35, -4.76, -17.82], fingers0: [430, 1172, 61, 53, 35.48, 14.46, -4.76, -17.82], fingers1: [493, 1172, 58, 53, 35.48, 14.46, -4.76, -17.82], fuarm: [1063, 919, 109, 155, 79.27, 40.83, -3.9, -21.2, 5.248, 2.111], ffarm: [1297, 919, 44, 133, 22.79, 18.69, -6.6, -16.7, 5, 1.571], suarm: [1174, 919, 121, 150, 29.38, 40.83, 3.9, -21.2, 5.341, 0.905], sfarm: [253, 1172, 101, 61, 81.18, 20.31, 7.2, -17, 4.904, 2.788], hand: [356, 1172, 72, 54, 58.61, 15.54, 3.82, -15.75], head0: [358, 919, 339, 243, 179.36, 176.07, 0, -23.7], head1: [1040, 637, 348, 258, 178.84, 197.77, 0, -23.7], head2: [443, 637, 352, 277, 173.69, 217.43, 0, -23.7], head3: [720, 0, 346, 312, 168.38, 240.26, 0, -23.7], head4: [419, 339, 341, 295, 164.17, 212.04, 0, -23.7], head5: [331, 0, 387, 314, 184.78, 236.11, 0, -23.7], head6: [0, 339, 417, 296, 200.15, 221.63, 0, -23.7], head7: [0, 637, 441, 280, 212.99, 218.43, 0, -23.7], head8: [0, 0, 329, 337, 159.7, 260.51, 0, -23.7] } },
  bassist: { scale: 18, parts: { mane: [606, 266, 188, 212, 94.55, 28.36, 0, -27.4], tailL: [796, 266, 86, 183, 63.66, 40.15, -1.6, -13.6], tailR: [884, 266, 86, 183, 22.55, 40.23, 1.6, -13.6], thighL: [972, 266, 79, 157, 45.7, 29.28, -1.5, -13.6, 6.021, 1.771], shinL: [1135, 266, 76, 153, 46.6, 21.02, -2.7, -7.7, 6.021, 1.654], footL: [476, 494, 89, 48, 68.99, 13.03, -3.2, -1.7], thighR: [1053, 266, 80, 157, 33.62, 29.29, 1.5, -13.6, 6.021, 1.37], shinR: [0, 494, 76, 153, 28.6, 21.01, 2.7, -7.7, 6.021, 1.488], footR: [567, 494, 89, 48, 19.33, 13.03, 3.2, -1.7], torso: [0, 0, 156, 264, 77.81, 224.22, 0, -13.4, 9.4, -1.571], guitar: [764, 0, 415, 230, 120.27, 135.67, -1.3, -15.2], palm: [323, 494, 56, 72, 20.56, 20.7, 5.38, -17.9], fingers0: [658, 494, 57, 48, 24.13, 13.22, 5.38, -17.9], fingers1: [793, 494, 57, 46, 24.13, 10.98, 5.38, -17.9], fuarm: [121, 494, 95, 123, 25.1, 23.84, 3.9, -21.4, 5.3, 1.014], ffarm: [78, 494, 41, 124, 20.35, 17.78, 6.7, -16.9, 5.2, 1.571], suarm: [218, 494, 103, 122, 78.04, 24.29, -3.9, -21.4, 5.5, 2.214], sfarm: [381, 494, 93, 55, 18.64, 19.18, -7.2, -17, 3.606, 0.339], hand: [717, 494, 74, 47, 11.37, 14.55, -3.8, -15.8], head0: [0, 266, 201, 226, 97.75, 140.97, 0, -23.8], head1: [203, 266, 200, 224, 99.19, 146.23, 0, -23.8], head2: [405, 266, 199, 224, 101.25, 148.96, 0, -23.8], head3: [562, 0, 200, 235, 103.7, 149.71, 0, -23.8], head4: [360, 0, 200, 245, 104.73, 148.26, 0, -23.8], head5: [158, 0, 200, 255, 105.3, 144.5, 0, -23.8] } },
  drummer: { scale: 15, parts: { riser: [736, 278, 488, 79, 243.85, 13.01, 0, 0], stcrashL: [75, 0, 73, 265, 36.1, 259.36, -9.6, 0], crashL: [278, 453, 110, 57, 54.97, 27.57, -9.6, -17.15], stcrashR: [0, 0, 73, 276, 36.1, 271.05, 9.8, 0], crashR: [160, 453, 116, 60, 57.73, 29.02, 9.8, -17.93], sthat: [878, 0, 79, 186, 39.1, 166.94, 9.4, 0], hat: [468, 453, 80, 30, 39.85, 12.91, 9.4, -10.21], floor: [349, 278, 103, 139, 51.4, 14.14, 6.9, -6.73], snare: [261, 278, 86, 150, 42.55, 12.79, -6.4, -7.74], kick: [0, 278, 169, 173, 84.33, 90.33, 0, -3.62], tomL: [0, 453, 78, 73, 38.75, 17.68, -2.55, -11.38], tomR: [80, 453, 78, 73, 38.75, 17.68, 2.55, -11.38], knee: [171, 278, 88, 159, 25.77, 36.59, -4.2, -8], torso: [150, 0, 138, 239, 68.79, 200.1, 0, -8.6, 9.4, -1.571], uarmL: [454, 278, 85, 100, 59.26, 24.59, -3.7, -17, 4.662, 2.189], farmL: [628, 278, 52, 95, 19.12, 18, -6.4, -13.2, 4.368, 1.292], handL: [390, 453, 37, 55, 15.9, 9.76, -5.2, -9], uarmR: [541, 278, 85, 100, 25.2, 24.59, 3.7, -17, 4.662, 0.953], farmR: [682, 278, 52, 95, 32.49, 18, 6.4, -13.2, 4.368, 1.849], handR: [429, 453, 37, 55, 20.34, 9.76, 5.2, -9], stick: [550, 453, 130, 12, 18.74, 5.76, -10, 0, 7, -0], head0: [959, 0, 138, 181, 64.02, 135.04, 0, -19.2], head1: [735, 0, 141, 201, 68.12, 143.58, 0, -19.2], head2: [590, 0, 143, 206, 72.87, 137.93, 0, -19.2], head3: [441, 0, 147, 211, 78.77, 132.72, 0, -19.2], head4: [290, 0, 149, 220, 82.83, 132.72, 0, -19.2] } },
  singer: { scale: 15, parts: { riser: [614, 348, 233, 51, 116.35, 10.58, 0, 0], thighL: [181, 348, 61, 123, 34.67, 21.89, -1.3, -13.2, 5.707, 1.765], shinL: [306, 348, 46, 120, 25.14, 16.17, -2.4, -7.6, 5.858, 1.622], footL: [0, 523, 71, 47, 52.58, 17.12, -2.7, -1.75], thighR: [244, 348, 60, 123, 24.51, 21.97, 1.3, -13.2, 5.707, 1.377], shinR: [354, 348, 46, 120, 20.62, 16.17, 2.4, -7.6, 5.858, 1.52], footR: [73, 523, 71, 47, 17.78, 17.12, 2.7, -1.75], torso: [66, 0, 129, 244, 65.73, 185, 0, -13.2, 9, -1.571], uarmL: [402, 348, 69, 99, 50.69, 26.8, -3.2, -20.9, 4.579, 2.122], farmL: [899, 348, 81, 49, 13.79, 33.37, -5.6, -17, 4.215, -0.389], handL: [146, 523, 55, 40, 11.24, 27.78, -1.7, -18.6], uarmR: [473, 348, 74, 97, 18.11, 26.8, 3.2, -20.9, 4.64, 0.923], farmR: [549, 348, 63, 62, 47.66, 13.87, 6, -17.2, 3.677, 2.356], handR: [849, 348, 48, 50, 36.68, 11.06, 3.4, -14.6], stand: [0, 0, 64, 346, 31.6, 344.2, 0, 0, 21.6, -1.571], scarf: [132, 348, 47, 148, 25.09, 9.4, 0, -16.4], head0: [450, 0, 127, 181, 44.25, 173.47, 0, -23.4], head1: [579, 0, 127, 180, 44.23, 173.79, 0, -23.4], head2: [708, 0, 127, 180, 42.88, 174.49, 0, -23.4], head3: [837, 0, 128, 178, 42.56, 174.28, 0, -23.4], head4: [0, 348, 130, 173, 41.45, 169.72, 0, -23.4], head5: [322, 0, 126, 184, 49.29, 171.12, 0, -23.4], head6: [197, 0, 123, 186, 53.39, 167.97, 0, -23.4] } },
};
// end of parts

const { PI, sin, cos, min, max, abs, exp, hypot, atan2 } = Math;
const clamp = (v: number, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };

/** Follows a value with some weight. */
class Spring {
  v = 0; constructor(public x = 0, private stiff = 200, private damp = 20) {}
  to(goal: number, dt: number) { dt = min(dt, .1); for (let n = Math.ceil(dt / .012), h = dt / n; n > 0; n--) { this.v += ((goal - this.x) * this.stiff - this.v * this.damp) * h; this.x += this.v * h; } return this.x; }
}

/** One musician's pictures, coloured by the stage lights only when those change. */
class Sheet {
  readonly art = new Image(); readonly rim = new Image(); readonly cuts: Cuts; readonly px: number;
  out: HTMLCanvasElement | null = null; private g!: CanvasRenderingContext2D; private solid: HTMLCanvasElement | null = null;
  private was = [-999, 0, 0, 0, 0, 0]; private loaded = 0;
  constructor(name: string, art: string, rim: string, private dim: number) {
    this.cuts = PARTS[name].parts; this.px = PARTS[name].scale;
    for (const i of [this.art, this.rim]) { i.onload = () => this.loaded++; i.decoding = 'async'; }
    this.art.src = art; this.rim.src = rim;
  }
  get loadedAll() { return this.loaded === 2; }
  /** How far the lights have moved since the last colouring. */
  off(key: RGB, rim: RGB) { const w = this.was; return abs(w[0] - key[0]) + abs(w[1] - key[1]) + abs(w[2] - key[2]) + abs(w[3] - rim[0]) + abs(w[4] - rim[1]) + abs(w[5] - rim[2]); }
  light(key: RGB, rim: RGB) {
    const w = this.art.naturalWidth, h = this.art.naturalHeight;
    if (!this.out) {
      const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
      // Colour runs past the outline here, or multiplying would leave a bright fringe round everybody.
      const s = this.solid = make(), g = s.getContext('2d')!; g.drawImage(this.art, 0, 0); g.globalCompositeOperation = 'destination-over';
      for (const d of [1, 2]) for (let i = 0; i < 8; i++) g.drawImage(this.art, Math.round(cos(i * PI / 4) * d), Math.round(sin(i * PI / 4) * d));
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      this.out = make(); this.g = this.out.getContext('2d')!;
    }
    const g = this.g, one = max(...key, ...rim) <= 1 ? 255 : 1, d = this.dim;
    // Stage lights are strong colours; a face still has to look like a face, so the front light is pulled towards white.
    const k = (v: number) => Math.round((v * one * .6 + 102) * d), r = (v: number) => Math.round(min(255, v * one * 1.05) * mix(1, d, .5));
    g.globalCompositeOperation = 'copy'; g.drawImage(this.solid!, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${k(key[0])},${k(key[1])},${k(key[2])})`; g.fillRect(0, 0, w, h);
    // Screen the light from behind on top: its picture holds only brightness, so tint that first on the scratch copy.
    const t = tinter(w, h); t.globalCompositeOperation = 'copy'; t.drawImage(this.rim, 0, 0); t.globalCompositeOperation = 'multiply'; t.fillStyle = `rgb(${r(rim[0])},${r(rim[1])},${r(rim[2])})`; t.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter'; g.drawImage(t.canvas, 0, 0, w, h, 0, 0, w, h);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(this.art, 0, 0);
    const a = this.was; a[0] = key[0]; a[1] = key[1]; a[2] = key[2]; a[3] = rim[0]; a[4] = rim[1]; a[5] = rim[2];
  }
}
let scratch: CanvasRenderingContext2D | null = null;
function tinter(w: number, h: number) { scratch ??= document.createElement('canvas').getContext('2d')!; const c = scratch.canvas; if (c.width < w) c.width = w; if (c.height < h) c.height = h; return scratch; }

/** Draws parts of one musician. Works in body units, and keeps its answers in fields so nothing is allocated while playing. */
class Pen {
  g!: CanvasRenderingContext2D; sheet!: Sheet; cuts!: Cuts;
  private a = 1; private b = 0; private c = 0; private d = 1; private e = 0; private f = 0; private k = 1;
  /** The last joint worked out by `turn` or `bend`. */
  x = 0; y = 0;
  private tx = 0; private ty = 0; private px = 0; private py = 0; private tc = 1; private ts = 0; private rot = 0;
  begin(g: CanvasRenderingContext2D, m: DOMMatrix, sheet: Sheet, x: number, y: number, size: number) {
    this.g = g; this.sheet = sheet; this.cuts = sheet.cuts; this.k = 1 / sheet.px;
    this.a = m.a * size; this.b = m.b * size; this.c = m.c * size; this.d = m.d * size; this.e = m.a * x + m.c * y + m.e; this.f = m.b * x + m.d * y + m.f;
  }
  /** A picture with its joint at x, y, turned by `rot` and squeezed along the direction `along`. */
  put(c: Cut, x: number, y: number, rot = 0, sx = 1, sy = 1, along = 0) {
    const k = this.k, cr = cos(rot + along), sr = sin(rot + along), ca = cos(along), sa = sin(along);
    // rotate(rot + along) * scale(sx, sy) * rotate(-along)
    const m0 = (cr * sx * ca + sr * sy * sa) * k, m1 = (sr * sx * ca - cr * sy * sa) * k, m2 = (cr * sx * sa - sr * sy * ca) * k, m3 = (sr * sx * sa + cr * sy * ca) * k;
    this.g.setTransform(this.a * m0 + this.c * m1, this.b * m0 + this.d * m1, this.a * m2 + this.c * m3, this.b * m2 + this.d * m3, this.a * x + this.c * y + this.e, this.b * x + this.d * y + this.f);
    this.g.drawImage(this.sheet.out!, c[0], c[1], c[2], c[3], -c[4], -c[5], c[2], c[3]);
  }
  rest(c: Cut, dx = 0, dy = 0, rot = 0, sx = 1, sy = 1) { this.put(c, c[6] + dx, c[7] + dy, rot, sx, sy); }
  /** A flash of light over a part that was just hit. */
  flash(c: Cut, much: number, dy = 0, rot = 0, sx = 1, sy = 1) { if (much < .03) return; const g = this.g; g.globalCompositeOperation = 'lighter'; g.globalAlpha = min(1, much); this.rest(c, 0, dy, rot, sx, sy); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
  /** Moves the frame that `turn` and `on` work in: whatever sits on the chest, turned round px, py. */
  hold(px: number, py: number, dx: number, dy: number, rot: number) { this.px = px; this.py = py; this.tx = px + dx; this.ty = py + dy; this.tc = cos(rot); this.ts = sin(rot); this.rot = rot; }
  turn(x: number, y: number) { const u = x - this.px, v = y - this.py; this.x = this.tx + u * this.tc - v * this.ts; this.y = this.ty + u * this.ts + v * this.tc; return this; }
  on(c: Cut, rot = 0, sx = 1, sy = 1) { this.turn(c[6], c[7]); this.put(c, this.x, this.y, this.rot + rot, sx, sy); }
  bone(c: Cut, x0: number, y0: number, x1: number, y1: number) { const u = x1 - x0, v = y1 - y0; this.put(c, x0, y0, atan2(v, u) - c[9], hypot(u, v) / c[8], 1, c[9]); return atan2(v, u) - c[9]; }
  /** Finds the elbow or knee between two points, on the side nearest `wx, wy`. When the points are close the limb also comes a little towards the audience, so it looks shorter instead of folding flat; that is also how it changes sides without a jump. */
  bend(x0: number, y0: number, x1: number, y1: number, l0: number, l1: number, wx: number, wy: number, depth = .35) {
    const u = x1 - x0, v = y1 - y0, d = hypot(u, v) || .01, all = l0 + l1; let f = d >= all ? d / all : 1 - depth * (1 - d / all); l0 *= f; l1 *= f; f = clamp((d * d + l0 * l0 - l1 * l1) / (2 * d), -l0, l0);
    const h = Math.sqrt(max(0, l0 * l0 - f * f)) * clamp((u * wy - v * wx) / d * 1.9, -1, 1); this.x = x0 + (u * f - v * h) / d; this.y = y0 + (v * f + u * h) / d;
  }
  /** Both halves of a limb. Returns how far the lower one turned from rest. */
  limb(upper: Cut, lower: Cut, x0: number, y0: number, x1: number, y1: number, wx: number, wy: number, depth = .35) { this.bend(x0, y0, x1, y1, upper[8], lower[8], wx, wy, depth); const x = this.x, y = this.y; this.bone(upper, x0, y0, x, y); return this.bone(lower, x, y, x1, y1); }
}

/** Remembers which notes tend to follow which, because a hand has to be on its way before the note is known. Songs repeat themselves, so this is nearly always right after a few bars. */
class Habit {
  private last = 0; private seen = new Uint8Array(1024); private was = Infinity; private lanes = 0; private t = 0; soon = 0;
  /** True on the frame a new note arrives. */
  hear(h: Hit, t: number) {
    const fresh = h.ago < 1 && (h.ago < this.was - .002 || (h.lanes !== this.lanes && t !== this.t && h.ago < .1)) && h.lanes > 0;
    this.was = h.ago; this.t = t;
    if (fresh) { this.seen[this.last] = h.lanes; this.last = (this.lanes = h.lanes & 31) | (this.last & 31) << 5; this.soon = this.seen[this.last] || h.lanes & 31; }
    return fresh;
  }
}
/** Where the picking hand is across the strings: 1 below them, -1 above, 0 exactly on a note. Fast notes go down and up in turn, slow ones wind up first. */
function strum(ago: number, next: number, way: number) {
  const gap = ago + next; if (gap < .42) return way * sin(PI * ago / gap);
  const after = mix(way * sin(min(1, ago / .1) * PI / 2), -.4, ease((ago - .16) / .36));
  return next < .07 ? -sin(next / .07 * PI / 2) : mix(after, -1, ease((.21 - next) / .14));
}
/** How high a drum stick is: 0 on the skin exactly at a note. */
function stroke(ago: number, next: number) {
  const gap = ago + next; if (gap < .34) return sin(PI * ago / gap) * clamp(gap / .3, .3, 1);
  const after = mix(sin(min(1, ago / .11) * PI / 2) * .75, .42, ease((ago - .11) / .3));
  return next < .085 ? 1.1 * (1 - (1 - next / .085) ** 2) : mix(after, 1.1, ease((.24 - next) / .15));
}
const bits = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };
/** Low to high fret, 0 to 1. */
const fretOf = (lanes: number) => { let s = 0, c = 0; for (let i = 0; i < 5; i++) if (lanes >> i & 1) { s += i; c++; } return c ? s / c / 4 : .3; };

/** The tempo, worked out from the beats, so bodies can swing smoothly into the next one instead of jumping on it. */
class Pulse {
  private count = NaN; private at = 0; private length = .5; phase = 0; half = 0;
  tick(m: Moment) {
    if (m.count !== this.count) { const d = m.t - this.at; if (m.count === this.count + 1 && d > .2 && d < 2) this.length = d; this.count = m.count; this.at = m.t - (m.beat > .02 && m.beat < 1 ? min(.06, m.dt) : 0); }
    this.phase = clamp((m.t - this.at) / this.length); this.half = ((m.count & 1) + this.phase) * PI;
  }
}
interface Player { sheet: Sheet; s: 1 | -1; pitches: number[]; hand: number; bridge: number; low: number; high: number; neck: number; wristX: number; wristY: number; throwBy: number }

/** Somebody with a guitar. `s` is the side the neck points to. */
class Axe {
  private habit = new Habit(); private way = 1; private fret = new Spring(.3, 900, 52); private raise = new Spring(0, 60, 13); private lean = new Spring(0, 60, 12); private hair = new Spring(0, 70, 7); private coat = new Spring(0, 46, 5.5); private nod = new Spring(6, 320, 26); private go = 0; private hop = new Spring(0, 260, 17); private lastX = 0; private shape = 0;
  constructor(readonly p: Player) {}
  draw(pen: Pen, m: Moment, hit: Hit, beat: Pulse, solo: number, fail: number) {
    const p = this.p, L = p.sheet.cuts, s = p.s, dt = m.dt, lead = s < 0;
    if (this.habit.hear(hit, m.t)) { this.way = hit.ago + hit.next < .42 && this.was < .42 ? -this.way : 1; if (!m.calm) this.hop.v += (lead ? 5 : 3) * (.4 + bits(hit.lanes) * .3); this.shape = bits(hit.lanes) > 1 ? 0 : 1; }
    this.was = hit.ago + hit.next; this.time = m.t;
    const busy = min(hit.ago, hit.next) < 1.6 || hit.held; this.go += ((busy ? 1 : .0) - this.go) * min(1, dt * (busy ? 5 : 1.4));
    const live = m.calm ? 0 : this.go * (.45 + .55 * m.energy), down = (1 + cos(beat.phase * 2 * PI)) / 2, sway = cos(beat.half);
    const hop = this.hop.to(0, dt), raise = this.raise.to(solo * .2 + (hit.held && hit.ago > .2 ? .06 : 0) + live * .05 * sway - fail * .16, dt);
    // Hips drop on the beat and shift from foot to foot.
    const hx = live * sway * (lead ? .55 : .8) - s * solo * .3, hy = live * (down * .85 + .1) + hop * .05 + (lead ? .15 : .1) + solo * .35 + fail * .3;
    const lean = this.lean.to(-s * solo * .2 + live * sway * (lead ? -.035 : -.05) + s * fail * .07, dt), breath = 1 + (m.calm ? 0 : .006 * sin(m.t * 2.1));
    const hipX = L.torso[6], hipY = L.torso[7];
    const wide = lead ? solo * .5 : 0;
    // Coat and hair trail behind the body.
    const vx = clamp((hx - this.lastX) / max(dt, .004), -9, 9); this.lastX = hx;
    const coat = this.coat.to(m.calm ? 0 : vx * .035 - lean * .8, dt), pitch = this.nod.to(this.gaze(live, down, solo, fail, hit), dt), swing = this.hair.to(m.calm ? 0 : -vx * .03 - lean * .5, dt);
    pen.hold(hipX, hipY, hx, hy, lean);
    pen.turn(L.mane[6], L.mane[7]); pen.put(L.mane, pen.x, pen.y, lean * .6 + swing, 1 + clamp(-pitch, 0, 30) * .002, 1 - max(0, pitch) * .009 + max(0, -pitch) * .002);
    pen.hold(hipX, hipY, hx, hy, lean * .5); pen.on(L.tailL, coat - live * down * .05); pen.on(L.tailR, coat + live * down * .05);
    for (let i = 0; i < 2; i++) {
      const right = i > 0, foot = right ? L.footR : L.footL, q = right ? 1 : -1, tap = right === lead ? 0 : live * max(0, sin(beat.phase * 2 * PI)) * .28;
      pen.turn((right ? L.thighR : L.thighL)[6], L.thighL[7]); const x = pen.x, y = pen.y, fx = foot[6] + q * wide, fy = foot[7] - tap;
      if (!lead) pen.put(foot, fx, fy); pen.limb(right ? L.thighR : L.thighL, right ? L.shinR : L.shinL, x, y, fx, fy, q, 0, .55); if (lead) pen.put(foot, fx, fy);
    }
    pen.hold(hipX, hipY, hx, hy, lean); pen.on(L.torso, 0, breath, 1);
    const back = solo > .5; if (back) this.head(pen, L, m, pitch, lean, live * sway, swing, fail);
    // The guitar hangs from the chest but tips on its own.
    pen.turn(L.guitar[6], L.guitar[7]); const gx = pen.x + s * raise * 1.4, gy = pen.y - hop * .04 - raise * 1.2, gr = lean - s * raise, A = p.neck, ux = cos(gr) * s * cos(A) + sin(gr) * sin(A), uy = sin(gr) * s * cos(A) - cos(gr) * sin(A), wx = s * uy, wy = -s * ux; // along the neck, and up across the strings
    const goal = fretOf(hit.next < .09 && this.was > .16 ? this.habit.soon : hit.lanes) * (1 - solo * .35) + solo * .35, slide = this.fret.to(goal, dt);
    const u = mix(p.low, p.high, slide) + (hit.held && hit.ago > .22 && !m.calm ? sin(m.t * 36) * .1 : 0) + fail * sin(m.t * 23) * .25, x = gx + ux * u, y = gy + uy * u;
    const wristX = x - wx * 2.1 + ux * .2, wristY = y - wy * 2.1 + uy * .2;
    pen.turn(L.fuarm[6], L.fuarm[7] + fail * -.3); pen.limb(L.fuarm, L.ffarm, pen.x, pen.y, wristX, wristY, s * .75, .65, .5); pen.put(L.palm, x, y, gr);
    pen.put(L.guitar, gx, gy, gr); pen.put(this.shape ? L.fingers1 : L.fingers0, x, y, gr);
    // The picking hand.
    const q = strum(hit.ago, hit.next, this.way), rest = this.go, big = (m.calm ? .45 : 1) * p.hand * clamp(this.was / .15, .45, 1) * (.75 + .25 * m.energy) * max(rest, .25), across = q * big + fail * sin(m.t * 31) * .8;
    const flick = -s * across * p.throwBy + gr * .7, hc = cos(flick), hs = sin(flick), px = gx + ux * p.bridge - wx * across, py = gy + uy * p.bridge - wy * across, hxw = px - (p.wristX * hc - p.wristY * hs), hyw = py - (p.wristX * hs + p.wristY * hc);
    pen.turn(L.suarm[6], L.suarm[7]); pen.limb(L.suarm, L.sfarm, pen.x, pen.y, hxw, hyw, -s, .25, .25); pen.put(L.hand, hxw, hyw, flick);
    if (!back) { pen.hold(hipX, hipY, hx, hy, lean); this.head(pen, L, m, pitch, lean, live * sway, swing, fail); }
  }
  /** The head, at the nearest angle, nudged the rest of the way. */
  private head(pen: Pen, L: Cuts, m: Moment, pitch: number, lean: number, sway: number, swing: number, fail: number) {
    const p = this.p, lead = p.s < 0, oops = lead && fail > .4; let best = 0; for (let i = 1; i < p.pitches.length; i++) if (abs(p.pitches[i] - pitch) < abs(p.pitches[best] - pitch)) best = i;
    pen.turn(L.head0[6], L.head0[7]); pen.put(oops ? L.head8 : L[HEADS[best]], pen.x, pen.y + (oops ? 0 : clamp(pitch - p.pitches[best], -7, 7) * .04), lean * .7 - sway * (lead ? .05 : .09) + swing * .25 + (oops && !m.calm ? sin(m.t * 19) * .02 * fail : 0));
  }
  private was = Infinity; private time = 0;
  private gaze(live: number, down: number, solo: number, fail: number, hit: Hit) {
    if (this.p.s > 0) return 3 + live * (down * 24 - 4);
    return mix(4 + live * live * (down * 50 - 8) + live * down * 5, -13 - ((hit.held ? 16 : 5) + live * (9 - 9 * cos(this.time * 1.7))) * this.go, ease(solo)) + fail * 6;
  }
}
const HEADS = ['head0', 'head1', 'head2', 'head3', 'head4', 'head5', 'head6', 'head7', 'head8'];

/** What a stick can hit: tip and hand on the skin, then how far each goes for the wind-up. */
const SNARE = 0, TOML = 1, CRASHL = 2, HAT = 3, TOMR = 4, FLOOR = 5, CRASHR = 6, REST = 7;
const AIM = [
  [-6.6, -7.9, -5.6, -11.8, -1.6, -11.6, .2, -2.6], [-2.6, -11.4, -4.9, -13.9, -3.6, -9.6, -.9, -2.8], [-8.6, -17.5, -7.6, -13.8, .6, -10.4, .3, -6.2],
  [8.8, -10.9, 6.2, -13.2, -.4, -9.6, .1, -2.2], [2.6, -11.4, 4.9, -13.9, 3.6, -9.6, .9, -2.8], [6.6, -7.0, 5.6, -11.2, 1.6, -11.6, .2, -2.8], [8.8, -18.3, 7.7, -14.4, -.6, -10.4, -.3, -6.2], [0, 0, 0, 0, 0, 0, 0, 0],
];
class Arm { ago = 9; at: number; from: number; since = 9; constructor(home: number) { this.at = this.from = home; } swing(at: number) { this.ago = 0; if (at !== this.at) this.aim(at); this.since = 9; } aim(at: number) { if (at === this.at) return; this.from = this.at; this.at = at; this.since = 0; } }
class Kit {
  private habit = new Habit(); private left = new Arm(SNARE); private right = new Arm(HAT); private foot = 9; private ring = new Float32Array(8).fill(9); private go = 0; private nod = new Spring(5, 300, 24); private lean = new Spring(0, 90, 13); private flip = false; private hair = new Spring(0, 90, 9);
  private pitches = [-20, -8, 3, 14, 25];
  constructor(readonly sheet: Sheet) {}
  /** Which hand takes which drum: the snare hand also has the left crash, the hat hand the toms on the right. */
  private share(lanes: number, play: boolean) {
    let l = REST, r = REST; if (lanes & 2) l = SNARE; if (lanes & 8) r = HAT;
    if (lanes & 16) { if (l === REST) l = CRASHL; else if (r === REST) r = CRASHR; else r = CRASHR; }
    if (lanes & 4) { if (l === REST && (r !== REST || this.flip)) l = TOML; else if (r === REST) r = this.flip ? FLOOR : TOMR; if (play) this.flip = !this.flip; }
    this.l = l; this.r = r;
  }
  private l = REST; private r = REST;
  draw(pen: Pen, m: Moment, hit: Hit, beat: Pulse) {
    const L = this.sheet.cuts, dt = m.dt, lt = this.left, rt = this.right;
    lt.ago += dt; rt.ago += dt; lt.since += dt; rt.since += dt; this.foot += dt; for (let i = 0; i < 8; i++) this.ring[i] += dt;
    if (this.habit.hear(hit, m.t)) {
      this.share(hit.lanes, true); if (this.l !== REST) { lt.swing(this.l); this.strike(this.l); } if (this.r !== REST) { rt.swing(this.r); this.strike(this.r); }
      if (hit.lanes & 1) { this.foot = 0; this.ring[REST] = 0; } if (hit.lanes & 16 && !m.calm) this.nod.v += 90;
      this.share(this.habit.soon, false); if (this.l !== REST && this.l !== lt.at) this.soonL = this.l; else this.soonL = lt.at; this.soonR = this.r !== REST ? this.r : rt.at; this.nextL = this.l !== REST; this.nextR = this.r !== REST;
    }
    // Head for the next drum once the last hit has rebounded.
    if (lt.ago > min(.07, (hit.ago + hit.next) * .3)) lt.aim(this.soonL); if (rt.ago > min(.07, (hit.ago + hit.next) * .3)) rt.aim(this.soonR);
    const busy = min(hit.ago, hit.next) < 1.6; this.go += ((busy ? 1 : 0) - this.go) * min(1, dt * (busy ? 5 : 1.4));
    const live = m.calm ? 0 : this.go * (.5 + .5 * m.energy), down = (1 + cos(beat.phase * 2 * PI)) / 2, sway = cos(beat.half), kick = (m.calm ? .3 : 1) * exp(-this.foot * 16);
    const lean = this.lean.to((m.calm ? 0 : live * sway * .035) + ((lt.at === CRASHL ? -.05 : 0) + (rt.at === FLOOR || rt.at === CRASHR ? .05 : 0)) * live, dt), dy = live * (down * .5 - .1), swing = this.hair.to(m.calm ? 0 : -this.lean.v * .1, dt);
    pen.rest(L.riser); pen.rest(L.stcrashL); pen.rest(L.stcrashR); this.shake(pen, L.crashL, CRASHL, m.calm, 1); this.shake(pen, L.crashR, CRASHR, m.calm, 1);
    // The knee comes up before the kick and stamps down on it.
    const knee = hit.next < .2 && this.habit.soon & 1 ? stroke(min(this.foot, hit.ago), hit.next) : max(0, sin(min(1, this.foot / .2) * PI)) * .4; pen.rest(L.knee, 0, -knee * 1.3 * this.go);
    const tx = L.torso[6], ty = L.torso[7]; pen.hold(tx, ty, 0, dy, lean); pen.on(L.torso);
    pen.turn(L.head0[6], L.head0[7]); const pitch = this.nod.to(4 + live * (down * 26 - 9) - (lt.at === CRASHL && lt.ago > .1 && lt.ago < .3 ? 12 : 0) * live, dt); let best = 0; for (let i = 1; i < 5; i++) if (abs(this.pitches[i] - pitch) < abs(this.pitches[best] - pitch)) best = i;
    pen.put(L[HEADS[best]], pen.x, pen.y + clamp(pitch - this.pitches[best], -7, 7) * .04, lean * .6 + live * sway * .07 + swing);
    this.drum(pen, L.snare, SNARE, m.calm); pen.rest(L.sthat); this.drum(pen, L.floor, FLOOR, m.calm);
    const thud = 1 + (m.calm ? .008 : .028) * exp(-this.ring[REST] * 15); pen.rest(L.kick, 0, 0, 0, thud, thud); pen.flash(L.kick, (m.calm ? .15 : .5) * exp(-this.ring[REST] * 13), 0, 0, thud, thud); this.drum(pen, L.tomL, TOML, m.calm, kick * .06); this.drum(pen, L.tomR, TOMR, m.calm, kick * .06); this.shake(pen, L.hat, HAT, m.calm, .45);
    this.arm(pen, lt, -1, L.uarmL, L.farmL, L.handL, L.stick, this.nextL ? hit.next : Infinity, m.calm, dy); this.arm(pen, rt, 1, L.uarmR, L.farmR, L.handR, L.stick, this.nextR ? hit.next : Infinity, m.calm, dy);
  }
  private soonL = SNARE; private soonR = HAT; private nextL = false; private nextR = false;
  private strike(at: number) { this.ring[at] = 0; }
  private drum(pen: Pen, c: Cut, at: number, calm: boolean, dy = 0) { dy += this.bump(at, calm); pen.rest(c, 0, dy); pen.flash(c, (calm ? .12 : .4) * exp(-this.ring[at] * 14), dy); }
  private bump(at: number, calm: boolean) { const a = this.ring[at]; return a > .3 ? 0 : exp(-a * 22) * (calm ? .08 : .28); }
  /** A struck cymbal dips away from the stick, then rocks and settles. */
  private shake(pen: Pen, c: Cut, at: number, calm: boolean, much: number) { const a = this.ring[at], k = a > 2.6 ? 0 : exp(-a * 1.9) * much * (calm ? .25 : 1), side = at === CRASHL ? -1 : 1, dy = at === HAT ? k * .1 * cos(a * 30) : 0, rot = side * k * .3 * cos(a * 15), sy = 1 - k * .28 * cos(a * 15 + .7); pen.rest(c, 0, dy, rot, 1, sy); pen.flash(c, (calm ? .12 : .6) * exp(-a * 9), dy, rot, 1, sy); }
  private arm(pen: Pen, arm: Arm, side: number, upper: Cut, lower: Cut, hand: Cut, stick: Cut, next: number, calm: boolean, dy: number) {
    const a = AIM[arm.at], b = AIM[arm.from], k = ease(arm.since / clamp(next + arm.since, .05, .16)), h = stroke(arm.ago, next) * (calm ? .5 : 1), arc = sin(k * PI) * .35 * (arm.since < 1 ? 1 : 0), H = h + arc;
    const X = mix(b[0] + b[4] * H, a[0] + a[4] * H, k), Y = mix(b[1] + b[5] * H, a[1] + a[5] * H, k), x = mix(b[2] + b[6] * H, a[2] + a[6] * H, k), y = mix(b[3] + b[7] * H, a[3] + a[7] * H, k) + dy * .4;
    pen.turn(upper[6], upper[7]); pen.bend(pen.x, pen.y, x, y, upper[8], lower[8], side, .12, .55); const ex = pen.x, ey = pen.y; pen.turn(upper[6], upper[7]); const sx = pen.x, sy = pen.y;
    pen.bone(upper, sx, sy, ex, ey); const turn = pen.bone(lower, ex, ey, x, y); pen.bone(stick, x, y, X, Y); pen.put(hand, x, y, turn);
  }
}

/** The singer and the microphone stand. */
class Voice {
  private open = 0; private frame = 0; private hold = 0; private lean = new Spring(0, 55, 11); private fist = new Spring(0, 70, 13); private tip = new Spring(0, 40, 7); private scarf = new Spring(0, 40, 4.5); private go = 0; private near = new Spring(0, 60, 13); private nod = new Spring(0, 200, 20);
  constructor(readonly sheet: Sheet) {}
  draw(pen: Pen, m: Moment, beat: Pulse, playing: number) {
    const L = this.sheet.cuts, dt = m.dt, sing = m.sing, on = max(playing, sing); this.go += (on - this.go) * min(1, dt * 3);
    const live = m.calm ? 0 : this.go * (.45 + .55 * m.energy), down = (1 + cos(beat.phase * 2 * PI)) / 2, sway = cos(beat.half), t = m.t;
    // Syllables: three uneven rhythms, so the mouth never looks like it is ticking.
    const talk = sing * clamp(.56 + .3 * sin(t * 17.3) + .22 * sin(t * 11.1 + 1.3) + .2 * sin(t * 5.3) * sin(t * 2.1)); this.open += (talk - this.open) * min(1, dt * 24);
    const long = sing > .75 && m.energy > .55 && sin(t * .9) > .35, arms = this.fist.to(m.calm ? 0 : long ? 1 : 0, dt), near = this.near.to(sing, dt);
    const lean = this.lean.to(live * sway * .05 + near * .03, dt), tip = this.tip.to(live * sway * .035 + near * -.03, dt), hy = .1 + live * (down * .7) + near * .25, hx = live * sway * .5, scarf = this.scarf.to(-tip - this.tip.v * .12, dt), nod = this.nod.to(live * down, dt);
    this.hold -= dt; if (this.hold < 0) { const o = this.open, f = sing > .12 ? o < .16 ? 0 : o < .4 ? 1 : o < .66 ? 2 : long && beat.phase < .6 && o > .7 ? 4 : 3 : nod > .72 ? 6 : nod > .36 ? 5 : 0; if (f !== this.frame) { this.frame = f; this.hold = .05; } }
    pen.rest(L.riser);
    pen.hold(L.torso[6], L.torso[7], hx, hy, lean * .4);
    for (let i = 0; i < 2; i++) { const q = i ? 1 : -1, foot = i ? L.footR : L.footL, tap = i ? live * max(0, sin(beat.phase * 2 * PI)) * .35 : 0; pen.turn((i ? L.thighR : L.thighL)[6], L.thighL[7]); const x = pen.x, y = pen.y; pen.put(foot, foot[6], foot[7] - tap); pen.limb(i ? L.thighR : L.thighL, i ? L.shinR : L.shinL, x, y, foot[6], foot[7] - tap, q, 0, .5); }
    pen.hold(L.torso[6], L.torso[7], hx, hy, lean); pen.on(L.torso);
    pen.turn(L.head0[6], L.head0[7]); const hx2 = pen.x + near * .15, hy2 = pen.y + near * .2; pen.put(L[HEADS[this.frame]], hx2, hy2, lean + live * sway * .06 + near * .03 - arms * .05);
    // The stand rocks on its foot; hands follow it.
    const sr = .045 + tip, up = .99, ss = sin(sr) * up, sc = cos(sr) * up, lx = .8 + 18.4 * ss, ly = -18.4 * sc;
    pen.turn(L.uarmL[6], L.uarmL[7]); let x = pen.x, y = pen.y; pen.bend(x, y, lx - .9, ly + .2, L.uarmL[8], L.farmL[8], -1, .5); const ex = pen.x, ey = pen.y; pen.bone(L.uarmL, x, y, ex, ey);
    pen.put(L.stand, .8, 0, sr, up, 1, -PI / 2); pen.put(L.scarf, .8 + 16.4 * ss, -16.4 * sc, scarf);
    const a = pen.bone(L.farmL, ex, ey, lx - .9, ly + .2); pen.put(L.handL, lx - .9, ly + .2, a);
    const rx = mix(14 * ss + 1.7, 6.6 + sway * live * .5, arms) + sin(clamp(arms) * PI) * 3.4, ry = mix(-14 * sc, -26.6 - live * down * .8, arms); pen.turn(L.uarmR[6], L.uarmR[7]); x = pen.x; y = pen.y; const b = pen.limb(L.uarmR, L.farmR, x, y, rx, ry, 1, .3); pen.put(L.handR, rx, ry, b);
  }
}

/** Draws all four on a 1280 by 720 canvas. Light colours may run to 255 or to 1. */
export class Band {
  private sheets = [new Sheet('guitarist', guitaristArt, guitaristRim, 1), new Sheet('bassist', bassistArt, bassistRim, .95), new Sheet('drummer', drummerArt, drummerRim, .8), new Sheet('singer', singerArt, singerRim, .8)];
  private pen = new Pen(); private beat = new Pulse(); private tinted = 0; private rest = .045; private shade: HTMLCanvasElement | null = null; private playing = 0;
  private guitar = new Axe({ sheet: this.sheets[0], s: -1, pitches: [-34, -22, -10, 2, 13, 24, 35, 46], hand: 1.9, bridge: -.6, low: 10, high: 4.7, neck: 24 * PI / 180, wristX: -2.25, wristY: .85, throwBy: .16 });
  private bass = new Axe({ sheet: this.sheets[1], s: 1, pitches: [-14, -4, 5, 14, 23, 32], hand: .75, bridge: .2, low: 12.2, high: 5.6, neck: 22 * PI / 180, wristX: 2.8, wristY: 1, throwBy: .3 });
  private kit = new Kit(this.sheets[2]); private voice = new Voice(this.sheets[3]);
  get ready() { for (const s of this.sheets) if (!s.loadedAll) return false; return true; }
  private shadow(g: CanvasRenderingContext2D, m: DOMMatrix, x: number, y: number, w: number, a: number) { g.setTransform(m); g.globalAlpha = a; g.drawImage(this.shade!, x - w / 2, y - w * .09, w, w * .18); g.globalAlpha = 1; }
  draw(g: CanvasRenderingContext2D, m: Moment, light: { key: RGB; rim: RGB }) {
    if (!this.ready) return;
    if (!this.shade) { const c = this.shade = document.createElement('canvas'), s = c.getContext('2d')!; c.width = c.height = 128; const r = s.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#000'); r.addColorStop(.45, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = r; s.fillRect(0, 0, 128, 128); }
    // At most one musician is recoloured in a frame, the one whose light is furthest off.
    this.tinted += m.dt; let far = 0, who: Sheet | null = null;
    for (const s of this.sheets) if (!s.out) { s.light(light.key, light.rim); if (s !== this.sheets[3]) return; } else { // one a frame at first, so the game does not hitch
      const o = s.off(light.key, light.rim); if (o > far) { far = o; who = s; } }
    const one = max(light.key[0], light.key[1], light.key[2], light.rim[0], light.rim[1], light.rim[2]) <= 1 ? 255 : 1;
    if (who && far * one > 14 && this.tinted > (m.low ? max(.4, this.rest) : this.rest)) {
      // Without a graphics card this takes milliseconds, and then it has to happen less often.
      const a = performance.now(); who.light(light.key, light.rim); this.rest = clamp((performance.now() - a) * .04, .045, .8); this.tinted = 0;
    }
    const base = g.getTransform(), pen = this.pen, h = m.hits, solo = ease(m.solo); this.beat.tick(m);
    const some = min(h.guitar.ago, h.guitar.next, h.bass.ago, h.bass.next, h.drums.ago, h.drums.next) < 2 ? 1 : 0; this.playing += (some - this.playing) * min(1, m.dt * 2);
    g.save();
    pen.begin(g, base, this.sheets[3], 125, 288, 6.2); this.voice.draw(pen, m, this.beat, this.playing);
    pen.begin(g, base, this.sheets[2], 1150, 280, 6.9); this.kit.draw(pen, m, h.drums, this.beat);
    this.shadow(g, base, 968, 498, 190, .75); pen.begin(g, base, this.sheets[1], 968, 500, 9.5); this.bass.draw(pen, m, h.bass, this.beat, 0, 0);
    const size = 10 * (1 + .2 * solo), x = 306 - 10 * solo, y = 500 + 14 * solo; this.shadow(g, base, x, y - 2, size * 20, .8); pen.begin(g, base, this.sheets[0], x, y, size); this.guitar.draw(pen, m, h.guitar, this.beat, solo, m.fail);
    g.restore();
  }
}
