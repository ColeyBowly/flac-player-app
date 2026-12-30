import { css, ramp, type VisDef } from './types';
import type { Palette } from '../theme';

const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { alpha: false })!;
const clear = (g: CanvasRenderingContext2D, p: Palette) => { g.globalAlpha = 1; g.fillStyle = css(p.glass); g.fillRect(0, 0, g.canvas.width, g.canvas.height); };
const dpr = () => window.devicePixelRatio || 1;

export const spectrum: VisDef = {
  id: 'spectrum', name: 'Spectrum', hint: 'Segmented bars with falling peaks', uses: ['gain', 'fall', 'bars', 'detail'],
  make(c) {
    const g = ctx2d(c); let v = new Float32Array(0), lv = v, pk = v, vel = v;
    return { frame(a, dt, p, o) {
      const n = Math.round(o.bars); if (v.length !== n) { v = new Float32Array(n); lv = new Float32Array(n); pk = new Float32Array(n); vel = new Float32Array(n); }
      a.bands(v, o.gain); clear(g, p);
      const W = c.width, H = c.height, pad = 14 * dpr(), slot = (W - pad * 2) / n, bw = Math.max(1, slot * 0.74);
      const seg = Math.max(3 * dpr(), H / (24 + o.detail * 40)), rows = Math.floor((H - pad * 2) / seg), lit = seg * 0.68;
      const drop = Math.exp(-dt * (2 + o.fall * 14)), off = css(ramp(p, 0.07));
      const cols = Array.from({ length: rows }, (_, r) => css(r / rows > 0.8 ? p.hot : p.glow, 0.72 + 0.28 * (r / rows)));
      for (let i = 0; i < n; i++) {
        lv[i] = Math.max(v[i], lv[i] * drop);
        if (lv[i] >= pk[i]) { pk[i] = lv[i]; vel[i] = -0.35; } else { vel[i] += dt * (0.5 + o.fall * 2); if (vel[i] > 0) pk[i] = Math.max(0, pk[i] - vel[i] * dt); }
        const x = pad + i * slot, on = Math.round(Math.min(1, lv[i]) * rows), pr = Math.min(rows - 1, Math.round(pk[i] * rows));
        g.fillStyle = off; for (let r = on; r < rows; r++) g.fillRect(x, H - pad - (r + 1) * seg, bw, lit);
        for (let r = 0; r < on; r++) { g.fillStyle = cols[r]; g.fillRect(x, H - pad - (r + 1) * seg, bw, lit); }
        if (pr > 0) { g.fillStyle = css(p.hot); g.fillRect(x, H - pad - (pr + 1) * seg, bw, lit); }
      }
    } };
  },
};

export const scope: VisDef = {
  id: 'scope', name: 'Oscilloscope', hint: 'The waveform, held steady, with phosphor trails', uses: ['gain', 'fall', 'detail'],
  make(c) {
    const g = ctx2d(c); let first = true;
    return { frame(a, dt, p, o) {
      const W = c.width, H = c.height; if (first) { clear(g, p); first = false; }
      g.globalAlpha = 1 - Math.exp(-dt * (4 + o.fall * 40)); g.fillStyle = css(p.glass); g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      const span = Math.min(a.mono.length / 2, Math.round(a.rate * (0.006 + (1 - o.detail) * 0.034)));
      let t = a.mono.length - span; const lo = Math.max(1, t - 1400); // lock to the steepest upward zero crossing
      let best = -1, at = t; for (let i = t; i > lo; i--) if (a.mono[i - 1] < 0 && a.mono[i] >= 0) { const s = a.mono[Math.min(a.mono.length - 1, i + 6)]; if (s > best) { best = s; at = i; } }
      t = at;
      g.lineJoin = 'round';
      const draw = (w: number, col: string) => { g.lineWidth = w * dpr(); g.strokeStyle = col; g.beginPath();
        const step = Math.max(1, span / W); for (let i = 0; i < span; i += step) { const y = H / 2 - Math.max(-1, Math.min(1, a.mono[t + (i | 0)] * o.gain * a.lift * 1.1)) * H * 0.46; i ? g.lineTo((i / span) * W, y) : g.moveTo(0, y); } g.stroke(); };
      if (!p.light) { draw(9, css(p.glow, 0.07 * p.bloom * 2)); draw(4.5, css(p.glow, 0.2 * p.bloom * 2)); }
      draw(1.8, css(p.glow));
    } };
  },
};

