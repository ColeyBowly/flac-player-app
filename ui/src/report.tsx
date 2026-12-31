import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { act, say } from './state';

export const reporting = signal(false);
export function ReportBug() { return reporting.value ? <Report /> : null; }

function Report() {
  const ref = useRef<HTMLDialogElement>(null), [said, setSaid] = useState(''), [details, setDetails] = useState(''), close = () => { reporting.value = false; };
  useEffect(() => { ref.current!.showModal(); act<string>('reportDetails').then(d => setDetails(d ?? '')); }, []);
  const ready = said.trim().length > 4 && !!details, send = (to: 'copy' | 'github') => act<boolean>('report', { to, said, details }).then(ok => { if (!ok) return; say(to === 'copy' ? 'Report copied. Paste it in a message.' : 'Finish the report in your browser.'); close(); });
  return <dialog class="add report" ref={ref} aria-labelledby="report-title" onKeyDown={e => e.stopPropagation()} onClose={close} onMouseDown={e => { if (e.target === ref.current && !said.trim()) close(); }}>
    <form onSubmit={e => e.preventDefault()}>
      <h2 id="report-title">Report a bug</h2>
      <div class="scroll">
        <label class="field col"><span>What happened, and what were you doing?</span><textarea rows={5} maxLength={4000} autofocus value={said} placeholder="I pressed play in the Apple Music tab and there was no sound." onInput={e => setSaid(e.currentTarget.value)} /></label>
        <details><summary>What gets included</summary><pre>{details || 'Collecting…'}</pre></details>
        <p class="note">Names, email addresses and song files are left out. Nothing is sent until you paste it or submit it yourself. Reports on GitHub are public and need a free account.</p>
      </div>
      <footer><button type="button" class="btn" onClick={close}>Cancel</button><button type="button" class="btn" disabled={!ready} onClick={() => send('github')}>Open on GitHub</button><button type="button" class="btn go" disabled={!ready} onClick={() => send('copy')}>Copy report</button></footer>
    </form>
  </dialog>;
}
