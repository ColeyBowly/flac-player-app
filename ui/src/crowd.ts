// How the crowd feels about the player, what it does about it, and what everybody else on stage is playing.
import type { Chart, Round } from './highway';

import type { Hit } from './band';
const none = (): Hit => ({ ago: Infinity, lanes: 0, held: false, next: Infinity, then: 0 });

/**
 * Finds the choruses in timed lyrics: lines that come back later in the song, in runs of at least two.
 * Gives back start and end pairs in seconds.
 */
export function choruses(lines: { t: number; text: string }[], length: number): [number, number][] {
  const plain = lines.map(l => l.text.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()), count = new Map<string, number[]>();
  plain.forEach((p, i) => { if (p.split(' ').length > 2) count.set(p, [...count.get(p) ?? [], i]); });
  // Said twice in a row is a verse being insistent. A chorus comes back after something else.
  const back = plain.map(p => { const at = count.get(p); return !!at && lines[at[at.length - 1]].t - lines[at[0]].t > 20; }), out: [number, number][] = [];
  for (let i = 0; i < lines.length;) {
    if (!back[i]) { i++; continue; } let j = i, n = 0; while (j < lines.length && (back[j] || back[j + 1] && plain[j]) && lines[j].t - lines[Math.max(i, j - 1)].t < 14) { if (back[j]) n++; j++; }
    const last = lines[j - 1].t, end = Math.min(length, j < lines.length ? Math.min(lines[j].t, last + 7) : last + 6); if (n > 1 && end - lines[i].t > 5) out.push([Math.max(0, lines[i].t - .1), end]); i = Math.max(j, i + 1);
  }
  return out.slice(0, 12);
}

type Send = (what: 'gameCrowd' | 'gameShout' | 'gameCut', args: Record<string, unknown>) => void;
/** Watches a round and speaks for the crowd. mood runs from -1, silent and arms folded, to 1. */
export class Crowd {
  mood = .25; cheer = 0; fail = 0; private hits = 0; private misses = 0; private mark = 25; private cutting = false; private cutAt = 0; private said = ''; private booed = -30; private ended = false; private shoutAt = -9;
  constructor(private send: Send, private loud: boolean, private cuts: boolean) {}
  shout(name: string, gain: number, t = -9) { if (!this.loud || t >= 0 && t - this.shoutAt < 1.2) return; if (t >= 0) this.shoutAt = t; this.send('gameShout', { name, gain }); }
  /** The part goes quiet until the next note that is hit. A gap ends it too, so the song does not play on without it. */
  quiet(why: 'miss' | 'stray' | 'release', t: number) { if (why === 'stray') this.shout('clank' + Math.floor(Math.random() * 3), .5); if (this.cuts && !this.cutting) { this.cutting = true; this.send('gameCut', { on: true }); } this.cutAt = t; if (why !== 'release') this.fail = 1; }
  private back() { if (this.cutting) { this.cutting = false; this.send('gameCut', { on: false }); } }
  update(t: number, dt: number, r: Round, chorus: [number, number][], playing: boolean) {
    const hit = r.hit - this.hits, miss = r.missed - this.misses; this.hits = r.hit; this.misses = r.missed; this.fail *= Math.exp(-dt * 3); this.cheer *= Math.exp(-dt * .8);
    if (hit > 0 && !miss) this.back(); else if (this.cutting && t - this.cutAt > .5) { let next = Infinity; for (const n of r.near(t, 1.2)) if (!n.gone && n.got !== n.lanes) { next = n.at - t; break; } if (next > 1) this.back(); }
    // About thirty notes make up its mind, and it forgives faster than it sulks.
    this.mood = Math.max(-1, Math.min(1, this.mood + hit * .03 * (1.05 - this.mood) - miss * .085 * (1 + this.mood * .5)));
    if (r.streak < 25) this.mark = 25; else if (r.streak >= this.mark) { this.shout(this.mark % 100 ? 'cheer2' : 'cheer1', Math.min(.55, .26 + this.mark / 700), t); this.cheer = 1; this.mark += this.mark < 100 ? (this.mark === 25 ? 25 : 50) : 100; }
    if (this.mood < -.7 && t - this.booed > 14 && playing) { this.booed = t; this.shout('boo', .3, t); }
    const sings = this.sings(t, chorus), roar = !playing ? 0 : this.mood < -.25 ? 0 : .05 + .1 * Math.max(0, this.mood) + .12 * this.cheer, now = `${(this.loud ? roar : 0).toFixed(2)} ${this.loud && sings ? (.32 + .2 * this.mood).toFixed(1) : 0}`;
    if (now !== this.said) { this.said = now; const [a, b] = now.split(' '); this.send('gameCrowd', { roar: +a, sing: +b }); }
    const last = r.notes[r.notes.length - 1]; if (last && t > last.at + last.held + .15 && !this.ended) { this.ended = true; this.back(); if (this.mood > -.2) { this.cheer = 1.6; this.shout(r.accuracy > .8 ? 'ovation' : 'cheer1', .3 + .3 * Math.max(0, this.mood)); } }
  }
  /** Nobody sings along with a player who is losing it. */
  sings(t: number, chorus: [number, number][]) { return this.mood > .15 && chorus.some(([a, b]) => t >= a && t < b); }
  celebrate(gain = .5, t = -9) { this.cheer = 1.4; this.shout('cheer1', gain, t); }
  stop() { this.back(); if (this.said) this.send('gameCrowd', { roar: 0, sing: 0 }); this.said = ''; }
}

