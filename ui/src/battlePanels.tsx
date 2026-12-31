import { useEffect, useState } from 'preact/hooks';
import { ATTACKS, BOSSES, HELD } from './battle';

export interface Side { name: string; health: number; held: number[]; hurt: { kind: number; until: number }[]; score: number }
/** Both crowd meters, over the top of the stage. Read ten times a second rather than on every frame. */
export function Versus({ read }: { read(): { t: number; you: Side; them: Side; shot: { kind: number; yours: boolean; at: number } | null; key: string } | null }) {
  const [, tick] = useState(0); useEffect(() => { const i = setInterval(() => tick(n => n + 1), 100); return () => clearInterval(i); }, []);
  const v = read(); if (!v) return null; const { t, you, them, shot } = v, now = you.hurt.filter(h => t < h.until);
  const side = (s: Side, mine: boolean) => <div class={'fighter' + (mine ? '' : ' them') + (s.health < .25 ? ' low' : '')}>
    <p><strong>{s.name}</strong><span>{s.score.toLocaleString('en-US')}</span></p>
    <div class="health" role="meter" aria-label={s.name + ' health'} aria-valuenow={Math.round(s.health * 100)}><i style={{ transform: `scaleX(${Math.max(0, s.health)})` }} /></div>
    {mine ? <ol>{Array.from({ length: HELD }, (_, i) => <li key={i} class={s.held[i] == null ? '' : 'on'}>{s.held[i] == null ? '' : ATTACKS[s.held[i]].name}</li>)}</ol>
      : <ol>{s.hurt.filter(h => t < h.until).map(h => <li key={h.kind} class="hurt">{ATTACKS[h.kind].name}</li>)}</ol>}
  </div>;
  return <div class="versus">{side(you, true)}{side(them, false)}
    {you.held.length > 0 && !now.length && <p class="fire">{v.key} to attack</p>}
    {now.length > 0 && <div class="struck" role="status">{now.map(h => <p key={h.kind}><strong>{ATTACKS[h.kind].name}</strong>{ATTACKS[h.kind].hint}</p>)}</div>}
    {shot && t - shot.at < 1.6 && shot.yours && <div class="struck yours"><p><strong>{ATTACKS[shot.kind].name}</strong>sent to {them.name}</p></div>}
  </div>;
}

export function PickBoss({ level, pick, start, back, ready }: { level: number; pick(l: number): void; start(): void; back(): void; ready: boolean }) {
  return <div class="sheet battleSetup" role="dialog" aria-label="Boss battle"><h2>Boss battle</h2>
    <p>Finish a run of glowing notes to earn an attack, then press power to use it. Missing drains your crowd. Whoever’s runs out first loses.</p>
    <div class="bosses" role="radiogroup" aria-label="Who to play against">{BOSSES.map((b, i) => <button key={b.name} role="radio" aria-checked={level === i} onClick={() => pick(i)}><strong>{b.name}</strong><span>{b.about}</span></button>)}</div>
    <details><summary>The six attacks</summary><dl>{ATTACKS.map(a => <div key={a.name}><dt>{a.name}</dt><dd>{a.hint}</dd></div>)}</dl></details>
    <footer><button class="btn go" disabled={!ready} onClick={start}>Fight</button><button class="btn" onClick={back}>Back</button></footer>
  </div>;
}
