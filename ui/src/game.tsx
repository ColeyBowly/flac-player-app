import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Career, Practice, Stars, clock, unlock, withOlder, type Entry } from './gamePanels';
import { practiceChart, type Loop } from './practice';
import { Duet, roomCode, playable } from './duet';
import { Invite, Lobby, Compare, Rival } from './duetPanels';
import { Stage } from './stage';
import { Crowd, Part as Player, choruses } from './crowd';
import { Boss, BOSSES, DARK, DOUBLE, FAST, Fighter, FLIP, SHAKE, STRING } from './battle';
import { PickBoss, Versus } from './battlePanels';
import './battle.css';
import { live } from './bridge';
import { act, artUrl, current, currentQ, theme, pal, playing, prefs, say, setPrefs, status, stream, SERVICES, tab, tracks, splitting, notes, type GamePrefs, type Part, type Track } from './state';
import { LANES, LEVELS, Neck, Round, type Chart } from './highway';
import type { Audio } from './vis/audio';

/** The song being played as a game, or nothing. */
export const game = signal<Track | null>(null);
let activeRound: Round | null = null;
/** Live readout for a scored run. Practice, calibration and watch mode stay private. */
export const gameScore = () => activeRound?.snapshot ?? null;
export function openGame() {
  if (stream.value.active) return say(`The game reads the whole song before you play, so it needs one of your own files. ${SERVICES[stream.value.service]} only sends the sound as it plays.`, true);
  const t = current.value; if (!t) return say('Pick a song first, then start the game');
  if (t.dur > 900) return say('The game works with songs up to 15 minutes long', true);
  act('mixGame', { on: true });
  tab.value = 'local'; game.value = t;
}
export function closeGame() { if (game.value) act('mixGame', { on: false }); game.value = null; }
const setGame = (g: Partial<GamePrefs>) => setPrefs({ game: { ...prefs.value.game, ...g } });
const bestKey = (t: Track, level: number, g: GamePrefs) => `${t.artist}|${t.title}|${Math.round(t.dur)}|${level}${g.strum ? 's' : ''}${g.part === 'everything' ? '' : '|' + g.part}`;
const PARTS: [Part, string, string][] = [['everything', 'Everything', 'Follows whatever stands out in the whole song'], ['guitar', 'Guitar', 'The lead and rhythm guitar, or keys where there is none'], ['bass', 'Bass', 'The bass line'], ['drums', 'Drums', 'Kick, snare, toms and cymbals each have a target'], ['vocals', 'Vocals', 'Every sung syllable, higher notes to the right']];
const KIT = [['Kick', 'Snare', 'Cymbals'], ['Kick', 'Snare', 'Toms', 'Cymbals'], ['Kick', 'Snare', 'Toms', 'Hi-hat', 'Crash'], ['Kick', 'Snare', 'Toms', 'Hi-hat', 'Crash']];
// What every kind of controller can do, as one set of numbers: buttons are 0 and up, each way a stick can lean is 100 and up, and a round pad read as one axis is 200 and up.
const rest: Record<string, number[]> = {};
function pressed(p: Gamepad): Set<number> { const o = new Set<number>(), r = rest[p.id + p.index] ??= [...p.axes]; p.buttons.forEach((b, i) => { if (b.pressed || b.value > .4) o.add(i); });
  p.axes.forEach((v, a) => { if (Math.abs(r[a]) > 1.05) { if (v <= 1.01) { const k = Math.round((v + 1) * 3.5) & 7; o.add(200 + k); if (k & 1) { o.add(200 + k - 1); o.add(200 + (k + 1 & 7)); } } } else if (Math.abs(v - r[a]) > .55) o.add(100 + a * 2 + (v > r[a] ? 1 : 0)); }); return o; }
const SETUP = ['the green fret', 'the red fret', 'the yellow fret', 'the blue fret', 'the orange fret', 'strum up', 'strum down', 'the button for power'], GUITAR = [0, 1, 3, 2, 4, 12, 13, 8], PAD = [6, 4, 5, 7, 0, 12, 13, 8];
const show = (k: string) => k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k.replace('Arrow', '');
const AHEAD = [2.3, 2, 1.7, 1.4], SPEEDS = [['Slow', 1.35], ['Normal', 1], ['Fast', .75]] as const, LEAD = 2.2;
type Phase = 'battle' | 'friend' | 'career' | 'practice' | 'menu' | 'play' | 'pause' | 'done' | 'tune';
/** Measuring delays. First the player taps along to clicks with nothing to look at, then to silent notes. Both answers include the player's own habit, which is what makes them right. */
interface Tune { step: 'sound' | 'picture' | 'result'; taps: number; again: boolean; shift: number; video: number }
const TICK = .75, TICK0 = 1.5, WARM = 3, TAPS = 12, SILENT: Chart = { bpm: 80, bar: 0, beats: Array.from({ length: 80 }, (_, i) => TICK0 + i * TICK), levels: [Array.from({ length: 80 }, (_, i) => [TICK0 + i * TICK, 4, 0]).flat()] };
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const cap = (v: number) => Math.max(-300, Math.min(500, Math.round(v)));

