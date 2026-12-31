// Faceplate two-player protocol. Only the transport knows about WebRTC.
import type { Chart } from './highway';
import type { Track, Part } from './state';

export const VERSION = 2;
const alphabet = '234679ACDEFHJKMNPQRTUVWXY';
export const cleanCode = (s: string) => s.toUpperCase().replace(/[-–\s]/g, '');
export const validCode = (s: string) => s.length === 15 && [...s].every(c => alphabet.includes(c));
export function roomCode() {
  let s = '';
  while (s.length < 15) for (const b of crypto.getRandomValues(new Uint8Array(16))) {
    if (b < 256 - 256 % alphabet.length) s += alphabet[b % alphabet.length];
    if (s.length === 15) break;
  }
  return s;
}
export const displayCode = (s: string) => s.match(/.{1,5}/g)?.join(' – ') ?? '';

type Song = Pick<Track, 'artist' | 'title' | 'dur'>;
const normal = (s: string) => s.normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/(?:\(|\[|[-–—])\s*(?:\d{4}\s+)?(?:re-?master(?:ed)?|album version|original mix)(?:\s+\d{4})?\s*[\])]?/g, '')
  .replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '');
const key = (t: Song) => normal(t.artist) + '|' + normal(t.title);
const number = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const int = (v: unknown, max: number, min = 0): v is number => number(v, min, max) && Number.isInteger(v);
const text = (v: unknown, size: number) => typeof v === 'string' && v.length <= size && !/[\p{Cc}\p{Cf}\\]|(?:^|\s)(?:[a-z]:\/|\/(?:home|users)\/|file:)/iu.test(v);
export const validName = (s: string) => !!s.trim() && text(s, 24);
export const playable = (t: Song) => text(t.artist, 160) && text(t.title, 160) && !!normal(t.title) && number(t.dur, 3, 900);
export const matches = (a: Song, b: Song) => Math.abs(a.dur - b.dur) <= 2 && key(a) === key(b);

async function hash(s: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return btoa(String.fromCharCode(...new Uint8Array(bytes, 0, 12)));
}
// The guest sends a single salted 96-bit token per track. Only the host probes adjacent seconds.
export const limit = 16000;
export async function catalog<T extends Song>(songs: T[], salt: string, guest?: Set<string>, closed = () => false) {
  const tokens = new Set<string>(), common: T[] = [];
  for (let i = 0; i < Math.min(limit, songs.length) && !closed(); i += 64) {
    const batch = songs.slice(i, i + 64);
    const hits = await Promise.all(batch.map(async t => {
      const prefix = salt + '|' + key(t) + '|';
      for (const d of guest ? [0, 1, -1, 2, -2] : [0]) {
        const h = await hash(prefix + (Math.round(t.dur) + d));
        if (guest?.has(h)) return true;
        if (!guest) tokens.add(h);
      }
      return false;
    }));
    common.push(...batch.filter((_, j) => hits[j]));
  }
  return { tokens: [...tokens], common };
}

// Correlate changes in loudness, so gain and long stretches of silence don't fake a match.
// A positive result means the same note occurs later in the guest's file.
export function offset(host: number[], guest: number[]) {
  const changes = (x: number[]) => x.slice(1).map((v, i) => Math.max(-10, Math.min(10, v - x[i])));
  const a = changes(host), b = changes(guest);
  let best = 0, lag = 0;
  const scores = [];
  for (let d = -125; d <= 125; d++) {
    let aa = 0, bb = 0, ab = 0;
    const end = Math.min(a.length, b.length - d), start = Math.max(0, -d);
    if (end - start < Math.max(100, Math.min(a.length, b.length) * .7)) continue;
    for (let i = start; i < end; i++) {
      const x = a[i], y = b[i + d];
      aa += x * x; bb += y * y; ab += x * y;
    }
    const score = Math.min(aa, bb) > 80 ? ab / Math.sqrt(aa * bb) : 0;
    scores.push({ d, score });
    if (score > best) { best = score; lag = d; }
  }
  return best < .48 || scores.some(s => Math.abs(s.d - lag) > 2 && s.score > best - .035) ? null : lag / 50;
}

