import { useState } from 'preact/hooks';
import { reporting } from './report';
import { canDiscord, SERVICES, stream, act, allThemes, artUrl, baseTheme, byId, currentQ, devices, editTheme, engine, fmtTime, folders, kHz, prefs, queue, say, setEngine, setPrefs, setTheme, setVis, side, status, theme, update, notes } from './state';
import { painted, parseTheme, presets, scenes, type Theme } from './theme';
import { portrait } from './painted';
import { Icon } from './icons';
import { DeskSettings } from './desk';
import { openMenu, newPlaylist, trackMenu } from './menu';
import { visuals } from './vis';
import { loadMilkdrop, milkNow } from './vis/milkdrop';
import { nextPreset } from './glass';
import { signal } from '@preact/signals';
import { LyricsPanel } from './lyrics';

const milkName = signal(''); milkNow.changed = n => (milkName.value = n);

function Range({ label, value, min, max, step = 0.01, show, on }: { label: string; value: number; min: number; max: number; step?: number; show?: string; on: (v: number) => void }) {
  return <label class="field"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} style={{ '--v': ((value - min) / (max - min)) * 100 + '%' }} onInput={e => on(+e.currentTarget.value)} /><output>{show ?? Math.round(((value - min) / (max - min)) * 100)}</output></label>;
}
function Choice<T extends string>({ label, value, options, on }: { label: string; value: T; options: [T, string][]; on: (v: T) => void }) {
  return <div class="field col" role="radiogroup" aria-label={label}><span>{label}</span><div class="choice">{options.map(([v, n]) => <button key={v} role="radio" aria-checked={v === value} onClick={() => on(v)}>{n}</button>)}</div></div>;
}
const Check = ({ label, note, value, on }: { label: string; note?: string; value: boolean; on: (v: boolean) => void }) => <label class="check"><input type="checkbox" checked={value} onChange={e => on(e.currentTarget.checked)} /><span>{label}{note && <small>{note}</small>}</span></label>;

function Queue() {
  const items = queue.value, [over, setOver] = useState(-1), left = items.slice(Math.max(0, items.findIndex(x => x.q === currentQ.value))).reduce((s, x) => s + (byId.value.get(x.id)?.dur ?? 0), 0);
  const drop = (e: DragEvent, to: number) => { setOver(-1); const q = e.dataTransfer?.getData('application/x-queue'), t = e.dataTransfer?.getData('application/x-tracks'); if (q) { e.preventDefault(); e.stopPropagation(); act('moveQ', { q: +q, to }); } else if (t) { e.preventDefault(); e.stopPropagation(); act('enqueue', { ids: JSON.parse(t), at: to }); } };
  return <>{items.length ? <div class="qhead"><span>{fmtTime(left)} left</span><button class="link" onClick={() => newPlaylist(items.map(x => x.id))}>Save as playlist</button><button class="link" onClick={() => act('clearQueue')}>Clear</button></div> : null}
    <div class="queue scroll" onDragOver={e => { e.preventDefault(); }} onDrop={e => drop(e, items.length)}>
      {!items.length && <div class="empty"><p>The queue is empty. Drag music here, or double-click a track to play it.</p></div>}
      {items.map((x, i) => { const t = byId.value.get(x.id); return t && <div key={x.q} class={'qitem' + (x.q === currentQ.value ? ' now' : '') + (over === i ? ' over' : '')} draggable tabIndex={0}
        onDragStart={e => e.dataTransfer!.setData('application/x-queue', String(x.q))} onDragOver={e => { e.preventDefault(); if (over !== i) setOver(i); }} onDragLeave={() => setOver(-1)} onDrop={e => drop(e, i)}
        onDblClick={() => act('playQ', { q: x.q })} onKeyDown={e => { if (e.key === 'Enter') act('playQ', { q: x.q }); if (e.key === 'Delete') act('removeQ', { qs: [x.q] }); }}
        onContextMenu={e => openMenu(e, [{ label: 'Play now', run: () => act('playQ', { q: x.q }) }, { label: 'Remove from queue', run: () => act('removeQ', { qs: [x.q] }) }, ...trackMenu([t]).slice(3)])}>
        {t.art ? <img src={artUrl(t)} alt="" loading="lazy" draggable={false} /> : <span class="noart" />}<div><strong>{t.title}</strong><span>{t.artist}</span></div><time>{fmtTime(t.dur)}</time><button class="bare" aria-label={`Remove ${t.title}`} onClick={() => act('removeQ', { qs: [x.q] })}><Icon n="x" s={14} /></button></div>; })}
    </div></>;
}

