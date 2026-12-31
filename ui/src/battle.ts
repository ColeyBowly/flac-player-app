// Boss battles: finished runs of glowing notes become attacks, and the one whose crowd meter runs dry loses.
import type { Round } from './highway';

export const ATTACKS = [
  { name: 'Broken string', hint: 'Tap its key until the string is back', secs: 12 },
  { name: 'Double notes', hint: 'Single notes come in twos', secs: 8 },
  { name: 'Overload', hint: 'The neck shakes and notes flicker', secs: 8 },
  { name: 'Lefty flip', hint: 'The neck is the wrong way round', secs: 8 },
  { name: 'Lights out', hint: 'You only see notes up close', secs: 8 },
  { name: 'Speed up', hint: 'Notes come much faster', secs: 8 },
] as const;
export const [STRING, DOUBLE, SHAKE, FLIP, DARK, FAST] = [0, 1, 2, 3, 4, 5];
export const HELD = 3;
type Random = () => number;

/** One side of a battle. Health runs from 0 to 1. */
export class Fighter {
  health = .6; held: number[] = []; hurt: { kind: number; until: number }[] = []; hits = 0;
  private step: number;
  /** pace is how many notes a second the part has, so a busy song does not end the battle sooner. */
  constructor(pace: number, private random: Random = Math.random) { this.step = 1 / Math.max(8, pace * 8); }
  get down() { return this.health <= 0; }
  has(kind: number, t: number) { return this.hurt.some(h => h.kind === kind && t < h.until); }
  under(t: number) { return this.hurt.some(h => t < h.until); }
  note(hit: boolean, t: number) { if (!this.down) this.health = Math.max(0, Math.min(1, this.health + this.step * (hit ? .035 : this.under(t) ? -.38 : -.22))); }
  /** A new attack, never the same as the last one waiting. */
  earn() { if (this.held.length >= HELD) return null; let k = Math.floor(this.random() * ATTACKS.length); if (k === this.held[this.held.length - 1]) k = (k + 1) % ATTACKS.length; this.held.push(k); return k; }
  fire() { return this.held.shift() ?? null; }
  /** Being hit again by the same thing starts it over. */
  suffer(kind: number, t: number) { this.hurt = this.hurt.filter(h => h.kind !== kind && t < h.until); this.hurt.push({ kind, until: t + ATTACKS[kind].secs }); this.hits++; }
  mend(kind: number) { this.hurt = this.hurt.filter(h => h.kind !== kind); }
}

export const BOSSES = [
  { name: 'Rookie', about: 'Misses now and then and panics when hit.', good: .86, shaken: .48, sly: .45 },
  { name: 'Headliner', about: 'Plays clean and hits back.', good: .92, shaken: .62, sly: .66 },
  { name: 'Legend', about: 'Almost never misses. Bring attacks.', good: .97, shaken: .75, sly: .86 },
] as const;

/** Plays the same notes as you, as well as its level allows. */
export class Boss {
  score = 0; streak = 0; private next = 0; private shots: number[] = []; me: Fighter; private last: Set<number>;
  constructor(readonly level: number, private round: Round, pace: number, private random: Random = Math.random) {
    this.me = new Fighter(pace, random); const n = round.notes; this.last = new Set(n.flatMap((x, i) => x.phrase >= 0 && n[i + 1]?.phrase !== x.phrase ? [i] : []));
  }
  /** Gives back the attack it sets off now, if any. */
  update(t: number): number | null {
    const b = BOSSES[this.level], notes = this.round.notes;
    for (; this.next < notes.length && notes[this.next].at <= t; this.next++) {
      const hit = this.random() < (this.me.under(notes[this.next].at) ? b.shaken : b.good); this.me.note(hit, notes[this.next].at); this.streak = hit ? this.streak + 1 : 0; if (hit) this.score += 100 * Math.min(4, 1 + Math.floor(this.streak / 10));
      if (this.last.has(this.next) && this.random() < b.sly && this.me.earn() !== null) this.shots.push(t + 1.5 + this.random() * 4);
    }
    if (this.shots.length && t >= this.shots[0] && !this.me.down) { this.shots.shift(); return this.me.fire(); } return null;
  }
}
