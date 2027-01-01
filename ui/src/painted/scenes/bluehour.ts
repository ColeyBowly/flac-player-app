import { abs, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lerp, lin, line, max, min, path, PI, poly, rad, sin, Spring, star, TAU, type Kept } from '../brush';
import type { Look, View } from '../look';

const ink = '#091c3d', paper = '#fff2ce', brass = '#e6b371', ice = '#cdeaf6';
function sky(v: View, moon: number, high: number, r: number) {
  box(v.l,v.top,v.w,v.h,down(v.top,201-v.top,'#071433','#183f70','#6097b6','#ffedcb'));
  for (let i = 0; i < v.w * (170-v.top) / 890; i++) {
    const x = v.l + v.w * hash(i), y = v.top + hash(i+631) * (157-v.top);
    star(x,y,4,.7 + hash(i+94) ** 4 * 2.4,.47,paper);
  }
  at(moon,high,() => {
    dot(0,0,158,rad(0,0,158,'#ffeaaeaa','#fff2c958','#efe7bf00'));
    for (const d of [87,91,109]) dot(0,0,d,null,d === 91 ? '#fcf3ce96' : '#fcf3ce42',.7);
    dot(0,0,82,lin(-40,-60,81,140,'#fff7d8','#ffe6ac'),paper,1.3);
    for (let i = 0; i < 42; i++) {
      const a = hash(i)*TAU, d = hash(i+87)*69;
      ell(d*cos(a),d*sin(a),hash(i+55)*10,hash(i+12)*7,'#b3874019');
    }
    for (let y = -75; y < 82; y += 3) {
      const w = Math.sqrt(82*82-y*y);
      line(-w,y,-w+w*.45*hash(y),y,'#b8894544',.7);
    }
  },0,r/82);
  for (let i = 0; i < v.w / 22; i++) {
    const x = v.l + hash(i+14) * v.w, y = 90 + hash(i+73)*100;
    ell(x,y,12+hash(i)*108,.4+hash(i+41)*1.2,'#fff4d477');
  }
  for (let j = 0; j < 2; j++) {
    const points = [v.l,214];
    for (let x = v.l; x < v.r + 15; x += 14) {
      const d = clamp((abs(x-450)-117)/185);
      points.push(x,190 + 8*j - d*(20 + 13*sin(x*.031+j) + 21*hash(floor(x/14)+44*j)));
    }
    points.push(v.r+20,214); poly(points,j ? '#467598' : '#7398ac','#b5d2df',1);
  }
}

