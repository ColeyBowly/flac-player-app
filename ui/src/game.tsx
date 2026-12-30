import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { live } from './bridge';
import { act, artUrl, current, currentQ, pal, playing, prefs, say, setPrefs, status, stream, SERVICES, tab, type GamePrefs, type Track } from './state';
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
const bestKey = (t: Track, level: number, strum: boolean) => `${t.artist}|${t.title}|${Math.round(t.dur)}|${level}${strum ? 's' : ''}`;
const show = (k: string) => k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k.replace('Arrow', '');
const AHEAD = [2.3, 2, 1.7, 1.4], SPEEDS = [['Slow', 1.35], ['Normal', 1], ['Fast', .75]] as const, LEAD = 2.2;
type Phase = 'menu' | 'play' | 'pause' | 'done';

export function Game({ audio }: { audio: Audio }) {
  const t = game.value!, o = prefs.value.game, canvas = useRef<HTMLCanvasElement>(null), [chart, setChart] = useState<Chart | null>(null), [problem, setProblem] = useState(''), [phase, setPhase] = useState<Phase>('menu'), [auto, setAuto] = useState(false), [bind, setBind] = useState(-1), [record, setRecord] = useState(false);
  const score = useRef<HTMLElement>(null), times = useRef<HTMLElement>(null), streak = useRef<HTMLElement>(null), bar = useRef<HTMLElement>(null), count = useRef<HTMLDivElement>(null);
  // Everything the frame loop and the keys share. Not state, since it changes hundreds of times a second.
  const m = useRef({ phase: 'menu' as Phase, now: 0, last: 0, round: null as Round | null, asked: false, wait: 0, stuck: 0, started: false, auto: false, neck: null as Neck | null, pads: [] as boolean[], bind: -1, end: 0, chart: null as Chart | null }).current;
  const go = (p: Phase) => { m.phase = p; setPhase(p); }; m.bind = bind; m.chart = chart;

  useEffect(() => { let dead = false; if (playing.value) act('toggle');
    act<string>('chart', { id: t.id }).then(v => { if (dead) return; if (!v) { setProblem('This song could not be read.'); return; } const c = JSON.parse(v) as Chart; if (c.levels[3].length < 60) setProblem('There are not enough clear notes in this song to play along to.'); else setChart(c); }); return () => { dead = true; }; }, [t.id]);

  const begin = (watch: boolean) => { const c = chart; if (!c) return; if (playing.value) act('toggle'); const g = prefs.value.game, r = m.round = new Round(c.levels[g.level], LANES[g.level], g.strum && !watch), neck = m.neck!;
    r.onHit = (l, s) => neck.hit(l, s, r.lanes); r.onDrop = () => neck.drop(); const l = c.levels[g.level]; m.end = l[l.length - 3] + l[l.length - 1] + 2; m.now = -LEAD; m.asked = m.started = false; m.wait = m.stuck = 0; m.auto = watch; setAuto(watch); setRecord(false); go('play'); (document.activeElement as HTMLElement)?.blur?.(); };
  const pause = () => { if (m.phase !== 'play') return; if (m.asked && live.playing) act('toggle'); go('pause'); };
  const resume = () => { m.wait = 1.5; m.stuck = 0; go('play'); (document.activeElement as HTMLElement)?.blur?.(); };
  const finish = () => { if (m.phase !== 'play') return; const r = m.round!; if (!m.auto) { const g = prefs.value.game, k = bestKey(t, g.level, g.strum), was = g.best[k]; if (r.score > (was?.score ?? 0)) { setRecord(true); setGame({ best: { ...g.best, [k]: { score: Math.round(r.score), stars: r.stars } } }); } } go('done'); };

  useEffect(() => {
    const neck = m.neck = new Neck(canvas.current!); let raf = 0; m.last = performance.now();
    const heard = (stamp: number) => m.now + Math.max(-.05, Math.min(.05, (stamp - m.last) / 1000)) - prefs.value.game.shift / 1000;
    const press = (l: number, stamp: number) => { if (m.phase === 'play' && !m.auto && m.wait <= 0) m.round!.press(l, heard(stamp)); else if (m.round && m.phase === 'play' && !m.auto) m.round.held[l] = true; };
    const strike = (stamp: number) => { if (m.phase === 'play' && !m.auto && m.round!.strum && m.wait <= 0) m.round!.strike(heard(stamp)); };
    const frame = (stamp: number) => {
      raf = requestAnimationFrame(frame); const dt = Math.min(.1, (stamp - m.last) / 1000); m.last = stamp; pads(stamp); const r = m.round, c = m.chart;
      if (!r || !c || m.phase === 'menu') return;
      if (m.phase === 'play') {
        if (m.wait > 0) { if ((m.wait -= dt) <= 0) act('toggle'); }
        else if (!m.started) {
          // Count in, ask for the song, then wait at the start line until it can really be heard.
          m.now = Math.min(0, m.now + dt); if (!m.asked && m.now > -.12) { m.asked = true; const q = currentQ.value; if (current.value?.id === t.id && q != null) act('playQ', { q }); else act('playTracks', { ids: [t.id], start: 0 }); }
          if (m.asked && live.playing && live.position > 0 && live.position < 1.5) { m.started = true; m.now = live.position; } else if (m.asked && (m.stuck += dt) > 6) { say('The song did not start', true); go('menu'); }
        } else if (live.playing && current.value?.id === t.id) { m.stuck = 0; if (live.position < m.now - 5) { finish(); return; } const off = live.position - m.now - dt; m.now += dt; m.now += Math.abs(off) > .15 ? off : off * Math.min(1, dt * 5); if (m.now > m.end) finish(); }
        else if ((m.stuck += dt) > .35) { if (m.now > m.end - 2.5 || current.value?.id !== t.id) finish(); else if (m.phase === 'play') go('pause'); }
        if (m.phase === 'play') r.update(m.now - prefs.value.game.shift / 1000, m.auto);
      }
      const g = prefs.value.game; neck.draw(m.now, dt, r, c, AHEAD[g.level] * g.speed, pal.value, audio.beat, g.keys.map(show));
      if (score.current) { const put = (e: HTMLElement | null, v: string) => { if (e && e.textContent !== v) e.textContent = v; }; put(score.current, Math.round(r.score).toLocaleString('en-US')); put(times.current, r.times + '×'); put(streak.current, String(r.streak)); bar.current!.style.transform = `scaleX(${Math.max(0, Math.min(1, m.now / t.dur))})`;
        const n = m.phase !== 'play' ? '' : m.wait > 0 ? String(Math.ceil(m.wait * 2)) : !m.started && m.now < -.05 ? String(Math.ceil(-m.now / LEAD * 3)) : ''; put(count.current, n); times.current!.dataset.full = String(r.times === 4); }
    };
    // Guitar controllers show up as game pads: frets are A B Y X LB and the strum bar is up and down.
    const pads = (stamp: number) => { const g = prefs.value.game, map = g.strum ? [0, 1, 3, 2, 4] : [6, 4, 5, 7, 0], now: boolean[] = []; for (const p of navigator.getGamepads()) if (p) p.buttons.forEach((b, i) => { if (b.pressed || b.value > .4) now[i] = true; });
      for (let i = 0; i < 17; i++) { const on = !!now[i]; if (on === !!m.pads[i]) continue; m.pads[i] = on; const l = map.indexOf(i); if (l >= 0) on ? press(l, stamp) : m.round?.release(l); else if (on && (i === 12 || i === 13)) strike(stamp); else if (on && i === 9) m.phase === 'play' ? pause() : m.phase === 'pause' && resume(); } };
    const down = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, g = prefs.value.game; e.stopImmediatePropagation(); if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (m.bind >= 0) { e.preventDefault(); if (k !== 'Escape' && !['Shift', 'Tab'].includes(k)) { const keys = [...g.keys], was = keys.indexOf(k); if (was >= 0) keys[was] = keys[m.bind]; keys[m.bind] = k; setGame({ keys }); } setBind(-1); return; }
      if (k === 'Escape') { e.preventDefault(); if (!e.repeat) m.phase === 'play' ? pause() : m.phase === 'pause' ? resume() : closeGame(); return; }
      if (m.phase === 'play') { e.preventDefault(); if (e.repeat) return; const l = g.keys.indexOf(k); if (l >= 0) press(l, e.timeStamp); else if (g.strum && ['ArrowUp', 'ArrowDown', 'Enter', 'Shift'].includes(k)) strike(e.timeStamp); else if (k === 'f' || k === 'F11') act('window', { cmd: 'full' }); return; }
      if (k === 'f' || k === 'F11') { e.preventDefault(); act('window', { cmd: 'full' }); }
    };
    const up = (e: KeyboardEvent) => { const l = prefs.value.game.keys.indexOf(e.key.length === 1 ? e.key.toLowerCase() : e.key); if (l >= 0) m.round?.release(l); };
    const away = () => { m.round?.held.fill(false); if (!m.auto) pause(); };
    raf = requestAnimationFrame(frame); addEventListener('keydown', down, true); addEventListener('keyup', up, true); addEventListener('blur', away);
    return () => { cancelAnimationFrame(raf); removeEventListener('keydown', down, true); removeEventListener('keyup', up, true); removeEventListener('blur', away); if (m.phase === 'play' && m.asked && live.playing) act('toggle'); };
  }, []);

  const best = o.best[bestKey(t, o.level, o.strum)], r = m.round, n = LANES[o.level], song = <header>{artUrl(t) && <img src={artUrl(t, 'l')} alt="" />}<div><h2>{t.title}</h2><p>{t.artist}</p></div></header>;
  const off = r && !auto && r.early.length >= 30 ? Math.round([...r.early].sort((a, b) => a - b)[r.early.length >> 1] * 1000) : 0;
  return <div class={'game' + (phase === 'play' ? ' on' : '')}>
    <canvas ref={canvas} aria-hidden="true" />
    {phase !== 'menu' && <><div class="tally"><span>Score</span><strong ref={score}>0</strong></div><div class="tally right"><span>Streak</span><strong ref={streak}>0</strong><b ref={times}>1×</b></div><div class="along"><i ref={bar} /></div><div class="count" ref={count} /></>}
    {auto && phase === 'play' && <div class="note">Playing itself. Esc to stop.</div>}
    {phase === 'menu' && <div class="sheet" role="dialog" aria-label="Play along">{song}
      <div class="levels" role="radiogroup" aria-label="Difficulty">{LEVELS.map((l, i) => { const b = o.best[bestKey(t, i, o.strum)]; return <button key={l} role="radio" aria-checked={o.level === i} onClick={() => setGame({ level: i })}><strong>{l}</strong><span>{chart ? `${chart.levels[i].length / 3} notes` : `${LANES[i]} keys`}</span><Stars n={b?.stars ?? 0} /></button>; })}</div>
      <div class="binds"><span>{bind >= 0 ? 'Press the key you want' : o.strum ? 'Hold these' : 'Your keys'}</span>{o.keys.slice(0, n).map((k, i) => <button key={i} class={'l' + i} aria-pressed={bind === i} title="Change this key" onClick={e => { setBind(bind === i ? -1 : i); e.currentTarget.blur(); }}>{bind === i ? '?' : show(k)}</button>)}</div>
      <div class="opts"><div class="choice" role="radiogroup" aria-label="Note speed">{SPEEDS.map(([l, v]) => <button key={l} role="radio" aria-checked={o.speed === v} onClick={() => setGame({ speed: v })}>{l}</button>)}</div>
        <label class="check"><input type="checkbox" checked={o.strum} onChange={e => setGame({ strum: e.currentTarget.checked })} /><span>Strum<small>Hold the keys and strum with ↑ or ↓. For guitar controllers.</small></span></label></div>
      {problem ? <p class="bad">{problem}</p> : best && <p>Your best is {best.score.toLocaleString('en-US')}.</p>}
      <footer><button class="btn go" disabled={!chart} onClick={() => begin(false)}>{chart ? 'Start' : problem ? 'Start' : 'Listening to the song…'}</button><button class="btn" disabled={!chart} onClick={() => begin(true)}>Watch it play</button><button class="btn" onClick={closeGame}>Close</button></footer></div>}
    {phase === 'pause' && <div class="sheet small" role="dialog" aria-label="Paused"><h2>Paused</h2><footer><button class="btn go" onClick={resume}>Keep playing</button><button class="btn" onClick={() => begin(auto)}>Start over</button><button class="btn" onClick={() => go('menu')}>Change level</button><button class="btn" onClick={closeGame}>Quit</button></footer></div>}
    {phase === 'done' && r && <div class="sheet" role="dialog" aria-label="Results">{song}<Stars n={r.stars} big />
      <dl><div><dt>Score</dt><dd>{Math.round(r.score).toLocaleString('en-US')}</dd></div><div><dt>Notes hit</dt><dd>{Math.round(r.accuracy * 100)}%</dd></div><div><dt>Longest streak</dt><dd>{r.best}</dd></div></dl>
      {auto ? <p>That was the computer. Your turn.</p> : record && <p class="new">New best on {LEVELS[o.level]}!</p>}
      {Math.abs(off) >= 12 && <p class="shift">You hit most notes about {Math.abs(off)} ms {off > 0 ? 'late' : 'early'}, which is often a delay in the screen or headphones. <button class="btn" onClick={() => { setGame({ shift: Math.max(-200, Math.min(200, o.shift + off)) }); r.early = []; say('Timing adjusted'); }}>Adjust the timing</button></p>}
      <footer><button class="btn go" onClick={() => begin(false)}>{auto ? 'Play it yourself' : 'Play again'}</button><button class="btn" onClick={() => go('menu')}>Change level</button>{current.value && current.value.id !== t.id && current.value.id > 0 && <button class="btn" onClick={() => { closeGame(); setTimeout(openGame); }}>Next song</button>}<button class="btn" onClick={closeGame}>Close</button></footer></div>}
  </div>;
}
const Stars = ({ n, big }: { n: number; big?: boolean }) => <div class={'stars' + (big ? ' big' : '')} role="img" aria-label={`${n} of 5 stars`}>{[0, 1, 2, 3, 4].map(i => <i key={i} class={i < n ? 'on' : ''}>★</i>)}</div>;
