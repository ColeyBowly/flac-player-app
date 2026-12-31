import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { openAdd } from './add';
import { act, current, playlists, say, tab, view, type Track } from './state';
import { openGame } from './game';

export interface Item { label: string; run?: () => void; sub?: Item[] }
const menu = signal<{ x: number; y: number; items: Item[] } | null>(null);
export const openMenu = (e: MouseEvent, items: Item[]) => { e.preventDefault(); e.stopPropagation(); menu.value = { x: e.clientX, y: e.clientY, items }; };

export function Menu() {
  const ref = useRef<HTMLDivElement>(null), m = menu.value;
  useLayoutEffect(() => { const el = ref.current; if (!el || !m) return; const r = el.getBoundingClientRect();
    el.style.left = Math.max(4, Math.min(m.x, innerWidth - r.width - 6)) + 'px'; el.style.top = Math.max(4, Math.min(m.y, innerHeight - r.height - 6)) + 'px'; el.querySelector('button')?.focus(); }, [m]);
  useEffect(() => { const shut = () => (menu.value = null), key = (e: KeyboardEvent) => { if (!menu.value) return;
      if (e.key === 'Escape') { shut(); e.stopPropagation(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); const b = [...ref.current!.querySelectorAll('button')], i = b.indexOf(document.activeElement as any); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus(); } };
    addEventListener('mousedown', shut); addEventListener('blur', shut); addEventListener('resize', shut); addEventListener('keydown', key, true);
    return () => { removeEventListener('mousedown', shut); removeEventListener('blur', shut); removeEventListener('resize', shut); removeEventListener('keydown', key, true); }; }, []);
  if (!m) return null;
  return <div class="menu" ref={ref} role="menu" onMouseDown={e => e.stopPropagation()}>
    {m.items.map(i => <button role="menuitem" key={i.label} onClick={() => { if (i.sub) menu.value = { ...m, items: i.sub }; else { menu.value = null; i.run?.(); } }}>{i.label}</button>)}
  </div>;
}

export async function newPlaylist(ids: number[] = []) {
  const id = await act<string>('savePlaylist', { playlist: { id: '', name: `Playlist ${playlists.value.length + 1}`, tracks: ids } });
  if (id && ids.length) say('Playlist created'); return id;
}
export function trackMenu(ts: Track[], extra: Item[] = [], name?: string): Item[] {
  const ids = ts.map(t => t.id), one = ts.length === 1 ? ts[0] : null;
  return [
    { label: 'Play', run: () => act('playTracks', { ids, start: 0 }) },
    ...(one ? [{ label: 'Play as a game', run: async () => { await act('playTracks', { ids, start: 0 }); const wait = (n: number) => { if (current.value?.id === one.id) openGame(); else if (n) setTimeout(wait, 50, n - 1); }; wait(40); } }] : []),
    { label: 'Play next', run: () => act('enqueue', { ids, next: true }) },
    { label: 'Add to queue', run: () => act('enqueue', { ids, next: false }) },
    ...(ts.some(t => !t.loose) ? [{ label: 'More like this', run: () => {
      tab.value = 'local';
      view.value = { kind: 'mix', mode: 'like', ids, name: name || one?.title || 'Selected songs' };
    } }] : []),
    { label: 'Add to playlists…', run: () => openAdd(ts) },
    ...(one ? [{ label: 'Show in folder', run: () => act('reveal', { id: one.id }) }] : []),
    ...(one?.codec === 'FLAC' ? [{ label: 'Check file integrity', run: async () => { say('Checking every sample…'); const r = await act('verify', { id: one.id }); if (r) say(r.message, r.match === false); } }] : []),
    ...extra,
  ];
}
