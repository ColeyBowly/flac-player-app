import { useEffect, useRef, useState } from 'preact/hooks';
import { act, artUrl, say, SERVICES, tracks, type Service } from './state';
import { poster } from './poster';

export type Ranked = { name: string; by: string; art: string | null; plays: number };
export type Review = {
  years: number[]; seconds: number; songs: number; plays: number; days: number; run: number; busiest: string; peak: number;
  months: number[]; tracks: Ranked[]; artists: Ranked[]; albums: Ranked[]; facts: string[];
  recent: { at: string; t: string; a: string; b: string; s: Service | 'local' }[];
};
type Result = { recording: boolean; review: Review };
export const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export function duration(sec: number) {
  if (!sec) return [0, 'sec'];
  if (sec < 60) return [Math.floor(sec) || '<1', 'sec'];
  if (sec < 3600) return [Math.floor(sec / 60), 'min'];
  return [(sec / 3600).toLocaleString(undefined, { maximumFractionDigits: 1 }), 'hr'];
}
export const day = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
export function cover(item: Ranked) {
  const hash = item.art;
  if (hash && /^s:[a-f0-9]+$/i.test(hash)) return 'https://media.faceplate/spotify/' + hash.slice(2);
  if (hash && /^[a-f0-9]+$/i.test(hash)) return artUrl({ art: hash });
  return artUrl(tracks.value.find(t => t.art && (item.by ? (t.artist === item.by || t.albumArtist === item.by) && (t.title === item.name || t.album === item.name) : t.artist === item.name)));
}
function Ranking({ name, list }: { name: string; list: Ranked[] }) {
  return list.length ? <div><h3>{name}</h3>{list.map((song, i) => {
    const url = cover(song);
    return <div class="rank" title={[song.name, song.by, song.plays + (song.plays === 1 ? ' play' : ' plays')].filter(Boolean).join(' · ')}>
      <small>{i + 1}</small><div class="record">{url && <img alt="" src={url} onError={e => e.currentTarget.removeAttribute('src')} />}</div>
      <div><strong>{song.name}</strong>{song.by && <span>{song.by}</span>}</div><small>{song.plays.toLocaleString()}</small>
    </div>;
  })}</div> : null;
}
function Summary({ r, year }: { r: Review; year: number }) {
  const [value, unit] = duration(r.seconds), max = Math.max(...r.months);
  return <>
    <div class="listening">
      <div class="figures">{[[value, unit], [r.songs.toLocaleString(), r.songs === 1 ? 'song' : 'songs'], [r.plays.toLocaleString(), r.plays === 1 ? 'play' : 'plays']].map(([v, label]) =>
        <div><strong>{v}</strong> {label}</div>)}</div>
      <div class="months" role="list" aria-label={year ? 'Time by month' : 'Time by month across all years'}>{r.months.map((s, i) => {
        const label = months[i] + ' · ' + duration(s).join(' ');
        return <div role="listitem" aria-label={label} title={label}><i class={s === max ? 'peak' : ''} style={{ height: (s ? Math.max(3, 42 * s / max) : 1) + 'px' }} />{months[i]}</div>;
      })}</div>
    </div>
    <div class="milestones"><span>Busiest day <b>{day(r.busiest)} · {duration(r.peak).join(' ')}</b></span>
      <span>Longest run <b>{r.run} {r.run === 1 ? 'day' : 'days'}</b></span>
      <span>Days listening <b>{r.days}</b></span></div>
    {!r.plays && <p class="note">Your listening time is here. Rankings start after half a song or four minutes, whichever comes first.</p>}
    {!!r.plays && <div class="rankings"><Ranking name="Top songs" list={r.tracks} /><Ranking name="Top artists" list={r.artists} /><Ranking name="Top albums" list={r.albums} /></div>}
    {!!r.facts.length && <div class="facts">{r.facts.slice(0, 3).map(f => <p>{f}</p>)}</div>}
    {!!r.recent.length && <details><summary>Recent plays</summary>{r.recent.map(t => <div class="recent">
      <time>{new Date(t.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
      <span title={[t.t, t.a, t.b].join(' · ')}>{t.t} · {t.a}{t.b && ' · ' + t.b}</span><small>{t.s === 'local' ? 'Local' : SERVICES[t.s]}</small>
    </div>)}</details>}
  </>;
}
export function History() {
  const now = new Date().getFullYear(), [year, choose] = useState(now), [data, set] = useState<Result>();
  const [busy, saving] = useState(false), dialog = useRef<HTMLDialogElement>(null), sequence = useRef(0);
  async function load() {
    const n = ++sequence.current, v = await act<Result>('history', { year });
    if (n === sequence.current && v) set(v);
  }
  useEffect(() => {
    load(); const timer = setInterval(load, 30000);
    return () => { sequence.current++; clearInterval(timer); };
  }, [year]);
  if (!data) return <div class="empty"><p>Reading your listening history…</p></div>;
  const r = data.review, period = year ? String(year) : 'All time';
  async function save() {
    saving(true);
    try { await act('saveReview', { period, png: await poster(r, period) }); }
    catch { say('Could not create the picture. Please try again.', true); }
    finally { saving(false); }
  }
  return <section class="history scroll">
    <header><h2>Listening history</h2>
      <select aria-label="Listening period" value={year} onChange={e => { set(undefined); choose(+e.currentTarget.value); }}>
        {[...new Set([now, ...r.years])].sort((a, b) => b - a).map(y => <option value={y}>{y}</option>)}<option value="0">All time</option>
      </select>
      {r.seconds > 0 && <button class="btn go" disabled={busy} onClick={save}>Save picture</button>}
    </header>
    {r.seconds > 0 ? <Summary r={r} year={year} /> :
      <div class="first-listen"><div class="record" aria-hidden="true" /><div><h3>{!data.recording ? 'Listening history is off' : r.years.length ? 'No listens in ' + year + ' yet' : 'Your next song starts here'}</h3>
        <p>{data.recording ? 'Play a local song, Spotify or Apple Music. After half a song or four minutes, whichever comes first, it counts as a play.' : 'Turn on recording when you want to keep track of what you hear.'}</p></div></div>}
    <footer><label class="check"><input type="checkbox" role="switch" checked={data.recording} onKeyDown={e => e.stopPropagation()} onChange={async e => {
      if (await act('recordHistory', { on: e.currentTarget.checked })) load();
    }} /><span>Record listening history<small>Kept on this computer only</small></span></label>
      <button class="btn" disabled={!r.years.length} onClick={() => dialog.current?.showModal()}>Delete history</button>
    </footer>
    <dialog ref={dialog} aria-labelledby="confirm-history" onKeyDown={e => e.stopPropagation()}>
      <h3 id="confirm-history">Delete all listening history?</h3><p>This removes every year. You can’t undo it.</p>
      <div class="actions"><button class="btn" onClick={() => dialog.current?.close()}>Cancel</button>
        <button class="btn go" onClick={async () => {
          dialog.current?.close(); if (!await act('clearHistory')) return;
          if (year === now) load(); else { set(undefined); choose(now); }
        }}>Delete all history</button></div>
    </dialog>
  </section>;
}
