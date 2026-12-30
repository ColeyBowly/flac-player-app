import type { Audio } from './audio';
import type { Palette, RGB } from '../theme';
import type { VisPrefs } from '../state';
import { mix } from '../theme';

export interface Vis { frame(a: Audio, dt: number, p: Palette, o: VisPrefs): void; destroy?(): void; next?(): void }
export interface VisDef { id: string; name: string; hint: string; uses: ('gain' | 'fall' | 'bars' | 'detail' | 'milk')[]; make(c: HTMLCanvasElement): Vis | Promise<Vis> }

export const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
/** Intensity to colour: glass, then glow, then hot. Works on dark and light glass alike. */
export const ramp = (p: Palette, k: number): RGB => k < 0.72 ? mix(p.glass, p.glow, k / 0.72) : mix(p.glow, p.hot, Math.min(1, (k - 0.72) / 0.28));
