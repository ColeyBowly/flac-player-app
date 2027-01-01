import { abs, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lin, line, max, min, path, PI, poly, rad, rand, seed, sin, Spring, TAU } from '../brush';
import type { Look } from '../look';

const ink = '#101013', paper = '#eeeadd', acid = '#e8f544';
const tear = (x: number, s: number) => 70 + 9 * sin(.018 * x + s) + 6 * cos(.04 * x) + 16 * cos(.009 * x + s * .6);
// Rows of type, a few heavy redactions and the sorter's ink marks.
function print(half: number, end: number, s: number) {
  for (let col = -Math.ceil(half / 173); col * 173 < half; col++) {
    const x = col * 173 + 3;
    line(x, 0, x, end, '#3a3530', 1.3);
    for (let y = 14; y < end; y += 6) {
      let u = 0;
      while (u < 150) {
        const w = min(156 - u, 5 + rand() * 26);
        box(x + 6 + u, y, w, 2.7 + rand(), rand() > .4 ? '#34332fe0' : '#56544fbb'); u += w + 2.5;
      }
    }
    for (let y = 46; y < end; y += 143) at(x + 5, y + rand() * 58, () => {
      box(0, 0, 116 + rand() * 46, 12 + rand() * 9, ink);
      for (let i = 0; i < 40; i++) line(rand() * 121, -1, rand() * 120, 1, '#14131399', .8);
    }, rand() * .13 - .065);
    if (col % 3 === s) at(x + 51, 117, () => {
      box(-3, -3, 98, 37, paper);
      for (let i = 0; i < 29; i++) box(i * 3.1, 0, .5 + rand() * 2.4, i % 7 ? 27 : 31, ink);
    }, -.13);
    if (col % 3 === -2 * s) at(x + 85, 108, () => {
      dot(0, 0, 30, '#e0dac8ef', ink, 3); dot(0, 0, 24, null, ink, 1.6);
      path('M-55 -8 Q-29 -18 -4 -8 T48 -8 M-55 0 Q-29 -10 -4 0 T48 0 M-55 8 Q-29 -2 -4 8 T48 8', null, ink, 3);
    }, -.36);
  }
}
function sheet(half: number, end: number, s: number) {
  seed(s + 33);
  const edge = (shift: number, fuzz: number) => {
    const p = [-half, end];
    for (let i = -half; i < half + 3; i += 2.5) p.push(i, tear(i, s) + shift + 3 * sin(i * .24) + rand() * fuzz);
    p.push(half, end); return p;
  };
  poly(edge(-17, 14), '#4b4843', ink, 3); poly(edge(-11, 14), '#bfb8a9');
  poly(edge(-6, 17), '#fffdf1'); g.save(); g.clip();
  for (let i = 0; i < half; i++) {
    const x = rand() * half * 2 - half, y = tear(x, s);
    line(x, y + 18, x + rand() * 12 - 6, y - 12, '#6f625574', .9);
  }
  poly(edge(6, 16), paper); g.clip(); print(half, end, s);
  for (let x = -half; x < half; x += 183) {
    box(x, 0, 95, end, lin(x, 0, 95, 0, '#44382d00', '#53433244', '#fffef38f', '#fffef300'));
    line(x + 47, 0, x + 47, end, '#fffcef80', 1.6);
  }
  g.restore();
  for (let i = 0; i < half / 3; i++) {
    const x = rand() * 2 * half - half, y = tear(x, s) + rand() * 26 - 9;
    dot(x, y, rand() * 3.4, ink);
    if (i % 12 === 0) line(x, y - 16, x + 4, y + 24 + rand() * 19, ink, 2);
  }
}
function tooth() {
  seed(3);
  const shape = 'M-14 4 Q-14 -12 9 -5 Q15 -3 13 10 Q11 25 1 75Z';
  path(shape, down(-7, 80, '#6b6358', '#ccc3ac', paper, '#fffef0'), ink, 1.9);
  path('M-12 5 Q-6 -1 -3 19 L1 66Z', '#4a403933');
  path('M10 9 Q10 25 2 61 L7 12Z', '#fffef1bd');
  for (let i = 0; i < 50; i++) dot((rand() - .5) * 17, rand() * 19, .4 + rand() * .5, '#31282144');
}
function scrap() {
  poly([-23, 0, -17, -6, -10, -3, -5, -7, 18, -6, 23, 4, 4, 7, 2, 4, -17, 6], lin(-20, 0, 40, 0, '#dcd6c4', '#fffdee', '#998c78', paper), ink);
  for (let i = 0; i < 3; i++) line(-12 + i, i * 3 - 3, 15 - i, i * 3 - 3, ink, 1.6);
}

