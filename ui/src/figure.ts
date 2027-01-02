// The musicians as real 3D figures: their files, their skeletons, and how the graphics card draws them.
// y is up, a figure stands on 0 and looks along z, towards the audience; L is the figure's own left, on the right of the picture.
import kitBin from './band3d/kit.bin?url';
import kitSkin from './band3d/kit.webp';
import kitBumps from './band3d/kit-n.webp';
import kitShine from './band3d/kit-m.webp';
import solBin from './band3d/sol.bin?url';
import solSkin from './band3d/sol.webp';
import solBumps from './band3d/sol-n.webp';
import solShine from './band3d/sol-m.webp';
import dexBin from './band3d/dex.bin?url';
import dexSkin from './band3d/dex.webp';
import dexBumps from './band3d/dex-n.webp';
import dexShine from './band3d/dex-m.webp';
import rueBin from './band3d/rue.bin?url';
import rueSkin from './band3d/rue.webp';
import rueBumps from './band3d/rue-n.webp';
import rueShine from './band3d/rue-m.webp';
import gear from './band3d/gear.bin?url';
type Files = [string, string, string, string];
export const figureFiles = { kit: [kitBin, kitSkin, kitBumps, kitShine] as Files, sol: [solBin, solSkin, solBumps, solShine] as Files, dex: [dexBin, dexSkin, dexBumps, dexShine] as Files, rue: [rueBin, rueSkin, rueBumps, rueShine] as Files, gear };

export type V3 = [number, number, number];
/** A turn, as where x, y and z end up. */
export type Turn = [V3, V3, V3];
const { sin, cos, min, max, hypot, sqrt, atan2, PI } = Math;
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const between = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const go = (t: Turn, v: V3): V3 => [t[0][0] * v[0] + t[1][0] * v[1] + t[2][0] * v[2], t[0][1] * v[0] + t[1][1] * v[1] + t[2][1] * v[2], t[0][2] * v[0] + t[1][2] * v[1] + t[2][2] * v[2]];
/** First b, then a. */
export const after = (a: Turn, b: Turn): Turn => [go(a, b[0]), go(a, b[1]), go(a, b[2])];
export const back = (a: Turn): Turn => [[a[0][0], a[1][0], a[2][0]], [a[0][1], a[1][1], a[2][1]], [a[0][2], a[1][2], a[2][2]]];
export const NONE: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** Around an axis of length 1. */
export const round = (k: V3, a: number): Turn => { const c = cos(a), s = sin(a), t = 1 - c, [x, y, z] = k; return [[c + x * x * t, x * y * t + z * s, x * z * t - y * s], [x * y * t - z * s, c + y * y * t, y * z * t + x * s], [x * z * t + y * s, y * z * t - x * s, c + z * z * t]]; };
/** Nod (forwards), look (to the figure's left) and tilt (to its right shoulder). */
export const turn = (nod: number, look = 0, tilt = 0): Turn => after(round([0, 1, 0], look), after(round([1, 0, 0], nod), round([0, 0, 1], tilt)));
/** A frame whose first side is `a` and whose second leans towards `b`. */
export const frame = (a: V3, b: V3): Turn => { const x = unit(a), z = unit(cross(x, b)); return [x, cross(z, x), z]; };
/** The shortest way from one direction to another. */
const swing = (a: V3, b: V3): Turn => { const k = cross(a, b), s = len(k); return s < 1e-6 ? NONE : round([k[0] / s, k[1] / s, k[2] / s], atan2(s, dot(a, b))); };

/** Part of the way from one turn to another, the short way round. */
export const towards = (a: Turn, b: Turn, k: number): Turn => { const r = after(b, back(a)), c = (r[0][0] + r[1][1] + r[2][2] - 1) / 2, n: V3 = [r[1][2] - r[2][1], r[2][0] - r[0][2], r[0][1] - r[1][0]], l = len(n); return l < 1e-5 ? (k < .5 ? a : b) : after(round([n[0] / l, n[1] / l, n[2] / l], atan2(l / 2, c) * k), a); };