const FREQ = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
const EQ: { name: string; bands: number[]; preamp: number }[] = [
  { name: 'Flat', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], preamp: 0 }, { name: 'Bass lift', bands: [5, 4.5, 3, 1, 0, 0, 0, 0, 0, 0], preamp: -5 }, { name: 'Late night', bands: [3, 2.5, 1, 0, 0, 0, 0, .5, 1.5, 2.5], preamp: -3 },
  { name: 'Warm', bands: [2, 2.5, 2, 1, .5, 0, -.5, -1, -1.5, -2], preamp: -2.5 }, { name: 'Clear voices', bands: [-3, -2, -1, 0, 1, 2.5, 3, 2, 0, -1], preamp: -3 }, { name: 'Smile', bands: [5, 4, 2, 0, -1.5, -1.5, 0, 2, 3.5, 4.5], preamp: -5 },
];
function Equalizer() {
  const e = engine.value, top = Math.max(0, ...e.eqBandsDb), risk = e.eqEnabled && top + e.preampDb > 0.1, list = [...EQ, ...prefs.value.eqPresets];
  const set = (i: number, v: number) => setEngine({ eqBandsDb: e.eqBandsDb.map((b, k) => k === i ? v : b), eqEnabled: true });
  return <div class="panel scroll"><Check label="Use equalizer" note="When this is off, the music is not touched at all." value={e.eqEnabled} on={v => setEngine({ eqEnabled: v })} />
    <div class={'eq' + (e.eqEnabled ? '' : ' off')}>{[-1, ...FREQ.keys()].map(i => { const v = i < 0 ? e.preampDb : e.eqBandsDb[i], put = (x: number) => i < 0 ? setEngine({ preampDb: x, eqEnabled: true }) : set(i, x); return <label key={i} class={i < 0 ? 'pre' : ''}><output>{v > 0 ? '+' : ''}{v}</output><input type="range" min="-12" max="12" step="0.5" value={v} aria-label={i < 0 ? 'Preamp' : FREQ[i] + ' hertz'} onInput={ev => put(+ev.currentTarget.value)} onDblClick={() => put(0)} /><span>{i < 0 ? 'Pre' : FREQ[i]}</span></label>; })}</div>
    {risk && <p class="warn">Boosts may distort loud passages. <button class="link" onClick={() => setEngine({ preampDb: -Math.ceil(top * 2) / 2 })}>Lower the preamp to {-Math.ceil(top * 2) / 2} dB</button></p>}
    <div class="chips">{list.map(p => <button key={p.name} class="btn" onClick={() => setEngine({ eqBandsDb: p.bands, preampDb: p.preamp, eqEnabled: true })} onContextMenu={ev => prefs.value.eqPresets.includes(p) && openMenu(ev, [{ label: 'Delete preset', run: () => setPrefs({ eqPresets: prefs.value.eqPresets.filter(x => x !== p) }) }])}>{p.name}</button>)}</div>
    <form class="inline" onSubmit={ev => { ev.preventDefault(); const inp = ev.currentTarget.elements.namedItem('n') as HTMLInputElement, name = inp.value.trim(); if (!name) return; setPrefs({ eqPresets: [...prefs.value.eqPresets.filter(p => p.name !== name), { name, bands: e.eqBandsDb, preamp: e.preampDb }] }); inp.value = ''; say('Preset saved'); }}><input name="n" placeholder="Name this setting" maxLength={30} aria-label="Preset name" /><button class="btn">Save preset</button></form></div>;
}

