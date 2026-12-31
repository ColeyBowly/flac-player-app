import { useEffect, useRef, useState } from 'preact/hooks';
import { computed, effect, signal } from '@preact/signals';
import { call, live } from './bridge';
import { act, current, desk, fmtTime, full, mini, prefs, ready, setPrefs, side, stream, tab, type Track } from './state';

interface Sheet { state: 'found' | 'instrumental' | 'missing' | 'offline'; lines: { t: number; text: string }[] | null; plain: string | null; from: string }
const sheet = signal<{ key: string; busy: boolean; got: Sheet | null }>({ key: '', busy: false, got: null });
const keyOf = (t: Track | null) => t ? `${t.id}|${t.artist}|${t.title}` : '';
const name = computed(() => { const t = current.value; return t ? `${t.artist}|${t.title}` : ''; });
const shift = computed(() => prefs.value.lyricShift[name.value] ?? 0);
/** A streaming service's clock is its own; through Direct, Faceplate plays the sound about this much later. */
const lag = () => stream.value.active && stream.value.direct ? .3 : 0;
const heard = () => live.position - lag() + shift.value;
const lineAt = (l: { t: number }[], at: number) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m].t <= at) a = m + 1; else b = m; } return a - 1; };

let timer = 0;
const wanted = computed(() => ready.value && (desk ? prefs.value.desk.words : prefs.value.lyricShow || side.value === 'lyrics')), key = computed(() => keyOf(current.value)), online = computed(() => prefs.value.lyricOnline);
function fetchNow(again: boolean) {
  const t = current.peek(), k = keyOf(t); if (!t) return;
  sheet.value = { key: k, busy: true, got: null };
  call<Sheet>('lyrics', { id: t.id, title: t.title, artist: t.artist, album: t.album, dur: t.dur, online: online.peek(), again }).catch((): Sheet => ({ state: 'offline', lines: null, plain: null, from: '' })).then(got => { if (sheet.peek().key === k) sheet.value = { key: k, busy: false, got }; });
}
let asked = '';
effect(() => {
  const k = key.value, id = k + online.value; if (!wanted.value || !k) { if (sheet.peek().key !== k) { clearTimeout(timer); asked = ''; sheet.value = { key: k, busy: false, got: null }; } return; }
  if (id === asked) return; asked = id; sheet.value = { key: k, busy: true, got: null };
  clearTimeout(timer); timer = window.setTimeout(() => fetchNow(false), 350); // skipping through songs should not ask for each one
});

/** Whether the timed lyrics have someone singing now. Null when there are none to go by. */
export function singing(): boolean | null {
  const l = sheet.peek().got?.lines; if (!l || sheet.peek().busy) return null;
  const t = heard() + .1, now = l[lineAt(l, t)]; return !!now?.text && t - now.t < 1 + .35 * (now.text.toLowerCase().match(/[aeiouy]+/g)?.length ?? 4);
}

function useLine() {
  const lines = sheet.value.got?.lines ?? null, [at, setAt] = useState(-1);
  useEffect(() => { if (!lines) { setAt(-1); return; } let raf = 0, was = -2; const f = () => { raf = requestAnimationFrame(f); const n = lineAt(lines, heard()); if (n !== was) setAt(was = n); }; f(); return () => cancelAnimationFrame(raf); }, [lines]);
  return { lines, at };
}

/** The line being sung, over the visualizer. */
export function Words() {
  const { lines, at } = useLine(); if (!lines || !(desk ? prefs.value.desk.words : prefs.value.lyricShow) || mini.value) return null;
  const now = lines[at]?.text, next = lines[at + 1], soon = !!next?.text && (full.value || tab.value === 'local');
  if (!now && !(soon && next.t - heard() < 6)) return null;
  return <div class="words" aria-hidden="true"><div key={at}>{now && <p>{now}</p>}{soon ? <small>{next.text}</small> : null}</div></div>;
}

export function LyricsPanel() {
  const { lines, at } = useLine(), { busy, got } = sheet.value, t = current.value, list = useRef<HTMLDivElement>(null), hands = useRef(0), p = prefs.value, [more, setMore] = useState(false);
  useEffect(() => { const box = list.current, el = box?.querySelector<HTMLElement>('[aria-current]'); if (!box) return; if (!el) { if (at < 0) box.scrollTop = 0; return; } if (performance.now() - hands.current > 4000) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }, [at, lines]);
  const move = (by: number) => { const v = Math.round((shift.value + by) * 10) / 10, { [name.value]: _, ...rest } = p.lyricShift; setPrefs({ lyricShift: v ? { ...rest, [name.value]: v } : rest }); };
  const touched = () => { hands.current = performance.now(); };
  return <div class="panel lyr"><div class="sheet scroll" ref={list} onWheel={touched} onPointerDown={touched}>
    {lines ? lines.map((l, i) => l.text ? <button key={i} aria-current={i === at ? 'true' : undefined} data-past={i < at} title={fmtTime(l.t)} onClick={() => { hands.current = 0; act('seek', { sec: Math.max(0, l.t - shift.value + lag()) }); }}>{l.text}</button> : <i key={i} />)
      : got?.plain ? <p class="plain">{got.plain}</p>
      : <p class="none">{!t ? 'Play a song to see its lyrics.' : busy ? 'Looking for the lyrics' : got?.state === 'instrumental' ? 'This one is instrumental.' : got?.state === 'offline' ? 'Could not reach the lyrics library.' : p.lyricOnline ? 'No lyrics found for this song.' : 'No lyrics in this file. Online lookup is off.'}{!busy && t && p.lyricOnline && (got?.state === 'offline' || got?.state === 'missing') && <><br /><button class="btn" onClick={() => fetchNow(true)}>Look again</button></>}</p>}
  </div>
    <div class="inline shift">{lines ? <><span>Timing {shift.value > 0 ? '+' : ''}{shift.value.toFixed(1)} s</span><button class="btn" title="Show the words later" aria-label="Show the words later" onClick={() => move(-.2)}>−</button><button class="btn" title="Show the words sooner" aria-label="Show the words sooner" onClick={() => move(.2)}>+</button></> : <span>{got?.plain ? 'No timing for this song' : ''}</span>}<button class="btn" aria-expanded={more} onClick={() => setMore(!more)}>Options</button></div>
    {more && <><label class="check"><input type="checkbox" checked={p.lyricShow} onChange={e => setPrefs({ lyricShow: e.currentTarget.checked })} /><span>Show lyrics on the display</span></label>
    <label class="check"><input type="checkbox" checked={p.lyricOnline} onChange={e => setPrefs({ lyricOnline: e.currentTarget.checked })} /><span>Look up lyrics online<small>Sends the title, artist, album and length to lrclib.net.</small></span></label></>}
  </div>;
}