interface Head { name: string; points: number; tris: number; lo: V3; size: V3; bones: [string, number, V3, V3][]; hands: Record<Side, { ax: V3; acr: V3; pal: V3; /** How thick each finger is at its joints, thumb last. */ round: number[][] }> }
/** How a hand is held. Each finger: sideways, then bent at the knuckle, the middle and the end. The thumb: across the palm, then bent three times. */
export type Hold = number[];
const ROLL = [['tu', .34], ['tv', .66], ['tw', .95]] as const;
const FINGERS = ['in', 'mi', 'ri', 'li', 'th'] as const;
export const blend = (a: Hold, b: Hold, k: number): Hold => a.map((v, i) => v + (b[i] - v) * k);
export type Side = 'L' | 'R';
async function open(url: string) {
  const r = await fetch(url), b = await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(b).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), data: new Uint8Array(b, 4 + n) };
}
const picture = async (url: string) => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

interface Strand { bones: number[]; at: V3[]; v: V3[]; stiff: number; drag: number; legs: boolean; /** Long hair: how far in front of the back it must not come. */ behind?: number }
/** One figure: its bones, where they are now, and the cloth and hair that trail behind. */
export class Figure {
  id = new Map<string, number>(); at: V3[] = []; turn: Turn[] = []; rest: V3[] = []; tip: V3[] = []; up: number[] = []; hands!: Head['hands']; matrices = new Float32Array(0); strands: Strand[] = [];
  head!: Head; vao: WebGLVertexArrayObject | null = null; maps: WebGLTexture[] = []; raw: { data: Uint8Array; pictures: ImageBitmap[] } | null = null;
  constructor(readonly files: [string, string, string, string]) {}
  async load() {
    const [f, ...p] = await Promise.all([open(this.files[0]), picture(this.files[1]), picture(this.files[2]), picture(this.files[3])]); const h = this.head = f.head as Head; this.hands = h.hands;
    h.bones.forEach(([n, up, a, b], i) => { this.id.set(n, i); this.up.push(up); this.rest.push(a); this.tip.push(b); this.at.push([...a]); this.turn.push(NONE); }); this.matrices = new Float32Array(h.bones.length * 12); this.raw = { data: f.data, pictures: p };
    const strand = (n: string, stiff: number, drag: number, legs = false) => { const bones: number[] = []; for (let i = 1; this.id.has(n + i); i++) bones.push(this.id.get(n + i)!); if (bones.length) this.strands.push({ bones, at: bones.map(b => [...this.tip[b]] as V3), v: bones.map(() => [0, 0, 0] as V3), stiff, drag, legs }); };
    if (this.id.has('hair3')) { strand('hair', 75, 5.5); this.strands[0].behind = -.10; } else for (const n of ['hair1', 'hair2']) if (this.id.has(n)) { const b = this.id.get(n)!; this.strands.push({ bones: [b], at: [[...this.tip[b]]], v: [[0, 0, 0]], stiff: 260, drag: 11, legs: false }); }
    for (const n of ['cfL', 'cfR', 'cbL', 'cbR']) strand(n, 95, 6.5, true);
  }
  b(n: string) { return this.id.get(n)!; }
  /** Puts a bone where its parent takes it, turned by `t` on top. */
  set(n: string, t: Turn = NONE, shift?: V3) { const i = this.id.get(n)!, u = this.up[i]; if (u < 0) { this.at[i] = shift ? add(this.rest[i], shift) : this.rest[i]; this.turn[i] = t; return; } this.turn[i] = t === NONE ? this.turn[u] : after(this.turn[u], t); this.at[i] = add(this.at[u], go(this.turn[u], sub(this.rest[i], this.rest[u]))); if (shift) this.at[i] = add(this.at[i], shift); }
  /** Where a point of the resting body is now, if it belongs to this bone. */
  where(n: string, p: V3): V3 { const i = this.id.get(n)!; return add(this.at[i], go(this.turn[i], sub(p, this.rest[i]))); }
  /** An arm or a leg whose end goes to `to`, with the elbow or knee towards `pole`. */
  reach(a: string, b: string, c: string, to: V3, pole: V3, restPole: V3, end?: Turn, follow = .08) {
    const i = this.id.get(a)!, j = this.id.get(b)!, k = this.id.get(c)!, u = this.up[i]; this.at[i] = add(this.at[u], go(this.turn[u], sub(this.rest[i], this.rest[u])));
    const S = this.at[i], r1 = sub(this.rest[j], this.rest[i]), r2 = sub(this.rest[k], this.rest[j]), l1 = len(r1), l2 = len(r2); let d = sub(to, S), D = len(d); const far = (l1 + l2) * .997; d = unit(d); if (D > far) D = far; D = max(D, Math.abs(l1 - l2) * 1.05 + .01);
    if (a[0] === 'a') { // an elbow swings round at most this fast, wherever it is told to point
      const o = this.elbows[a], want = frame(d, pole)[1]; if (o) { const had = frame(d, o)[1], off = atan2(dot(cross(had, want), d), dot(had, want)); pole = go(round(d, max(-.2, min(.2, off))), had); } else pole = want; this.elbows[a] = pole; }
    const f = frame(d, pole), c0 = (D * D + l1 * l1 - l2 * l2) / (2 * D), h = sqrt(max(0, l1 * l1 - c0 * c0)), E = add(add(S, d, c0), f[1], h), T = add(S, d, D);
    const z0 = unit(cross(add(r1, r2), restPole)), hinge = (v: V3, z: V3): Turn => { const x = unit(v), y = unit(cross(z, x)); return [x, y, cross(x, y)]; }; // both bones turn around one hinge, however far it is folded
    this.turn[i] = after(hinge(sub(E, S), f[2]), back(hinge(r1, z0))); this.turn[j] = after(hinge(sub(T, E), f[2]), back(hinge(r2, z0))); this.at[j] = E; this.at[k] = T;
    if (end) { // the forearm rolls with the hand, a little more towards the wrist, so nothing is wrung like a cloth
      const x = unit(r2), q: V3 = unit(cross(x, restPole)), v = go(this.turn[j], x), p = go(this.turn[j], q), w = go(end, q), w2 = unit(sub(w, [v[0] * dot(w, v), v[1] * dot(w, v), v[2] * dot(w, v)])); let roll = atan2(dot(cross(p, w2), v), dot(p, w2)); const s = a.slice(-1); if (a[0] === 'a') { roll += 2 * PI * Math.round(((this.wrung[s] ?? 0) - roll) / (2 * PI)); if (Math.abs(roll) > 3.8) roll -= Math.sign(roll) * 2 * PI; this.wrung[s] = roll; /* never the long way round between two frames */ ROLL.forEach(([n, much]) => this.roll(n + s, b, v, roll * much)); } this.turn[j] = after(round(v, roll * follow), this.turn[j]); this.turn[k] = end;
    } else this.turn[k] = this.turn[j];
    return T;
  }
  wrung: Record<string, number> = {}; private elbows: Record<string, V3> = {}; private roll(n: string, up: string, v: V3, a: number) { const i = this.b(n), u = this.b(up); this.at[i] = add(this.at[u], go(this.turn[u], sub(this.rest[i], this.rest[u]))); this.turn[i] = after(round(v, a), this.turn[u]); }
  /** How the hand has to turn for its fingers to point along `ax` with the palm facing `pal`. */
  grip(s: Side, ax: V3, pal: V3): Turn { const h = this.hands[s], q = s === 'L' ? 1 : -1, a = unit(ax), c = unit(cross([pal[0] * q, pal[1] * q, pal[2] * q], a)), p = cross(a, c).map(v => v * q) as V3; return after([a, c, p], back([h.ax, h.acr, h.pal])); }
  private knuckles: Partial<Record<Side, { bones: number[]; at: V3[][]; bend: V3[]; side: V3[]; over: V3 }>> = {};
  /** The joints of a resting hand and what they turn around. */
  joints(s: Side) {
    return this.knuckles[s] ??= (() => {
      const h = this.hands[s], bones = FINGERS.flatMap(n => [1, 2, 3].map(i => this.b(n + i + s))), at = FINGERS.map((_, f) => [0, 1, 2].map(i => this.rest[bones[f * 3 + i]]).concat([this.tip[bones[f * 3 + 2]]])), to = at.map(a => unit(sub(a[1], a[0])));
      return { bones, at, bend: to.map((d, f) => unit(cross(d, f < 4 ? h.pal : add([h.acr[0] * -.75, h.acr[1] * -.75, h.acr[2] * -.75], h.pal, .66)))), side: to.map(d => unit(cross(d, h.acr))), over: cross(h.acr, h.pal) };
    })();
  }
  private turns(s: Side, f: number, p: Hold): [Turn, Turn, Turn] { const k = this.joints(s), o = f * 4; return [f < 4 ? after(round(k.side[f], p[o]), round(k.bend[f], p[o + 1])) : after(round(k.over, p[o]), round(k.bend[f], p[o + 1])), round(k.bend[f], p[o + 2]), round(k.bend[f], p[o + 3])]; }
  hold(s: Side, p: Hold) { for (let f = 0; f < 5; f++) this.turns(s, f, p).forEach((t, i) => this.set(FINGERS[f] + (i + 1) + s, t)); }
  /** Where the joints and the tip of one finger are in the resting hand when it is held like this. */
  finger(s: Side, f: number, p: Hold): V3[] { const a = this.joints(s).at[f], out = [a[0]]; let t = NONE; this.turns(s, f, p).forEach((q, i) => { t = after(t, q); out.push(add(out[i], go(t, sub(a[i + 1], a[i])))); }); return out; }
  /** A point of the resting hand: towards the thumb, along the fingers, out of the palm. */
  spot(s: Side, x: number, y: number, z: number): V3 { const h = this.hands[s], o = this.rest[this.b('hand' + s)]; return [0, 1, 2].map(i => o[i] + h.acr[i] * x + h.ax[i] * y + h.pal[i] * z) as V3; }
  /** The middle of a closed hand: where a bar sits when the middle finger is bent like this. */
  inside(s: Side, a: number, b: number, c: number): V3 { const q = this.finger(s, 1, [0, 0, 0, 0, 0, a, b, c, ...new Array(12).fill(0)]), m = [0, 1, 2].map(i => (q[0][i] + q[1][i] + q[2][i] + q[3][i]) / 4) as V3; return m; }
  /** Closes the fingers around a bar through `at` along `along`, as thick as `thick`, until each bone touches it. */
  clasp(s: Side, at: V3, along: V3, thick: number, thumbTo: V3): Hold {
    const p: Hold = new Array(20).fill(0), h = this.hands[s], d = unit(along), R = h.round, gap = (a: V3, b: V3) => { let m = 9; for (let i = 0; i <= 6; i++) { const q = sub(between(a, b, i / 6), at); m = min(m, len(add(q, d, -dot(q, d)))); } return m; };
    for (let f = 0; f < 4; f++) for (let j = 0; j < 3; j++) { const most = [1.5, 1.8, 1.15][j], want = thick + (R[f][j] + R[f][j + 1]) / 2 * .93; for (let a = 0; a <= most; a += .03) { p[f * 4 + 1 + j] = a; const q = this.finger(s, f, p); if (gap(q[j], q[j + 1]) < want) break; } }
    return this.seek(s, 4, p, [[.1, 1.5], [-.3, .8], [-.1, .8], [-.1, 1.0]], q => { const e = between(q[2], q[3], .6), v = sub(e, thumbTo), bar = gap(q[2], q[3]), bar2 = gap(q[1], q[2]), w = thick + R[4][2] * .95; return dot(v, v) + 6 * (min(0, bar - w) ** 2 + min(0, bar2 - w) ** 2) + 2 * (bar - w) ** 2; });
  }
  /** Finds how to bend finger `f` so that `cost` of its joints is least. */
  seek(s: Side, f: number, from: Hold, range: [number, number][], cost: (q: V3[]) => number): Hold {
    let best = [...from], low = Infinity; const o = f * 4, n = 7, grid = (k: number, p: Hold) => { if (k === 4) { const c = cost(this.finger(s, f, p)) + 2e-6 * (p[o + 1] ** 2 + p[o + 2] ** 2 + p[o + 3] ** 2); if (c < low) { low = c; best = [...p]; } return; } const [a, b] = range[k]; for (let i = 0; i < (a === b ? 1 : n); i++) { p[o + k] = a + (b - a) * i / (n - 1); grid(k + 1, p); } };
    grid(0, [...from]); for (let step = .15; step > .004; step *= .6) for (let k = 0; k < 4; k++) for (const q of [-step, step]) { const p = [...best]; p[o + k] = min(range[k][1], max(range[k][0], p[o + k] + q)); const c = cost(this.finger(s, f, p)) + 2e-6 * (p[o + 1] ** 2 + p[o + 2] ** 2 + p[o + 3] ** 2); if (c < low) { low = c; best = p; } } return best;
  }
  /** Hair and coat swing on their own: each piece is pulled towards where it hangs at rest, late and a little too far. */
  trail(dt: number, calm: boolean) {
    const steps = calm ? 1 : min(4, max(1, Math.ceil(dt / .009))), h = min(dt, .05) / steps, knees = [this.b('shinL'), this.b('shinR')];
    for (const s of this.strands) for (let n = 0; n < steps; n++) for (let i = 0; i < s.bones.length; i++) {
      const b = s.bones[i], u = this.up[b], R = this.turn[u], base = add(this.at[u], go(R, sub(this.rest[b], this.rest[u]))), r = sub(this.tip[b], this.rest[b]), want = go(R, r), L = len(r); let p = s.at[i]; const v = s.v[i], aim = add(base, want);
      if (calm || hypot(p[0] - aim[0], p[1] - aim[1], p[2] - aim[2]) > L * 4) { p = aim; v[0] = v[1] = v[2] = 0; }
      const k = s.stiff / (1 + i * .35), damp = Math.exp(-s.drag * h); for (let q = 0; q < 3; q++) { v[q] = (v[q] + ((aim[q] - p[q]) * k - (q === 1 ? .6 : 0)) * h) * damp; p[q] += v[q] * h; }
      if (s.legs) for (const knee of knees) { const a = this.at[this.up[knee]], c = this.at[knee], e = sub(c, a), o = sub(p, add(a, e, min(1, max(0, dot(sub(p, a), e) / dot(e, e))))), m = len(o); if (m < .115) { const away = go(this.turn[0], unit([this.tip[b][0] - this.rest[knee][0] * .6, 0, this.tip[b][2] - this.rest[knee][2]])); p = add(p, unit(add(unit(o), away, 1.4)), (.115 - m) * .6); } } // legs push the coat outwards, never through
      if (s.behind !== undefined) { const c = this.b('chest'), C = this.turn[c], q = add(go(back(C), sub(p, this.at[c])), this.rest[c]), neck = this.rest[this.b('head')][1]; if (q[1] < neck + .05 && q[2] > s.behind) { q[2] = s.behind; p = add(this.at[c], go(C, sub(q, this.rest[c]))); } }
      let d = unit(sub(p, base)); const w = unit(want), c = dot(d, w), far = s.legs ? .85 : .6; if (c < far) { const o = unit(sub(d, [w[0] * c, w[1] * c, w[2] * c])), q = sqrt(1 - far * far); d = [w[0] * far + o[0] * q, w[1] * far + o[1] * q, w[2] * far + o[2] * q]; v[0] *= .7; v[1] *= .7; v[2] *= .7; } s.at[i] = add(base, d, L); this.at[b] = base; this.turn[b] = after(swing(unit(want), d), R);
    }
  }
  ready() { const m = this.matrices; for (let i = 0; i < this.at.length; i++) { const t = this.turn[i], r = this.rest[i], g = go(t, r), a = this.at[i], o = i * 12; for (let q = 0; q < 3; q++) { m[o + q * 4] = t[0][q]; m[o + q * 4 + 1] = t[1][q]; m[o + q * 4 + 2] = t[2][q]; m[o + q * 4 + 3] = a[q] - g[q]; } } }
}