export function Game({ audio }: { audio: Audio }) {
  const room = useRef<Duet | null>(null), [, redraw] = useState(0), d = room.current;
  const original = game.value!, t = d?.track ?? original, o = prefs.value.game, canvas = useRef<HTMLCanvasElement>(null), [charts, setCharts] = useState<Record<string, Chart>>({}), [problem, setProblem] = useState(''), [setup, setSetup] = useState(-1), [guitar, setGuitar] = useState(false), [phase, setPhase] = useState<Phase>('menu'), [auto, setAuto] = useState(false), [bind, setBind] = useState(-1), [record, setRecord] = useState(false), [tune, setTune] = useState<Tune | null>(null);
  const [rows, setRows] = useState<Entry[]>([]), stage = useRef<HTMLCanvasElement>(null), players = useRef<HTMLCanvasElement>(null), ahead = useRef<HTMLCanvasElement>(null);
  const total = rows.reduce((n, e) => n + e.result.stars, 0);
  const personal = (level: number) => {
    const old = o.best[bestKey(t, level, o)], run = rows.find(e => e.id === t.id && e.result.part === o.part && e.result.level === level)?.result;
    return run && (!old || run.score >= old.score) ? run : old;
  };
  const refresh = () => act<Entry[]>('career').then(v => { if (here.current && v) setRows(withOlder(v, prefs.peek().game.best, tracks.peek())); });
  const score = useRef<HTMLElement>(null), times = useRef<HTMLElement>(null), streak = useRef<HTMLElement>(null), fuel = useRef<HTMLElement>(null), hint = useRef<HTMLElement>(null), bar = useRef<HTMLElement>(null), count = useRef<HTMLDivElement>(null), solo = useRef<HTMLDivElement>(null);
  // Everything the frame loop and the keys share. Not state, since it changes hundreds of times a second.
  const m = useRef({ lag: 0, cue: null as { at: number; from: number } | null, practice: null as ReturnType<typeof practiceChart> | null, total, tune: null as Tune | null, taps: [] as number[], back: 'menu' as Phase, phase: 'menu' as Phase, now: 0, last: 0, round: null as Round | null, asked: false, wait: 0, stuck: 0, started: false, auto: false, neck: null as Neck | null, pads: {} as Record<string, Set<number>>, axes: {} as Record<string, readonly number[]>, whammy: 0, padded: false, setup: -1, made: [] as number[], bind: -1, end: 0, chart: null as Chart | null,
    lines: [] as { t: number; text: string }[], chorus: [] as [number, number][], crowd: null as Crowd | null, band: null as { guitar: Player; bass: Player; drums: Player } | null, solo: 0,
    me: null as Fighter | null, boss: null as Boss | null, ko: 0, hits: 0, misses: 0, shot: null as { kind: number; yours: boolean; at: number } | null }).current;
  if (import.meta.env.VITE_PEEK) Object.assign(window, { peek: m, prefs }); // only in builds made for testing
  const go = (p: Phase) => {
    activeRound = !m.practice && !m.auto && (p === 'play' || p === 'pause' || p === 'done') ? m.round : null;
    if (m.practice && (p === 'menu' || p === 'practice')) { act('endPractice'); m.round = null; if (p === 'menu') m.practice = null; }
    m.phase = p; setPhase(p);
  };
  // Who sings along when, and a copy of the player's part to take out when they miss. Both are made while the menu is open.
  const [words, setWords] = useState(0), used = d?.pick.part ?? o.part;
  useEffect(() => { let dead = false; m.lines = []; m.chorus = []; setWords(0); act<{ lines: { t: number; text: string }[] | null }>('lyrics', { id: t.id, title: t.title, artist: t.artist, album: t.album, dur: t.dur, online: prefs.peek().lyricOnline, again: false }).catch(() => null).then(v => { if (dead) return; const by = prefs.peek().lyricShift[`${t.artist}|${t.title}`] ?? 0; m.lines = (v?.lines ?? []).map(l => ({ ...l, t: l.t - by })); m.chorus = choruses(m.lines, t.dur); setWords(t.id); }); return () => { dead = true; }; }, [t.id]);
  useEffect(() => { if (words === t.id && t.dur <= 900 && (o.cut !== false || o.crowd !== false)) act('gameSound', { id: t.id, part: used, chorus: o.crowd === false ? [] : m.chorus }); }, [words, t.id, used, o.cut !== false || o.crowd !== false]);
  m.bind = bind; m.setup = setup; m.tune = tune; const net = notes.value, made = net.parts.length > 0, of = (p: Part, l: number) => { const c = charts[p + l] ?? charts[p]; return c?.levels[l] ? c : null; }, chart = of(o.part, o.level), thin = !!chart && chart.levels[o.level]!.length < (chart.made ? 30 : 60), rough = !!chart && !chart.made && net.parts.includes(o.part); m.chart = d?.chart ?? m.practice?.chart ?? chart; m.total = total;

  useEffect(() => { let dead = false; refresh(); if (playing.value) act('toggle');
    act<boolean>('guitar').then(v => { if (!dead && v) { setGuitar(true); if (!prefs.value.game.strum) setGame({ strum: true }); } });
    return () => { dead = true; }; }, [original.id]);
  // What was picked is made first. While the menu stays open the other levels of that instrument follow, so changing the level is instant.
  const asked = useRef(new Set<string>()).current, here = useRef(true), busy = useRef(false), had = useRef(net.parts); useEffect(() => () => { here.current = false; }, []);
  // Chance decides a lot about the guitar's notes, so there are a few versions, and the one picked for a song is remembered.
  const [take, setTake] = useState(0), taken = useRef(0); useEffect(() => { let dead = false; act<number>('take', { id: t.id }).then(v => { if (!dead) setTake(taken.current = v ?? 0); }).catch(() => {}); return () => { dead = true; }; }, [t.id]);
  const pickTake = (n: number) => { if (n === taken.current) return; setTake(taken.current = n); act('take', { id: t.id, take: n }).then(() => { for (const k of [...asked]) if (k.startsWith('guitar')) asked.delete(k); setCharts(a => Object.fromEntries(Object.entries(a).filter(([k]) => !k.startsWith('guitar')))); const level = prefs.peek().game.level; return act<string | null>('chartKept', { id: t.id, part: 'guitar', level }).then(v => { if (v && here.current && taken.current === n) setCharts(a => ({ ...a, ['guitar' + level]: JSON.parse(v) })); }); }).catch(() => {}); };
  useEffect(() => {
    if (phase !== 'menu' && phase !== 'battle') return;
    // The download finished while this was open, so the simpler notes it had for those instruments go.
    const fresh = net.parts.filter(p => !had.current.includes(p)); had.current = net.parts; if (fresh.some(p => charts[p as Part])) return setCharts(a => Object.fromEntries(Object.entries(a).filter(([k]) => !fresh.includes(k))));
    if (busy.current) return; if (made && o.part === 'everything') return setGame({ part: 'guitar' });
    const own = net.parts.includes(o.part), mine = own ? [...[o.level, 3, 2, 1, 0].map(l => [o.part, l] as const), ...(['guitar', 'bass', 'drums'] as const).filter(p => net.parts.includes(p)).map(p => [p, 3] as const)] : [[o.part, o.level] as const, ...(made ? [] : (['everything', 'guitar', 'bass', 'drums', 'vocals'] as const).map(p => [p, 3] as const))];
    const next = mine.find(([p, l]) => !of(p, l) && !asked.has(own ? p + l : p)); if (!next) return; const [part, level] = next, key = own ? part + level : part; busy.current = true; asked.add(key); const from = taken.current;
    act<string>('chart', { id: t.id, part, level }).then(v => { busy.current = false; if (!here.current) return; if (part === 'guitar' && from !== taken.current) { asked.delete(key); setCharts(a => ({ ...a })); return; } if (v) { const c: Chart = JSON.parse(v), late = !own && !c.made && notes.value.parts.includes(part); setCharts(a => late ? { ...a } : { ...a, [c.made ? part + level : part]: c }); } else { if (part === 'everything' || made) setProblem('This song could not be read.'); setCharts(a => ({ ...a })); } });
  }, [charts, o.part, o.level, phase, net.parts.join()]);

  const begin = (watch: boolean, loop?: Loop, selected = chart, boss = -1) => {
    const chart = selected;
    if (!chart || !chart.levels[prefs.value.game.level] || stream.value.active) return;
    m.practice = loop ? practiceChart(chart, o.level, t.rate || 44100, loop) : null;
    const c = m.chart = m.practice?.chart ?? chart; if (playing.value) act('toggle'); const g = prefs.value.game, r = m.round = new Round(c.levels[g.level]!, LANES[g.level], g.strum && !watch && g.part !== 'drums', c, g.strum && g.part !== 'drums'), neck = m.neck!;
    // Everybody else on stage plays their own notes when those were written before, and the beat when not.
    const crowd = m.crowd = loop ? null : new Crowd((what, args) => { act(what, args); }, g.crowd !== false, g.cut !== false && !watch), track = room.current?.track ?? original, notesOf = (p: 'guitar' | 'bass' | 'drums') => new Player((p === g.part ? c.levels[g.level] : of(p, 3)?.levels[3]) ?? null, c, p);
    m.band = { guitar: notesOf('guitar'), bass: notesOf('bass'), drums: notesOf('drums') }; m.solo = m.ko = m.hits = m.misses = 0; m.shot = null;
    if (!loop) for (const p of ['guitar', 'bass', 'drums'] as const) if (p !== g.part && !of(p, 3) && made) act<string | null>('chartKept', { id: track.id, part: p, level: 3 }).then(v => { if (v && m.band && m.round === r) m.band[p] = new Player(JSON.parse(v).levels[3], c, p); });
    r.onQuiet = why => crowd?.quiet(why, m.now);
    const versus = !loop && !watch && (boss >= 0 || !!room.current?.battle), pace = r.notes.length / Math.max(20, r.notes[r.notes.length - 1].at - r.notes[0].at), me = m.me = versus ? new Fighter(pace) : null; m.boss = versus && boss >= 0 ? new Boss(boss, r, pace) : null;
    if (me) { r.onEarn = () => { if (me.earn() !== null) neck.power(false); }; r.onMend = () => { if (!r.broken.some(n => n)) me.mend(STRING); }; }
    r.onHit = (l, s) => neck.hit(l, s, r.lanes); r.onDrop = () => neck.drop(); r.onPower = on => neck.power(on); const l = c.levels[g.level]!; m.end = l[l.length - 3] + l[l.length - 1] + 2; m.now = -LEAD; m.asked = m.started = false; m.wait = m.stuck = 0; m.auto = watch; setAuto(watch); setRecord(false); go('play'); (document.activeElement as HTMLElement)?.blur?.(); };
  const tuneTo = (step: Tune['step'], more: Partial<Tune> = {}) => { const g = prefs.value.game; m.taps = []; m.started = false; m.stuck = 0; if (playing.value) act('stop'); setTune({ shift: g.shift, video: g.video, ...m.tune, step, taps: 0, again: false, ...more }); m.now = -.5; go('tune');
    if (step === 'sound') setTimeout(() => act('ticks'), 120); if (step === 'picture') m.round = new Round(SILENT.levels[0]!, 5, false, SILENT); (document.activeElement as HTMLElement)?.blur?.(); };
  const tuneOver = (save: boolean) => { if (m.tune?.step === 'sound') act('stop'); if (save && m.tune) { setGame({ shift: m.tune.shift, video: m.tune.video }); say('Timing saved'); } setTune(null); m.round = null; go('menu'); };
  const tap = (stamp: number) => { const q = m.tune; if (m.phase !== 'tune' || !q || q.step === 'result' || !m.started) return; const at = m.now + Math.max(-.05, Math.min(.05, (stamp - m.last) / 1000)); if (at < TICK0 - .3) return;
    // Late by anything up to most of a click. A little early is a person, not a delay.
    let e = ((at - TICK0) % TICK + TICK) % TICK; if (e > TICK - .2) e -= TICK; m.taps.push(e * 1000); if (q.step === 'picture') m.neck!.hit(2, true, 5); const n = m.taps.length - WARM; if (n < TAPS) { setTune({ ...q, taps: Math.max(0, n), again: false }); return; }
    const kept = m.taps.slice(WARM), mid = middle(kept), loose = middle(kept.map(v => Math.abs(v - mid))); if (loose > 45) return tuneTo(q.step, { again: true });
    if (q.step === 'sound') { act('stop'); tuneTo('picture', { shift: cap(mid) }); } else { m.round = null; setTune({ ...q, step: 'result', video: cap(mid) }); } };
  const leave = () => {
    room.current?.close(); room.current = null; m.cue = null; m.round = null; go('menu');
  };
  const cue = (at: number, from: number) => {
    const duet = room.current!;
    m.cue = { at, from }; m.asked = true; m.started = false; m.stuck = 0;
    m.wait = from ? (at - performance.now()) / 1000 : 0; m.now = from || (performance.now() - at) / 1000;
    go('play'); (document.activeElement as HTMLElement)?.blur?.();
    act<boolean>('cue', { id: duet.track.id, delay: at - performance.now() - m.lag, from }).then(ok => {
      if (!ok && room.current === duet) { duet.close('Your song could not start.'); go('friend'); }
    });
  };
  /** An attack lands on this side. */
  const struck = (kind: number) => { const me = m.me, r = m.round; if (!me || !r) return; me.suffer(kind, m.now); m.shot = { kind, yours: false, at: m.now }; m.crowd?.shout('smash', .5); if (kind === STRING) r.snap(m.now); if (kind === DOUBLE) r.double(m.now + 1, m.now + 9); };
  const attack = () => { const kind = m.me?.fire() ?? null; if (kind === null) return; m.shot = { kind, yours: true, at: m.now }; m.crowd?.shout('zap', .4); if (m.boss) m.boss.me.suffer(kind, m.now); else room.current?.attack(kind); };
  const theirs = () => m.boss ? m.boss.me.health : (room.current?.other.health ?? 600) / 1000;
  const open = (host: boolean, name: string, code: string) => {
    const duet: Duet = new Duet(host, code || roomCode(), name || (host ? 'Player 1' : 'Player 2'),
      { part: o.part, level: o.level }, original, tracks.peek(), {
        refresh: () => { if (here.current) redraw(v => v + 1); },
        outline: id => act<number[]>('outline', { id }),
        notes: async (id, pick) => {
          const v = await act<string>('chart', { id, ...pick });
          return v ? JSON.parse(v) : null;
        },
        start: (at, from, resume) => {
          if (stream.value.active) { duet.close('Stop streaming before starting a game.'); return; }
          if (!resume) { setGame(duet.pick); begin(false, undefined, duet.chart); m.end = duet.track.dur; }
          cue(at, from);
        },
        score: () => ({ score: gameScore()?.score ?? 0, streak: m.round?.streak ?? 0, times: m.round?.times ?? 1, health: Math.round((m.me?.health ?? .6) * 1000) }),
        attack: kind => struck(kind),
        position: () => m.now,
        pause: () => { m.cue = null; act('stop'); go('pause'); },
        lobby: () => { m.round = null; go('friend'); }
      });
    room.current = duet; redraw(v => v + 1); void duet.connect();
  };
  const pause = () => { if (m.phase !== 'play') return;
    if (room.current) {
      if (!room.current.closed) return room.current.pause();
      m.cue = null; act('stop'); return go('pause');
    }
    if (m.asked && live.playing) act('toggle'); go('pause');
  };
  const resume = () => {
    if (room.current) return room.current.closed ? cue(performance.now() + 1600, Math.max(0, m.now)) : room.current.resume();
    m.wait = m.asked ? 1.5 : 0; m.stuck = 0; go('play'); (document.activeElement as HTMLElement)?.blur?.(); };
  const finish = () => { if (m.phase !== 'play') return; const t = room.current?.track ?? original, r = m.round!; if (m.practice) return go('practice');
    // A last note can still be inside its hit window when the file ends.
    if (m.now >= t.dur - .35) r.update(t.dur + .15, m.auto);
    m.crowd?.stop();
    if (!m.auto && !m.me && r.hit + r.missed === r.notes.length) {
      const g = prefs.value.game;
      act<boolean>('gameResult', { id: t.id, result: { part: g.part, level: g.level, score: Math.round(r.score), accuracy: r.accuracy, streak: r.best, fullCombo: r.fullCombo, stars: r.stars } }).then(best => {
        if (best && here.current) { if (m.round === r && Math.round(r.score) >= (g.best[bestKey(t, g.level, g)]?.score ?? 0)) setRecord(true); refresh(); }
      });
    }
    room.current?.finish(); go('done'); };

  useEffect(() => {
    let neck: Neck; try { neck = m.neck = new Neck(canvas.current!); } catch (e) { say((e as Error).message, true); closeGame(); return; }
    const showStage = new Stage(stage.current!, players.current!, ahead.current!); let raf = 0; m.last = performance.now();
    const heard = (stamp: number) => m.now + Math.max(-.05, Math.min(.05, (stamp - m.last) / 1000)) - prefs.value.game.shift / 1000;
    const laneOf = (i: number) => { const n = m.round?.lanes ?? 5; return i >= 0 && i < n && prefs.value.game.lefty ? n - 1 - i : i; };
    const press = (l: number, stamp: number) => { if (m.phase === 'play' && !m.auto && m.wait <= 0) m.round!.press(l, heard(stamp)); else if (m.round && m.phase === 'play' && !m.auto) m.round.held[l] = true; };
    const release = (l: number, stamp: number) => m.round?.release(l, heard(stamp)), ignite = () => { if (m.phase === 'play' && !m.auto) { if (m.me) attack(); else m.round!.ignite(); } };
    const strike = (stamp: number) => { if (m.phase === 'play' && !m.auto && m.round!.strum && m.wait <= 0) m.round!.strike(heard(stamp)); };
    const frame = (stamp: number) => {
      const t = room.current?.track ?? original;
      raf = requestAnimationFrame(frame); const dt = Math.min(.1, (stamp - m.last) / 1000); m.last = stamp; m.whammy -= dt * 1000; pads(stamp); const r = m.round, c = m.chart;
      if (m.phase === 'tune') { const q = m.tune, g = prefs.value.game; if (!q || q.step === 'result') return neck.clear();
        if (q.step === 'sound') { neck.clear(); if (live.playing && live.position > 0 && (m.started || live.position < 3)) { const off = live.position - m.now - dt; m.now += dt; m.now += !m.started || Math.abs(off) > .15 ? off : off * Math.min(1, dt * 5); m.started = true; m.stuck = 0; if (m.now > 50) tuneTo('sound'); } else if ((m.stuck += dt) > 6) { say('The clicks did not play', true); tuneOver(false); } }
        else { m.started = true; m.now += dt; if (m.now > 55) tuneTo('picture'); else if (r) neck.draw(m.now, dt, r, SILENT, 1.7, pal.value, 0, null, g.lefty, g.camera); }
        return; }
      if (m.phase === 'menu' || m.phase === 'friend' || m.phase === 'career' || m.phase === 'practice' || m.phase === 'battle') { showStage.hide(); neck.clear(); return; } if (!r || !c) return;
      if (m.phase === 'play') {
        if (m.cue) {
          const { at, from } = m.cue, left = (at - performance.now()) / 1000;
          m.wait = from > 0 ? Math.max(.01, left) : 0;
          m.now = from || Math.min(0, -left);
          if (left <= 0 && live.playing && live.position > from && live.position < from + 2) {
            // The engine primes the file and device during the count-in. Learn the remaining
            // output delay from the audible clock for the next start on this PC.
            m.lag = Math.max(0, Math.min(100, m.lag - (left + live.position - from) * 1000));
            m.started = true; m.now = live.position; m.wait = 0; m.cue = null; room.current!.heard();
          } else if (left < -6) { act('stop'); room.current!.close('The song did not start.'); go('friend'); }
        } else if (m.wait > 0) { if ((m.wait -= dt) <= 0 && !live.playing) act('toggle'); }
        else if (!m.started) {
          // Count in, ask for the song, then wait at the start line until it can really be heard.
          m.now = Math.min(0, m.now + dt); if (!m.asked && m.now > -.12) { m.asked = true; const q = currentQ.value; if (m.practice) act('practice', { id: t.id, loop: m.practice.loop }); else if (current.value?.id === t.id && q != null) act('playQ', { q }); else act('playTracks', { ids: [t.id], start: 0 }); }
          if (m.asked && live.playing && (!m.practice || live.duration === 0) && live.position > 0 && live.position < 1.5) { m.started = true; m.now = live.position; } else if (m.asked && (m.stuck += dt) > 6) { say('The song did not start', true); go('menu'); }
        } else if (m.practice) {
          const p = m.practice;
          if (stream.value.active || live.duration > 0) return go('menu');
          if (live.playing) {
            m.stuck = 0;
            const now = live.position - p.elapsed;
            const drift = now - m.now - dt;
            m.now += dt + (Math.abs(drift) > .06 ? drift : drift * Math.min(1, dt * 10));
            if (m.now >= p.block + .65) {
              const blocks = Math.floor((m.now - .65) / p.block);
              p.elapsed += p.block * blocks; m.now -= p.block * blocks;
              r.repeat(p.block);
            }
          } else if ((m.stuck += dt) > .35) go('pause');
        } else if (live.playing && current.value?.id === t.id) { m.stuck = 0; if (live.position < m.now - 5) { finish(); return; } const off = live.position - m.now - dt; m.now += dt; m.now += Math.abs(off) > .15 ? off : off * Math.min(1, dt * 5); if (m.now > m.end) finish(); }
        else if ((m.stuck += dt) > .35) { if (m.now > m.end - 2.5 || current.value?.id !== t.id) finish(); else if (m.phase === 'play') pause(); }
        const seen = m.now + (prefs.value.game.video - prefs.value.game.shift) / 1000; if (m.phase === 'play') r.update(m.auto ? seen : m.now - prefs.value.game.shift / 1000, m.auto, m.whammy > 0);
        const me = m.me; m.crowd?.update(m.now, dt, r, m.chorus, m.started && live.playing);
        if (me && m.phase === 'play') {
          for (; m.hits < r.hit; m.hits++) me.note(true, m.now); for (; m.misses < r.missed; m.misses++) me.note(false, m.now); if (!me.has(STRING, m.now)) r.broken.fill(0);
          const shot = m.boss?.update(m.now) ?? null; if (shot !== null && !m.ko) struck(shot);
          // The last blow gets a moment to be enjoyed before the song stops.
          if (!m.ko && (me.down || theirs() <= 0)) { m.ko = m.now + 2.6; if (!me.down) m.crowd?.celebrate(.6); else m.crowd?.shout('boo', .4); } if (m.ko && m.now > m.ko) { finish(); act('stop'); }
        }
      }
      const g = prefs.value.game;
      if (g.stage === false) showStage.hide(); else if (m.phase === 'play') { const s = r.solo(m.now), w = m.crowd, on = m.started && live.playing, words = m.lines.length ? +singingAt(m.lines, m.now) : on && audio.voice > .3 ? 1 : 0; showStage.draw({ t: m.now, dt, streak: r.streak, solo: !!s && !s.over && m.now > s.from - .4, sing: on ? words : 0, mood: w?.mood ?? .3, cheer: w?.cheer ?? 0, fail: w?.fail ?? 0, chorus: !!w?.sings(m.now, m.chorus), playing: on, band: m.band }, c, theme.value.scene ?? 'none'); }
      neck.gem = unlock[g.gem ?? 0] <= m.total ? g.gem ?? 0 : 0;
      neck.road = unlock[g.road ?? 0] <= m.total ? g.road ?? 0 : 0;
      r.progress = m.phase === 'done' ? 1 : Math.max(0, Math.min(1, m.practice ? m.now % m.practice.period / m.practice.period : m.now / t.dur));
      const hurt = (k: number) => !!m.me?.has(k, m.now); neck.trouble.shake = hurt(SHAKE); neck.trouble.dark = hurt(DARK);
      neck.draw(m.now + (g.video - g.shift) / 1000, dt, r, c, AHEAD[g.level] * g.speed / (hurt(FAST) ? 1.7 : 1), pal.value, audio.beat, m.padded ? null : hurt(FLIP) ? g.keys.slice(0, r.lanes).reverse().map(show) : g.keys.map(show), g.lefty !== hurt(FLIP), g.camera);
      if (score.current) { const put = (e: HTMLElement | null, v: string) => { if (e && e.textContent !== v) e.textContent = v; }; put(score.current, m.practice ? String(Math.floor((m.practice.elapsed + Math.max(0, m.now)) / m.practice.period) + 1) : Math.round(r.score).toLocaleString('en-US')); put(times.current, String(r.stars)); put(hint.current, m.padded ? 'Power ready' : 'Space for power'); put(streak.current, String(r.streak)); bar.current!.style.transform = `scaleX(${r.progress})`;
        const n = m.phase !== 'play' ? '' : m.wait > 0 ? String(Math.ceil(m.wait * 2)) : !m.started && m.now < -.05 ? String(m.cue ? Math.ceil(-m.now) : Math.ceil(-m.now / LEAD * 3)) : ''; put(count.current, n);
        const s = m.phase === 'play' && !m.me ? r.solo(m.now) : null, box = solo.current!, look = !s ? '' : s.over ? 'over' : 'on'; if (box.dataset.solo !== look) box.dataset.solo = look;
        if (s) { const heard = s.got + s.lost, share = Math.floor((s.over ? s.got / s.total : heard ? s.got / heard : 1) * 100); put(box.children[0] as HTMLElement, !s.over ? 'Guitar solo' : share === 100 ? 'Perfect solo' : share >= 85 ? 'Great solo' : 'Solo over'); put(box.children[1] as HTMLElement, heard || s.over ? share + '%' : 'Get ready'); put(box.children[2] as HTMLElement, s.over && s.bonus ? '+' + s.bonus.toLocaleString('en-US') : ''); }
        fuel.current!.style.transform = `scaleX(${r.reach})`; const f = fuel.current!.closest('.tally') as HTMLElement, state = r.burning ? 'on' : r.power >= .5 ? 'ready' : ''; if (f.dataset.power !== state) f.dataset.power = state; }
    };
    // Guitars show up as game pads: frets are A B Y X LB, the strum bar is up and down, and tilting the neck or Back sets off the power.
    const pads = (stamp: number) => { const g = prefs.value.game;
      for (const p of navigator.getGamepads()) { if (!p) continue; const now = pressed(p), was = m.pads[p.id + p.index] ?? now, made = g.pads[p.id], map = made ?? (g.strum ? GUITAR : PAD); m.pads[p.id + p.index] = now;
        const old = m.axes[p.id + p.index]; m.axes[p.id + p.index] = [...p.axes]; if (old && p.axes.some((v, a) => a !== 3 && Math.abs(v - old[a]) > .03 && !map.includes(100 + a * 2) && !map.includes(101 + a * 2))) m.whammy = 180;
        for (const i of now) { if (was.has(i)) continue; if (m.setup >= 0) { if (m.made.includes(i)) continue; m.made.push(i); if (m.made.length === SETUP.length) { setGame({ strum: true, pads: { ...prefs.value.game.pads, [p.id]: m.made } }); setSetup(-1); say('Controller ready'); } else setSetup(m.made.length); return; }
          m.padded = true; if (m.phase === 'tune') { tap(stamp); continue; } const l = map.indexOf(i); if (l >= 0 && l < 5) press(l, stamp); else if (l === 5 || l === 6) strike(stamp); else if (l === 7 || !made && g.strum && (i === 106 || i === 107)) ignite(); else if (!made && i === 9) m.phase === 'play' ? pause() : m.phase === 'pause' && resume(); }
        for (const i of was) if (!now.has(i)) { const l = map.indexOf(i); if (l >= 0 && l < 5) release(l, stamp); } } };
    const down = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, g = prefs.value.game; e.stopImmediatePropagation(); if (e.ctrlKey || e.altKey || e.metaKey) return; m.padded = false; if (m.setup >= 0) { if (k === 'Escape') setSetup(-1); e.preventDefault(); return; }
      if (m.bind >= 0) { e.preventDefault(); if (k !== 'Escape' && !['Shift', 'Tab'].includes(k)) { const keys = [...g.keys], was = keys.indexOf(k); if (was >= 0) keys[was] = keys[m.bind]; keys[m.bind] = k; setGame({ keys }); } setBind(-1); return; }
      if (k === 'Escape') { e.preventDefault(); if (!e.repeat) m.phase === 'play' ? pause() : m.phase === 'pause' ? resume() : m.phase === 'career' || m.phase === 'practice' || m.phase === 'battle' ? go('menu') : closeGame(); return; }
      if (m.phase === 'friend') return;
      if (m.phase === 'tune') { if (k === 'Escape') { e.preventDefault(); tuneOver(false); } else if (m.tune?.step !== 'result') { e.preventDefault(); if (!e.repeat) tap(e.timeStamp); } return; }
      if (m.phase === 'play') { e.preventDefault(); if (e.repeat) return; const l = laneOf(g.keys.indexOf(k)); if (l >= 0) press(l, e.timeStamp); else if (g.strum && ['ArrowUp', 'ArrowDown', 'Enter', 'Shift'].includes(k)) strike(e.timeStamp); else if (k === ' ') ignite(); else if (k === 'f' || k === 'F11') act('window', { cmd: 'full' }); return; }
      if (k === 'f' || k === 'F11') { e.preventDefault(); act('window', { cmd: 'full' }); }
    };
    const up = (e: KeyboardEvent) => { const l = laneOf(prefs.value.game.keys.indexOf(e.key.length === 1 ? e.key.toLowerCase() : e.key)); if (l >= 0) release(l, e.timeStamp); };
    const away = () => { m.round?.held.fill(false); if (!m.auto) pause(); };
    raf = requestAnimationFrame(frame); addEventListener('keydown', down, true); addEventListener('keyup', up, true); addEventListener('blur', away);
    return () => { neck.end(); showStage.end(); m.crowd?.stop(); room.current?.close(); activeRound = null; cancelAnimationFrame(raf); removeEventListener('keydown', down, true); removeEventListener('keyup', up, true); removeEventListener('blur', away); if (room.current && m.phase === 'play') act('stop'); else if (m.practice) act('endPractice'); else if (m.phase === 'play' && m.asked && live.playing) act('toggle'); else if (m.phase === 'tune') act('stop'); };
  }, []);

  const best = personal(o.level), r = m.round, n = LANES[o.level], song = <header>{artUrl(t) && <img src={artUrl(t, 'l')} alt="" />}<div><h2>{t.title}</h2><p>{t.artist}</p></div>{phase === 'menu' && <button class="btn" onClick={() => go('career')}>Career · {total} ★</button>}</header>;
  const off = r && !auto && r.early.length >= 30 ? Math.round([...r.early].sort((a, b) => a - b)[r.early.length >> 1] * 1000) : 0;
  return <div class={'game' + (phase === 'play' ? ' on' : '')}>
    <canvas class="concert" ref={stage} aria-hidden="true" hidden /><canvas ref={players} aria-hidden="true" hidden /><canvas ref={ahead} aria-hidden="true" hidden />
    <canvas ref={canvas} aria-hidden="true" />
    {(phase === 'play' || phase === 'pause' || phase === 'done') && <><div class="tally"><div class="sum">{m.practice && <span>Loop</span>}<strong ref={score}>0</strong><div class="fuel"><i ref={fuel} /></div></div><span class="medal" aria-label="Stars"><b ref={times}>1</b></span><div class="run"><strong ref={streak}>0</strong><span>in a row</span></div><span class="hint" ref={hint}>Space for power</span></div><div class="along"><i ref={bar} /></div><div class="count" ref={count} /><div class="solo" ref={solo}><span /><strong /><b /></div></>}
    {phase === 'friend' && (d ? <Lobby room={d} parts={PARTS} leave={leave} /> : <Invite open={open} back={leave} />)}
    {d && phase === 'play' && (!m.me || d.closed) && <Rival room={d} />}
    {m.me && phase === 'play' && <Versus read={() => { const r = m.round, me = m.me; if (!r || !me) return null; const boss = m.boss, foe = boss?.me; return { t: m.now, shot: m.shot, key: m.padded ? 'Power' : 'Space', you: { name: d?.name ?? 'You', health: me.health, held: me.held, hurt: me.hurt, score: Math.round(r.score) }, them: { name: boss ? BOSSES[boss.level].name : d?.friend ?? '', health: theirs(), held: foe?.held ?? [], hurt: foe?.hurt ?? (m.shot?.yours ? [{ kind: m.shot.kind, until: m.shot.at + 8 }] : []), score: boss?.score ?? d?.other.score ?? 0 } }; }} />}
    {phase === 'battle' && <PickBoss level={o.boss ?? 0} pick={boss => setGame({ boss })} ready={!!chart && !thin} back={() => go('menu')} start={() => begin(false, undefined, chart, o.boss ?? 0)} />}
    {auto && phase === 'play' && <div class="note">Playing itself. Esc to stop.</div>}
    {m.practice && phase === 'play' && <div class="note practiceTag">Practice {m.practice.loop.percent}% · {clock(m.practice.loop.start)} – {clock(m.practice.loop.end)}</div>}
    {phase === 'career' && <Career rows={rows} prefs={o} change={setGame} back={() => go('menu')} />}
    {phase === 'practice' && chart && <Practice track={t} chart={chart} level={o.level} last={m.practice?.loop} play={loop => begin(false, loop)} back={() => go('menu')} />}
    {phase === 'menu' && <div class="sheet gameSetup" role="dialog" aria-label="Play along">{song}
      <div class="parts" role="radiogroup" aria-label="Instrument">{PARTS.filter(([p]) => !made || p !== 'everything').map(([p, name, hint]) => { const c = of(p, 3), none = !!c && c.levels[3]!.length < 60; return <button key={p} role="radio" aria-checked={o.part === p} title={none ? 'There is not enough of this in the song' : hint} disabled={none} onClick={() => setGame({ part: p })}>{name}</button>; })}</div>
      <div class="levels" role="radiogroup" aria-label="Difficulty">{LEVELS.map((l, i) => { const b = personal(i); return <button key={l} role="radio" aria-checked={o.level === i} onClick={() => setGame({ level: i })}><strong>{l}</strong><span>{of(o.part, i) ? `${of(o.part, i)!.levels[i]!.length / 3} notes` : `${LANES[i]} keys`}</span><Stars n={b?.stars ?? 0} /></button>; })}</div>
      {o.part === 'guitar' && net.parts.includes('guitar') && <div class="takes"><span>Guitar notes<small>Following the bass, or the wrong part? Try another version. 2 and 4 ignore the low end.</small></span>
        <div class="choice" role="radiogroup" aria-label="Version of the guitar notes">{[0, 1, 2, 3].map(n => <button key={n} role="radio" aria-checked={take === n} aria-label={`Version ${n + 1}`} onClick={() => pickTake(n)}>{n + 1}</button>)}</div></div>}
      <div class="binds"><span>{bind >= 0 ? 'Press the key you want' : o.strum && o.part !== 'drums' ? 'Hold these' : 'Your keys'}</span>{o.keys.slice(0, n).map((k, i) => { const l = o.lefty ? n - 1 - i : i; return <button key={i} class={'l' + l} aria-pressed={bind === i} title="Change this key" onClick={e => { setBind(bind === i ? -1 : i); e.currentTarget.blur(); }}>{bind === i ? '?' : show(k)}{o.part === 'drums' && <small>{KIT[o.level][l]}</small>}</button>; })}</div>
      <div class="opts"><div class="choice" role="radiogroup" aria-label="Note speed">{SPEEDS.map(([l, v]) => <button key={l} role="radio" aria-checked={o.speed === v} onClick={() => setGame({ speed: v })}>{l}</button>)}</div>
        <label class="check"><input type="checkbox" checked={o.lefty} onChange={e => setGame({ lefty: e.currentTarget.checked })} /><span>Lefty flip<small>Mirrors the neck, with green on the right.</small></span></label>
        <label class="check wide"><input type="checkbox" checked={o.strum} onChange={e => setGame({ strum: e.currentTarget.checked })} /><span>Strum<small>Hold the keys and strum with ↑ or ↓. Notes with a plain white top, no black ring, can be hammered on without a strum.</small></span></label><Camera /></div>
      <div class="padline"><span>{setup >= 0 ? <>On the controller, press <strong>{SETUP[setup]}</strong>. Esc to cancel.</> : guitar ? 'Guitar controller found. Tilt it, or press Back, for power.' : 'Notes feel early or late? Calibrate. Guitar has the wrong buttons? Set it up.'}</span>{setup < 0 && <button class="btn" onClick={() => tuneTo('sound')}>Calibrate</button>}{setup < 0 && <button class="btn" onClick={e => { m.made = []; setSetup(0); e.currentTarget.blur(); }}>Set up controller</button>}</div>
      <Better part={o.part} />
      <div class="extras"><button class="btn" disabled={setup >= 0 || bind >= 0 || !chart || thin} onClick={() => go('battle')}>Boss battle</button><button class="btn" disabled={setup >= 0 || bind >= 0 || !playable(t)} onClick={() => go('friend')}>Play with a friend</button></div>
      {problem || thin ? <p class="bad">{problem || (o.part === 'everything' ? 'There are not enough clear notes in this song to play along to.' : 'There is not enough of that in this song. Pick another instrument.')}</p> : rough ? <p class="bad">The better notes did not work for this song, so these are the simpler ones.</p> : best && <p>Your best is {best.score.toLocaleString('en-US')}.</p>}
      <footer><button class="btn go" disabled={!chart || thin} onClick={() => begin(false)}>{chart || problem ? 'Start' : net.parts.includes(o.part) ? `Writing the notes… ${splitting.value.id === t.id ? Math.round(splitting.value.v * 100) : 0}%` : o.part === 'everything' ? 'Listening to the song…' : `Picking out the instruments… ${splitting.value.id === t.id ? Math.round(splitting.value.v * 100) : 0}%`}</button><button class="btn" disabled={!chart || thin || stream.value.active} onClick={() => go('practice')}>Practice</button><button class="btn" disabled={!chart || thin} onClick={() => begin(true)}>Watch it play</button><button class="btn" onClick={closeGame}>Close</button></footer><Extras /></div>}
    {tune && phase === 'tune' && (tune.step === 'result' ? <div class="sheet small tune" role="dialog" aria-label="Calibration"><h2>Timing</h2>
        <Delay name="Sound" hint="How late you hear the song" v={tune.shift} on={shift => setTune({ ...tune, shift })} /><Delay name="Picture" hint="How late you see the notes" v={tune.video} on={video => setTune({ ...tune, video })} />
        <p>These include how you naturally tap, so do it again if it felt off.</p>
        <footer><button class="btn go" onClick={() => tuneOver(true)}>Save</button><button class="btn" onClick={() => tuneTo('sound')}>Do it again</button><button class="btn" onClick={() => { setTune({ ...tune, shift: 0, video: 0 }); }}>Set both to 0</button><button class="btn" onClick={() => tuneOver(false)}>Cancel</button></footer></div>
      : <div class={'sheet small tune ' + tune.step} role="dialog" aria-label="Calibration"><h2>{tune.step === 'sound' ? 'Step 1 of 2: listen' : 'Step 2 of 2: watch'}</h2><p>{tune.step === 'sound' ? 'Press any key, or strum, on every click you hear.' : 'No sound this time. Press when each note is right on the yellow button.'}</p>{tune.again && <p class="bad">Those were uneven, so let's try that part again.</p>}
        <div class="dots" role="img" aria-label={`${tune.taps} of ${TAPS}`}>{Array.from({ length: TAPS }, (_, i) => <i key={i} class={i < tune.taps ? 'on' : ''} />)}</div><footer><button class="btn" onClick={() => tuneOver(false)}>Cancel</button></footer></div>)}
    {phase === 'pause' && <div class="sheet small" role="dialog" aria-label="Paused"><h2>{d && !d.closed ? d.pausedBy + ' paused the game' : 'Paused'}</h2>{d?.closed && <p>{d.message}</p>}<Camera /><Extras /><footer><button class="btn go" onClick={resume}>Keep playing</button>{!d && <><button class="btn" onClick={() => begin(auto, m.practice?.loop, chart, m.boss?.level ?? -1)}>Start over</button>{m.practice && <button class="btn" onClick={() => go('practice')}>Edit loop</button>}<button class="btn" onClick={() => go('menu')}>Change level</button></>}<button class="btn" onClick={closeGame}>Quit</button></footer></div>}
    {phase === 'done' && r && <div class="sheet" role="dialog" aria-label="Results">{song}{m.me && !d ? <p class="verdict">{m.me.health === theirs() ? 'A draw' : m.me.health > theirs() ? `You beat ${BOSSES[m.boss!.level].name}` : `${BOSSES[m.boss!.level].name} wins`}</p> : <Stars n={r.stars} big />}
      <dl><div><dt>Score</dt><dd>{Math.round(r.score).toLocaleString('en-US')}</dd></div><div><dt>Notes hit</dt><dd>{Math.round(r.accuracy * 100)}%</dd></div><div><dt>Longest streak</dt><dd>{r.best}</dd></div>{m.me && !d && <div><dt>Crowd left</dt><dd>{Math.round(m.me.health * 100)}%</dd></div>}{r.soloed != null && !m.me && <div><dt>{r.solos.length > 1 ? 'Solos' : 'Solo'}</dt><dd>{Math.floor(r.soloed * 100)}%</dd></div>}</dl>
      {r.fullCombo && !auto && <p class="new">Full combo</p>}
      {auto ? <p>That was the computer. Your turn.</p> : record && <p class="new">New best on {LEVELS[o.level]}{o.part === 'everything' ? '' : ` ${PARTS.find(p => p[0] === o.part)![1].toLowerCase()}`}!</p>}
      {Math.abs(off) >= 12 && <p class="shift">You hit most notes about {Math.abs(off)} ms {off > 0 ? 'late' : 'early'}, which is often a delay in the screen or headphones. <button class="btn" onClick={() => { setGame({ shift: cap(o.shift + off), video: cap(o.video + off) }); r.early = []; say('Timing adjusted'); }}>Adjust the timing</button></p>}
      {d ? <Compare room={d} leave={leave} /> : <footer><button class="btn go" onClick={() => begin(false, undefined, chart, m.boss?.level ?? -1)}>{auto ? 'Play it yourself' : m.boss ? 'Rematch' : 'Play again'}</button><button class="btn" onClick={() => go('menu')}>Change level</button>{current.value && current.value.id !== t.id && current.value.id > 0 && <button class="btn" onClick={() => { closeGame(); setTimeout(openGame); }}>Next song</button>}<button class="btn" onClick={closeGame}>Close</button></footer>}</div>}
  </div>;
}
/** Offers the networks that write proper notes, shows them arriving, and credits them. */
const Better = ({ part }: { part: Part }) => { const n = notes.value, size = (b: number) => b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;
  if (n.state === 'ready') return <p class="credit">Built with <button class="link" onClick={() => act('autochartSite')}>Autochart</button></p>;
  return <div class="better"><div><strong>Notes like the real thing</strong><p>{n.state === 'downloading' ? `Downloading, ${Math.round(n.progress * 100)}%. ${n.parts.length ? `Ready so far: ${n.parts.join(', ')}.` : 'You can play or close this meanwhile.'}` : n.problem ?? `Networks that learned from real charts write the guitar, bass and drum parts. They run on your PC after one download of ${size(n.left)}.`}</p>{n.state === 'downloading' && <div class="bar"><i style={{ transform: `scaleX(${n.progress})` }} /></div>}<p class="credit">Built with <button class="link" onClick={() => act('autochartSite')}>Autochart</button>, for non-commercial use</p></div>
    {n.state === 'downloading' ? <button class="btn" onClick={() => act('notesCancel')}>Stop</button> : <button class="btn go" onClick={() => act('notesGet', { part })}>{n.problem ? 'Try again' : 'Download'}</button>}</div>; };
