import { useRef, useState } from 'preact/hooks';
import { LEVELS, type Chart } from './highway';
import { boundaries, type Loop } from './practice';
import type { GamePrefs, Part, Track } from './state';
import './gamePanels.css';

export interface Result { part: Part; level: number; score: number; accuracy: number; streak: number; stars: number; fullCombo: boolean }
export interface Entry { id: number; title: string; artist: string; result: Result }
export const Stars = ({ n, big }: { n: number; big?: boolean }) => <div class={'stars' + (big ? ' big' : '')} role="img" aria-label={`${n} of 5 stars`}>{[0, 1, 2, 3, 4].map(i => <i key={i} class={i < n ? 'on' : ''}>★</i>)}</div>;
/** Best runs from before there was a career, which only kept a score and stars. */
export function withOlder(rows: Entry[], best: GamePrefs['best'], tracks: Track[]): Entry[] {
  const songs = new Map(tracks.map(t => [`${t.artist}|${t.title}|${Math.round(t.dur)}`, t])), out = new Map(rows.map(r => [`${r.id}|${r.result.part}|${r.result.level}`, r]));
  for (const [key, was] of Object.entries(best)) {
    const m = /^(.*\|\d+)\|([0-3])s?(?:\|(guitar|bass|drums|vocals))?$/.exec(key), t = m && songs.get(m[1]); if (!t) continue;
    const part = (m![3] ?? 'everything') as Part, level = +m![2], at = `${t.id}|${part}|${level}`, now = out.get(at)?.result;
    if (!now || now.score < was.score) out.set(at, { id: t.id, title: t.title, artist: t.artist, result: { part, level, score: was.score, stars: Math.max(was.stars, now?.stars ?? 0), accuracy: now?.accuracy ?? -1, streak: now?.streak ?? 0, fullCombo: now?.fullCombo ?? false } });
  }
  return [...out.values()];
}
const gems = ['Classic', 'Halo', 'Tile', 'Prism', 'Bolt'], roads = ['Timber', 'Circuit', 'Velvet', 'Ice', 'Orbit'];
export const unlock = [0, 3, 8, 16, 30];
export function Career({ rows, prefs, change, back }: { rows: Entry[]; prefs: GamePrefs; change: (p: Partial<GamePrefs>) => void; back: () => void }) {
  const songs = new Set(rows.map(x => x.id)).size, combos = rows.filter(x => x.result.fullCombo).length;
  const total = rows.reduce((n, row) => n + row.result.stars, 0), next = unlock.findIndex(n => n > total);
  const looks = (names: string[], key: 'gem' | 'road', title: string) => <div class="looks" role="radiogroup" aria-label={title}><strong>{title}</strong>
    {names.map((name, i) => <button key={name} role="radio" disabled={total < unlock[i]} aria-checked={(prefs[key] ?? 0) === i} onClick={() => change({ [key]: i })}>
      <i class={key + i} />{name}{total < unlock[i] && <small>{unlock[i]} ★</small>}</button>)}</div>;
  return <div class="sheet career" role="dialog" aria-label="Career">
    <header><div><h2>Career</h2><p>{songs} {songs === 1 ? 'song' : 'songs'} · {combos} full {combos === 1 ? 'combo' : 'combos'}</p></div><strong>{total} ★</strong></header>
    <div class="rewards"><div class="meter"><i style={{ width: (next < 0 ? 100 : 100 * total / unlock[next]) + '%' }} /></div>
      <p>{next < 0 ? 'All styles unlocked' : `${unlock[next] - total} more ★ to unlock ${gems[next]} notes and the ${roads[next]} highway`}</p></div>
    {looks(gems, 'gem', 'Notes')}{looks(roads, 'road', 'Highway')}
    <div class="results" tabIndex={0} aria-label="Best runs">
      {!rows.length && <p>Finish a song to earn your first stars. Each instrument and difficulty has its own best run.</p>}
      {[...rows].sort((a, b) => b.result.score - a.result.score).map(({ id, title, artist, result: r }) =>
        <div class="run" key={id + r.part + r.level}><div><strong>{title}</strong><p>{artist}</p></div>
          <div><span>{LEVELS[r.level]} · {r.part}</span><p>{r.accuracy < 0 ? 'An earlier best' : `${(r.accuracy * 100).toFixed(1)}% · ${r.streak} streak${r.fullCombo ? ' · Full combo' : ''}`}</p></div>
          <div><strong>{r.score.toLocaleString('en-US')}</strong><Stars n={r.stars} /></div></div>)}
    </div>
    <footer><button class="btn go" onClick={back}>Back to song</button></footer>
  </div>;
}