/** What one instrument of the band is doing, read from its notes. Without notes it keeps time with the beat. */
export class Part {
  private i = 0; readonly hit = none();
  constructor(private notes: number[] | null, private chart: Chart, private kind: 'guitar' | 'bass' | 'drums') {}
  at(t: number, sounding: boolean): Hit {
    const h = this.hit, n = this.notes;
    if (n?.length) {
      if (this.i * 3 >= n.length || n[this.i * 3] > t) this.i = 0; let lo = this.i, hi = n.length / 3; while (lo < hi) { const m = lo + hi >> 1; if (n[m * 3] <= t) lo = m + 1; else hi = m; } this.i = Math.max(0, lo - 1);
      const was = lo - 1; h.ago = was < 0 ? Infinity : t - n[was * 3]; h.lanes = was < 0 ? 0 : n[was * 3 + 1] & 31 || 1; h.held = was >= 0 && h.ago < n[was * 3 + 2]; h.next = lo * 3 < n.length ? n[lo * 3] - t : Infinity; h.then = lo * 3 < n.length ? n[lo * 3 + 1] & 31 || 1 : 0;
      if (this.kind === 'drums') { h.crash = Infinity; for (let k = lo; k * 3 < n.length && n[k * 3] - t < 1; k++) if (n[k * 3 + 1] & 16) { h.crash = n[k * 3] - t; break; } } return h;
    }
    const b = this.chart.beats; if (!sounding || b.length < 2) { h.ago = h.next = Infinity; h.held = false; return h; }
    let lo = 0, hi = b.length; while (lo < hi) { const m = lo + hi >> 1; if (b[m] <= t) lo = m + 1; else hi = m; }
    const from = b[lo - 1] ?? b[0], to = b[lo] ?? from + 60 / this.chart.bpm, half = (from + to) / 2, second = t >= half, k = lo - 1 - this.chart.bar;
    h.ago = t - (second && this.kind !== 'bass' ? half : from); h.next = (second || this.kind === 'bass' ? to : half) - t; h.held = false;
    h.lanes = this.kind === 'drums' ? 8 | (second ? 0 : k & 1 ? 2 : 1) : 1 << ((k >> 2) % 3 + 3) % 3;
    h.then = this.kind === 'drums' ? 8 | (!second ? 0 : k & 1 ? 1 : 2) : second || this.kind === 'bass' ? 1 << ((k + 1 >> 2) % 3 + 3) % 3 : h.lanes; return h;
  }
}
