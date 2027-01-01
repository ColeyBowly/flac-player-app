import { looks, show, still } from '.';
import { box, clamp, down, ell, g, Kept, line, lin, onto, rad, sin, type G } from './brush';
import type { Moment } from './look';

// The concert stage of a painted theme: its own scene across the back wall, and live on two big screens beside the highway.
const SCREENS = [320, 960], W = 312, H = 208, TOP = 42;
/** Everything that holds still, 1280 by 720. */
export function hall(scene: string, main: string, edge: string, dark: string) {
  const c = document.createElement('canvas'), wall = document.createElement('canvas'); c.width = 1280; c.height = 720; wall.width = 1280; wall.height = 430; still(wall.getContext('2d')!, scene, 1.2);
  onto(c.getContext('2d')!, () => {
    g.drawImage(wall, 0, 0); box(0, 0, 1280, 432, down(0, 432, dark + 'f0', dark + 'b4', dark + 'c8'));
    for (const x of [60, 504, 776, 1220]) { box(x - 17, 0, 34, 432, lin(x - 17, 0, 34, 0, '#07060c', dark, '#2b2a36', dark, '#050409')); for (let y = 24; y < 420; y += 44) { ell(x, y, 5, 5, main + '55'); ell(x, y, 2.4, 2.4, main); } }
    for (const x of SCREENS) {
      line(x - 110, 0, x - 110, TOP, '#14131c', 7); line(x + 110, 0, x + 110, TOP, '#14131c', 7); box(x - W / 2 - 14, TOP - 14, W + 28, H + 28, '#0a0910', 9, main, 3); box(x - W / 2 - 8, TOP - 8, W + 16, H + 16, null, 5, edge + '88', 1.5);
      for (let i = 0; i < 9; i++) ell(x - W / 2 + i * W / 8, TOP + H + 9, 2, 2, main);
      // Amplifiers under each screen.
      for (let i = -1; i < 2; i++) { const a = x + i * 92 - 41; box(a, 312, 82, 106, '#0b0a10', 5, '#2c2a36', 2); box(a + 6, 332, 70, 80, '#15131c', 3); for (const [u, v] of [[24, 352], [58, 352], [24, 391], [58, 391]]) { ell(a + u, v, 16, 16, rad(a + u, v, 16, '#2c2936', '#0b0a10', '#24222d')); ell(a + u, v, 5, 5, '#3b3845'); } for (let k = 0; k < 6; k++) ell(a + 12 + k * 11, 322, 2.5, 2.5, k ? '#57535f' : main); }
    }
    box(0, 428, 1280, 292, down(428, 292, dark, '#0c0a12', '#040307', '#040307')); box(0, 428, 1280, 120, down(428, 120, main + '30', main + '08'));
    for (let i = -12; i <= 12; i++) line(640 + i * 62, 430, 640 + i * 92, 548, '#00000066', 2); for (const y of [452, 484, 522]) line(0, y, 1280, y, '#0000004d', 2);
    for (const [y, a] of [[432, 'aa'], [446, '66'], [531, 'dd']] as const) line(0, y, 1280, y, main + a, y === 531 ? 5 : 3); box(0, 536, 1280, 52, '#07060b');
    for (const x of SCREENS) ell(x, 485, 116, 28, null, edge, 3);
    for (const [x, y] of [[120, 302], [1150, 287]]) { const s = 126; g.fillStyle = lin(x - s, 0, 2 * s, 0, '#08070c', dark, '#08070c'); g.beginPath(); g.ellipse(x, y + 128, s, 33, 0, 0, Math.PI); g.lineTo(x - s, y); g.lineTo(x + s, y); g.fill(); for (let k = 1; k < 4; k++) { g.beginPath(); g.ellipse(x, y + k * 32, s, 33, 0, 0, Math.PI); g.strokeStyle = main + '55'; g.lineWidth = 2; g.stroke(); } ell(x, y, s, 33, '#1a1820', edge, 3.5); }
  });
  return c;
}
/** Plays the scene on both screens, moved by the chart's beats and how well the player is doing. */
export function screens(scene: string) {
  const c = document.createElement('canvas'), keep = new Kept(), paint = looks[scene].start(keep); c.width = W * 1.5; c.height = H * 1.5; const k = c.getContext('2d', { alpha: false })!; let count = 0, e = 0, kick = 0, t = 0;
  const m: Moment = { t: 0, dt: 0, on: true, bass: 0, mid: 0, treb: 0, voice: 0, left: 0, right: 0, beat: 0, beats: 0, hit: false, rush: 0, drop: false, band: u => clamp(e * (.62 - u * .25 + .2 * sin(t * 4.1 + u * 19) + .14 * sin(t * 7.3 - u * 41)) + kick * (u < .3 ? .32 : .12)) };
  return (to: G, now: number, beat: number, beats: number, energy: number) => {
    const dt = clamp(now - t, 0, .1); t = now; e = .3 + energy * .7; kick = beat; m.dt = dt; m.t += dt; m.hit = beats !== count; count = beats; if (m.hit) m.beats++; m.drop = m.hit && m.beats % 48 === 32; m.rush = energy;
    m.beat = beat; m.bass = clamp(e * .5 + beat * .5); m.mid = m.voice = e * (.7 + .2 * sin(t * 5)); m.treb = e * (.4 + .4 * beat); m.left = e * (.75 + .25 * sin(t * 3)); m.right = e * (.75 - .25 * sin(t * 3));
    show(k, v => { keep.fit(); paint(v, m); });
    for (const x of SCREENS) to.drawImage(c, x - W / 2, TOP, W, H);
  };
}
