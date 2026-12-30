import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { live } from './bridge';
import { act, artUrl, current, currentQ, pal, playing, prefs, say, setPrefs, status, stream, SERVICES, tab, splitting, type GamePrefs, type Part, type Track } from './state';
import { LANES, LEVELS, Neck, Round, type Chart } from './highway';
import type { Audio } from './vis/audio';

/** The song being played as a game, or nothing. */
export const game = signal<Track | null>(null);
export function openGame() {
  if (stream.value.active) return say(`The game reads the whole song before you play, so it needs one of your own files. ${SERVICES[stream.value.service]} only sends the sound as it plays.`, true);
  const t = current.value; if (!t) return say('Pick a song first, then start the game');
  if (t.dur > 900) return say('The game works with songs up to 15 minutes long', true);
  tab.value = 'local'; game.value = t;
}
export const closeGame = () => (game.value = null);
const setGame = (g: Partial<GamePrefs>) => setPrefs({ game: { ...prefs.value.game, ...g } });
const bestKey = (t: Track, level: number, g: GamePrefs) => `${t.artist}|${t.title}|${Math.round(t.dur)}|${level}${g.strum ? 's' : ''}${g.part === 'everything' ? '' : '|' + g.part}`;
const PARTS: [Part, string, string][] = [['everything', 'Everything', 'Follows whatever stands out in the whole song'], ['guitar', 'Guitar', 'Guitars, and keys if there are any'], ['bass', 'Bass', 'The bass line'], ['drums', 'Drums', 'Kick, snare, toms and cymbals each have a target'], ['vocals', 'Vocals', 'Every sung syllable, higher notes to the right']];
const KIT = [['Kick', 'Snare', 'Cymbals'], ['Kick', 'Snare', 'Toms', 'Cymbals'], ['Kick', 'Snare', 'Toms', 'Hi-hat', 'Crash'], ['Kick', 'Snare', 'Toms', 'Hi-hat', 'Crash']];
// What every kind of controller can do, as one set of numbers: buttons are 0 and up, each way a stick can lean is 100 and up, and a round pad read as one axis is 200 and up.
const rest: Record<string, number[]> = {};
function pressed(p: Gamepad): Set<number> { const o = new Set<number>(), r = rest[p.id + p.index] ??= [...p.axes]; p.buttons.forEach((b, i) => { if (b.pressed || b.value > .4) o.add(i); });
  p.axes.forEach((v, a) => { if (Math.abs(r[a]) > 1.05) { if (v <= 1.01) { const k = Math.round((v + 1) * 3.5) & 7; o.add(200 + k); if (k & 1) { o.add(200 + k - 1); o.add(200 + (k + 1 & 7)); } } } else if (Math.abs(v - r[a]) > .55) o.add(100 + a * 2 + (v > r[a] ? 1 : 0)); }); return o; }
const SETUP = ['the green fret', 'the red fret', 'the yellow fret', 'the blue fret', 'the orange fret', 'strum up', 'strum down', 'the button for power'], GUITAR = [0, 1, 3, 2, 4, 12, 13, 8], PAD = [6, 4, 5, 7, 0, 12, 13, 8];
const show = (k: string) => k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k.replace('Arrow', '');
const AHEAD = [2.3, 2, 1.7, 1.4], SPEEDS = [['Slow', 1.35], ['Normal', 1], ['Fast', .75]] as const, LEAD = 2.2;
type Phase = 'menu' | 'play' | 'pause' | 'done';

