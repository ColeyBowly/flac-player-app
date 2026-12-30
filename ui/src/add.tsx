import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { call } from './bridge';
import { act, fmtTime, playlists, say, type Track } from './state';

interface List { id: string; name: string; count: number; owner: string }
interface Hit { uri: string; title: string; artist: string; album: string; dur: number; sure: boolean }
interface Account { clientId: string; connected: boolean; name: string; redirect: string }
/** A song's Spotify equivalent. pick is -1 until something is chosen. */
interface Found { hits: Hit[]; pick: number; error?: string }

/** The songs being added, while the picker is open. */
export const adding = signal<Track[] | null>(null);
export const openAdd = (ts: Track[]) => { if (ts.length) adding.value = ts; };
const lists = signal<List[] | null>(null); // kept between openings, so the list appears at once
const names = (n: string[]) => n.length < 3 ? n.join(' and ') : `${n[0]}, ${n[1]} and ${n.length - 2} more`;
const toggled = (s: Set<string>, k: string) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; };

export function AddToPlaylists() { return adding.value ? <Picker songs={adding.value} /> : null; }

function Picker({ songs }: { songs: Track[] }) {
  const ref = useRef<HTMLDialogElement>(null), alive = useRef(true), one = songs.length === 1;
  const [mine, setMine] = useState(new Set<string>()), [theirs, setTheirs] = useState(new Set<string>()), [fresh, setFresh] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null), [problem, setProblem] = useState(''), [filter, setFilter] = useState(''), [busy, setBusy] = useState(false), [failed, setFailed] = useState('');
  const [found, setFound] = useState<Record<number, Found>>({}), looking = useRef(false);
  const close = () => { adding.value = null; };
  useEffect(() => { ref.current!.showModal(); act<Account>('spotifyAccount').then(a => { if (alive.current && a) setAccount(a); }); return () => { alive.current = false; }; }, []);

  const load = () => { setProblem(''); call<List[]>('spotifyLists').then(l => { lists.value = l; }).catch(e => { setProblem(e.message); act<Account>('spotifyAccount').then(a => a && setAccount(a)); }); };
  useEffect(() => { if (account?.connected) load(); }, [account?.connected]);

  // Look the songs up as soon as it is useful: straight away for one, otherwise when a Spotify playlist is ticked.
  const wanted = !!account?.connected && (one || theirs.size > 0);
  const look = async (which: Track[]) => {
    if (looking.current) return; looking.current = true; const left = [...which];
    const worker = async () => { for (let t; alive.current && (t = left.shift());) { const id = t.id; let f: Found;
      try { const hits = await call<Hit[]>('spotifyMatch', { id }); f = { hits, pick: hits[0]?.sure ? 0 : -1 }; } catch (e) { f = { hits: [], pick: -1, error: (e as Error).message }; }
      if (alive.current) setFound(o => ({ ...o, [id]: f })); } };
    await Promise.all([worker(), worker(), worker()]); looking.current = false;
  };
  useEffect(() => { if (wanted) look(songs.filter(t => !found[t.id])); }, [wanted]);

  const done = songs.filter(t => found[t.id]).length, uris = songs.map(t => found[t.id]?.hits[found[t.id].pick]?.uri).filter(Boolean) as string[];
  const waiting = theirs.size > 0 && done < songs.length, total = mine.size + theirs.size + (fresh !== null ? 1 : 0), unmatched = theirs.size > 0 && !waiting && !uris.length;
  const add = async () => {
    setBusy(true); setFailed(''); const into: string[] = [], had: string[] = [], bad: string[] = [];
    try {
      if (mine.size || fresh !== null) {
        const r = await call<{ name: string; added: number }[]>('addToPlaylists', { ids: songs.map(t => t.id), to: [...mine], create: fresh === null ? null : fresh.trim() || `Playlist ${playlists.value.length + 1}` });
        r.forEach(x => (x.added ? into : had).push(x.name)); setMine(new Set()); setFresh(null);
      }
      if (theirs.size) {
        const r = await call<{ id: string; name: string; added: number; error: string | null }[]>('spotifyAdd', { uris, to: (lists.value ?? []).filter(l => theirs.has(l.id)).map(l => ({ id: l.id, name: l.name })) });
        r.forEach(x => { if (x.error) bad.push(`${x.name}: ${x.error}`); else (x.added ? into : had).push(x.name); });
        if (lists.value) lists.value = lists.value.map(l => ({ ...l, count: l.count + (r.find(x => x.id === l.id)?.added ?? 0) }));
        setTheirs(new Set(r.filter(x => x.error).map(x => x.id)));
      }
      const missed = theirs.size ? songs.length - uris.length : 0;
      const text = [into.length && `Added to ${names(into)}.`, had.length && `Already in ${names(had)}.`, missed && `${missed} not added on Spotify.`].filter(Boolean).join(' ');
      if (bad.length) setFailed([text, ...bad].filter(Boolean).join(' ')); else { say(text); close(); }
    } catch (e) { setFailed((e as Error).message); }
    if (alive.current) setBusy(false);
  };

  const fits = (n: string) => n.toLowerCase().includes(filter.trim().toLowerCase()), local = playlists.value.filter(p => fits(p.name)), remote = (lists.value ?? []).filter(l => fits(l.name));
  return <dialog class="add" ref={ref} aria-labelledby="add-title" onKeyDown={e => e.stopPropagation()} onClose={close} onMouseDown={e => { if (e.target === ref.current && !busy) close(); }}>
    <form onSubmit={e => { e.preventDefault(); if (total && !busy && !waiting && !unmatched) add(); }}>
      <h2 id="add-title">{one ? <>Add “{songs[0].title}”</> : `Add ${songs.length} songs`}</h2>
      {playlists.value.length + (lists.value?.length ?? 0) > 8 && <input type="search" aria-label="Find a playlist" placeholder="Find a playlist" value={filter} onInput={e => setFilter(e.currentTarget.value)} />}
      <div class="scroll">
        <h3>My playlists</h3>
        {local.map(p => { const has = songs.filter(t => p.tracks.includes(t.id)).length, all = has === songs.length;
          return <label class="pickrow" key={p.id}><input type="checkbox" disabled={all || busy} checked={all || mine.has(p.id)} onChange={() => setMine(toggled(mine, p.id))} /><span>{p.name}</span><small>{all ? 'Already there' : has ? `Has ${has} of ${songs.length}` : p.tracks.length}</small></label>; })}
        {fresh === null ? <button type="button" class="link pad" onClick={() => setFresh('')}>New playlist</button>
          : <div class="pickrow"><input type="checkbox" checked aria-label="Create this playlist" onChange={() => setFresh(null)} /><input name="fresh" aria-label="New playlist name" placeholder={`Playlist ${playlists.value.length + 1}`} value={fresh} ref={el => { if (el && !el.dataset.f) { el.dataset.f = '1'; el.focus(); } }} onInput={e => setFresh(e.currentTarget.value)} /></div>}
        <h3>Spotify playlists{account?.connected && <button type="button" class="link" title={`Connected as ${account.name}`} onClick={() => act('spotifyDisconnect').then(() => { lists.value = null; setTheirs(new Set()); setFound({}); setAccount({ ...account, connected: false }); })}>Disconnect</button>}</h3>
        {account && !account.connected && <Setup account={account} problem={problem} onDone={setAccount} />}
        {account?.connected && <>
          {one && <Match song={songs[0]} found={found[songs[0].id]} pick={i => setFound(o => ({ ...o, [songs[0].id]: { ...o[songs[0].id], pick: i } }))} />}
          {problem ? <p class="note">{problem} <button type="button" class="link" onClick={load}>Try again</button></p> : !lists.value ? <p class="note">Getting your playlists…</p> : !lists.value.length && <p class="note">You have no Spotify playlists you can add to.</p>}
          {remote.map(l => <label class="pickrow" key={l.id}><input type="checkbox" disabled={busy} checked={theirs.has(l.id)} onChange={() => setTheirs(toggled(theirs, l.id))} /><span>{l.name}</span><small>{l.owner ? `by ${l.owner}` : l.count}</small></label>)}
          {!one && theirs.size > 0 && <><h3>On Spotify<span>{waiting ? `Looking up ${done} of ${songs.length}…` : `${uris.length} of ${songs.length} matched`}</span></h3>
            {[...songs].filter(t => found[t.id]).sort((a, b) => +(found[a.id].pick >= 0) - +(found[b.id].pick >= 0)).map(t => <Match key={t.id} song={t} named found={found[t.id]} pick={i => setFound(o => ({ ...o, [t.id]: { ...o[t.id], pick: i } }))} />)}</>}
        </>}
      </div>
      {failed && <p role="alert">{failed}</p>}
      {unmatched && <p role="status">Choose the Spotify version first, or untick the Spotify playlists.</p>}
      <footer><button type="button" class="btn" disabled={busy} onClick={close}>Cancel</button><button class="btn go" disabled={!total || busy || waiting || unmatched}>{busy ? 'Adding…' : waiting ? 'Looking up songs…' : total > 1 ? `Add to ${total} playlists` : 'Add to playlist'}</button></footer>
    </form>
  </dialog>;
}