export type PickNotes = { part: Part; level: number };
/** health is only used in a battle, in thousandths. */
type Score = { score: number; streak: number; times: number; health: number };
type Message =
  | { k: 'hello'; host: boolean; name: string; version: number }
  | { k: 'library'; hashes: string[] }
  | { k: 'ping'; sent: number }
  | { k: 'pong'; sent: number; at: number }
  | { k: 'alive' | 'bye' }
  | ({ round: number } & (
    | { k: 'song'; song: Song }
    | { k: 'outline'; data: number[] }
    | { k: 'problem'; why: 'missing' | 'different' | 'unreadable' }
    | { k: 'pick'; choice: PickNotes }
    | { k: 'notes'; choice: PickNotes; chart: Chart | null }
    | { k: 'ready' | 'pause' | 'resume' | 'rematch' | 'next' }
    | { k: 'mode'; battle: boolean }
    | { k: 'attack'; kind: number }
    | { k: 'start'; at: number; from: number; battle: boolean }
    | { k: 'score' | 'end'; value: Score }
  ));
const maxBytes = 512 * 1024;
const parts = ['everything', 'guitar', 'bass', 'drums', 'vocals'];
const object = (x: any, keys: string) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).sort().join() === keys;
const choice = (x: any) => object(x, 'level,part') && parts.includes(x.part) && int(x.level, 3);
const same = (a: PickNotes, b: PickNotes) => a.part === b.part && a.level === b.level;
const list = (x: unknown, max: number): x is number[] => Array.isArray(x) && x.length <= max;
const ordered = (x: number[], max: number) => x.every((v, i) => number(v, 0, max) && (!i || v >= x[i - 1]));

export function validChart(c: any, level: number, duration: number) {
  if (!object(c, 'bar,bars,beats,bpm,levels,made,solos,stars') || !number(c.bpm, 10, 500) || typeof c.made !== 'boolean' ||
      !list(c.beats, 7500) || !ordered(c.beats, duration + 3) || !int(c.bar, Math.min(32, c.beats.length)) ||
      !list(c.bars, 3000) || !ordered(c.bars, c.beats.length - 1) || !c.bars.every(Number.isInteger) ||
      !list(c.stars, 600) || c.stars.length % 2 || !ordered(c.stars, duration + 3) ||
      !list(c.solos, 60) || c.solos.length % 2 || !ordered(c.solos, duration + 3) ||
      !Array.isArray(c.levels) || c.levels.length !== 4 || c.levels.some((x: unknown, i: number) => i !== level && x !== null)) return false;
  const l = c.levels[level], mask = (1 << [3, 4, 5, 5][level]) - 1;
  if (!list(l, 36000) || l.length < (c.made ? 30 : 60) || l.length % 3) return false;
  for (let i = 0; i < l.length; i += 3) {
    const bits = l[i + 1];
    if (!number(l[i], 0, duration) || i && l[i] <= l[i - 3] || !number(l[i + 2], 0, Math.min(90, duration + .1 - l[i])) ||
        !int(bits, 96, 1) || !((bits & 31) && !(bits & ~(mask | 32)) || bits === 64 || bits === 96)) return false;
  }
  return true;
}

export function shiftChart(c: Chart, level: number, seconds: number, duration: number): Chart | null {
  const l = c.levels[level]!, notes: number[] = [];
  for (let i = 0; i < l.length; i += 3) {
    const t = l[i] + seconds;
    if (t >= 0 && t < duration) notes.push(t, l[i + 1], Math.min(duration - t, l[i + 2]));
  }
  const levels = [0, 1, 2, 3].map(i => i === level ? notes : null);
  const shifted = { ...c, levels, beats: c.beats.map(t => t + seconds), stars: c.stars?.map(t => t + seconds), solos: c.solos?.map(t => t + seconds) };
  return notes.length >= (c.made ? 30 : 60) ? shifted : null;
}

