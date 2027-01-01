import { abs, at, box, clamp, dot, down, ell, exp, faint, floor, g, gem, hash, lin, line, max, min, path, PI, pow, poly, rad, sin, star, TAU, type Kept } from '../brush';
import type { Look } from '../look';

// A cathedral at night. Two ranks of organ pipes rise with the music around a rose window that lights up pane by pane.
const gold = (y = 0, h = 334) => down(y, h, '#78401b', '#ffdf95', '#a5612b', '#f9d582', '#7d451c');
const FROM = 122, GAP = 18, LONG = 250; // pipes start this far from the middle

function column(x: number, top: number) {
  box(x - 7, top, 14, 334 - top, lin(x - 7, 0, 14, 0, '#2a1611', '#b37537', '#67371e', '#160908'));
  for (let y = 290; y > top; y -= 54) star(x, y, 4, 9, 5, gold());
}
function wall(l: number, r: number, top: number) {
  box(l, top, r - l, 334 - top, down(top, 334 - top, '#0d080e', '#2c0f17', '#3b1219', '#10070b'));
  const half = max(450 - l, r - 450);
  for (const s of [-1, 1]) at(450, 0, () => {
    for (let x = 139; x < half; x += 73) {
      box(x, top - 4, 72, 304 - top, lin(x, 0, 72, 0, '#3a1b1b', '#150e13', '#462120'), 34, '#885739', 3);
      for (let k = 0; k < 7; k++) line(x + 9 + k * 9, top + 31, x + 9 + k * 9, 300, '#c4935b38', 2.5);
      // A pointed arch with a window in it, in the part that only tall displays show.
      for (let y = top + 44; y < 50; y += 120) { star(x + 36, y, 8, 24, 9, '#8d3031', gold(), 2); gem(x + 36, y, 6, '#c02b2b'); }
    }
  }, 0, s, 1);
}
function pipe() {
  box(-2, -4, 23, LONG + 6, '#090609', 8);
  box(0, 0, 20, LONG, lin(0, 0, 20, 0, '#331817', '#aa7352', '#fff0c1', '#c08b62', '#6d3825', '#2b1515', '#ac7444'));
  box(0, 0, 20, LONG, down(0, LONG, '#ffffff10', '#00000000', '#00000066'));
  ell(10, 0, 10, 4, '#2d0c10', '#f8cb80', 1.6); box(0, 6, 20, 5, gold(6, 5), 1, '#422215');
  path('M3 19l7 -6 7 6v16h-14Z', '#310709', '#d3ad6e'); box(4, 22, 12, 11, down(22, 11, '#3b0407', '#7c1d12'));
  for (let y = 60; y < LONG; y += 58) box(0, y, 20, 2, '#3a1a1666');
}
function ledge(l: number, r: number) {
  const half = max(450 - l, r - 450);
  box(l, 232, r - l, 40, down(226, 46, '#1a0d0c00', '#0d0708d0'));
  box(l, 269, r - l, 65, down(269, 65, '#693827', '#1a0e0c', '#421e15'));
  for (const s of [-1, 1]) at(450, 0, () => { for (let i = 0; i * 31 + 9 < half + 20; i++) { star(i * 31 + 9, 301, 4, 21, 11, '#3d1512', gold(280, 42)); gem(i * 31 + 9, 301, 7, '#5b101a'); } }, 0, s, 1);
  for (const y of [266, 271, 326]) box(l, y, r - l, 3, gold(y, 3));
}
const PETAL = 'M0 -132 Q-36 -105 0 -79 Q36 -105 0 -132', LEAF = 'M0 -70 Q-18 -48 0 -27 Q18 -48 0 -70';
function rose() {
  dot(0, 4, 160, '#0009'); dot(0, 0, 153, '#160e12', '#ba8a50', 5);
  for (const r of [148, 143, 135, 132, 78, 73, 62, 27, 24]) dot(0, 0, r, null, lin(-r, -r, 2 * r, 2 * r, '#ffdf95', '#8a4e20', '#f9d582', '#78401b'), 2);
  for (let i = 0; i < 20; i++) at(0, 0, () => {
    const a = i % 2 ? '#4a0c1f' : '#14294f'; path(PETAL, down(-132, 53, a, i % 2 ? '#7c1f20' : '#2b5f72', a), '#e5bc73', 2); star(0, -106, 4, 18, 6, i % 2 ? '#8a4f1d' : '#5f7690', '#481518');
    path(LEAF, i % 2 ? '#74210f' : '#2b5668', '#c5894a', 1.5); gem(0, -138, 4, '#8a2118');
    at(0, 0, () => { dot(0, -87, 8, '#4e0c1a', '#dfa865', 1.5); dot(0, -87, 4, '#7c3224'); }, PI / 20);
  }, i * TAU / 20);
  dot(0, 0, 24, '#3f080d', gold(-24, 48), 3); star(0, 0, 8, 23, 11, '#7c5420', '#ffed96'); gem(0, 0, 9, '#8a0c0b');
}
/** One pane with the sun behind it. */
function lit(odd: boolean) {
  path(PETAL, down(-132, 53, odd ? '#f0203a' : '#1f66ea', odd ? '#ff8a2e' : '#7fe4ff', odd ? '#d0123c' : '#1d4fd0'), '#fff0c0', 2); star(0, -106, 4, 18, 6, odd ? '#ffe08a' : '#ffffff'); dot(0, -106, 3.5, '#fffef0');
  gem(0, -138, 4, '#ffb733');
}
function litLeaf(odd: boolean) { path(LEAF, down(-70, 43, odd ? '#ff6a2a' : '#7fe0ff', odd ? '#ffd06a' : '#e8fdff'), '#ffe3a0', 1.5); at(0, 0, () => dot(0, -87, 5, '#fff7ac'), PI / 20); }