function Match({ song, found, named, pick }: { song: Track; found?: Found; named?: boolean; pick: (i: number) => void }) {
  const [open, setOpen] = useState(false), hit = found?.hits[found.pick];
  if (!found) return <p class="match"><span>Finding this song on Spotify…</span></p>;
  const line = (h: Hit) => <span><b>{h.title}</b><small>{h.artist}, {h.album}, {fmtTime(h.dur)}</small></span>;
  return <div class="match">
    {named && <small class="mine">{song.title}, {song.artist}</small>}
    <div>{hit ? line(hit) : <span><b>{found.error ? 'Lookup failed' : found.hits.length ? 'Not sure which one it is' : 'Not found on Spotify'}</b><small>{found.error ?? (found.hits.length ? `${song.artist}, ${fmtTime(song.dur)} in your library` : 'It will be left out of the Spotify playlists.')}</small></span>}
      {hit && <button type="button" class="link" onClick={() => act('spotifyShow', { uri: hit.uri })}>Open in Spotify</button>}
      {found.hits.length > (hit ? 1 : 0) && <button type="button" class="link" aria-expanded={open} onClick={() => setOpen(!open)}>{hit ? 'Change' : 'Choose'}</button>}</div>
    {open && <div role="radiogroup" aria-label={`Spotify version of ${song.title}`}>{found.hits.map((h, i) => <label class="pickrow" key={h.uri}><input type="radio" name={'m' + song.id} checked={i === found.pick} onChange={() => { pick(i); setOpen(false); }} />{line(h)}</label>)}
      <label class="pickrow"><input type="radio" name={'m' + song.id} checked={found.pick < 0} onChange={() => { pick(-1); setOpen(false); }} /><span>None of these</span></label></div>}
  </div>;
}

