import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import './scenes.css';
import './painted/painted.css';
import { dropFiles, live } from './bridge';
import { act, desk, step, tab, full, maximized, mini, start, toast, update, prefs, say, setPrefs } from './state';
import { Icon } from './icons';
import { Menu } from './menu';
import { Deck, Glass, nextPreset, nudgeVolume, Seek, stepVisual } from './glass';
import { Library } from './library';
import { StreamPane } from './stream';
import { ReportBug } from './report';
import { AddToPlaylists } from './add';
import { closeGame, game, openGame } from './game';
import { Side } from './panels';
import { Desk } from './desk';

const win = (cmd: string) => act('window', { cmd });
function Title() {
  return <header class="titlebar"><span class="name">Faceplate</span>{!mini.value && <nav class="tabs source" aria-label="Music source"><button aria-pressed={tab.value === 'local'} onClick={() => (tab.value = 'local')}>My music</button><button aria-pressed={tab.value === 'spotify'} onClick={() => (tab.value = 'spotify')}>Spotify</button><button aria-pressed={tab.value === 'apple'} onClick={() => (tab.value = 'apple')}>Apple Music</button></nav>}<div class="wbtns">
    {(update.value.state === 'ready' || update.value.state === 'available') && !mini.value && <button class="upd" title={`Version ${update.value.next} is ready. Faceplate closes and reopens by itself.`} onClick={() => act('updateNow')}>Update</button>}
    <button aria-label={mini.value ? 'Full player' : 'Mini player'} title={mini.value ? 'Full player' : 'Mini player'} onClick={() => win('mini')}><Icon n={mini.value ? 'expand' : 'shrink'} s={16} /></button>
    <button aria-label="Minimize" onClick={() => win('min')}><Icon n="min" s={16} /></button>
    {!mini.value && <button aria-label={maximized.value ? 'Restore' : 'Maximize'} onClick={() => win('max')}><Icon n={maximized.value ? 'restore' : 'max'} s={16} /></button>}
    <button class="close" aria-label="Close" onClick={() => win('close')}><Icon n="x" s={16} /></button></div></header>;
}

function App() {
  const [drag, setDrag] = useState(false);
  useEffect(() => {
    if (!game.value) return;
    act('inGame', { on: true });
    return () => { act('inGame', { on: false }); };
  }, [!!game.value]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = el.matches('input:not([type=range]):not([type=checkbox]),select,textarea'), k = e.key;
      if (e.ctrlKey && k.toLowerCase() === 'f') { e.preventDefault(); const s = document.getElementById('search') as HTMLInputElement; s?.focus(); s?.select(); return; }
      if (k === 'Escape') { if (full.value) win('full'); else el.blur?.(); return; }
      if (e.altKey && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); step(k === 'ArrowLeft' ? -1 : 1); return; }
      if (typing) return;
      if (e.ctrlKey && k === 'ArrowRight') return void act('next');
      if (e.ctrlKey && k === 'ArrowLeft') return void act('prev');
      if (e.ctrlKey || e.altKey) return;
      const range = el.matches('input[type=range]');
      if (k === ' ') { if (el.matches('button,input')) { el.blur(); } e.preventDefault(); if (!e.repeat) act('toggle'); }
      else if (!range && (k === 'ArrowRight' || k === 'ArrowLeft')) { e.preventDefault(); act('seek', { sec: Math.max(0, live.position + (k === 'ArrowRight' ? 5 : -5)) }); }
      else if (!range && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); nudgeVolume(k === 'ArrowUp' ? 1 : -1); }
      else if (k === 'f') win('full'); else if (k === 'g') openGame(); else if (k === 'm') win('mini'); else if (k === 'v') stepVisual(1); else if (k === 'V') stepVisual(-1); else if (k === 'n') nextPreset(); else if (k === 'l') { const on = !prefs.value.lyricShow; setPrefs({ lyricShow: on }); say(on ? 'Lyrics on the display' : 'Lyrics hidden'); }
    };
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const over = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setDrag(true); } }, leave = (e: DragEvent) => { if (!e.relatedTarget) setDrag(false); };
    const drop = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setDrag(false); dropFiles(e.dataTransfer!.files, true); } };
    const ctx = (e: MouseEvent) => { if (!(e.target as HTMLElement).matches('input')) e.preventDefault(); };
    const mouse = (e: MouseEvent) => { if (e.button === 3 || e.button === 4) { e.preventDefault(); step(e.button === 3 ? -1 : 1); } };
    addEventListener('mouseup', mouse); addEventListener('keydown', key); addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop); addEventListener('contextmenu', ctx);
    return () => { removeEventListener('mouseup', mouse); removeEventListener('keydown', key); removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop); removeEventListener('contextmenu', ctx); };
  }, []);
  const big = full.value || !!game.value; useEffect(() => { if (mini.value) closeGame(); }, [mini.value]);
  const t = toast.value, resize = (e: PointerEvent) => { const x = e.clientX, w = prefs.value.sideWidth, el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); el.onpointermove = m => setPrefs({ sideWidth: Math.max(300, Math.min(560, w + x - m.clientX)) }); el.onpointerup = () => { el.onpointermove = null; }; };
  return <div class={'app' + (mini.value ? ' mini' : '') + (full.value || game.value ? ' fullscreen' : '') + (tab.value !== 'local' && !mini.value && !full.value ? ' web' : '')}>
    <div class="finish" aria-hidden="true" />
    {!full.value && <Title />}
    <Glass />
    {!big && <><Seek /><Deck /></>}
    {!big && !mini.value && <div class="lower" style={{ gridTemplateColumns: `minmax(0,1fr) 6px ${prefs.value.sideWidth}px` }}>{tab.value !== 'local' ? <StreamPane key={tab.value} site={tab.value} /> : <Library />}<div class="split" onPointerDown={resize} /><Side /></div>}
    {!full.value && !maximized.value && ['t','b','l','r','tl','tr','bl','br'].map(d => <div key={d} class={'edge ' + d} onPointerDown={() => act('window', { cmd: 'resize', edge: d })} />)}
    <Menu /><AddToPlaylists /><ReportBug />
    {t && <div key={t.n} class={'toast' + (t.bad ? ' bad' : '')} role={t.bad ? 'alert' : 'status'}>{t.text}</div>}
    {drag && <div class="dropzone">Drop to play</div>}
  </div>;
}
const root = document.getElementById('app')!;
start(); render(desk ? <Desk /> : <App />, root);
// Take the first focus ourselves, or the window would open with a ring around its first button.
root.tabIndex = -1; root.focus();
