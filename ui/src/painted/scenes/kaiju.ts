import { abs, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lerp, lin, line, max, min, path, PI, poly, rad, rand, seed, sin, Spring, star, TAU, within, type Kept } from '../brush';
import type { Look, View } from '../look';

const ink = '#050e1f', teal = '#72ffef', hot = '#ff385c', white = '#fff8cb', amber = '#ffb24c';
function smooth(t: number) { t = clamp(t); return t*t*(3-2*t); }
function light(x: number,y: number,r: number,c: string) {
  dot(x,y,r,rad(x,y,r,c+'de',c+'52',c+'00'));
}
function sky(v: View) {
  seed(149);
  box(v.l,v.top,v.w,v.h,down(v.top,245-v.top,'#050d23','#144460','#37a4b0','#ff9e98'));
  const y = 119+v.top*.43;
  light(444,y,243,'#5ce2db');
  dot(444,y,101,down(y-101,178,'#b7fff3','#65e4d7','#ffa1aa'));
  for (let i=0; i<v.w/3; i++) {
    const x = v.l+rand()*v.w, h = v.top+rand()*(168-v.top), d = abs(x-450);
    const c = h<y-45 ? '#0b233c' : '#16425b';
    ell(x,h,rand()*126+19,rand()**3*17+.6,c+(d<150 ? '23' : '68'),null,0,-.06);
  }
  for (let i=0; i<v.w/8; i++) {
    const x = v.l+rand()*v.w, h = 125+rand()*118;
    ell(x,h,rand()*68,rand()*1.6,'#ffe3ca4d');
  }
  for (let i=0; i<2; i++) for (let x=v.l-13; x<v.r; x+=5+rand()*8) {
    const h = 25+rand()*47 + 48*clamp(abs(x-448)/231)*rand();
    box(x,247-h+i*14,10+rand()*10,h,i ? '#163952' : '#285974');
    box(x+3,242-h+i*14,5,8,i ? '#163952' : '#285974');
    for (let j=0; j<h/3; j++) if (rand()<.57) box(x+rand()*8,253-h+j*3,3,1,'#98fffabe');
  }
  box(v.l,145,v.w,121,down(145,103,'#ff998600','#ff6f826e'));
}
function armor() {
  path('M-272 196Q-251 65 -168 10Q-113 -42 -37 -41Q22 -47 43 6Q80 64 40 196Z',lin(-150,-4,61,125,'#366877','#142741','#0d1428',ink),teal,1.7);
  for (let i=0; i<8; i++) at(-201+i*26,65-i*9,() => {
    path('M20 -30Q-44 -18 -60 79Q-45 48 13 44L40 12Z',lin(-46,-10,47,53,'#458497','#182d46',ink),ink,2.6);
    path('M17 -28Q-43 -16 -56 66Q-32 -1 17 -28','#4eb7b6');
    path('M-37 37Q-18 3 13 0Q-14 -2 -37 37','#446e86');
    path('M-24 39L-4 16L14 12L-4 22Z','#ff425a');
  },-.18+i*.07);
  for (let i=0; i<5; i++) at(-9,56+i*17,() => {
    path('M-46 -12Q20 11 55 -9Q35 11 -21 13L-54 1Z',down(-9,17,'#442638','#101328'),ink,2);
    path('M-20 4Q33 6 54 -8Q35 8 -20 4','#d3444f');
  });
}
function plate(lit: boolean) {
  const d = 'M-21 22Q-26 -10 -51 -38L-25 -29L-16 -41L-10 -26Q8 -25 22 5Z';
  path(d,lit ? down(-40,53,white,'#ff6736','#fa1247','#8b1548') : lin(-36,-28,40,44,'#487784','#17334b',ink),lit ? '#ffcf91' : '#071122',2);
  path('M-50 -37Q-15 -14 -18 17L-12 5L-14 -13L-3 -1L-11 -23L-16 -39L-24 -26Z',lit ? white : '#65d4d2');
  path('M-6 -22L12 -4L0 -8L-8 -6Z',lit ? '#ffbd65' : '#338292');
  if (lit) light(-19,-21,42,'#ff532d');
}
function antler() {
  path('M7 7C-22 13 -102 -27 -125 -83Q-105 -62 -82 -59L-73 -87Q-66 -52 -48 -47L-42 -64Q-30 -26 12 -23Z',down(-84,85,'#5ba6aa','#244962','#121832',ink),ink,2.6);
  path('M-124 -82L-82 -59L-73 -87Q-74 -54 -66 -47Q-108 -58 -124 -82M-48 -47L-42 -64L-36 -48L-41 -53L-44 -39Q-24 -25 6 -20L-7 -15Q-31 -22 -48 -47',teal);
  path('M-105 -61Q-51 -15 -7 -9Q-48 -10 -105 -61','#3f8092');
  path('M-79 -45Q-54 -26 -24 -20L-41 -22Z',hot);
}
function jaw() {
  path('M-23 4Q12 4 35 9Q80 12 104 -2Q87 25 69 31L46 34L33 45L18 33L-10 26Z',down(3,40,'#ba2750','#452139',ink),ink,2.5);
  path('M-9 13Q60 34 103 -2L86 18L71 21L65 27L34 30L46 23Q8 30 -9 13','#384f69');
  path('M24 31L59 30L46 34L35 42Z','#f66066');
  for (let i=0; i<11; i++) {
    const x = 12+i*8, y = 10-9*(i/10)**4, h = 7+hash(i)*10+(i===10 ? 14 : 0);
    poly([x-4,y+2,x+4,y,x+(i===10 ? 5 : -5),y-h],down(y-h,h,white,'#ffa980','#bf3052'),ink,.72);
  }
  path('M0 5Q53 19 97 0Q73 20 0 9','#ff5367');
}
function skull() {
  at(36,-29,antler,.33,.82);
  path('M-81 32Q-51 -36 -11 -48L37 -58L63 -40L90 -36L101 -44L109 -34L121 -33L132 -20L126 -2L116 -9L85 -6L64 -3L30 -5L9 31L-33 47Z',lin(-15,-57,12,80,'#438292','#1d3d56','#0a182e',ink),ink,3);
  path('M-12 -47L38 -58L64 -40L89 -36L101 -44L110 -34L121 -33L132 -20L111 -28L101 -35L96 -30L58 -36L36 -51L11 -42Z',teal);
  path('M18 -35L61 -29L73 -20L59 -14L17 -13L-13 -25Z',ink);
  path('M-9 -45Q33 -47 68 -23Q36 -30 13 -30Z','#3b6c7b');
  path('M84 -31L98 -20L116 -24L102 -14L77 -18L69 -24Z','#325067');
  path('M104 -26L117 -28L111 -23Z',ink);
  path('M33 -6L80 -11L119 -15L129 -7L117 -7L63 -1L25 6Z','#e24458');
  for (let j=0; j<12; j++) {
    const x = 39+7.7*j, y = -4-j*.55, h = 7+hash(j+23)*9+(j===9 || j===11 ? 14 : 0);
    poly([x-4,y,x+4,y-1,x-1,y+h*.74,x-6,y+h],down(y,h,'#c13b58','#ffb88a',white),ink,.7);
  }
  path('M22 -1Q63 -11 127 -12L119 -8Q60 -6 22 2','#ff8473');
  at(-3,-32,antler,-.116,1.07);
  for (let i=0; i<3; i++) at(12-i*10,4-i*15,() => {
    path('M15 -13Q-31 -27 -93 26Q-71 19 -60 25L-69 36Q-16 27 15 -13',lin(-40,-10,15,37,'#4c8396','#142745',ink),ink,2.2);
    path('M6 -13Q-39 -14 -86 23Q-39 -6 6 -13','#6fd2cf');
    path('M-18 1L-42 9L-58 20L-37 15Z','#b7314c');
  },.13+i*.21,1-i*.09);
  for (const [x,y,s] of [[51,-20,1],[27,-24,.62],[11,-25,.41]]) at(x,y,() => {
    light(0,0,25,'#ff401f');
    path('M-13 -3Q-5 1 12 -1Q6 11 -13 -3','#ffb323',hot,1);
    path('M-8 -1L10 0Q4 7 -8 -1',white);
    ell(4,1,1.2,3.2,ink);
  },.18,s);
  path('M-9 -35L38 -33L65 -20L32 -28L1 -28Z','#478d99');
  for (let i=0; i<24; i++) {
    const x = 72+hash(i)*49;
    ell(x,-16-hash(i+11)*9,1.1,.7,'#80efdf89');
  }
}
function lure() {
  path('M57 -38C101 -117 175 -101 167 -57Q163 -94 132 -87Q93 -79 71 -38Z',ink,teal,1.4);
  path('M69 -50Q111 -106 151 -88Q111 -99 69 -50',hot);
  light(167,-53,28,'#ff4837'); dot(167,-53,7,amber,hot,2);
  path('M167 -62Q157 -49 167 -47Q175 -49 167 -62',white);
}
function feeler() {
  path('M0 0Q30 22 11 58Q-2 81 34 96Q-6 85 5 57Q17 27 -8 4Z',down(0,90,'#324b61',ink,'#c03150'),ink);
  path('M1 6Q23 32 8 60',null,'#fb686e',1);
}
function chopper() {
  path('M-18 -6L-13 -1L-2 -3Q8 -8 13 2L10 5L0 5L-3 1L-16 1Z',ink);
  path('M5 -3Q10 -3 11 1H5Z',teal);
  line(1,4,-1,7,ink,1); line(8,4,9,7,ink,1); line(-4,7,12,7,ink,1);
  line(3,-3,3,-7,ink,2); dot(-17,-5,1.5,hot);
  light(10,4,5,'#ffb648'); dot(10,4,1.4,white);
}
function spotlight() {
  poly([-1,0,-26,159,26,159,1,0],down(0,159,'#fbffffe6','#99ffff48','#b4feff00'));
}

