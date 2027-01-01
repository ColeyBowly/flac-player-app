import { abs, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lin, line, max, min, path, PI, poly, rad, sin, Spring, star, TAU, type Kept } from '../brush';
import type { Look, Moment } from '../look';

const coal = '#070e15', mint = '#b3ffdb', fire = '#ff7330', gold = '#ffca74', steel = '#839e99';
const iron = (x: number,w: number) => lin(x,0,w,0,'#162832','#849e94','#33464a','#111b22',coal,'#875436');
const bronze = (y: number,h: number) => down(y,h,'#ffe2a0','#a16639','#503123','#ed9046');
function bolt(x: number,y: number,r=2) {
  dot(x,y+.6,r+.6,coal); dot(x,y,r,'#a17951'); dot(x-.25*r,y-.35*r,.47*r,'#ffe0a1');
}
function storm(half: number,top: number,bottom:number) {
  box(79-half,top,half*2,bottom-top,down(min(top,-70),267-min(top,-70),'#050c18','#143443','#337573','#aee6ba','#244a47'));
  const x = 79-min(half*.56,248), y = 105+top*.17;
  dot(x,y,160,rad(x,y,160,'#fdffbf','#bcffbe55','#9fffc000'));
  dot(x,y,72,down(y-72,144,'#edffd7','#94dfbc'),mint,1.5);
  for (let i=0;i<38;i++) {
    const a = hash(i)*TAU, r = hash(i+3)*61;
    dot(x+r*cos(a),y+r*sin(a),hash(i+71)*10,'#52987c24');
  }
  for (let j=0;j<3;j++) for (let i=0;i<half/13;i++) {
    const xx = 79+(hash(i+j*12)*2-1)*half, yy = top+hash(i+j*85+91)*(168-top)-j*45;
    at(xx,yy,() => path('M-152 8L-42 1Q-31 -13 -10 -9Q13 -43 56 -19Q79 -22 99 -10L174 -12L73 0L-63 9L8 2Z',
      ['#30656386','#153749bb','#0e2031cc'][j]),-.07,.35+hash(i+16)*1.6,.22+hash(i+89)*1.1);
  }
  for (let j=0;j<3;j++) {
    const p = [79-half,235];
    for (let x=79-half;x<half+105;x+=6) {
      const y = 160+17*j+14*sin(x*.022+j)-19*hash(floor(x/22)) - abs(x-270)*.04;
      p.push(x,y,x+3,y-hash(x)*23,x+5,y+1);
    }
    p.push(half+110,235); poly(p,['#396866','#215052','#133139'][j]);
  }
  box(79-half,145,half*2,bottom-145,down(145,180,'#7abc9f00','#48847794','#142329',coal));
  for (let i=0;i<390;i++) {
    const x = 79-half+hash(i)*half*2, y = 188+hash(i+19)*(bottom-188);
    line(x,y,x+(x-355)*.09,y+(y-170)*.09,i%4?'#08111b55':'#a9d9bd33',hash(i+23)*1.5);
  }
}
function lightning() {
  const p = [0,-320,-32,-137,-19,-143,-51,-66,-38,-73,-61,-22,-66,-25,-91,17,-66,-11,-75,13,-55,-18,-56,-13,-28,-70,-19,-83,-36,-75,-9,-151,-24,-144];
  poly(p,'#ceffe5'); poly([-33,-79,-89,-63,-82,-55,-121,-49,-87,-57,-92,-63,-37,-85],'#ceffe5');
  poly([-17,-132,5,-99,24,-98,43,-71,26,-101,9,-102],'#ceffe5');
}
function tree() {
  path('M-30 1L-9 -8L-5 -49L-22 -73L-62 -97L-72 -122L-57 -99L-32 -89L-44 -119L-38 -142L-39 -118L-21 -84L-4 -68L1 -97L-16 -149L4 -124L21 -178L10 -105L6 -78L37 -102L42 -148L47 -119L68 -134L45 -108L41 -94L7 -60L12 -10L32 1Z',coal);
  path('M-4 -79L-1 -96L-13 -139M10 -112L32 -134L36 -163M-21 -84L-60 -110L-64 -140M41 -95L76 -105L88 -128M-7 -44L-38 -58L-47 -72',null,coal,2);
  path('M-4 -7L2 -57L-18 -78L0 -57L4 -94M38 -98L12 -72',null,'#42736b',1.3);
}
function pole() {
  box(-4,-204,8,209,coal); line(-3,-200,-3,0,steel);
  for (const y of [-191,-171]) {
    box(-34,y,68,5,coal); line(-22,y,0,y+17,coal,3); line(22,y,0,y+17,coal,3);
    for (const i of [-29,-14,14,29]) box(i-2,y-7,4,8,coal,1,steel,.7);
  }
}
function stone() {
  path('M-26 0V-7H-20V-49Q0 -72 20 -49V-7H26V0Z',coal,'#41635d',1.5);
  path('M0 -49V-20M-10 -41H10',null,'#36514b',4);
  for(let i=0;i<3;i++) line(-10,-15+i*3,10,-15+i*3,'#36514b');
}
function pass(keep: Kept,road: number,half: number) {
  // Every point on a tie is projected at the same reciprocal distance.
  const point = (x: number,y: number,k: number) => [355+(x-355)*k,170+(y-170)*k];
  const tie = (k: number) => [...point(-134,302,k),...point(99,270,k)];
  for(let i=0;i<33;i++) {
    const z = (i+road%1)*.135;
    if(z<.36) continue;
    const [x,y,X,Y] = tie(1/z), [a,b,A,B] = tie(1/(z+.06));
    poly([x,y,X,Y,A,B,a,b],'#101317','#654e3b',.8/z);
  }
  for(const x of [-86,66]) {
    const y = 281-x*.135;
    poly([...point(x-5,y,2.4),...point(x+5,y,2.4),355,170],coal);
    poly([...point(x-5,y-6,2.4),...point(x+5,y-6,2.4),355,170],steel);
    poly([...point(x-5,y-6,2.4),...point(x-3,y-6,2.4),355,170],mint);
  }
  for(const s of [-1,1]) {
    for(let i=9;i>=0;i--) {
      const step=road/4+s*.37+1, k=1/((i+step%1)*.66+.01);
      const [x,y] = point(s<0?-252:508,268,k);
      if(x<79-half-140*k||x>79+half+140*k||k>4) continue;
      const j = i-floor(step);
      faint(min(1,k*2),() => {
        at(x,y,()=>keep.piece('stone',-27,-63,55,65,stone),.2*sin(j),k*.78);
        if(j%2) at(x+s*48*k,y-3*k,()=>keep.piece('tree',-92,-181,182,185,tree),.15*sin(j),k*s,k);
      });
    }
    const step=road/10+(s<0?.31:0);
    for(let i=5;i>=0;i--) {
      const z=(i+step%1)*1.23+.01,k=1/z;
      const [x,y] = point(s<0?-155:461,262,k);
      if(k<6) at(x,y,()=>keep.piece('pole',-36,-205,72,213,pole),0,k);
      const [a,b]=point(s<0?-155:461,262,1/(z+1.23));
      for (const off of [-28,28]) {
        g.beginPath();g.moveTo(x+off*k,y-196*k);g.quadraticCurveTo((x+a)/2+off*k*.55,(y+b)/2-78*(k+1/(z+1.23)),a+off/(z+1.23),b-196/(z+1.23));g.strokeStyle=coal;g.lineWidth=.8;g.stroke();
      }
    }
  }
}