function Setup({ account, problem, onDone }: { account: Account; problem: string; onDone: (a: Account) => void }) {
  const [open, setOpen] = useState(false), [id, setId] = useState(account.clientId), [wait, setWait] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(false), gone = useRef(false);
  useEffect(() => () => { gone.current = true; act('spotifyCancel'); }, []);
  const go = () => { setWait(true); setError(''); call<Account>('spotifyConnect', { clientId: id }).then(a => { if (!gone.current) onDone(a); }).catch(e => { if (!gone.current) { setWait(false); setError(e.message === 'Cancelled' ? '' : e.message); } }); };
  if (wait) return <div class="setup"><p>Finish signing in in your browser, then come back here.</p><button type="button" class="btn" onClick={() => act('spotifyCancel')}>Cancel</button></div>;
  if (account.clientId && !open) return <div class="setup"><p>{error || problem || 'Connect Spotify to see your playlists here.'}</p><div class="actions"><button type="button" class="btn" onClick={go}>Connect Spotify</button><button type="button" class="link" onClick={() => setOpen(true)}>Change Client ID</button></div></div>;
  if (!open) return <div class="setup"><p>Your Spotify playlists can show up here too. It takes a one-time setup and needs Spotify Premium.</p><button type="button" class="btn" onClick={() => setOpen(true)}>Set up Spotify</button></div>;
  return <div class="setup"><ol>
    <li>Open the Spotify dashboard, sign in and choose Create app. Any name and description will do. <button type="button" class="link" onClick={() => act('spotifyDashboard')}>Open dashboard</button></li>
    <li>For Redirect URI, paste this and choose Add. Tick Web API, then save. <span class="copy"><code>{account.redirect}</code><button type="button" class="link" onClick={() => act('copyRedirect').then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button></span></li>
    <li>Copy the Client ID from the app's page and paste it here.<input name="client" aria-label="Client ID" spellcheck={false} autocomplete="off" value={id} onInput={e => setId(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} /></li></ol>
    {error && <p role="alert">{error}</p>}<button type="button" class="btn" disabled={!id.trim()} onClick={go}>Connect</button></div>;
}