const VERT = (skin: boolean) => `#version 300 es
precision highp float; layout(location=0) in vec3 P; layout(location=1) in vec3 N; uniform vec4 V,Q; uniform vec2 R; uniform vec3 mouth; uniform float gape; out vec3 n,w;
${skin ? `layout(location=2) in vec2 U; layout(location=3) in uvec4 J; layout(location=4) in vec4 W; uniform vec4 B[216]; uniform vec3 lo,size; out vec2 u; out vec3 r;
void body(out vec3 p,out vec4 a,out vec4 b,out vec4 c){ p=lo+P*size; r=p; u=U; a=b=c=vec4(0); for(int i=0;i<4;i++){ int j=int(J[i])*3; a+=B[j]*W[i]; b+=B[j+1]*W[i]; c+=B[j+2]*W[i]; }
  if(gape>0.){ vec3 d=p-mouth; float s=max(0.,1.-d.x*d.x*1700.)*smoothstep(-.05,-.02,d.z); p.y+=gape*s*(d.y<0.?-.021*smoothstep(0.,-.0022,d.y)*smoothstep(-.085,-.012,d.y):.0035*smoothstep(0.,.002,d.y)*smoothstep(.03,.006,d.y)); } }`
: `layout(location=2) in vec4 C; layout(location=3) in vec4 K; uniform vec4 B[3]; out vec3 c; out vec2 k;
void body(out vec3 p,out vec4 a,out vec4 b,out vec4 e){ p=P; a=B[0]; b=B[1]; e=B[2]; c=C.rgb; k=K.xy; }`}
void main(){ vec3 p; vec4 a,b,e; body(p,a,b,e); vec4 h=vec4(p,1); vec3 q=vec3(dot(a,h),dot(b,h),dot(e,h)); n=vec3(dot(a.xyz,N),dot(b.xyz,N),dot(e.xyz,N));
  // the whole figure turns, then the camera looks down a little from Q.w away
  q=vec3(q.x*Q.x+q.z*Q.y,q.y,q.z*Q.x-q.x*Q.y); n=vec3(n.x*Q.x+n.z*Q.y,n.y,n.z*Q.x-n.x*Q.y); w=q; float t=Q.z,y=q.y*cos(t)-q.z*sin(t),z=q.y*sin(t)+q.z*cos(t),f=(Q.w-z)/Q.w;
  vec2 s=vec2(V.x+V.z*q.x/f,V.y-V.z*((y-V.w)/f+V.w)); gl_Position=vec4((s/R*2.-1.)*vec2(1,-1)*f,-z*.3*f,f); }`;
