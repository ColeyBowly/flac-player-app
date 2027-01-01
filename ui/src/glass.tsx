import { useEffect, useRef, useState } from 'preact/hooks';
import { live } from './bridge';
import { act, artUrl, current, desk, playing, resting, SERVICES, stream, engine, fmtTime, full, kHz, mini, pal, prefs, say, setPrefs, setVis, side, status, theme, setEngine, type Status } from './state';
import { Icon } from './icons';
import { openMenu } from './menu';
import { Audio } from './vis/audio';
import { visuals } from './vis';
import type { Vis } from './vis/types';
import { Crest } from './crest';
import { looks } from './painted';
import { onto } from './painted/brush';
import { Words } from './lyrics';
import { Game, game, openGame } from './game';

export const audio = new Audio();
export let nextPreset = () => {};
export function stepVisual(by: number) { const i = visuals.findIndex(v => v.id === prefs.value.vis.id); const v = visuals[(i + by + visuals.length) % visuals.length]; setVis({ id: v.id }); say(v.name); }

/** The visualizer. A canvas can only ever hold one kind of context, so each visual gets a fresh one. */
export function Stage() {
  const host = useRef<HTMLDivElement>(null), id = prefs.value.vis.id;
  useEffect(() => {
    const def = visuals.find(v => v.id === id) ?? visuals[0], box = host.current!, c = document.createElement('canvas');
    box.replaceChildren(c);
    let vis: Vis | null = null, raf = 0, last = performance.now(), quiet = 0, dead = false, lastPal: unknown = null, lastOpts: unknown = null;
    // Painted scenes are all outlines, which a graphics card that is busy with a game draws very slowly. They get smaller until they keep up.
    const drawn = !!looks[def.id]; let fine = 1, slow = 0, seen = last, born = last;
    const size = () => { const d = (devicePixelRatio || 1) * fine, w = Math.max(2, Math.round(box.clientWidth * d)), h = Math.max(2, Math.round(box.clientHeight * d)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; quiet = 0; born = performance.now(); } };
    const ro = new ResizeObserver(size); ro.observe(box); size();
    Promise.resolve().then(() => def.make(c)).then(v => { if (dead) v.destroy?.(); else { vis = v; nextPreset = () => v.next?.(); } }).catch(e => !dead && say(e.message, true));
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop); const gap = t - seen; seen = t;
      const o = prefs.value.vis, fps = o.fps || (desk ? 60 : drawn ? 120 : 0); if (resting.value || fps && t - last < 1000 / fps - 1.5) return;
      const dt = Math.min(0.1, (t - last) / 1000); last = t;
      if (!vis || document.hidden) return;
      // Settle and then stop drawing while nothing is playing.
      if (live.playing || lastPal !== pal.value || lastOpts !== o) quiet = 0; else if ((quiet += dt) > 4) return;
      lastPal = pal.value; lastOpts = o;
      audio.update(dt, o.gain);
      if (drawn && fine > .4 && !game.peek() && t - born > 2000 && (slow = Math.max(0, slow + (gap > 24 ? gap : -gap * 2))) > 900) { fine *= .7; slow = 0; size(); }
      if (game.peek() && box.nextElementSibling?.classList.contains('on')) return; // Opaque game backdrop.
      try { vis.frame(audio, dt, pal.value, o); } catch (e) { vis = null; say(`${def.name} stopped: ${(e as Error).message}`, true); }
    };
    raf = requestAnimationFrame(loop);
    return () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); vis?.destroy?.(); nextPreset = () => {}; };
  }, [id]);
  return <div class="stage" ref={host} onDblClick={() => act('window', { cmd: 'full' })}
    onContextMenu={e => openMenu(e, [...visuals.map(v => ({ label: v.name, run: () => setVis({ id: v.id }) })), { label: full.value ? 'Leave full screen' : 'Full screen', run: () => act('window', { cmd: 'full' }) }])} />;
}

