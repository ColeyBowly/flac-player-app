import { useEffect, useMemo, useState } from 'preact/hooks';
import { act, byId, say, view, type Mix, type Track } from './state';
import { TrackList } from './library';

const choices = [
  ['calm', 'Calm', 'Soft and unhurried', [4, 8, 13, 10, 6, 4, 7, 12, 15, 10, 6]],
  ['energy', 'Energetic', 'Fast, with a strong beat', [10, 18, 8, 27, 13, 21, 9, 26, 11, 23, 14]],
  ['night', 'Late night', 'Warm and mellow', [16, 21, 15, 9, 5, 9, 17, 14, 8, 5, 3]],
] as const;
type Progress = { total: number; ready: number; failed: number; paused: boolean; gaming: boolean };
function useProgress() {
  const [p, set] = useState<Progress>();
  useEffect(() => {
    let live = true;
    const poll = async () => { const v = await act<Progress>('mixProgress'); if (live && v) set(v); };
    poll(); const timer = setInterval(poll, 1200);
    return () => { live = false; clearInterval(timer); };
  }, []);
  return { p, set };
}

function ProgressLine({ p, set }: ReturnType<typeof useProgress>) {
  if (!p) return <p class="note">Checking your library…</p>;
  if (!p.total) return <p class="note">Add a music folder to make mixes on this computer.</p>;
  const done = p.ready + p.failed >= p.total;
  return <div class="mix-progress">
    <span>{!done && (p.gaming ? 'Paused for game · ' : p.paused ? 'Paused · ' : 'Analysing · ')}{p.ready.toLocaleString()} of {p.total.toLocaleString()} songs ready{p.failed > 0 && ' · ' + p.failed + ' unavailable'}</span>
    {!done && <progress aria-label="Songs analysed" value={p.ready + p.failed} max={p.total} />}
    {(!done || p.paused) && <button class="link" onClick={async () => set(await act<Progress>('pauseMixes', { on: !p.paused }))}>{p.paused ? 'Resume' : 'Pause'}</button>}
  </div>;
}
export function MixShelf() {
  const progress = useProgress();
  return <section class="mix-shelf">
    <header><h3>Smart mixes</h3><ProgressLine {...progress} /></header>
    <div class="mix-buttons">{choices.map(([mode, name, hint, wave]) =>
      <button key={mode} onClick={() => view.value = { kind: 'mix', mode, name, ids: [] }}>
        <div aria-hidden="true">{wave.map(h => <i style={{ height: h + 'px' }} />)}</div>
        <strong>{name}</strong><span>{hint}</span>
      </button>)}</div>
    <h3>Saved playlists</h3>
  </section>;
}

export function MixPage({ mix }: { mix: Mix }) {
  const progress = useProgress(), p = progress.p;
  const [ids, set] = useState<number[]>(), [version, refresh] = useState(0);
  const index = byId.value, items = useMemo(() => ids?.map(id => index.get(id)).filter(Boolean) as Track[] ?? [], [ids, index]);
  const retry = !items.length && p ? p.ready : -1;
  useEffect(() => {
    let live = true;
    if (retry >= 0 || !ids) act<number[]>('makeMix', { kind: mix.mode, ids: mix.ids }).then(v => { if (live) set(v ?? []); });
    return () => { live = false; };
  }, [mix, retry, version]);
  const title = mix.mode === 'like' ? 'More like ' + mix.name : mix.name;
  const save = async () => {
    const id = await act<string>('savePlaylist', { playlist: { id: '', name: title, tracks: items.map(t => t.id) } });
    if (id) { say('Playlist created'); view.value = { kind: 'playlist', id }; }
  };
  return <section class="detail mix-page">
    <header><div><h2 title={title}>{title}</h2><ProgressLine {...progress} />
      {!!items.length && <div class="actions">
        <button class="btn go" onClick={() => act('playTracks', { ids, start: 0, ordered: true })}>Play mix</button>
        <button class="btn" onClick={() => { set(undefined); refresh(version + 1); }}>New mix</button>
        <button class="btn" onClick={save}>Save as playlist</button>
        <span>{items.length} {items.length === 1 ? 'song' : 'songs'}</span>
      </div>}
    </div></header>
    {items.length ? <TrackList items={items} /> : <div class="empty scroll">
      {!ids || !p ? <p>Finding songs…</p> : !p.total ? <button class="btn go" onClick={() => act('addFolder')}>Choose a folder</button> :
        p.ready + p.failed < p.total ? <p>{p.paused ? 'Resume analysis to find more songs.' : 'Your mix will appear as soon as there are enough songs to compare.'}</p> :
          <p>No other songs to match yet. Try a different song or add another album.</p>}
    </div>}
  </section>;
}
