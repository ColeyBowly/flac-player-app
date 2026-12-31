import { useEffect, useRef, useState } from 'preact/hooks';
import { call } from './bridge';
import { act, full, mini, SERVICES, step, stream, type Service } from './state';
import { adding } from './add';
import { reporting } from './report';
import { Icon } from './icons';

/** A gap in the page. The host lays the service's own web player exactly over it. */
export function StreamPane({ site }: { site: Service }) {
  const name = SERVICES[site], ref = useRef<HTMLDivElement>(null), [error, setError] = useState('');
  const open = () => { setError(''); call('streamOpen', { site }).catch(e => setError(e.message)); };
  useEffect(() => {
    open();
    let last = ''; const place = () => { const r = ref.current!.getBoundingClientRect(), d = devicePixelRatio, b = { site, x: r.left * d, y: r.top * d, w: r.width * d, h: r.height * d, show: !full.value && !mini.value && !adding.value && !reporting.value }, k = JSON.stringify(b); if (k !== last) { last = k; act('streamPlace', b); } };
    let raf = 0; const loop = () => { place(); raf = requestAnimationFrame(loop); }; loop();
    return () => { cancelAnimationFrame(raf); act('streamPlace', { site, x: 0, y: 0, w: 0, h: 0, show: false }); };
  }, []);
  return <main class="library"><div class="bar"><div class="nav"><button class="bare" aria-label="Back" onClick={() => step(-1)}><Icon n="back" /></button><button class="bare" aria-label="Forward" onClick={() => step(1)}><Icon n="fwd" /></button></div>{!(stream.value.service === site && stream.value.now) && <span class="note grow">Sign in to {name} here, or just play something in the {name} app.</span>}</div>
    <div class="hole" ref={ref}><div class="empty">{error ? <><p>{name} could not open. {error}</p><button class="btn" onClick={open}>Try again</button></> : <p>Opening {name}…</p>}</div></div></main>;
}
