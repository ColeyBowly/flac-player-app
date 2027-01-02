// The band on stage: Kit on guitar, Sol on bass, Dex on drums and Rue singing. Nothing here is a recorded clip: hips, feet and heads
// follow the beat, each in their own way, and hands go where the notes of the chart put them.
import { add, after, back, between, blend, cross, figureFiles, go, len, rad, round, sub, towards, turn, unit, Figure, NONE, Show, type Hold, type Side, type Turn, type V3, type View } from './figure';

/** Seconds since the last note of an instrument, its lanes as bits (guitar and bass: 1 green to 16 orange; drums: 1 kick, 2 snare, 4 toms, 8 hi-hat, 16 crash), whether it still sounds, and seconds until the next one. */
export interface Hit { ago: number; lanes: number; held: boolean; next: number; /** The lanes of the note after this one, so hands can be on their way to it. */ then: number; /** Drums: seconds until the next crash, if it is close. */ crash?: number }
export interface Moment {
  t: number; dt: number;
  /** The stage has its own platforms. */
  risers: boolean;
  /** 1 on the beat, falling to 0, and which beat it is. */
  beat: number; count: number;
  energy: number; solo: number; sing: number; fail: number;
  /** Reduced motion, and a PC that struggles. */
  calm: boolean; low: boolean;
  hits: { guitar: Hit; bass: Hit; drums: Hit };
}
export type RGB = [number, number, number];