function Visuals() {
  const o = prefs.value.vis, def = visuals.find(v => v.id === o.id) ?? visuals[0], [names, setNames] = useState<string[]>([]), [q, setQ] = useState(''), milk = def.id === 'milkdrop';
  if (milk && !names.length) loadMilkdrop().then(m => setNames(m.names)).catch(() => {});
  const shown = names.filter(n => n.toLowerCase().includes(q.toLowerCase()));
  return <div class="panel scroll"><div class="vlist">{visuals.map(v => <button key={v.id} aria-pressed={v.id === def.id} onClick={() => setVis({ id: v.id })}><strong>{v.name}</strong><span>{v.hint}</span></button>)}</div>
    {def.uses.includes('gain') && <Range label="Sensitivity" value={o.gain} min={0.4} max={2} on={gain => setVis({ gain })} />}
    {def.uses.includes('fall') && <Range label="Fade speed" value={o.fall} min={0} max={1} on={fall => setVis({ fall })} />}
    {def.uses.includes('bars') && <Range label="Bars" value={o.bars} min={12} max={160} step={1} show={String(o.bars)} on={bars => setVis({ bars })} />}
    {def.uses.includes('detail') && <Range label="Detail" value={o.detail} min={0} max={1} on={detail => setVis({ detail })} />}
    {milk && <><Range label="Change every" value={o.milkSecs} min={0} max={120} step={5} show={o.milkSecs ? o.milkSecs + ' s' : 'Never'} on={milkSecs => setVis({ milkSecs })} />
      <div class="actions"><button class="btn" onClick={() => { if (o.milkPreset) setVis({ milkPreset: '' }); else nextPreset(); }}>{o.milkPreset ? 'Back to random' : 'Next preset'}</button></div>
      <input type="search" placeholder={`Find in ${names.length} presets`} aria-label="Find a Milkdrop preset" value={q} onInput={e => setQ(e.currentTarget.value)} />
      <div class="presets scroll">{shown.map(n => <button key={n} aria-pressed={n === milkName.value} onClick={() => setVis({ milkPreset: n })}>{n}</button>)}</div>
      <p class="note">Some Milkdrop presets flash quickly.</p></>}
    <Check label="Match the theme" note="The sculpted themes each bring their own visualizer. Faceplate remembers the one you pick for each theme." value={prefs.value.visByTheme} on={visByTheme => setPrefs({ visByTheme })} />
    <Choice label="Frame rate" value={String(o.fps)} options={[['0', 'Match screen'], ['60', '60'], ['30', '30']]} on={v => setVis({ fps: +v })} />
    <div class="actions"><button class="btn go" onClick={() => act('window', { cmd: 'full' })}>Full screen</button></div><DeskSettings /></div>;
}

