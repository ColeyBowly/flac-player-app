// A page for working on the painted themes, without the rest of the app: npx vite, then /looks.html?scene=requiem. With &at=6 it holds still at that second, and &only=full or &only=stage shows the whole screen or the game's stage.
import { looks, paintings, dress } from '.';
import { onto } from './brush';
import { applyTheme, presets } from '../theme';
import { venue } from '../venues';
import type { Audio } from '../vis/audio';
const q = new URLSearchParams(location.search), scene = q.get('scene') ?? 'requiem', stop = q.get('at'), only = q.get('only'), look = looks[scene], def = paintings.find(p => p.id === scene)!;
applyTheme(presets.find(p => p.scene === scene)!); dress(document.documentElement.style, scene); document.body.style.background = getComputedStyle(document.documentElement).getPropertyValue('--body');
/** Pretend music: a kick twice a second, and eight seconds from nearly nothing to full and back. */
const a = { peakL: 1, peakR: 1, lift: 1, beats: 0, beat: 0, bass: 0, mid: 0, treb: 0, voice: 0, rmsL: 0, rmsR: 0 } as Audio; let t = 0, power = 0;
function hear(dt: number, silent = false) {
  const was = Math.floor(t * 2); t += dt; if (Math.floor(t * 2) !== was) { a.beats++; a.beat = 1; } else a.beat *= Math.exp(-dt * 5);
  power = silent ? 0 : .12 + .88 * (.5 - .5 * Math.cos((t - 1.4) * Math.PI / 4)); if (silent) a.beat = a.peakL = a.peakR = 0;
  a.bass = power * (.34 + .6 * a.beat); a.mid = power * (.6 + .25 * Math.sin(6 * t) + .1 * Math.cos(17 * t)); a.treb = power * (.35 + .5 * Math.exp(-14 * (t % .25))); a.voice = a.mid; a.rmsL = a.mid * .4; a.rmsR = a.bass * .4;
}
a.bands = (out: Float32Array) => { for (let i = 0; i < out.length; i++) { const u = i / out.length; out[i] = Math.max(0, power * (.75 - .35 * u + .2 * Math.sin(t * 4.7 + u * 21) + .17 * Math.cos(u * 47 - t * 5.8) + (u < .25 ? .3 * a.beat : 0) - .1)); } };
function canvas(w: number, h: number, k = 1) { const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; c.style.width = w + 'px'; c.style.height = h + 'px'; return c; }
const row = (...e: Element[]) => { const s = document.createElement('section'); s.append(...e); document.body.append(s); };
// The size it has in the window, a tall one, a quiet one, and the whole screen.
const views: [HTMLCanvasElement, boolean][] = only ? [[canvas(1216, 684, 1.5), false]] : [[canvas(790, 250, 1.5), false], [canvas(410, 250, 1.5), false], [canvas(606, 190), true], [canvas(600, 338), false]];
if (views.length > 1) { row(views[0][0], views[1][0]); row(views[2][0], views[3][0]); } else row(views[0][0]);
const wave = Array.from({ length: 800 }, (_, i) => (.55 + .2 * Math.sin(i * .03) + .1 * Math.cos(i * .1)) * (.5 + .5 * Math.abs(Math.sin(i * i * 3.7))) * Math.min(1, i / 30, (800 - i) / 30));
const bars = [canvas(1216, 46, 1.5), canvas(600, 20, 1.5)]; for (const b of bars) row(b);
const knob = canvas(96, 96, 2), bits = document.createElement('div'); bits.style.cssText = 'width:420px;height:90px;border:5px solid transparent;border-image:var(--panel) 72/24px round;background:#0003 border-box'; const fr = bits.cloneNode() as HTMLElement; fr.style.borderImageSource = 'var(--frame)'; row(knob, bits, fr);
{ const g = knob.getContext('2d')!; g.setTransform(3, 0, 0, 3, 96, 96); onto(g, () => look.knob()); }
const made = await Promise.all(views.map(v => def.make(v[0]))), bar = (at: number) => bars.forEach((c, i) => { const g = c.getContext('2d')!; g.setTransform(1.5, 0, 0, 1.5, 0, 0); g.clearRect(0, 0, 2000, 99); onto(g, () => look.seek({ w: c.width / 1.5, h: c.height / 1.5, at, hover: i ? .8 : -1, wave, t })); });
let spent = 0, frames = 0; const drops: string[] = [];
function frame(dt: number) { hear(dt); const loud = { ...a, bands: a.bands } as Audio; const s = performance.now(); made.forEach((v, i) => { if (!views[i][1]) v.frame(loud, dt, null as never, { gain: 1 } as never); }); spent += performance.now() - s; frames++; if ((window as any).ear.m.drop) drops.push(t.toFixed(2)); const p = power, b = { beats: 0, beat: 0, bass: 0, mid: 0, treb: 0, voice: 0, rmsL: 0, rmsR: 0, lift: 1, peakL: 0, peakR: 0, bands: (o: Float32Array) => o.fill(0) } as unknown as Audio; power = p; made.forEach((v, i) => { if (views[i][1]) v.frame(b, dt, null as never, { gain: 1 } as never); }); bar(.37 + t * .002); }
if (only === 'stage') { const c = canvas(1216, 684, 1), g = c.getContext('2d')!, v = venue(scene)!; document.querySelector('section')!.replaceChildren(c); c.width = 1280; c.height = 720; for (let i = 0; i < 90; i++) { const t = i / 30, m = { t, dt: 1 / 30, beat: Math.exp(-(t % .5) * 6), count: Math.floor(t * 2), energy: .7, solo: 0, mood: .5, calm: false, low: false }; v.back(g, m); v.front(g, m); } document.title = 'done'; }
else if (stop) { for (const end = +stop; t < end;) frame(1 / 30); document.title = `done ${(spent / frames).toFixed(1)} ms for a frame, big moments at ${drops.join(', ')}`; }
else { let last = performance.now(); const loop = (n: number) => { requestAnimationFrame(loop); const dt = Math.min(.1, (n - last) / 1000); last = n; frame(dt); if (frames % 60 === 0) document.title = `${(spent / frames).toFixed(1)} ms`; }; requestAnimationFrame(loop); }