function wheel() {
  dot(0,0,40,coal,'#bc784a',3); dot(0,0,36,null,'#4b5d5d',4);
  for (let i=0;i<14;i++) at(0,0,() => {
    poly([-2,-7,-3,-34,3,-34,2,-7],bronze(-34,27),coal,1); bolt(0,-39,1.6);
  },i*TAU/14);
  path('M-34 -5Q-31 -31 0 -35L3 -25Q-20 -21 -24 -4Z',steel,coal,2);
  dot(0,0,12,bronze(-13,26),coal,2); dot(0,0,6,coal);
}
function stack() {
  path('M-17 0L-12 -26L-25 -46V-56H25V-46L12 -26L17 0Z',iron(-24,49),coal,2.8);
  for(const [y,w] of [[-54,28],[-45,25],[-29,15],[-7,18]]) box(-w,y,w*2,5,bronze(y,5),1,coal,1.5);
  for(let i=-3;i<=3;i++) bolt(i*6,-40,1.5);
}
function boiler() {
  path('M156 91L244 116L258 185L184 198L118 154Z',coal,steel,1.6);
  path('M204 101L243 112V168L204 170Z','#663223','#efaa58',1.5);
  for(let i=0;i<3;i++) at(211+11*i,111+3*i,()=>{
    box(-4,0,8,32-3*i,down(0,31,gold,fire,'#ac2717'),4,coal,2);
    line(-4,14,4,14,coal,2); line(0,1,0,25,coal);
  });
  path('M129 91Q154 62 199 88L253 107L246 117L193 102L150 110Z',iron(126,110),coal,3);
  path('M137 87Q156 70 195 85L251 105',null,mint,2);
  path('M13 63L192 103Q216 114 207 171L22 213Z',down(64,140,steel,'#132932',coal,'#3f302a',coal),coal,3);
  for(const x of [167,123,80]) at(x,69+x*.21,()=>{
    path('M-10 -1Q28 15 18 104H8Q20 19 -19 -2Z',iron(-5,25),coal,1.6);
    for(let y=18;y<94;y+=10) bolt(11+4*sin((y-20)*.031),y,1.3);
  },0,1,1-x/407);
  for(const [x,y,k] of [[154,97,.63],[100,87,.78],[40,73,1]]) at(x,y,stack,0,k);
  for(let i=0;i<3;i++) {
    box(76+i*6,41+i*5,5,49,iron(76+i*6,5),0,coal);
    box(75+i*6,41+i*5,7,7,gold,1,coal);
  }
  for (const y of [105,112,155]) {
    const p=[57,y+10,90,y,200,y+(142-y)*.39,213,y+(142-y)*.39+10,244,y+(142-y)*.39+12];
    poly(p,null,coal,7); poly(p,null,bronze(y,17),4); poly(p.map((v,i)=>v-(i%2)),null,'#f7d69c',.8);
  }
  for(let i=0;i<16;i++){
    const x=96+i*6.4,y=148-i*.12,h=24-i*.52;
    box(x,y-h-1,5.3,h+2,coal,2,'#695344',.8);
    line(x+1,y-h,x+1,y,'#254243');
  }
  path('M54 161L253 170V184L56 204Z',coal,'#72462c',2);
  for(let i=0;i<24;i++) bolt(83+i*7,172+i*.19,1.45);
  path('M59 166L249 171M64 183L250 177',null,gold,1.3);
  path('M43 183L243 181L244 202L48 249Z',coal);
}
function plough() {
  path('M-93 203L91 186L99 215L-100 245Z',iron(-94,190),coal,4);
  path('M-99 233Q-96 255 -138 278L-138 291L-41 301L93 264L96 251Q76 242 82 207Z',coal,'#725039',2);
  for(let i=-5;i<=5;i++) {
    const x=i*16-8, X=i*22-30, y=222-x*.13, Y=291-abs(i)*(i<0?2:6);
    g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x-14,y+30,X,Y);
    for(const [color,w] of [[coal,17],['#94765a',12],['#314047',8],['#111a21',5]] as const) {
      g.strokeStyle=color;g.lineWidth=w;g.stroke();
    }
  }
  path('M-139 277L-36 287L95 249L94 262L-39 302L-140 289Z',bronze(258,45),coal,3);
  path('M-138 280L-36 290L94 252',null,'#ffe8a4',1.4);
  for(let i=-5;i<=5;i++) bolt(-36+i*19,295-abs(i)*(i<0?1.9:5.7));
  for(const s of [-1,1]) at(s*83,218-s*10,()=>{
    dot(0,0,18,iron(-18,36),coal,3); dot(0,0,13,coal,gold,1.6);
    dot(0,0,9,rad(0,0,10,'#fffdd2',fire,'#922a0c'));
  });
}
function tooth(i: number) {
  const h = abs(i)===3?22:14+hash(i)*4;
  poly([-5,-4,5,-4,4,h-4,0,h,-4,h-3],down(-3,h+2,'#6d6c5b','#e9d9ad','#ad6238'),coal,1.3);
  line(-2,-1,-2,h-5,'#fff6cd',1.2);
}
function mask() {
  g.lineJoin='round';
  g.save(); g.clip(new Path2D('M-94 17H98V227H53L57 170H-55L-56 227H-94Z'));
  ell(5,137,89,86,coal,'#bb8653',3);
  ell(5,137,83,81,null,'#486462',3);
  for(let i=0;i<44;i++) bolt(5+86*cos(i*TAU/44),137+84*sin(i*TAU/44),2.3);
  g.restore();
  path('M-72 139Q-98 65 -14 57Q67 53 73 113L68 142L77 160L65 179L46 181L40 198L-46 198L-57 177L-76 165Z',iron(-90,176),coal,3);
  path('M-72 130Q-89 73 -19 60Q34 53 58 85L38 106L-13 123L-52 114Z',lin(-44,56,42,68,'#daeed0','#799690','#37525a','#15222c'),coal,2);
  path('M-74 114Q-76 76 -34 65L-51 80L-53 90L-63 96Z',mint);
  path('M-21 62L-24 80L-15 91L-13 125M-24 80L-36 89L-41 86L-49 91M19 68L27 83L24 97',null,coal,1.9);
  for(const s of [-1,1]) at(-8,0,()=>{
    path('M9 117L57 93L72 103L71 135L56 157L32 159L14 146Z',coal,'#7b8f82',2);
    path('M13 128Q35 119 62 104Q64 144 36 150Q20 152 13 128',rad(36,132,29,'#a1ffe1','#00d387','#064a3c',coal),'#128263',1.8);
    path('M16 129Q39 124 58 110Q51 139 34 140Q21 139 16 129','#d4ffb4');
    path('M35 119L38 128L35 139L32 129Z','#fff');
    path('M3 109Q36 101 68 79L60 94L77 90Q57 112 8 125Z',down(88,34,'#9bb9ac','#304149',coal),coal,2);
    path('M6 110Q42 99 66 81L50 98L17 110Z','#bddac1');
    path('M64 137L74 135L78 153L68 166L50 170L41 188L22 177L30 159Z',down(137,46,'#adceb4','#51645e','#13232b','#794027'),coal,2.3);
    path('M69 140L56 155L33 159L53 159L73 149Z','#98dfbb');
    for(let i=0;i<6;i++) bolt(17+i*8,112-i*2.9-i*i*.16,1.65);
    bolt(65,158);bolt(38,166);
  },0,s*(s<0?.88:1),1);
  path('M-23 164L-12 127L-3 132L16 167L28 180L42 184L40 192L-49 192L-48 181Z',down(131,61,'#8bb9a1','#475755','#bf8655'),coal,2);
  path('M-9 142Q-25 172 -19 173L-9 166L0 172Q4 164 -9 142',coal);
  for(let i=-4;i<=4;i++) at(i*10-5,184-i*i*.35,()=>tooth(i),-i*.065);
  path('M-54 173Q-44 198 42 177L40 186Q-17 202 -53 182Z',bronze(179,15),coal,1.6);
  for(let i=-4;i<=4;i++) bolt(i*10-5,189-i*i*.41,1.35);
  path('M-27 71L-31 40L-5 27L22 39L18 69Z',iron(-30,53),coal,2);
  dot(-6,54,24,coal,gold,2.5); dot(-6,54,19,bronze(35,38),coal,1.4);
  dot(-6,54,15,rad(-9,52,19,'#ffffed','#fff9a1',fire));
  path('M-33 42L-6 24L20 38L4 36L-6 33Z',bronze(24,19),coal,2);
}
function jaw() {
  path('M-60 -38L-46 -34L-38 -6L37 -8L51 -40L60 -41L49 3L23 15L-32 15L-55 5Z',iron(-60,120),coal,2.4);
  for(let i=-4;i<=4;i++) at(i*10-4,3-i*i*.48,()=>tooth(i),PI+i*.05,.95,.79);
  path('M-54 -13Q-10 4 47 -15L42 2L13 13H-27L-49 3Z',down(-10,23,'#996042','#343636',coal),coal,2);
  path('M-53 -11Q-9 6 46 -13',null,gold,1.8);
  for(let i=-4;i<=4;i++) bolt(i*10-4,4-i*i*.58,1.8);
}