const quay = 261, width = 25;
function towers(v: View) {
  const a = [];
  for (let i=floor((v.l-450)/width)-1; 450+i*width<v.r+30; i++) {
    const x = 450+i*width, d = clamp((abs(x-449)-102)/164);
    const h = 23+floor(hash(i+9)*31+d*(41+76*hash(i+38)));
    a.push({i,x,h,color:[hot,teal,amber,'#82befd'][floor(hash(i)*4)]});
  }
  return a;
}
type Towers = ReturnType<typeof towers>;
function city(blocks: Towers,v: View) {
  seed(701);
  for (const {i,x,h,color} of blocks) {
    const y = quay-h, c = i%3 ? '#0b1830' : '#102743';
    if (i%3) {
      box(x+4,y-6,15,7,c);
      box(x+6,y-10,8,7,c);
      line(x+10,y-8,x+10,y-23,ink,1); dot(x+10,y-23,1.2,hot);
      light(x+10,y-23,5,hot);
    }
    box(x,y,24,h,c); box(x+18,y,6,h,ink);
    box(x,y,24,1.1,color); box(x+18,y,1,h,color+'68');
    for (let n=0; n<floor(h/4); n++) {
      for (let k=0; k<4; k++) box(x+1.6+k*4.2,y+2+4*n,3,1.8,rand()<.32 ? color+'ae' : '#22507366');
      if (n%3===0) box(x+20,y+3+n*4,3,1.5,color+'91');
    }
    if (!(i%4)) {
      for (let n=0; n<4; n++) box(x-1,y+4*n,26,2,color);
      box(x+3,y+18,2,h-18,color);
    } else if (h>77) {
      box(x+14,y+10,8,38,color,1,ink,1);
      for (let n=0; n<5; n++) {
        star(x+18,y+15+7*n,4,3,1.5,ink);
        light(x+18,y+14+n*7,13,color);
      }
    }
  }
  box(v.l-22,217,v.w+44,43,down(217,43,'#ff425b00','#fb506455'));
  for (let x=v.l-21; x<v.r+21; x+=14) {
    const y = 241+rand()*14;
    box(x,y,16,quay-y,ink);
    for (let j=0; j<5; j++) box(x+3*j,y+2,2,rand()*7,rand()<.4 ? amber : teal);
  }
  box(v.l-23,254,v.w+46,8,ink);
  for (let x=v.l-21; x<v.r+21; x+=9) {
    light(x,256,6,'#ff572e'); box(x-1,255,2,2,white);
  }
}
function water(v: View,blocks: Towers) {
  seed(501);
  box(v.l,quay,v.w,74,down(quay,74,'#164561','#081a30',ink));
  for (const {x,color} of blocks) {
    const h = 25+rand()*56;
    box(x,quay,17,h,down(quay,h,color+'88',color+'00'));
    for (let j=0; j<72; j++) {
      const d = rand()*h;
      box(x+rand()*24-6,quay+d,rand()*15+.6,.5+rand()*1.3,rand()<.59 ? '#05152bd4' : color+'a2');
    }
  }
  box(v.l,quay,v.w,74,down(quay,74,'#05142900','#050f2377','#040c1dec'));
}
function crane() {
  path('M-9 47L8 -41L23 47M-40 -20L88 -47L91 -42L-37 -14ZM-19 -20L7 -56L76 -45M7 -56V-34M47 -32V-10M52 -33V-10',null,ink,2.5);
  for (let j=0; j<13; j++) poly([-36+9*j,-21-1.9*j,-30+9*j,-17-1.9*j,-27+9*j,-23-1.9*j],null,ink,1.6);
  for (let j=0; j<7; j++) line(6-j*2,-31+10*j,11+j*2,-21+10*j,ink,2.6);
  box(-40,-19,24,11,ink); box(0,-33,21,16,ink); box(41,-11,18,11,ink);
  box(12,-31,7,4,amber); dot(7,-56,1.7,hot); light(7,-56,7,hot);
}
function dock(v: View) {
  for (const s of [-1,1]) at(450+s*v.w/2,312,() => {
    at(19,-92,crane,0,1.21);
    path('M0 -68L24 -60L31 -18L97 -12L116 14L192 26H0Z','#030819');
    for (let x=15; x<133; x+=26) { box(x,-25+x*.23,7,52,ink); box(x,-25+x*.23,7,1,teal); }
    for (let j=0; j<5; j++) line(13+j*26,-23+j*6,43+j*26,-17+j*6,'#050916',3);
  },0,-s,1);
}
function plume() {
  seed(33);
  for (let i=0; i<33; i++) {
    const x = rand()*35-17, y = rand()*31-16;
    dot(x,y,14,rad(x,y,14,'#fff8da61','#ffc4b100'));
  }
}
function laser(w: number) {
  seed(811);
  box(0,-74,w,148,down(-74,148,'#fa143100','#ff184ea6','#fff8c9','#ff194fab','#ff263100'));
  g.globalCompositeOperation = 'destination-in';
  box(0,-74,w,148,lin(0,0,71,0,'#fff0','#fff'));
  g.globalCompositeOperation = 'source-over';
  poly([0,-10,w,-76,w,76,0,10],'#ff2256');
  poly([0,-8,w,-59,w,59,0,8],'#ffb432');
  poly([0,-6,w,-46,w,46,0,6],'#ffffdc');
  for (let i=0; i<48; i++) {
    const x = rand()*w, y = (i%2 ? 1 : -1)*(.069*x+rand()*32);
    poly([x,y,x+140,y*1.25,x+12,y+1.8],i%3 ? white : hot);
  }
}
function trim(w: number) {
  box(3,3,69,69,null,3,'#25405b',w+2); box(3,3,69,69,null,3,teal,w);
  poly([1,21,1,1,21,1],ink,hot,1.5);
  for (let i=0; i<3; i++) line(3,8+i*5,8+i*5,3,hot,2.5);
}
const look: Look = {
  scene:'kaiju', name:'Kaiju Hour', hint:'Harbour lights follow the notes. The creature behind them is charging its beam.', grain:18,
  start(keep) {
    const mouth = new Spring(142,15), stomp = new Spring(75,10), wake = new Spring(18,7);
    let since = 9, last = 0, blocks: Towers = [];
    return (v,m) => {
      const {t,dt,rush} = m;
      // The whole charge fits in the third of a second after the hit, so the beam goes off with the music.
      since = m.drop ? 0 : since+dt; const age = since<.34 ? since*4.5 : since+1.19;
      if (m.hit) stomp.v += 6*m.bass+1;
      const beat = stomp.to(0,dt), breath = sin(t*1.48), voice = mouth.to(m.voice,dt), build = wake.to(rush,dt);
      const envelope = (a: number,b: number,c: number,d: number) => smooth((age-a)/(b-a))*(1-smooth((age-c)/(d-c)));
      const rear = envelope(.23,1.28,3.37,4.73), burn = envelope(.27,1.64,3.27,3.89);
      const fire = envelope(1.5,1.67,3.13,3.55), recoil = envelope(1.5,1.71,1.71,2.15);
      const sink = envelope(3.57,4.55,4.55,5.75), prep = envelope(0,.33,.33,.76);
      const dx = 3*sin(t*.5)+fire*(1.6*sin(t*37)+1.1*cos(t*29)), dy = 1.3*cos(t*.51)+fire*1.6*sin(t*34);
      const base = 151+v.top*.34, size = min(1.26,1-v.top*.0022);
      if (last!==v.w) { blocks = towers(v); last = v.w; }
      keep.still('sky',() => sky(v));
      faint(.13*build+.76*burn,() => keep.still('red',() => {
        box(v.l,v.top,v.w,v.h,down(v.top,v.h,'#b52e4d','#ff494d','#ffc068'));
        seed(14);
        for (let i=0; i<v.w/7; i++) ell(v.l+rand()*v.w,v.top+rand()*v.h*.57,rand()*141,rand()*12,'#690d4242',null,0,-.12);
      }));
      const hx = 450+dx+5*sin(t*.68)-51*rear-16*recoil+11*prep, hy = base+dy+5*breath-6*beat-21*rear+26*sink+12*prep;
      at(hx,hy,() => {
        keep.piece('body',-280,-55,354,255,armor);
        for (let i=0; i<9; i++) {
          const x = -242+i*24, y = 80-i*23+i*i*.995;
          const q = clamp(.08+.21*m.band(i*.09)+max(build*1.12-i*.108,burn*2-i*.112)
            +.4*envelope(.02+i*.094,.18+i*.094,.23+i*.094,.49+i*.094));
          at(x,y,() => {
            keep.piece('plate',-54,-44,79,69,() => plate(false));
            faint(q,() => keep.piece('molten',-64,-66,92,98,() => plate(true)));
          },-.74+i*.113-.07*breath-.28*q,.74+i*.059);
        }
        at(0,0,() => {
          const open = .123+.255*voice+.044*breath+.071*build+.49*burn;
          at(21,1,() => {
            g.beginPath(); g.moveTo(-22,-7); g.lineTo(82,-7);
            g.quadraticCurveTo(37,4,78*cos(open),78*sin(open)+10); g.lineTo(-18,29);
            g.fillStyle = '#370f26'; g.fill();
            faint(.6+voice,() => at(25,5,() => keep.piece('fire',-65,-65,130,130,() => light(0,0,64,'#ff2738')),0,.48,.22+open*.53));
            at(0,0,() => keep.piece('jaw',-26,-37,136,87,jaw),open);
          });
          for (let i=0; i<3; i++) at(-17+i*16,25,() => keep.piece('barb',-13,-3,53,106,feeler),.46+.23*sin(t*2+i)+rear*.5,.78+i*.16);
          keep.piece('skull',-138,-145,279,205,skull);
          at(62,-39,() => at(-62,39,() => keep.piece('lure',53,-112,144,85,lure)),.07*sin(t*2.1)+.073*beat+.14*rear);
          const charge = envelope(.55,1.51,3.24,3.74);
          at(87,21,() => {
            faint(charge,() => {
              keep.piece('fire',-65,-65,130,130,() => light(0,0,64,'#ff2738'));
              star(0,0,9,(32+fire*18)*charge,(16+fire*4)*charge,amber,null,0,t*1.84);
              dot(0,0,(13+fire*6)*charge,white);
              for (let i=0; i<15; i++) {
                const p = (t*1.8+hash(i))%1, a = i*4.1+p;
                dot(p*78*cos(a),p*78*sin(a),2*(1-p),white);
              }
            });
            if (fire>0) {
              at(0,0,() => keep.piece('laser',-1,-85,v.w+140,170,() => laser(v.w)),0,smooth((age-1.5)/.14),fire*(1.18+.06*sin(t*17)));
              for (let j=0; j<5; j++) {
                const p = (t*1.7+j*.2)%1;
                faint(fire*sin(p*PI),() => ell(14+p*v.w*.55,0,5+p*16,22+71*p,null,white,2));
              }
            }
          },-.082+.11*open-.092*burn);
        },.026*breath+.07*prep-.32*rear-.06*recoil+.147*fire+.1*sink-.07*voice);
      },0,size);
      const steam = envelope(3.17,3.75,4.41,5.64);
      if (steam) for (let i=0; i<17; i++) {
        const u = (age*.61+hash(i))%1;
        faint(steam*sin(PI*u)*.58,() => at(hx+98+(hash(i+26)-.3)*79+u*39,hy+29-u*108,
          () => keep.piece('steam',-33,-33,66,66,plume),i+u,.45+u));
      }
      for (let j=0; j<3; j++) {
        const side = j===1 ? 1 : -1, x = 450-side*(186+37*sin(j*7+t*.32)+j*34)+dx*1.5;
        const y = lerp(46+v.top*.46+17*cos(t*.7+j)+j*27,
          j===1 ? 32+v.top*.46 : v.top-87-j*56,rear);
        at(x,y,() => {
          at(10,4,() => keep.piece('spot',-27,0,54,160,spotlight),-.41-.35*sin(t*1.1+j));
          keep.piece('heli',-20,-10,40,22,chopper);
          const a = 18*(.4+.6*abs(cos(t*18)));
          line(3-a,-7,3+a,-7,ink,1.3);
        },.08*sin(j+t),side*(.68+j*.2),.68+j*.2);
      }
      at(dx*1.27,0,() => {
        keep.piece('city',v.l-20,40,v.w+40,225,() => city(blocks,v));
        for (const {i,x,h,color} of blocks) {
          const n = m.band(clamp(.5+(x-450)/v.w)), a = floor(n*(h-7)/4);
          const burst = envelope(1.53+hash(i)*.42,2+hash(i)*.42,2.18+hash(i)*.42,3+hash(i)*.42);
          if (burst) faint(burst*.92,() => {
            g.fillStyle = '#fffbab';
            for (let j=0; j<h-13; j+=5) g.fillRect(x+2,quay-h+3+j,14,2.3);
          });
          if (!a) continue;
          g.fillStyle = color;
          for (let j=0; j<a; j++) g.fillRect(x+2,quay-4-j*4,14,2.23);
          g.fillStyle = white; g.fillRect(x+2,quay-a*4,14,1.3);
        }
      });
      keep.still('water',() => water(v,blocks));
      for (let i=0; i<v.w/7; i++) {
        const p = (t*.34+hash(i+46))%1;
        g.fillStyle = i%2 ? '#75f7ff97' : '#ff90789c';
        g.fillRect(v.l+hash(i)*v.w+6*cos(t*3+i),quay+57*p,14*sin(p*PI)*(.3+m.band(hash(i))),1.2);
      }
      faint(fire*.55,() => keep.still('reflection',() => {
        box(v.l,88,v.w,246,down(88,246,'#ff9b6200','#ff5458b9','#ffca4e'));
        seed(6);
        for (let i=0; i<v.w*.52; i++) box(v.l+rand()*v.w,quay+rand()*71,rand()*36,1+rand(),white);
      }));
      if (age>1.53 && age<4.1) for (let i=0; i<215; i++) {
        const b = blocks[floor(hash(i+63)*blocks.length)], u = (age-1.53-hash(i+54)*.72)/1.76;
        if (u<0 || u>1) continue;
        const q = sin(PI*u);
        const x = b.x+6+(hash(i)-.5)*u*156, y = quay-b.h*.78-188*u*hash(i+7)+236*u*u;
        if (i%3===0) at(x,y,() => keep.piece('glass',-7,-7,14,14,() => {
          light(0,0,7,hot); poly([-4,-1,5,-2,0,2],white);
        }),i+u*6,1.18*q);
        else { g.fillStyle = i%2 ? white : amber; g.fillRect(x,y,3.7*q,2*q); }
      }
      keep.still('dock',() => dock(v));
      for (let j=0; j<2; j++) {
        const length = j ? 19 : 10, speed = j ? 512 : 337;
        g.beginPath();
        for (let i=j; i<v.w*(j ? .175 : .62); i++) {
          const p = (t*speed/(v.h+31)+hash(i+112*j))%1;
          const y = v.top-30+p*(v.h+31), x = v.l+((hash(i+39)*v.w+(1-p)*v.h*.29)%v.w);
          g.moveTo(x,y); g.lineTo(x-length*.29,y+length);
        }
        g.strokeStyle = j ? '#ceffff52' : '#b8eeff35'; g.lineWidth = j ? .87 : .55; g.stroke();
      }
    };
  },
  frame() { trim(2); }, panel() { trim(.9); },
  seek({w,h,at:pos,wave,hover,t}) {
    const end = pos*w, step = max(5,h*.228);
    box(0,0,w,h,down(0,h,'#080d22','#263150'));
    const buildings = (on: boolean) => {
      for (let x=0; x<w; x+=step) {
        const loud = wave?.length ? wave[floor(x/w*wave.length)] : .42;
        const y = h*(.82-.62*loud-.25*hash(x));
        box(x,y,step-1,h-y,on ? '#187688' : '#111b32');
        box(x+step*.32,y-step*.22,step*.4,step*.22,on ? teal : '#3b5268');
        for (let j=y+2; j<h; j+=3) box(x+1,j,step-3,1.4,on ? teal : '#3d5273');
      }
    };
    buildings(false); within(0,0,end,h,() => buildings(true));
    if (hover>=0) line(hover*w,0,hover*w,h,teal,1.5);
    line(end,0,end,h,hot,2.6);
    at(end,h*.47+sin(t*5),() => {
      path('M-21 7L-14 3L-15 -4L-9 -2L-11 -10L-5 -8L-9 -16L-1 -11L7 -13L14 -6L8 -5L10 0L5 -1L7 9L-8 10Z',hot,ink,1.8);
      dot(5,-8,1.8,white);
      for (const j of [-1,1]) box(j*5-3,7+j*2*sin(t*7),6,6,hot,1,ink);
    },0,h/36);
  },
  knob() {
    dot(0,0,28,down(-28,56,'#486d83',ink),teal,1.8);
    for (let i=0; i<12; i++) at(0,0,() => box(-2,-26,4,4,i%2 ? hot : teal),i*TAU/12);
    dot(0,0,19,ink,hot,2); light(0,0,19,hot);
    path('M-16 -7Q0 -1 16 -7Q5 16 -16 -7',amber,white,1.4); ell(2,0,2,8,ink);
  },
};
export default look;