export function decode(raw: unknown): Message | null {
  if (typeof raw !== 'string' || raw.length > maxBytes) return null;
  let m;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m.k !== 'string') return null;
  const keys = (s: string) => object(m, s);
  switch (m.k) {
    case 'hello': return keys('host,k,name,version') && typeof m.host === 'boolean' && typeof m.name === 'string' && validName(m.name) && int(m.version, 65535) ? m : null;
    case 'library': return keys('hashes,k') && Array.isArray(m.hashes) && m.hashes.length <= limit && m.hashes.every((h: unknown) => typeof h === 'string' && /^[A-Za-z0-9+/]{16}$/.test(h)) ? m : null;
    case 'ping': return keys('k,sent') && number(m.sent, 0, 1e12) ? m : null;
    case 'pong': return keys('at,k,sent') && number(m.at, 0, 1e12) && number(m.sent, 0, 1e12) ? m : null;
    case 'alive': case 'bye': return keys('k') ? m : null;
  }
  if (!int(m.round, 100000, 1)) return null;
  switch (m.k) {
    case 'song': return keys('k,round,song') && object(m.song, 'artist,dur,title') && playable(m.song) ? m : null;
    case 'outline': return keys('data,k,round') && list(m.data, 3000) && m.data.length >= 140 && m.data.every((v: number) => int(v, 80)) ? m : null;
    case 'problem': return keys('k,round,why') && ['missing', 'different', 'unreadable'].includes(m.why) ? m : null;
    case 'pick': return keys('choice,k,round') && choice(m.choice) ? m : null;
    case 'notes': return keys('chart,choice,k,round') && choice(m.choice) && (m.chart === null || validChart(m.chart, m.choice.level, 900)) ? m : null;
    case 'score': case 'end': {
      const v = m.value;
      return keys('k,round,value') && object(v, 'health,score,streak,times') && int(v.health, 1000) && int(v.score, 1e9) && int(v.streak, 100000) && int(v.times, 8, 1) ? m : null;
    }
    case 'mode': return keys('battle,k,round') && typeof m.battle === 'boolean' ? m : null;
    case 'attack': return keys('k,kind,round') && int(m.kind, 5) ? m : null;
    case 'start': return keys('at,battle,from,k,round') && typeof m.battle === 'boolean' && number(m.at, 0, 1e12) && number(m.from, 0, 900) ? m : null;
    case 'ready': case 'pause': case 'resume': case 'rematch': case 'next': return keys('k,round') ? m : null;
    default: return null;
  }
}

export function limiter() {
  let start = -1000, count = 0, bytes = 0, jobs = 0;
  return (now: number, raw: string, expensive: boolean) => {
    if (now - start >= 1000) { start = now; count = bytes = jobs = 0; }
    return ++count <= 48 && (bytes += raw.length) <= 2 * maxBytes && (!expensive || ++jobs <= 6);
  };
}

type Trip = { sent: number; at: number; received: number };
export function clockOffset(trips: Trip[]) {
  const best = trips.reduce((a, b) => a.received - a.sent <= b.received - b.sent ? a : b);
  return best.at - (best.sent + best.received) / 2;
}


export type Phase = 'waiting' | 'setup' | 'sync' | 'countdown' | 'playing' | 'paused' | 'done' | 'closed';
type Event = 'join' | 'bothReady' | 'start' | 'heard' | 'pause' | 'finish' | 'again' | 'disconnect';
export function advance(phase: Phase, event: Event): Phase {
  if (event === 'disconnect') return 'closed';
  if ((phase === 'waiting' && event === 'join') || (phase === 'done' && event === 'again')) return 'setup';
  if (phase === 'setup' && event === 'bothReady') return 'sync';
  if ((phase === 'sync' || phase === 'paused') && event === 'start') return 'countdown';
  if (phase === 'countdown' && event === 'heard') return 'playing';
  if ((phase === 'countdown' || phase === 'playing') && event === 'pause') return 'paused';
  if (phase === 'playing' && event === 'finish') return 'done';
  return phase;
}

