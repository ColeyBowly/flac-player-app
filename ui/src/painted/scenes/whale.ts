import { abs, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lerp, lin, line, max, min, path, PI, poly, rad, rand, seed, sin, Spring, star, TAU, type Kept } from '../brush';
import type { Look, View } from '../look';

const gold = '#ffda9d', ivory = '#fff8d8', ice = '#abefff', ink = '#110e38';
function ease(x: number) { x = clamp(x); return x*x*(3-2*x); }
function shine(x: number, y: number, r: number, color: string) {
  dot(x,y,r,rad(x,y,r,color+'d0',color+'3a',color+'00'));
}
function galaxy() {
  seed(912);
  shine(0,0,41,'#b58aff'); shine(0,0,18,'#ffc1e6');
  for (let i=0; i<940; i++) {
    const d = rand()*43, a = d*.14 + floor(rand()*3)*TAU/3 + rand()**3*1.7;
    dot(d*cos(a),d*sin(a),.18+rand()*.85,i%3 ? '#c9dfff7a' : '#fff2d888');
  }
  shine(0,0,9,'#ffdfa9'); dot(0,0,1.7,ivory);
}
function sky(v: View, y: number) {
  box(v.l,v.top,v.w,v.h,down(v.top,266-v.top,'#080d32','#282461','#6d59a3','#ea8fb6','#ffdaab'));
  seed(57);
  for (let i=0; i<v.w*.36; i++) {
    const x = v.l+v.w*rand(), h = y+51 + 63*sin(x*.006-1) + (rand()-.5)*126;
    dot(x,h,rand()*62,rad(x,h,64,i%3 ? '#c5a8ff15' : '#7abeff1f','#957afa00'));
  }
  for (let i=0; i<v.w*(232-v.top)/157; i++) {
    const x = v.l+rand()*v.w, h = v.top+rand()*(223-v.top), r = rand()**9;
    if (r>.91) { shine(x,h,8,'#fdaae0'); star(x,h,4,2+rand()*3,.68,ivory); }
    else dot(x,h,.2+r*.94,i%2 ? '#fff8e2b0' : '#94dcffb8');
  }
  at(710,y-24,galaxy,-.4,1.48,.43);
  at(326,y-8,() => {
    shine(0,0,130,'#ffb9b6');
    for (const r of [64,69,95]) dot(0,0,r,null,'#ffe2b477',.55);
    ell(0,0,111,24,null,'#ffe8abac',.8,-.45);
    path('M18 -50A53 53 0 1 0 52 10A46 46 0 0 1 18 -50',down(-50,99,ivory,gold,'#fff7be'));
    star(39,-23,4,10,2.2,ivory); dot(85,-46,2.5,ivory);
  });
  for (let i=0; i<98; i++) {
    const h = 157+rand()*98;
    ell(v.l+rand()*v.w,h,11+rand()*71,.38+rand()*1.45,'#ffe2bc66',null,0,-.028);
  }
}
function curtain(w: number) {
  seed(32);
  for (let j=0; j<2; j++) for (let i=0; i<w; i+=1.2) {
    const x = i-w/2, h = 47*sin(x*.009+j*4)+21*cos(x*.023)+j*68;
    const l = 182+35*sin(i*.052)+rand()*18;
    const color = j ? '#5dffda' : '#ffa1eb';
    poly([x,h,x+3,h,x+3+l*.15,h-l,x+l*.15,h-l],down(h-l,l,'#93a2ff00',color+'11',color+'53',color+'00'));
    if (j) line(x,h-19,x+2,h-19,'#99ffe344',.85);
  }
}
const colors = [
  ['#fff4ce','#ffb4ae','#ac76b1','#7862a3'],['#ffd8bf','#e296b6','#8364a6','#433e81'],
  ['#fcafd0','#a872b1','#54438c','#2d2864'],['#b790de','#6259a0','#2b2966','#151539'],
];
// A bank of billows, lit from behind. Paint the high rim before filling the shaded hollows.
function bank(j: number, i: number) {
  seed(i*79+j*805);
  const [rim,sun,shade,base] = colors[j];
  for (let k=0; k<2; k++) {
    for (let a=0; a<18; a++) {
      const x = (rand()-.5)*159, r = 12+rand()*28;
      const y = k*26-8-r*.33-(1-abs(x)/82)*rand()*22;
      ell(x,y,r*1.4,r,down(y-r,r*1.5,rim,sun,shade,base));
      ell(x-3,y+4,r*1.48,r,down(y-r,r*1.7,sun,shade,base));
      for (let n=0; n<6; n++) {
        const h = y-r*.84+rand()*r;
        ell(x+(rand()-.5)*r*1.5,h,rand()*r*.62,rand()*2.3,n%3 ? sun+'47' : rim+'55',null,0,-.07);
      }
    }
    ell(0,44+k*26,106,57,down(-16+k*26,38,shade+'00',base,base));
  }
}
function clouds(keep: Kept,v: View,t: number,j: number,y: number,swell: number) {
  const step = 91+j*21, offset = t*(2+3*j)+j*123;
  g.fillStyle = colors[j][3]; g.fillRect(v.l,y+14,v.w,350-y);
  for (let i=floor((v.l-offset)/step)-1; i*step+offset<v.r+170; i++) {
    const x = i*step+offset, n = (i%3+3)%3, d = clamp(abs(x-440)/320);
    const b = swell * Math.exp(-(((x-450)/236)**2));
    const h = .3+.145*j+.29*hash(i+j*7)+d*.39+.12*sin(i*2+j)+.06*sin(t*.64+i*4);
    at(x,y+2*sin(i+t*.52)-15*d,() => keep.piece('cloud'+j+n,-140,-94,280,196,() => bank(j,n)),0,step/130,h+b);
  }
}

