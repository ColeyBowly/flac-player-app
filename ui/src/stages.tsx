import type { JSX } from 'preact';
import type { Audio } from './vis/audio';
import { live } from './bridge';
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

function lamp(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, power: number) {
  const light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, color); light.addColorStop(1, color + '00');
  g.fillStyle = light; g.globalAlpha = clamp(power); g.fillRect(x - r, y - r, 2 * r, 2 * r); g.globalAlpha = 1;
}
function needle(g: CanvasRenderingContext2D, x: number, y: number, length: number, angle: number) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.fillStyle = '#be2813'; g.beginPath(); g.moveTo(-1.8, 2); g.lineTo(0, -length); g.lineTo(1.8, 2); g.fill();
  g.fillStyle = '#241910'; g.beginPath(); g.arc(0, 0, 3, 0, TAU); g.fill(); g.restore();
}

const cassette: Stage = {
  view: <><div class="head"><span /></div><canvas class="live-art" /><u class="hub" /><u class="hub" /></>,
  start(el, a) {
    const g = paper(el, 'live-art', 420, 190), hubs = all(el, 'hub'), rot = [0, 0], vu = [new Spring(390, 25), new Spring(390, 25)];
    return (dt, on) => {
      if (!on && dt) return;
      const at = live.duration ? clamp(live.position / live.duration) : .5;
      g.clearRect(0, 0, 420, 190);
      hubs.forEach((hub, i) => {
        // Tape area is proportional to playing time. Both reels feed the same length each second.
        const s = i ? 1 : -1, r = Math.sqrt(196 + 420 * (i ? at : 1 - at)), x = 210 + s * 44;
        rot[i] += dt * 32 / r;
        move(hub, `translate(${s * 44}px,-22px) rotate(${rot[i].toFixed(3)}rad)`);
        g.fillStyle = '#241612'; g.beginPath(); g.arc(x, 90, r, 0, TAU); g.fill();
        g.strokeStyle = '#694332'; g.lineWidth = .75;
        for (let j = r - 1; j > 13; j -= 2.2) { g.beginPath(); g.arc(x, 90, j, 0, TAU); g.stroke(); }
        const rms = i ? a.rmsR : a.rmsL, level = clamp(.97 + .32 * Math.log10(rms * a.lift + .001));
        needle(g, 210 + s * 138, 101, 35, vu[i].to(level, dt) * 1.72 - .86);
      });
    };
  }
};

const pinball: Stage = {
  view: <><div class="head"><span /></div><u class="batl" /><u class="batr" /><canvas class="live-art" /><u class="marble" /></>,
  start(el, a) {
    const g = paper(el, 'live-art', 420, 190), ball = all(el, 'marble')[0], left = all(el, 'batl')[0], right = all(el, 'batr')[0];
    const bump = [[-57, 89, 0], [0, 65, 0], [57, 89, 0]], l = new Spring(920, 32), r = new Spring(920, 32);
    let x = -15, y = 114, vx = 123, vy = -96, kick = 0, side = 1;
    return (dt, on, beat) => {
      if (!on && dt) return;
      if (beat) { side = x < 0 ? -1 : 1; kick = .09; bump[side + 1][2] = 1; }
      kick -= dt;
      move(left, `rotate(${-l.to(kick > 0 && side < 0 ? 38 : 0, dt).toFixed(1)}deg)`);
      move(right, `rotate(${r.to(kick > 0 && side > 0 ? 38 : 0, dt).toFixed(1)}deg)`);
      for (let n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; n--;) {
        vy += 160 * h; x += vx * h; y += vy * h;
        if (Math.abs(x) > 119) { x = Math.sign(x) * 119; vx *= -1; }
        if (y < 62) { y = 62; vy = Math.abs(vy); }
        const floor = 139 - Math.min(1, Math.abs(x) / 58) * 22;
        if (y > floor) { y = floor; vy = -122 - 61 * clamp(a.bass); vx = -Math.sign(x || 1) * (84 + 65 * clamp(a.mid)); }
        for (const b of bump) {
          const dx = x - b[0], dy = y - b[1], d = Math.hypot(dx, dy), dot = (dx * vx + dy * vy) / d;
          if (d < 28 && dot < 0) { vx -= 2 * dot * dx / d; vy -= 2 * dot * dy / d; b[2] = 1; }
        }
      }
      move(ball, `translate(${x.toFixed(1)}px,${(y - 112).toFixed(1)}px)`);
      g.clearRect(0, 0, 420, 190);
      for (const b of bump) lamp(g, 210 + b[0], b[1], 29, '#fffad2', (b[2] *= Math.exp(-dt * 8)) + .16 * a.treb);
    };
  }
};