const LIGHT = `uniform vec3 key,rim,eye; uniform float glow;
vec3 lit(vec3 a,vec3 n,vec3 v,float rough,float metal,float ao){
  vec3 f0=mix(vec3(.04),a,metal),d=a*(1.-metal),o=vec3(0); float nv=max(dot(n,v),.001),m=rough*rough+.02,m2=m*m;
  vec3 L[4]=vec3[4](normalize(vec3(-.35,.75,.8)),normalize(vec3(.9,.45,-.55)),normalize(vec3(-.9,.5,-.55)),normalize(vec3(.6,.1,.9))); vec3 C[4]=vec3[4](key*2.5,rim*3.2,rim*3.2,mix(key,rim,.5)*.55);
  for(int i=0;i<4;i++){ float nl=max(dot(n,L[i]),0.); vec3 h=normalize(L[i]+v); float nh=max(dot(n,h),0.),q=nh*nh*(m2-1.)+1.,D=m2/(3.14*q*q),g=.25/mix(nl*nv,1.,.35+rough*.3); vec3 F=f0+(1.-f0)*pow(1.-max(dot(h,v),0.),5.); o+=(d*.32+F*min(D*g,i==0?6.:3.))*nl*C[i]*(i==0?mix(1.,ao,.5):1.); }
  // light from all round, and something for the metal to mirror: a dark hall with bright bars of lamps
  vec3 r=reflect(-v,n); float bars=smoothstep(.25,.9,sin(r.y*9.+1.2)*.5+.5)*smoothstep(-.25,.35,r.y); vec3 sky=mix(vec3(.05,.045,.06),key*.55+rim*.2,smoothstep(-.6,1.,r.y))+(key*.8+rim*.45)*bars*(1.-rough*.75);
  o+=(d*(mix(rim*.18+.05,key*.42+.06,n.y*.5+.5))+sky*(f0+(1.-f0)*pow(1.-nv,5.)*(1.-rough)*.6))*ao; return o+a*glow; }
vec3 film(vec3 c){ c*=.86; return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(1./2.2)); }`;
const SKIN = `#version 300 es
precision highp float; in vec3 n,w,r; in vec2 u; out vec4 o; uniform sampler2D A,M,S; uniform vec3 mouth; uniform float gape; ${LIGHT}
void main(){ vec3 a=pow(texture(A,u).rgb,vec3(2.2)),t=texture(M,u).rgb; vec2 s=texture(S,u).rg; vec3 g=normalize(n); vec2 m=(t.rg*2.-1.)*vec2(1,-1); float z=sqrt(max(0.,1.-dot(m,m)));
  vec3 px=dFdx(w),py=dFdy(w); vec2 ux=dFdx(u),uy=dFdy(u); vec3 c1=cross(py,g),c2=cross(g,px),T=c1*ux.x+c2*uy.x,B=c1*ux.y+c2*uy.y; float q=max(dot(T,T),dot(B,B)); if(q>1e-12){ float k=inversesqrt(q); g=normalize(T*k*m.x+B*k*m.y+g*z); }
  // the lips part along their line, and what stretches open in between is the inside of the mouth
  if(gape>.02){ vec3 d=r-mouth; float e=1.-d.x*d.x*1900.; if(d.z>-.035&&e>0.&&abs(d.y)<.0024*min(1.,e*3.)){ float k=d.y/.0024; a=k<-.5?vec3(.34,.05,.08):vec3(.05,.004,.014); s=vec2(0,.7); t.b=.55; g=normalize(n); } }
  o=vec4(film(lit(a,g,normalize(eye-w),t.b,s.r,s.g)),1); }`;