export const clock = (sec: number) => {
  const ms = Math.round(sec * 100);
  return `${Math.floor(ms / 6000)}:${(ms % 6000 / 100).toFixed(2).padStart(5, '0')}`;
};
export function Practice({ track, chart, level, last, play, back }: { track: Track; chart: Chart; level: number; last?: Loop; play: (loop: Loop) => void; back: () => void }) {
  const duration = track.dur, cuts = boundaries(chart, duration), flat = chart.levels[level]!, bins = new Array<number>(120).fill(0);
  const index = (v: number) => { const i = cuts.findIndex(t => t >= v); return i < 0 ? cuts.length - 1 : i > 0 && v - cuts[i - 1] < cuts[i] - v ? i - 1 : i; };
  const [a, setA] = useState(index(last?.start ?? 0)), [b, setB] = useState(index(last?.end ?? Math.max(duration * .18, 16, flat[0] + 8))), [percent, setSpeed] = useState(last?.percent ?? 70);
  const dragging = useRef(false), start = cuts[a], end = cuts[b], left = start / duration * 100, right = end / duration * 100;
  let count = 0;
  for (let i = 0; i < flat.length; i += 3) { bins[Math.min(119, Math.floor(flat[i] * 120 / duration))]++; if (flat[i] >= start && flat[i] < end) count++; }
  const peak = Math.max(1, ...bins);
  const move = (e: PointerEvent, down: boolean) => {
    const el = e.currentTarget as HTMLElement, rect = el.getBoundingClientRect();
    const at = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration;
    if (down) { dragging.current = at < (start + end) / 2; el.setPointerCapture(e.pointerId); }
    if (el.hasPointerCapture(e.pointerId)) dragging.current ? setA(Math.min(b - 1, index(at))) : setB(Math.max(a + 1, index(at)));
  };
  return <div class="sheet practice" role="dialog" aria-label="Practice">
    <header><div><h2>Practice</h2><p>{track.title} · {LEVELS[level]}</p></div><strong>{count} notes</strong></header>
    <p>Drag either edge to repeat a section.{chart.beats.length > 0 && ' Edges snap to bars.'} Practice runs don’t count toward your career.</p>
    <div class="density" onPointerDown={e => move(e, true)} onPointerMove={e => move(e, false)}>
      {bins.map((n, i) => <i key={i} style={{ height: (2 + 88 * n / peak) + '%' }} class={i + 1 > left * 1.2 && i < right * 1.2 ? 'lit' : ''} />)}
      <div style={{ left: left + '%', right: (100 - right) + '%' }} />
    </div>
    {(['Start', 'End', 'Speed'] as const).map((label, i) => {
      const min = i === 2 ? 50 : 0, max = i === 2 ? 100 : cuts.length - 1, value = [a, b, percent][i], text = [clock(start), clock(end), percent + '%'][i];
      return <label class="adjust" key={label}><span>{label}</span><input type="range" min={min} max={max} step={i === 2 ? 5 : 1} value={value} aria-label={label} aria-valuetext={text} style={{ '--v': (value - min) * 100 / Math.max(1, max - min) + '%' }} onInput={e => { const v = +e.currentTarget.value; if (i === 0) setA(Math.min(v, b - 1)); else if (i === 1) setB(Math.max(a + 1, v)); else setSpeed(v); }} /><b>{text}</b></label>;
    })}
    <footer><button class="btn go" disabled={!count} onClick={() => play({ start, end, percent })}>Start practice</button><button class="btn" onClick={back}>Back to song</button></footer>
  </div>;
}
