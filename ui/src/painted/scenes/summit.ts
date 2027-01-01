import { abs, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, line, max, min, path, PI, poly, sin, Spring, TAU, type Kept } from '../brush';
import type { Look, View } from '../look';

const ink = '#112f38', cream = '#fff1cc', orange = '#ed4e21';
function sky(v: View) {
  box(v.l, v.top, v.w, v.h, down(v.top, v.h, '#d85939', '#ffb85d', '#ffdb94', cream));
  const y = 99 + v.top * .65;
  dot(596, y, 79, '#fff5c7');
  for (let i = 1; i <= 3; i++) dot(596, y, 79 + i * 7, null, '#fff4bd4b', 1);
}
function peak(layer: number, variant: number) {
  const rock = ['#c87854', '#8c4636', '#1a505c'][layer], light = ['#dd905e', '#a85c3e', '#246975'][layer], snow = ['#ffd89b', '#ffe7b1', '#fff1ca'][layer];
  const ridge = [0, 0];
  for (let i = 1; i <= 12; i++) {
    const x = i * 12, h = 12 * i;
    ridge.push(x, h + 12 * hash(i + variant));
    ridge.unshift(-x, h + 11 * hash(i * 4 + variant));
  }
  poly([...ridge, 144, 342, -144, 342], rock);
  poly([...ridge.slice(0, 26), -24, 95, -14, 93, -56, 152, -128, 210, -144, 205], light);
  poly([...ridge.slice(6, 26), -21, 42, 7, 49, -67, 93, -36, 91, -124, 163, -144, 150], snow);
  poly([...ridge.slice(24, 42), 31, 46, 47, 76, 13, 48, 24, 88], snow);
  for (let j = 0; j < 19; j++) {
    const x = 12 + hash(j + 9) * 109, y = x + 28 + hash(variant * 19 + j) * 64;
    line(x, y, x + 16, y + 19, '#ffefbc4d', 1.6);
  }
}
function woods(v: View) {
  for (let j = 0; j < 3; j++) {
    const color = ['#215157', '#123e46', '#082d35'][j], hill: number[] = [];
    for (let i = floor(v.l / 9) - 3; i < v.r / 9 + 3; i++) {
      const x = i * 9, y = 298 + j * 25 + 22 * sin(x * .012 + 2.4 * j) + 7 * cos(x * .025) + v.top * .14;
      const h = 14 + (29 + j * 12) * hash(i + j * 129);
      hill.push(x, y - 6); box(x - 1, y - h * .5, 2, h * .5 + 10, color);
      for (let k = 0; k < 4; k++) {
        const b = h * (.106 + .034 * k), top = y - h + k * h * .17;
        poly([x, top, x - b, top + h * .43, x + b, top + h * .43], color);
      }
    }
    poly([...hill, v.r + 20, 334, v.l - 20, 334], color);
    if (j === 1) at(712, 291 + v.top * .14, lodge, 0, .9);
  }
}
function cabin(far: boolean) {
  for (const s of [-1, 1]) line(s * 8, 9, s * 4, 51, ink, 7);
  box(-75, 45, 150, 112, ink, 28);
  box(-71, 48, 142, 102, down(48, 102, '#ff6327', '#f64018', '#c93114'), 25);
  box(-72, 52, 144, 13, cream, 6);
  box(-68, 67, 136, 55, ink, 9);
  for (let i = 0; i < 4; i++) box(i * 33 - 64, 71, 29, 43, down(71, 43, '#42787c', '#b0d0b3'), 4);
  for (const s of [-1, 1]) {
    const x = s * 49;
    box(x - 10, 132, 20, 9, '#922b16', 3); line(x - 6, 135, x + 6, 135, '#ffd19b', 2);
    line(s * 35, 126, s * 35, 148, '#8c280e', 1.5);
  }
  line(-68, 124, 68, 124, '#ffe1a4', 4);
  g.fillStyle = cream; g.font = 'bold 17px Bahnschrift, sans-serif'; g.textAlign = 'center'; g.fillText(far ? '04' : '07', 0, 144);
}
function lodge() {
  ell(0, 8, 41, 8, '#16434a');
  box(-29, -23, 58, 32, '#7d3623'); box(-21, -38, 6, 15, ink);
  poly([-38, -21, 0, -48, 38, -21], ink);
  poly([-39, -24, 0, -51, 39, -24, 36, -21, 0, -44, -36, -21], cream);
  box(-7, -18, 14, 27, ink); dot(0, -30, 4, '#ffd889');
  for (const s of [-1, 1]) { box(s * 18 - 6, -17, 12, 13, '#ffb251', 1, ink, 2); line(s * 18, -16, s * 18, -5, ink); }
}
function riders() {
  for (let i = 0; i < 4; i++) {
    const x = i * 33 - 50, y = [98, 101, 96, 100][i];
    dot(x, y, 6.5, ink); ell(x, 115, 11, 111 - y, ink);
    box(x - 3, y + 2, 6, 7, ink);
    if (i === 0 || i === 2) { dot(x, y - 8, 2.6, ink); line(x - 7, y - 2, x + 7, y - 2, ink, 3); }
    if (i === 2) line(x - 6, y + 6, x + 6, y + 4, orange, 2);
    poly([x - 13, 74, x + 3, 74, x - 13, 100], '#fffbd258');
  }
}
function pulley() {
  poly([-23, 0, 23, 0, 10, 14, -10, 14], ink);
  for (const x of [-21, 21]) { dot(x, 0, 9, ink, cream, 1.8); dot(x, 0, 4, '#ffcf89'); line(x - 3, 0, x + 3, 0, ink, 1.5); }
}
function cable(x: number, top: number) {
  const d = x - 450;
  return 86 + top * .5 - .176 * d - .000125 * d * d;
}

