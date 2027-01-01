// Plates and pivots are authored together in art/venues.py, in 1280 x 720 space.
export type RGB = [number, number, number];
export interface VenueMoment {
  t: number; dt: number; beat: number; count: number; energy: number;
  solo: number; mood: number; calm: boolean; low: boolean;
}
type G = CanvasRenderingContext2D;
export interface Venue {
  key: RGB; rim: RGB;
  crowd: { body: [RGB, RGB, RGB]; rim: RGB };
  get ready(): boolean;
  back(g: G, m: VenueMoment): void;
  front(g: G, m: VenueMoment): void;
  fan?(g: G, x: number, y: number, size: number, i: number, m: VenueMoment): void;
}

import { hall, screens } from './painted/hall';
import { painted, rgb2hex } from './theme';
// Vite includes URLs in the bundle. Only the selected image is fetched.
const plates = import.meta.glob<string>('./scenes/venues/*.webp', { eager: true, query: '?url', import: 'default' });
const cache = new Map<string, Venue>();
const colors: Record<string, [string, string, string]> = {
  machine: ['#ff9481', '#ff4432', 'visor'], tabby: ['#ffce84', '#ff8037', 'ears'],
  space: ['#94d5ff', '#ffa15c', 'space'], dash: ['#a8ef77', '#d9ff38', 'phones'],
  startup: ['#8cbcff', '#5bffcf', 'phones'], aquarium: ['#6eeaff', '#ff9553', 'snorkel'],
  arcade: ['#ff6cc3', '#4cefff', 'glasses'], helmet: ['#ffcd66', '#ff563e', 'visor'],
  haunted: ['#a7edc4', '#ff695b', 'witch'], lava: ['#ffb458', '#ff5b32', 'glasses'],
  cassette: ['#ffbd64', '#55f5dc', 'phones'], pinball: ['#ffe14f', '#ff4552', 'glasses'],
  submarine: ['#56ffd3', '#ffc251', 'snorkel'], jukebox: ['#ff76ba', '#6cffda', 'witch'],
  neon: ['#4ae6ff', '#ff4998', 'phones'], wizard: ['#d29aff', '#ffb648', 'witch'],
  requiem: ['#f0b75e', '#ff5a5a', 'witch'], dumpling: ['#ffc860', '#ff6a3c', 'ears'],
  summit: ['#ffc98a', '#ff7a4a', 'snorkel'], redline: ['#ff8a3a', '#d8e0e6', 'visor'],
  luna: ['#a8e6a0', '#ffb0a6', 'ears'], letter: ['#e8f544', '#f2f0e4', 'glasses'],
  feather: ['#ffd44a', '#ff5fa0', 'glasses'], bluehour: ['#9cc8ff', '#f3cb85', 'phones'],
  kaiju: ['#5ff0dc', '#ff5d7e', 'visor'], whale: ['#aab8ff', '#ff9cec', 'phones'],
  ronin: ['#ff5a45', '#f6ead6', 'glasses'], koi: ['#ffc97a', '#4fe0d0', 'snorkel'],
  express: ['#8dffb4', '#ff8a3d', 'witch'], bones: ['#ffb84d', '#ff5fb0', 'ears'],
};

