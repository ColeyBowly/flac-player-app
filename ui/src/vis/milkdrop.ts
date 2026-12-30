import { FRAMES } from '../bridge';
import type { VisDef } from './types';

let loaded: Promise<{ lib: any; presets: Record<string, any>; names: string[] }> | null = null;
export const loadMilkdrop = () => loaded ??= Promise.all([
  import('butterchurn'), import('butterchurn-presets'), import('butterchurn-presets/lib/butterchurnPresetsExtra.min.js'), import('butterchurn-presets/lib/butterchurnPresetsExtra2.min.js'),
]).then(([lib, ...packs]) => {
  const un = (m: any) => m.default?.default ?? m.default ?? m;
  const presets = Object.assign({}, ...packs.map(p => { const x = un(p); return x.getPresets ? x.getPresets() : x; }));
  return { lib: un(lib), presets, names: Object.keys(presets).sort((a, b) => a.localeCompare(b)) };
}).catch(e => { loaded = null; throw e; });

export const milkNow = { name: '', changed: (_: string) => {} };

export const milkdrop: VisDef = {
  id: 'milkdrop', name: 'Milkdrop', hint: 'Hundreds of classic Winamp presets, in their own colors', uses: ['gain', 'milk'],
  async make(c) {
    const { lib, presets, names } = await loadMilkdrop();
    const v = lib.createVisualizer(null, c, { width: c.width, height: c.height, pixelRatio: 1, textureRatio: 1 });
    const mono = new Uint8Array(1024), l = new Uint8Array(1024), r = new Uint8Array(1024);
    let W = 0, H = 0, left = 0, wanted: string | null = null, name = '', history: string[] = [];
    const show = (n: string, blend: number) => { if (!presets[n]) n = names[Math.floor(Math.random() * names.length)]; name = n; history.push(n); if (history.length > 50) history.shift(); v.loadPreset(presets[n], blend); milkNow.name = n; milkNow.changed(n); };
    const random = () => names[Math.floor(Math.random() * names.length)];
    return {
      frame(a, dt, _p, o) {
        if (c.width !== W || c.height !== H) { W = c.width; H = c.height; v.setRendererSize(W, H); }
        if (wanted !== o.milkPreset) { wanted = o.milkPreset; show(wanted || random(), name ? 1.5 : 0); left = o.milkSecs; }
        if (!o.milkPreset && o.milkSecs > 0) { left -= dt; if (left <= 0) { show(random(), 2.7); left = o.milkSecs; } }
        const s = FRAMES - 1024, b = (x: number) => Math.max(0, Math.min(255, 128 + x * o.gain * 128));
        for (let i = 0; i < 1024; i++) { l[i] = b(a.L[s + i]); r[i] = b(a.R[s + i]); mono[i] = b(a.mono[s + i]); }
        v.render({ audioLevels: { timeByteArray: mono, timeByteArrayL: l, timeByteArrayR: r }, elapsedTime: dt });
      },
      next() { show(random(), 1.2); left = 25; },
      destroy() { c.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
  },
};