const Color = ({ label, value, on }: { label: string; value: string; on: (v: string) => void }) => <label class="swatch"><input type="color" value={value} onInput={e => on(e.currentTarget.value)} /><span>{label}</span></label>;
function Themes() {
  const b = baseTheme.value, th = theme.value, own = prefs.value.custom.some(t => t.id === b.id);
  const add = (t: Theme) => { setTheme(t.id, { custom: [...prefs.value.custom, t] }); say(`Added ${t.name}`); };
  const importIt = async () => { const r = await act('importTheme'); if (!r) return; try {
    if (r.kind === 'skin') add({ ...presets[3], id: 'u' + Date.now().toString(36), name: r.name, body: r.body, glass: r.glass, glow: r.glow, hot: r.hot }); else add(parseTheme(r.text)); } catch (e) { say((e as Error).message, true); } };
  return <div class="panel scroll"><div class="themes">{allThemes.value.map(t => <button key={t.id} aria-pressed={t.id === b.id} data-art={t.scene} style={{ backgroundColor: t.body, borderRadius: Math.min(12, t.radius) + 'px', backgroundImage: painted(t.scene) ? portrait(t.scene) : undefined }} title={t.name} onClick={() => setTheme(t.id)}><i style={{ visibility: painted(t.scene) ? 'hidden' : undefined, background: t.glass, borderRadius: Math.min(6, t.radius / 2) + 'px' }}>{[5, 9, 7, 12, 8, 4].map((h, i) => <b key={i} style={{ height: h + 'px', background: h > 10 ? t.hot : t.glow }} />)}</i><span>{t.name}</span></button>)}</div>
    {own && <div class="inline"><input value={b.name} aria-label="Theme name" maxLength={40} onChange={e => editTheme({ name: e.currentTarget.value.trim() || b.name })} /><button class="btn" onClick={() => { setTheme(presets[0].id, { custom: prefs.value.custom.filter(t => t.id !== b.id) }); }}>Delete theme</button></div>}
    {!own && <p class="note">Change anything below to start your own version of {b.name}.</p>}
    <div class="swatches"><Color label="Body" value={th.body} on={body => editTheme({ body, fromCover: false })} /><Color label="Glass" value={th.glass} on={glass => editTheme({ glass, fromCover: false })} /><Color label="Glow" value={th.glow} on={glow => editTheme({ glow, fromCover: false })} /><Color label="Peaks" value={th.hot} on={hot => editTheme({ hot, fromCover: false })} /></div>
    <Check label="Take colors from the album cover" value={b.fromCover} on={fromCover => editTheme({ fromCover })} />
    <Choice label="Artwork" value={b.scene ?? 'none'} options={scenes.map(s => [...s])} on={scene => editTheme({ scene })} />
    {(b.scene ?? 'none') === 'none' && <Choice label="Finish" value={b.finish} options={[['plain', 'Plain'], ['brushed', 'Brushed'], ['grain', 'Textured'], ['wood', 'Wood'], ['gloss', 'Gloss']]} on={finish => editTheme({ finish })} />}
    {(b.scene ?? 'none') === 'none' && <Choice label="Buttons" value={b.keys} options={[['raised', 'Raised'], ['flat', 'Flat'], ['pill', 'Rounded']]} on={keys => editTheme({ keys })} />}
    <Choice label="Clock" value={b.digits} options={[['seg14', '14-segment'], ['seg7', '7-segment'], ['type', 'Plain type']]} on={digits => editTheme({ digits })} />
    <Range label="Corners" value={b.radius} min={0} max={20} step={1} show={b.radius + ' px'} on={radius => editTheme({ radius })} /><Range label="Glow strength" value={b.bloom} min={0} max={1} on={bloom => editTheme({ bloom })} /><Range label="Letter width" value={b.width} min={75} max={125} step={1} show={b.width + '%'} on={width => editTheme({ width })} />
    <div class="actions"><button class="btn" onClick={async () => { const image = await act<string>('pickBackground'); if (image) editTheme({ image }); }}>Choose background picture</button>{b.image && <button class="btn" onClick={() => editTheme({ image: undefined })}>Remove picture</button>}</div>
    {b.image && <Range label="Picture strength" value={b.imageStrength} min={0.05} max={1} on={imageStrength => editTheme({ imageStrength })} />}
    <div class="actions"><button class="btn" onClick={importIt}>Import theme or .wsz skin</button><button class="btn" onClick={() => { const { id: _, image: __, ...rest } = { ...b, ...(b.fromCover ? {} : th) }; act('exportTheme', { name: b.name, json: JSON.stringify(rest, null, 2) }); }}>Export theme</button></div>
    <p class="note">Winamp skins bring in their colors, not their button artwork.</p></div>;
}

function Version() {
  const u = update.value, busy = u.state === 'checking' || u.state === 'downloading', notes = u.notes?.trim();
  return <section class="version"><h3>Faceplate {u.version}</h3>
    <p role="status">{u.state === 'checking' ? 'Checking for a new version' : u.state === 'downloading' ? `Downloading ${u.next}, ${Math.round(u.progress * 100)}%` : u.state === 'ready' ? `Version ${u.next} is ready. It installs when you close Faceplate, or right away.` : u.state === 'available' ? `Version ${u.next} is out.` : u.state === 'failed' ? u.problem : u.state === 'current' ? 'You have the newest version.' : ''}</p>
    {notes && (u.state === 'ready' || u.state === 'available') && <ul>{notes.split('\n').map(l => l.replace(/^[-*]\s*/, '')).filter(Boolean).slice(0, 12).map((l, i) => <li key={i}>{l}</li>)}</ul>}
    <div class="actions">{u.state === 'ready' || u.state === 'available' ? <button class="btn go" onClick={() => act('updateNow')}>{u.installed ? 'Update and reopen' : 'Get it'}</button> : <button class="btn" disabled={busy} onClick={() => act('updateCheck')}>Check for updates</button>}<button class="btn" onClick={() => (reporting.value = true)}>Report a bug</button></div>
    <Check label="Update automatically" note="Downloads new versions in the background and installs them when you close Faceplate." value={prefs.value.autoUpdate} on={autoUpdate => setPrefs({ autoUpdate })} /></section>;
}

