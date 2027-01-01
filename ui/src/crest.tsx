import { useEffect, useRef } from 'preact/hooks';
import { live, on as listen } from './bridge';
import { act, current } from './state';
import { singing } from './lyrics';
import { mouth, mouthAt } from './mouth';
import { full, mini, theme } from './state';
import { game } from './game';
import { Spring, stages } from './stages';
import type { Audio } from './vis/audio';
import { painted } from './theme';

// The song's voice, worked out by the host a stretch at a time. Empty for streams, which cannot be looked at ahead.
let voiceOf = 0, raw = new Uint8Array(0), jaw: Float32Array | null = null;
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
listen('voice', p => { if (p.id !== voiceOf) return; const v = bytes(p.v), end = p.from * 2 + v.length; if (raw.length < end) { const more = new Uint8Array(end); more.set(raw); raw = more; } raw.set(v, p.from * 2); jaw = mouth(raw); });
function follow(id: number) {
  voiceOf = id; raw = new Uint8Array(0); jaw = null; if (id <= 0) return;
  act<string>('voice', { id, at: live.position }).then(v => { if (voiceOf !== id || !v || v === 'none') return; raw = bytes(v); jaw = mouth(raw); });
}

const still = matchMedia('(prefers-reduced-motion:reduce)');

/** The character on top of the frame. The artwork is in layers, with the eyes drawn behind holes in the head, so all of it can move. */
export function Crest({ audio }: { audio: Audio }) {
  const box = useRef<HTMLDivElement>(null), scene = theme.value.scene, on = scene && scene !== 'none' && !painted(scene) && !mini.value && !full.value && !game.value;
  const song = scene === 'machine' && on ? current.value?.id ?? 0 : 0;
  useEffect(() => { if (song) { const t = setTimeout(() => follow(song), 400); return () => { clearTimeout(t); follow(0); act('voice', { id: 0, at: 0 }); }; } }, [song]);
  useEffect(() => {
    const el = box.current; if (!on || !el) return;
    const stage = stages[scene]?.start(el, audio); stage?.(0, live.playing, false);
    const pick = (c: string) => el.querySelector<HTMLElement>('.' + c)!, set = (e: HTMLElement, v: string) => { if (e.style.transform !== v) e.style.transform = v; };
    let raf = 0, last = performance.now(), quiet = 0, asleep = false, t = 0, blink = 3, lo = .5, hi = .7, open = 0, side = 0, wait = 0, heard = audio.beats, bob = 0, spin = 0; const swing = [9, 9], paws = [new Spring(420, 24), new Spring(420, 24)], nod = new Spring(160, 13), arm = new Spring(60, 6), orb = new Spring(260, 15);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop); const dt = Math.min(.1, (now - last) / 1000); last = now; if (document.hidden) return;
      const on = live.playing, beat = on && audio.beats !== heard; heard = audio.beats; quiet = on ? 0 : quiet + dt;
      if (scene === 'tabby') {
        if (asleep !== quiet > 20) { asleep = !asleep; el.classList.toggle('asleep', asleep); }
        blink -= dt; if (blink < -.13) { blink = 2.5 + Math.random() * 5; el.classList.remove('blink'); } else if (blink < 0) el.classList.add('blink');
      }
      if (still.matches || quiet > 40) return; // everything has settled long before this
      t += dt; el.style.setProperty('--bass', on ? Math.min(1, audio.bass).toFixed(2) : '0');
      if (stage) { stage(dt, on, beat); return; }
      if (scene === 'dash') {
        spin += dt * (on ? 10 + audio.mid * 50 : 4); set(pick('orb'), `scale(${(1 + orb.to((bob = beat ? .1 : bob - dt) > 0 ? .11 : on ? audio.bass * .05 : Math.sin(t * 1.2) * .012, dt)).toFixed(3)}) rotate(${spin.toFixed(1)}deg)`);
      } else set(pick('head'), `translateY(${nod.to((bob = beat ? .1 : bob - dt) > 0 ? 4 : 0, dt).toFixed(2)}px)`);
      if (scene === 'machine') {
        // Without the song's voice to go by, use the middle of the mix, measured against its own recent range, and only while the lyrics say so.
        const v = on ? audio.voice : 0; if (on) { hi = Math.max(v, hi + (v - hi) * dt * .5); lo = Math.min(v, lo + (v - lo) * dt * .5); }
        const goal = !on ? 0 : jaw ? mouthAt(jaw, live.position + .015) : singing() === false ? 0 : Math.max(0, Math.min(1, ((v - lo) / Math.max(.1, hi - lo) - .3) / .6)); open += (goal - open) * (1 - Math.exp(-dt * (goal > open ? 40 : 22))); set(pick('jaw'), `translateY(${(open * 9).toFixed(1)}px)`);
      } else if (scene === 'tabby') {
        wait -= dt; if (beat && wait < 0) { wait = .42; side ^= 1; swing[side] = 0; }
        // Lift, slap, rest.
        (['pawl', 'pawr'] as const).forEach((n, i) => { swing[i] += dt; const y = paws[i].to(swing[i] < .09 ? -20 : swing[i] < .2 ? 15 : 0, dt); set(pick(n), `translateY(${y.toFixed(1)}px) rotate(${(y * (i ? .5 : -.5)).toFixed(1)}deg)`); });
      } else if (scene === 'space') set(pick('arm'), `rotate(${arm.to(on ? Math.sin(t * 5.2) * (4 + 12 * Math.min(1, audio.mid)) - 5 : Math.sin(t * .9) * 2.5, dt).toFixed(1)}deg)`);
    };
    raf = requestAnimationFrame(loop);
    const look = (e: PointerEvent) => { if (scene !== 'tabby' && scene !== 'aquarium') return; const r = el.getBoundingClientRect(), x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2), d = Math.hypot(x, y) || 1, k = Math.min(1, d / 260); el.style.setProperty('--ex', (x / d * k * 9).toFixed(1) + 'px'); el.style.setProperty('--ey', (y / d * k * 5).toFixed(1) + 'px'); };
    addEventListener('pointermove', look); return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', look); };
  }, [scene, on]);
  if (!on) return null;
  if (stages[scene]) return <div key={scene} class="crest" ref={box} aria-hidden="true">{stages[scene]!.view}</div>;
  return <><div key={scene} class="crest" ref={box} aria-hidden="true">
    {scene === 'tabby' && <><u class="pawl" /><u class="pawr" /></>}{scene === 'space' && <u class="arm" />}{scene === 'dash' && <><u class="halo" /><u class="orb" /></>}
    <div class="head">{(scene === 'machine' || scene === 'tabby') && <><i class="eye l"><b /></i><i class="eye r"><b /></i></>}<span />{scene === 'machine' && <u class="jaw" />}{scene === 'tabby' && <u class="lids" />}</div>
    {scene === 'tabby' && <div class="zzz"><i>z</i><i>z</i><i>z</i></div>}
  </div>{scene === 'tabby' && <div class="tail" aria-hidden="true" />}</>;
}