const sea = ['#578bb0','#326997','#174f7c','#11375f','#0a2449','#081932'];
// A breaker from one trough to the next. Its lip turns back underneath the white water.
function breaker(j: number) {
  const light = j < 2 ? '#d5eaf3' : '#b3def1';
  path('M-2 0C40 0 53 -38 84 -38Q98 -38 104 -26C93 -33 87 -25 96 -16Q111 0 152 0V14H-2Z',down(-38,38,sea[j],sea[j+1]));
  path('M0 0C40 0 53 -38 84 -38Q98 -38 104 -26C93 -33 87 -25 96 -16Q111 0 150 0',null,light,1.45);
  path('M28 -8C54 -22 62 -41 87 -39Q102 -38 105 -25Q98 -31 94 -27Q87 -29 89 -33Q84 -29 81 -34Q77 -30 72 -33Q68 -28 64 -29Q48 -17 28 -8',light);
  path('M84 -35C71 -30 74 -13 97 -4C82 -15 80 -29 84 -35M89 -33Q84 -17 109 -6Q91 -17 89 -33',sea[j+1]);
  path('M10 4C40 2 58 -22 74 -28C60 -23 41 0 10 4M23 8C44 4 55 -9 66 -14C55 -10 43 3 23 8M44 7Q65 -7 72 -7Q64 -9 44 7M95 -9Q107 5 142 4Q109 4 95 -9M103 1Q115 9 138 9Q119 8 103 1',light,light,.55);
  path('M58 -3Q72 -13 79 -8Q73 -11 58 -3M72 -16Q79 -4 96 0Q80 -6 72 -16M77 -23Q84 -9 95 -7Q82 -15 77 -23M6 9Q21 6 28 2Q19 8 6 9',light,light,.55);
  path('M69 -34Q84 -46 100 -35Q96 -38 91 -37Q83 -39 69 -34M97 -35Q110 -35 109 -26Q106 -33 97 -35',paper);
  for (let i = 0; i < 11; i++) dot(77 + hash(i+32)*35,-36 - hash(i)*8, .5+hash(i+9)*1.15,paper);
}
function waves(keep: Kept, v: View, t: number, j: number, energy: (x: number) => number) {
  const w = [99,137,0,192,243][j], y = [198,216,0,278,323][j], offset = 450 + t * (8 + j * 4) + j * 57;
  box(v.l,y,v.w,335-y,sea[j+1]);
  const trough = (i: number) => offset + (i + .18*sin(i*2.4+j))*w;
  for (let i = floor((v.l-offset)/w)-1; trough(i) < v.r; i++) {
    const x = trough(i), width = trough(i+1)-x, b = energy(x + .6*width);
    const h = (.4 + j*.088) * (.82 + 1.04*b + .18*sin(i*5.1-t*1.6+j));
    at(x,y,() => keep.piece('wave'+j,-3,-46,156,61,() => breaker(j)),0,width/150,h);
    if (j > 1 && b > .25) faint((b-.25)*1.35, () => {
      for (let k = 0; k < 7; k++) {
        const u = (t*1.3 + hash(i*9+k)) % 1;
        dot(x+width*(.58 + .14*u + .11*hash(k)),y-35*h-18*sin(PI*u),1.6*sin(PI*u),paper);
      }
    });
  }
}
function seaLight() {
  dot(0,0,45,rad(0,0,45,'#ffefab','#ffad31a1','#ff822000'));
}
const spars = [[-78,118,28],[-8,164,38],[64,133,28]];
function ship() {
  for (const [x,h] of spars) {
    line(x,1,x,-h,ink,4.5); line(x+1,0,x+1,-h,brass,1);
    line(x,-h+8,-134,-11,ink,1); line(x,-h+12,158,-34,ink,1);
    for (let i = -1; i <= 1; i++) line(x,-h+18,x-23+12*i,0,ink,.85);
    poly([x-8,12-h,x+8,12-h,x+5,18-h,x-5,18-h],ink,brass,1);
  }
  line(-139,-21,155,-32,ink,1); line(106,-13,166,-36,ink,3);
  path('M85 -108L144 -40Q119 -38 93 -25Q105 -55 85 -108',down(-105,85,'#cf995e',paper,'#ebcd94'),ink,1.4);
  path('M90 -92Q110 -63 126 -39M92 -80Q106 -51 116 -36',null,'#997043',.75);
  path('M-134 -28L-94 -24L-84 -10L-129 -13Z',ink,brass,2);
  for (let i = 0; i < 5; i++) box(-126+7*i,-24+i*.6,4,7,paper);
  for (let x = -85; x < 120; x += 9) line(x,-13,x,-5,ink,1.7);
  line(-100,-13,120,-13,ink,2);
  path('M-142 -18Q-89 -8 -6 -8Q99 -7 147 -29Q133 2 100 21Q22 32 -105 24Q-131 9 -142 -18',ink,brass,2.8);
  path('M-134 -9Q-35 11 135 -15M-114 14Q19 28 118 7',null,brass,1.4);
  path('M-106 20Q12 31 106 14L98 23L-94 32Z','#9b4b32',brass,1.3);
  for (let i = -8; i <= 8; i++) {
    const x = i * 13, y = 10 - (x+30)**2 * .00052;
    dot(x,y,3.4,brass); dot(x,y,2.3,paper);
  }
  star(125,-6,4,6,2,brass);
  line(-129,-19,-129,-44,ink,2); box(-134,-43,10,12,paper,1,ink,2);
  path('M-136 -43L-129 -49L-122 -43Z',ink,brass,1);
}
function sail(w: number, h: number, belly: number) {
  const bend = 3 + belly * 22;
  line(-w-5,0,w+6,0,ink,3.4); line(-w-4,-.8,w+5,-.8,brass,.9);
  g.beginPath(); g.moveTo(-w,1); g.lineTo(w,1); g.quadraticCurveTo(w+bend,h*.53,w+2,h);
  g.quadraticCurveTo(0,h-7,-w-2,h); g.quadraticCurveTo(-w+bend,h*.55,-w,1);
  g.fillStyle = lin(-w,0,w*2+10,0,'#a4774c','#ebca93','#fff5ce','#fff9da','#dfbf82'); g.fill();
  g.strokeStyle = ink; g.lineWidth = 1.45; g.stroke();
  g.beginPath();
  for (let i = -2; i <= 2; i++) {
    const x = i*w/3;
    g.moveTo(x,2); g.quadraticCurveTo(x+bend,h*.55,x,h-4+i*i*.35);
  }
  g.strokeStyle = '#89592c89'; g.lineWidth = .8; g.stroke();
  g.beginPath(); g.moveTo(-w+3,3); g.quadraticCurveTo(-w+bend+3,h*.55,-w+1,h-3); g.strokeStyle = '#fff3bf'; g.stroke();
}
function rig(keep: Kept, t: number, wind: number, voice: number) {
  keep.piece('hull',-149,-171,325,210,ship);
  for (const [x,h,w] of spars) {
    const span = (h-30)/3;
    for (let j = 0; j < 3; j++) at(x,18-h+j*span,() => sail(w-6+3*j,span-3,wind + .065*sin(t*2+j+x)));
    at(x,-h,() => {
      const y = sin(t*5+x)*3, end = sin(t*5+x-1.7)*(3+voice*5);
      g.beginPath(); g.moveTo(0,0); g.bezierCurveTo(16,y-6,21,end+5,44,end-4);
      g.quadraticCurveTo(31,end+4,13,y+6); g.lineTo(0,11); g.closePath();
      g.fillStyle = '#de5132'; g.fill(); g.strokeStyle = ink; g.lineWidth = 1; g.stroke();
      line(1,2,10,y+1,brass,1);
    },0,.84+.2*wind,1);
  }
  at(-129,-37,() => faint(.48+wind*.43+.07*sin(t*8),() => keep.piece('lantern',-46,-46,92,92,seaLight),true));
}
function fish() {
  path('M-14 0L-23 -8L-21 -1L-24 6L-13 2Q1 11 15 -1Q5 -10 -14 0Z','#132f56',ice,1);
  path('M3 0Q-6 -15 -18 -14Q-14 -4 3 0M4 2Q-8 2 -13 11Q-5 13 4 2',ice,ink,1);
  dot(8,-2,1.4,paper);
}
function trim(width: number) {
  box(3,3,68,68,null,7,ink,width+2); box(3,3,68,68,null,7,'#b3d7ec',width);
  line(2,20,20,2,brass,1); dot(8,8,4,ink,ice,1); star(8,8,4,4,1.4,brass);
}
const look: Look = {
  scene: 'bluehour', name: 'Blue Hour', hint: 'A tall ship rides the music under a harvest moon.', grain: 15,
  start(keep) {
    const heave = new Spring(82,13), roll = new Spring(72,12), wind = new Spring(107,15);
    const bands = Array.from({length: 24}, () => new Spring(62,12));
    let t = 0, leap = 10;
    return (v,m) => {
      const size = min(1.35,v.h/348), moon = 450+161*size, high = 104+v.top*.42;
      keep.still('sky',() => sky(v,moon,high,80*size));
      bands.forEach((b,i) => b.to(m.band(i/23),m.dt));
      const energy = (x: number) => {
        const u = clamp((x-v.l)/v.w)*23, i = floor(u);
        return lerp(bands[i].x,bands[min(i+1,23)].x,u-i);
      };
      const pressure = wind.to(m.mid*.62 + m.bass*.46 + m.beat*.13,m.dt);
      t += m.dt * (.58 + pressure*.9); leap += m.dt;
      if (m.hit && m.bass > .7 && leap > 7) leap = 0;
      for (let i = 0; i < 6; i++) {
        const x = 450+sin(t*.13+i*1.8)*284, y = 49+v.top*.28+28*sin(i*32+t*.27);
        at(x,y,() => path('M-10 -4Q-4 -5 0 1Q5 -6 11 -4',null,ink,1.5),.1*sin(t+i),.76,.8+.36*sin(i+t*2));
      }
      for (let i = 0; i < 24; i++) {
        const x = v.l+hash(i+94)*v.w, y = v.top+hash(i)*(.3*v.h);
        star(x,y,4,1.6+bands[i].x*3,.6,paper);
      }
      waves(keep,v,t,0,energy); waves(keep,v,t,1,energy);
      if (leap < 2.2) for (let i = 0; i < 4; i++) {
        const u = clamp((leap-i*.19)/1.4);
        if (u > 0 && u < 1) at(450-300+u*144,278-(137+i*7)*sin(u*PI)+i*5,() => keep.piece('fish',-27,-17,45,32,fish),-.94*cos(u*PI),.9-i*.1);
      }
      const swell = (x: number) => {
        const a = (energy(x-50) + 2*energy(x) + energy(x+50))*.25;
        return (8 + a*17)*sin((x-450)*.013-t*1.33) + 3*sin(x*.028-t*1.8);
      };
      const center = 450 + sin(t*.46)*15, span = 83*size, stern = swell(center-span), bow = swell(center+span);
      const y = heave.to((stern+bow+4*swell(center))/6,m.dt), tilt = roll.to((bow-stern)/(span*2),m.dt);
      at(center,212+y,() => rig(keep,t,pressure,m.voice),tilt,size);
      g.beginPath(); g.moveTo(v.l-3,334);
      for (let x = v.l-3; x < v.r+9; x += 8) g.lineTo(x,228+swell(x));
      g.lineTo(v.r+8,334); g.fillStyle = sea[2]; g.fill(); g.strokeStyle = ice; g.lineWidth = 1.6; g.stroke();
      g.beginPath();
      for (let i = 0; i < v.w/33; i++) {
        const x = v.l-90+(hash(i)*(v.w+90)+t*21)%(v.w+90), depth = 4+hash(i+3)*36;
        g.moveTo(x,228+swell(x)+depth);
        for (let j = 1; j < 7; j++) {
          const a = x+j*(4+hash(i+78)*8);
          g.lineTo(a,228+swell(a)+depth);
        }
      }
      g.strokeStyle = '#bceaff5a'; g.lineWidth = .9; g.stroke();
      for (let i = 0; i < 18; i++) {
        const u = (t*1.7 + hash(i+55))%1, x = center+size*(118 + 7*hash(i) - u*54);
        const a = sin(PI*u);
        ell(x,229+swell(x)-a*(2+pressure*12)*hash(i+8),a*(1+hash(i)*4),a*1.5,ice);
      }
      for (let i = 0; i < 56; i++) {
        const x = moon+(hash(i)-.5)*139, y = 232+swell(x)+hash(i+67)*52;
        const k = (.5+.5*sin(i*84+t*3))*(.6+m.treb*.6);
        ell(x,y,1+13*k,.45+k,paper);
      }
      waves(keep,v,t,3,energy); waves(keep,v,t,4,energy);
    };
  },
  frame() { trim(3); }, panel() { trim(1); },
  seek({ w,h,at,hover,wave }) {
    const end = w*at, mid = h/2;
    box(0,0,w,h,ink); line(0,mid,w,mid,'#75a5c8',1.5);
    for (let i = 0; i < w; i += 4) {
      const q = wave?.length ? wave[floor(i/w*wave.length)] : .38, a = 1+(mid-2)*clamp(q);
      box(i,mid-a,2.8,2*a,i<end ? ice : '#537698',1);
    }
    const count = max(1,Math.round(w/83));
    for (let i = 0; i <= count; i++) { const x = i*w/count; dot(x,mid,min(5,h/6),ink,x<end ? paper : '#90b6cf',1.5); }
    if (hover >= 0) line(hover*w,0,hover*w,h,ice,1.3);
    line(end,0,end,h,brass,3); dot(end,mid,min(9,h*.29),brass,ink,2); star(end,mid,4,min(7,h*.19),1.8,paper);
  },
  knob() {
    dot(0,0,22,ink,brass,2);
    for (let i = 0; i < 8; i++) at(0,0,() => { line(0,0,0,-28,ice,3); ell(0,-26,2.6,5,paper); },i*PI/4);
    dot(0,0,19,null,ice,3); dot(0,0,8,brass,ink,1.6); dot(0,0,3,paper);
  },
};
export default look;
