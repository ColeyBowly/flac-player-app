import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { act, artUrl, byId, canBack, canForward, step, current, fmtTime, folders, kHz, playlists, say, scanning, search, tracks, view, type Track, type View } from './state';
import { History } from './history';
import { MixPage, MixShelf } from './mixes';
import './listening.css';
import { Icon } from './icons';
import { newPlaylist, openMenu, trackMenu } from './menu';

const albumKey = (t: Track) => (t.albumArtist || t.artist) + '\u0001' + t.album;
const byAlbum = (a: Track, b: Track) => a.disc - b.disc || a.no - b.no || a.title.localeCompare(b.title);
interface Album { key: string; name: string; artist: string; year: number; art: Track | null; items: Track[] }
function group(ts: Track[]): Album[] {
  const m = new Map<string, Album>();
  for (const t of ts) { const k = albumKey(t); let a = m.get(k); if (!a) m.set(k, a = { key: k, name: t.album, artist: t.albumArtist || t.artist, year: t.year, art: null, items: [] }); a.items.push(t); if (!a.art && t.art) a.art = t; }
  for (const a of m.values()) a.items.sort(byAlbum);
  return [...m.values()].sort((a, b) => a.artist.localeCompare(b.artist) || a.year - b.year || a.name.localeCompare(b.name));
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const total = (ts: Track[]) => { const m = Math.round(ts.reduce((s, t) => s + t.dur, 0) / 60); return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`; };

type Sort = 'title' | 'artist' | 'album' | 'dur' | 'rate';
const ROW = 32;
export function TrackList({ items, numbered, sortable, onRemove }: { items: Track[]; numbered?: boolean; sortable?: boolean; onRemove?: (idx: number[]) => void }) {
  const box = useRef<HTMLDivElement>(null), [top, setTop] = useState(0), [h, setH] = useState(600), [sel, setSel] = useState(new Set<number>()), anchor = useRef(0), [sort, setSort] = useState<{ by: Sort; up: boolean } | null>(null);
  useEffect(() => { const ro = new ResizeObserver(() => setH(box.current?.clientHeight ?? 600)); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  const rows = useMemo(() => !sort ? items : [...items].sort((a, b) => { const x = a[sort.by], y = b[sort.by]; return (typeof x === 'number' ? x - (y as number) : String(x).localeCompare(String(y))) * (sort.up ? 1 : -1); }), [items, sort]);
  useEffect(() => { setSel(new Set()); }, [items, sort]);
  const from = Math.max(0, Math.floor(top / ROW) - 6), to = Math.min(rows.length, Math.ceil((top + h) / ROW) + 6), playing = current.value?.id;
  const pick = (i: number, e: MouseEvent | KeyboardEvent) => { const s = e.ctrlKey ? new Set(sel) : new Set<number>(); if (e.shiftKey) for (let k = Math.min(anchor.current, i); k <= Math.max(anchor.current, i); k++) s.add(k); else { if (e.ctrlKey && s.has(i)) s.delete(i); else s.add(i); anchor.current = i; } setSel(s); };
  const play = (i: number) => act('playTracks', { ids: rows.map(t => t.id), start: i, ordered: view.value.kind === 'mix' });
  const chosen = () => [...sel].sort((a, b) => a - b);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); const cur = sel.size ? Math.max(...sel) : -1, i = Math.max(0, Math.min(rows.length - 1, (e.key === 'ArrowDown' ? cur + 1 : (sel.size ? Math.min(...sel) : 1) - 1))); setSel(new Set([i])); anchor.current = i; const b = box.current!; if (i * ROW < b.scrollTop) b.scrollTop = i * ROW; else if ((i + 1) * ROW > b.scrollTop + b.clientHeight - 30) b.scrollTop = (i + 2) * ROW - b.clientHeight; }
    if ((e.key === 'ContextMenu' || e.shiftKey && e.key === 'F10') && sel.size) {
      e.preventDefault(); const r = box.current!.getBoundingClientRect();
      openMenu(new MouseEvent('contextmenu', { clientX: r.left + 60, clientY: r.top + 32 + chosen()[0] * ROW - box.current!.scrollTop }), trackMenu(chosen().map(i => rows[i])));
    }
    if (e.key === 'Enter' && sel.size) { e.preventDefault(); play(chosen()[0]); }
    if (e.key === 'a' && e.ctrlKey) { e.preventDefault(); setSel(new Set(rows.map((_, i) => i))); }
    if (e.key === 'Delete' && onRemove && sel.size && !sort) onRemove(chosen());
  };
  const Head = ({ by, children, c }: { by: Sort; children: string; c: string }) => sortable ? <button class={c} onClick={() => setSort(sort?.by === by ? (sort.up ? { by, up: false } : null) : { by, up: true })}>{children}{sort?.by === by ? (sort.up ? ' ▴' : ' ▾') : ''}</button> : <span class={c}>{children}</span>;
  return <div class={'tracks' + (numbered ? ' numbered' : '')} ref={box} tabIndex={0} role="listbox" aria-multiselectable="true" aria-label="Tracks" onKeyDown={onKey} onScroll={e => setTop(e.currentTarget.scrollTop)}>
    <div class="row head">{numbered && <span class="n" />}<Head by="title" c="t">Title</Head><Head by="artist" c="a">Artist</Head>{!numbered && <Head by="album" c="al">Album</Head>}<Head by="rate" c="q">Quality</Head><Head by="dur" c="d">Time</Head></div>
    <div style={{ height: rows.length * ROW + 'px', position: 'relative' }}>
      {rows.slice(from, to).map((t, k) => { const i = from + k; return <div key={i} role="option" aria-selected={sel.has(i)} class={'row' + (sel.has(i) ? ' sel' : '') + (t.id === playing ? ' now' : '')} style={{ position: 'absolute', top: i * ROW + 'px', left: 0, right: 0 }} draggable
        onClick={e => pick(i, e)} onDblClick={() => play(i)}
        onDragStart={e => { const ids = (sel.has(i) ? chosen().map(x => rows[x]) : [t]).map(x => x.id); e.dataTransfer!.setData('application/x-tracks', JSON.stringify(ids)); }}
        onContextMenu={e => { const ix = sel.has(i) ? chosen() : [i]; if (!sel.has(i)) pick(i, { ctrlKey: false, shiftKey: false } as MouseEvent); openMenu(e, trackMenu(ix.map(x => rows[x]), onRemove && !sort ? [{ label: 'Remove from playlist', run: () => onRemove(ix) }] : [])); }}>
        {numbered && <span class="n">{t.no || ''}</span>}<span class="t">{t.title}</span><span class="a">{t.artist}</span>{!numbered && <span class="al">{t.album}</span>}
        <span class="q">{t.codec} {t.bits ? `${t.bits}/${+(t.rate / 1000).toFixed(1)}` : `${t.kbps}k`}</span><span class="d">{fmtTime(t.dur)}</span></div>; })}
    </div>
  </div>;
}

const Cover = ({ t, size = 's' }: { t: Track | null; size?: 's' | 'l' }) => t?.art ? <img src={artUrl(t, size)} loading="lazy" alt="" /> : <span class="noart" aria-hidden="true" />;
function AlbumGrid({ albums }: { albums: Album[] }) {
  return <div class="grid">{albums.map(a => <button key={a.key} class="album" onClick={() => (view.value = { kind: 'album', key: a.key })} onDblClick={() => act('playTracks', { ids: a.items.map(t => t.id), start: 0 })}
    onContextMenu={e => openMenu(e, trackMenu(a.items, [], a.name))} draggable onDragStart={e => e.dataTransfer!.setData('application/x-tracks', JSON.stringify(a.items.map(t => t.id)))}>
    <Cover t={a.art} /><strong title={a.name}>{a.name}</strong><span>{a.artist}</span></button>)}</div>;
}
function Actions({ items }: { items: Track[] }) {
  const ids = items.map(t => t.id);
  return <div class="actions"><button class="btn go" disabled={!ids.length} onClick={() => act('playTracks', { ids, start: 0 })}>Play</button>
    <button class="btn" disabled={!ids.length} onClick={() => act('playTracks', { ids, start: 0, shuffle: true })}>Shuffle</button><button class="btn" disabled={!ids.length} onClick={() => { act('enqueue', { ids, next: false }); say('Added to queue'); }}>Add to queue</button></div>;
}

export function Library() {
  const v = view.value, q = search.value.trim().toLowerCase(), all = tracks.value, input = useRef<HTMLInputElement>(null);
  const mine = useMemo(() => all.filter(t => !t.loose), [all]);
  const found = useMemo(() => { if (!q) return mine; const w = q.split(/\s+/); return mine.filter(t => { const s = `${t.title} ${t.artist} ${t.albumArtist} ${t.album} ${t.genre} ${t.year}`.toLowerCase(); return w.every(x => s.includes(x)); }); }, [mine, q]);
  const sorted = useMemo(() => [...found].sort((a, b) => a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album) || byAlbum(a, b)), [found]);
  const albums = useMemo(() => group(found), [found]);
  const artists = useMemo(() => { const m = new Map<string, Album[]>(); for (const a of albums) m.set(a.artist, [...(m.get(a.artist) ?? []), a]); return [...m].sort((a, b) => a[0].localeCompare(b[0])); }, [albums]);
  const tab = (kind: 'albums' | 'artists' | 'tracks' | 'playlists' | 'history', n: string, also: string) => <button aria-pressed={v.kind === kind || v.kind === also || kind === 'playlists' && v.kind === 'mix'} onClick={() => (view.value = { kind } as View)}>{n}</button>;
  let body;
  if (v.kind === 'history') body = <History />;
  else if (v.kind === 'mix') body = <MixPage key={v.mode + v.ids.join(',')} mix={v} />;
  else if (!mine.length && v.kind !== 'playlists' && v.kind !== 'playlist') body = <div class="empty"><h2>{scanning.value != null ? 'Reading your music…' : folders.value.length ? 'No music found in your folders' : 'Add your music'}</h2><p>{scanning.value ?? 'Choose a folder and Faceplate will find the FLAC, MP3, WAV and M4A files inside it. Your files are never changed.'}</p>{scanning.value == null && <button class="btn go" onClick={() => act('addFolder')}>Choose a folder</button>}</div>;
  else if (v.kind === 'album') { const a = albums.find(x => x.key === v.key) ?? group(mine).find(x => x.key === v.key); body = a ? <div class="detail"><header><Cover t={a.art} size="l" /><div><h2>{a.name}</h2><p><button class="link" onClick={() => (view.value = { kind: 'artist', name: a.artist })}>{a.artist}</button></p><p>{[a.year || '', plural(a.items.length, 'track'), total(a.items), `${a.items[0].codec} ${a.items[0].bits ? a.items[0].bits + '-bit ' : ''}${kHz(a.items[0].rate)}`].filter(Boolean).join(', ')}</p><Actions items={a.items} /></div></header><TrackList items={a.items} numbered /></div> : null; }
  else if (v.kind === 'artist') { const as = artists.find(x => x[0] === v.name)?.[1] ?? []; body = <div class="detail scroll"><header><div><h2>{v.name}</h2><Actions items={as.flatMap(a => a.items)} /></div></header><AlbumGrid albums={as} /></div>; }
  else if (v.kind === 'playlists') body = <div class="scroll"><MixShelf /><div class="list">{playlists.value.map(p => <button key={p.id} onClick={() => (view.value = { kind: 'playlist', id: p.id })} onContextMenu={e => openMenu(e, [{ label: 'Play', run: () => act('playTracks', { ids: p.tracks, start: 0 }) }, { label: 'Export as M3U', run: () => act('exportPlaylist', { id: p.id }) }, { label: 'Delete playlist', run: () => act('deletePlaylist', { id: p.id }) }])}><strong>{p.name}</strong><span>{plural(p.tracks.length, 'track')}</span></button>)}
    <div class="actions pad"><button class="btn" onClick={async () => { const id = await newPlaylist(); if (id) view.value = { kind: 'playlist', id }; }}>New playlist</button><button class="btn" onClick={() => act('importPlaylist')}>Import M3U</button></div></div></div>;
  else if (v.kind === 'playlist') { const p = playlists.value.find(x => x.id === v.id), items = p?.tracks.map(i => byId.value.get(i)).filter(Boolean) as Track[] ?? []; body = p ? <div class="detail" onDragOver={e => e.preventDefault()} onDrop={e => { const d = e.dataTransfer?.getData('application/x-tracks'); if (d) act('savePlaylist', { playlist: { ...p, tracks: [...p.tracks, ...JSON.parse(d)] } }); }}><header><div><input class="rename" aria-label="Playlist name" value={p.name} onChange={e => act('savePlaylist', { playlist: { ...p, name: e.currentTarget.value.trim() || p.name } })} /><p>{plural(items.length, 'track')}, {total(items)}</p><Actions items={items} /></div></header>{items.length ? <TrackList items={items} onRemove={ix => { const idx = new Set(ix); let k = -1; act('savePlaylist', { playlist: { ...p, tracks: p.tracks.filter(id => { if (!byId.value.has(id)) return true; k++; return !idx.has(k); }) } }); }} /> : <div class="empty"><p>Right-click any track and choose "Add to playlist".</p></div>}</div> : null; }
  else if (!found.length) body = <div class="empty"><h2>Nothing matches "{search.value}"</h2><button class="btn" onClick={() => (search.value = '')}>Clear search</button></div>;
  else if (v.kind === 'artists') body = <div class="list scroll">{artists.map(([n, as]) => <button key={n} onClick={() => (view.value = { kind: 'artist', name: n })} onContextMenu={e => openMenu(e, trackMenu(as.flatMap(a => a.items), [], n))}><strong>{n}</strong><span>{plural(as.length, 'album')}, {plural(as.reduce((s, a) => s + a.items.length, 0), 'track')}</span></button>)}</div>;
  else if (v.kind === 'tracks') body = <TrackList items={sorted} sortable />;
  else body = <div class="scroll"><AlbumGrid albums={albums} /></div>;
  return <main class="library">
    <div class="bar"><div class="nav"><button class="bare" aria-label="Back" title="Back (Alt+Left)" disabled={!canBack.value} onClick={() => step(-1)}><Icon n="back" /></button><button class="bare" aria-label="Forward" title="Forward (Alt+Right)" disabled={!canForward.value} onClick={() => step(1)}><Icon n="fwd" /></button></div><nav class="tabs" aria-label="Library">{tab('albums', 'Albums', 'album')}{tab('artists', 'Artists', 'artist')}{tab('tracks', 'Tracks', '')}{tab('playlists', 'Playlists', 'playlist')}{tab('history', 'History', '')}</nav>
      <label class="search"><Icon n="search" s={16} /><input id="search" ref={input} type="search" placeholder="Search your library" value={search.value} onInput={e => { search.value = e.currentTarget.value; if (['album', 'artist', 'playlist', 'playlists', 'mix', 'history'].includes(v.kind)) view.value = { kind: v.kind === 'artist' ? 'artists' : v.kind === 'album' ? 'albums' : 'tracks' }; }} /></label></div>
    {body}
    {scanning.value != null && mine.length > 0 && <div class="scan">{scanning.value}</div>}
  </main>;
}