/** Whether a line is being sung. How long it lasts is guessed from how much there is to say. */
const singingAt = (l: { t: number; text: string }[], t: number) => { let a = 0, b = l.length; while (a < b) { const k = a + b >> 1; if (l[k].t <= t + .08) a = k + 1; else b = k; } const now = l[a - 1]; return !!now?.text && t - now.t < .9 + .3 * (now.text.toLowerCase().match(/[aeiouy]+/g)?.length ?? 4); };
const Extras = () => <div class="extras"><StageSwitch /><label class="check"><input type="checkbox" checked={prefs.value.game.crowd !== false} onChange={e => setGame({ crowd: e.currentTarget.checked })} />Crowd</label><label class="check"><input type="checkbox" checked={prefs.value.game.cut !== false} onChange={e => setGame({ cut: e.currentTarget.checked })} />Mute my part when I miss</label></div>;
const StageSwitch = () => <label class="check"><input type="checkbox" checked={prefs.value.game.stage !== false} onChange={e => setGame({ stage: e.currentTarget.checked })} />Stage</label>;
const Camera = () => { const v = prefs.value.game.camera; return <label class="field wide camera"><span>Camera</span><small>Low</small><input type="range" min="0" max="1" step="0.05" aria-label="Camera height" value={v} style={{ '--v': v * 100 + '%' }} onInput={e => setGame({ camera: +e.currentTarget.value })} /><small>High</small></label>; };
const Delay = ({ name, hint, v, on }: { name: string; hint: string; v: number; on: (v: number) => void }) => <div class="delay"><span><strong>{name}</strong>{hint}</span><button class="btn" aria-label={`${name}: 5 ms less`} onClick={() => on(cap(v - 5))}>−</button><b>{v} ms</b><button class="btn" aria-label={`${name}: 5 ms more`} onClick={() => on(cap(v + 5))}>+</button></div>;