const submarine: Stage = {
  view: <><div class="head"><span /></div><u class="scope" /><canvas class="live-art" /></>,
  start(el, a) {
    const g = paper(el, 'live-art', 420, 190), scope = all(el, 'scope')[0], pressure = new Spring(108, 13), depth = new Spring(42, 9);
    let t = 0;
    return (dt, on) => {
      if (!on && dt) return;
      t += dt * (.64 + .72 * a.mid); g.clearRect(0, 0, 420, 190);
      const turn = 1.45 - 1.52 * Math.cos(t);
      move(scope, `rotateY(${turn.toFixed(3)}rad)`);
      const facing = Math.sin(turn) ** 4;
      g.save(); g.translate(210 + Math.cos(turn) * 23, 36.5); g.scale(facing || .001, 1); g.globalAlpha = clamp(facing * 4);
      for (const [r, color] of [[12, '#5b3f11'], [11, '#fcd586'], [9, '#064849'], [7, '#59ffdc']] as const) {
        g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
      }
      g.restore();
      needle(g, 138.6, 107, 15, depth.to(clamp(a.bass), dt) * 4.46 - 2.23);
      needle(g, 281.4, 107, 15, pressure.to(clamp(a.treb + a.beat * .26), dt) * 4.46 - 2.23);
      g.save(); g.beginPath(); g.arc(210, 107, 27, 0, TAU); g.clip();
      lamp(g, 210, 118, 34, '#00f9cc', .29 + .35 * a.bass);
      for (let i = 0; i < 10; i++) {
        const y = 139 - (t * (14 + i * 2) + i * 23) % 64, x = 210 + Math.sin(i * 42) * 17 + 3 * Math.sin(t * 3 + i), r = 1 + i % 4;
        g.strokeStyle = '#90f7ff99'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
        g.fillStyle = '#fff'; g.fillRect(x - r * .56, y - r * .7, 1.5, 1.5);
      }
      g.restore();
    };
  }
};

const jukebox: Stage = {
  view: <><div class="head"><span /></div><u class="platter" /><canvas class="live-art" /><u class="hand" /></>,
  start(el, a) {
    const g = paper(el, 'live-art', 420, 190), disc = all(el, 'platter')[0], hand = all(el, 'hand')[0];
    let last = '', change = 2, t = 0, spin = 0;
    return (dt, on) => {
      if (!on && dt) return;
      const c = current.value, id = c ? c.id + c.title + c.artist : '';
      if (last && id && last !== id) change = 0;
      if (id) last = id;
      t += dt * (1 + a.mid); change += dt;
      // Reach, lift the old record out, lower its replacement, then let go.
      const reach = clamp(Math.min(change, 1.6 - change) * 2.8), lift = clamp(1 - Math.abs(change - .8) * 2.5);
      spin += dt * (1 - reach) * 2.45;
      move(hand, `translate(${(113 - 92 * reach).toFixed(1)}px,${(-55 - 36 * lift + 3 * Math.sin(t)).toFixed(1)}px) rotate(-15deg)`);
      hand.style.opacity = String(.78 + reach * .22);
      move(disc, `translateY(${(-36 * lift).toFixed(1)}px) scale(${(1 - .5 * lift).toFixed(2)}) rotate(${spin.toFixed(3)}rad)`);
      disc.style.opacity = String(clamp((1 - lift) * 3));
      g.clearRect(0, 0, 420, 190);
      for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
        const x = 210 + s * (84.9 + 19.2 * j), h = 53 - j * 17;
        lamp(g, x, 104 + j * 8, h * .64, j % 2 ? '#ba6aff' : '#66ffde', .21 + .49 * (j % 2 ? a.treb : a.bass));
        if (j === 3) continue;
        for (let k = 0; k < 3; k++) {
          const y = 134 - (t * (7 + k * 3) + 18 * k + 9 * j) % h;
          g.strokeStyle = '#1937578c'; g.fillStyle = '#ffffffa6'; g.beginPath(); g.arc(x + Math.sin(y * .27), y, 1.3 + k * .32, 0, TAU); g.stroke(); g.fill();
        }
      }
    };
  }
};

