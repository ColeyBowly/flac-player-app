import { abs, at, box, clamp, cos, down, exp, floor, g, hash, lerp, max, min, onto, sin, TAU, type Kept } from '../brush';
import type { Look } from '../look';

const ink = '#140e2c', white = '#fffae0', gold = '#ffdb43', pink = '#ff4274', ice = '#73ebff', round = Math.round;
const red = [ink, '#a51d51', pink, '#ff96a0', white, '#087672', '#1dbe76', '#8eef53', '#deff96', '#ff8966'];
const blue = [ink, '#273782', '#397fff', ice, white, '#d66027', '#fba52a', '#ffdf50', '#fff598', '#ff8329'];
function px(x: number, y: number, w: number, h: number, c: string) { g.fillStyle = c; g.fillRect(x, y, w, h); }
function sprite(x: number, y: number, rows: string[], palette: string[]) {
  rows.forEach((row, j) => { for (let i = 0; i < row.length;) {
    let end = i + 1; while (row[end] === row[i]) end++;
    if (row[i] !== '.') px(x + i, y + j, end - i, 1, palette[+row[i]]); i = end;
  } });
}
const frog = [
  '....00000......00000', '...0788870....0788870', '..07877777000077777770', '..07744447777774444770',
  '..06744440777774440770', '.0567440007777744000760', '.0677440007777744000770', '056777777777777777777770',
  '067777777777707707777770', '067799977777777777779990', '056777007777777777700760', '.0567788000000000008870',
  '..05567888444444488860', '....00566678888876600', '......0000000000000',
];
const duck = [
  '..0000....000', '....078000780', '.....0777777000', '...00788888887700', '..067777777777770',
  '.06777777777777770', '.06777777774444770', '.06777777774440070', '..0677777774400070', '..06777777744000700000',
  '..067799977777709998990', '..06777777777099999900', '...06777777777000000', '....067777777799990', '....06777777770000',
  '....0677888770', '....0678888880', '...06788888880',
];
const glove = [
  '...0000000', '..023333320', '.02344433220', '.02333222220', '022222222220', '012222222220',
  '011222222210', '.0111222110', '..00000000', '..04444440', '..01111110', '...000000',
];
const boot = ['.000000', '.023330', '.02244000', '.012233330', '01122222220', '04444444440', '.000000000'];
const bell = ['....00','...0330','..033330','..034230','..032230','..032220','..022220','.03222220','0333333330','0000000000','....210'];
const spark = ['...3','..343','.33433','3444443','.33433','..343','...3'];
const star = ['..3','..3','33333','.333.','.3.3'];
const cross = ['0440','4004','4004','0440'];

