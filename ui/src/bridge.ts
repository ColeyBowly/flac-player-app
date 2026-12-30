// Talks to the C# host over WebView2 messages, and reads live audio from a shared memory block.
type Handler = (data: any) => void;
const wv = (window as any).chrome?.webview;
const pending = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
const handlers = new Map<string, Handler>();
let nextId = 1;

export const hosted = !!wv;

export function on(type: string, fn: Handler) { handlers.set(type, fn); }

export function call<T = any>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!wv) return Promise.reject(new Error('Not running inside Faceplate'));
  const id = nextId++;
  return new Promise((ok, no) => { pending.set(id, { ok, no }); wv.postMessage({ id, m: method, a: args }); });
}

/** Sends dropped files with their real paths, which a web page cannot see by itself. */
export function dropFiles(files: FileList, playNow: boolean) {
  wv?.postMessageWithAdditionalObjects({ id: 0, m: 'drop', a: { playNow } }, files);
}

// Shared block written by the host: see VisualFeed.cs.
// int32[0]=published slot, int32[1]=sample rate, int32[2]=state, float64[2]=position, float64[3]=duration, then 3 slots of stereo floats.
export const FRAMES = 4096;
const HEADER = 64;
let ints: Int32Array | null = null, dbls: Float64Array, slots: Float32Array[] = [];

export const live = {
  get rate() { return ints?.[1] || 44100; },
  get playing() { return ints?.[2] === 1; },
  get position() { return ints ? dbls[2] : 0; },
  get duration() { return ints ? dbls[3] : 0; },
  read(): Float32Array | null { return ints ? slots[ints[0]] ?? null : null; },
};

if (wv) {
  wv.addEventListener('message', (e: any) => {
    const d = e.data;
    if (d.t === 'r') {
      const p = pending.get(d.id); pending.delete(d.id);
      if (d.e != null) p?.no(new Error(d.e)); else p?.ok(d.v);
    } else handlers.get(d.t)?.(d.v);
  });
  wv.addEventListener('sharedbufferreceived', (e: any) => {
    const buf: ArrayBuffer = e.getBuffer();
    dbls = new Float64Array(buf, 0, 8);
    slots = [0, 1, 2].map(i => new Float32Array(buf, HEADER + i * FRAMES * 8, FRAMES * 2));
    ints = new Int32Array(buf, 0, 16);
  });
}