const look: Look = {
  scene: 'requiem', name: 'Organ pipes', hint: 'Cathedral pipes that rise with the notes around a stained glass window.', grain: 17,
  start(keep: Kept) {
    const flame = new Float32Array(80); let ring = 9;
    return (v, m) => {
      const half = max(450 - v.l, v.r - 450), size = min(1.45, v.h / 334), cy = 139 + (v.top * .45), n = Math.ceil((half - FROM) / GAP);
      keep.still('wall', () => wall(v.l, v.r, v.top));
      if (m.hit) ring = 0; ring += m.dt;
      // Warm light from the window falls down the nave.
      faint(.16 + m.bass * .5, () => dot(450, cy, 330, rad(450, cy, 330, '#ff9a4a', '#b4282a55', '#40000000')), true);
      for (const s of [-1, 1]) at(450, 0, () => {
        for (let i = 0; i < n; i++) {
          const u = i / max(12, n - 1), b = m.band(s < 0 ? u * .5 : .5 + u * .5), x = FROM + i * GAP, y = 241 - pow(sin(i * .25 + 1), 2) * 72 + v.top * .32 - b * 150, k = flame[i + (s < 0 ? 0 : 40)] = b;
          g.save(); g.translate(x, y); keep.piece('pipe', -4, -8, 28, LONG + 12, pipe); g.restore();
          if (k > .05) { faint(k, () => box(x + 4, y + 22, 12, 11, '#ffcf6a')); faint(k * .8, () => dot(x + 10, y + 27, 20, rad(x + 10, y + 27, 20, '#ff8a3a', '#ff3a1000')), true); }
          // Air leaves the pipes that are sounding.
          if (b > .42) for (let j = 0; j < 3; j++) { const p = (m.t * 1.4 + j / 3 + hash(i)) % 1; faint((b - .42) * .9 * (1 - p) * min(1, p * 5), () => dot(x + 10 + sin(p * 5 + i) * 3, y - 6 - p * 46, 3 + p * 8, '#ffe7bd'), true); }
        }
      }, 0, s, 1);
      keep.still('ledge', () => { ledge(v.l, v.r); const hw = half; for (let x = FROM + GAP * 9 + GAP / 2; x < hw; x += GAP * 14 + 5) for (const s of [-1, 1]) column(450 + s * (x + 27), v.top); });
      g.save(); g.translate(450, cy); g.scale(size, size);
      // Rays through the glass, turning slowly.
      faint(.05 + m.bass * .3 + m.beat * .18, () => { for (let i = 0; i < 12; i++) at(0, 0, () => path('M-9 -120 L-46 -330 L46 -330 L9 -120Z', down(-330, 210, '#ffb35a00', '#ffcf8a')), i * TAU / 12 + m.t * .05); }, true);
      keep.piece('rose', -166, -162, 332, 330, rose);
      for (let i = 0; i < 20; i++) {
        // The lowest notes are at the foot of the window and climb up both sides.
        const d = abs(i - 10) / 10, p = m.band(.04 + (1 - d) * .0 + d * .78), q = m.band(.1 + (i % 10) / 11); g.save(); g.rotate(i * TAU / 20);
        faint(clamp(p * 1.5 - .3), () => keep.piece(i % 2 ? 'hot' : 'cool', -38, -146, 76, 70, () => lit(i % 2 > 0))); faint(clamp(q * 1.5 - .45), () => keep.piece(i % 2 ? 'hotleaf' : 'coolleaf', -24, -96, 48, 72, () => litLeaf(i % 2 > 0)));
        faint(p * .55, () => dot(0, -106, 34, rad(0, -106, 34, i % 2 ? '#ff8d3f' : '#6fb9ff', '#00000000')), true); g.restore();
      }
      const heart = 1 + m.beat * .22; faint(.25 + m.bass * .75, () => { star(0, 0, 8, 23 * heart, 11 * heart, '#ffe07c', '#fff6cf', 1, m.t * .12); dot(0, 0, 9 * heart, '#ff5a3c'); });
      if (ring < 1.1) faint(.5 * exp(-ring * 3.4), () => dot(0, 0, 24 + ring * 150, null, '#ffd98e', 5 - ring * 3), true);
      faint(.06 + m.bass * .34, () => dot(0, 0, 215, rad(0, 0, 215, '#ffae55', '#fa392640', '#fd002000')), true);
      g.restore();
      const beads = floor(half / 31) + 1; for (const s of [-1, 1]) for (let i = 0; i < beads; i++) { const k = clamp((m.bass - i / beads) * beads * .6); if (k > 0) faint(k, () => { const x = 450 + s * (i * 31 + 9); dot(x, 301, 5.5, '#ff8a3f'); dot(x, 301, 17, rad(x, 301, 17, '#ff7a30', '#ff300000')); }); }
      // Dust in the light.
      const span = 300 - v.top; for (let i = 0; i < v.w / 18; i++) { const x = v.l + hash(i) * v.w + 6 * sin(m.t * .5 + i), y = 271 - (hash(i + 500) * span + (8 + 10 * hash(i + 90)) * m.t) % span, r = 1.3 + m.treb * hash(i + 7) * 4; faint(.35 + .5 * abs(sin(m.t * 1.3 + i * 2)), () => star(x, y, 4, r, r * .35, '#ffeca8')); }
      for (const [x, w] of [[v.l, 90], [v.r, -90]]) box(min(x, x + w), v.top, 90, v.h, lin(x, 0, w, 0, '#080408b0', '#08040800'));
    };
  },
  frame() { box(4, 4, 68, 68, null, 3, '#2a150c', 6); box(4, 4, 68, 68, null, 3, '#d9a75c', 3); box(7.5, 7.5, 61, 61, null, 2, '#7a4a24', 1); gem(8, 8, 7, '#ec253d'); },
  panel() { box(1.5, 1.5, 69, 69, null, 5, '#f1c47b70', 1.2); poly([1, 20, 1, 1, 20, 1], '#d9a75c'); gem(6.5, 6.5, 4, '#e23a37'); },
  // The keys of the organ. Those already played have gone down in gold.
  seek(b) {
    const k = max(9, b.h * .32), x0 = b.at * b.w, y = 3, h = b.h - 6, n = Math.ceil(b.w / k);
    box(0, 0, b.w, b.h, '#130e11', 3);
    for (let i = 0; i < n; i++) { const x = i * k, on = x + k / 2 < x0, near = on ? clamp(1 - (x0 - x) / (k * 3)) : 0, loud = b.wave?.length ? b.wave[min(b.wave.length - 1, floor((i + .5) / n * b.wave.length))] : .5;
      box(x + .5, y + near * 2, k - 1, h, on ? down(y, h, '#8a5526', '#dfac6a', '#f6cf8c') : down(y, h, '#b9a892', '#efe4d2', '#fffaf0'), 2);
      // How loud the song is there shows at the foot of each key.
      const q = h * .36 * clamp(loud) ** 1.4; box(x + k * .32, y + h - 3 - q, k * .36, q, on ? '#921b34' : '#a08a7888', 1); }
    for (let i = 0; i < n; i++) if (![2, 6].includes(i % 7)) box((i + 1) * k - k * .3, y, k * .6, h * .56, (i + 1) * k < x0 ? down(y, h * .56, '#4b0d16', '#9c2230') : down(y, h * .56, '#0d090b', '#33272b'), 1.5);
    if (b.hover >= 0) box(0, 0, b.hover * b.w, b.h, '#f1c47b1c');
    line(x0, 0, x0, b.h, '#ff3b4e', 2.5); dot(x0, b.h * .5, min(8, b.h * .18), '#e91c33', '#ffe6b0', 1.5); dot(x0 - 2, b.h * .5 - 2, 2, '#fff8');
  },
  knob() {
    dot(0, 3, 28, '#0007'); dot(0, 0, 27, down(-27, 54, '#fce1a5', '#b57f3f', '#5f351c'), '#3f2212', 2); for (let i = 0; i < 24; i++) at(0, 0, () => line(0, -26, 0, -22, '#4d2a13', 2), i * TAU / 24);
    dot(0, 0, 20, down(-20, 40, '#8f5a29', '#ffe7ae', '#a9713a'), '#683419', 1.5); gem(0, 0, 11, '#c01f33');
  },
};
export default look;
