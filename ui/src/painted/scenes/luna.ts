import { at, box, clamp, cos, dot, down, ell, faint, floor, g, gem, hash, lin, line, max, min, path, PI, rad, rand, seed, sin, Spring, star, TAU } from '../brush';
import type { Look, View } from '../look';

const dark = '#0d302d', gold = '#e2b979', ivory = '#fff2bd';
function fern() {
  path('M0 0 Q60 -142 0 -319', null, gold, 2);
  for (let i = 0; i < 14; i++) {
    const u = i / 14;
    for (const s of [-1, 1]) at(120 * u * (1 - u), -284 * u - 35 * u * u, () => {
      path('M0 0 Q-1 -35 32 -57 Q36 -21 0 0', lin(0, 0, 35, -55, '#0d4037', '#56866a', '#a6b780'), '#d9ba7e', 1);
      path('M0 0 Q20 -22 32 -57 Q27 -26 0 0', '#e8c87f');
    }, .39 - u * .74, s * (1 - u * .28), 1 - u * .28);
  }
}
function sky(v: View, cy: number, size: number, bank: number) {
  seed(517);
  box(v.l, v.top, v.w, v.h, rad(450, cy, max(480, v.w * .6), '#749878', '#205448', '#071f22'));
  for (let i = 0; i < v.w * v.h / 950; i++) dot(v.l + v.w * rand(), v.top + v.h * rand(), rand() * 1.5, '#ffe19777');
  at(450, cy, () => {
    for (let i = 0; i <= 9; i++) dot(0, 0, 128 + i * 20, null, i % 3 ? '#ffd78457' : gold, i % 3 ? .7 : 1.5);
    for (let i = 0; i < 120; i++) at(0, 0, () => {
      line(0, -146, 0, i % 5 ? -141 : -135, gold, 1.25);
      if (!(i % 5)) star(0, -188, 4, 7, 2, ivory, dark);
    }, TAU * i / 120);
    dot(0, 0, 121, rad(-46, -70, 197, '#fff1b7', '#cfbd80', '#638a67', '#2f6058'), '#f4d183', 2);
    for (let i = 0; i < 165; i++) {
      const a = TAU * rand(), r = 115 * Math.sqrt(rand()), d = min(119 - r, 1 + rand() ** 5 * 14);
      dot(r * cos(a), r * sin(a), d, '#23594718', '#fff6b829');
    }
    for (const s of [-1, 1]) at(0, 0, () => {
      const foot = (334 - cy) / size;
      if (foot > 215) {
        at(bank + 13, 205, fern, -2.63, .94);
        at(bank - 8, 217, fern, -2.23, 1.03);
        at(bank - 61, 230, fern, -1.99, .98);
      }
      for (let x = bank; x < v.w / 2 / size + 100; x += 173) {
        at(x + 42, 232, fern, -.19, 1.12);
        at(x, 0, () => path('M12 206 C69 124 -64 48 0 -83', null, gold, 2));
        at(x - 6, 223, fern, -.79, .95);
        at(x - 85, 244, fern, -1.15, .89);
      }
    }, 0, s, 1);
  }, 0, size);
}
function blossom() {
  for (let i = 0; i < 8; i++) at(0, 0, () => {
    path('M0 0 C-25 -14 -23 -38 -4 -52 Q27 -33 0 0', down(-52, 52, '#ffe1bb', '#dc8274', '#883e43', '#562431'), dark, 1.6);
    path('M0 -4 Q-12 -27 -4 -47 Q-9 -28 0 -4', '#ffdaab');
  }, i * PI / 4);
  dot(0, 0, 12, dark, gold); star(0, 0, 10, 11, 4, gold); dot(0, 0, 4, '#542231');
}
const fore = 'M6 -7 C72 -99 188 -124 277 -111 Q253 -42 199 -17 Q166 7 137 10 Q102 31 73 25 Q36 32 6 13Z';
const hind = 'M8 5 Q179 -38 161 67 Q157 94 126 89 Q163 130 227 91 Q139 183 81 91 Q28 102 8 5Z';
const cell = 'M0 0 Q100 -13 192 -9 Q211 -3 196 9 Q98 14 0 0';
function silk(lower: boolean) {
  const shape = lower ? hind : fore;
  path(shape, lower ? down(0, 130, '#133f35', '#a0c57c', '#f2dc89', '#4b8664') : down(-113, 143, '#edd691', '#a7ce8a', '#488a6d', '#1d493c'), dark, 7);
  g.save(); g.clip(new Path2D(shape));
  seed(36);
  for (let i = 0; i < 2300; i++) dot(rand() * 280, (lower ? 0 : -115) + rand() * 145, rand() * 1.2, i % 2 ? '#092e2c33' : '#fff6c53d');
  if (lower) {
    for (let j = 0; j < 8; j++) at(12, 6, () => path(cell, j % 2 ? '#64a075' : '#93c684', '#254c3b', 2), .08 + .144 * j, .68 - j * .042, .77);
    path('M83 76 Q132 159 209 105 Q142 143 109 80', '#2f715a', gold, 1.6);
    for (let i = 0; i < 12; i++) dot(111 + i * 7, 100 + sin(i / 11 * PI) * 17 + i * .92, 3.4 - i * .16, dark, gold);
    for (let i = 0; i < 13; i++) ell(38 + i * 5, 66 + sin(i / 8) * 15, 1 + i * .24, 2 + i * .32, dark, gold, .8, -.24);
  } else {
    path('M9 -10 Q122 -125 277 -109 Q125 -110 9 -10', dark);
    for (let i = 0; i < 23; i++) {
      const p = i / 22;
      dot(36 + 193 * p, -36 - 69 * sin(1.52 * p), 2.4, gold, dark, 1.2);
    }
    path('M265 -105 Q211 3 88 16 Q217 -4 256 -100Z', dark);
  }
  g.restore(); path(shape, null, '#e9cd85', 1.25);
}
function scale(lit: boolean) {
  path(cell, lin(0, 0, 200, 0, dark, lit ? '#9bffbc' : '#31816a', lit ? '#fffbaa' : '#73af75', lit ? '#fffbdc' : '#b3c879'), dark, 1.9);
  path('M16 0 Q134 -2 189 1', null, '#fff3b995', 1);
  seed(20);
  for (let j = 0; j < 37; j++) dot(122 + rand() * 70, rand() * 14 - 7, rand() * 1.45, '#18473088');
}
function spot() {
  ell(0, 0, 33, 25, dark, gold, 2);
  ell(0, 0, 27, 20, down(-21, 42, '#a24232', '#fa9a78', '#bc5544'), dark, 2);
  ell(0, 0, 20, 14, ivory);
  for (let j = 0; j < 24; j++) dot(30 * cos(j * TAU / 24), 22 * sin(j * TAU / 24), .9, gold);
}
function body() {
  ell(0, 13, 15, 67, lin(-15, 0, 30, 0, dark, gold, dark), dark, 3);
  for (let i = 0; i < 9; i++) ell(0, 6 + i * 7, 15 - i, 7, down(i * 7, 13, '#ffe7ac', '#ae763c', '#493128'), dark, 1.6);
  gem(0, -42, 17, '#c17246');
  ell(0, -19, 19, 26, rad(-3, -27, 34, ivory, gold, '#634328'), dark, 3);
  star(0, -18, 6, 17, 6, dark, null, 1, PI / 2); gem(0, -18, 6, '#70dc98');
}
function feeler() {
  path('M0 0 C32 -61 81 -81 91 -65 Q104 -44 84 -40 Q72 -39 73 -52', null, dark, 4);
  path('M0 0 C32 -61 81 -81 91 -65 Q104 -44 84 -40 Q72 -39 73 -52', null, gold, 2);
  for (let i = 0; i < 17; i++) {
    const p = i / 21, q = 1 - p, x = p * (96 * q * q + 243 * q * p + 91 * p * p), y = -p * (183 * q * q + 243 * q * p + 65 * p * p);
    line(x - 2, y - 10, x + 4, y + 5, gold, 1.5);
  }
  dot(73, -52, 3, ivory, dark);
}

