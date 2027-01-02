import type { Chart } from './highway';
import type { Part } from './crowd';
import { Band, type Hit, type Moment } from './band';
import { venue, type RGB, type Venue } from './venues';

/** What the game tells the stage on every frame. */
export interface Scene { t: number; dt: number; streak: number; solo: boolean; sing: number; mood: number; cheer: number; fail: number; chorus: boolean; playing: boolean; band: { guitar: Part; bass: Part; drums: Part } | null }
const still: Hit = { ago: Infinity, lanes: 0, held: false, next: Infinity, then: 0 };
const rgb = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const PLAIN = { key: [255, 236, 205] as RGB, rim: [120, 190, 255] as RGB, crowd: { body: [[23, 22, 50], [15, 14, 35], [6, 7, 20]] as [RGB, RGB, RGB], rim: [96, 132, 235] as RGB } };

// Three layers: a venue that goes with the theme, the band, and a crowd in front. The band moves on every frame; the
// painted layers can skip some. Lighting cues come from the chart, never the loudness meter.
export class Stage {
  private g;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private since = 1; private load = 0; private band: Band; private f: CanvasRenderingContext2D; private place: Venue | null = null; private name = '';
  private m = { risers: false, t: 0, dt: 0, beat: 0, count: 0, energy: 0, solo: 0, sing: 0, mood: .3, fail: 0, calm: false, low: false, hits: { guitar: still, bass: still, drums: still } };
  private lift = 0; private sway = 0;
  private people = Array.from({ length: 138 }, (_, i) => {
    const row = Math.floor(i / 46), phase = i * 9.83;
    return { x: (i % 46 + Math.sin(phase) * .39) * 28.4, y: 486 + row * 88 + Math.cos(phase * 2) * 24, size: 10.7 + row * 5.3 + Math.sin(phase) * 1.8, phase, row, nerve: (i * 37 % 46) / 46 };
  });
  constructor(private canvas: HTMLCanvasElement, private players: HTMLCanvasElement, private ahead: HTMLCanvasElement) {
    canvas.width = ahead.width = 1280; canvas.height = ahead.height = 720; this.band = new Band(players); this.f = ahead.getContext('2d')!;
    this.g = canvas.getContext('2d', { alpha: false })!;
  }
  /** Lets go of the graphics card. */
  end() { this.band.show.end(); }
  hide() { if (!this.canvas.hidden) { this.canvas.hidden = this.players.hidden = this.ahead.hidden = true; this.since = 1; this.m.energy = 0; } }
  draw(s: Scene, chart: Chart, scene: string) {
    const { t, dt } = s, m = this.m, g = this.g;
    this.since += dt;
    this.load = Math.min(1, Math.max(0, this.load + (dt > .023 ? .09 : -.009)));
    const calm = this.calm.matches, low = this.load > .45;
    if (this.canvas.hidden) { this.canvas.hidden = this.players.hidden = this.ahead.hidden = false; this.since = 1; } if (this.name !== scene) { this.name = scene; this.place = venue(scene); }
    const ease = (now: number, to: number, speed: number) => now + (to - now) * Math.min(1, dt * speed);
    let b = 0, hi = chart.beats.length;
    while (b < hi) { const k = (b + hi) >> 1; if (chart.beats[k] <= t) b = k + 1; else hi = k; }
    m.t = t; m.dt = dt; m.calm = calm; m.low = low; m.count = Math.max(0, b + 3 - (chart.bar || 0)); m.beat = calm ? 0 : Math.exp(-Math.max(0, t - (chart.beats[b - 1] ?? -2)) * 6);
    m.energy = ease(m.energy, Math.min(1, s.streak / 35) * .7 + Math.max(0, s.mood) * .3, 2.5); m.solo = ease(m.solo, +s.solo, s.solo ? 3 : 1.6); m.sing = ease(m.sing, s.sing, 10); m.mood = ease(m.mood, s.mood, 3); m.fail = s.fail;
    m.hits.guitar = s.band?.guitar.at(t, s.playing) ?? still; m.hits.bass = s.band?.bass.at(t, s.playing) ?? still; m.hits.drums = s.band?.drums.at(t, s.playing) ?? still;
    this.lift = ease(this.lift, Math.min(1.3, Math.max(0, m.energy * Math.max(0, m.mood + .15) + s.cheer * .8 + (s.chorus ? .5 : 0))), 4); this.sway = ease(this.sway, +s.chorus, 2);
    const place = this.place, look = place ?? PLAIN; m.risers = !!place;
    // The band is as sharp as the screen, up to a point, and gives way first when the PC struggles.
    const k = Math.min(1, (this.load > .7 ? 1280 : 2560) / Math.max(1, this.wide * devicePixelRatio)) * devicePixelRatio; if ((this.sized -= dt) < 0) { this.sized = .5; this.wide = this.canvas.clientWidth || 1280; this.high = this.canvas.clientHeight || 720; }
    this.skip = !this.skip; this.late += dt; if (!(this.load > .85 && this.skip)) { m.dt = this.late; this.late = 0; this.band.draw(m as Moment, look, Math.round(this.wide * k), Math.round(this.high * k)); }
    if (this.since < (calm || this.load > .85 ? .25 : low ? .085 : .032)) return;
    m.dt = this.since; this.since = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    // Each drawing cleans up after itself, so one venue cannot spoil the next thing drawn.
    if (place) { g.save(); place.back(g, m); g.restore(); } else { g.save(); g.scale(16 / 9, 16 / 9); this.concert(m, b, chart); g.restore(); }
    g.save(); this.band.floor(g, m as Moment); g.restore();
    const f = this.f; f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, 1280, 720); if (place) { f.save(); place.front(f, m); f.restore(); }
    this.crowd(m, look, place);
  }
  private wide = 1280; private high = 720; private sized = 0; private skip = false; private late = 0;
  /** A head and shoulders for each row, an arm and a dot, drawn once for each stage: smoothing hundreds of outlines on every picture is slow. */
  private paint(look: typeof PLAIN) {
    const make = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.lineCap = 'round'; draw(g); return c; }, dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    const capsule = (c: string) => make(64, 24, g => { g.strokeStyle = c; g.lineWidth = 20; g.beginPath(); g.moveTo(12, 12); g.lineTo(52, 12); g.stroke(); }), disc = (c: string) => make(48, 48, g => { g.fillStyle = c; dot(g, 24, 24, 23); });
    this.light = disc('#fff6dc'); this.dolls = look.crowd.body.map((c, row) => { const s = 10.7 + row * 5.3, fill = rgb(c); return { s, arm: capsule(fill), hand: disc(fill), body: make(Math.ceil(s * 3.4) + 4, Math.ceil(s * 4 + 184), g => { const x = g.canvas.width / 2, y = s + 4; g.fillStyle = rgb(look.crowd.rim, .5); dot(g, x, y - 1.8, s); g.fillStyle = g.strokeStyle = fill; dot(g, x, y, s); g.lineWidth = s * 3.4; g.beginPath(); g.moveTo(x, y + s * 2.3); g.lineTo(x, y + 186); g.stroke(); }) }; });
  }
  private dolls: { s: number; body: HTMLCanvasElement; arm: HTMLCanvasElement; hand: HTMLCanvasElement }[] = []; private light!: HTMLCanvasElement; private drawn: typeof PLAIN | null = null;
  private crowd(m: Stage['m'], look: typeof PLAIN, place: Venue | null) {
    if (this.drawn !== look) { this.drawn = look; this.paint(look); }
    const g = this.f, { t, calm, low, beat } = m, lift = this.lift, sway = this.sway, beatTurn = m.count * Math.PI / 2 + (1 - beat) * Math.PI / 2;
    for (let i = 0; i < this.people.length; i++) {
      const { x: home, y, size: s, phase: p, row, nerve } = this.people[i]; if (low && row === 0) continue;
      // An unhappy crowd stands still, and then the first ones leave.
      const left = Math.max(0, Math.min(1, (-m.mood - .3) * 2.2 - nerve * 1.4)); if (left >= 1) continue;
      const bounce = calm ? 0 : lift * (beat * 15 + Math.sin(t * 5 + p) * 8), lean = calm ? 0 : Math.sin(beatTurn / 2) * sway * s * 1.5;
      const x = home + lean * .5, top = y - bounce + left * 190, doll = this.dolls[row], k = s / doll.s; if (top - s > 720) continue;
      g.drawImage(doll.body, x - doll.body.width * k / 2, top - (doll.s + 4) * k, doll.body.width * k, doll.body.height * k);
      if (Math.sin(p) > .75 - lift * 1.1 - sway * .5) {
        const wave = calm ? 0 : Math.sin(t * 3 + p) * lift * 18 * (1 - sway) + lean * 2.2;
        for (const sign of [-1, 1]) {
          const hand = x + sign * s * (1.9 - sway * .5) + wave, high = top - s * (.5 + 2.4 * Math.min(1, lift + sway * .6) + .8 * Math.cos(p * sign + sign)), from = x + sign * s, low_ = top + s * 2;
          const u = (hand - from) / 40, v = (high - low_) / 40, w = s * .6 / 20 / Math.hypot(u, v); g.setTransform(u, v, -v * w, u * w, from, low_); g.drawImage(doll.arm, -12, -12); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(doll.hand, hand - s * .42, high - s * .42, s * .84, s * .84);
          if (sign === 1 && row > 0 && Math.cos(p * 3) > .4 - sway * .7) { g.fillStyle = sway > .3 ? '#fff6dc' : '#9cbce1'; g.fillRect(Math.round(hand - 3.5), Math.round(high - 11), 7, 12); if (sway > .3 && !low) { g.globalAlpha = .16 * sway; g.drawImage(this.light, hand - s * 1.7, high - 5 - s * 1.7, s * 3.4, s * 3.4); g.globalAlpha = 1; } }
        }
      }
      if (place?.fan && !(low && row < 2)) { g.save(); place.fan(g, x, top, s, i, m); g.restore(); }
    }
  }
  /** The stage for themes without a place of their own, on a canvas of 720 by 405. */
  private concert(m: Stage['m'], b: number, chart: Chart) {
    const g = this.g, { t, calm, low, beat, energy: e } = m;
    const phase = calm ? 0 : t;
    // Use the chart's power phrases as lighting cues, with a change every
    // eight bars on charts without marked sections.
    const cues = chart.stars?.length ? chart.stars : chart.bars;
    let section = Math.floor((b - chart.bar) / 32);
    if (cues?.length) {
      const now = cues === chart.stars ? t : b - 1;
      let i = 0, j = cues.length;
      while (i < j) { const k = (i + j) >> 1; if (cues[k] <= now) i = k + 1; else j = k; }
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
    // A solo: the house lights go down and every spot finds the guitarist.
    const spot = m.solo;
    if (spot > .02) {
      g.fillStyle = `rgba(3,3,12,${.5 * spot})`; g.fillRect(0, 0, 720, 405);
      g.globalCompositeOperation = 'lighter';
      for (const [from, lean, width] of [[70, 1, 58], [650, -1, 58], [215, 1, 44], [505, -1, 44]]) {
        const sway = calm ? 0 : Math.sin(phase * .8 + from) * 26, end = 177 + lean * -14 + sway * .5, f = g.createLinearGradient(from, 46, end, 330);
        f.addColorStop(0, `rgba(255,246,214,${(.62 + beat * .16) * spot})`); f.addColorStop(.55, `rgba(255,214,140,${.2 * spot})`); f.addColorStop(1, 'rgba(255,190,90,0)');
        g.fillStyle = f; g.beginPath(); g.moveTo(from - 4, 46); g.lineTo(from + 4, 46); g.lineTo(end + width, 330); g.lineTo(end - width, 330); g.fill();
        const lamp = g.createRadialGradient(from, 46, 1, from, 46, 46); lamp.addColorStop(0, `rgba(255,252,238,${spot})`); lamp.addColorStop(.25, `rgba(255,220,150,${.5 * spot})`); lamp.addColorStop(1, 'rgba(255,190,90,0)');
        g.fillStyle = lamp; g.fillRect(from - 46, 0, 92, 92);
      }
      // Sparks fall from the rig.
      if (!low && !calm) for (let i = 0; i < 40; i++) { const x = (i * 137) % 720, fall = (t * (60 + i % 7 * 14) + i * 53) % 270; g.fillStyle = `rgba(255,${190 + i % 5 * 12},110,${(1 - fall / 270) * .75 * spot})`; g.fillRect(x + Math.sin(phase * 2 + i) * 5, 48 + fall, 1.6, 5); }
      g.globalCompositeOperation = 'source-over';
    }
  }
}
