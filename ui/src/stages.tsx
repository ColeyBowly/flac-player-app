import type { JSX } from 'preact';
import type { Audio } from './vis/audio';
import { current } from './state';
import type { Scene } from './theme';

/** A damped spring, so limbs overshoot a little instead of sliding to a stop. */
export class Spring { x = 0; v = 0; constructor(private k: number, private d: number) {} to(goal: number, dt: number) { for (let n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; n--;) { this.v += ((goal - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; } }

/** Moves one frame. `on` is false while nothing plays, `beat` is true for the frame a beat lands on. */
type Step = (dt: number, on: boolean, beat: boolean) => void;
interface Stage { view: JSX.Element; start(el: HTMLElement, a: Audio): Step }

const TAU = Math.PI * 2, clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), some = (a: number, b: number) => a + Math.random() * (b - a);
const all = (el: HTMLElement, c: string) => [...el.querySelectorAll<HTMLElement>('.' + c)], move = (e: HTMLElement, v: string) => { if (e.style.transform !== v) e.style.transform = v; };
/** The canvas called `c`, `k` canvas pixels to each pixel of the page. Zero follows the screen. */
function paper(el: HTMLElement, c: string, w: number, h: number, k = 0) {
  const e = el.querySelector<HTMLCanvasElement>('.' + c)!, s = k || Math.max(1, devicePixelRatio || 1); e.width = Math.round(w * s); e.height = Math.round(h * s); const g = e.getContext('2d')!; if (!k) g.scale(s, s); return g;
}
/** Loudness per band, rising at once and falling slowly. */
function meter(a: Audio, n: number, drop = 5) { const now = new Float32Array(n), v = new Float32Array(n); return (dt: number, on: boolean) => { a.bands(now, 1); const k = Math.exp(-dt * drop); for (let i = 0; i < n; i++) v[i] = Math.max(on ? now[i] : 0, v[i] * k); return v; }; }

// Towers climb out of the plinth, one for each part of the sound, with sparks of light looping over them.
const startup: Stage = {
  view: <><div class="city">{Array.from({ length: 11 }, (_, i) => <u key={i} class="tower" style={{ left: 53 + i * 25.4 + 'px', zIndex: i % 2, filter: i % 2 ? undefined : 'brightness(.62)' }} />)}</div><div class="head"><span /></div><canvas class="sparks" /></>,
  start(el, a) {
    const g = paper(el, 'sparks', 420, 190), towers = all(el, 'tower'), up = towers.map(() => new Spring(130, 15)), bands = meter(a, 28), lit = ['#8fc4ff', '#ff8fa6', '#8dffc4', '#ffdd8a']; let t = 0, flash = 0; const past: [number, number][][] = lit.map(() => []);
    return (dt, on, beat) => {
      t += dt * (on ? .7 + a.mid * 1.5 : .35); flash = beat ? 1 : flash * Math.exp(-dt * 5); const v = bands(dt, on);
      // The lowest notes are in the middle.
      towers.forEach((e, i) => { const m = Math.abs(i - 5), b = v[1 + m * 4 + (i > 5 ? 1 : 0)]; move(e, `translateY(${(112 - clamp(up[i].to(on ? 24 + b * b * 150 - m * 3 : 38 - m * 3 + 6 * Math.sin(t * 2 + i), dt), 4, 92)).toFixed(1)}px)`); });
      g.clearRect(0, 0, 420, 190); g.lineCap = 'round';
      past.forEach((p, i) => {
        const w = t * (.9 + i * .13) + i * 1.7; p.push([210 + 165 * Math.sin(w), 68 + 34 * Math.sin(w * 2.1 + i) - i * 3]); if (p.length > 26) p.shift(); g.strokeStyle = g.fillStyle = lit[i];
        for (let k = 1; k < p.length; k++) { g.globalAlpha = (k / p.length) ** 2 * .8; g.lineWidth = .4 + 2.4 * k / p.length; g.beginPath(); g.moveTo(...p[k - 1]); g.lineTo(...p[k]); g.stroke(); }
        const [x, y] = p[p.length - 1], r = 9 + flash * 9, glow = g.createRadialGradient(x, y, 0, x, y, r); glow.addColorStop(0, '#fff'); glow.addColorStop(.25, lit[i]); glow.addColorStop(1, lit[i] + '00'); g.globalAlpha = 1; g.fillStyle = glow; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      });
    };
  },
};

// A pufferfish that swells with the bass, on a reef with weed, passing fish and bubbles.
const aquarium: Stage = {
  view: <><div class="shoal"><u class="fish" /><u class="fish" /><u class="fish" /></div><u class="weed" /><u class="reef" /><canvas class="bubbles" /><div class="head puff"><u class="finl" /><u class="finr" /><span /><i class="pup l" /><i class="pup r" /></div></>,
  start(el, a) {
    const g = paper(el, 'bubbles', 420, 190), puff = el.querySelector<HTMLElement>('.puff')!, fl = all(el, 'finl')[0], fr = all(el, 'finr')[0], weed = all(el, 'weed')[0], size = new Spring(150, 11); let t = 0, blink = 3, big = 0;
    const fish = all(el, 'fish').map((e, i) => ({ e, x: some(0, 420), way: i % 2 ? -1 : 1, y: 28 + i * 27, s: [.62, .46, .54][i], v: 22 + i * 9 })), air: { x: number; y: number; r: number; w: number }[] = [];
    const blow = (x: number, y: number, r: number) => { if (air.length < 40) air.push({ x, y, r, w: some(0, TAU) }); };
    return (dt, on, beat) => {
      t += dt; big = beat ? .12 : big - dt; const s = .84 + size.to((on ? a.bass * .13 : .02 * Math.sin(t * 1.3)) + (big > 0 ? .15 : 0), dt), flap = Math.sin(t * (on ? 9 : 3)) * (on ? 15 : 8);
      move(puff, `translateY(${(Math.sin(t * 1.6) * 3).toFixed(1)}px) rotate(${(Math.sin(t * .9) * 3).toFixed(1)}deg) scale(${s.toFixed(3)})`); move(fl, `rotate(${flap.toFixed(1)}deg)`); move(fr, `rotate(${(-flap).toFixed(1)}deg)`); move(weed, `skewX(${(Math.sin(t * .8) * 5 + (on ? a.mid * 4 * Math.sin(t * 3.1) : 0)).toFixed(1)}deg)`);
      blink -= dt; if (blink < -.13) blink = some(2, 6); el.style.setProperty('--lid', blink < 0 ? '.12' : '1');
      for (const f of fish) { f.x += f.way * f.v * dt * (on ? 1 + a.treb * 2 : .6); if (f.x > 430 || f.x < -60) { f.x = clamp(f.x, -55, 425); f.way = -f.way; f.y = some(18, 88); } f.e.style.opacity = clamp(Math.min(f.x + 45, 408 - f.x) / 40).toFixed(2); move(f.e, `translate(${f.x.toFixed(1)}px,${(f.y + Math.sin(t * 2 + f.v) * 3).toFixed(1)}px) scale(${f.way * f.s},${f.s}) skewY(${(Math.sin(t * 14 + f.v) * 3).toFixed(1)}deg)`); }
      if (beat) for (let i = 0; i < 3; i++) blow(210 + some(-6, 6), 100, some(1.6, 4)); else if (Math.random() < dt * 1.4) blow(some(30, 390), 124, some(1, 3));
      g.clearRect(0, 0, 420, 190); for (let i = air.length; i--;) { const b = air[i]; b.y -= dt * (22 + b.r * 9); b.x += Math.sin(t * 3 + b.w) * dt * 14 + (b.x - 210) * dt * .25; if (b.y < 24) { air.splice(i, 1); continue; }
        g.globalAlpha = clamp((b.y - 24) / 14) * .9; g.lineWidth = .9; g.strokeStyle = '#dffbff'; g.fillStyle = '#9fe9ff30'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x - b.r * .35, b.y - b.r * .35, b.r * .24, 0, TAU); g.fill(); }
    };
  },
};

// The sign spells out the song in lights while its bulbs chase and two critters bop.
const arcade: Stage = {
  view: <><u class="crit a" /><u class="crit b" /><canvas class="sign" /><div class="head"><span /></div><canvas class="bulbs" /></>,
  start(el, a) {
    const W = 113, H = 20, g = paper(el, 'sign', W, H, 1), b = paper(el, 'bulbs', 420, 190), one = all(el, 'a')[0], two = all(el, 'b')[0], hop = new Spring(260, 14), bands = meter(a, 38, 7), ink = document.createElement('canvas'), k = ink.getContext('2d', { willReadFrequently: true })!; let said = '', dots = new Uint8ClampedArray(0), wide = 1, x = W, step = 0, next = 0, t = 0, up = 0, flash = 0; const out = g.createImageData(W, H);
    const spots: [number, number][] = []; for (let i = 0; i < 26; i++) spots.push([91 + 9.52 * i, 60.5]); for (let i = 1; i < 5; i++) spots.push([329, 60.5 + 10.2 * i]); for (let i = 25; i >= 0; i--) spots.push([91 + 9.52 * i, 111.5]); for (let i = 4; i; i--) spots.push([91, 60.5 + 10.2 * i]);
    const spell = (s: string) => { said = s; const font = '700 13px "Archivo Variable",sans-serif'; k.font = font; wide = Math.max(1, Math.ceil(k.measureText(s).width) + 2); ink.width = wide; ink.height = H; k.font = font; k.textBaseline = 'middle'; k.fillStyle = '#fff'; k.fillText(s, 1, 8); dots = k.getImageData(0, 0, wide, H).data; x = W; };
    return (dt, on, beat) => {
      t += dt; const c = current.value, s = on && c ? c.title + (c.artist ? '  ★  ' + c.artist : '') : 'INSERT COIN'; if (s !== said) spell(s); const v = bands(dt, on); flash = beat ? 1 : flash * Math.exp(-dt * 6);
      if (on) { x -= dt * 34; if (x < -wide - 10) x = W; } else x = (W - wide) / 2; const dark = !on && t % 1.6 > 1, x0 = Math.round(x);
      for (let px = 0; px < W; px++) { const bar = Math.round(v[Math.floor(Math.abs(px - 56) / 1.5)] ** 2 * 11); for (let py = 0; py < H; py++) { const o = (py * W + px) * 4, q = px - x0, lit = !dark && q >= 0 && q < wide && dots[(py * wide + q) * 4 + 3] > 105, under = H - py <= bar;
        const p = lit ? [255, 214 - py * 5, 60 + flash * 150] : under ? [150 - py * 4, 20 + py * 3, 120 + py * 5] : [20, 9, 34]; out.data[o] = p[0]; out.data[o + 1] = p[1]; out.data[o + 2] = p[2]; out.data[o + 3] = 255; } }
      g.putImageData(out, 0, 0);
      if (beat || t > next) { next = t + (on ? .5 : .9); step++; one.style.opacity = step % 2 ? '1' : '0'; two.style.opacity = step % 2 ? '0' : '1'; if (beat) up = .1;
        b.clearRect(0, 0, 420, 190); b.fillStyle = '#1c0f22c8'; spots.forEach(([X, Y], i) => { if ((i + step) % 3) return; b.beginPath(); b.arc(X, Y, 3.3, 0, TAU); b.fill(); }); }
      const y = `translateY(${(-hop.to((up -= dt) > 0 ? 17 : 0, dt)).toFixed(1)}px)`; move(one, y); move(two, y);
    };
  },
};

// The helmet nods, and its visor is a wall of lights with something to say.
const FACES = ['..###....###..|..###....###..|..............|..............', '..#......#....|...#......#...|..#......#....|..............', '..##.....##...|.####...####..|..##.....##...|..............', '.#.#.....#.#..|.###.....###..|..#.......#...|..............', '...#......#...|..#.#....#.#..|..............|..............'].map(f => f.split('|'));
const helmet: Stage = {
  view: <><u class="suit" /><div class="head helm"><canvas class="visor" /><span /></div></>,
  start(el, a) {
    const W = 29, H = 10, g = paper(el, 'visor', 87, 30), head = el.querySelector<HTMLElement>('.helm')!, nod = new Spring(150, 12), tilt = new Spring(40, 7), bands = meter(a, 20, 6); let t = 0, count = 0, dip = 0, side = 1, face = 0, show = 0, shut = 3;
    return (dt, on, beat) => {
      t += dt; if (beat) { dip = .11; if (++count % 4 === 0) side = -side; if (count % 20 === 0) { show = 2.6; face = 1 + Math.floor(Math.random() * (FACES.length - 1)); } } show -= dt; shut -= dt; if (shut < -.14) shut = some(2, 5);
      move(head, `translateY(${nod.to((dip -= dt) > 0 ? 8 : 0, dt).toFixed(1)}px) rotate(${tilt.to(on ? side * 3.5 : Math.sin(t * .6) * 1.5, dt).toFixed(2)}deg)`);
      const v = bands(dt, on), talk = on && show <= 0, f = FACES[on ? face : 0]; g.fillStyle = '#060507'; g.fillRect(0, 0, 87, 30);
      for (let x = 0; x < W; x++) { const m = Math.abs(x - 14), h = v[m] ** 2 * 6.2; for (let y = 0; y < H; y++) {
        let lit = 0; if (talk) lit = clamp(h - Math.abs(y - 4.5) + .4); else { const c = f[Math.floor((y - 1) / 2)]?.[Math.floor((x - .5) / 2)]; lit = c === '#' && shut > 0 ? 1 : 0; }
        g.fillStyle = lit > .05 ? `hsl(${talk ? (x * 11 + t * 40) % 360 : 200 + 150 * Number(on)} 100% ${(18 + 44 * lit).toFixed(0)}%)` : '#1b1719'; g.fillRect(x * 3 + .4, y * 3 + .4, 2.2, 2.2); } }
    };
  },
};

// An old set that picks up something other than the program.
const haunted: Stage = {
  view: <><i class="cast" /><u class="ears" /><div class="head set"><canvas class="tube" /><span /></div></>,
  start(el, a) {
    const W = 94, H = 63, g = paper(el, 'tube', W, H, 1), out = g.createImageData(W, H), px = new Uint32Array(out.data.buffer), ears = all(el, 'ears')[0], set = el.querySelector<HTMLElement>('.set')!, jolt = new Spring(500, 16), rod = new Spring(300, 7); let t = 0, wait = 0, there = 0, want = 0, hold = 3, roll = 0, slip = 0, seed = 7, jaw = 0, kick = 0;
    return (dt, on, beat) => {
      t += dt; hold -= dt; if (hold < 0) { want = want ? 0 : 1; hold = want ? some(2.5, 6) : some(2, 5); } there += ((on ? want : .45) - there) * (1 - Math.exp(-dt * 2.5)); if (beat) { kick = .06; slip = some(-7, 7); if (Math.random() < .2) roll = 1; } slip *= Math.exp(-dt * 7); roll = Math.max(0, roll - dt * 2.2); jaw += ((on ? clamp(a.voice * 1.6 - .5) : .1) - jaw) * (1 - Math.exp(-dt * 16));
      const j = jolt.to((kick -= dt) > 0 ? 2.4 : 0, dt); move(set, `translateY(${(-j * 1.5).toFixed(1)}px) rotate(${(j * (slip > 0 ? .8 : -.8)).toFixed(2)}deg)`); move(ears, `translateY(${(-j * 1.5).toFixed(1)}px) rotate(${(rod.to(on ? (a.treb - .3) * 7 * Math.sin(t * 23) : 0, dt)).toFixed(1)}deg)`);
      el.style.setProperty('--lit', (on ? .45 + a.mid * .5 + Math.random() * .12 : .3 + .05 * Math.sin(t * 2)).toFixed(2));
      if ((wait -= dt) > 0) return; wait = 1 / 26; const snow = on ? 46 + a.treb * 120 : 26, sway = Math.sin(t * .7) * 5, blinked = t % 4.3 < .16;
      for (let y = 0; y < H; y++) { const Y = (y + Math.floor(roll * H)) % H, tear = Y > 40 && Y < 47 ? slip * 1.6 : slip * .25, bar = Math.exp(-(((Y - t * 17 % 90 + 14) / 7) ** 2)) * 34, line = y % 2 ? .78 : 1; for (let x = 0; x < W; x++) {
        seed = Math.imul(seed, 1103515245) + 12345 | 0; const n = (seed >> 16 & 255) / 255, X = x - 47 - sway - tear, V = Y - 31;
        // A long pale face: a lit oval with hollows for the eyes and a mouth that drops open with the singing.
        const face = clamp(1.25 - (X / 21) ** 2 - (V / (V > 0 ? 31 : 25)) ** 2), eye = clamp(1.6 - (((Math.abs(X) - 9) / 5.6) ** 2 + ((V + 5) / (blinked ? 1 : 7)) ** 2)), mouth = clamp(1.6 - (X / (5.5 - jaw)) ** 2 - ((V - 14 - jaw * 3) / (1.6 + jaw * 9)) ** 2), spark = Math.abs(Math.abs(X) - 9) < 1.2 && Math.abs(V + 5) < 1.2 && !blinked ? 190 : 0;
        const k = clamp((n * snow + bar + there * (face * 165 * (1 - .96 * Math.max(eye, mouth)) + spark) + 10) * line * (1 - .5 * ((x - 47) / 47) ** 4 - .5 * ((y - 31) / 31) ** 4), 0, 255); px[y * W + x] = 0xff000000 | (Math.min(255, k * 1.02 + 6) << 16) | (Math.min(255, k * 1.06 + 5) << 8) | k * .86; } }
      g.putImageData(out, 0, 0);
    };
  },
};

// Three lamps: bass in the middle, voices on the left, cymbals on the right.
const lava: Stage = {
  view: <><i class="cast" /><canvas class="wax" /><div class="head"><span /></div></>,
  start(el, a) {
    const K = 2, g = paper(el, 'wax', 420, 190, K), prof = [[2.1, 3.6], [2.12, 4.2], [1.98, 5.4], [1.7, 7.4], [1.32, 9.6], [1.24, 10.25]];
    const lamps = [{ x: 0, s: 1, wax: [255, 74, 22], oil: [255, 176, 40] }, { x: -9.4, s: .74, wax: [255, 52, 128], oil: [150, 40, 190] }, { x: 9.4, s: .74, wax: [255, 214, 70], oil: [20, 150, 130] }].map((l, i) => {
      const w = Math.ceil(4.4 * l.s * 10 * K), h = Math.ceil(6.8 * l.s * 10 * K), c = document.createElement('canvas'); c.width = w; c.height = h; const o = c.getContext('2d')!, img = o.createImageData(w, h);
      return { ...l, w, h, c, o, img, heat: 0, blobs: Array.from({ length: 6 }, (_, k) => ({ p: k * 1.9 + i, v: .28 + .09 * (k * 7 % 4), r: .30 + .055 * (k * 5 % 4), d: k * 2.3 })) };
    });
    const width = (h: number) => { for (let i = 1; i < prof.length; i++) if (h <= prof[i][1]) { const [r0, h0] = prof[i - 1], [r1, h1] = prof[i]; return r0 + (r1 - r0) * (h - h0) / (h1 - h0); } return 1.24; };
    let t = 0, wait = 0, gone = 0, push = 0;
    return (dt, on, beat) => {
      push = beat ? 1 : push * Math.exp(-dt * 3); gone += dt; if ((wait -= dt) > 0) return; wait = 1 / 32; const d = gone; gone = 0; t += d; g.clearRect(0, 0, 420 * K, 190 * K);
      const level = on ? [a.bass, clamp(a.voice * 1.3 - .2), a.treb * 1.4] : [.1, .1, .1]; el.style.setProperty('--lit', (.35 + level[0] * .6).toFixed(2));
      lamps.forEach((l, i) => {
        l.heat += (level[i] - l.heat) * (1 - Math.exp(-d * 6)); const { w, h, img } = l, px = img.data, u = 1 / (10 * K * l.s), B = l.blobs.map(b => { b.p += d * b.v * (.5 + l.heat * 3.2 + (i ? 0 : push)); const f = .5 - .5 * Math.cos(b.p), y = 3.5 + 6.6 * f; return { y, x: Math.sin(b.p * .7 + b.d) * (width(y) - .75) * .8, r: (b.r + l.heat * .24) * (1.25 - .45 * f), k: 1 + .5 * Math.sin(b.p) ** 2 }; });
        for (let y = 0; y < h; y++) { const H = 3.6 + (h - y) * u, half = width(H), up = (h - y) / h; for (let x = 0; x < w; x++) { const X = (x - w / 2) * u, o = (y * w + x) * 4, edge = Math.abs(X) / half; if (edge > 1.08) { px[o + 3] = 0; continue; }
          let f = .18 / Math.max(.05, H - 3.15) ** 2 + .05 / Math.max(.04, 10.65 - H) ** 2, gy = 0; for (const b of B) { const dx = X - b.x, dy = (H - b.y) / b.k, q = b.r * b.r / (dx * dx + dy * dy + .002); f += q; gy += q * dy; }
          // Lit from the bulb below: hot at the foot of the lamp, dimmer near the cap.
          const m = clamp((f - .92) * 9), glow = (1.12 - up * .62) * (.62 + l.heat * .75), under = clamp(.86 - gy / f * .55, .5, 1.3), oil = glow * (.62 + .2 * f), shade = 1 - .55 * edge ** 4, shine = Math.exp(-(((X / half + .55) / .11) ** 2)) * .34;
          for (let k = 0; k < 3; k++) px[o + k] = Math.min(255, ((l.oil[k] * oil * (1 - m) + (l.wax[k] * under * (.55 + glow * .55) + 26 * under) * m) * shade) + 255 * shine); px[o + 3] = 255; } }
        l.o.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(l.c, (210 + l.x * 10) * K - w / 2, (112 + 29 - 36 * l.s) * K - h);
      });
    };
  },
};

export const stages: Partial<Record<Scene, Stage>> = { startup, aquarium, arcade, helmet, haunted, lava };