function Output() {
  const e = engine.value, sp = stream.value, st = sp.active ? { underruns: sp.underruns, clippedSamples: 0 } : status.value,
    // A service's sound reaches us as Windows' own 32-bit samples, so the notes about files do not apply.
    s = !sp.active ? status.value.signal : sp.direct && sp.signal ? { ...sp.signal, changes: [`Passed on from ${SERVICES[sp.service]}`, ...sp.signal.changes.filter(c => !/^(Lossy source|Reduced to|Floating-point)/.test(c))] } : null, park = sp.park;
  return <div class="panel scroll">
    <section class="path"><h3>What your device is getting</h3>{s ? <dl><dt>{sp.active ? 'Source' : 'File'}</dt><dd>{s.codec}, {s.source.bitDepth && s.lossless ? `${s.source.bitDepth}-bit, ` : ''}{kHz(s.source.sampleRate)}</dd><dt>Changes</dt><dd>{s.bitPerfect ? 'None. Every sample is untouched.' : (s.changes.length ? s.changes : ['Mixed with other Windows sound']).map(c => <div key={c}>{c}</div>)}</dd><dt>Device</dt><dd>{s.deviceName}{s.output && <div>{s.output.isFloat ? '32-bit float' : s.output.bitDepth + '-bit'}, {kHz(s.output.sampleRate)}</div>}</dd>{s.fallbackReason && <><dt>Note</dt><dd>{s.fallbackReason}</dd></>}{(st.underruns > 0 || st.clippedSamples > 0) && <><dt>Problems</dt><dd>{st.underruns > 0 && <div>{st.underruns} dropouts. Try a larger buffer.</div>}{st.clippedSamples > 0 && <div>{st.clippedSamples} clipped samples. Lower the preamp.</div>}</dd></>}</dl> : <p>Play something to see the full path from file to device.</p>}</section>
    {e.mode === 'Exclusive' && <section><h3>Spotify and Apple Music through Direct</h3>
      {park ? <p>Their sound goes into “{park.name}”, where nobody hears it, and Faceplate plays it on your device.</p>
        : sp.through ? <p>The output you picked is missing, or it is the one you listen on. Pick another.</p>
        : <><p>Their sound has to pass through an output you can’t hear. Pick one below, or get VB-Audio Cable, a free one: unzip the download, run VBCABLE_Setup_x64 as administrator and restart the PC.</p><p style={{ marginTop: '8px' }}>If Windows then plays everything into “CABLE Input”, choose your speakers or headphones again in its sound menu.</p><button class="btn" onClick={() => act('cableSite')}>Get VB-Audio Cable</button></>}
      <label class="field col" style={{ margin: '10px 0' }}><span>Send them through</span><select value={sp.through ?? ''} onChange={ev => act('through', { id: ev.currentTarget.value })}><option value="">Pick for me{!sp.through && park ? ` (${park.name})` : ''}</option>{devices.value.filter(d => d.id === sp.through || !(e.deviceId ? d.id === e.deviceId : d.isDefault)).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <p class="note">Pick one with nothing listening to it. If you use a virtual cable for calls or a soundboard, choose something else, or people there will hear your music.</p>
      {park && <p style={{ marginTop: '8px' }}>Their tabs do this by themselves. For the Spotify app, open its Settings, find Playback, set Output to “{park.name}” and leave Exclusive Mode off. For the Apple Music app, use Windows Settings, System, Sound, Volume mixer. Either app will then be silent when Faceplate is closed, until you set its output back.</p>}</section>}
    <label class="field col"><span>Device</span><select value={e.deviceId ?? ''} onChange={ev => setEngine({ deviceId: ev.currentTarget.value || null })}><option value="">Windows default{devices.value.find(d => d.isDefault) ? ` (${devices.value.find(d => d.isDefault)!.name})` : ''}</option>{devices.value.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <Choice label="Output" value={e.mode} options={[['Exclusive', 'Direct'], ['Shared', 'Shared']]} on={mode => setEngine({ mode })} />
    <p class="note">{e.mode === 'Exclusive' ? 'Direct skips the Windows mixer for the best quality. Games, calls and other apps are silent on this device while music plays.' : 'Shared mixes with other apps. Windows may convert the sound to its own format.'}</p>
    {e.mode === 'Exclusive' && <Check label="Give the device back when paused" value={e.releaseOnPause} on={releaseOnPause => setEngine({ releaseOnPause })} />}
    {e.volumeDb < 0 && e.mode === 'Exclusive' && <div class="full"><p>Direct output with the volume at Full is bit-perfect. Turn your amp or headphones down first, because Full is loud.</p><button class="btn" onClick={() => setEngine({ volumeDb: 0 })}>Set volume to Full</button></div>}
    <Choice label="Even out loudness" value={e.replayGain} options={[['Off', 'Off'], ['Track', 'By track'], ['Album', 'By album']]} on={replayGain => setEngine({ replayGain })} />
    <Choice label="Song changes" value={e.songChange} options={[['Off', 'Off'], ['Blend', 'Blend'], ['OnBeat', 'On the beat']]} on={songChange => setEngine({ songChange })} />
    {e.songChange !== 'Off' && <Range label="Blend length" value={e.blendSeconds} min={2} max={12} step={1} show={e.blendSeconds + ' s'} on={blendSeconds => setEngine({ blendSeconds })} />}
    <p class="note">{e.songChange === 'OnBeat' && 'Similar beats line up. Other songs blend normally. '}Albums in order stay gapless. The blend itself isn’t bit-perfect. If Direct is bit-perfect, everything outside the blend stays that way.</p>
    <Range label="Buffer" value={e.bufferMs} min={30} max={500} step={10} show={e.bufferMs + ' ms'} on={bufferMs => setEngine({ bufferMs })} />
    <section><h3>Music folders</h3>{folders.value.map(f => <div class="folder" key={f}><span title={f}>{f}</span><button class="bare" aria-label={`Remove ${f}`} title="Remove from library" onClick={() => act('removeFolder', { path: f })}><Icon n="x" s={14} /></button></div>)}<div class="actions"><button class="btn" onClick={() => act('addFolder')}>Add folder</button><button class="btn" onClick={() => act('rescan')}>Scan again</button></div></section>
    {canDiscord.value && <section><h3>Discord</h3><Check label="Show what I am playing on my Discord profile" note="Sends the title, artist and album to the Discord app on this PC while music plays." value={prefs.value.discord} on={discord => setPrefs({ discord })} /></section>}
    <Version />
    {(notes.value.state === 'ready' || notes.value.parts.length > 0) && <section><h3>Game notes</h3><p>The networks that write notes for the game take 1.6 GB. Built with Autochart.</p><div class="actions"><button class="btn" onClick={() => act('notesRemove')}>Remove them</button><button class="btn" onClick={() => act('autochartSite')}>About Autochart</button></div></section>}
    <section><h3>Keyboard</h3><dl class="kbd">{[['Space', 'Play or pause'], ['← →', 'Skip 5 seconds'], ['Ctrl ← →', 'Previous or next track'], ['↑ ↓', 'Volume'], ['V', 'Next visualizer'], ['N', 'Next Milkdrop preset'], ['L', 'Lyrics on the display'], ['G', 'Play the song as a game'], ['F', 'Full screen'], ['M', 'Mini player'], ['Alt ← →', 'Back or forward'], ['Ctrl F', 'Search']].map(([k, d]) => <><dt>{k}</dt><dd>{d}</dd></>)}</dl></section></div>;
}

export const Side = () => { const s = side.value; return <aside class="side" aria-label={s}>{s === 'queue' ? <Queue /> : s === 'lyrics' ? <LyricsPanel /> : s === 'eq' ? <Equalizer /> : s === 'visual' ? <Visuals /> : s === 'theme' ? <Themes /> : <Output />}</aside>; };