function Clock() {
  const ref = useRef<HTMLSpanElement>(null), [remain, setRemain] = useState(false), th = theme.value.digits, seg = th !== 'type', eight = th === 'seg14' ? '~' : '8';
  useEffect(() => { let raf = 0, was = ''; const f = () => { raf = requestAnimationFrame(f);
    const on = stream.value.active || status.value.state !== 'Stopped', s = remain ? -Math.max(0, live.duration - live.position) : live.position, y = on ? (remain ? '-' : '') + fmtTime(Math.abs(s)) : '-:--', x = th === 'seg14' ? y.replace(/0/g, 'O') : y;
    if (x !== was && ref.current) ref.current.textContent = was = x; }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [remain, th]);
  const long = status.value.durationSec >= 3600;
  return <button class="clock" title={remain ? 'Showing time left' : 'Showing time played'} onClick={() => setRemain(!remain)}>{seg && <span class="ghost" aria-hidden="true">{(long ? '88:88:88' : '88:88').replace(/8/g, eight)}</span>}<span ref={ref} /></button>;
}

const fmt = (f: Status['signal'] extends infer S ? NonNullable<S> extends { source: infer F } ? F : never : never) => `${f.isFloat ? 'float' : f.bitDepth + '-bit'} ${kHz(f.sampleRate)}`;
function Signal() {
  const s = status.value.signal, sp = stream.value;
  if (sp.active && sp.now?.playing && !sp.park && engine.value.mode === 'Exclusive') return <button class="signal" title="Direct needs a silent output to pick up streams. Click to set it up." onClick={() => (side.value = 'settings')}><span>{SERVICES[sp.service]}</span><strong>Not Direct yet. Set it up</strong></button>;
  if (sp.active) return <button class="signal" onClick={() => (tab.value = sp.service)}><span>{SERVICES[sp.service]}</span><strong>{sp.direct && sp.now?.playing && sp.signal ? `${sp.signal.actualMode === 'Exclusive' ? 'Direct' : 'Shared'} from the ${SERVICES[sp.service]} ${sp.now.from === 'app' ? 'app' : 'tab'}` : `${sp.now?.playing ? 'Playing' : 'Paused'} in the ${SERVICES[sp.service]} ${sp.now?.from === 'app' ? 'app' : 'tab'}`}</strong></button>;
  if (!s) return <button class="signal" onClick={() => (side.value = 'settings')}>{engine.value.mode === 'Exclusive' ? 'Direct output ready' : 'Shared output ready'}</button>;
  return <button class={'signal' + (s.bitPerfect ? ' perfect' : '')} onClick={() => (side.value = 'settings')} title={s.bitPerfect ? 'Every sample reaches your audio device unchanged.' : s.changes.join('\n') || undefined}>
    <span>{s.codec} {s.lossless ? fmt(s.source) : kHz(s.source.sampleRate)}</span>
    <strong>{s.bitPerfect ? 'Bit-perfect' : s.fallbackReason ? 'Shared (direct unavailable)' : s.actualMode === 'Shared' ? 'Shared with Windows' : s.changes[0] ?? 'Direct'}</strong>
  </button>;
}

export function Glass() {
  const t = current.value, isFull = full.value, [idle, setIdle] = useState(false), timer = useRef(0);
  const wake = () => { setIdle(false); clearTimeout(timer.current); if (full.value) timer.current = window.setTimeout(() => setIdle(true), 2200); };
  useEffect(wake, [isFull]);
  const drag = (e: PointerEvent) => { const y = e.clientY, h = prefs.value.glassHeight, el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId);
    el.onpointermove = m => setPrefs({ glassHeight: Math.round(Math.max(150, Math.min(innerHeight - 330, h + m.clientY - y))) }); el.onpointerup = () => { el.onpointermove = null; }; };
  return <div class="bezel"><Crest audio={audio} /><section class={'glass' + (isFull ? ' full' : '') + (game.value ? ' full play' : '') + (idle && isFull ? ' idle' : '')} style={isFull || mini.value || game.value ? undefined : { height: (tab.value !== 'local' ? 132 : prefs.value.glassHeight) + 'px' }} onPointerMove={isFull ? wake : undefined}>
    {!game.value && <div class="readout">
      {!mini.value && artUrl(t) && <img class="art" src={artUrl(t, 'l')} alt="" />}
      <div class="lines">
        <Clock />
        <div class="title" title={t?.title}>{t?.title ?? 'Nothing playing'}</div>
        <div class="artist" title={t ? `${t.artist}, ${t.album}` : ''}>{t ? t.artist : 'Pick something from your library'}</div>
        {!mini.value && t && <div class="album">{t.album}{t.year ? ` (${t.year})` : ''}</div>}
        {!mini.value && <Signal />}
      </div>
    </div>}
    <Stage />{game.value ? <Game key={game.value.id} audio={audio} /> : <Words />}
    {!isFull && !mini.value && !game.value && tab.value === 'local' && <div class="grip" onPointerDown={drag} title="Drag to resize the display" />}
  </section></div>;
}

