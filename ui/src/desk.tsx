import { artUrl, current, playing, prefs, screens, setPrefs } from './state';
import { Stage } from './glass';
import { Words } from './lyrics';

/** All there is behind the desktop icons: the visualizer and, if wanted, the song. */
export function Desk() {
  const t = current.value, o = prefs.value.desk;
  return <div class="desk full"><Stage />{o.words && <Words />}{o.title && t && playing.value && <div class="now" key={t.id + t.title}>{artUrl(t) && <img src={artUrl(t, 'l')} alt="" />}<div><strong>{t.title}</strong><span>{t.artist}</span></div></div>}</div>;
}

export function DeskSettings() {
  const o = prefs.value.desk, set = (p: Partial<typeof o>) => setPrefs({ desk: { ...o, ...p } }), known = !o.screen || screens.value.some(s => s.id === o.screen);
  return <section class="deskset"><h3>On the desktop</h3>
    <label class="field col"><span>Show the visualizer behind your icons</span><select value={o.screen} onChange={e => set({ screen: e.currentTarget.value })}><option value="">Off</option>{screens.value.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}{!known && <option value={o.screen}>A screen that is not connected</option>}</select></label>
    {o.screen && <><label class="check"><input type="checkbox" checked={o.title} onChange={e => set({ title: e.currentTarget.checked })} /><span>Show the song</span></label>
      <label class="check"><input type="checkbox" checked={o.words} onChange={e => set({ words: e.currentTarget.checked })} /><span>Show lyrics</span></label></>}
    <p class="note">It rests while a window or game covers that screen, and your own wallpaper is back as soon as Faceplate closes.</p></section>;
}