const body = 'M-143 -9Q-115 -11 -101 -24Q-95 -29 -103 -35Q-92 -38 -78 -30C-12 -57 62 -85 134 -64Q146 -65 155 -60Q165 -61 182 -53Q204 -49 211 -37Q217 -27 204 -8C184 32 117 65 39 65C-50 67 -90 23 -144 13';
const belly = 'M-143 9C-70 10 -47 45 51 31Q91 26 117 11C136 3 180 -6 212 -35C214 7 145 59 51 65C-38 71 -83 25 -143 13Z';
function leviathan() {
  seed(714);
  path(body,down(-71,139,'#56b8e0','#203272','#0b0b34','#211545','#724983'));
  path(body,null,ice,1.7);
  g.save(); g.clip(new Path2D(body));
  for (let i=0; i<595; i++) {
    const x = rand()*353-143, y = -9-.13*x+14*sin(x*.034)+(rand()-.5)*32;
    const c = sin(x*.05+y*.09)>.05 ? '#ff75c5' : '#42caff', r = rand()**2*27+1;
    dot(x,y,r,rad(x,y,r,c+'39',c+'00'));
  }
  for (let i=0; i<1830; i++) {
    const x = rand()*356-143, y = rand()*139-73;
    dot(x,y,.17+rand()**6*.84,i%3 ? '#fff2d6bc' : '#6cd9ff');
  }
  path('M-79 -29C46 -68 123 -70 199 -43Q158 -65 90 -70L0 -80Z','#76e8ff6e');
  path('M-92 -25Q23 -50 47 -57Q5 -51 -92 -25M31 -58Q105 -76 136 -63Q91 -74 31 -58',ivory);
  path(belly,lin(10,18,14,51,'#745693','#ffb5cc','#fff0c7','#97daff'));
  g.save(); g.clip(new Path2D(belly));
  for (let j=0; j<14; j++) {
    g.beginPath(); g.moveTo(219,-39+j*3); g.bezierCurveTo(162,8+j*5,72-j*3,57+j*3,-89,17+j*1.6);
    g.strokeStyle = '#412d718c'; g.lineWidth = 1.45; g.stroke();
  }
  g.restore();
  path('M92 22Q114 9 143 3Q190 -10 212 -36Q196 -12 156 2Q120 10 92 22',ink);
  path('M114 13C147 3 179 -2 213 -34',null,ivory,1.7);
  path('M-120 12Q-58 19 -7 38Q-63 25 -120 12M125 -13Q137 -6 162 -14Q142 -3 125 -13','#a2ceff96');
  for (let i=0; i<29; i++) dot(139+rand()*62,-39+rand()*14,rand()*1.4,'#a9e5ffac');
  box(-145,-18,49,44,lin(-145,0,49,0,'#17153e','#17153e00'));
  g.restore();
  for (let i=0; i<9; i++) ell(145+i*7,-61+i*1.6+.12*i*i,2.1,1.3,ice);
  path('M79 10Q91 -1 101 6Q108 9 120 5Q110 13 100 15Q89 17 79 10',ink);
  shine(96,9,13,'#ff9b63'); ell(96,9,5.4,4.2,gold,ink,1.2,-.2);
  dot(97,8.6,2.9,ink); dot(98,7.4,1.25,ivory);
  path('M81 14Q95 22 109 14M114 -2Q123 3 130 0',null,'#bb98da',1);
}
function fin() {
  path('M7 -4C-31 -28 -64 42 -147 56Q-159 60 -137 62Q-107 68 -62 52Q-53 53 -46 46Q-31 44 -26 37Q-13 35 -10 29Q16 18 7 -4',lin(-79,16,9,43,'#110f3b','#32438a','#5ec4e0','#fff9d4'),ice,1.4);
  path('M5 0Q-4 28 -63 46Q-20 25 5 0M-14 24Q-74 55 -130 57Q-89 58 -14 24','#100e39');
  for (let i=0; i<31; i++) {
    const u = hash(i); dot(-131*u,16+44*u**.67-hash(i+38)*14,.5+hash(i+9),i%3 ? ice : gold);
  }
}
function flukes() {
  path('M3 6C-19 5 -65 29 -91 6Q-50 5 -28 -12Q-18 -52 -51 -83C-12 -78 13 -43 8 -6Z',down(-81,99,'#86e8ff','#343782','#14123e','#595797'),ice,1.7);
  path('M-49 -81Q-12 -62 -17 -16Q-22 -67 -49 -81M-89 7Q-48 14 -28 -11Q-47 8 -89 7',ice);
  path('M-38 -72Q-6 -53 -7 -16M-75 10Q-38 12 -26 -6',null,'#6bc5ea',1);
  for (let i=0; i<52; i++) {
    const u = hash(i), x = -33+31*u;
    dot(x+hash(i+100)*9,-69+53*u**1.6+hash(i+23)*11,.3+hash(i+83)*.97,i%2 ? ivory : ice);
  }
}
const notes = [[-121,-5],[-94,9],[-70,-20],[-41,-7],[-22,18],[6,4],[25,-32],[46,-15],[26,10],[6,4],[46,-15],[81,-43],[102,-23],[141,-46],[155,-25],[182,-35]];
function flare() {
  shine(0,0,12,'#ffb981'); star(0,0,4,7,1.55,ivory); dot(0,0,1.6,'#fff');
}
function swim(keep: Kept,phase: number,kick: number,bend: number,lift: number) {
  const swing = sin(phase), x = -222+13*swing*swing, y = -7+28*swing*(1-bend)+43*bend;
  at(74,36,() => keep.piece('fin',-158,-17,176,88,fin),-1.48+.18*sin(phase+.6),.74);
  at(x,y,() => keep.piece('flukes',-96,-87,110,112,flukes),(.27*cos(phase)-.39*swing)*(1-bend)-.52*bend,1,.82+.145*cos(phase));
  // The stroke travels from the trunk out to the flukes, which pitch a quarter stroke later.
  keep.piece('whale',-147,-75,368,145,leviathan);
  g.beginPath(); g.moveTo(-142,-9); g.bezierCurveTo(-179,-8,x+33,y+1,x+6,y-10);
  g.lineTo(x-6,y+5); g.bezierCurveTo(x+30,y+14,-175,13,-142,13);
  g.fillStyle = '#17153e'; g.fill();
  g.beginPath(); g.moveTo(-142,-9); g.bezierCurveTo(-179,-8,x+33,y+1,x+6,y-10);
  g.moveTo(x-6,y+5); g.bezierCurveTo(x+30,y+14,-175,13,-142,13);
  g.strokeStyle = ice; g.lineWidth = 1.6; g.stroke();
  g.beginPath(); g.moveTo(-142,10); g.bezierCurveTo(-175,10,x+29,y+11,x-4,y+2);
  g.strokeStyle = '#958bcf'; g.lineWidth = 4; g.stroke();
  for (let i=0; i<17; i++) {
    const u = hash(i);
    dot(lerp(-143,x,u),lerp(0,y,u*u*(3-2*u))+hash(i+29)*10-4,.4+hash(i+40)*.55,ice);
  }
  at(51,31,() => keep.piece('fin',-158,-17,176,88,fin),-.12+.32*sin(phase-.7)-kick*.19+.21*lift,1,.98+.21*cos(phase));
}