function carriage() {
  path('M-224 -143L-114 -72L-114 -23L-151 -10L-290 -19L-290 -120Z','#07141d','#75efc0',1.8);
  path('M-222 -140L-116 -72L-116 -24L-222 -47Z',down(-139,105,'#407c76','#103036',coal),steel,2);
  for(let i=0;i<6;i++) {
    const k = 1-i*.084;
    at(-214*k,-121*k,()=>{
      path('M0 0L14 9V52L0 48Z',down(0,45,'#f8ffb3','#59ffb5','#008679'),coal,2);
      ell(7,29,5,7,'#144539');dot(5,28,1.45,mint);dot(9,29,1.45,mint);
      ell(7,48,7,10,'#12453b'); line(0,14,14,22,coal,1.4);
      line(0,8,14,16,gold,.7);dot(7,32,.8,mint);
      for(let r=0;r<3;r++)line(4,41+r*3,10,43+r*3,'#4d997e',.85);
    },0,k);
  }
  for(const i of [-60,-51,-44,-35]) line(-218,i,-114,i*.5,gold,1);
  for(let i=0;i<8;i++) {
    const k=1-i*.064;
    line(-283*k,-19*k,-220*k,-46*k,'#365354',3*k);
  }
  for(const k of [.93,.63]) at(-212*k,-32*k,()=>{
    for(const x of [-46,0]) {ell(x,x*-.34,10,16,coal,steel,2);ell(x,x*-.34,7,12,null,'#4c736c',1);dot(x,x*-.34,4,fire);}
    line(-46,16,0,0,steel,4);
  },0,k);
}
function smoke() {
  for(let i=0;i<14;i++) {
    const a=i*2.4,x=cos(a)*hash(i)*21,y=sin(a)*16,r=11+hash(i+35)*12;
    dot(x,y,r,rad(x,y-5,r+6,'#0a1823','#102934','#275052','#64b19066'));
  }
}
function flame() {
  path('M0 4Q-26 -3 -13 -41Q-13 -24 -7 -23Q-14 -50 11 -79Q1 -52 10 -46Q20 -32 10 -17Q17 -18 21 -34Q24 -8 0 4',down(-78,82,'#00ff9466','#00f188','#baff96'));
  path('M0 1Q-12 -1 -7 -21L-2 -14Q-6 -34 4 -46Q3 -32 10 -23Q14 -5 0 1','#ecffd1');
}
function glow(keep: Kept,x: number,y: number,r: number,warm=false) {
  at(x,y,()=>keep.piece(warm?'hot':'cold',-50,-50,100,100,()=>{
    dot(0,0,50,rad(0,0,50,warm?'#ffe680':'#a1ffbe',warm?'#ff651453':'#00ff8a68','#00000000'));
  }),0,r/50);
}
function chain() {
  for(let i=0;i<19;i++) at(i*5.4,37*sin(PI*i/18),()=>{
    ell(0,0,5,i%2?2:3,coal,coal,3.5);ell(0,0,5,i%2?2:3,null,i%2?'#ac7647':'#dbb175',1.5);
  },.91*cos(PI*i/18));
}
function engine(keep: Kept,m: Moment,travel: number,bounce: number,jawY: number,blast: number,whistle: number) {
  const t=m.t, hot=m.rush, rot=-travel*1.05;
  for(let i=17;i>=0;i--) {
    const u=(travel*.066+t*.23+i/18)%1;
    faint((1-u)**.69,()=>at(41+u*448,25-80*u+sin(u*15)*13,()=>keep.piece('smoke',-47,-41,94,82,smoke),u*2,.35+u*2.2+hot*.4));
  }
  if(whistle>0) for(let i=0;i<10;i++) {
    const u=(t*1.7+i*.1)%1;
    faint(whistle*(1-u),()=>at(82+u*u*113,45-145*u,()=>keep.piece('steam',-22,-22,44,44,()=>dot(0,0,21,rad(0,0,21,'#f8ffdb','#c1ffde99','#b4ffdf00'))),0,.25+u*1.9),true);
  }
  at(0,bounce,()=>keep.piece('body',0,8,263,247,boiler));
  for(let i=0;i<16;i++) {
    const x=97+i*6.4, y=148-i*.12, h=(24-i*.52)*clamp(.13+.86*m.band(i/15)+blast*.25);
    g.fillStyle=i<7?'#ff8934':'#45ff9e';g.fillRect(x,y-h,3.6,h);
  }
  const pins:number[]=[];
  for(const x of [228,198,160,111,48]) {
    const k=(355-x)/244, y=170+44*k;
    at(x,y,()=>at(0,0,()=>keep.piece('drive',-43,-43,86,86,wheel),rot),0,.69*k,k);
    pins.push(x+14*cos(rot)*k,y+20*sin(rot)*k);
  }
  for (const [c,w] of [[coal,10],[steel,7],['#39474b',3]] as const) poly(pins,null,c,w);
  for(let i=0;i<pins.length;i+=2) bolt(pins[i],pins[i+1],4);
  const jet=(x:number,y:number,w:number,h:number,a:number) => at(x,y,()=>keep.piece('jet',-66,-243,135,264,()=>{g.scale(3,3);flame();}),a,w/3,h*(1+.14*sin(t*16+x))/3);
  at(0,bounce,()=>{
    keep.piece('plough',-147,171,254,137,plough);
    for(const [x,y,k] of [[154,62,.63],[100,43,.78],[40,17,1]]) {
      const q=.09+hot*.26+m.beat*.7+blast*1.5;
      jet(x,y,k*q,k*q,.8);faint(.28+q*.45,()=>glow(keep,x,y,50*k,true),true);
    }
    for(const s of [-1,1]) at(s*75,153,()=>keep.piece('chain',-8,-7,114,52,chain),s*1.54,s*.71,.68+.06*sin(rot*.8)+bounce*.024);
    g.transform(1,-.085,0,1,0,0);
    at(-5,166,()=>keep.piece('throat',-52,0,104,90,()=>box(-50,0,100,88,rad(0,45,57,'#ffffb1','#ff7a18','#b92006',coal),22)),0,1,(jawY-166)/88);
    for(let i=-2;i<=2;i++) {
      const air=(jawY-210)*.016;
      at(i*14-6,jawY-6,()=>keep.piece('coals',-23,-82,46,90,()=>{
        path('M0 0Q-23 -3 -16 -43Q-10 -14 -4 -26Q5 -55 -1 -75Q26 -49 11 -24Q20 -32 19 -45Q26 -4 0 0',down(-76,76,'#ff350000','#ffaf11','#fffd8c'));
      }),.19*sin(i+t*7),.58,air*(.76+.21*sin(i*2+t*9)));
    }
    at(0,jawY,()=>keep.piece('jaw',-65,-44,130,63,jaw));
    keep.piece('mask',-94,18,192,208,mask);
    for (const x of [-39,27]) {
      faint(.32+m.mid*.5+blast,()=>glow(keep,x,130,42+hot*13),true);
      if(blast>0) jet(x,138,blast*.79,blast*1.42,x<0?-.79:.85);
    }
    faint(.42+m.bass*.55+blast,()=>glow(keep,-5,199,42+hot*26,!blast),true);
    if(blast>0) for(let i=-2;i<=2;i++) jet(i*16-5,212,(.5+.12*sin(i*3))*blast,(.93+.38*cos(i*2))*blast,PI-i*.38);
    faint(.68+m.beat*.3,()=>glow(keep,-6,54,64+hot*23,true),true);
    star(-6,54,4,21+m.treb*21,3,'#fffac8');
    for(let i=0;i<40;i++) {
      const u=(travel*.12+hash(i))%1;
      const x=85+u*252, y=250-u*(43+hash(i+20)*111)-33*sin(u*PI)*hash(i+6);
      g.globalAlpha=clamp((1-u)*(.46+hot));g.fillStyle=i%2?fire:gold;
      g.fillRect(x,y,3+hot*6,1.2);
    }
    g.globalAlpha=1;
  });
}
function trim(w: number) {
  box(3,3,68,68,null,3,coal,w+3);box(3,3,68,68,null,3,steel,w);
  path('M1 23V1H23L18 8L9 9L7 19Z',bronze(0,17),coal);
  bolt(5,5,3); bolt(14,4,1.5);bolt(4,14,1.5);
}
const look: Look = {
  scene:'express',name:'Bone Express',hint:'A runaway iron skull screams down the rails and leaps overhead on the chorus.',grain:21,
  start(keep) {
    const spring=new Spring(150,15), mouth=new Spring(205,19), pace=new Spring(23,9);
    let travel=0, since=10;
    return (v,m)=>{
      if(m.drop&&since>5.2) since=0;
      // Flames on the hit, and off the rails half a second later.
      since+=m.dt; const age=since<.45?since*2:since+.45;
      const ease=(start:number,d:number)=>{const u=clamp((age-start)/d);return u*u*(3-2*u);};
      const blast=ease(.08,.34)-ease(1.3,.7), leap=ease(.72,1.43), rush=pace.to(m.rush,m.dt);
      travel+=m.dt*(.55+5*rush+3*m.bass+1.3*m.mid+blast*4);
      if(m.hit) spring.v+=42*(.3+m.bass);
      const bounce=spring.to(m.bass*2,m.dt),jawY=mouth.to(22*m.voice+33*blast,m.dt)+214;
      const scale=min(v.h/334,1.22),half=v.w/scale/2+22,top=165-v.h/scale/2-20;
      const sway=sin(m.t*.47)*6, cy=167+v.top*.5;
      at(450-79*scale,cy-167*scale,()=>{
        keep.still('storm',()=>storm(half,top,352-top));
        g.translate(sway,sin(m.t*.65)*3);
        const strike=.06+.34*rush+.8*blast;
        for(const s of [-1,1]) {
          const p=clamp(1-abs((m.t*.47+s*.25+1)%1-.55)*6);
          faint(strike*(.38+p)+.92*(ease(2,.12)-ease(2.2,.44)),()=>at(79+s*half*.62,182,()=>keep.piece('bolt',-127,-326,180,350,lightning),0,s*1.45,1.55),true);
        }
        pass(keep,travel,half);
        // The cars each span one octave of distance. Their far end is the near end of the next one.
        const approach=1-ease(0,.55)*.085+leap**2*5.3, back=.06+.94*ease(3.21,2.31);
        if(age>.8&&age<3.8) for(let j=8;j>=0;j--) {
          const k=.38*2**((age-1.01)*3.84-j);
          if(k<.035||k>11) continue;
          faint(ease(.87,.42)*(1-ease(3.67,.13)),()=>at(355,170,()=>keep.piece('car',-894,-450,579,456,()=>{g.scale(3,3);carriage();}),0,k/3));
        }
        if(age<2.32||age>=3.21) {
          const k=age<3.21?approach:back;
          if(age>=3.21||age<1.6) faint(.66*(1-leap+ease(3.21,1)),()=>ell(355-355*k,170+99*k,162*k,18*k,'#050912cc',null,0,-.19));
          at(355-355*k+max(0,k-1)*192,170-170*k-(age<3.21?leap**2*k*161:0),()=>{
            engine(keep,m,travel,bounce,jawY,blast,ease(0,.2)-ease(.6,.5));
          },age<3.21?-.115*leap:0,k);
        }
        g.beginPath();
        for(let i=0;i<half/5;i++) {
          const x=79-half+((hash(i)*2*half+travel*28)%(half*2)),y=top+((hash(i+619)*(360-2*top)+m.t*196+travel*32)%(360-2*top));
          g.moveTo(x,y); g.lineTo(x+4+rush*14,y+8+rush*5);
        }
        g.strokeStyle='#c6fff33b';g.lineWidth=.75;g.stroke();
      },0,scale);
      keep.still('shade',()=>box(v.l,v.top,v.w,v.h,rad(450,cy,v.w*.57,'#070b1600','#070b1600','#030617b8')));
    };
  },
  frame(){trim(4);},panel(){trim(1.4);},
  knob(){at(0,0,wheel,0,.71);bolt(0,0,5);},
  seek(b) {
    const {w,h,wave,t}=b,x=w*b.at,y=h*.62;
    box(0,0,w,h,coal);
    for(let i=0;i<w;i+=6) {
      const a=(wave?.length?wave[floor(i/w*wave.length)]:.44)*h*.34+2;
      box(i,y-a,3,2*a,i<x?'#3ad98a':'#625647');
    }
    for(const d of [-1,1]) line(0,y+d*h*.11,x,y+d*h*.11,mint,1.6);
    if(b.hover>=0) line(w*b.hover,0,w*b.hover,h,gold,2);
    at(x,y,()=>{
      for(let i=0;i<6;i++){const u=(i/6+t*.62)%1;faint(1-u,()=>dot(6-57*u,-17-6*sin(u*PI),3+5*u,steel));}
      path('M-24 2V-15H-27V-18H-7V-14H-10V-9H4V-15H1V-19H14V-15H11V-10H16V-1L24 6H-23Z',fire,coal,2);
      box(-20,-13,7,7,mint);for(const i of [-16,-4,10])dot(i,5,5,coal,gold,2);
    },0,h/40);
  }
};
export default look;