const neon: Stage = {
  view: <><div class="head"><span /></div><div class="railway"><u class="train" /></div><canvas class="live-art" /></>,
  start(el, a) {
    const g = paper(el, 'live-art', 420, 190), train = all(el, 'train')[0];
    const rain = Array.from({ length: 66 }, () => [some(8, 415), some(21, 146), some(87, 170)]);
    let x = -81, t = 0, flash = 0;
    return (dt, on, beat) => {
      if (!on && dt) return;
      t += dt; x += dt * (94 + 31 * a.bass); if (x > 514) x = -259;
      move(train, `translateX(${x.toFixed(1)}px)`);
      g.clearRect(0, 0, 420, 190);
      flash = beat ? 1 : flash * Math.exp(-dt * 6);
      lamp(g, 104, 81, 42, '#ff2b85', .22 + .46 * flash);
      lamp(g, 316, 86, 45, '#24f9ff', .12 + a.treb * (.38 + Math.sin(t * 14) * .19));
      if (x < 151) lamp(g, 258 + x, 117, 15, '#ffeac7', .66);
      g.beginPath(); g.strokeStyle = '#abdcff82'; g.lineWidth = .86;
      for (const d of rain) {
        d[1] += dt * d[2]; if (d[1] > 146) { d[1] = 22; d[0] = some(23, 409); }
        const x = d[0] - d[1] * .128;
        g.moveTo(x, d[1]); g.lineTo(x - 1, d[1] + d[2] * .051);
      }
      g.stroke();
    };
  }
};

const wizard: Stage = {
  view: <><div class="head"><span /></div><u class="owl" /><canvas class="live-art" /><u class="quill" /></>,
  start(el, a) {
    const g = paper(el, 'live-art', 420, 190), owl = all(el, 'owl')[0], quill = all(el, 'quill')[0], nod = new Spring(147, 13), read = meter(a, 48, 8);
    let t = 0, kick = 0;
    return (dt, on, beat) => {
      if (!on && dt) return;
      t += dt * (.78 + a.mid * .52); kick = beat ? 1 : kick * Math.exp(-dt * 9);
      move(owl, `rotate(${nod.to(2 * Math.sin(t * 1.6) + 5 * kick, dt).toFixed(1)}deg) scaleY(${(1 + .019 * Math.sin(t * 2.1)).toFixed(3)})`);
      g.clearRect(0, 0, 420, 190);
      const pen = t * 15 % 56, nib = (i: number) => 120 + 1.6 * Math.sin(i * 2) - 2 * Math.cos(i * .83);
      move(quill, `translate(${(pen - 16).toFixed(1)}px,${(nib(pen) - 120).toFixed(1)}px) rotate(${(5 * Math.sin(pen * 1.64)).toFixed(1)}deg)`);
      g.strokeStyle = '#5a2512'; g.lineWidth = 1.06; g.beginPath();
      for (let i = 0; i < pen; i += .5) g.lineTo(284 + i, nib(i));
      g.stroke();
      for (const [x, y] of [[37, 69], [382, 84]]) {
        const h = 18 + a.treb * 8 + 1.8 * Math.sin(x + t * 13), tip = x + 3.3 * Math.sin(t * 7 + x);
        lamp(g, x, y - 9, h * 1.61, '#ff8800', .76 + a.bass * .21);
        g.fillStyle = '#ffbc35'; g.beginPath(); g.moveTo(tip, y - h); g.bezierCurveTo(x - 1, y - h * .71, x - 15, y + 3, x, y); g.bezierCurveTo(x + 11, y - 1, x + 1, y - 11, tip, y - h); g.fill();
        g.fillStyle = '#fffccb'; g.beginPath(); g.ellipse(x, y - 5, 3, 6, 0, 0, TAU); g.fill();
      }
      const v = read(dt, on);
      lamp(g, 210, 85, 42, '#62e4ff', .4 + .42 * a.bass);
      g.save(); g.translate(210, 85); g.rotate(t * .47); g.strokeStyle = '#eeffffcd'; g.lineWidth = 1.5;
      g.beginPath();
      for (let i = 0; i < 96; i++) {
        const r = 14 + 21 * v[i < 48 ? i : 95 - i], u = i * TAU / 96;
        g.lineTo(r * Math.cos(u), r * Math.sin(u));
      }
      g.closePath(); g.stroke(); g.restore();
    };
  }
};

export const stages: Partial<Record<Scene, Stage>> = { startup, aquarium, arcade, helmet, haunted, lava, cassette, pinball, submarine, jukebox, neon, wizard };