function boat() {
  path('M-34 -9Q0 -2 35 -12L24 2Q0 9 -24 4Z',ink,gold,1.2);
  path('M-30 -5Q1 1 30 -7M1 -7V-60L-27 -8M1 -60L29 -11',null,gold,.8);
  path('M-2 -51Q-22 -27 -22 -13L-1 -10Q-7 -26 -2 -51M4 -46L25 -15L4 -12Q10 -27 4 -46',down(-52,40,'#ff9762',ivory,'#ffb761'),ink,.8);
  path('M3 -60L-20 -56L1 -53Z','#ef597c');
  for (let j=-2; j<3; j++) dot(8*j,-1,1.25,gold);
  line(30,-11,30,-23,ink,1.7); box(27,-25,6,8,ivory,1,ink,1);
}
function corner(size: number) {
  box(2,2,68,68,null,18,'#887cbc',size);
  box(5,5,66,66,null,15,gold,1);
  poly([0,20,1,1,20,0,13,9,9,13],ink);
  star(7,7,4,7,2.2,gold); dot(18,3,1.6,ivory); dot(3,18,1.6,ivory);
}
const look: Look = {
  scene:'whale', name:'Star Whale', hint:'Notes trace constellations on a whale swimming through the northern lights.', grain:16,
  start(keep) {
    const stroke = new Spring(69,9), pressure = new Spring(32,8);
    let since = 10, phase = 0;
    return (v,m) => {
      const {t,dt,rush} = m;
      // She goes under fast, so that she bursts out while the hit still rings.
      since = m.drop ? 0 : since+dt; const age = since<.42 ? since*2.2 : since+.504;
      if (m.hit) stroke.v += 8*m.bass+3;
      const kick = stroke.to(0,dt), power = pressure.to(rush,dt);
      phase += dt*(1.03+.68*power+.36*kick);
      const glow = ease(age/.5)*(1-ease((age-3.48)/2.24));
      const high = 83+v.top*.48, deck = 256+v.top*.08;
      keep.still('sky',() => sky(v,high));
      faint(.085*power+.96*glow,() => at(450+sin(t*.43)*52,high+12*sin(t*.71),() =>
        keep.piece('aurora',-v.w/2-100,-345,v.w+200,531,() => curtain(v.w+200))));
      for (let i=0; i<21; i++) {
        const x = v.l+v.w*hash(i+100), y = v.top+(183-v.top)*hash(i);
        at(x+7*cos(t*.23+i),y+6*sin(t*.2+i),() => keep.piece('pin',-13,-13,26,26,flare),0,.24+m.band(i/21)*.94+.12*sin(t+i));
      }
      clouds(keep,v,t,0,deck-11,0);
      clouds(keep,v,t,1,deck+18,0);
      // Submerge, break the surface, then pitch nose first into the second splash.
      const under = ease(age/.91)*(1-ease((age-4.13)/1.36)), u = clamp((age-.73)/3.61);
      const leap = sin(PI*u)**2, rise = sin(TAU*u);
      const size = min(1.1,v.w/659)*(1-.29*under);
      const x = 484+17*sin(t*.31)+under*(-149+231*ease(u));
      const y = lerp(135+v.top*.39+8*sin(phase-.8)-4*kick,deck+66,under)-(210-v.top*.44)*leap+min(0,rise)*51;
      const pitch = lerp(-.091+.053*cos(phase),-.81*rise+.04*cos(TAU*u)*sin(PI*u),under)
          +.33*ease(age/.5)*(1-ease((age-.5)/.48))-.34*ease((age-4.13)/.54)*(1-ease((age-4.67)/.85));
      at(x,y,() => {
        swim(keep,phase,kick,abs(rise),leap);
        const link = max(rush,glow);
        for (let i=0; i<notes.length; i++) {
          const [a,b] = notes[i], n = m.band(i/notes.length);
          if (i) {
            const [c,d] = notes[i-1], q = clamp(.02+link*1.5-i*.039);
            line(c,d,a,b,'#bbddff77',.55);
            if (q) line(c,d,lerp(c,a,q),lerp(d,b,q),ivory,.7+.74*n);
          }
          at(a,b,() => keep.piece('pin',-13,-13,26,26,flare),0,.56+.18*sin(t+i)+n*1.33+glow*.46);
        }
        faint(.09+.23*m.voice,() => at(96,9,() => keep.piece('pin',-13,-13,26,26,flare),0,.58+m.voice*.54));
      },pitch,size);
      for (let i=0; i<7; i++) {
        const p = (t*.14+hash(i+67))%1;
        faint((.26+glow*.52)*sin(p*PI),() => at(v.r-p*v.w,v.top+hash(i+597)*v.h*.46+92*p,() => {
          keep.piece('streak',-12,-12,109,24,() => {
            poly([0,-.86,96,0,0,.86],lin(0,0,96,0,ivory,'#ffb7ce00')); flare();
          });
        },-.21,.42+power*.45));
      }
      if (age<5.7) for (let i=0; i<144; i++) {
        const p = (age-.92-hash(i+80)*2.09)/2.54;
        if (p<=0 || p>=1) continue;
        const a = hash(i+80), d = sin(PI*p);
        const px = 289+311*a+(hash(i)-.65)*535*p, py = deck-163*sin(a*PI)-d*(30+169*hash(i+908))+p*168;
        faint(min(1,d*3),() => at(px,py,() => {
          if (i%17) keep.piece('pin',-13,-13,26,26,flare);
          else keep.piece('galaxy',-46,-46,92,92,galaxy);
        },p*2+i,(.28+hash(i+98))*d,i%17 ? d : d*.36));
      }
      for (const [start,ox] of [[1.02,359],[3.18,571]]) {
        const a = (age-start)/1.29;
        if (a>0 && a<1) for (let j=0; j<10; j++) {
          const d = sin(a*PI);
          faint(.86*d,() => at(ox+(j%2 ? -1 : 1)*(23+a*(43+hash(j)*126)),deck+16-d*(18+hash(j+68)*46),
            () => keep.piece('cloud1'+j%3,-140,-94,280,196,() => bank(1,j%3)),.13*sin(j),.39*d,.76*d));
        }
      }
      const splash = (s: number) => ease((age-s)/.44)*(1-ease((age-s-.44)/1.28));
      clouds(keep,v,t,2,deck+54,splash(1)*.62+splash(3.34)*.92);
      const bx = 680+12*cos(t*.32), by = deck-5+4*sin(t*1.2)+kick*1.5;
      at(bx,by,() => {
        keep.piece('boat',-36,-63,74,73,boat);
        at(30,-21,() => keep.piece('lamp',-37,-37,74,74,() => shine(0,0,36,'#ff9644')),0,1+m.voice*.56);
        dot(30,-21,2.8,ivory);
      },.065*sin(1.2*t+1),.86);
      clouds(keep,v,t,3,353,.08*power);
      for (let i=0; i<31; i++) {
        const p = (t*.095+hash(i+944))%1;
        at(v.l+hash(i+619)*v.w+12*sin(t*.53+i),324-133*p,() => keep.piece('pin',-13,-13,26,26,flare),0,sin(p*PI)*(.39+.57*m.treb));
      }
    };
  },
  frame() { corner(3); }, panel() { corner(1); },
  seek({w,h,at:pos,wave,hover,t}) {
    const end = w*pos, mid = h*.5, n = Math.ceil(w/(h*.96));
    box(0,0,w,h,down(0,h,ink,'#332764'));
    box(0,0,end,h,'#9258cb73');
    if (wave?.length) for (let x=0; x<w; x+=3) {
      const a = wave[floor(x/w*wave.length)]*mid;
      box(x,mid-a,1.7,a*2,x<end ? '#f5bdff85' : '#a4c5fe42');
    }
    let y = mid;
    for (let i=1; i<=n; i++) {
      const x = w*i/n, prev = w*(i-1)/n, b = mid+(.5-hash(i))*h*.56;
      line(prev,y,x,b,'#8795cf',1);
      if (prev<end) line(prev,y,min(x,end),lerp(y,b,clamp((end-prev)/(x-prev))),ivory,2);
      star(x,b,4,h*.135,h*.04,x<=end ? gold : '#adbef6'); y = b;
    }
    if (hover>=0) line(w*hover,0,w*hover,h,'#ffdfea',1.4);
    line(end,0,end,h,gold,2);
    at(end,mid+sin(t*2)*.8,() => {
      path('M-14 2Q16 -19 19 -3C21 7 5 11 -14 4Q-24 12 -27 9L-19 1L-25 -7Q-16 -6 -14 2M4 4Q-1 13 -12 13L-6 5',ivory,ink,1.4);
      dot(12,0,1.8,ink);
    },-.1,h/34);
  },
  knob() {
    dot(0,0,28,down(-28,56,'#938ced',ink),gold,2);
    dot(0,0,23,null,'#988ad9',1);
    ell(0,0,30,11,null,ice,1.5,-.61);
    path('M7 -18A19 19 0 1 0 18 4A16 16 0 0 1 7 -18',down(-18,34,ivory,gold,'#f9a0b2'));
    star(10,-8,4,8,2,ivory);
  },
};
export default look;