type Link = { send(raw: string): void; close(): void };
type Hooks = {
  refresh(): void; outline(id: number): Promise<number[] | undefined>;
  notes(id: number, pick: PickNotes): Promise<Chart | null>;
  start(at: number, from: number, resume: boolean): void; pause(): void; lobby(): void;
  position(): number; score(): Score; attack(kind: number): void;
};
const problems = {
  missing: 'Player 2 needs a local copy of this song. Pick another song you both have.',
  different: 'These recordings differ. Pick another song you both have.',
  unreadable: 'One copy could not be read. Pick another song.'
};
const blank = (): Score => ({ score: 0, streak: 0, times: 1, health: 600 });
export class Duet {
  host: boolean; code: string; name: string; pick: PickNotes; songs: Track[]; track: Track;
  phase: Phase = 'waiting'; friend = ''; theirs?: PickNotes; ready = false; otherReady = false;
  song?: Song; common?: Track[]; problem = ''; message = ''; pausedBy = ''; different = 0;
  chart: Chart | null = null; other = blank(); ended = false; mine = blank(); battle = false;
  private hooks: Hooks; private link?: Link; private round = 0; private aligned = false;
  private requested = false; private remoteOutline?: number[];
  private checking = false; private busy = false; private pending = new Map<boolean, PickNotes>();
  private trips: Trip[] = []; private sent = -1; private skew = 0; private last = performance.now();
  private heartbeat = this.last; private timeout = 0; private syncingAt = 0; private allowed = limiter(); private indexed = false;
  constructor(host: boolean, code: string, name: string, pick: PickNotes, track: Track, songs: Track[], hooks: Hooks) {
    this.host = host; this.code = code; this.name = name; this.pick = pick; this.track = track;
    this.songs = songs.filter(playable); this.hooks = hooks;
  }
  get closed() { return this.phase === 'closed'; }
  private step(event: Event) { this.phase = advance(this.phase, event); }
  private update() { this.hooks.refresh(); }
  private send(m: Message) { if (!this.closed) this.link?.send(JSON.stringify(m)); }
  private lose = () => this.close(!this.friend ? 'Could not connect. Check the code and both internet connections.'
    : ['countdown', 'playing', 'paused'].includes(this.phase) ? 'Connection lost. You can keep playing alone.' : 'Connection lost. The room has closed.');
  close(message = '') {
    if (this.closed) return;
    if (!message) this.send({ k: 'bye' });
    this.step('disconnect'); clearInterval(this.timeout); this.message = message;
    this.pending.clear(); this.link?.close(); this.link = undefined; this.update();
  }
  async connect() {
    // No network, identity or ICE gathering before an explicit Create or Join.
    try {
      const [{ joinRoom, setRelayConnectivity }, roomId] = await Promise.all([import('trystero'), hash('faceplate|' + this.code)]);
      if (this.closed) return;
      setRelayConnectivity('auto');
      const room = joinRoom({ appId: 'faceplate-game', password: this.code, identity: 'none', maxUsers: 2,
        relayConfig: { urls: ['wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.snort.social', 'wss://nostr-01.yakihonne.com', 'wss://relay2.angor.io'] },
        maxReceiveBytes: maxBytes, rtcConfig: { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] } }, roomId);
      let peer = '';
      const action = room.makeAction<string>('duet');
      this.link = {
        send: raw => { if (peer) action.send(raw, { target: peer }).catch(this.lose); },
        close: () => { setRelayConnectivity('offline'); void room.leave().catch(() => {}); }
      };
      room.onError(e => {
        if (e.code === 'room-full' && !this.host && !peer) this.close('That room already has two players.');
        if (e.code === 'identity-failed') this.lose();
      });
      room.onPeerJoin(({ peerId }) => {
        if (peer || this.closed) return;
        peer = peerId; this.attach(this.link!);
        // Both seats are taken. Stop advertising the room, even during a long game.
        setRelayConnectivity('offline');
      });
      room.onPeerLeave(({ peerId }) => { if (peer === peerId) this.lose(); });
      action.onMessage((raw, { peerId }) => { if (peerId === peer) this.receive(raw); });
      this.timeout = window.setInterval(() => this.tick(), 150);
      await room.ready;
    } catch { this.lose(); }
  }
  attach(link: Link) {
    this.link = link; this.last = performance.now();
    this.send({ k: 'hello', host: this.host, name: this.name, version: VERSION });
  }
  private tick() {
    const now = performance.now();
    if (now - this.last > (this.friend ? 8000 : this.host ? 300000 : 45000)) return this.lose();
    if (!this.friend) return;
    if (this.phase === 'sync' && now - this.syncingAt > 15000) return this.lose();
    if (now - this.heartbeat > 1500) { this.heartbeat = now; this.send({ k: 'alive' }); }
    if (this.phase === 'playing') {
      this.mine = this.hooks.score(); this.send({ k: 'score', round: this.round, value: this.mine }); this.update();
    }
  }
  private async index(guest?: Set<string>) {
    const { tokens, common } = await catalog(this.songs, this.code, guest, () => this.closed);
    if (this.closed) return;
    if (!guest) this.send({ k: 'library', hashes: tokens });
    else { this.common = common; this.update(); }
  }
  private reset(song: Song) {
    this.round++; this.song = song; this.ready = this.otherReady = this.aligned = this.ended = false;
    this.requested = false; this.different = 0; this.remoteOutline = undefined;
    this.theirs = undefined; this.chart = null; this.other = blank(); this.mine = blank();
    this.message = this.problem = ''; this.pending.clear();
  }
  select(track: Track) {
    if (!this.host || this.phase !== 'setup' || this.ready || !playable(track)) return;
    this.track = track;
    const { title, artist, dur } = track, song = { title, artist, dur };
    this.reset(song);
    this.send({ k: 'song', round: this.round, song });
    this.measure(); this.update();
  }
  private problemWith(why: keyof typeof problems) {
    this.problem = problems[why]; this.send({ k: 'problem', round: this.round, why }); this.update();
  }
  private async measure(): Promise<void> {
    if (this.checking) return;
    const round = this.round;
    this.checking = true;
    const data = await this.hooks.outline(this.track.id).catch(() => undefined);
    this.checking = false;
    if (this.closed) return;
    if (round !== this.round) {
      if (!this.problem && (this.host || this.remoteOutline)) return this.measure();
      return;
    }
    if (!data || data.length < 140) return this.problemWith('unreadable');
    if (this.host) return this.send({ k: 'outline', round, data });
    const lag = offset(this.remoteOutline!, data);
    if (lag === null) return this.problemWith('different');
    this.different = lag; this.aligned = true; this.choose(this.pick);
  }
  choose(pick: PickNotes) {
    if (this.ready || this.phase !== 'setup' || !this.aligned) return;
    this.pick = pick; this.chart = null; this.requested = true; this.message = '';
    this.send({ k: 'pick', round: this.round, choice: pick });
    if (this.host) this.load(pick, false);
    this.update();
  }
  // Keep at most one native job running and one queued choice for each player.
  private async load(pick: PickNotes, remote: boolean) {
    this.pending.set(remote, pick);
    if (this.busy) return;
    this.busy = true;
    while (this.pending.size && !this.closed) {
      const [other, choice] = this.pending.entries().next().value!, round = this.round;
      this.pending.delete(other);
      const raw = await this.hooks.notes(this.track.id, choice).catch(() => null);
      if (this.closed || round !== this.round || this.pending.has(other)) continue;
      const l = choice.level;
      const chart = raw && raw.levels[l] && raw.levels[l]!.length >= (raw.made ? 30 : 60) ? raw : null;
      if (other) {
        // Only send the chosen level. Never forward the original bridge object.
        const c = chart && { bpm: chart.bpm, bar: chart.bar, beats: chart.beats, bars: chart.bars ?? [], stars: chart.stars ?? [], solos: chart.solos ?? [],
          made: !!chart.made, levels: [0, 1, 2, 3].map(i => i === l ? chart.levels[l] : null) };
        const safe = c && validChart(c, l, this.track.dur) && JSON.stringify(c).length < maxBytes - 512;
        this.send({ k: 'notes', round, choice, chart: safe ? c : null });
      } else {
        this.chart = chart;
        this.message = chart ? '' : 'Not enough notes. Try another instrument or level.';
        this.update();
      }
    }
    this.busy = false;
  }
  /** The host picks between a duet and a battle. The start says it again, so both sides always play the same thing. */
  fight(on: boolean) { if (!this.host || this.phase !== 'setup' || this.ready) return; this.battle = on; this.send({ k: 'mode', round: this.round, battle: on }); this.update(); }
  attack(kind: number) { if (this.phase === 'playing' && !this.ended) this.send({ k: 'attack', round: this.round, kind }); }
  markReady() {
    if (!this.chart || this.problem || this.ready || this.phase !== 'setup') return;
    this.ready = true; this.send({ k: 'ready', round: this.round }); this.sync(); this.update();
  }
  private sync() {
    if (!(this.ready && this.otherReady) || this.phase !== 'setup') return;
    this.step('bothReady'); this.syncingAt = performance.now(); this.trips = [];
    if (this.host) this.probe();
  }
  private probe() {
    this.sent = performance.now();
    this.send({ k: 'ping', sent: this.sent });
  }
  private schedule() {
    const resume = this.phase === 'paused', from = resume ? Math.max(0, this.hooks.position()) : 0;
    const at = performance.now() + (resume && from > 0 ? 1800 : 3500);
    this.send({ k: 'start', round: this.round, at: at + this.skew, from, battle: this.battle });
    this.start(at, from);
  }
  private start(at: number, from: number) {
    const resume = this.phase === 'paused';
    this.step('start');
    // A late intro in our file requires starting it earlier. On resume seek both copies to the same note.
    const local = from + this.different;
    this.hooks.start(from ? at + Math.max(0, -local) * 1000 : at - this.different * 1000, from ? Math.max(0, local) : 0, resume);
  }
  heard() { this.step('heard'); }
  pause(remote = false) {
    const before = this.phase; this.step('pause');
    if (before === this.phase) return;
    this.pausedBy = remote ? this.friend : 'You';
    if (!remote && !this.ended) this.send({ k: 'pause', round: this.round });
    this.hooks.pause(); this.update();
  }
  resume() {
    if (this.phase !== 'paused') return;
    // One release can have a longer tail. A player already on results cannot resume us.
    if (this.ended) {
      this.step('start');
      return this.hooks.start(performance.now() + 1800, Math.max(0, this.hooks.position()), true);
    }
    if (this.host) this.schedule();
    else this.send({ k: 'resume', round: this.round });
  }
  finish() {
    if (this.phase !== 'playing') return;
    this.step('finish'); this.mine = this.hooks.score();
    this.send({ k: 'end', round: this.round, value: this.mine }); this.update();
  }
  again(next: boolean) {
    if (this.phase !== 'done' || !this.ended) return;
    if (!this.host) { this.send({ k: next ? 'next' : 'rematch', round: this.round }); return; }
    this.step('again'); this.ready = false; this.hooks.lobby();
    const index = this.common?.findIndex(t => t.id === this.track.id) ?? -1;
    const candidate = this.common?.length ? this.common[(index + 1) % this.common.length] : null;
    const other = next && candidate?.id !== this.track.id ? candidate : null;
    this.select(other || this.track);
    if (next && !other) this.message = 'No other shared songs found.';
  }
  receive(raw: unknown) {
    if (this.closed) return;
    const now = performance.now();
    if (typeof raw !== 'string' || raw.length > maxBytes) return this.lose();
    const m = decode(raw);
    if (!m || !this.allowed(now, raw, ['song', 'pick', 'notes', 'outline', 'library'].includes(m.k)))
      return this.close('Your friend sent unexpected game data. The room has closed.');
    this.last = now;
    if (m.k === 'bye') return this.close(['countdown', 'playing', 'paused'].includes(this.phase)
      ? 'Your friend left. You can keep playing alone.' : 'Your friend left the room.');
    if (m.k === 'hello') {
      if (this.friend || m.host === this.host) return this.close('This room needs one host and one guest.');
      if (m.version !== VERSION) return this.close('Different game versions. Update Faceplate on both PCs and try again.');
      this.friend = m.name; this.step('join');
      if (this.host) this.select(this.track); else void this.index();
      return this.update();
    }
    if (!this.friend) return this.lose();
    if (m.k === 'library' && this.host && !this.indexed) { this.indexed = true; void this.index(new Set(m.hashes)); }
    if (m.k === 'ping' && !this.host) this.send({ k: 'pong', sent: m.sent, at: now });
    if (m.k === 'pong' && this.host && this.phase === 'sync' && m.sent === this.sent) {
      this.trips.push({ sent: m.sent, received: now, at: m.at });
      if (this.trips.length < 7) this.probe();
      else { this.skew = clockOffset(this.trips); this.schedule(); }
    }
    if (!('round' in m)) return;
    if (m.k === 'song' && !this.host && m.round === this.round + 1) {
      if (this.phase === 'done' && this.ended) { this.step('again'); this.hooks.lobby(); }
      if (this.phase !== 'setup') return;
      this.reset(m.song);
      const track = this.songs.filter(t => matches(m.song, t)).sort((a, b) => Math.abs(a.dur - m.song.dur) - Math.abs(b.dur - m.song.dur))[0];
      if (!track) return this.problemWith('missing');
      this.track = track;
      return this.update();
    }
    if (m.round !== this.round) return;
    if (this.phase === 'setup') {
      if (m.k === 'problem') this.problem = problems[m.why];
      if (m.k === 'outline' && !this.host && !this.remoteOutline && !this.problem) { this.remoteOutline = m.data; void this.measure(); }
      if (m.k === 'pick' && !this.otherReady && !this.problem) {
        this.theirs = m.choice;
        if (this.host) {
          if (!this.aligned) { this.aligned = true; this.choose(this.pick); }
          this.load(m.choice, true);
        }
      }
      if (m.k === 'notes' && !this.host && this.requested && same(this.pick, m.choice) && !this.ready) {
        this.requested = false;
        if (m.chart && validChart(m.chart, this.pick.level, this.song!.dur)) this.chart = shiftChart(m.chart, this.pick.level, this.different, this.track.dur);
        if (!this.chart) this.load(this.pick, false);
      }
      if (m.k === 'ready' && this.theirs && this.aligned) { this.otherReady = true; this.sync(); }
    }
    if (m.k === 'start' && !this.host && (this.phase === 'sync' || this.phase === 'paused')) {
      if (m.at < now || m.at > now + 5000 || (this.phase === 'sync' ? m.from !== 0 : Math.abs(m.from + this.different - this.hooks.position()) > 4))
        return this.close('Could not line up the starts. Try making a new room.');
      this.battle = m.battle; this.start(m.at, m.from);
    }
    if (m.k === 'mode' && !this.host && this.phase === 'setup') this.battle = m.battle;
    if (m.k === 'attack' && this.battle && ['playing', 'paused', 'countdown'].includes(this.phase)) this.hooks.attack(m.kind);
    if (m.k === 'pause' && !this.ended) this.pause(true);
    if (m.k === 'resume' && this.host) this.resume();
    if ((m.k === 'score' || m.k === 'end') && !this.ended && ['playing', 'paused', 'countdown', 'done'].includes(this.phase)) {
      this.other = m.value; this.ended = m.k === 'end';
    }
    if ((m.k === 'rematch' || m.k === 'next') && this.host) this.again(m.k === 'next');
    this.update();
  }
}