const look: Look = {
  scene: 'summit', name: 'Summit Line', hint: 'A cable car climbs over pine forests and mountains that rise with the notes.', grain: 23,
  start(keep: Kept) {
    const peaks = new Map<number, Spring>(), climb = new Spring(16, 7), swing = new Spring(34, 3);
    return (v, m) => {
      const { t, dt } = m;
      keep.still('sky', () => sky(v));
      for (let i = 0; i < v.w / 48; i++) {
        const x = v.l - 120 + (hash(i) * (v.w + 120) + t * (3 + 4 * hash(i + 100))) % (v.w + 120), y = v.top + hash(i + 600) * v.h * .42;
        box(x, y, 25 + 85 * hash(i + 36), 3, '#ffefd274', 2);
      }
      for (let i = 0; i < 5; i++) {
        const x = v.l - 156 + (t * 23 + 284) % (v.w + 220) + i * 29, y = 36 + v.top * .75 + abs(2 - i) * 10 + 5 * sin(t + i);
        at(x, y, () => path('M-10 -4Q-4 -4 0 0Q4 -5 11 -4Q4 -3 0 3Q-5 -3 -10 -4', ink), -.18, .8, .74 + .51 * sin(t * 5 + i * 1.6));
      }
      for (let j = 0; j < 3; j++) {
        const spacing = 161 - j * 9;
        for (let i = floor((v.l - 660) / spacing); i < (v.r - 190) / spacing; i++) {
          const id = i * 3 + j, x = 405 + i * spacing + 48 * j, variant = abs(i) % 3;
          let rise = peaks.get(id);
          if (!rise) peaks.set(id, rise = new Spring(94, 17));
          const u = (j + .04 + .91 * hash(id + 8)) / 3, note = rise.to(m.band(u), dt);
          const y = 110 + j * 48 + hash(id) * 47 + v.top * .32 - (88 - j * 6) * note;
          at(x, y, () => keep.piece('peak' + j + variant, -145, 0, 290, 342, () => peak(j, variant)), 0, 1 + hash(id + 1) * .27, .94 + hash(id + 27) * .25 - v.top * .00072);
        }
      }
      keep.still('pines', () => {
        woods(v);
        const wire: number[] = [];
        for (let x = v.l - 5; x <= v.r + 8; x += 6) wire.push(x, cable(x, v.top));
        poly(wire, null, ink, 4); at(0, 7, () => poly(wire, null, ink, 2));
      });
      const height = climb.to((m.left + m.right) * .54, dt);
      if (m.hit) swing.v += (m.beats % 2 ? 1 : -1) * (.32 + .46 * m.bass);
      const angle = .24 * Math.tanh(swing.to(-.085 * climb.v, dt) * 4) + .024 * sin(t * 2.1);
      for (const far of [false, true]) {
        const x = far ? 207 + 26 * sin(t * .31) - 24 * height : 428 + 72 * sin(t * .39) + 98 * height, y = cable(x, v.top), z = far ? .45 : 1;
        at(x, y, () => {
          at(0, 0, () => {
            keep.piece(far ? 'distant' : 'cabin', -77, 4, 154, 156, () => cabin(far));
            for (let j = 0; j < 4; j++) {
              const k = clamp(m.band(j * .235 + .07) - .26 + .64 * m.beat);
              faint(k, () => box(j * 33 - 64, 71, 29, 43, '#ffda76', 4));
            }
            keep.piece('riders', -68, 70, 136, 52, riders);
            for (const s of [-1, 1]) faint(m.beat * .9, () => box(s * 49 - 8, 133, 16, 6, cream, 2));
          }, far ? -angle * .8 : angle);
          at(0, 0, () => keep.piece('pulley', -34, -11, 68, 28, pulley), Math.atan(-.176 - .00025 * (x - 450)));
        }, 0, z);
      }
    };
  },
  seek({ w, h, at: progress, hover, wave }) {
    const x = progress * w, y = h / 2, n = Math.ceil(w / 4), k = min(1, h / 37);
    box(0, 0, w, h, ink); box(0, 0, x, h, '#205058');
    if (wave?.length) for (let i = 0; i < n; i++) {
      const u = i / n, r = .94 * y * wave[floor(u * wave.length)];
      box(u * w, y - r, 2.7, 2 * r, u < progress ? cream : '#5d7278', 1);
    }
    if (hover >= 0) box(0, 0, hover * w, h, '#fff7bb19');
    line(0, y, w, y, '#97a6a5', 1.6); line(0, y, x, y, cream, 2.5);
    const stops = max(2, floor(w / (79 * k)));
    for (let i = 0; i <= stops; i++) dot(i * w / stops, y, 5 * k, i / stops < progress ? orange : ink, cream, 1.8 * k);
    at(x, y, () => {
      line(0, -15, 0, -26, cream, 3); box(-14, -15, 28, 30, orange, 7, ink, 2);
      box(-10, -10, 20, 13, ink, 3); line(0, -10, 0, 3, cream); line(-10, 6, 10, 6, cream, 2);
    }, 0, k);
  },
  knob() {
    dot(0, 0, 29, ink); dot(0, 0, 23, null, cream, 4);
    for (let i = 0; i < 8; i++) at(0, 0, () => line(0, -7, 0, -29, cream, 4), i * TAU / 8);
    dot(0, 0, 9, orange, cream, 3); dot(0, 0, 3, ink);
  },
  frame() { box(4, 4, 64, 64, null, 8, ink, 6); box(4, 4, 64, 64, null, 8, cream, 3); dot(7, 7, 4, orange, cream, 1.4); },
  panel() { box(1, 1, 70, 70, null, 5, '#f2dcac66'); line(4, 2, 36, 2, '#eed2a3', 2.5); poly([3, 13, 10, 4, 17, 13], orange); poly([6, 9, 10, 4, 14, 9], cream); },
};
export default look;
