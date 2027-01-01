import { abs, arc, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lin, line, max, min, path, PI, poly, rad, sin, Spring, sqrt, star, TAU, type Kept } from '../brush';
import type { Look, View } from '../look';

const ink = '#502018', amber = '#ffdc86', cream = '#fff7ce', red = '#a52914';
function blossom(x: number, y: number, r: number) {
  for (let i = 0; i < 5; i++) at(x, y, () => ell(0, -r * .56, .36 * r, .46 * r, '#dc371d', '#ffbe5a', .8), i * TAU / 5);
  dot(x, y, .29 * r, amber);
}
function lantern() {
  line(0, 42, 0, 86, red, 3);
  for (let i = -2; i <= 2; i++) line(i, 66, i * 2.4, 91, '#b72b10', 2);
  dot(0, 61, 5, amber, red, 2);
  ell(0, 0, 31, 50, lin(-31, 0, 62, 0, '#801a0d', '#f33412', '#ff8425', '#ed3311', '#851708'), red, 2);
  for (let i = -5; i <= 5; i++) ell(0, 8 * i, 31 * sqrt(1 - (i * .16) ** 2), 4, null, '#78170570', 1.2);
  for (const s of [-1, 1]) box(-13, s * 48 - 4, 26, 8, '#672516', 2, '#f6ac4d');
  dot(0, 0, 18, '#ffa337', '#ffe495', 2); blossom(0, 0, 15);
}
function kitchen(v: View, cy: number) {
  box(v.l, v.top, v.w, v.h, down(v.top, v.h, '#ffbc4b', '#ff9b35', '#a5280e'));
  const span = v.w + v.h;
  for (let i = 0; i < 30; i++) at(450, cy, () => poly([0, 0, span, 0, span, span * .106], '#fff59540'), i * TAU / 30);
  dot(450, cy, 420, rad(450, cy, 420, '#ffef9f', '#ffdb7344', '#ffc45800'));
  for (const s of [-1, 1]) at(450, cy, () => {
    for (let j = 0; j < v.w / 320; j++) for (const d of [0, 6]) at(310 + j * 168, 23 + 31 * sin(j * 7) + d, () =>
      path('M-6 18H146Q182 18 182 -6Q182 -26 162 -26Q144 -26 144 -11Q144 0 155 0H168M16 0H106A29 29 0 1 0 77 -29Q77 -18 92 -18H105', null, '#ffdb744a', 3));
  }, 0, s, 1);
}
function basket() {
  const wood = lin(-331, 0, 662, 0, '#983411', '#e99c38', '#ffda76', '#d88227', '#f9b447', '#943316');
  ell(0, 121, 362, 37, '#69160770');
  path('M-332 0V76C-332 162 332 162 332 76V0Z', wood, '#782f10', 3);
  for (let i = -15; i <= 15; i++) {
    const x = sin(i * .098) * 331, h = cos(i * .098), y = 68 * h;
    line(x, y, x, y + 66, '#84371088', 2); line(x + 2, y, x + 2, y + 66, '#ffec9b99', 1.6);
    for (let j = 0; j < 6; j++) {
      const X = x + h * 27 * hash(i * 12 + j);
      line(X, y + 5, X, y + 24 + hash(i + 10 * j) * 32, '#9a330e35', 1.5);
    }
  }
  for (const y of [15, 61]) {
    ell(0, y, 330, 69, null, '#843612', 14); ell(0, y, 330, 69, null, wood, 11);
    ell(0, y - 3, 330, 69, null, '#ffdb80', 1.5);
  }
  for (let i = -14; i <= 14; i++) {
    const x = sin(i * .098) * 331, h = cos(i * .098);
    for (let j = 0; j < 3; j++) {
      const y = 69 * h + 27 + j * 10;
      line(x + 3, y + 4, x + 30 * h, y - 4, '#85341488', 3); line(x + 3, y + 2, x + 30 * h, y - 6, '#ffe095', 2);
    }
  }
  ell(0, 0, 334, 72, wood, '#873413', 3);
  ell(0, 0, 319, 60, down(-60, 120, '#793011', '#c46820', '#ffdf7c'), '#ffe092', 4);
  for (let x = -300; x <= 300; x += 25) { const h = 56 * sqrt(1 - (x / 319) ** 2); line(x, -h, x, h, '#8b3b17', 5); }
}
function dough() {
  path('M-62 15Q-64 -10 -33 -33Q-27 -37 -24 -43Q-19 -51 -9 -48Q0 -55 10 -48Q21 -51 27 -40C41 -30 67 -7 61 19C55 53 -56 55 -62 15Z', rad(-12, -18, 84, '#fffef4', '#fff4cd', '#f0b872', '#b5622e'), '#773116', 2.6);
  for (let i = -2; i <= 2; i++) at(0, -39, () => path('M-4 -6Q-6 12 -1 22Q-3 9 3 -5', down(-6, 28, '#c07940', '#efb873', '#fff4cb00')), i * .49);
  path('M-46 -12Q-40 -23 -29 -25Q-34 -17 -46 -12', '#fffff3');
  for (const s of [-1, 1]) {
    const x = s * 34; ell(x, 16, 12, 8, '#ff9073');
    for (let k = -1; k <= 1; k++) line(x + k * 5 - 1, 18, x + k * 5 + 2, 14, '#de5241', 1.5);
  }
}
function face(i: number, t: number, note: number) {
  const blink = clamp(36 * abs(sin(t * (1 + i * .07) + i * 4.2 + 1)) - .65), gaze = 2.5 * Math.tanh(3 * sin(t * 1.7 + i));
  for (const s of [-1, 1]) at(s * 21, 0, () => {
    if (note > .74 || (i === 1 && note < .25)) path('M-7 4Q0 -8 7 4', null, ink, 3.8);
    else { ell(gaze, 1, 5, 1 + 6 * blink, ink); dot(gaze - 1.3, 1 - 2 * blink, 1.8 * blink, '#fff'); }
  });
  if (note < .08) path('M-7 10Q0 19 7 10', null, ink, 3);
  else {
    const w = 5 + 6 * note, h = 2 + 12 * note;
    ell(0, 12, w, h, '#4a1216'); ell(0, 12 + .5 * h, .67 * w, .36 * h, '#ff7361');
  }
}
const look: Look = {
  scene: 'dumpling', name: 'Dumpling Club', hint: 'Five little singers take turns jumping in a bamboo steamer.', grain: 13,
  start(keep: Kept) {
    const choir = [.12, .32, .055, .54, .79].map(u => ({ u, voice: new Spring(560, 40), jump: new Spring(165, 8) }));
    let steam = 0;
    return (v, m) => {
      const cy = 174 + v.top * .43, scale = min(1, v.w / 692), { t, dt } = m;
      keep.still('kitchen', () => kitchen(v, cy));
      for (const s of [-1, 1]) for (let i = 0; i * 65 + 231 < v.w / 2; i++) {
        const x = 450 + s * (275 + i * 65) * scale, y = v.top * .68 + 9 + 31 * (i % 3) + 4 * sin(t * 2 + i);
        line(x, v.top, x, y, ink, 3);
        at(x, y, () => {
          keep.piece('lantern', -35, -55, 70, 150, lantern);
          faint(.6 * m.band(hash(i + s * 10)), () => keep.piece('bulb', -60, -60, 120, 120, () => dot(0, 0, 60, rad(0, 0, 60, '#fffab6', '#ff862600'))));
        }, .09 * sin(t * 1.7 + i + s) + s * m.beat * .042);
      }
      steam += dt * (.32 + m.treb * .55);
      at(450, cy, () => {
        keep.piece('basket', -365, -76, 730, 237, basket);
        for (let i = 0; i < 6; i++) {
          const x = (i - 2.5) * 120, h = 98 + 82 * m.band(i / 6) + m.treb * 23 - v.top * .29;
          const p: number[] = [], q: number[] = [];
          for (let j = 0; j <= 22; j++) {
            const f = j / 22, X = x + 10 * sin(f * 9 - steam * 6 + i), y = 6 - f * h;
            p.push(X, y); q.push(X + 7, y);
            if (j % 2) faint((.21 + .22 * m.treb) * (1 - f), () => dot(X, y, 11 + f * 14, cream));
          }
          faint(.78, () => { poly(p, null, cream, 2.8); poly(q, null, cream, 1.4); });
        }
        for (const i of [0, 4, 1, 3, 2]) {
          const { u, voice, jump } = choir[i], x = (i - 2) * 122, y = 17 + i % 2 * 19 + (i === 2 ? 12 : 0);
          const b = clamp(voice.to(m.band(u) * 1.29 + (i === 2 ? m.voice * .25 : 0) - .07, dt));
          if (m.hit && m.beats % 5 === i) jump.v = 520 * (.35 + .65 * m.bass);
          const hop = jump.to(0, dt), lift = b * 38 + max(0, hop), z = i === 2 ? 1.29 : 1, stretch = b * .06 + .0026 * hop + .016 * sin(t * 3 + i);
          faint(.4 - lift * .003, () => ell(x, y, 61 * z - lift * .25, 12, '#6c230c'));
          at(x, y - 38 * z - lift, () => {
            keep.piece('bun', -66, -55, 132, 103, dough);
            face(i, t, b);
            for (const s of [-1, 1]) ell(s * (48 + hop * .34), 25 - hop * .85, 10, 6, '#ffefc3', '#883a17', 2, -s * hop * .035);
          }, .036 * sin(t * 2 + i) + .004 * hop * (i % 2 ? 1 : -1), z * (1 - stretch * .68), z * (1 + stretch));
        }
        for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
          const r = 5 + 3 * sin(t * 3 + j) + 10 * m.band(.64 + j * .1);
          star(s * (109 + j * 75), -141 + j * j * 12 + sin(t * 3 + j) * 6, 4, r, r * .28, cream);
        }
      }, 0, scale);
    };
  },
  seek({ w, h, at: progress, wave, hover }) {
    const x = w * progress, y = h / 2, n = Math.ceil(w / 4);
    box(0, 0, w, h, '#89180f'); box(0, 0, x, h, '#b32a13');
    for (let i = 0; i < n; i++) {
      const u = i / n, r = wave?.length ? 1 + .46 * h * wave[floor(u * wave.length)] : 1;
      box(u * w, y - r, 2.6, 2 * r, u < progress ? cream : '#f8b38185', 1);
    }
    if (hover >= 0) box(0, 0, hover * w, h, '#ffffff1c');
    for (const s of [-1, 1]) poly([0, y + s * .52 * y, w, y + s * .78 * y, w, y + s * .95 * y, 0, y + s * .6 * y], '#ffbf5a', '#7e230f', .7);
    at(x, y, () => { ell(0, 0, 16, 12, cream, ink, 2); dot(-6, -1, 2, ink); dot(6, -1, 2, ink); arc(0, 1, 3, 0, PI, ink, 1.6); }, 0, min(1, h / 27));
  },
  knob() { at(0, 2, () => { dough(); face(2, 1, .42); }, 0, .49); },
  frame() { box(4, 4, 64, 64, null, 19, '#fff9df', 7); box(4, 4, 64, 64, null, 19, '#ffc85b', 3); blossom(10, 10, 8); },
  panel() { box(3, 3, 66, 66, null, 13, '#ce421b', 1.4); blossom(7, 7, 6.5); },
};
export default look;
