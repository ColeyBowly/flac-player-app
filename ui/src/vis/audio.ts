import { FRAMES, live } from '../bridge';

const N = FRAMES, HALF = N / 2;
const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const cosT = new Float32Array(HALF).map((_, i) => Math.cos((2 * Math.PI * i) / N));
const sinT = new Float32Array(HALF).map((_, i) => Math.sin((2 * Math.PI * i) / N));
const rev = new Uint16Array(N); for (let i = 0, b = Math.log2(N); i < N; i++) { let r = 0; for (let j = 0; j < b; j++) r |= ((i >> j) & 1) << (b - 1 - j); rev[i] = r; }

/** One frame of what is being heard right now. */
export class Audio {
  L = new Float32Array(N); R = new Float32Array(N); mono = new Float32Array(N);
  mag = new Float32Array(HALF);      // 1.0 = full-scale sine
  rate = 44100;
  rmsL = 0; rmsR = 0; peakL = 0; peakR = 0;
  bass = 0; mid = 0; treb = 0;       // 0..~1, smoothed
  beat = 0;                          // jumps to 1 on an onset, then decays
  voice = 0;                         // level of what sits in the middle of the mix, in the range of a voice
  beats = 0;                         // how many onsets so far
  lift = 1;                          // slow automatic gain, so quiet passages still fill waveform views
  time = 0;                          // advances with the music's energy
  private re = new Float32Array(N); private im = new Float32Array(N);
  private slow = 0; private armed = true; private since = 1;

  update(dt: number, gain: number) {
    const s = live.read(); this.rate = live.rate;
    const { L, R, mono, re, im, mag } = this;
    let sl = 0, sr = 0, pl = 0, pr = 0;
    const from = N - Math.min(N, Math.round(this.rate * 0.03));
    for (let i = 0; i < N; i++) {
      const l = s ? s[i * 2] : 0, r = s ? s[i * 2 + 1] : 0;
      L[i] = l; R[i] = r; mono[i] = (l + r) * 0.5;
      if (i >= from) { sl += l * l; sr += r * r; pl = Math.max(pl, Math.abs(l)); pr = Math.max(pr, Math.abs(r)); }
      re[rev[i]] = l * win[i]; im[rev[i]] = r * win[i]; // both channels in one transform, taken apart below
    }
    this.rmsL = Math.sqrt(sl / (N - from)); this.rmsR = Math.sqrt(sr / (N - from)); this.peakL = pl; this.peakR = pr;
    const pk = Math.max(pl, pr);
    if (pk > 0.004) { const want = Math.min(5, 0.8 / pk); this.lift += (want - this.lift) * (1 - Math.exp(-dt * (want < this.lift ? 6 : 0.4))); }
    for (let len = 2; len <= N; len <<= 1) {
      const h = len >> 1, step = N / len;
      for (let i = 0; i < N; i += len) for (let j = 0, k = 0; j < h; j++, k += step) {
        const a = i + j, b = a + h, xr = re[b] * cosT[k] + im[b] * sinT[k], xi = im[b] * cosT[k] - re[b] * sinT[k];
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
    const v0 = Math.floor(250 * N / this.rate), v1 = Math.ceil(3500 * N / this.rate); let mid = 0; mag[0] = 0;
    for (let i = 1; i < HALF; i++) {
      const j = N - i, lr = re[i] + re[j], li = im[i] - im[j], rr = im[i] + im[j], ri = re[j] - re[i], m = Math.hypot(lr + rr, li + ri); // four times the middle
      mag[i] = m / N; if (i >= v0 && i < v1) { const w = Math.max(0, 1 - 2 * Math.hypot(lr - rr, li - ri) / (m + 1e-9)) * m / N; mid += w * w; }
    }
    this.voice = shape(Math.sqrt(mid / Math.max(1, v1 - v0)), 935);
    const ease = 1 - Math.exp(-dt * 12);
    this.bass += (this.level(30, 160) * gain - this.bass) * ease;
    this.mid += (this.level(300, 2500) * gain - this.mid) * ease;
    this.treb += (this.level(4000, 12000) * gain - this.treb) * ease;
    // A beat is the low end jumping above its own last quarter second. Timed in seconds, so it works the same at any frame rate.
    const n = Math.min(N >> 1, Math.round(this.rate * 0.045)), a = 1 - Math.exp(-880 / this.rate); let y = 0, z = 0, e = 0;
    for (let i = N - n * 2; i < N; i++) { y += (mono[i] - y) * a; z += (y - z) * a; if (i >= N - n) e += z * z; }
    e = Math.sqrt(e / n); this.since += dt;
    const hit = e > this.slow * 1.32 && e * this.lift > 0.03 && this.armed && this.since > 0.2;
    if (hit) { this.beat = 1; this.beats++; this.since = 0; this.armed = false; } else this.beat *= Math.exp(-dt * 5);
    if (e < this.slow * 1.05) this.armed = true;
    this.slow += (e - this.slow) * (1 - Math.exp(-dt / 0.25));
    this.time += dt * (0.12 + this.mid * 0.6 + this.bass * 0.9);
  }

  /** Average level of a frequency range, 0..1 over a 60 dB window with a gentle treble tilt. */
  level(f0: number, f1: number) {
    const k = N / this.rate, a = Math.max(1, Math.floor(f0 * k)), b = Math.min(HALF - 1, Math.ceil(f1 * k));
    if (a >= HALF) return 0;
    let e = 0; for (let i = a; i <= b; i++) e += this.mag[i] ** 2;
    return shape(Math.sqrt(e / Math.max(1, b - a + 1)), Math.sqrt(f0 * f1));
  }

  /** Fills `out` with log-spaced bands from 30 Hz to 18 kHz, 0..1. */
  bands(out: Float32Array, gain: number) {
    const n = out.length, k = N / this.rate, top = Math.min(18000, this.rate / 2.05), ratio = top / 30;
    for (let i = 0; i < n; i++) {
      const f0 = 30 * ratio ** (i / n), f1 = 30 * ratio ** ((i + 1) / n), a = f0 * k, b = f1 * k;
      let m = 0;
      if (b - a < 1.5) { const c = (a + b) / 2, j = Math.floor(c), u = c - j; m = this.mag[j] * (1 - u) + (this.mag[j + 1] ?? 0) * u; }
      else for (let j = Math.floor(a); j < b && j < HALF; j++) m = Math.max(m, this.mag[j]);
      out[i] = Math.min(1.05, shape(m, (f0 + f1) / 2) * gain);
    }
  }
}
const shape = (m: number, f: number) => Math.max(0, (20 * Math.log10(m + 1e-9) + 66 + 3 * Math.log2(Math.max(f, 30) / 250)) / 66);
