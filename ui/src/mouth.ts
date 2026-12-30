/** Turns the voice curve from Voice.cs (level and openness for every 1024 samples) into how far a mouth is open, 0..1. */
export const STEP = 1024 / 44100, LEAD = 2048 / 44100;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function mouth(voice: Uint8Array): Float32Array {
  const n = voice.length >> 1, out = new Float32Array(n), loud: number[] = []; for (let i = 0; i < n; i++) if (voice[i * 2] > 60) loud.push(voice[i * 2]);
  if (loud.length < 40) return out; loud.sort((a, b) => a - b); const top = loud[Math.floor(loud.length * .95)], level = (i: number) => voice[Math.max(0, Math.min(n - 1, i)) * 2], shape = (i: number) => { i = Math.max(0, Math.min(n - 1, i)); return voice[i * 2] + voice[i * 2 + 1] * .1; };
  for (let i = 0; i < n; i++) {
    const v = level(i); let lo = 255, hi = 0; for (let k = -6; k <= 6; k++) { const x = shape(i + k); lo = Math.min(lo, x); hi = Math.max(hi, x); }
    // Sung at all, then where in the syllable we are, then which vowel it is. Levels are half decibels.
    const sung = clamp((v - (top - 48)) / 18), beat = clamp((shape(i) - lo) / Math.max(6, hi - lo)), held = clamp((v - (top - 40)) / 40), vowel = voice[i * 2 + 1] / 255;
    out[i] = clamp(sung * (.12 * held + .88 * beat * beat) * (.62 + .75 * vowel));
  }
  return out;
}
export const mouthAt = (m: Float32Array, sec: number) => { const p = (sec - LEAD) / STEP, i = Math.floor(p), u = p - i; return i < 0 || i >= m.length - 1 ? 0 : m[i] * (1 - u) + m[i + 1] * u; };
