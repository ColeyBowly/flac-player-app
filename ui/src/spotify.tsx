import { useEffect, useRef, useState } from 'preact/hooks';
import { call } from './bridge';
import { act, full, mini, spotify, step } from './state';
import { adding } from './add';
import { Icon } from './icons';

/** A gap in the page. The host lays Spotify's own web player exactly over it. */
export function SpotifyPane() {
  const ref = useRef<HTMLDivElement>(null), [error, setError] = useState('');
  const open = () => { setError(''); call('spotifyOpen').catch(e => setError(e.message)); };
  useEffect(() => {
    open();
    let last = ''; const place = () => { const r = ref.current!.getBoundingClientRect(), d = devicePixelRatio, b = { x: r.left * d, y: r.top * d, w: r.width * d, h: r.height * d, show: !full.value && !mini.value && !adding.value }, k = JSON.stringify(b); if (k !== last) { last = k; act('spotifyPlace', b); } };
    let raf = 0; const loop = () => { place(); raf = requestAnimationFrame(loop); }; loop();
    return () => { cancelAnimationFrame(raf); act('spotifyPlace', { x: 0, y: 0, w: 0, h: 0, show: false }); };
  }, []);
  return <main class="library"><div class="bar"><div class="nav"><button class="bare" aria-label="Back" onClick={() => step(-1)}><Icon n="back" /></button><button class="bare" aria-label="Forward" onClick={() => step(1)}><Icon n="fwd" /></button></div>{!spotify.value.now && <span class="note grow">Sign in to Spotify here, or just play something in the Spotify app.</span>}</div>
    <div class="hole" ref={ref}><div class="empty">{error ? <><p>Spotify could not open. {error}</p><button class="btn" onClick={open}>Try again</button></> : <p>Opening Spotify…</p>}</div></div></main>;
}
