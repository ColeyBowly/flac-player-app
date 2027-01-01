// Short drawing words for the painted themes. They all draw on `g`, the canvas in hand, which `onto` swaps for a while.
export type G = CanvasRenderingContext2D;
export type Fill = string | CanvasGradient | CanvasPattern | null | undefined;
export let g: G;
export function onto(c: G, draw: () => void) { const was = g; g = c; try { draw(); } finally { g = was; } }

export const { PI, sin, cos, abs, pow, floor, exp, sqrt, max, min } = Math;
export const TAU = PI * 2, clamp = (v: number, a = 0, b = 1) => min(b, max(a, v)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
let state = 1;
/** Repeatable chance, so still artwork comes out the same every time. */
export const seed = (n: number) => { state = n; };
export const rand = () => (state = Math.imul(1664525, state) + 1013904223 >>> 0) / 4294967296;
/** A fixed number from 0 to 1 for every whole number. */
export const hash = (n: number) => { const v = sin(n * 127.1 + 11.7) * 43758.5453; return v - floor(v); };

const stops = (a: CanvasGradient, s: string[]) => { s.forEach((c, i) => a.addColorStop(i / (s.length - 1), c)); return a; };
/** Gradients, with their colours spread evenly: along a box, down from y, and out from a point. */
export const lin = (x: number, y: number, w: number, h: number, ...s: string[]) => stops(g.createLinearGradient(x, y, x + w, y + h), s);
export const down = (y: number, h: number, ...s: string[]) => lin(0, y, 0, h, ...s);
export const rad = (x: number, y: number, r: number, ...s: string[]) => stops(g.createRadialGradient(x, y, 0, x, y, r), s);

function finish(f: Fill, s: Fill, w: number) { if (f) { g.fillStyle = f; g.fill(); } if (s) { g.strokeStyle = s; g.lineWidth = w; g.stroke(); } }
export function box(x: number, y: number, w: number, h: number, f: Fill, r = 0, s?: Fill, l = 1) { g.beginPath(); if (r) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); finish(f, s, l); }
export function ell(x: number, y: number, w: number, h: number, f: Fill, s?: Fill, l = 1, a = 0) { g.beginPath(); g.ellipse(x, y, max(0, w), max(0, h), a, 0, TAU); finish(f, s, l); }
export const dot = (x: number, y: number, r: number, f: Fill, s?: Fill, l = 1) => ell(x, y, r, r, f, s, l);
const shapes = new Map<string, Path2D>();
/** An SVG path. For shapes that stay the same, because each one is kept. */
export function path(d: string, f: Fill, s?: Fill, l = 1) { let p = shapes.get(d); if (!p) { if (shapes.size > 600) shapes.clear(); shapes.set(d, p = new Path2D(d)); } if (f) { g.fillStyle = f; g.fill(p); } if (s) { g.strokeStyle = s; g.lineWidth = l; g.stroke(p); } }
/** Straight edges through x, y, x, y and so on. Closed when filled. */
export function poly(p: number[], f: Fill, s?: Fill, l = 1) { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); if (f) g.closePath(); finish(f, s, l); }
export const line = (x: number, y: number, X: number, Y: number, s: Fill, l = 1) => poly([x, y, X, Y], null, s, l);
export function arc(x: number, y: number, r: number, a: number, b: number, s: Fill, l = 1) { g.beginPath(); g.arc(x, y, r, a, b); finish(null, s, l); }
export function star(x: number, y: number, n: number, r: number, inner: number, f: Fill, s?: Fill, l = 1, a = 0) { const p: number[] = []; for (let j = 0; j < n * 2; j++) { const d = j * PI / n + a, k = j % 2 ? inner : r; p.push(x + k * cos(d), y + k * sin(d)); } poly(p, f, s, l); }
/** Draws with the origin moved to x, y, turned and scaled. */
export function at(x: number, y: number, draw: () => void, a = 0, sx = 1, sy = sx) { g.save(); g.translate(x, y); if (a) g.rotate(a); if (sx !== 1 || sy !== 1) g.scale(sx, sy); draw(); g.restore(); }
/** Draws only inside a box. */
export function within(x: number, y: number, w: number, h: number, draw: () => void, r = 0) { g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); draw(); g.restore(); }
/** Draws see-through, and with `add` as light on top of what is there. */
export function faint(k: number, draw: () => void, add = false) { if (k <= .004) return; const a = g.globalAlpha, o = g.globalCompositeOperation; g.globalAlpha = a * min(1, k); if (add) g.globalCompositeOperation = 'screen'; draw(); g.globalAlpha = a; g.globalCompositeOperation = o; }
export function gem(x: number, y: number, r: number, c: string) { dot(x, y, r + 1, '#130f17', '#f5ce87', 1.5); dot(x, y, r - 2, rad(x, y + r * .5, r * 1.4, c, c, '#0d0e14')); ell(x - r * .29, y - r * .44, r * .34, r * .14, '#ffffffbc', null, 0, -.52); }

/**
 * Artwork drawn once and then only copied, which is what keeps these scenes cheap. `still` is as big as the canvas and lies exactly where it is drawn.
 * `piece` is a part that moves: drawn once around its own origin, in the box x, y, w, h, and copied to wherever the origin is.
 */
export class Kept {
  private all = new Map<string, HTMLCanvasElement>(); private of = '';
  /** Forgets everything when the canvas changes size. */
  fit() { const m = g.getTransform(), k = `${g.canvas.width} ${g.canvas.height} ${m.a} ${m.e} ${m.f}`; if (k !== this.of) { this.of = k; this.all.clear(); } }
  still(name: string, draw: () => void) {
    let c = this.all.get(name); const m = g.getTransform();
    if (!c) { c = document.createElement('canvas'); c.width = g.canvas.width; c.height = g.canvas.height; const k = c.getContext('2d')!; k.setTransform(m); onto(k, draw); this.all.set(name, c); }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore();
  }
  piece(name: string, x: number, y: number, w: number, h: number, draw: () => void) {
    let c = this.all.get(name); const m = g.getTransform();
    if (!c) { const k = min(6, max(1, Math.hypot(m.a, m.b) * 1.15)); c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); const q = c.getContext('2d')!; q.scale(c.width / w, c.height / h); q.translate(-x, -y); onto(q, draw); this.all.set(name, c); }
    g.drawImage(c, x, y, w, h);
  }
}

/** A damped spring, so things overshoot a little instead of sliding to a stop. */
export class Spring { x = 0; v = 0; constructor(private k: number, private d: number) {} to(goal: number, dt: number) { for (let n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; n--;) { this.v += ((goal - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; } }
