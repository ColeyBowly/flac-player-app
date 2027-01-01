import { arc, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lin, line, min, path, PI, poly, rad, sin, Spring, sqrt, star, TAU, within, type Kept } from '../brush';
import type { Look, View } from '../look';

const black = '#0c0e11', orange = '#ff581d', white = '#fff4db', start = .76 * PI, sweep = 1.48 * PI;
const steel = (x: number, w: number) => lin(x, 0, w, 0, '#434449', '#babfc2', '#fffefa', '#aaacae', '#676663', '#a9a7a3', '#333439');
function bolt(x: number, y: number, r: number) {
  dot(x, y + 1, r + 1, '#09090b'); dot(x, y, r, down(y - r, r * 2, '#f9f7e9', '#6e6960', '#b7afa4'), black);
  line(x - r * .78, y + r * .51, x + r * .78, y - r * .51, black, r * .26);
}
function label(s: string, y: number, size: number, color = white, x = 0) {
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.font = 'bold ' + size + 'px Consolas, monospace'; g.fillText(s, x, y);
}
function grille(v: View) {
  box(v.l, v.top, v.w, v.h, down(v.top, v.h, '#23262b', '#131418', '#242528'));
  for (let j = 0; j <= v.h / 16 + 1; j++) for (let x = v.l - 9; x < v.r + 10; x += 18)
    star(x + j % 2 * 9, v.top + j * 16, 6, 10, 8.6, '#090a0b', '#323337', 1, PI / 2);
  for (const y of [v.top + 9, 307]) {
    box(v.l, y - 4, v.w, 24, black);
    for (let x = v.l - 20; x < v.r; x += 20) poly([x, y + 16, x + 8, y, x + 19, y, x + 11, y + 16], down(y, 16, '#aa3915', '#ff7224', '#ce3f0c'));
    for (const s of [-1, 1]) line(v.l, y + 8 + s * 12, v.r, y + 8 + s * 12, '#747477');
  }
}
function dial(oil: boolean) {
  dot(0, 6, 124, '#0009'); dot(0, 0, 120, down(-118, 236, '#f8fbfe', '#737579', '#151615', '#9e9d96', '#404040'), '#050504', 3);
  dot(0, 0, 111, rad(-24, -46, 144, '#262a30', '#191a1c', '#090a0c'), '#030302', 5);
  dot(0, 0, 102, null, '#635f5a'); arc(0, 0, 94, start + sweep * .74, start + sweep, '#f83f0f', 10);
  for (let i = 0; i <= 50; i++) {
    const a = start + sweep * i / 50;
    at(0, 0, () => line(i % 5 ? 87 : 80, 0, 98, 0, white, i % 5 ? 1.4 : 3.4), a);
    if (!(i % 5)) label(String(oil ? i * 2 : i / 5), 68 * sin(a), 18, white, 68 * cos(a));
  }
  label(oil ? 'OIL PSI' : 'RPM \u00d7 1000', 34, 12);
  box(-33, 49, 66, 29, '#0d0c0a', 4, '#454243');
  path('M-102 -14A104 104 0 0 1 96 -40Q27 -70 -102 -14', '#ffffff12');
  for (const x of [-82, 82]) for (const y of [-94, 94]) bolt(x, y, 6);
}
function manifold() {
  for (const sign of [-1, 1]) at(0, 0, () => {
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 74;
      box(x - 18, 104, 36, 148, steel(x - 18, 36), 4, black, 3);
      for (let y = 172; y < 223; y += 9) box(x - 22, y, 44, 7, steel(x - 22, 44), 2, black, 1.6);
    }
    box(-200, 222, 400, 42, down(222, 42, '#54565a', '#d6dadd', '#7b8084', '#36383b', '#6d6f70'), 16, black, 3);
    for (const x of [-182, -112, -37, 37, 112, 182]) {
      box(x - 7, 219, 14, 48, down(219, 48, '#494b4e', '#949596', '#26272b'), 3, black, 2);
      bolt(x, 243, 5);
    }
  }, 0, 1, sign);
}
function shiftLights() {
  box(-183, -14, 366, 28, down(-14, 28, '#62676c', '#1d1e20', '#444647'), 5, black, 3);
  box(-164, -10, 328, 20, '#090b0e', 4);
  for (const x of [-173, 173]) bolt(x, 0, 5);
  for (let i = 0; i < 20; i++) box(i * 16 - 158, -7, 12, 14, i < 14 ? '#463426' : '#431c14', 2);
}
function block() {
  box(-186, -121, 372, 242, steel(-186, 372), 6, black, 4);
  for (let i = -2; i <= 2; i++) at(i * 74, 0, () => {
    box(-37, -119, 74, 238, steel(-37, 74), 3, black, 2);
    box(-31, -114, 62, 225, down(-114, 225, '#3c190d', '#100f0f', '#17181c', '#07090b'), 4, black, 3);
    for (const x of [-32, 32]) line(x, -112, x, 114, '#fef5d399', 1.5);
    dot(0, 70, 34, steel(-34, 68), black, 2); dot(0, 70, 30, '#29282a', black, 2);
    for (const y of [-117, 116]) { box(-37, y - 5, 74, 10, down(y - 5, 10, '#bcbfc1', '#454647', '#1f2123'), 1, black, 2); bolt(0, y, 4); }
  });
}
function piston() {
  box(-30, -30, 60, 45, steel(-30, 60), 5, black, 2);
  for (const y of [-25, -20, -15]) { box(-30, y, 60, 3, '#252322'); line(-29, y + 3, 29, y + 3, '#ffffffb0'); }
  bolt(0, 1, 9);
}
function rod() {
  path('M-11 0H11L8 48L12 104H-12L-8 48Z', steel(-11, 22), '#09090a', 2);
  box(-4, 16, 8, 76, '#373838', 4, '#aaa');
  dot(0, 104, 12, steel(-12, 24), black, 2); bolt(0, 104, 7);
}
function fire() {
  box(-30, -96, 60, 96, down(-96, 96, '#ff460000', '#ff4200a8', '#ffba29'));
  path('M-29 0L-29 -34Q-17 -24 -20 -65L-8 -38Q3 -56 -4 -93Q13 -74 13 -35L23 -66L29 -21V0Z', down(-93, 93, '#ff5916', '#ffb31e', '#fff87b'));
  path('M-24 0L-20 -36L-12 -19L-1 -58L7 -18L17 -37L23 0Z', '#fff9af');
}