export function Game({ audio }: { audio: Audio }) {
  const t = game.value!, o = prefs.value.game, canvas = useRef<HTMLCanvasElement>(null), [charts, setCharts] = useState<Partial<Record<Part, Chart>>>({}), [problem, setProblem] = useState(''), [setup, setSetup] = useState(-1), [guitar, setGuitar] = useState(false), [phase, setPhase] = useState<Phase>('menu'), [auto, setAuto] = useState(false), [bind, setBind] = useState(-1), [record, setRecord] = useState(false);
  const score = useRef<HTMLElement>(null), times = useRef<HTMLElement>(null), streak = useRef<HTMLElement>(null), fuel = useRef<HTMLElement>(null), hint = useRef<HTMLElement>(null), bar = useRef<HTMLElement>(null), count = useRef<HTMLDivElement>(null);
  // Everything the frame loop and the keys share. Not state, since it changes hundreds of times a second.
  const m = useRef({ phase: 'menu' as Phase, now: 0, last: 0, round: null as Round | null, asked: false, wait: 0, stuck: 0, started: false, auto: false, neck: null as Neck | null, pads: {} as Record<string, Set<number>>, axes: {} as Record<string, readonly number[]>, whammy: 0, padded: false, setup: -1, made: [] as number[], bind: -1, end: 0, chart: null as Chart | null }).current;
  const go = (p: Phase) => { m.phase = p; setPhase(p); }; m.bind = bind; m.setup = setup; const chart = charts[o.part] ?? null, thin = !!chart && chart.levels[3].length < 60; m.chart = chart;

  useEffect(() => { let dead = false; if (playing.value) act('toggle');
    act<boolean>('guitar').then(v => { if (!dead && v) { setGuitar(true); if (!prefs.value.game.strum) setGame({ strum: true }); } });
    const load = async (part: Part) => { const v = await act<string>('chart', { id: t.id, part }); if (!dead && v) setCharts(c => ({ ...c, [part]: JSON.parse(v) })); return !!v; };
    // The whole song first, which is quick. The instruments follow by themselves, so they are usually ready by the time one is picked.
    load('everything').then(async ok => { if (!ok) return void (dead || setProblem('This song could not be read.')); if (await load('guitar')) for (const p of ['bass', 'drums', 'vocals'] as const) await load(p); else if (!dead) setGame({ part: 'everything' }); }); return () => { dead = true; }; }, [t.id]);

  const begin = (watch: boolean) => { const c = chart; if (!c) return; if (playing.value) act('toggle'); const g = prefs.value.game, r = m.round = new Round(c.levels[g.level], LANES[g.level], g.strum && !watch && g.part !== 'drums', c), neck = m.neck!;
    r.onHit = (l, s) => neck.hit(l, s, r.lanes); r.onDrop = () => neck.drop(); r.onPower = on => neck.power(on); const l = c.levels[g.level]; m.end = l[l.length - 3] + l[l.length - 1] + 2; m.now = -LEAD; m.asked = m.started = false; m.wait = m.stuck = 0; m.auto = watch; setAuto(watch); setRecord(false); go('play'); (document.activeElement as HTMLElement)?.blur?.(); };
  const pause = () => { if (m.phase !== 'play') return; if (m.asked && live.playing) act('toggle'); go('pause'); };
  const resume = () => { m.wait = 1.5; m.stuck = 0; go('play'); (document.activeElement as HTMLElement)?.blur?.(); };
  const finish = () => { if (m.phase !== 'play') return; const r = m.round!; if (!m.auto) { const g = prefs.value.game, k = bestKey(t, g.level, g), was = g.best[k]; if (r.score > (was?.score ?? 0)) { setRecord(true); setGame({ best: { ...g.best, [k]: { score: Math.round(r.score), stars: r.stars } } }); } } go('done'); };

  useEffect(() => {
    const neck = m.neck = new Neck(canvas.current!); let raf = 0; m.last = performance.now();
    const heard = (stamp: number) => m.now + Math.max(-.05, Math.min(.05, (stamp - m.last) / 1000)) - prefs.value.game.shift / 1000;
    const press = (l: number, stamp: number) => { if (m.phase === 'play' && !m.auto && m.wait <= 0) m.round!.press(l, heard(stamp)); else if (m.round && m.phase === 'play' && !m.auto) m.round.held[l] = true; };
    const release = (l: number, stamp: number) => m.round?.release(l, heard(stamp)), ignite = () => { if (m.phase === 'play' && !m.auto) m.round!.ignite(); };
    const strike = (stamp: number) => { if (m.phase === 'play' && !m.auto && m.round!.strum && m.wait <= 0) m.round!.strike(heard(stamp)); };
    const frame = (stamp: number) => {
      raf = requestAnimationFrame(frame); const dt = Math.min(.1, (stamp - m.last) / 1000); m.last = stamp; m.whammy -= dt * 1000; pads(stamp); const r = m.round, c = m.chart;
      if (!r || !c || m.phase === 'menu') return;
      if (m.phase === 'play') {
        if (m.wait > 0) { if ((m.wait -= dt) <= 0) act('toggle'); }
        else if (!m.started) {
          // Count in, ask for the song, then wait at the start line until it can really be heard.
          m.now = Math.min(0, m.now + dt); if (!m.asked && m.now > -.12) { m.asked = true; const q = currentQ.value; if (current.value?.id === t.id && q != null) act('playQ', { q }); else act('playTracks', { ids: [t.id], start: 0 }); }
          if (m.asked && live.playing && live.position > 0 && live.position < 1.5) { m.started = true; m.now = live.position; } else if (m.asked && (m.stuck += dt) > 6) { say('The song did not start', true); go('menu'); }
        } else if (live.playing && current.value?.id === t.id) { m.stuck = 0; if (live.position < m.now - 5) { finish(); return; } const off = live.position - m.now - dt; m.now += dt; m.now += Math.abs(off) > .15 ? off : off * Math.min(1, dt * 5); if (m.now > m.end) finish(); }
        else if ((m.stuck += dt) > .35) { if (m.now > m.end - 2.5 || current.value?.id !== t.id) finish(); else if (m.phase === 'play') go('pause'); }
        if (m.phase === 'play') r.update(m.now - prefs.value.game.shift / 1000, m.auto, m.whammy > 0);
      }
      const g = prefs.value.game; neck.draw(m.now, dt, r, c, AHEAD[g.level] * g.speed, pal.value, audio.beat, m.padded ? null : g.keys.map(show));
      if (score.current) { const put = (e: HTMLElement | null, v: string) => { if (e && e.textContent !== v) e.textContent = v; }; put(score.current, Math.round(r.score).toLocaleString('en-US')); put(times.current, r.times + '×'); put(hint.current, m.padded ? 'Power ready' : 'Space for power'); put(streak.current, String(r.streak)); bar.current!.style.transform = `scaleX(${Math.max(0, Math.min(1, m.now / t.dur))})`;
        const n = m.phase !== 'play' ? '' : m.wait > 0 ? String(Math.ceil(m.wait * 2)) : !m.started && m.now < -.05 ? String(Math.ceil(-m.now / LEAD * 3)) : ''; put(count.current, n); times.current!.dataset.full = String(r.base === 4 || r.burning); fuel.current!.style.transform = `scaleX(${r.power})`; const f = fuel.current!.parentElement!.parentElement!, state = r.burning ? 'on' : r.power >= .5 ? 'ready' : ''; if (f.dataset.power !== state) f.dataset.power = state; }
    };
    // Guitars show up as game pads: frets are A B Y X LB, the strum bar is up and down, and tilting the neck or Back sets off the power.
    const pads = (stamp: number) => { const g = prefs.value.game;
      for (const p of navigator.getGamepads()) { if (!p) continue; const now = pressed(p), was = m.pads[p.id + p.index] ?? now, made = g.pads[p.id], map = made ?? (g.strum ? GUITAR : PAD); m.pads[p.id + p.index] = now;
        const old = m.axes[p.id + p.index]; m.axes[p.id + p.index] = [...p.axes]; if (old && p.axes.some((v, a) => a !== 3 && Math.abs(v - old[a]) > .03 && !map.includes(100 + a * 2) && !map.includes(101 + a * 2))) m.whammy = 180;
        for (const i of now) { if (was.has(i)) continue; if (m.setup >= 0) { if (m.made.includes(i)) continue; m.made.push(i); if (m.made.length === SETUP.length) { setGame({ strum: true, pads: { ...prefs.value.game.pads, [p.id]: m.made } }); setSetup(-1); say('Controller ready'); } else setSetup(m.made.length); return; }
          m.padded = true; const l = map.indexOf(i); if (l >= 0 && l < 5) press(l, stamp); else if (l === 5 || l === 6) strike(stamp); else if (l === 7 || !made && g.strum && (i === 106 || i === 107)) ignite(); else if (!made && i === 9) m.phase === 'play' ? pause() : m.phase === 'pause' && resume(); }
        for (const i of was) if (!now.has(i)) { const l = map.indexOf(i); if (l >= 0 && l < 5) release(l, stamp); } } };
    const down = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, g = prefs.value.game; e.stopImmediatePropagation(); if (e.ctrlKey || e.altKey || e.metaKey) return; m.padded = false; if (m.setup >= 0) { if (k === 'Escape') setSetup(-1); e.preventDefault(); return; }
      if (m.bind >= 0) { e.preventDefault(); if (k !== 'Escape' && !['Shift', 'Tab'].includes(k)) { const keys = [...g.keys], was = keys.indexOf(k); if (was >= 0) keys[was] = keys[m.bind]; keys[m.bind] = k; setGame({ keys }); } setBind(-1); return; }
      if (k === 'Escape') { e.preventDefault(); if (!e.repeat) m.phase === 'play' ? pause() : m.phase === 'pause' ? resume() : closeGame(); return; }
      if (m.phase === 'play') { e.preventDefault(); if (e.repeat) return; const l = g.keys.indexOf(k); if (l >= 0) press(l, e.timeStamp); else if (g.strum && ['ArrowUp', 'ArrowDown', 'Enter', 'Shift'].includes(k)) strike(e.timeStamp); else if (k === ' ') ignite(); else if (k === 'f' || k === 'F11') act('window', { cmd: 'full' }); return; }
      if (k === 'f' || k === 'F11') { e.preventDefault(); act('window', { cmd: 'full' }); }
    };
    const up = (e: KeyboardEvent) => { const l = prefs.value.game.keys.indexOf(e.key.length === 1 ? e.key.toLowerCase() : e.key); if (l >= 0) release(l, e.timeStamp); };
    const away = () => { m.round?.held.fill(false); if (!m.auto) pause(); };
    raf = requestAnimationFrame(frame); addEventListener('keydown', down, true); addEventListener('keyup', up, true); addEventListener('blur', away);
    return () => { cancelAnimationFrame(raf); removeEventListener('keydown', down, true); removeEventListener('keyup', up, true); removeEventListener('blur', away); if (m.phase === 'play' && m.asked && live.playing) act('toggle'); };
  }, []);

  const best = o.best[bestKey(t, o.level, o)], r = m.round, n = LANES[o.level], song = <header>{artUrl(t) && <img src={artUrl(t, 'l')} alt="" />}<div><h2>{t.title}</h2><p>{t.artist}</p></div></header>;
  const off = r && !auto && r.early.length >= 30 ? Math.round([...r.early].sort((a, b) => a - b)[r.early.length >> 1] * 1000) : 0;
  return <div class={'game' + (phase === 'play' ? ' on' : '')}>
    <canvas ref={canvas} aria-hidden="true" />
    {phase !== 'menu' && <><div class="tally"><span>Score</span><strong ref={score}>0</strong></div><div class="tally right"><span>Streak</span><strong ref={streak}>0</strong><b ref={times}>1×</b><div class="fuel"><i ref={fuel} /></div><span class="hint" ref={hint}>Space for power</span></div><div class="along"><i ref={bar} /></div><div class="count" ref={count} /></>}
    {auto && phase === 'play' && <div class="note">Playing itself. Esc to stop.</div>}
    {phase === 'menu' && <div class="sheet" role="dialog" aria-label="Play along">{song}
      <div class="parts" role="radiogroup" aria-label="Instrument">{PARTS.map(([p, name, hint]) => { const c = charts[p], none = !!c && c.levels[3].length < 60; return <button key={p} role="radio" aria-checked={o.part === p} title={none ? 'There is not enough of this in the song' : hint} disabled={none} onClick={() => setGame({ part: p })}>{name}</button>; })}</div>
      <div class="levels" role="radiogroup" aria-label="Difficulty">{LEVELS.map((l, i) => { const b = o.best[bestKey(t, i, o)]; return <button key={l} role="radio" aria-checked={o.level === i} onClick={() => setGame({ level: i })}><strong>{l}</strong><span>{chart ? `${chart.levels[i].length / 3} notes` : `${LANES[i]} keys`}</span><Stars n={b?.stars ?? 0} /></button>; })}</div>
      <div class="binds"><span>{bind >= 0 ? 'Press the key you want' : o.strum ? 'Hold these' : 'Your keys'}</span>{o.keys.slice(0, n).map((k, i) => <button key={i} class={'l' + i} aria-pressed={bind === i} title="Change this key" onClick={e => { setBind(bind === i ? -1 : i); e.currentTarget.blur(); }}>{bind === i ? '?' : show(k)}{o.part === 'drums' && <small>{KIT[o.level][i]}</small>}</button>)}</div>
      <div class="opts"><div class="choice" role="radiogroup" aria-label="Note speed">{SPEEDS.map(([l, v]) => <button key={l} role="radio" aria-checked={o.speed === v} onClick={() => setGame({ speed: v })}>{l}</button>)}</div>
        <label class="check"><input type="checkbox" checked={o.strum} onChange={e => setGame({ strum: e.currentTarget.checked })} /><span>Strum<small>Hold the keys and strum with ↑ or ↓. Notes with a white top can be hammered on without a strum.</small></span></label></div>
      <div class="padline"><span>{setup >= 0 ? <>On the controller, press <strong>{SETUP[setup]}</strong>. Esc to cancel.</> : guitar ? 'Guitar controller found. Tilt it, or press Back, for power.' : 'Guitar controllers work too. If yours has the wrong buttons, set it up.'}</span>{setup < 0 && <button class="btn" onClick={e => { m.made = []; setSetup(0); e.currentTarget.blur(); }}>Set up controller</button>}</div>
      {problem || thin ? <p class="bad">{problem || (o.part === 'everything' ? 'There are not enough clear notes in this song to play along to.' : 'There is not enough of that in this song. Pick another instrument.')}</p> : best && <p>Your best is {best.score.toLocaleString('en-US')}.</p>}
      <footer><button class="btn go" disabled={!chart || thin} onClick={() => begin(false)}>{chart || problem ? 'Start' : o.part === 'everything' || !charts.everything ? 'Listening to the song…' : `Picking out the instruments… ${splitting.value.id === t.id ? Math.round(splitting.value.v * 100) : 0}%`}</button><button class="btn" disabled={!chart || thin} onClick={() => begin(true)}>Watch it play</button><button class="btn" onClick={closeGame}>Close</button></footer></div>}
    {phase === 'pause' && <div class="sheet small" role="dialog" aria-label="Paused"><h2>Paused</h2><footer><button class="btn go" onClick={resume}>Keep playing</button><button class="btn" onClick={() => begin(auto)}>Start over</button><button class="btn" onClick={() => go('menu')}>Change level</button><button class="btn" onClick={closeGame}>Quit</button></footer></div>}
    {phase === 'done' && r && <div class="sheet" role="dialog" aria-label="Results">{song}<Stars n={r.stars} big />
      <dl><div><dt>Score</dt><dd>{Math.round(r.score).toLocaleString('en-US')}</dd></div><div><dt>Notes hit</dt><dd>{Math.round(r.accuracy * 100)}%</dd></div><div><dt>Longest streak</dt><dd>{r.best}</dd></div></dl>
      {auto ? <p>That was the computer. Your turn.</p> : record && <p class="new">New best on {LEVELS[o.level]}{o.part === 'everything' ? '' : ` ${PARTS.find(p => p[0] === o.part)![1].toLowerCase()}`}!</p>}
      {Math.abs(off) >= 12 && <p class="shift">You hit most notes about {Math.abs(off)} ms {off > 0 ? 'late' : 'early'}, which is often a delay in the screen or headphones. <button class="btn" onClick={() => { setGame({ shift: Math.max(-200, Math.min(200, o.shift + off)) }); r.early = []; say('Timing adjusted'); }}>Adjust the timing</button></p>}
      <footer><button class="btn go" onClick={() => begin(false)}>{auto ? 'Play it yourself' : 'Play again'}</button><button class="btn" onClick={() => go('menu')}>Change level</button>{current.value && current.value.id !== t.id && current.value.id > 0 && <button class="btn" onClick={() => { closeGame(); setTimeout(openGame); }}>Next song</button>}<button class="btn" onClick={closeGame}>Close</button></footer></div>}
  </div>;
}
const Stars = ({ n, big }: { n: number; big?: boolean }) => <div class={'stars' + (big ? ' big' : '')} role="img" aria-label={`${n} of 5 stars`}>{[0, 1, 2, 3, 4].map(i => <i key={i} class={i < n ? 'on' : ''}>★</i>)}</div>;