const oval = 'M-193 0 Q-20 -175 193 0 Q29 180 -193 0Z';
function white() {
  box(-200, -103, 400, 206, down(-102, 201, '#3f3831', '#ebddc2', '#fffef0', '#efe4cb', '#64523b'));
  seed(95);
  for (const s of [-1, 1]) at(0, 0, () => {
    for (let i = 0; i < 37; i++) {
      const y = rand() * 148 - 74, x = 100 + rand() * 42, bend = rand() * 22 - 11;
      poly([199, y, 152, y + bend, x, y - bend, x - 24, y + 2], null, '#7d483265', .4 + rand());
      if (!(i % 2)) line(x, y - bend, x + 20, y - bend * 2, '#64472d77', .8);
    }
  }, 0, s, 1);
  for (let i = 0; i < 2400; i++) dot(rand() * 387 - 194, rand() * 182 - 91, rand(), '#74665833');
}
function iris() {
  seed(374);
  dot(0, 0, 89, ink);
  dot(0, 0, 82, rad(0, 0, 83, ink, '#99a420', acid, '#dce42d', '#919916'));
  for (let i = 0; i < 438; i++) at(0, 0, () => {
    line(16 + rand() * 22, 0, 56 + rand() * 25, rand() * 5, i % 9 ? '#12121098' : '#ffffb994', rand() * 1.7);
    dot(rand() * 44 + 31, 0, .4 + rand(), '#18171488');
  }, i * TAU / 438);
  dot(0, 0, 80, null, '#342e2255', 3);
}
function lid() {
  box(-202, -225, 404, 220, down(-190, 185, '#afa797', paper, '#af9f8c', '#41392e'));
  seed(41);
  for (let y = -200; y < -20; y += 7) for (let x = -198; x < 193; x += 37) box(x, y, 17 + rand() * 18, 4, '#25221fe0');
  const p = [-202, -25];
  for (let x = -202; x <= 202; x += 4) p.push(x, rand() * 7 - 6);
  p.push(202, -25); poly(p, paper, ink, 3);
  box(-204, -30, 408, 16, ink);
}