const look: Look = {
  scene: 'redline', name: 'Redline', hint: 'Five pistons turn with the beat. Bass drives the tachometer and higher notes drive the oil gauge.', grain: 16,
  start(keep: Kept) {
    let phase = 0, tempo = 2, last = -1, speed = 0;
    const needles = [new Spring(155, 13), new Spring(106, 11)];
    return (v, m) => {
      const { t, dt } = m, cy = 155 + v.top * .48, z = min(v.w / 885, 1 - v.top / 460);
      keep.still('grille', () => grille(v));
      // Correct the speed over the next stroke instead of snapping the crank to each beat.
      if (m.hit) {
        const gap = t - last;
        if (last >= 0 && gap > .22 && gap < 1.4) tempo += (1 / gap - tempo) * .45;
        last = t;
      }
      speed += ((m.on ? tempo : .08) - speed) * (1 - Math.exp(-dt * 5));
      phase += dt * TAU * speed * (1 - .26 * m.beat * sin(phase));
      const gauges = needles.map((needle, i) => {
        if (m.hit) needle.v += (i ? m.mid : m.bass) * 2;
        return clamp(needle.to(i ? m.mid + .3 * m.treb : m.bass + .18 * m.band(.1), dt));
      });
      at(450, cy, () => {
        if ((cy - v.top - 31) / z > 276) keep.piece('pipes', -205, -270, 410, 540, manifold);
        if ((cy - v.top - 31) / z > 163) {
          at(0, -146, () => {
            keep.piece('shift', -187, -17, 374, 34, shiftLights);
            for (let i = 0; i < 20; i++) faint(clamp(gauges[0] * 20 - i), () => {
              const x = i * 16 - 158; box(x, -7, 12, 14, i < 14 ? '#ff9a21' : '#ff3e1d', 2); box(x + 2, -4, 8, 4, '#fff2b9', 1);
            });
          });
        }
        if ((300 - cy) / z > 178) {
          keep.piece('intake', -209, 129, 418, 48, () => {
            box(-206, 132, 412, 42, down(132, 42, '#5b5e61', '#2f3136', '#161617'), 7, black, 3);
            for (const x of [-195, 195]) bolt(x, 153, 5);
            for (let x = -180; x < 180; x += 12) box(x, 138, 9, 29, '#090a0c', 3, '#6e6f70');
          });
          for (let i = 0; i < 30; i++) {
            const b = m.band(i / 30);
            faint(.84 * b, () => box(i * 12 - 179, 166 - 26 * b, 7, 26 * b, orange, 2));
          }
        }
        keep.piece('block', -190, -126, 380, 252, block);
        for (let i = 0; i < 5; i++) at((i - 2) * 74, 0, () => {
          const a = phase + i * TAU * .4, x = 26 * sin(a), y = 70 - 26 * cos(a), pin = y - sqrt(104 ** 2 - x * x), cap = pin - 30;
          const b = m.band(.04 + i * .205), burn = clamp(b * (.84 + .54 * cos(a - .86)) + m.beat * b * .32);
          at(0, 70, () => keep.piece('crank', -30, -30, 60, 60, () => {
            ell(0, 10, 26, 18, '#626466', black, 2); line(0, 0, 0, -26, '#717277', 15); bolt(0, 0, 8);
          }), a);
          at(0, pin, () => keep.piece('rod', -15, -2, 30, 121, rod), -Math.asin(x / 104));
          at(0, pin, () => keep.piece('piston', -32, -33, 64, 51, piston));
          if (b > .01) {
            const h = cap + 111;
            faint(b * .6, () => line(-29, cap + 1, 29, cap + 1, '#ffbd63', 3));
            within(-30, -111, 60, h, () => {
              faint(b * .89, () => box(-30, -111, 60, h, '#c83b06'));
              faint(burn * .65, () => {
                for (let j = 0; j < 3; j++) {
                  const X = (j - 1) * 16, drift = sin(t * 21 + j * 4) * 7;
                  poly([X, cap, X + drift, cap - h * .4, X - drift, cap - h * .72, X, -111], null, '#ffa139', 2);
                }
              });
              at(0, cap, () => keep.piece('fire', -30, -98, 60, 98, fire), 0, 1, h / 98 * (.16 + .82 * burn));
              for (let j = 0; j < 7; j++) {
                const f = (hash(j + i * 7) + t * 2.5) % 1, X = 43 * hash(j * 13 + i) - 22 + 4 * sin(t * 11 + j);
                faint(b * 1.5 * sin(PI * f), () => line(X, cap - f * h, X + 1.5, cap - f * h - 6, '#fff4a9', 2));
              }
            });
            faint(b * .62 + burn * .27, () => at(0, cap, () => keep.piece('heat', -54, -54, 108, 108, () => dot(0, 0, 54, rad(0, 0, 54, '#ff9a19', '#ff3e0040', '#ff390000')))), true);
          }
        });
        for (let i = 0; i < 2; i++) at(i ? 310 : -310, 0, () => {
          const u = gauges[i];
          keep.piece('dial' + i, -128, -126, 256, 260, () => dial(i === 1));
          faint(clamp((u - .66) * 3), () => keep.piece('warning', 35, -80, 83, 162, () => {
            arc(0, 0, 94, start + sweep * .74, start + sweep, '#ff561953', 24);
            arc(0, 0, 89, start + sweep * .74, start + sweep, '#ffb447', 3);
          }));
          label(String(floor(u * (i ? 100 : 9999))).padStart(i ? 3 : 4, '0'), 65, 22, '#ff742a');
          at(0, 0, () => { poly([-23, -6, 94, 0, -23, 6], orange); line(0, 0, 87, 0, '#fffaa7', 1.5); }, start + sweep * u);
          keep.piece('hub', -16, -16, 32, 32, () => bolt(0, 0, 13));
        });
      }, 0, z);
    };
  },
  seek({ w, h, at, hover, wave }) {
    const x = w * at, y = h / 2, n = Math.ceil(w / 4);
    box(0, 0, w, h, '#101215'); box(0, 0, x, h, '#422017');
    for (let i = 0; i < n; i++) {
      const u = i / n, r = wave?.length ? 1 + y * .94 * wave[floor(wave.length * u)] : 1.5;
      box(u * w, y - r, 2.7, r * 2, u < at ? '#ff8b46' : '#767779', 1);
    }
    for (let i = 0; i < w; i += 11) for (const s of [-1, 1]) box(i, y + s * y * .84 - 1, 6, 2, i < x ? '#ffb676' : '#a7a7a8');
    if (hover >= 0) box(0, 0, w * hover, h, '#ffffff1a');
    line(x, 0, x, h, orange, 3); poly([x - 7, 0, x, 8, x + 7, 0], orange); dot(x, y, min(8, h * .27), orange, black, 2);
  },
  knob() {
    star(0, 0, 26, 30, 26, down(-30, 60, '#fff', '#858383', '#ccc'), black, 2); dot(0, 0, 23, down(-23, 46, '#53565b', black), orange, 3);
    line(0, -26, 0, -13, '#ffefdb', 5); bolt(0, 0, 8);
  },
  frame() { box(4, 4, 64, 64, null, 6, '#181818', 8); box(4, 4, 64, 64, null, 6, '#73767a', 3); bolt(8, 8, 5); },
  panel() { box(1, 1, 70, 70, null, 4, '#797a7a', 1.4); line(3, 2, 36, 2, '#f66a2c', 3); bolt(8, 8, 4); poly([15, 4, 17, 0, 21, 0, 19, 4], black); },
};
export default look;