export function Seek() {
  const ref = useRef<HTMLCanvasElement>(null), t = current.value, th = theme.value, [wave, setWave] = useState<number[] | null>(null), hover = useRef(-1), dragging = useRef(false);
  useEffect(() => { setWave(null); if (!t || t.id < 0) return; let live = true; act<number[]>('waveform', { id: t.id }).then(w => { if (live && w) setWave(w); }); return () => { live = false; }; }, [t?.id]);
  useEffect(() => { let raf = 0; const f = () => { raf = requestAnimationFrame(f); const c = ref.current; if (!c || document.hidden) return;
    const d = devicePixelRatio || 1, W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d')!, look = looks[th.scene]; if (look) { g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); onto(g, () => look.seek({ w: W / d, h: H / d, at: live.duration > 0 ? Math.min(1, live.position / live.duration) : 0, hover: hover.current, wave, t: performance.now() / 1000 })); return; }
    const cs = getComputedStyle(document.documentElement), ink = cs.getPropertyValue('--ink'), hot = cs.getPropertyValue('--hotbody'); g.clearRect(0, 0, W, H);
    const dur = live.duration, at = dur > 0 ? live.position / dur : 0, step = 3 * d, n = Math.floor(W / step);
    for (let i = 0; i < n; i++) { const u = i / n; let v = 0.02;
      if (wave) { const a = Math.floor(u * wave.length), b = Math.max(a + 1, Math.floor((i + 1) / n * wave.length)); let m = 0; for (let j = a; j < b; j++) m += wave[j]; v = Math.max(v, (m / (b - a)) ** 1.6); }
      const h = Math.max(2 * d, v * H * 0.94); g.fillStyle = u < at ? hot : ink; g.globalAlpha = u < at ? 1 : u < hover.current ? 0.75 : 0.38; g.fillRect(i * step, (H - h) / 2, 2 * d, h); }
    g.globalAlpha = 1; if (dur > 0) { g.fillStyle = hot; g.fillRect(Math.min(W - 2 * d, at * W), 0, 2 * d, H); }
  }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [wave, th]);
  const frac = (e: PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  const [tip, setTip] = useState<number | null>(null), dur = stream.value.active ? stream.value.now?.duration ?? 0 : status.value.durationSec;
  return <div class="seek" role="slider" tabIndex={0} aria-label="Position in track" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(status.value.positionSec)} aria-valuetext={fmtTime(status.value.positionSec)}
    onPointerDown={e => { if (!dur) return; dragging.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
    onPointerMove={e => { const u = frac(e); hover.current = u; setTip(u); }} onPointerLeave={() => { hover.current = -1; setTip(null); }}
    onPointerUp={e => { if (dragging.current) act('seek', { sec: frac(e) * dur }); dragging.current = false; }}>
    <canvas ref={ref} />{tip != null && dur > 0 && <output style={{ left: tip * 100 + '%' }}>{fmtTime(tip * dur)}</output>}
  </div>;
}

const POW = 2; // volume slider taper: more travel at the loud end, silence at zero
export const dbToSlider = (db: number) => db <= -60 ? 0 : (1 + db / 60) ** POW;
export const sliderToDb = (v: number) => v <= 0 ? -100 : Math.round((v ** (1 / POW) - 1) * 600) / 10;
let beforeMute = -20;
export const toggleMute = () => { const v = engine.value.volumeDb; if (v > -100) { beforeMute = v; setEngine({ volumeDb: -100 }); } else setEngine({ volumeDb: beforeMute }); };
export const nudgeVolume = (d: number) => setEngine({ volumeDb: Math.max(-60, Math.min(0, Math.max(-60, engine.value.volumeDb) + d)) });

export function Deck() {
  const p = playing.value, v = engine.value.volumeDb;
  return <Bar p={p} v={v} />;
}
import { queue, repeat, shuffle, tab } from './state';
function Bar({ p, v }: { p: boolean; v: number }) {
  const rep = repeat.value, sp = stream.value.active, away = sp && !stream.value.direct, direct = engine.value.mode === 'Exclusive';
  return <div class="deck">
    <div class="keys">
      <button class="key" aria-label="Previous track" onClick={() => act('prev')}><Icon n="prev" /></button>
      <button class="key main" aria-label={p ? 'Pause' : 'Play'} onClick={() => act('toggle')}><Icon n={p ? 'pause' : 'play'} s={24} /></button>
      <button class="key" aria-label="Stop" onClick={() => act('stop')}><Icon n="stop" /></button>
      <button class="key" aria-label="Next track" onClick={() => act('next')}><Icon n="next" /></button>
    </div>
    <div class="keys small">
      <button class="key" aria-label="Shuffle" title="Shuffle" disabled={sp} aria-pressed={shuffle.value} onClick={() => act('setShuffle', { on: !shuffle.value })}><Icon n="shuffle" /></button>
      <button class="key" disabled={sp} aria-label={`Repeat: ${rep}`} title={rep === 'off' ? 'Repeat is off' : rep === 'all' ? 'Repeating the queue' : 'Repeating this track'} aria-pressed={rep !== 'off'} onClick={() => act('setRepeat', { mode: rep === 'off' ? 'all' : rep === 'all' ? 'one' : 'off' })}><Icon n="repeat" />{rep === 'one' && <i>1</i>}</button>
    </div>
    <div class="volume" title={away ? `Set the volume in ${SERVICES[stream.value.service]}` : undefined} data-off={away} onWheel={e => !away && nudgeVolume(e.deltaY < 0 ? 1 : -1)}>
      <button class="bare" aria-label={v <= -100 ? 'Unmute' : 'Mute'} onClick={toggleMute}><Icon n={v <= -100 ? 'mute' : 'vol'} /></button>
      <input type="range" min="0" max="1" step="0.005" aria-label="Volume" disabled={away} value={dbToSlider(v)} style={{ '--v': dbToSlider(v) * 100 + '%' }} onInput={e => setEngine({ volumeDb: sliderToDb(+e.currentTarget.value) })} />
      <span class="db">{v <= -100 ? 'Muted' : v === 0 ? 'Full' : `${v.toFixed(1)} dB`}</span>
    </div>
    {!mini.value && <button class="key direct" aria-pressed={direct} title={direct ? 'Direct is on: best quality, but other apps are silent while music plays. Click to share the device.' : 'Other apps can play too. Click for Direct: best quality, but other apps go silent while music plays.'} onClick={() => { setEngine({ mode: direct ? 'Shared' : 'Exclusive' }); say(direct ? 'Sharing sound with other apps' : 'Direct is on. Other apps are silent on this device while music plays.'); }}>Direct</button>}
    {!mini.value && <button class="key direct" title="Play this song as a rhythm game (G)" onClick={openGame}>Game</button>}
    {!mini.value && <nav class="tabs" aria-label="Side panel">
      {([['queue', queue.value.length ? `Queue ${queue.value.length}` : 'Queue'], ['lyrics', 'Lyrics'], ['eq', 'Equalizer'], ['visual', 'Visuals'], ['theme', 'Theme'], ['settings', 'Output']] as const).map(([id, n]) =>
        <button key={id} aria-pressed={side.value === id} onClick={() => (side.value = id)}>{n}{id === 'eq' && engine.value.eqEnabled && <b title="On" />}</button>)}
    </nav>}
  </div>;
}