// One pixel grid for the whole arcade, including the moving cels. Cache at double size to keep their edges exact.
function cel(keep: Kept, key: string, x: number, y: number, w: number, h: number, paint: () => void) {
  at(x, y, () => keep.piece(key, 0, 0, 2 * w, 2 * h, () => { g.scale(2, 2); paint(); }), 0, .5);
}
function limb(x: number, y: number, X: number, Y: number, r: number, p: string[]) {
  const n = max(1, abs(X - x), abs(Y - y));
  for (const k of [0, 1, 2]) for (let j = 0; j <= n; j++) {
    const a = round(lerp(x, X, j / n)), b = round(lerp(y, Y, j / n));
    px(a - r + min(k, 1), b - r + min(k, 1), 2 * (r - k) + 1, 2 * r + 1 - k * 2, p[k ? k + 5 : 0]);
  }
}
// Hip, head, lead glove, rear glove, front foot. Both face right until the final blit.
const guard = [0,-11, 2,-28, 16,-21, -5,-19, 7];
const bounce = [1,-13, 3,-30, 18,-23, -5,-20, 7];
const load = [-4,-10, -3,-25, 11,-18, -10,-17, 8];
const crouch = [-3,-9, 0,-23, 13,-21, -5,-11, 9];
const jab = [5,-12, 8,-30, 35,-26, 1,-20, 12];
const through = [7,-11, 10,-28, 37,-26, 2,-20, 14];
const reach = [3,-11, 5,-27, 26,-24, -1,-19, 10];
const upper = [7,-13, 11,-29, 24,-14, 34,-25, 13];
const lift = [8,-15, 13,-31, 23,-14, 33,-36, 13];
const impact = [-1,-12, 0,-28, 11,-17, -11,-16, 7];
const recoil = [-4,-12, -7,-30, 9,-15, -16,-18, 5];
const stagger = [-6,-10, -10,-27, 3,-14, -19,-13, 4];
const block = [-2,-10, -2,-25, 12,-27, 4,-24, 7];
const dizzy = [-4,-8, -6,-22, 7,-11, -14,-10, 6];
const rise = [4,-11, 7,-25, 16,-20, 18,-15, 11];
function fighter(left: boolean, pose: number[]) {
  const p = left ? red : blue, [x,y,h,j,a,b,c,d,foot] = pose, hurt = pose === impact || pose === recoil || pose === stagger || pose === dizzy;
  const headY = j - (left ? 7 : 10), hip = x - (left ? 0 : 2), back = -9, shoulder = round((x + h) / 2);
  for (const f of [back, foot]) {
    const k = f === foot ? 4 : -4, knee = left ? f + (k > 0 ? 3 : -1) : f;
    limb(hip + k, y, knee, -9, left ? 3 : 2, p); limb(knee, -9, f, -4, 2, p);
    sprite(f - 4, -6, boot, p);
  }
  function arm(X: number, Y: number, near: boolean) {
    const start = shoulder + (near ? -4 : 5), top = y - 8, long = X - start > 16;
    const elbow = long ? round((X + start) / 2) + (near ? 8 : 0) : start + (near ? -4 : 3);
    const low = long ? (near ? -17 : Y + 1) : top + 5;
    limb(start, top, elbow, low, 3, p); limb(elbow, low, X, Y + 2, 3, p);
    if (long && !near) at(X + 6, Y - 6, () => sprite(0, 0, glove, p), TAU / 4);
    else sprite(X - 6, Y - 5, glove, p);
  }
  arm(a, b, false);
  if (!left) sprite(hip - 16, y - 9, ['000....00','.078000870','..07777770','..067777770','...06777770','....0066670','......0000'], p);
  limb(hip, y - 5, shoulder, y - 8, left ? 6 : 7, p);
  limb(hip + 3, y - 5, shoulder + 3, y - 8, 4, [ink,'','','','','',p[8],white]);
  sprite(hip - 10, y - 4, ['..00000000000000000','.044444444444444440','.044444440330444440','.000000000000000000','01222322222222223220','01222322221222223220','01122322100112223110','.00000000..00000000'], p);
  sprite(h - (left ? 12 : 9), headY, left ? frog : duck, p);
  if (hurt) for (const e of left ? [-7, 3] : [2]) sprite(h + e, headY + (left ? 3 : 6), cross, p);
  if (!left) { px(h - 8, headY + 4, 16, 2, p[2]); px(h - 7, headY + 4, 14, 1, ice); px(h - 12, headY + 3, 5, 2, p[2]); }
  arm(c, d, true);
}
function arena(half: number, top: number) {
  box(-half, top, half * 2, 78 - top, down(top, 51 - top, '#16102f','#46256b','#af528f','#f1899c'));
  for (let y = top + 4; y < 20; y += 16) {
    px(-half, y, 2 * half, 3, '#271747');
    for (let x = -half; x < half; x += 9) {
      for (let i = 0; i < 9; i++) px(x + i, y + 2 + abs(4 - i), 1, 1, '#37235b');
      px(x, y, 6, 1, '#845997'); px(x + 1, y + 1, 4, 1, '#f995a0');
    }
  }
  for (let i = -half; i < half; i += 43) for (let y = 0; y < 42 - top; y++) {
    const radius = 2 + floor(y * .26);
    px(i + floor(y * .44) - radius, y + top, 2 * radius, 1, '#fff4be14');
  }
}
function ring(half: number, end: number) {
  px(-half, 46, half * 2, 33, ink); box(-half, 47, half * 2, 13, down(47, 13, '#605497','#a0c8f7'));
  for (let i = -half; i < half; i += 25) px(i, 58, 10, 1, '#cadbf9');
  for (let j = 0; j < 3; j++) { const y = 28 + j * 7;
    px(-half, y, 2 * half, 3, ink); px(-half, y, 2 * half, 1, [pink,white,ice][j]); px(-half, y+1, 2 * half, 1, ['#9c295b','#a1779d','#2979b0'][j]);
  }
  for (const s of [-1, 1]) at(s * end, 0, () => {
    const p = s < 0 ? red : blue;
    px(-3, 21, 6, 32, ink); px(-1, 22, 2, 29, '#8d80b3');
    for (let y = 24; y <= 42; y += 9) {
      px(-5,y,10,9,ink); px(-4,y+1,8,7,p[1]); px(-4,y+1,7,5,p[2]); px(-3,y+2,5,1,p[3]);
    }
  });
  px(-half,60,half*2,1,'#e8eeff'); px(-half,62,half*2,11,'#302258'); px(-half,73,half*2,1,'#7762ae');
}
function crowd(tone: number, style: number) {
  const c = ['#72447e','#462b69','#271847'][tone], eye = [pink,gold,ice,'#ffc5ae'][style];
  px(2, 4, 6, 6, c); px(1, 5, 8, 4, c); px(1, 10, 8, 16, c);
  if (style === 0) { px(2, 3, 1, 2, c); px(7, 3, 1, 2, c); }
  if (style === 2) px(3, 3, 4, 2, c);
  px(0, style % 2 ? 1 : 8, 1, 9, c); px(9, style === 1 ? 7 : 1, 1, 10, c);
  px(3, 6, 1, 1, eye); px(6, 6, 1, 1, eye); if (style === 2) px(4, 8, 2, 1, ink);
}
function meter(n: number, life: number, p: string[]) {
  px(9,5,n+3,8,ink); px(9,5,n+3,7,white); px(10,6,n+1,5,ink);
  for (let j = 0; j < n; j += 3) {
    const x = 9 + n - j, on = j < n * life;
    px(x,7,2,3,on ? p[2] : '#483159'); if (on) px(x,7,2,1,p[3]);
  }
}
const yellow = [ink,'#e68127',gold,'#fff087',white];
const look: Look = {
  scene: 'feather', name: 'Featherweight', hint: 'A ringside seat for a frog and a duck trading punches on the beat.', grain: 0,
  start(keep) {
    const screen = document.createElement('canvas'), ctx = screen.getContext('2d')!, life = [1, 1];
    let age = 10, interval = .5, turn = false, hook = false, blocked = false, big = false, rally = 0;
    return (v, m) => {
      const size = min(v.h / 75, v.w / 139, 6), half = Math.ceil(v.w / size / 2), top = 75 - Math.ceil(v.h / size);
      if (screen.width !== half * 2 || screen.height !== 75 - top) { screen.width = half * 2; screen.height = 75 - top; }
      age += m.dt;
      if (m.hit && m.on && age > .21) {
        if (age < 1.25) interval = lerp(interval, age, .45);
        turn = !turn; age = 0; rally++; blocked = rally % 5 === 2;
        big = m.bass > .73 && rally % 3 === 0; hook = big || (rally % 4 === 3 || rally % 8 === 0) && !blocked; if (big) blocked = false;
      }
      onto(ctx, () => {
        g.setTransform(1,0,0,1,half,-top); g.imageSmoothingEnabled = false;
        const end = min(half - 10, round(half * .8)), n = 3 * floor((end - 11) / 3);
        keep.still('roof', () => arena(half, top));
        for (let x = -half; x < half; x += 6) {
          const b = m.band((x + half) / (2 * half));
          for (let i = 0; i < 3; i++) px(x,top+1+i,4,1,b > i * .25 + .04 ? [gold,'#fffdaa',white][i] : '#91547a');
        }
        for (let j = 0; j < 3; j++) for (let x = -half - 6 + j * 3; x < half; x += 11) {
          const i = x + 77 * j, b = m.band(clamp((x + half) / (2 * half) + .04 * j)), style = floor(hash(i) * 4);
          const y = 17 + j * 7 + floor(hash(i + 4) * 4) - round(b * (5 + 5 * abs(sin(m.t * 7 + i))));
          cel(keep, 'fan'+j+style, x,y,10,26, () => crowd(j,style));
        }
        if (m.beat > .43 && m.on && m.bass + m.treb > .25) for (let i = 0; i < 2 + m.treb * 7; i++) {
          const x = round((hash(i + m.beats * 12) * 2 - 1) * half);
          sprite(x, 16 + floor(hash(x) * 17), spark, blue);
        }
        keep.still('ring', () => ring(half,end));
        for (let x = -half + 2; x < half; x += 8) {
          const b = m.band((x + half) / (2 * half));
          px(x,66,4,4,ink); px(x,65,4,4,b > .35 ? gold : '#ad3973'); px(x,65,4,1,b > .35 ? white : pink);
        }
        for (const i of [0,1]) {
          const target = 1 - (i ? m.right : m.left) * .91;
          life[i] += (target - life[i]) * (1 - exp(-m.dt * (target < life[i] ? 18 : 5)));
          at(0,0,() => meter(n,life[i],i ? blue : red),0,i ? 1 : -1,1);
        }
        px(-9,3,18,12,ink); px(-8,3,16,11,gold); px(-7,4,14,9,ink);
        sprite(-6,5,['3...3..3333','3...3.3','3...3.3','.3.3...333','.3.3......3','..3.......3','..3...3333'],yellow);
        const windUp = (rally + 1) % 4 === 3 || (rally + 1) % 8 === 0 || m.mid > .46 && (rally + 1) % 3 === 0;
        for (const left of [!turn,turn]) {
          const attack = left === turn, s = left ? 1 : -1;
          const elapsed = age * max(1, .44 / interval), prep = interval - age, anticipating = m.on && prep < .15 && prep > -.04;
          let pose = sin(m.t * (m.on ? 14 : 5) + s) > .1 ? bounce : guard;
          if (attack && elapsed < .26) pose = elapsed < .07 ? (hook ? upper : jab) : elapsed < .16 ? (hook ? lift : through) : reach;
          else if (!attack && elapsed < (big ? .34 : .23)) pose = blocked ? block : elapsed < .065 ? impact : elapsed < .14 ? recoil : big && elapsed > .19 ? dizzy : stagger;
          else if (anticipating && !attack) pose = prep < .04 ? (windUp ? rise : reach) : windUp ? crouch : load;
          else if (anticipating && attack && rally % 5 === 1) pose = block;
          const x = -25 * s;
          px(x-19,54,38,3,'#54447d'); px(x-15,53,30,5,'#54447d');
          at(x,55,() => {
            cel(keep, (left ? 'f' : 'd')+pose.join(),-31,-42,75,44,() => { g.translate(31,42); fighter(left,pose); });
            if (pose === dizzy || big && pose === stagger) for (let j = 0; j < 3; j++) {
              const a = m.t * 11 + j * TAU / 3;
              sprite(pose[2] + round(13 * sin(a)) - 2, -39 + round(3 * cos(a)), star, yellow);
            }
          },0,s,1);
        }
        if (age < .16) at(turn ? 15 : -15, hook ? 27 : 29, () => {
          for (let j = 0; j < 10; j++) {
            const a = j * TAU / 10, r = round(age * 88) + 3;
            for (let k = r; k < r + (big ? 8 : 4); k++) px(round(k*cos(a)),round(k*sin(a)),1,1,blocked ? ice : gold);
          }
          if (age < .12) sprite(-3,-3,spark,yellow);
        });
      });
      g.save(); g.imageSmoothingEnabled = false; g.drawImage(screen,450-half*size,334-screen.height*size,screen.width*size,screen.height*size); g.restore();
    };
  },
  seek({ w,h,at,hover,wave }) {
    const x = round(w * at), mid = h / 2;
    px(0,0,w,h,ink); px(0,1,w,2,ice); px(0,h-3,w,2,pink);
    for (let i = 0; i < w; i += 4) {
      const q = wave?.length ? wave[floor(i / w * wave.length)] : .5;
      const k = round(1 + (mid-5)*clamp(q));
      px(i,mid-k,3,k*2,i < x ? ice : '#62588c');
    }
    if (hover >= 0) px(round(hover*w)-1,0,2,h,white);
    px(x-2,0,4,h,gold); px(x-5,mid-4,10,8,ink); px(x-4,mid-3,8,6,gold); px(x-2,mid-2,4,1,white);
  },
  knob() { at(-25,-27,() => sprite(0,0,bell,yellow),0,5); },
  frame() { px(1,1,35,5,ink); px(1,1,5,35,ink); px(2,2,34,3,'#9080ed'); px(2,2,3,34,'#9080ed'); at(2,2,() => sprite(0,0,spark,blue),0,2); },
  panel() { for (let i = 0; i < 36; i += 6) { px(i,1,5,3,'#847ad1'); px(1,i,3,5,'#847ad1'); } at(3,3,() => sprite(0,0,['.22.22','2332222','2222222','.22222','..222','...2'],red),0,2); },
};
export default look;