const GEAR = `#version 300 es
precision highp float; in vec3 n,w,c; in vec2 k; out vec4 o; ${LIGHT}
void main(){ o=vec4(film(lit(pow(c,vec3(2.2)),normalize(n),normalize(eye-w),k.x,k.y,1.)),1); }`;

/** Where a figure stands in the picture: its feet in pixels, how many pixels a unit is, which way it faces, how steeply it is seen from above and from how far. */
export interface View { x: number; y: number; size: number; face: number; tilt: number; far: number }
type Uniforms = Record<string, WebGLUniformLocation | null>;
const NAMES = ['B', 'lo', 'size', 'V', 'Q', 'R', 'mouth', 'gape', 'key', 'rim', 'eye', 'glow', 'A', 'M', 'S'];
/** Draws figures and their instruments. */
export class Show {
  private gl: WebGL2RenderingContext | null; private skin!: [WebGLProgram, Uniforms]; private gear!: [WebGLProgram, Uniforms]; private parts = new Map<string, [number, number]>(); private vao: WebGLVertexArrayObject | null = null; private raw: Uint8Array | null = null; private built = false; private one = new Float32Array(12);
  lost = false;
  constructor(readonly canvas: HTMLCanvasElement, private figures: Figure[], gearFile: string) {
    this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.built = false; this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });
    Promise.all([open(gearFile).then(g => { for (const [n, a, c] of g.head.parts) this.parts.set(n, [a, c]); this.raw = g.data; }), ...figures.map(f => f.load())]).then(() => { this.loaded = true; }, e => console.error('The band did not load.', e));
  }
  private loaded = false;
  /** True when there is something to draw. */
  get ready() { if (!this.loaded || !this.gl || this.lost) return false; if (!this.built) this.build(); return true; }
  private program(v: string, f: string): [WebGLProgram, Uniforms] { const gl = this.gl!, p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(x)); } gl.linkProgram(p); return [p, Object.fromEntries(NAMES.map(n => [n, gl.getUniformLocation(p, n)]))]; }
  private build() {
    const gl = this.gl!; this.built = true; this.skin = this.program(VERT(true), SKIN); this.gear = this.program(VERT(false), GEAR);
    const buffer = (d: ArrayBufferView<ArrayBuffer>, t: number = gl.ARRAY_BUFFER) => { gl.bindBuffer(t, gl.createBuffer()); gl.bufferData(t, d, gl.STATIC_DRAW); }, aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const f of this.figures) {
      f.vao = gl.createVertexArray(); gl.bindVertexArray(f.vao); const { data, pictures } = f.raw!, n = f.head.points * 24, z = 24; buffer(data.subarray(0, n) as Uint8Array<ArrayBuffer>); buffer(data.slice(n, n + f.head.tris * 6), gl.ELEMENT_ARRAY_BUFFER);
      gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, z, 0); gl.vertexAttribPointer(1, 3, gl.BYTE, true, z, 8); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_SHORT, true, z, 12); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, z, 16); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, z, 20); for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
      f.maps = pictures.map(p => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, p); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (aniso) gl.texParameteri(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t; });
    }
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); buffer(this.raw!.slice() as Uint8Array<ArrayBuffer>); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 24, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 24, 16); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 24, 20); for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i); gl.bindVertexArray(null);
  }
  /** Lets go of the graphics card. */
  end() { this.loaded = false; this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
  /** A new picture of w by h pixels, on which positions are counted out of W by H. */
  begin(w: number, h: number, key: V3, rim: V3, W = w, H = h) {
    const gl = this.gl!, c = this.canvas; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    for (const [p, u] of [this.skin, this.gear]) { gl.useProgram(p); gl.uniform2f(u.R, W, H); gl.uniform3fv(u.key, key); gl.uniform3fv(u.rim, rim); gl.uniform1f(u.glow, 0); } gl.useProgram(this.skin[0]); gl.uniform1i(this.skin[1].A, 0); gl.uniform1i(this.skin[1].M, 1); gl.uniform1i(this.skin[1].S, 2);
  }
  /** The next figure and its things are drawn in front of everything so far. */
  view(v: View) { const gl = this.gl!; gl.clear(gl.DEPTH_BUFFER_BIT); for (const [p, u] of [this.skin, this.gear]) { gl.useProgram(p); gl.uniform4f(u.V, v.x, v.y, v.size, .95); gl.uniform4f(u.Q, cos(v.face), sin(v.face), v.tilt, v.far); gl.uniform3f(u.eye, 0, .95 + v.far * sin(v.tilt), v.far * cos(v.tilt)); } }
  figure(f: Figure, mouth?: V3, gape = 0) { const gl = this.gl!, [p, u] = this.skin; gl.useProgram(p); gl.uniform4fv(u.B, f.matrices); gl.uniform3fv(u.lo, f.head.lo); gl.uniform3fv(u.size, f.head.size); gl.uniform1f(u.gape, gape); if (mouth) gl.uniform3fv(u.mouth, mouth); for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, f.maps[i]); } gl.bindVertexArray(f.vao); gl.drawElements(gl.TRIANGLES, f.head.tris * 3, gl.UNSIGNED_SHORT, 0); }
  thing(name: string, at: V3, t: Turn, glow = 0, size = 1) { const gl = this.gl!, [p, u] = this.gear, [a, n] = this.parts.get(name)!, m = this.one; gl.useProgram(p); for (let q = 0; q < 3; q++) { m[q * 4] = t[0][q] * size; m[q * 4 + 1] = t[1][q] * size; m[q * 4 + 2] = t[2][q] * size; m[q * 4 + 3] = at[q]; } gl.uniform4fv(u.B, m); gl.uniform1f(u.glow, glow); gl.bindVertexArray(this.vao); gl.drawArrays(gl.TRIANGLES, a, n); }
}
export const rad = PI / 180;