const { PI, sin, cos } = Math, tau = 2 * PI;
function rgb(c: string): RGB {
  const n = parseInt(c.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
function tint(c: RGB, k: number): RGB { return [4 + (k * c[0] | 0), 3 + (k * c[1] | 0), 10 + (k * c[2] | 0)]; }
function oval(g: G, x: number, y: number, w: number, h = w) {
  g.beginPath(); g.ellipse(x, y, w, h, 0, 0, tau); g.fill();
}
function sprite(w: number, h: number, draw: (g: G) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h; draw(c.getContext('2d')!);
  return c;
}
function halo(color: string) {
  return sprite(96, 96, g => {
    const a = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    a.addColorStop(0, color); a.addColorStop(.29, color + '91'); a.addColorStop(1, color + '00');
    g.fillStyle = a; g.fillRect(0, 0, 96, 96);
  });
}
function beam(color: string) {
  return sprite(112, 240, g => {
    // A penumbra keeps the edge smooth when the wash is enlarged.
    const c = rgb(color), image = g.createImageData(112, 240);
    for (let y = 0; y < 240; y++) for (let x = 0; x < 112; x++) {
      const u = Math.abs(x - 55.5) / (12 + y * .18), i = (y * 112 + x) * 4;
      image.data[i] = c[0]; image.data[i + 1] = c[1]; image.data[i + 2] = c[2];
      image.data[i + 3] = 157 * (1 - y / 240) ** 1.56 * Math.max(0, 1 - u * u) ** 2;
    }
    g.putImageData(image, 0, 0);
  });
}
type Sprite = HTMLCanvasElement;
function glow(g: G, c: Sprite, x: number, y: number, r: number, a: number, h = r) {
  g.globalAlpha = a; g.drawImage(c, x - r, y - h, 2 * r, 2 * h);
}
function ray(g: G, c: Sprite, x: number, y: number, w: number, dx: number, a: number) {
  g.save(); g.globalAlpha = a; g.transform(1, 0, dx / 500, 1, x, y); g.drawImage(c, -w / 2, 0, w, 540 - y); g.restore();
}

// Cache the pieces with fine edges or gradients, including one tile of phosphor noise.
function prop(scene: string, key: string, rim: string) {
  switch (scene) {
    case 'cassette': return sprite(146, 146, g => {
      g.translate(73, 73);
      for (let i = 0; i < 6; i++) {
        g.rotate(PI / 3); g.fillStyle = '#c69b63'; g.fillRect(30, -11, 38, 22);
        g.fillStyle = '#ffe1ac'; g.fillRect(31, -11, 36, 4);
        g.fillStyle = '#625346'; g.fillRect(14, -6, 12, 12);
      }
      g.lineWidth = 4; g.strokeStyle = '#9c7e61';
      for (const r of [27, 67]) { g.beginPath(); g.arc(0, 0, r, 0, tau); g.stroke(); }
    });
    case 'haunted': return sprite(192, 160, g => {
      for (let i = 0; i < 2800; i++) {
        g.fillStyle = i % 3 ? '#8ec9b0' : '#d6eee0'; g.globalAlpha = .4 + .4 * sin(i * 4.3);
        g.fillRect(i * 83 % 192, (i * 1.89 | 0) % 160, 1 + i % 8, 1);
      }
    });
    case 'submarine': return sprite(192, 192, g => {
      const a = g.createConicGradient(0, 96, 96);
      a.addColorStop(0, '#5effbd00'); a.addColorStop(.76, '#5effbd00'); a.addColorStop(1, '#5effbdae');
      g.fillStyle = a; oval(g, 96, 96, 95); g.fillStyle = key; g.fillRect(96, 95, 95, 2);
    });
    case 'neon': return sprite(306, 39, g => {
      g.fillStyle = '#2b1b4e'; g.beginPath(); g.roundRect(0, 0, 306, 39, 11); g.fill();
      g.fillStyle = rim; g.fillRect(6, 2, 294, 3); g.fillRect(4, 28, 298, 2);
      for (let i = 0; i < 13; i++) {
        g.fillStyle = i % 3 ? key : '#ffe68a'; g.fillRect(9 + i * 22, 9, 17, 12);
        g.fillStyle = '#150f37'; g.fillRect(10 + i * 22, 32, 12, 7);
      }
      g.fillStyle = key; g.fillRect(297, 20, 8, 5);
    });
    case 'lava': return sprite(72, 72, g => {
      const a = g.createRadialGradient(23, 18, 3, 36, 36, 36);
      a.addColorStop(0, '#ffce57'); a.addColorStop(.64, '#ff6924'); a.addColorStop(1, '#ff391b');
      g.fillStyle = a; oval(g, 36, 36, 36);
    });
    case 'aquarium': return sprite(74, 40, g => {
      g.fillStyle = '#ff8538'; oval(g, 41, 20, 26, 14);
      g.beginPath(); g.moveTo(24, 20); g.lineTo(2, 5); g.lineTo(2, 35); g.fill();
      g.fillStyle = '#ffe0ad'; oval(g, 47, 20, 4, 14); oval(g, 28, 20, 3, 12);
      g.fillStyle = '#45121a'; oval(g, 58, 17, 2.6);
    });
    case 'wizard': return sprite(60, 90, g => {
      g.fillStyle = '#dfad78'; g.fillRect(24, 43, 12, 39);
      g.fillStyle = '#fff3c3'; g.fillRect(25, 43, 4, 35); oval(g, 30, 33, 4, 9);
      glow(g, halo(rim), 30, 33, 30, .86);
    });
    case 'arcade': return sprite(90, 78, g => {
      // A little pixel bat for the cabinet displays.
      const rows = ['1000100010001','1101111111011','1111111111111','0110111110110','0110011100110','0011111111100','0001010101000'];
      for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
        if (rows[j][i] === '1') { g.fillStyle = j < 4 ? key : rim; g.fillRect(6 + i * 6, 18 + j * 6, 6, 6); }
      }
    });
    default: return null;
  }
}

// The lights behind the band never meter the audio. All movement can be
// reconstructed from chart time, even after a seek or a dropped frame.
function build(scene: string, url?: string): Venue {
  const [main, edge, hat] = colors[scene], key = rgb(main), rim = rgb(edge);
  const own = !url, plate = own ? hall(scene, main, edge, rgb2hex(tint(key, .11))) : new Image(), live = own && screens(scene);
  if (plate instanceof Image) plate.src = url!;
  const ready = () => !(plate instanceof Image) || plate.complete && plate.naturalWidth > 0;
  const warm = halo(main), cool = halo(edge), shaft = beam(main), solo = beam('#ffedcb');
  const piece = prop(scene, main, edge);
  // Cones, ambient dimming and floor reflections are soft. Rasterize them
  // together at quarter resolution, including on software Canvas2D.
  const wash = document.createElement('canvas');
  wash.width = 320; wash.height = 135;
  const lamps = wash.getContext('2d')!;
  lamps.scale(.25, .25); lamps.imageSmoothingEnabled = false;
  const loading = sprite(1, 128, g => {
    const a = g.createLinearGradient(0, 0, 0, 128);
    a.addColorStop(0, '#050610'); a.addColorStop(.64, '#1b192b'); a.addColorStop(1, '#080713');
    g.fillStyle = a; g.fillRect(0, 0, 1, 128);
  });

  function show(g: G, t: number, hit: number, count: number, e: number, low: boolean) {
    if (live) { g.imageSmoothingEnabled = true; live(g, t, hit, count, e); return; }
    if (scene === 'neon') {
      const x = (t * 294 + 235) % 3970 - 640;
      if (x < 1920) {
        g.globalAlpha = .91;
        g.drawImage(piece!, x - 310, 266); g.drawImage(piece!, x, 266);
        glow(lamps, warm, x + 304, 288, 65, .8);
      }
      glow(lamps, cool, 330, 135, 205, .25 + hit * .12);
      glow(lamps, warm, 970, 165, 107, .19 + hit * .38);
      return;
    }
    for (let side = -1; side <= 1; side += 2) {
      const x = 640 + side * 320, pulse = hit * ((count & 1 ? 1 : -1) === side ? 1 : .41);
      g.globalAlpha = 1;
      switch (scene) {
        case 'machine':
          for (let d = -1; d <= 1; d += 2) glow(lamps, cool, 640 + side * 330 + 24 * d, 180, 42, .32 + pulse * .64, 20);
          for (let i = 0; i < 4; i++) {
            const a = t * .64 + i * PI / 2;
            glow(lamps, cool, 640 + side * 330 + 90 * cos(a), 180 + 90 * sin(a), 31, .54);
          }
          break;
        case 'dash':
          glow(lamps, warm, x - side * 10, 170, 157, .14 + .3 * pulse);
          g.strokeStyle = main; g.lineWidth = 4;
          for (let i = 0; i < 4; i++) {
            const a = i * PI / 2 + side * t * .65;
            g.globalAlpha = .67;
            g.beginPath(); g.arc(x - side * 10, 170, 99, a, a + .54); g.stroke();
          }
          break;
        case 'tabby': {
          // A red dot teases the cat. The cushions themselves stay put.
          const dx = 68 * sin(t * 1.75) + 19 * sin(t * 3);
          const y = 350 + 27 * cos(t * 2.8 + side);
          glow(lamps, cool, x + dx, y, 24, .84);
          g.fillStyle = '#ffddd1'; oval(g, x + dx, y, 3.4);
          glow(lamps, warm, 640 + side * 490, 75, 129, .31 + .36 * pulse);
          break;
        }
        case 'space':
          if (side < 0) {
            // Clouds follow chords of latitude. Stop at the silhouette.
            g.save(); g.translate(320, 170); g.rotate(-.29);
            g.fillStyle = edge; g.globalAlpha = .35;
            for (let i = 0; i < 10; i++) {
              const y = i * 18 - 84, a = (t * .14 + i * 1.9) % PI;
              oval(g, -cos(a) * Math.sqrt(11000 - y * y), y, 17 * sin(a), 2.2);
            }
            g.restore();
          } else glow(lamps, warm, 940, 163, 102, .33 + .54 * pulse);
          if (!low) for (let i = 0; i < 8; i++)
            glow(lamps, warm, 640 + side * (145 + i * 89 % 455), 17 + i * 113 % 270, 11, .42 + .4 * sin(i * 3.4 + t));
          break;
        case 'startup':
          glow(lamps, cool, x - side * 10, 158, 145, .26 + .27 * pulse);
          glow(lamps, warm, x, 357, 335, .29, 95);
          g.strokeStyle = edge;
          for (let j = 0; j < 7; j++) {
            const k = (t * .085 + j * .37) % 1, r = 3 + j * 1.6;
            g.globalAlpha = .7 * sin(k * PI); g.lineWidth = 1.5;
            g.strokeRect(640 + side * (165 + j * 143 % 405), 380 - k * 379, r, r);
          }
          break;
        case 'aquarium':
          if (!low) ray(lamps, shaft, x, 0, 295, -side * 173 + sin(t * .32) * 73, .65);
          for (let i = 0; i < (low ? 2 : 4); i++) {
            const a = i * 4.3 + side * t;
            const dx = (t * 62 + 263 + i * 83 + side * 63) % 1420;
            const y = 127 + 32 * i + side * 12 + 12 * sin(a);
            g.save(); g.translate(side > 0 ? dx - 70 : 1350 - dx, y);
            g.scale(side * (.76 + .11 * sin(3 * a)), .73);
            g.globalAlpha = .86; g.drawImage(piece!, -37, -20); g.restore();
          }
          break;
        case 'arcade': {
          const cx = x - side * 20;
          glow(lamps, warm, cx, 180, 117, .15 + pulse * .26);
          g.globalAlpha = .9;
          g.drawImage(piece!, cx - 45 + 46 * sin(t * 1.5 + side), 134 + 19 * sin(4 * t));
          g.fillStyle = edge;
          for (let i = 0; i < 9; i++) {
            const h = 5 + (1 + cos(t * 4.2 + i * 13)) * 7 + 10 * hit;
            g.fillRect(cx - 82 + i * 19, 250 - h, 12, h);
          }
          break;
        }
        case 'helmet':
          for (let i = 0; i < 9; i++) {
            const y = 332 - i * 28;
            glow(lamps, warm, 640 + 330 * side, y, 179 - i * 17, .15 + .61 * Math.max(0, cos(t * 4 - i)) * hit, 16);
          }
          glow(lamps, warm, 640 + 330 * side, 220, 92, .22 + pulse * .56, 28);
          break;
        case 'haunted': {
          const cx = x - side * 20;
          g.save(); g.beginPath(); g.roundRect(cx - 102, 99, 204, 162, 14); g.clip();
          const shift = Math.floor(t * 14) * 73 % 160;
          g.globalAlpha = .24 + (count % 4 === 0 ? pulse * .49 : 0);
          g.drawImage(piece!, cx - 102, 99 + shift, 204, 160); g.drawImage(piece!, cx - 102, shift - 61, 204, 160);
          g.globalAlpha = .63; g.fillStyle = '#051011'; oval(g, cx, 187, 44, 56); oval(g, cx, 269, 68, 44);
          g.fillStyle = main; g.globalAlpha = .87;
          for (let d = -1; d <= 1; d += 2) oval(g, cx + d * 17 + 6 * sin(t), 173, 5, 8);
          g.globalAlpha = .15; g.fillRect(cx - 102, 99 + t * 86 % 162, 205, 5);
          g.restore();
          break;
        }
        case 'lava':
          glow(lamps, cool, x, 173, 104, .55, 149);
          for (let i = 0; i < 6; i++) {
            const a = t * .59 + i * 2.39 + side, k = .5 + .5 * sin(a);
            const r = 13 + 13 * (.5 + .5 * cos(1.36 * a));
            g.globalAlpha = .93;
            g.drawImage(piece!, x + (18 + 32 * k) * sin(a * 1.5) - r, 97 + 105 * k - r, 2 * r, 2.25 * r);
          }
          break;
        case 'cassette':
          g.save(); g.translate(x, 180); g.rotate(t * 1.12); g.drawImage(piece!, -73, -73); g.restore();
          g.save(); g.translate(640 + side * 370, 438); g.rotate(-.64 + e * .54 + .73 * hit);
          g.fillStyle = '#452220'; g.fillRect(-2, -129, 4, 107); g.restore();
          break;
        case 'pinball':
          glow(lamps, warm, x, 180, 141, .22 + .55 * pulse);
          glow(lamps, cool, 640 + side * 510, 60, 73, .13 + .66 * (hit - pulse));
          break;
        case 'submarine':
          if (side < 0) {
            g.save(); g.translate(x, 180); g.rotate(t * 1.55); g.drawImage(piece!, -96, -96); g.restore();
            g.fillStyle = main;
            for (let i = 0; i < 4; i++) {
              const a = i * 2.12, r = 41 + i * 10;
              g.globalAlpha = .15 + .8 * (1 - ((t * 1.55 - a + tau * 2) % tau) / tau) ** 4;
              oval(g, x + r * cos(a), 180 + r * sin(a), 4);
            }
          } else {
            for (let i = 0; i < 7; i++) {
              const k = (i * .36 + t * .23) % 1;
              glow(lamps, warm, 920 + i * 12, 249 - k * 132, 6, .84 * sin(k * PI));
            }
          }
          break;
        case 'jukebox':
        case 'wizard': {
          const magic = scene === 'wizard', cx = magic ? x - 10 * side : x, cy = magic ? 180 : 190;
          glow(lamps, warm, cx, cy, 139, .29 + .38 * pulse);
          for (let i = 0; i < 6; i++) {
            const a = side * t * (magic ? .42 : 1.23) + i * tau / 6, r = magic ? 108 : 66;
            glow(lamps, cool, cx + r * cos(a), cy + r * sin(a), magic ? 21 : 12, .85);
            if (magic) g.drawImage(piece!, 610 + side * (152 + i * 85), 18 + i * 67 % 183 + 14 * sin(a * 3), 44, 66);
          }
          if (!magic) {
            const px = x + 87 * sin(.87 * t + side), py = 140 + 22 * cos(1.5 * t + side);
            g.fillStyle = edge; g.globalAlpha = .55;
            oval(g, px, py, 21, 24); g.fillRect(px - 21, py, 42, 24);
            for (let i = -1; i <= 1; i++) oval(g, px + i * 14, py + 24, 7, 9);
            g.fillStyle = '#240e2a'; g.globalAlpha = .93; oval(g, px - 7, py, 3, 5); oval(g, px + 7, py, 3, 5);
          }
          break;
        }
      }
    }
  }

  const rain = scene === 'neon', water = scene === 'aquarium' || scene === 'submarine';
  return {
    key, rim, crowd: { body: [tint(key, .18), tint(rim, .093), tint(key, .031)], rim },
    get ready() { return ready(); },
    back(g, m) {
      g.save();
      g.globalAlpha = 1;
      if (!ready()) {
        g.drawImage(loading, 0, 0, 1280, 720); g.restore(); return;
      }
      g.drawImage(plate, 0, 0);
      const t = m.calm ? 0 : m.t, e = m.calm ? .55 : m.energy, hit = m.calm ? 0 : m.beat;
      lamps.clearRect(0, 0, 1280, 540);
      g.imageSmoothingEnabled = false;
      show(g, t, hit, m.calm ? 0 : m.count, e, m.low);
      const strength = .22 + e * .24 + hit * (.17 + e * .16);
      for (let side = -1; side <= 1; side += 2) {
        const x = 640 + 320 * side, drift = sin(t * .7 + side) * (28 + e * 57);
        if (!m.low) {
          ray(lamps, shaft, x + side * 145, 48, 221, -side * 121 + drift, strength);
          ray(lamps, shaft, x - side * 127, 0, 179, side * 153 - drift, strength * .79);
          glow(lamps, cool, x, 420, 204, .13 + e * .17 + hit * .08, 82);
        }
        glow(lamps, warm, x, 491, 161, strength * .64, 35);
        glow(lamps, warm, 640 + side * 514, side === 1 ? 285 : 300, 134, strength * .53, 37);
      }
      lamps.globalAlpha = .19 - .14 * e; lamps.fillStyle = '#040216'; lamps.fillRect(0, 0, 1280, 720);
      if (!m.calm && m.mood < 0) {
        lamps.globalAlpha = -.29 * m.mood; lamps.fillStyle = '#071633'; lamps.fillRect(0, 0, 1280, 720);
      }
      if (!m.calm && m.solo > 0) {
        lamps.fillStyle = '#030318'; lamps.globalAlpha = .53 * m.solo; lamps.fillRect(0, 0, 1280, 720);
        ray(lamps, solo, 182, 0, 273, 143, .85 * m.solo);
        ray(lamps, solo, 459, 0, 257, -155, .76 * m.solo);
        glow(lamps, warm, 315, 408, 151, .47 * m.solo);
        glow(lamps, warm, 315, 492, 127, .76 * m.solo, 23);
      }
      g.globalAlpha = 1;
      // Skip the part hidden by the highway, leaving its top border clear.
      g.drawImage(wash, 0, 0, 320, 16, 0, 0, 1280, 64);
      g.drawImage(wash, 0, 16, 126, 119, 0, 64, 504, 476);
      g.drawImage(wash, 194, 16, 126, 119, 776, 64, 504, 476);
      g.restore();
    },
    front(g, m) {
      if (m.low || !ready()) return;
      const t = m.calm ? 0 : m.t, k = m.calm ? .56 : (.39 + .45 * m.energy) * (1 - .57 * m.solo);
      g.save(); g.fillStyle = water || rain ? main : edge; g.strokeStyle = main;
      g.lineWidth = 1.25;
      if (rain) {
        g.globalAlpha = .45 * k; g.beginPath();
        for (let i = 0; i < 100; i++) {
          const y = (i * 71 + t * (451 + i % 4 * 67)) % 570, x = i * 157 % 1400 - y * .22;
          g.moveTo(x, y); g.lineTo(x - 4, y + 18);
        }
        g.stroke();
      } else for (let i = 0; i < (water ? 24 : 30); i++) {
        const a = (i * .387 + t * (.045 + .013 * (i % 5))) % 1, y = 520 - a * 520;
        const x = 640 + (i % 2 ? 1 : -1) * (179 + i * 151 % 447) + 14 * sin(8 * a + i);
        g.globalAlpha = k * sin(a * PI);
        if (water) {
          const r = 2.5 + i % 6;
          g.beginPath(); g.arc(x, y, r, 0, tau); g.stroke(); oval(g, x - r * .42, y - r * .42, 1.2);
        } else oval(g, x, y, .85 + i % 3 * .55);
      }
      g.restore();
    },
    fan(g, x, y, size, i) {
      if ((i * 31 % 17) > 5) return;
      g.save(); g.translate(x, y); g.scale(size, size);
      g.fillStyle = '#0a0813'; g.strokeStyle = edge; g.lineWidth = .09;
      switch (hat) {
        case 'ears':
          for (let s = -1; s <= 1; s += 2) {
            g.beginPath(); g.moveTo(s * .95, -.32); g.lineTo(s * .95, -1.58); g.lineTo(s * .17, -.88); g.fill(); g.stroke();
          }
          break;
        case 'witch':
          g.beginPath(); g.moveTo(-1, -.68); g.lineTo(.24, -2.45); g.lineTo(.56, -2.51);
          g.lineTo(.94, -.68); g.fill(); g.stroke(); oval(g, 0, -.68, 1.39, .23);
          g.fillStyle = main; g.fillRect(-.67, -.96, 1.43, .1);
          break;
        case 'snorkel':
          g.fillRect(.81, -1.6, .31, 1.94); g.fillStyle = edge; g.fillRect(.78, -1.69, .37, .31);
          break;
        case 'space':
        case 'visor':
          oval(g, 0, 0, 1.13); g.beginPath(); g.arc(0, 0, 1.13, -PI, .42); g.stroke();
          g.fillStyle = main; g.fillRect(-.77, -.48, 1.54, hat === 'space' ? .15 : .28);
          break;
        case 'glasses':
          g.fillStyle = '#ff486f'; g.fillRect(-.85, -.42, .75, .41); g.fillStyle = '#55dfff'; g.fillRect(.1, -.42, .75, .41);
          break;
        default:
          g.beginPath(); g.arc(0, 0, 1.11, -PI, 0); g.stroke();
          g.fillRect(-1.23, -.38, .44, .89); g.fillRect(.79, -.38, .44, .89);
          g.fillStyle = main; g.fillRect(.95, -.27, .15, .5); g.fillRect(-1.12, -.27, .15, .5);
      }
      g.restore();
    },
  };
}

export function venue(scene: string): Venue | null {
  const url = plates['./scenes/venues/' + scene + '.webp'];
  if (!url && !painted(scene) || !Object.hasOwn(colors, scene)) return null;
  let v = cache.get(scene);
  if (!v) { v = build(scene, url); cache.set(scene, v); }
  return v;
}