export const vector: VisDef = {
  id: 'vector', name: 'Stereo field', hint: 'Left against right: a vertical line is mono, a wide cloud is wide stereo', uses: ['gain', 'fall'],
  make(c) {
    const g = ctx2d(c); let first = true;
    return { frame(a, dt, p, o) {
      const W = c.width, H = c.height, r = Math.min(W, H) * 0.5; if (first) { clear(g, p); first = false; }
      g.globalAlpha = 1 - Math.exp(-dt * (3 + o.fall * 30)); g.fillStyle = css(p.glass); g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      g.strokeStyle = css(ramp(p, 0.16)); g.lineWidth = dpr(); g.beginPath();
      g.moveTo(W / 2 - r * .7, H / 2 - r * .7); g.lineTo(W / 2 + r * .7, H / 2 + r * .7); g.moveTo(W / 2 + r * .7, H / 2 - r * .7); g.lineTo(W / 2 - r * .7, H / 2 + r * .7); g.stroke();
      const n = Math.min(a.L.length, Math.round(a.rate * 0.035)), s = a.L.length - n;
      g.strokeStyle = css(p.glow, 0.5); g.lineWidth = 1.2 * dpr(); g.beginPath();
      for (let i = 0; i < n; i++) { const x = W / 2 + (a.R[s + i] - a.L[s + i]) * r * o.gain * a.lift * 0.8, y = H / 2 - (a.L[s + i] + a.R[s + i]) * r * 0.55 * o.gain * a.lift; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      if (a.beat > 0.9) { g.strokeStyle = css(p.hot, 0.6); g.stroke(); }
    } };
  },
};

export const waterfall: VisDef = {
  id: 'waterfall', name: 'Spectrogram', hint: 'Pitch up the side, time along the bottom', uses: ['gain', 'detail'],
  make(c) {
    const g = ctx2d(c); let v = new Float32Array(1), acc = 0, W = 0, H = 0, img: ImageData | null = null;
    return { frame(a, dt, p, o) {
      if (c.width !== W || c.height !== H) { W = c.width; H = c.height; clear(g, p); img = null; }
      const rows = Math.min(H, 420); if (v.length !== rows) v = new Float32Array(rows);
      acc += dt * (40 + o.detail * 200) * dpr(); const dx = Math.min(W, Math.floor(acc)); if (!dx) return; acc -= dx;
      g.drawImage(c, dx, 0, W - dx, H, 0, 0, W - dx, H);
      a.bands(v, o.gain); img ??= g.createImageData(1, H);
      for (let y = 0; y < H; y++) { const k = v[rows - 1 - Math.floor((y / H) * rows)], q = ramp(p, Math.min(1, k * k * 1.25)), j = y * 4; img.data[j] = q[0]; img.data[j + 1] = q[1]; img.data[j + 2] = q[2]; img.data[j + 3] = 255; }
      for (let x = 0; x < dx; x++) g.putImageData(img, W - dx + x, 0);
    } };
  },
};

export const meters: VisDef = {
  id: 'meters', name: 'VU meters', hint: 'A pair of needles with true 300 ms VU ballistics', uses: ['gain'],
  make(c) {
    const g = ctx2d(c), pos = [0, 0], vel = [0, 0], over = [0, 0];
    const marks = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3], at = (db: number) => (10 ** (db / 20)) / (10 ** (3 / 20));
    return { frame(a, dt, p, o) {
      clear(g, p); const W = c.width, H = c.height, d = dpr(), gap = 14 * d, stacked = W < H * 1.2;
      const w = stacked ? W - gap * 2 : (W - gap * 3) / 2, h = stacked ? (H - gap * 3) / 2 : H - gap * 2;
      [a.rmsL, a.rmsR].forEach((rms, i) => {
        // 0 VU sits at -14 dBFS RMS, a sensible reference for modern masters.
        const target = Math.min(1.08, (rms * Math.SQRT2 * o.gain) / 10 ** (-14 / 20) * at(0));
        for (let s = 0; s < 4; s++) { const k = dt / 4; vel[i] += ((target - pos[i]) * 210 - vel[i] * 23) * k; pos[i] += vel[i] * k; }
        over[i] = Math.max((i ? a.peakR : a.peakL) > 0.985 ? 1 : 0, over[i] - dt * 1.5);
        const x = gap + (stacked ? 0 : i * (w + gap)), y = gap + (stacked ? i * (h + gap) : 0);
        const grd = g.createRadialGradient(x + w / 2, y + h * 1.05, 0, x + w / 2, y + h * 1.05, Math.max(w * .62, h * 1.1));
        grd.addColorStop(0, css(ramp(p, 0.3 + p.bloom * 0.12))); grd.addColorStop(1, css(ramp(p, 0.06))); g.fillStyle = grd; g.beginPath(); g.roundRect(x, y, w, h, 6 * d); g.fill();
        const cx = x + w / 2, R = Math.min(h * 1.02, w * 0.72), cy = y + h * 0.2 + R, A = Math.min(0.82, Math.asin(Math.min(1, w * 0.42 / R)));
        const ang = (k: number) => -A + k * 2 * A - Math.PI / 2;
        g.save(); g.beginPath(); g.roundRect(x, y, w, h, 6 * d); g.clip();
        g.lineWidth = 2 * d; g.strokeStyle = css(p.glow); g.beginPath(); g.arc(cx, cy, R, ang(0), ang(at(0))); g.stroke();
        g.lineWidth = 5 * d; g.strokeStyle = css(p.hot); g.beginPath(); g.arc(cx, cy, R, ang(at(0)), ang(1)); g.stroke();
        const fs = Math.max(9 * d, h * 0.075); g.font = `600 ${fs}px "Archivo Variable"`; g.textAlign = 'center';
        for (const m of marks) { const t = ang(at(m)), cs = Math.cos(t), sn = Math.sin(t); g.strokeStyle = g.fillStyle = css(m > 0 ? p.hot : p.glow); g.lineWidth = 1.6 * d; g.beginPath(); g.moveTo(cx + cs * R, cy + sn * R); g.lineTo(cx + cs * (R + h * .05), cy + sn * (R + h * .05)); g.stroke(); if (![-2, -1, 1, 2].includes(m)) g.fillText(String(Math.abs(m)), cx + cs * (R + h * .1), cy + sn * (R + h * .1)); }
        g.fillStyle = css(p.glow); g.fillText(i ? 'Right' : 'Left', cx, y + h * 0.62);
        if (over[i] > 0) { g.fillStyle = css(p.hot, over[i]); g.beginPath(); g.arc(x + w - 18 * d, y + h - 18 * d, 5 * d, 0, 7); g.fill(); }
        const t = ang(Math.max(-0.03, pos[i])); g.strokeStyle = css(p.hot); g.lineWidth = 2.2 * d; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(t) * R * 1.03, cy + Math.sin(t) * R * 1.03); g.stroke();
        g.restore();
      });
    } };
  },
};