const look: Look = {
  scene: 'letter', name: 'Dead Letter', hint: 'An eye in ripped newsprint, with a tooth for every note.', grain: 29,
  start(keep) {
    const jaw = new Spring(60, 12), snap = new Spring(390, 20), stare = new Spring(125, 18), gaze = new Spring(84, 13), pupil = new Spring(315, 23);
    const teeth = new Map<number, Spring>();
    const scraps: { x: number; y: number; s: number; id: number; age: number }[] = [];
    return (v, m) => {
      const size = min(1.43, v.h / 334, v.w / 614), half = v.w / (2 * size) + 18, end = v.h / size * .5 + 123;
      const loud = clamp(jaw.to(.68 * m.mid + .63 * m.bass + .3 * m.treb, m.dt));
      if (m.hit) snap.v += 31 * max(m.bass, loud);
      const bite = clamp(snap.to(0, m.dt), -.15, 1), gap = 4 + 39 * loud - bite * 35 + 2 * sin(m.t * 1.8);
      const look = gaze.to((hash(floor(m.t / 1.7)) - .5) * 104 + 19 * (m.right - m.left) + 7 * sin(m.t * 2.27), m.dt);
      const open = .81 + .32 * stare.to(m.mid, m.dt), radius = 17 + 44 * clamp(pupil.to(m.bass, m.dt));
      const blink = clamp(1.17 - abs((m.t + .77) % 4.73 - .16) / .14);
      keep.still('pit', () => box(v.l, v.top, v.w, v.h, ink));
      at(450, 146 + v.top * .48, () => {
        for (const s of [-1, 1]) {
          at(0, gap * s, () => {
            keep.piece('sheet' + s, -half, 0, half * 2, end, () => sheet(half, end, s));
            // Read the spectrum in opposite directions so both low and high notes reach the sides.
            const n = Math.ceil(half / 27);
            for (let j = -n; j <= n; j++) {
              const x = j * 27 + s * 6, y = tear(x, s) + 3, u = (j + n) / (2 * n), id = j * 5 + s;
              if (!teeth.has(id)) teeth.set(id, new Spring(1050, 46));
              const level = teeth.get(id)!.to(clamp((m.band(s > 0 ? u : 1 - u) - .22) * 1.55), m.dt);
              const h = 18 + hash(id) * 7 + level * 78;
              at(x, y, () => keep.piece('tooth', -17, -12, 34, 91, tooth), (hash(id + 9) - .5) * .46, 1, -h / 75);
            }
            if (m.hit && loud > .15) for (let j = 0; j < 4; j++) {
              const id = m.beats * 11 + j + 4 * s, x = (hash(id) - .5) * 2 * half;
              scraps.push({ x, y: s * (tear(x, s) + gap), s, id, age: 0 });
            }
          }, 0, 1, s);
        }
        for (let i = scraps.length - 1; i >= 0; i--) {
          const p = scraps[i], age = p.age += m.dt;
          if (age > 1) { scraps.splice(i, 1); continue; }
          const k = .34 + hash(p.id + 6) * .52;
          faint(min(age * 13, (1 - age) * 1.6), () => at(p.x + 110 * age * sin(p.id), p.y - 82 * p.s * sin(age * PI) + age * age * 59, () => {
            keep.piece('scrap', -26, -10, 52, 20, scrap);
          }, p.id + age * 6, k, k * cos(p.id + age * 11)));
        }
        at(0, 2 * sin(m.t * 1.65), () => {
          path(oval, ink, ink, 20);
          g.save(); g.clip(new Path2D(oval)); g.scale(1, 1 / open);
          keep.piece('white', -200, -103, 400, 206, white);
          at(look, 6 * sin(m.t * 2.3) - 5 * bite, () => {
            keep.piece('iris', -91, -91, 182, 182, iris); dot(0, 0, radius, ink);
            ell(-26 - look * .18, -32, 22, 10, '#fffef1', null, 1, -.55);
            dot(-48 - look * .18, -15, 5, '#fffef1');
          });
          keep.piece('shade', -200, -106, 400, 212, () => {
            box(-200, -106, 400, 212, down(-106, 212, '#150e09cc', '#27171100', '#27171100', '#27171100', '#190e0788'));
          });
          if (blink) at(0, (blink * 201 - 103) * open, () => keep.piece('lid', -204, -225, 408, 232, lid));
          g.restore(); path(oval, null, ink, 6);
        }, -.074 + .022 * sin(m.t) + bite * .03, 1, open);
      }, 0, size);
      keep.still('scratches', () => {
        seed(6);
        for (let i = 0; i < v.w / 45; i++) {
          const x = v.l + rand() * v.w, y = v.top + rand() * v.h;
          line(x, y - 64, x + rand() * 3, y + rand() * 114, '#fffde92e', rand() * 1.8);
        }
      });
    };
  },
  frame() {
    box(4, 4, 64, 64, null, 0, ink, 7); box(4, 4, 64, 64, null, 0, paper, 2.4);
    poly([7, 7, 23, 7, 7, 23], ink); line(8, 14, 14, 8, acid, 2);
  },
  panel() {
    box(2, 2, 68, 68, null, 0, ink, 2);
    for (let i = 0; i < 3; i++) box(6 + 5 * i, 5, i + 1, 7, ink);
    box(26, 1, 4, 2, paper); box(1, 26, 2, 4, paper);
  },
  seek(b) {
    const x = b.at * b.w, h = b.h / 2, n = Math.ceil(b.w / 4), r = min(7.5, h * .44);
    box(0, 0, b.w, b.h, ink); box(0, 0, x, b.h, '#d2ee2b12');
    for (let i = 0; i < n; i++) {
      const a = b.wave?.length ? b.wave[floor(i / n * b.wave.length)] : .57;
      const d = max(1, (h - 3) * a); box(i * 4, h - d, 3, 2 * d, i * 4 < x ? acid : '#a5a397');
    }
    for (let i = 4; i < b.w; i += 11) for (const s of [-1, 1]) box(i, h + s * h * .84 - h * .07, 6, h * .14, '#fffde878');
    if (b.hover >= 0) line(b.hover * b.w, 0, b.hover * b.w, b.h, paper, 1.5);
    line(x, 0, x, b.h, acid, 3); poly([x - r, 0, x + r, 0, x, r], acid); dot(x, h, r, acid, ink, 2);
  },
  knob() {
    dot(0, 2, 29, '#0006'); dot(0, 0, 27, paper, ink, 4); dot(4, -6, 16, ink);
    dot(-1, -12, 4.7, '#fffef2'); dot(6, -9, 1.7, '#fffef2');
  },
};
export default look;
