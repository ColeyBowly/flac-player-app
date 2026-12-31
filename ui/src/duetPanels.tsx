import { useState } from 'preact/hooks';
import { cleanCode, displayCode, Duet, limit, validCode, validName } from './duet';
import { LEVELS } from './highway';
import { act, say, type Part } from './state';
import './duet.css';

const credit = <p class="credit">Built with <button class="link" onClick={() => act('autochartSite')}>Autochart</button> · Non-commercial use</p>;
const privacy = <p class="privacy">Your PCs connect directly. Your friend and the relay can see your internet address.</p>;
const points = (score: number) => score.toLocaleString('en-US');

export function Invite({ open, back }: { open(host: boolean, name: string, code: string): void; back(): void }) {
  const [name, setName] = useState(''), [code, setCode] = useState('');
  const bad = !!name && !validName(name);
  return <div class="sheet duet" role="dialog" aria-label="Play with a friend">
    <h2>Play with a friend</h2>
    <p>You each need a copy of the song on your PC. Streams, including Apple Music, won’t work. Only notes and game details are shared.</p>
    <label>Your name<input maxLength={24} placeholder="Player 1 or Player 2" value={name} onInput={e => setName(e.currentTarget.value)} /></label>
    {bad && <p role="alert">Choose a short display name.</p>}
    <div class="joinRoom"><button class="btn go" disabled={bad} onClick={() => open(true, name.trim(), '')}>Create room</button>
      <span>or</span><input autoComplete="off" spellcheck={false} aria-label="Room code" placeholder="Room code" maxLength={24} value={code} onInput={e => setCode(e.currentTarget.value)} />
      <button class="btn" disabled={bad || !validCode(cleanCode(code))} onClick={() => open(false, name.trim(), cleanCode(code))}>Join room</button></div>
    {privacy}
    <footer><button class="btn" onClick={back}>Back</button>{credit}</footer>
  </div>;
}

export function Lobby({ room: d, parts, leave }: { room: Duet; parts: [Part, string, string][]; leave(): void }) {
  const { song, pick, theirs, common } = d, lock = d.ready || d.closed;
  const status = d.closed ? d.message : d.problem || d.message || (d.phase === 'waiting' ? d.host ? 'Send or read this code to your friend.' : 'Looking for the room…'
    : d.phase === 'sync' ? 'Lining up both starts…' : d.ready ? 'Waiting for your friend…' : !theirs ? 'Checking both recordings…'
      : !d.chart ? 'Getting your notes…' : d.chart.levels[pick.level]!.length / 3 + ' notes · Ready when you are');
  return <div class="sheet duet" role="dialog" aria-label="Room">
    <header><div><p>{d.host ? 'Your room' : 'Room code'}</p><h2 class="roomCode">{displayCode(d.code)}</h2></div>{d.host && !d.friend && !d.closed && <button class="btn" onClick={async () => { if (await act('copyRoom', { code: d.code })) say('Code copied'); }}>Copy code</button>}<button class="btn" onClick={leave}>{d.closed ? 'Back' : 'Leave room'}</button></header>
    <div class="players">
      <div><strong>{d.name} · You</strong><p>{pick.part} · {LEVELS[pick.level]}</p>{d.ready && <b>Ready</b>}</div>
      <div><strong>{d.friend || 'Waiting for a friend'}</strong>{theirs && <p>{theirs.part} · {LEVELS[theirs.level]}</p>}{d.otherReady && <b>Ready</b>}</div>
    </div>
    {song && <div class="roomSong"><h2>{song.title}</h2><p>{song.artist}</p></div>}
    {d.host && d.friend && !d.closed && <label>{common ? common.length ? 'Songs you both have' : 'No shared songs found' : 'Looking for shared songs…'}
      {!!common?.length && <select disabled={lock} value={d.track.id} onChange={e => d.select(common.find(t => t.id === +e.currentTarget.value)!)}>
        {!common.some(t => t.id === d.track.id) && <option disabled value={d.track.id}>Pick a shared song</option>}
        {common.map(t => <option key={t.id} value={t.id}>{t.title} — {t.artist}</option>)}</select>}</label>}
    {d.songs.length > limit && <p>Checking the first {points(limit)} songs in your library.</p>}
    {theirs && !d.problem && !d.closed && <>
      <div class="parts" role="radiogroup" aria-label="Your instrument">{parts.map(([part, name, hint]) => <button key={part} title={hint} role="radio" aria-checked={pick.part === part} disabled={lock} onClick={() => d.choose({ ...pick, part })}>{name}</button>)}</div>
      <div class="levels" role="radiogroup" aria-label="Your difficulty">{LEVELS.map((name, level) => <button key={name} role="radio" aria-checked={pick.level === level} disabled={lock} onClick={() => d.choose({ ...pick, level })}><strong>{name}</strong></button>)}</div>
    </>}
    {theirs && !d.problem && !d.closed && (d.host ? <label class="check"><input type="checkbox" checked={d.battle} disabled={lock} onChange={e => d.fight(e.currentTarget.checked)} /><span>Battle<small>Glowing notes earn attacks. Miss too much and your crowd walks out.</small></span></label> : d.battle && <p><strong>Battle.</strong> Finish glowing notes to earn attacks, and press power to use them.</p>)}
    <p class={d.problem || d.closed ? 'bad' : ''} role="status">{status}</p>
    {!d.friend && privacy}
    <footer>{d.friend && !d.closed && <button class="btn go" disabled={lock || !d.chart || !!d.problem} onClick={() => d.markReady()}>{d.ready ? 'Ready ✓' : 'Ready'}</button>}{credit}</footer>
  </div>;
}

export function Rival({ room: d }: { room: Duet }) {
  const them = d.other.score, us = d.mine.score, share = us + them ? 100 * us / (us + them) : 50;
  if (d.closed) return <div class="note" role="status">{d.message}</div>;
  return <aside class="tally rival" aria-label="Friend’s score">
    <span>{d.friend}</span><strong>{points(them)}</strong>
    <span>{d.other.streak} streak · {d.other.times}×</span>
    <div class="lead"><i style={{ width: share + '%' }} /></div>
    <small>{us === them ? 'Tied' : (us > them ? 'You lead by ' : 'Behind by ') + points(Math.abs(us - them))}</small>
  </aside>;
}

export function Compare({ room: d, leave }: { room: Duet; leave(): void }) {
  // A battle is decided by the crowd that is left, and by the score only when that is even.
  const us = d.mine.score, them = d.other.score, a = d.battle && d.mine.health !== d.other.health ? d.mine.health : us, b = d.battle && d.mine.health !== d.other.health ? d.other.health : them;
  return <>
    {d.closed ? <p>{d.message}</p> : <>
      <div class="players"><div><strong>{d.name}</strong>{points(us)}</div><div><strong>{d.friend}</strong>{points(them)}</div></div>
      <p role="status">{!d.ended ? 'Waiting for the other result…' : (a === b ? 'Tie' : (a > b ? d.name : d.friend) + ' wins') + (d.battle ? '' : ' · Together ' + points(us + them))}</p>
    </>}
    <footer>{!d.closed && <><button class="btn go" disabled={!d.ended} onClick={() => d.again(false)}>Rematch</button>
      <button class="btn" disabled={!d.ended} onClick={() => d.again(true)}>Next song</button></>}<button class="btn" onClick={leave}>{d.closed ? 'Back to setup' : 'Leave room'}</button></footer>
  </>;
}
