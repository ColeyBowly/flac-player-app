import type { Chart } from './highway';

// A separate, small backdrop. The highway can keep drawing even when this
// skips frames. Lighting cues come from the chart, never the loudness meter.
export class Stage {
  private g;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private since = 1; private energy = 0; private load = 0; private spot = 0;
  private people = Array.from({ length: 138 }, (_, i) => {
    const row = Math.floor(i / 46), phase = i * 9.83;
    return { x: (i % 46 + Math.sin(phase) * .39) * 16, y: 267 + row * 56 + Math.cos(phase * 2) * 16, size: 6 + row * 3 + Math.sin(phase), phase, row };
  });
  constructor(private canvas: HTMLCanvasElement) {
    canvas.width = 720; canvas.height = 405;
    this.g = canvas.getContext('2d', { alpha: false })!;
  }
  hide() { if (!this.canvas.hidden) { this.canvas.hidden = true; this.since = 1; this.energy = 0; } }
  draw(t: number, dt: number, chart: Chart, streak: number, solo = false) {
    this.since += dt;
    this.load = Math.min(1, Math.max(0, this.load + (dt > .023 ? .09 : -.009)));
    const calm = this.calm.matches, low = this.load > .45;
    if (this.since < (calm || this.load > .85 ? .25 : low ? .085 : .032)) return;
    this.canvas.hidden = false;
    this.energy += (Math.min(1, streak / 35) - this.energy) * Math.min(1, this.since * (streak ? 2 : 5));
    this.spot += (+solo - this.spot) * Math.min(1, this.since * (solo ? 3 : 1.6));
    this.since = 0;
    const g = this.g, e = this.energy;
    let b = 0, hi = chart.beats.length;
    while (b < hi) { const m = (b + hi) >> 1; if (chart.beats[m] <= t) b = m + 1; else hi = m; }
    const phase = calm ? 0 : t, beat = calm ? 0 : Math.exp(-Math.max(0, t - (chart.beats[b - 1] ?? -2)) * 6);
    // Use the chart's power phrases as lighting cues, with a change every
    // eight bars on charts without marked sections.
    const cues = chart.stars?.length ? chart.stars : chart.bars;
    let section = Math.floor((b - chart.bar) / 32);
    if (cues?.length) {
      const now = cues === chart.stars ? t : b - 1;
      let i = 0, j = cues.length;
      while (i < j) { const m = (i + j) >> 1; if (cues[m] <= now) i = m + 1; else j = m; }
      section = cues === chart.stars ? i : Math.floor(Math.max(0, i - 1) / 8);
    }
    const hue = [205, 268, 325, 185][(section + 4) % 4], alt = (hue + 78) % 360;
    const tint = (h: number, l: number, alpha = 1) => `hsla(${h},82%,${l}%,${alpha})`;
    const line = (x: number, y: number, a: number, z: number) => { g.beginPath(); g.moveTo(x, y); g.lineTo(a, z); g.stroke(); };
    const dot = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    const sky = g.createLinearGradient(0, 0, 0, 405);
    sky.addColorStop(0, '#040511'); sky.addColorStop(.49, tint(hue, 12 + 7 * e)); sky.addColorStop(.69, tint(alt, 23 + 17 * e)); sky.addColorStop(1, '#060614');
    g.fillStyle = sky; g.fillRect(0, 0, 720, 405);
    for (const side of [0, 1]) {
      g.save(); if (side) { g.translate(720, 0); g.scale(-1, 1); }
      const h = side ? alt : hue, other = side ? hue : alt;
      // Steel rig and banks of backlights.
      g.strokeStyle = '#14162a'; g.lineWidth = 2;
      line(0, 21, 360, 58); line(0, 36, 360, 73);
      for (let i = 0; i < 20; i++) line(i * 18, 21 + i * 1.85 + i % 2 * 15, i * 18 + 18, 22.85 + i * 1.85 + (1 - i % 2) * 15);
      for (let i = 0; i < 15; i++) {
        const x = i * 18, y = 187 + 23 * Math.cos(i * .42);
        g.fillStyle = '#0b0d21'; g.fillRect(x, y, 14, 260 - y);
        g.fillStyle = tint(h, 48 + e * 18, .45 + beat * .18);
        for (let j = 0; j < 5; j++) g.fillRect(x + 3, y + 4 + j * 6, 8, 2);
      }
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < (low ? 2 : 4); i++) {
        const x = 31 + i * 64, y = 40 + x * .103, color = i % 2 ? other : h;
        const drift = Math.sin(phase * .63 + i * 2.1 + side) * (20 + 44 * e);
        const end = x + drift + (i % 2 ? 87 : -58);
        const f = g.createLinearGradient(x, y, end, 281);
        f.addColorStop(0, tint(color, 58, .24 + .18 * e + beat * .09)); f.addColorStop(1, tint(color, 52, 0));
        g.fillStyle = f; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + 4, y); g.lineTo(end + 44, 281); g.lineTo(end - 44, 281); g.fill();
        const light = g.createRadialGradient(x, y, 2, x, y, 38);
        light.addColorStop(0, tint(color, 78, .8)); light.addColorStop(.22, tint(color, 55, .38)); light.addColorStop(1, tint(color, 52, 0));
        g.fillStyle = light; g.fillRect(x - 38, y - 38, 76, 76); g.fillStyle = tint(color, 80); dot(x, y, 3.6);
      }
      if (!low) for (let i = 0; i < 46; i++) {
        g.fillStyle = tint(other, 75, .09 + e * .28);
        dot((i * 71) % 300, 230 - (i * 19 + phase * 6) % 170, .45 + i % 3 * .27);
      }
      g.restore();
    }
    g.lineCap = 'round';
    // A solo: the house lights go down and follow spots cross over the player.
    const spot = this.spot;
    if (spot > .02) {
      g.fillStyle = `rgba(3,3,12,${.5 * spot})`; g.fillRect(0, 0, 720, 405);
      g.globalCompositeOperation = 'lighter';
      for (const [from, lean, width] of [[70, 1, 74], [650, -1, 74], [215, 1, 52], [505, -1, 52]]) {
        const sway = calm ? 0 : Math.sin(phase * .8 + from) * 26, end = 360 + lean * (width === 74 ? -70 : 60) + sway, f = g.createLinearGradient(from, 46, end, 330);
        f.addColorStop(0, `rgba(255,246,214,${(.62 + beat * .16) * spot})`); f.addColorStop(.55, `rgba(255,214,140,${.2 * spot})`); f.addColorStop(1, 'rgba(255,190,90,0)');
        g.fillStyle = f; g.beginPath(); g.moveTo(from - 4, 46); g.lineTo(from + 4, 46); g.lineTo(end + width, 330); g.lineTo(end - width, 330); g.fill();
        const lamp = g.createRadialGradient(from, 46, 1, from, 46, 46); lamp.addColorStop(0, `rgba(255,252,238,${spot})`); lamp.addColorStop(.25, `rgba(255,220,150,${.5 * spot})`); lamp.addColorStop(1, 'rgba(255,190,90,0)');
        g.fillStyle = lamp; g.fillRect(from - 46, 0, 92, 92);
      }
      // Sparks fall from the rig.
      if (!low && !calm) for (let i = 0; i < 40; i++) { const x = (i * 137) % 720, fall = (t * (60 + i % 7 * 14) + i * 53) % 270; g.fillStyle = `rgba(255,${190 + i % 5 * 12},110,${(1 - fall / 270) * .75 * spot})`; g.fillRect(x + Math.sin(t * 2 + i) * 5, 48 + fall, 1.6, 5); }
      g.globalCompositeOperation = 'source-over';
    }
    for (const { x, y, size: s, phase: p, row } of this.people) {
      if (low && row === 0) continue;
      const bounce = calm ? 0 : e * (beat * 8 + Math.sin(phase * 5 + p) * 5);
      const top = y - bounce, body = ['#171632', '#0f0e23', '#060714'][row];
      g.fillStyle = tint(x < 360 ? alt : hue, 55, .52); dot(x, top - 1, s);
      g.fillStyle = g.strokeStyle = body;
      dot(x, top, s); g.lineWidth = s * 3.4; line(x, top + s * 2.3, x, top + 95);
      if (Math.sin(p) > .7 - e * .9) {
        const sway = calm ? 0 : Math.sin(phase * 3 + p) * e * 11;
        for (const sign of [-1, 1]) {
          const hand = x + sign * s * 1.9 + sway, high = top - s * (.5 + 2.4 * e + .8 * Math.cos(p * sign + sign));
          g.lineWidth = s * .6; line(x + sign * s, top + s * 2, hand, high); dot(hand, high, s * .4);
          if (sign === 1 && row > 0 && Math.cos(p * 3) > .4) { g.fillStyle = '#9cbce1'; g.fillRect(hand - 2, high - 6, 4, 7); g.fillStyle = body; }
        }
      }
    }
  }
}