const { PI, sin, cos, min, max, abs, exp, acos, atan2 } = Math;
const clamp = (v: number, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
/** Follows a value with some weight. */
class Spring {
  v = 0; constructor(public x = 0, private stiff = 200, private damp = 20) {}
  to(goal: number, dt: number) { dt = min(dt, .1); for (let n = Math.ceil(dt / .012), h = dt / n; n > 0; n--) { this.v += ((goal - this.x) * this.stiff - this.v * this.damp) * h; this.x += this.v * h; } return this.x; }
}

/** Notices each new note. */
class Habit {
  private was = Infinity; private lanes = 0; private t = 0; soon = 0;
  /** True on the frame a new note arrives. */
  hear(h: Hit, t: number) {
    const fresh = h.ago < 1 && (h.ago < this.was - .002 || (h.lanes !== this.lanes && t !== this.t && h.ago < .1)) && h.lanes > 0;
    this.was = h.ago; this.t = t;
    if (fresh) { this.lanes = h.lanes; this.soon = (h.then || h.lanes) & 31; }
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
  const after = mix(ease(ago / .13) * .75, .42, ease((ago - .11) / .3));
  return next < .085 ? 1.1 * (1 - (1 - next / .085) ** 2) : mix(after, 1.1, ease((.24 - next) / .15));
}
const bits = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };
/** Low to high fret, 0 to 1. */
const fretOf = (lanes: number) => { let s = 0, c = 0; for (let i = 0; i < 5; i++) if (lanes >> i & 1) { s += i; c++; } return c ? s / c / 4 : .3; };

/** The tempo, worked out from the beats, so bodies can swing smoothly into the next one instead of jumping on it. */
class Pulse {
  private count = NaN; private at = 0; private length = .5; phase = 0; half = 0; /** Beats so far, with the fraction; bars start on multiples of four. */ beats = 0;
  tick(m: Moment) {
    if (m.count !== this.count) { const d = m.t - this.at; if (m.count === this.count + 1 && d > .2 && d < 2) this.length = d; this.count = m.count; this.at = m.t - (m.beat > .02 && m.beat < 1 ? min(.06, m.dt) : 0); }
    this.phase = clamp((m.t - this.at) / this.length); this.half = ((m.count & 1) + this.phase) * PI; this.beats = m.count + this.phase;
  }
}
/** An accent every so many beats: gathers just before, is all there on the beat, and lets go. */
const thump = (beats: number, every: number, up = .2, fall = .7) => { const x = ((beats % every) + every) % every; return x > every - up ? ease(1 - (every - x) / up) : 1 - ease(x / fall); };
/** From side to side, but staying a while on each side. */
const rock = (beats: number, every: number) => { const v = 1.5 * cos(beats / every * 2 * PI); return v > 1 ? 1 : v < -1 ? -1 : v * (1.5 - .5 * v * v); };
/** Feet do not slide. When one has to go somewhere else it takes a step. */
class Step {
  private k = 1; private a = [0, 0]; private b: number[] | null = null; out = 0; z = 0; lift = 0;
  get down() { return this.k >= 1; }
  to(out: number, z: number, dt: number, may: boolean, high = .07) {
    if (!this.b) { this.b = [out, z]; this.out = out; this.z = z; }
    if (this.k >= 1 && may && abs(out - this.out) + abs(z - this.z) > .03) { this.a = [this.out, this.z]; this.b = [out, z]; this.k = 0; }
    if (this.k < 1) { this.k = min(1, this.k + dt / .24); const e = ease(this.k); this.out = mix(this.a[0], this.b[0], e); this.z = mix(this.a[1], this.b[1], e); this.lift = sin(this.k * PI) * high; } else this.lift = 0;
  }
}
const SIDES = ['L', 'R'] as const, way = (s: Side) => s === 'L' ? 1 : -1;
/** How a body stands: where the hips are and how they turn, how each part of the back adds to it, and both feet. */
interface Foot { out: number; z: number; lift: number; heel: number; turn: number }
interface Pose { hip: V3; hips: Turn; spine: Turn; chest: Turn; neck: Turn; head: Turn; L: Foot; R: Foot }
const foot = (): Foot => ({ out: 0, z: 0, lift: 0, heel: 0, turn: .18 });
const stand = (): Pose => ({ hip: [0, 0, 0], hips: NONE, spine: NONE, chest: NONE, neck: NONE, head: NONE, L: foot(), R: foot() });
const KNEE: V3 = [0, 0, 1], ELBOW: V3 = [0, 0, -1];
function settle(f: Figure, p: Pose) {
  f.set('pelvis', p.hips, p.hip); f.set('spine', p.spine); f.set('chest', p.chest); f.set('neck', p.neck); f.set('head', p.head);
  for (const s of SIDES) {
    const q = p[s], w = way(s), a = f.rest[f.b('foot' + s)], ball = f.rest[f.b('toe' + s)], t = turn(q.heel, w * q.turn), b: V3 = [ball[0] + w * q.out, ball[1] + q.lift, ball[2] + q.z], to = add(b, go(t, sub(a, ball)));
    f.reach('thigh' + s, 'shin' + s, 'foot' + s, to, unit(add(go(p.hips, [w * .22, 0, 1]), go(t, KNEE), .8)), KNEE, t, .3); f.set('toe' + s, turn(-max(0, q.heel)));
  }
}
/** An arm whose hand turns to `t` and whose wrist is at `to`. `lift` raises the shoulder. */
function arm(f: Figure, s: Side, to: V3, t: Turn, pole: V3, lift = 0, forward = 0) { f.set('clav' + s, after(round([0, 0, 1], way(s) * lift), round([0, 1, 0], -way(s) * forward))); return f.reach('arm' + s, 'fore' + s, 'hand' + s, to, pole, ELBOW, t); }
const nudge = (much: number, y: number, x: number) => min(much, .6) * y / (Math.hypot(x, y) || 1); // nothing at all when it is exactly the wrong way round, so it never snaps across
/** Brings a point of the hand (given in the resting hand) to `to`, with the hand turned to `t`. A wrist bends only so far: past `most` the hand gives way, around `about` if it holds something that must keep pointing where it points. */
function bring(f: Figure, s: Side, point: V3, to: V3, t: Turn, pole: V3, lift: number, forward: number, most = .65, about?: V3): { t: Turn; at: V3 } {
  const h = f.b('hand' + s), e = f.b('fore' + s), r = sub(point, f.rest[h]), A = f.hands[s].ax;
  for (let i = 0; ; i++) {
    arm(f, s, sub(to, go(t, r)), t, pole, lift, forward); const v = unit(sub(f.at[h], f.at[e])), a = go(t, A), off = acos(clamp(dotOf(a, v), -1, 1)); if (i === (about ? 1 : 4) || off <= most) return { t, at: add(f.at[h], go(t, r)) };
    if (about) { const p = add(a, about, -dotOf(a, about)), q = add(v, about, -dotOf(v, about)); t = after(round(about, nudge(off - most, dotOf(cross(p, q), about), dotOf(p, q))), t); } else t = after(round(unit(cross(a, v)), off - most), t);
  }
}
/** Hands at rest, wide open, as a fist and pointing. */
const LOOSE: Hold = [.02, .22, .38, .22, 0, .30, .46, .26, 0, .38, .52, .30, -.02, .44, .55, .32, .25, .08, .15, .15], OPEN: Hold = [.10, -.05, .06, .03, .02, -.02, .08, .04, -.05, .0, .10, .05, -.16, .02, .12, .06, -.15, -.18, .0, -.05], FIST: Hold = [0, 1.38, 1.65, 1, 0, 1.40, 1.68, 1, 0, 1.42, 1.68, 1, 0, 1.45, 1.66, 1, .95, .35, .55, .75], POINT: Hold = [0, .06, .10, .06, ...FIST.slice(4)];
/** Every musician shares this: whether they are playing, and the swing of the beat. */
abstract class Player {
  protected go = 0; constructor(readonly f: Figure) {}
  protected wake(busy: boolean, dt: number) { this.go += ((busy ? 1 : 0) - this.go) * min(1, dt * (busy ? 5 : 1.4)); return this.go; }
}

/** Somebody with a guitar. */
interface Style { gear: 'guitar' | 'bass'; size: number; hang: V3; slope: number; low: number; high: number; bridge: number; wide: number; lead: boolean; /** Which way the elbow under the neck points. */ elbow: V3 }
class Axe extends Player {
  private habit = new Habit(); private way = 1; private was = Infinity; private chord = false; private fret = new Spring(.3, 560, 44); private raise = new Spring(0, 60, 13); private lean = new Spring(0, 50, 11); private nod = new Spring(0, 300, 23); private look = new Spring(0, 40, 11); private tuck = new Spring(0, 90, 18); private hop = new Spring(0, 260, 17); private throw = 9; private steps = { L: new Step(), R: new Step() }; private since = 9; private soloing = false; private across = new Spring(0, 2600, 90);
  place: { at: V3; t: Turn } = { at: [0, 0, 0], t: NONE };
  constructor(f: Figure, readonly s: Style) { super(f); }
  private finger = 0; private press = [0, 0, 0, 0]; private grips: { fretT: Turn; wrist: V3; up: Hold; down: Hold; pick: Hold; pluck: Hold; pinch: V3 } | null = null;
  /** Works out once how these hands fit this instrument. Around the neck x runs along it, y across it and z out of its front. */
  private learn() {
    const f = this.f, z = this.s.size, R = f.hands.L.round, fretT = f.grip('L', [.4, 0, .85], [0, 1, 0]), board = .043 * z, rest = f.rest[f.b('handL')], row = between(f.joints('L').at[1][0], f.joints('L').at[2][0], .5), edge = .025 * z;
    const wrist = add([0, -R[1][0] * .5 - .024, .002], go(fretT, sub(rest, row))), here = (p: V3): V3 => add(add(wrist, [0, -edge, 0]), go(fretT, sub(p, rest))); let up = [...LOOSE], down = [...LOOSE];
    for (let i = 0; i < 4; i++) for (const lift of [0, .016]) {
      const home = here(f.joints('L').at[i][0])[0] + [.010, .002, -.006, -.012][i], y = [.010, .004, -.003, -.008][i] * z; const h = f.seek('L', i, LOOSE, [[-.25, .25], [-.2, 1.5], [.2, 1.8], [.1, 1.0]], q => { const [, a, b, c] = q.map(here), t = R[i][3], over = (p: V3, w: number) => p[1] > -edge - w && p[1] < edge + w ? max(0, board + w * .8 - p[2]) ** 2 : 0; return (c[0] - home) ** 2 * .5 + (c[1] - y - lift * .3) ** 2 + 2 * (c[2] - board - t * .75 - lift) ** 2 + 3 * (over(a, R[i][1]) + over(b, R[i][2]) + over(between(a, b, .5), R[i][2])) + 2e-4 * max(0, c[2] - b[2] + .012); });
      (lift ? up : down).splice(i * 4, 4, ...h.slice(i * 4, i * 4 + 4));
    }
    const th = f.seek('L', 4, LOOSE, [[-.7, 1.4], [-.4, .8], [-.3, .8], [-.4, 1]], q => { const c = here(between(q[2], q[3], .6)), m = here(q[2]), back = .006 * z - R[4][2]; return (c[1] - .010) ** 2 + 2 * (c[2] - back) ** 2 + .3 * (c[0] - here(f.joints('L').at[0][0])[0] + .008) ** 2 + 2 * max(0, m[2] - back) ** 2; }); up.splice(16, 4, ...th.slice(16)); down.splice(16, 4, ...th.slice(16));
    // The other hand: thumb against the side of the first finger with a pick between them, or two fingers that walk.
    const Q = f.hands.R.round, lead = this.s.lead, pick: Hold = lead ? [0, .95, 1.15, .55, 0, 1.12, 1.30, .7, 0, 1.22, 1.38, .8, 0, 1.28, 1.40, .8, .6, .2, .2, .2] : [0, .62, .95, .35, 0, .95, 1.10, .45, 0, 1.05, 1.25, .6, 0, 1.10, 1.30, .6, .45, .1, .15, .1], first = f.finger('R', 0, pick), A = f.hands.R.acr, touch = add(between(first[2], first[3], .55), A, (Q[0][2] + Q[4][3]) * .92);
    const pinched = lead ? f.seek('R', 4, pick, [[-.1, 1.4], [-.3, .8], [-.2, .7], [-.4, .9]], q => { const v = sub(between(q[2], q[3], .8), touch); return dotOf(v, v); }) : pick, pluck = [...pinched]; if (!lead) pluck.splice(0, 8, 0, .95, 1.10, .45, 0, .62, .95, .35);
    const two = f.finger('R', 1, pluck); return { fretT, wrist, up, down, pick: pinched, pluck, pinch: lead ? add(between(first[3], f.finger('R', 4, pinched)[3], .5), f.hands.R.ax, .006) : between(first[3], two[3], .5) };
  }
  move(m: Moment, hit: Hit, beat: Pulse, solo: number, fail: number) {
    const f = this.f, s = this.s, dt = m.dt, lead = s.lead;
    if (this.habit.hear(hit, m.t)) { this.way = hit.ago + hit.next < .42 && this.was < .42 ? -this.way : 1; this.chord = bits(hit.lanes) > 1; this.finger = (hit.lanes & 1 ? 0 : hit.lanes & 2 ? 1 : hit.lanes & 4 ? 2 : 3); if (!m.calm) this.hop.v += (lead ? .32 : .16) * (.5 + bits(hit.lanes) * .3); this.throw = 0; }
    this.was = hit.ago + hit.next; this.throw += dt;
    const live = m.calm ? 0 : this.wake(min(hit.ago, hit.next) < 1.6 || hit.held, dt) * (.45 + .55 * m.energy), ph = beat.phase * 2 * PI, down = (1 + cos(ph)) / 2, sway = cos(beat.half), late = cos(beat.half - .55), slow = sin(m.t * .55), hop = this.hop.to(0, dt), t = m.t;
    if (solo > .05 !== this.soloing) { this.soloing = solo > .05; this.since = 0; } this.since += dt;
    const n = beat.beats, burst = this.soloing && lead ? 1 - ease((this.since - .5) / .8) : 0, fold = this.soloing && lead && this.since > 2 ? sin(clamp(((n % 8) + 8) % 8 - 7) * PI) : 0, arch = .78 + .22 * rock(n, 4) - 1.5 * fold;
    const raise = this.raise.to(solo * (.46 + .10 * arch + .30 * burst) + live * (lead ? .10 * thump(n + .3, 4) : .07 * late) - fail * .2, dt), lean = this.lean.to(solo * (lead ? arch + .15 * burst : .4) + (hit.held && hit.ago > .3 ? .3 : 0), dt), p = stand(); let roll = 0; const fold_ = this.tuck.to(fold, dt);
    if (lead) {
      // Kit stands wide and low, throws a shoulder into the strong beats, and for a solo steps out and leans right back.
      const push = live * (1 - solo) * thump(n, 2), lateNod = live * thump(n - .14, 1, .25, .8), look = this.look.to(mix(.34 * sin(t * .43), -.1, solo) * this.go, dt), gather = this.soloing && !m.calm ? sin(clamp(this.since / .3) * PI) : 0, lowSide = rock(n, 8);
      for (const q of ['L', 'R'] as const) { const S = this.steps[q], o = this.steps[q === 'L' ? 'R' : 'L']; S.to(solo > .15 ? .215 : s.wide, (q === 'L' ? .06 : -.06) * (1 + solo), dt, o.down); p[q] = { out: S.out, z: S.z, lift: S.lift, heel: S.lift * 3, turn: .36 }; }
      p.hip = [live * lowSide * .05 - push * .02, -.085 - push * .07 - live * down * .015 - solo * .055 - gather * .09 - hop * .02 - fail * .03, lean * .115 - push * .02]; p.hips = turn(.05 + push * .06 - lean * .18, .10 + push * .10, live * lowSide * .07);
      p.spine = turn(.05 + push * .07 - lean * .25, push * .10, -live * lowSide * .06); p.chest = turn(.01 + push * .08 - lean * .29 + fail * .12, push * .18, -live * lowSide * .06 - push * .06);
      const nod = this.nod.to((1 - lean * .8) * (lateNod * (.26 + .12 * m.energy) - live * .12) - lean * .22 + fail * .25, dt); p.neck = turn(nod * .45, look * .4 - push * .14, 0); p.head = turn(nod * .55, look * .6 - push * .16, live * sway * .05 - lean * .10);
      p.R.heel += solo * .22 * (1 - p.R.lift * 9); roll = push * .05;
    } else {
      // Sol barely moves, on purpose: weight settles on one hip, then the other, a little behind the beat.
      const b = n - .17, side = rock(b, 4), twist = rock(b - .35, 4), dip = live * thump(b - 1, 2, .3, 1.25), look = this.look.to((.25 * slow + .12) * max(.3, this.go), dt), x = ((b % 4) + 4) % 4; roll = live * (x < 1.6 ? sin(x / 1.6 * PI) : 0);
      p.hip = [-.01 + live * side * .085, -.045 - live * .02 * (1 - abs(side)) - dip * .018 - hop * .02 - fail * .02, .055 + lean * .04]; p.hips = turn(-.06 - lean * .07, -.08 - live * twist * .10, live * side * .11);
      p.spine = turn(-.10 - lean * .08, .03 + live * twist * .08, -live * side * .10); p.chest = turn(-.11 - roll * .10 - lean * .08, .04 + live * twist * .13, -live * side * .07);
      const nod = this.nod.to(.16 + dip * .27 - roll * .12 - lean * .2, dt); p.neck = turn(nod * .4, look * .4, .03 + live * twist * .05); p.head = turn(nod * .6, look * .6, .05 + live * twist * .08);
      const freeL = live * ease(-side * .8), freeR = live * ease(side * .8); p.L = { out: s.wide + .03, z: .10, lift: 0, heel: freeL * .32, turn: .42 }; p.R = { out: s.wide, z: -.03 + freeR * .02, lift: 0, heel: freeR * .32, turn: .32 };
    }
    settle(f, p);
    // It hangs from the chest and the hips, and tips on its own.
    const hang = between(f.where('chest', s.hang), f.where('pelvis', s.hang), .45), twist = after(round([0, 0, 1], s.slope + raise), round([1, 0, 0], -.10)), body = after(f.turn[f.b('spine')], after(round([0, 1, 0], -.16), twist)), G = add(hang, [raise * -.03, raise * .05 - hop * .01, max(0, lean) * .03 + fold_ * .07]);
    this.place = { at: G, t: body }; const on = (x: number, y: number, z: number) => add(G, go(body, [x * s.size, y * s.size, z * s.size])), N = body[0], U = body[1], F = body[2];
    // The hand on the neck: thumb behind, fingers over the front.
    const want = fretOf(hit.next < .09 && this.was > .16 ? this.habit.soon : hit.lanes) * (1 - solo * .35) + solo * .35, slide = this.fret.to(want, dt), shake = hit.held && hit.ago > .22 && !m.calm ? sin(t * 34) * .006 : 0, u = mix(s.low, s.high, slide) + shake + fail * sin(t * 23) * .01;
    const g = this.grips ??= this.learn(), down_ = hit.held || hit.ago < .12 ? 1 : .35, on_ = this.chord ? [1, 0, 1, 1] : [0, 1, 2, 3].map(i => i === this.finger ? 1 : 0); this.press = this.press.map((v, i) => v + (on_[i] * down_ - v) * min(1, dt * 26));
    const wide_ = mix(.056, .044, u / .6) / 2 * s.size, handT = after(body, g.fretT); arm(f, 'L', add(on(u, -.006, 0), go(body, sub(g.wrist, [0, wide_, 0]))), handT, s.elbow, lead ? live * .03 * down : roll * .16, .12 - roll * .2);
    f.hold('L', g.up.map((v, i) => i < 16 ? v + (g.down[i] - v) * this.press[i >> 2] : v));
    // The picking hand swings from the wrist and elbow across the strings; a last chord before a rest is thrown away.
    const q = strum(hit.ago, hit.next, this.way), much = (m.calm ? .45 : 1) * clamp(this.was / .15, .45, 1) * (.7 + .3 * m.energy) * max(this.go, .25), across = m.calm ? q * .02 : this.across.to((q * (hit.ago + hit.next < .2 ? .034 : .055) + fail * sin(t * 31) * .02) * much * (lead ? 1 : .3), dt), fling = lead && !m.calm ? ease((this.throw - .06) / .22) * (1 - ease((this.throw - .75) / .5)) * clamp((hit.next - .55) / .5) * this.go * m.energy : 0;
    const axR = unit(add(add(N, U, -.55 + across * 5), F, -.12)), gripR = f.grip('R', axR, [-F[0] + U[0] * .1, -F[1] + U[1] * .1, -F[2] + U[2] * .1]), pick = add(add(on(s.bridge, 0, .040), U, -across), F, .010 + abs(q) * .006);
    const high = add(f.at[f.b('clavR')], [-.34, .22, .22]), up = f.grip('R', [-.35, 1, .25], [0, .25, 1]); bring(f, 'R', g.pinch, fling > 0 ? add(between(pick, high, fling), [-.12 * sin(fling * PI), 0, .05 * sin(fling * PI)]) : pick, fling > 0 ? half(gripR, up, fling) : gripR, [-1, .05 - fling * .6, -.55], .04 + fling * .25 + (lead ? -roll : 0), .05 + (lead ? roll * 4 : 0), .55);
    f.hold('R', lead ? blend(g.pick, OPEN, fling * .6) : blend(g.pick, g.pluck, this.way > 0 ? .5 + .5 * q : .5 - .5 * q)); f.trail(dt, m.calm);
  }
}
/** Part of the way from one turn to another. */
function half(a: Turn, b: Turn, k: number): Turn { const x = unit(between(a[0], b[0], k)), z = unit(cross(x, between(a[1], b[1], k))); return [x, cross(z, x), z]; }

/** What a stick can hit: where its tip lands, and the fist that holds it. Left of the picture first. */
/** How far a stick slants across the hand. */
const SLANT = .95;
const SNARE = 0, TOML = 1, CRASHL = 2, HAT = 3, TOMR = 4, FLOOR = 5, CRASHR = 6, REST = 7;
const AIM: [V3, V3][] = [
  [[-.22, .668, .39], [-.37, .785, .11]], [[-.16, .845, .54], [-.31, .955, .255]], [[-.45, 1.070, .44], [-.44, 1.175, .115]], [[.42, .805, .44], [.56, .905, .145]], [[.17, .845, .54], [.32, .955, .255]], [[.39, .645, .24], [.54, .77, -.04]], [[.47, 1.110, .47], [.455, 1.215, .145]], [[0, 0, 0], [0, 0, 0]],
];
const THINGS = ['snare', 'tomL', 'crashL', 'hat', 'tomR', 'floor', 'crashR', 'kick'] as const;
class Arm { /** How far it has gone up for a crash. However late it finds out, it never jumps there. */ up = 0; raise(to: number, dt: number) { this.up = clamp(to, this.up - dt / .08, this.up + dt / .17); } ago = 9; at: number; from: number; since = 9; constructor(home: number) { this.at = this.from = home; } swing(at: number) { this.ago = 0; if (at !== this.at) this.aim(at); this.since = 9; } aim(at: number) { if (at === this.at) return; this.from = this.at; this.at = at; this.since = 0; } }
class Drums extends Player {
  private habit = new Habit(); private left = new Arm(SNARE); private right = new Arm(HAT); private foot = 9; private ring = new Float32Array(8).fill(9); private nod = new Spring(0, 260, 21); private lean = new Spring(0, 90, 13); private look = new Spring(0, 60, 13); private rise = new Spring(0, 90, 13); private flip = false;
  sticks: { at: V3; t: Turn }[] = [{ at: [0, 0, 0], t: NONE }, { at: [0, 0, 0], t: NONE }];
  private share(lanes: number, play: boolean) {
    let l = REST, r = REST; if (lanes & 2) l = SNARE; if (lanes & 8) r = HAT;
    if (lanes & 16) { if (l === REST) l = CRASHL; else r = CRASHR; }
    if (lanes & 4) { if (l === REST && (r !== REST || this.flip)) l = TOML; else if (r === REST) r = this.flip ? FLOOR : TOMR; if (play) this.flip = !this.flip; }
    if (lanes & 16 && !(lanes & 10)) { l = CRASHL; r = CRASHR; } // nothing else to play: both at once
    this.l = l; this.r = r;
  }
  private l = REST; private r = REST; private soonL = SNARE; private soonR = HAT; private nextL = false; private nextR = false;
  move(m: Moment, hit: Hit, beat: Pulse) {
    const f = this.f, dt = m.dt, lt = this.left, rt = this.right; lt.ago += dt; rt.ago += dt; lt.since += dt; rt.since += dt; this.foot += dt; for (let i = 0; i < 8; i++) this.ring[i] += dt;
    if (this.habit.hear(hit, m.t)) {
      this.share(hit.lanes, true); if (this.l !== REST) { lt.swing(this.l); this.ring[this.l] = 0; } if (this.r !== REST) { rt.swing(this.r); this.ring[this.r] = 0; }
      if (hit.lanes & 1) { this.foot = 0; this.ring[REST] = 0; } if (hit.lanes & 16 && !m.calm) this.nod.v += 2.2;
      this.share(this.habit.soon, false); this.soonL = this.l !== REST && this.l !== lt.at ? this.l : lt.at; this.soonR = this.r !== REST ? this.r : rt.at; this.nextL = this.l !== REST; this.nextR = this.r !== REST;
    }
    if (lt.ago > min(.07, (hit.ago + hit.next) * .3)) lt.aim(this.soonL); if (rt.ago > min(.07, (hit.ago + hit.next) * .3)) rt.aim(this.soonR);
    const live = m.calm ? 0 : this.wake(min(hit.ago, hit.next) < 1.6, dt) * (.5 + .5 * m.energy), ph = beat.phase * 2 * PI, down = (1 + cos(ph)) / 2, sway = cos(beat.half), p = stand(), big = lt.at === CRASHL || rt.at === CRASHR, near = hit.crash ?? Infinity, wind = live * ease((.46 - near) / .30) * ease(near / .16), side = (lt.at === CRASHL ? -1 : lt.at === TOML ? -.4 : 0) + (rt.at === FLOOR || rt.at === CRASHR ? 1 : rt.at === TOMR ? .3 : 0);
    const lean = this.lean.to(side * live, dt), rise = this.rise.to(max(wind, big && min(lt.ago, rt.ago) < .5 ? .25 : 0), dt), slam = big ? live * exp(-min(lt.ago, rt.ago) * 5) : 0, look = this.look.to(side * .35 * this.go + .15 * sin(m.t * .5), dt), nod = this.nod.to(.04 + live * (thump(beat.beats - .1, 1, .25, .8) * .40 - .20) - rise * .32 + slam * .25, dt);
    p.hip = [lean * .02, .645 - f.rest[0][1] + rise * .02, -.07]; p.hips = turn(.04, lean * .10, 0); p.spine = turn(.05 + live * down * .04 - rise * .16 + slam * .16, lean * .20, -lean * .05 + live * sway * .03); p.chest = turn(.03 + live * down * .05 - rise * .20 + slam * .18, lean * .26, -lean * .06 + live * sway * .04); p.neck = turn(nod * .45, look * .4, live * sway * .05); p.head = turn(nod * .55, look * .6, live * sway * .08);
    // One foot on the pedal of the big drum, the other on the hi-hat.
    const kick = hit.next < .2 && this.habit.soon & 1 ? stroke(min(this.foot, hit.ago), hit.next) : max(0, sin(min(1, this.foot / .2) * PI)) * .4;
    p.R = { out: -.03, z: .36, lift: .035 + kick * .012 * this.go, heel: .12 + kick * .28 * this.go, turn: .15 }; p.L = { out: .17, z: .30, lift: .02, heel: .10 + live * max(0, sin(ph)) * .24, turn: .42 };
    settle(f, p); if (wind > 0 && lt.ago > .06 && !(this.nextL && this.l !== CRASHL)) lt.aim(CRASHL); lt.raise(lt.at === CRASHL ? wind : 0, dt); rt.raise(rt.at === CRASHR && this.nextR ? wind : 0, dt); this.hand('R', lt, 0, this.nextL ? hit.next : Infinity, m, live); this.hand('L', rt, 1, this.nextR ? hit.next : Infinity, m, live); f.trail(dt, m.calm);
  }
  private grips: Partial<Record<Side, { at: V3; along: V3; hold: Hold; flat: Turn[]; up: Turn }>> = {};
  /** How a fist closes around a stick that lies slantwise across it. */
  private learn(s: Side) { const f = this.f, h = f.hands[s], k = len(sub(f.joints(s).at[1][0], f.rest[f.b('hand' + s)])) / .49, at = f.inside(s, 1.0, 1.45, .8), along: V3 = add([h.ax[0] * cos(SLANT), h.ax[1] * cos(SLANT), h.ax[2] * cos(SLANT)], h.acr, sin(SLANT)); 
    // how the whole hand must turn for its stick to point along `d` with the palm facing about `palm`
    const w = way(s), face = (d: V3, palm: V3): Turn => { d = unit(d); const p = unit(add(palm, d, -dotOf(palm, d))), e = cross([p[0] * w, p[1] * w, p[2] * w], d); return f.grip(s, add([d[0] * cos(SLANT), d[1] * cos(SLANT), d[2] * cos(SLANT)], e, -sin(SLANT)), p); };
    return { at, along, flat: AIM.map(([tip, fist]) => face(len(tip) ? sub(tip, fist) : [0, 0, 1], [0, -1, 0])), up: face([w * -.5, 1, -.7], [w * -.6, 0, 1]), hold: f.clasp(s, at, along, .010, add(add(at, along, .13 * k), h.pal, .05 * k)) }; }
  /** For a crash the arm goes right over the head, and down again exactly on the note. */
  private hand(s: Side, a: Arm, i: number, next: number, m: Moment, live: number) {
    const A = AIM[a.at], B = AIM[a.from], k = ease(a.since / clamp(next + a.since, .05, .16)), crash = a.at === CRASHL || a.at === CRASHR, loud = crash || a.at === SNARE ? 1.35 : 1, hit = stroke(a.ago, next) * (m.calm ? .4 : .5 + .5 * live) * loud * (crash ? ease(a.ago / .1) : 1), arc = sin(k * PI) * .35 * (a.since < 1 ? 1 : 0), up = a.up, h = hit * (1 - up) + arc, w = way(s);
    // The hand leads and the stick follows: flat over what it hits, tipped back for the stroke, and for a crash up over the head with the palm to the front.
    const g = this.grips[s] ??= this.learn(s), fist0 = between(B[1], A[1], k), over: V3 = [w * .40, 1.66, .02], fist = between(add(fist0, [w * .05 * h, .20 * h, -.06 * h]), over, up), flat = towards(g.flat[a.from], g.flat[a.at], k), d0 = go(flat, g.along);
    const t = towards(after(round(unit(cross(d0, [0, 1, 0])), min(1.5, h * 1.1)), flat), g.up, up), got = bring(this.f, s, g.at, fist, t, [w * (.15 + up * 1.35), -.5 + up * .35, -.75 + up * .65], .05 + h * .05 + up * .30, .10, .85, go(t, g.along)), d = go(got.t, g.along); this.f.hold(s, g.hold);
    const z = d, x = unit(cross([0, 1, 0], z)); this.sticks[i] = { at: got.at, t: [x, cross(z, x), z] };
  }
  things(show: Show, calm: boolean) {
    const r = this.ring; show.thing('stands', O, NONE); show.thing('stool', O, NONE); show.thing('hatlow', O, NONE);
    THINGS.forEach((n, i) => {
      const a = r[i], flash = (calm ? .15 : .7) * exp(-a * 13); if (i === CRASHL || i === CRASHR || i === HAT) { const c: V3 = i === HAT ? [.5, .8, .5] : i === CRASHL ? [-.56, 1.1, .52] : [.58, 1.14, .56], k = a > 2.6 ? 0 : exp(-a * 1.9) * (i === HAT ? .25 : 1) * (calm ? .25 : 1), t = turn(k * .34 * sin(a * 15), 0, k * .24 * sin(a * 13)); show.thing(n, sub(c, go(t, c)), t, flash * 1.3); }
      else show.thing(n, [0, a > .3 ? 0 : -exp(-a * 22) * (calm ? .003 : .010), i === 7 ? exp(-a * 15) * .012 : 0], NONE, flash);
    });
    for (const s of this.sticks) show.thing('stick', s.at, s.t);
  }
}
const O: V3 = [0, 0, 0];

/** Rue: struts on the beat, and talks to the crowd with the free hand. */
class Voice extends Player {
  private open = 0; private near = new Spring(0, 50, 12); private lean = new Spring(0, 40, 10); private nod = new Spring(0, 200, 20); private look = new Spring(0, 30, 9); private free: Spring[] = [0, 1, 2].map(() => new Spring(0, 55, 12)); private show = new Spring(0, 45, 11); gape = 0; mic: { at: V3; t: Turn } = { at: O, t: NONE }; private act = 0; private changed = -9;
  static mouth: V3 = [-.009, 1.6256, .188]; private grip: { at: V3; hold: Hold } | null = null;
  private learn() { const f = this.f, h = f.hands.R, k = len(sub(f.joints('R').at[1][0], f.rest[f.b('handR')])) / .49, at = f.inside('R', .8, 1.25, .8); return { at, hold: f.clasp('R', at, h.acr, .0165, add(add(at, h.acr, .15 * k), h.pal, .05 * k)) }; }
  move(m: Moment, beat: Pulse, playing: number) {
    const f = this.f, dt = m.dt, t = m.t, sing = m.sing, live = m.calm ? 0 : this.wake(max(playing, sing) > .3, dt) * (.45 + .55 * m.energy), ph = beat.phase * 2 * PI, down = (1 + cos(ph)) / 2, sway = cos(beat.half), late = cos(beat.half - .6), p = stand();
    // Syllables: three uneven rhythms, so the mouth never looks like it is ticking.
    const talk = sing * clamp(.56 + .3 * sin(t * 17.3) + .22 * sin(t * 11.1 + 1.3) + .2 * sin(t * 5.3) * sin(t * 2.1)), long = sing > .75 && m.energy > .5 && sin(t * .9) > .35; this.open += ((long ? max(.75, talk) : talk) - this.open) * min(1, dt * 24); this.gape = this.open;
    const near = this.near.to(sing, dt), lean = this.lean.to(long ? 1 : 0, dt), look = this.look.to((.45 * sin(t * .37) + .1) * this.go, dt), nod = this.nod.to(live * (down * .14 - .05) - lean * .28, dt);
    // Weight drops from hip to hip and the other knee comes forward: walking on the spot, with attitude.
    const n = beat.beats, hips = rock(n, 2), head_ = rock(n - .125, 2), drop = live * thump(n, 1, .2, .55);
    p.hip = [live * hips * .085, -.035 - drop * .02, lean * .05]; p.hips = turn(-.02 - lean * .08, live * late * .17, live * hips * .19); p.spine = turn(-.03 - lean * .12, -live * late * .08, -live * hips * .17); p.chest = turn(-.02 - lean * .14 + near * .03, -live * late * .13 + look * .15, -live * hips * .17); p.neck = turn(nod * .4, look * .35, live * head_ * .06); p.head = turn(nod * .6, look * .5, live * head_ * .10 + .04);
    for (const s of SIDES) { const w = way(s), up = live * ease(-hips * w); p[s] = { out: .0, z: (s === 'L' ? .06 : -.03) + up * .05, lift: up * .01, heel: up * .78, turn: .22 + .08 * up }; }
    settle(f, p);
    // The microphone stays in front of the mouth when singing, and drops to the chest in between.
    const mouth = f.where('head', Voice.mouth), H = f.turn[f.b('head')], C = f.turn[f.b('chest')], up = ease(near * 1.3), head = add(add(mouth, H[2], .030 + .012 * this.open), H[1], -.012), axis = unit(between(go(C, [.25, .9, .15]), unit(add(add([0, 0, 0], H[2], -.72), H[1], .62)), up)), hold = between(f.where('chest', [-.08, 1.36, .36]), add(head, axis, -.150), up);
    const P0: V3 = [.87, 0, -.5], pal = unit(add(P0, axis, -dotOf(P0, axis))), ax = cross(axis, [-pal[0], -pal[1], -pal[2]]), t2 = f.grip('R', ax, pal), g = this.grip ??= this.learn(), got = bring(f, 'R', g.at, hold, t2, [-.85, -1, .1], .05 + lean * .12, .15, .60, axis); f.hold('R', g.hold); const x = unit(cross([0, 1, 0.01], axis)); this.mic = { at: got.at, t: [x, cross(axis, x), axis] };
    // The free hand changes what it does every couple of bars.
    if (m.count !== this.act && m.count % 8 === 0 && t - this.changed > 2) { this.act = m.count; this.changed = t; } const turnOf = [0, 1, 4, 3, 2, 0, 4, 1][(this.act / 8 | 0) % 8], which = long ? 3 : this.go < .3 ? 0 : turnOf === 4 ? [5, 2, 4, 4][(m.count >> 1) & 3] : turnOf, bob = live * down, sweep = rock(n, 4);
    const S = f.at[f.b('clavL')], hipL = f.where('pelvis', [.155, 1.13, .06]), spots: V3[] = [add(hipL, [.045, .03, .03]), add(S, [.36 + .03 * late * live, -.05 + .05 * bob, .26]), add(S, [.20, .05 + .05 * bob, .36]), add(S, [.25 + .13 * sweep * live, .40 - .05 * abs(sweep) * live + .03 * bob, .10]), add(S, [.16, -.02 + .05 * bob, .38]), add(S, [.02, -.14, .24])], goal = spots[which], at: V3 = [0, 1, 2].map(i => this.free[i].to(goal[i], dt)) as V3;
    const style: [V3, V3, V3][] = [[[-.55, -.62, .55], [-.75, .1, -.65], [1, -.1, -.45]], [[.75, .25, .55], [0, .95, .2], [.3, -1, -.3]], [[.1, .28, 1], [-.2, -.9, .25], [.7, -.9, -.2]], [[.18 + .45 * sweep * live, 1, .1], [-.25, .05, 1], [1, -.2, -.25]], [[.05, .25, 1], [0, 1, -.2], [.8, -.9, -.1]], [[-.9, .35, .25], [0, 0, -1], [1, -.5, .1]]]; const fist = ease(sin(n * PI / 4) * 2 - .6) * live, call = .5 + .5 * sin(n * 2 * PI); this.fade = this.fade.map((v, i) => v + ((i === which ? 1 : 0) - v) * min(1, dt * 7)); const avg = (k: 0 | 1 | 2) => style.reduce((a, q, i) => add(a, q[k], this.fade[i]), [0, 0, 0] as V3);
    bring(f, 'L', f.rest[f.b('handL')], at, this.palm = towards(this.palm ?? f.grip('L', ...style[which].slice(0, 2) as [V3, V3]), f.grip('L', ...style[which].slice(0, 2) as [V3, V3]), 1 - exp(-dt * 10)), avg(2), .03 + this.fade[3] * .3, .05, .75); const e = this.fade, holds = [LOOSE, OPEN, POINT, blend(OPEN, FIST, fist), blend(OPEN, LOOSE, 1 + call * 1.3), LOOSE]; f.hold('L', LOOSE.map((_, i) => holds.reduce((a, q, k) => a + q[i] * e[k], 0)));
    f.trail(dt, m.calm);
  }
  private fade = [1, 0, 0, 0, 0, 0]; private palm: Turn | null = null;
}
const dotOf = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** All four, on a clear canvas of their own between the venue and the crowd. Light colours may run to 255 or to 1. */
export class Band {
  private kit = new Figure(figureFiles.kit); private sol = new Figure(figureFiles.sol); private dex = new Figure(figureFiles.dex); private rue = new Figure(figureFiles.rue); readonly show: Show;
  private guitar = new Axe(this.kit, { gear: 'guitar', size: .86, hang: [-.05, 1.20, .185], slope: .36, low: .57, high: .20, bridge: -.02, wide: .145, lead: true, elbow: [.1, -1, -.3] });
  private bass = new Axe(this.sol, { gear: 'bass', size: .88, hang: [-.06, 1.20, .215], slope: .46, low: .72, high: .28, bridge: -.06, wide: .06, lead: false, elbow: [.1, -1, -.3] });
  private drums = new Drums(this.dex); private voice = new Voice(this.rue); private beat = new Pulse(); private playing = 0; private key: V3 = [1, .93, .8]; private rim: V3 = [.5, .75, 1]; private blob: HTMLCanvasElement | null = null;
  constructor(canvas: HTMLCanvasElement) { this.show = new Show(canvas, [this.kit, this.sol, this.dex, this.rue], figureFiles.gear); }
  get ready() { return this.show.ready; }
  private shadow(g: CanvasRenderingContext2D, x: number, y: number, w: number, a: number) { g.globalAlpha = a; g.drawImage(this.blob!, x - w / 2, y - w * .11, w, w * .22); g.globalAlpha = 1; }
  /** Moves everybody on by one step. */
  move(m: Moment) {
    const h = m.hits, solo = ease(m.solo); this.beat.tick(m); const some = min(h.guitar.ago, h.guitar.next, h.bass.ago, h.bass.next, h.drums.ago, h.drums.next) < 2 ? 1 : 0; this.playing += (some - this.playing) * min(1, m.dt * 2);
    this.voice.move(m, this.beat, this.playing); this.drums.move(m, h.drums, this.beat); this.bass.move(m, h.bass, this.beat, 0, 0); this.guitar.move(m, h.guitar, this.beat, solo, m.fail); for (const f of [this.kit, this.sol, this.dex, this.rue]) f.ready();
  }
  /** One of them, wherever the view says. */
  one(who: 'kit' | 'sol' | 'dex' | 'rue', v: View, calm = false) {
    const s = this.show; s.view(v);
    if (who === 'rue') { s.figure(this.rue, Voice.mouth, this.voice.gape); s.thing('mic', this.voice.mic.at, this.voice.mic.t); }
    else if (who === 'dex') { s.figure(this.dex); this.drums.things(s, calm); }
    else { const a = who === 'kit' ? this.guitar : this.bass; s.figure(a.f); s.thing(a.s.gear, a.place.at, a.place.t, 0, a.s.size); }
  }
  light(key: RGB, rim: RGB, dt: number) { const one = max(...key, ...rim) <= 1 ? 1 : 255, k = min(1, dt * 12), to = (c: RGB): V3 => { const v = c.map(x => (x / one) ** 2.2), top = max(...v, .05); return v.map(x => x / top * mix(.75, 1, top)) as V3; }; this.key = between(this.key, to(key), k); this.rim = between(this.rim, to(rim), k); return [this.key, this.rim] as const; }
  /** A round platform, for a stage that has none of its own. */
  private riser(g: CanvasRenderingContext2D, x: number, y: number, w: number) {
    const h = w * .26, deep = 104, side = g.createLinearGradient(x - w, 0, x + w, 0), edge = (a: number) => `rgba(${this.rim.map(v => Math.round(120 + 135 * v)).join()},${a})`; side.addColorStop(0, '#0d0817'); side.addColorStop(.35, '#2b1a3d'); side.addColorStop(.7, '#1a1029'); side.addColorStop(1, '#0a0612');
    g.fillStyle = side; g.beginPath(); g.ellipse(x, y, w, h, 0, PI, 0, true); g.lineTo(x + w, y + deep); g.ellipse(x, y + deep, w, h, 0, 0, PI); g.closePath(); g.fill(); g.lineWidth = 1.5; for (let i = 1; i < 4; i++) { g.strokeStyle = edge(.16); g.beginPath(); g.ellipse(x, y + deep * i / 3.6, w, h, 0, .04, PI - .04); g.stroke(); }
    const top = g.createRadialGradient(x, y, 0, x, y, w); top.addColorStop(0, '#4a3257'); top.addColorStop(1, '#1d1229'); g.fillStyle = top; g.beginPath(); g.ellipse(x, y, w, h, 0, 0, PI * 2); g.fill(); g.strokeStyle = edge(.85); g.lineWidth = 2.5; g.stroke();
  }
  /** What their feet darken, for the picture behind them. */
  floor(g: CanvasRenderingContext2D, m: Moment) {
    if (!this.ready) return;
    if (!this.blob) { const c = this.blob = document.createElement('canvas'), s = c.getContext('2d')!; c.width = c.height = 128; const r = s.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#000'); r.addColorStop(.45, 'rgba(0,0,0,.6)'); r.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = r; s.fillRect(0, 0, 128, 128); }
    const v = this.places(m.solo); if (!m.risers) { this.riser(g, v.rue.x, v.rue.y - 2, 112); this.riser(g, v.dex.x, v.dex.y - 2, 146); } this.shadow(g, v.rue.x, v.rue.y + 1, v.rue.size * 1.35, .65); this.shadow(g, v.dex.x, v.dex.y - 2, v.dex.size * 2, .65); this.shadow(g, v.sol.x, v.sol.y + 1, v.sol.size * 1.5, .8); this.shadow(g, v.kit.x, v.kit.y + 1, v.kit.size * 1.6, .8);
  }
  private places(solo: number): Record<'kit' | 'sol' | 'dex' | 'rue', View> {
    solo = ease(solo); return { rue: { x: 122, y: 292, size: 106, face: .32, tilt: .05, far: 5 }, dex: { x: 1154, y: 288, size: 112, face: -.26, tilt: .14, far: 5 }, sol: { x: 972, y: 514, size: 150, face: -.28, tilt: .06, far: 5 }, kit: { x: 300 - 6 * solo, y: 514 + 12 * solo, size: 152 * (1 + .14 * solo), face: .34, tilt: .06, far: 5 } };
  }
  /** A picture of w by h pixels; the stage behind it counts in 1280 by 720. */
  draw(m: Moment, light: { key: RGB; rim: RGB }, w: number, h: number) {
    if (!this.ready) return; this.move(m); const [key, rim] = this.light(light.key, light.rim, m.dt), v = this.places(m.solo); this.show.begin(w, h, key, rim, 1280, 720);
    this.one('rue', v.rue); this.one('dex', v.dex, m.calm); this.one('sol', v.sol); this.one('kit', v.kit);
  }
}