const look: Look = {
  scene: 'luna', name: 'Luna Silk', hint: 'A moonlit moth whose wings light up with the notes.', grain: 15,
  start(keep) {
    const fold = new Spring(245, 17), swell = new Spring(35, 10), bass = new Spring(215, 22);
    const motes: { x: number; y: number; dx: number; age: number; id: number }[] = [];
    return (v, m) => {
      const size = min(1.15, v.h / 334, v.w / 705), cy = 147 + v.top * .46, bank = min(367, v.w / size / 2 - 42);
      const loud = clamp(swell.to(.69 * m.mid + .62 * m.bass + .34 * m.treb, m.dt)), pulse = clamp(bass.to(m.bass, m.dt));
      if (m.hit) fold.v += 24 * max(m.bass, m.mid);
      const flap = clamp(fold.to(0, m.dt), -.1, 1), breathe = sin(m.t * 2.2);
      keep.still('garden', () => sky(v, cy, size, bank));
      at(450, cy, () => {
        for (const s of [-1, 1]) at(0, 0, () => {
          for (let x = bank; x < v.w / 2 / size + 50; x += 173) for (let j = 0; j < 3; j++) {
            const row = (x - bank) / 173;
            const a = j * 2 + row + sin(m.t * .47 + j) * .13, open = .55 + loud * .51 + .12 * m.band(.34 + j * .31);
            at(x + 24 * sin(j * 4 + row), -83 + 102 * j + sin(row * 2) * 42, () => {
              keep.piece('flower', -55, -55, 110, 110, blossom);
              dot(0, 0, 2 + 4 * pulse, ivory);
            }, a + open * .4, (j === 1 ? .74 : 1) * open / (1 + .42 * (row % 3)));
          }
          at(0, 4 * breathe - pulse * 6, () => {
            const wing = .81 + loud * .2 + .018 * breathe - flap * .15;
            const eye = (x: number, y: number, k: number) => at(x, y, () => {
              keep.piece('spot', -35, -27, 70, 54, spot);
              ell(2, 0, 5 + pulse * 14, 11 + pulse * 2, dark);
              dot(-3, -5, 3.8, '#fffde2');
            }, -.52, k);
            at(0, 0, () => {
              keep.piece('tail', 0, -42, 236, 188, () => silk(true));
              eye(91, 48, .9);
            }, .04 * sin(m.t * 2 - .5) - pulse * .048, wing + .055 * flap, .87 + loud * .075);
            at(0, 0, () => {
              keep.piece('wing', 0, -128, 285, 166, () => silk(false));
              for (let j = 0; j < 12; j++) {
                const u = j / 11, x = 236 - 100 * u - 77 * u * u, y = -93 + 192 * u - 79 * u * u;
                const note = clamp(m.band(.06 + .9 * u) * 1.65);
                at(12, 0, () => {
                  keep.piece('scale', -2, -16, 212, 32, () => scale(false));
                  faint(note, () => keep.piece('light', -2, -16, 212, 32, () => scale(true)));
                }, Math.atan2(y, x), Math.hypot(x, y) / 200 * (.73 + .27 * note), .7 + u * .13);
              }
              eye(147, -53, 1);
            }, .018 * breathe + .135 * flap - .02 * pulse, wing, .9 + loud * .1);
            at(6, -41, () => keep.piece('feeler', -6, -86, 110, 94, feeler), .07 * breathe - .07 * pulse);
            if (m.hit && m.on && max(m.bass, loud) > .13) for (let j = 0; j < 9; j++) {
              const id = m.beats * 19 + j + s * 5;
              motes.push({ x: s * (87 + 145 * hash(id)) * wing, y: -100 + hash(id + 57) * 161, dx: s * (38 + hash(id + 6) * 90), age: 0, id });
            }
          });
        }, 0, s, 1);
        at(0, 4 * breathe - pulse * 6, () => keep.piece('body', -23, -63, 46, 147, body), 0, 1 + .05 * pulse, 1 + .026 * breathe);
        for (let i = motes.length - 1; i >= 0; i--) {
          const p = motes[i], age = p.age += m.dt * .74;
          if (age >= 1) { motes.splice(i, 1); continue; }
          const x = p.x + age * p.dx, y = p.y - age * 86 + 12 * sin(age * 6 + p.id);
          faint(min(age * 7, 1 - age), () => at(x, y, () => {
            keep.piece('pollen', -15, -15, 30, 30, () => {
              dot(0, 0, 15, rad(0, 0, 15, '#fff69e', '#ffd77755', '#ffd77700')); star(0, 0, 4, 9, 2.4, '#ffffea');
            });
          }, age * 4, .43 + .77 * hash(p.id)));
        }
      }, 0, size);
      for (let i = 0; i < v.w / 21; i++) {
        const x = v.l + hash(i) * v.w + 8 * sin(m.t * .5 + i), y = 344 - (hash(i + 70) * v.h + (6 + 8 * hash(i + 30)) * m.t) % (v.h + 20);
        faint(.49 + .44 * sin(m.t * 1.3 + i), () => star(x, y, 4, 2.7 + m.treb * 7, 1, ivory));
      }
    };
  },
  frame() {
    box(4, 4, 64, 64, null, 18, dark, 6); box(4, 4, 64, 64, null, 18, gold, 2.6);
    box(7, 7, 58, 58, null, 15, '#fae2aa99'); gem(10, 10, 7, '#72c996');
  },
  panel() {
    box(2, 2, 68, 68, null, 15, '#e2b97988');
    path('M1 24 Q5 5 24 1 H1Z', gold); path('M5 24 Q6 6 24 5', null, gold);
    ell(7, 7, 2.6, 5, dark, null, 1, .78);
  },
  seek(b) {
    const x = b.at * b.w, h = b.h / 2, r = min(h * .18, 4.3), n = Math.ceil(b.w / 4);
    box(0, 0, b.w, b.h, '#082522'); box(0, 0, x, b.h, '#37634c88');
    for (let i = 0; i < n; i++) {
      const a = b.wave?.length ? b.wave[floor(i / n * b.wave.length)] : .36;
      const k = max(1, h * .95 * a);
      box(i * 4, h - k, 2.8, 2 * k, i * 4 < x ? '#ffd684' : '#608478', 1.2);
    }
    for (let i = 0; i * 22 < b.w + 22; i++) {
      const u = i * 22, y = h + h * .18 * sin(i * .32);
      line(u, y, u + 22, h + h * .18 * sin((i + 1) * .32), gold);
      dot(u, y, r, dark, gold, 1.2); dot(u, y, r * .56, u < x ? '#ffac9c' : '#55ac80');
    }
    if (b.hover >= 0) line(b.hover * b.w, 0, b.hover * b.w, b.h, ivory, 1.5);
    line(x, 0, x, b.h, '#ffb8ae', 3); gem(x, h, r * 1.9, '#ffac9c');
  },
  knob() {
    dot(0, 2, 29, '#0008'); dot(0, 0, 28, down(-28, 56, ivory, '#874826', gold), dark, 2);
    gem(0, 0, 22, '#64c59a'); line(0, -28, 0, -16, ivory, 3);
  },
};
export default look;
