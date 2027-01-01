import { abs, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lin, line, max, min, path, PI, poly, rad, sin, Spring, star, TAU, type Kept } from '../brush';
import type { Look, Moment } from '../look';

const ink='#200e36', night='#120d2a', bone='#fff0c6', blush='#edb788', gold='#ffcd52', sun='#ff8516', pink='#ff417d', mint='#53ead0';
const trim=[gold,pink,mint],suits=['#9a1859','#09747c','#44348a'];
function flower(x:number,y:number,r:number,rose=false) {
  at(x,y,()=>{
    const c=rose?pink:sun,h=rose?'#ff9c9a':'#ffe45c',l=rose?'#ac134c':'#d63a11';
    for(let i=0;i<9;i++) at(0,0,()=>ell(0,-6,3.8,4.5,c,l,1),i*TAU/9);
    for(let i=0;i<7;i++) at(0,0,()=>ell(0,-3.9,2.8,3.5,h,c,.8),i*TAU/7+.21);
    dot(0,0,3.6,l);dot(-.6,-.8,2,c);dot(-1,-1,1,h);
  },0,r/10);
}
function village(half:number,top:number) {
  box(-half,top,half*2,360-2*top,down(top,230-top,'#140f39','#372073','#b34283','#ff8759'));
  for(let i=0;i<half*.53;i++) {
    const x=(hash(i)*2-1)*half,y=top+hash(i+40)*(175-top);
    star(x,y,4,.74+hash(i+12)**7*3,.47,bone);
  }
  const y=89+top*.35;
  dot(0,y,201,rad(0,y,201,'#ffbc77','#ff6a9566','#ff728000'));
  for(const r of [100,105,118]) dot(0,y,r,null,'#ffd6a672',.9);
  dot(0,y,94,down(y-92,184,'#fffbd1','#ffe790','#ffac67'),bone,1.7);
  for(let i=0;i<28;i++){
    const a=hash(i)*TAU,r=hash(i+28)*83;
    dot(cos(a)*r,y+sin(a)*r,hash(i+36)*11,'#db785d22');
  }
  for(let i=0;i<50;i++) ell((hash(i)*2-1)*half,y+hash(i+95)*67,10+hash(i+45)*94,.5+hash(i)*1.3,'#ffa99066');
  for(let j=0;j<3;j++){
    for(let x=-half-16;x<half+16;x+=17) {
      const base=159+j*29-31*cos(x*.02+.6*j)-hash(x+j)*33, c=['#743372','#502061','#31174f'][j];
      box(x,base,21,300-base,c);box(x-1,base,23,2,'#e46783');
      if(hash(x+j)>.63)poly([x-3,base,x+11,base-11,x+24,base],c);
      for(let i=0;i<3;i++)for(let k=0;k<5;k++)if(hash(x+k*71+i*14)>.48)box(x+3+i*5,base+6+k*7,2.3,4,i%2?gold:'#ff9774',1);
      if(hash(x+41)>.92)ell(x,base+20,6,44,c);
    }
  }
  for(const s of [-1,1]) at(s*min(half*.68,322),157+s*9,()=>{
    for(const x of [-24,24]) {
      box(x-10,-33,20,101,'#33154e');box(x-13,-33,26,4,'#914580');
      pathAt(x);
    }
    function pathAt(x:number) {
      at(x,-32,()=>{
        path('M-11 0Q-11 -8 0 -20Q11 -8 11 0Z','#402060');
        line(0,-19,0,-30,ink,2);line(-4,-26,4,-26,ink,2);
        box(-4,8,8,15,gold,4);box(-1,12,2,11,'#602364');
      });
    }
    path('M-23 10L0 -13L23 10V85H-23Z','#361750');dot(0,9,7,gold,pink,1.5);star(0,9,6,7,2,'#a7446d');
    box(-6,24,12,34,'#ff9156',6);
  },0,s,1);
  box(-half,170,half*2,153,down(170,108,'#e6639e00','#fd6d9040','#34154d'));
  box(-half,240,half*2,126-top,down(240,120,'#36164b',ink,night));
  for(let s of [-1,1])for(let j=0;j<half/28;j++){
    const x=s*(86+j*28),y=220+17*sin(j*.78);
    ell(x,y+42,50,53,'#36164b');box(x-18,y,36,210,'#36164b');
    ell(x,y+2,21,4,night);
    for(let k=0;k<16;k++) {
      const a=x+hash(k+j)*44-22;
      poly([a-2,y,a-5+hash(k+87)*10,y-12*hash(k),a+2,y],'#36164b');
    }
  }
}
function flag(i:number) {
  const c=[pink,mint,'#ffb32d','#d972ee'][i];
  path('M-16 0H16V28Q12 35 8 31Q4 38 0 33Q-4 38 -8 31Q-12 35 -16 28Z',c,ink,1);
  g.globalCompositeOperation='destination-out';
  for(const s of [-1,1]) {
    for(let y=4;y<30;y+=4)dot(13*s,y,1.1,ink);
    for(let x=0;x<11;x+=5)star(x*s,28-abs(x*.34),4,2.5,1,ink);
  }
  if(i%2) {
    for(let j=0;j<8;j++) at(0,14,()=>ell(0,-6,1.7,4,ink),j*PI/4);
    dot(0,14,2,ink);
  } else {
    dot(0,13,9,ink);box(-5,17,10,6,ink,1);g.globalCompositeOperation='source-over';
    for(const x of [-4,4])dot(x,13,2.7,c);
    line(0,16,0,18,c,2);for(const x of [-2,2])line(x,20,x,23,c);
  }
}
function lantern() {
  dot(0,23,43,rad(0,23,43,'#ffce5a99','#ff702500'));
  line(0,-10,0,6,ink,2);
  path('M-8 4Q-23 22 -8 39H8Q23 22 8 4Z',rad(-2,24,19,'#fff5aa','#ffb42b','#fa4365'),ink,1.6);
  for(const y of [2,39])box(-9,y,18,4,ink,1,gold,.7);
  for(let x=-2;x<=2;x++)ell(0,22,6+abs(x)*4,17,null,'#ae2a502f',1);
  star(0,22,6,10,4,bone);line(0,43,0,54,gold,2);ell(0,56,2,5,pink);
}
function skull(i:number) {
  g.lineJoin='round';
  const c=trim[i],w=i===2?32:36;
  path('M-29 14Q-46 -7 -32 -29C-21 -49 22 -50 33 -29Q45 -8 31 10Q40 23 22 26L17 33H-17L-22 26Q-39 25 -29 14Z',lin(-20,-39,13,68,'#f1aa83','#fff9d8',bone,'#f2bc96'),ink,2.8);
  for(const s of [-1,1]) at(0,0,()=>{
    path('M28 -27Q37 -13 30 10L32 15L24 21L29 12Q35 -2 28 -27','#dc9278');
    at(16,0,()=>{
      for(let j=0;j<13;j++) at(0,0,()=>dot(0,-12,2.85,c,'#a33162',.65),TAU*j/13);
      ell(0,0,12.4,13.2,night,ink,1.4);
      if(i===1)path('M5 -10L14 -16L11 -9L18 -10L12 -4',ink);
    },.12,1,i===0?.84:1);
    path('M5 -15Q13 -25 26 -17Q13 -21 5 -12Z',ink);
    for(let j=0;j<4;j++)dot(8+j*4,-23+abs(j-1.5)*1.7,1.1,'#b53269');
    path('M21 19Q26 12 30 17Q31 21 26 21Q23 19 27 17Q24 16 21 19',pink);
    dot(w-12,23,1.2,ink);
    if(i===1) {
      line(33,16,37,33,gold,2);dot(33,16,3,pink,ink);
      star(37,33,4,8,4,mint,ink,1.4);dot(37,33,1.8,bone);
    }
  },0,s,1);
  path('M0 16C-10 21 -6 10 0 6C6 10 10 21 0 16',ink);
  star(0,-22,4,10,3,c,ink,1);dot(0,-22,2,ink);
  for(let j=-3;j<=3;j++)box(j*5-2.55,23-j*j*.3,5.1,8,bone,2,ink,1.2);
  if(i===0)path('M0 21C-6 14 -22 29 -28 18Q-25 33 0 24Q25 33 28 18C22 29 6 14 0 21',ink);
  if(i===2) {
    path('M-31 -15L-13 -10L-3 -17M31 -16L14 -11L5 -17',null,ink,3);
    path('M-29 -6L-6 1Q-7 -15 -21 -11Z M29 -6L6 1Q7 -15 21 -11Z',ink);
  }
}
function chin(){
  path('M-21 -6L-15 5Q0 16 15 5L21 -6Z',blush,ink,2);
  for(let j=-3;j<=3;j++)box(j*4.9-2.5,-6-j*j*.38,5,7,bone,2,ink,1.25);
  path('M-4 3L0 7L4 3Z',pink);
}
function hat(i:number){
  if(i===1) {
    for(const s of [-1,1]) at(0,0,()=>{
      path('M11 -32Q30 -69 46 -63L33 -48Q50 -52 59 -38L35 -33L49 -18L25 -17Z','#067475',ink,2);
      path('M21 -29L41 -60M27 -36L54 -40',null,mint,1.5);
      flower(34,-24,10,true);flower(22,-36,14);flower(10,-45,10,true);
    },0,s,1);
    flower(0,-38,13);return;
  }
  const c=i===0?'#5d144c':'#124659',edge=trim[i];
  path('M-41 -18Q-34 -30 -24 -59Q-21 -71 -8 -66L0 -62Q20 -73 25 -57L40 -18Z',down(-67,45,c,ink),ink,3);
  path('M-32 -42Q0 -34 32 -42L36 -24H-36Z',i===0?pink:mint,ink,2);
  for(let j=-4;j<=4;j++)star(j*7,-34-j*j*.16,4,4,2,gold);
  path('M-76 -41Q0 -19 76 -41Q73 -15 32 -16Q0 -13 -32 -16Q-73 -15 -76 -41Z',c,ink,3);
  path('M-75 -41Q0 -19 75 -41M-70 -29Q0 -11 70 -29',null,gold,2.3);
  for(let j=-9;j<=9;j++) poly([j*7-3,-27-j*j*.108,j*7,-21-j*j*.108,j*7+3,-27-j*j*.108],edge);
  if(i===2) {
    path('M30 -34Q48 -90 77 -75L56 -65L66 -64L53 -57L61 -56L40 -45Z',pink,ink,2);
    path('M31 -32Q42 -58 67 -71',null,gold,1.5);
    flower(34,-37,11);
  }
}
function jacket(i:number) {
  const c=trim[i];
  path('M-24 64L-35 163H-4L0 95L5 163H36L24 64Z',down(64,90,ink,night),ink,3);
  for(const s of [-1,1])at(0,0,()=>{
    line(22,69,30,154,gold,2);
    for(let j=0;j<9;j++)star(17+j,80+j*9,4,3,1,c);
  },0,s,1);
  path('M-40 0L-19 -10L0 -4L19 -10L40 0L27 58L36 91L0 77L-36 91L-27 58Z',down(-9,92,suits[i],ink),ink,3);
  path('M-20 -7L0 0L20 -7L0 57Z',night,c,2);
  for(const s of [-1,1])at(0,0,()=>{
    path('M17 -8L33 0L21 7L26 12L3 49L14 16Z',suits[i],gold,1.5);
    for(let j=0;j<6;j++)star(27-j*3,1+j*6,4,3,1,bone);
    for(let j=0;j<7;j++)dot(24,31+j*7,1.5,c);
    path('M0 4Q25 -12 20 10Q23 25 0 11L12 23L5 20L-1 12Z',i===1?pink:mint,ink,2);
    path('M2 9L14 6L10 10Z',bone);
  },0,s,1);
  dot(0,8,5,gold,ink,2);
  box(-27,58,54,13,suits[i],2,gold,1.5);flower(0,64,8,i!==1);
}
function sleeve(i:number) {
  path('M0 -12Q-16 -11 -10 6L0 12L46 9L46 -10Z',down(-12,24,suits[i],ink),ink,2.8);
  path('M-5 -8Q0 -11 40 -7M34 -10V8H42V-9',null,gold,1.6);
  for(let j=0;j<4;j++)star(1+j*9,-1,4,4,1.6,trim[i]);
  dot(38,-1,2,bone);
}
function hand(){
  path('M-5 -6L4 -8L11 -4L8 6L-4 6Q-10 0 -5 -6Z',bone,ink,1.6);
  for(let j=0;j<4;j++)at(5,-6+4*j,()=>{
    box(0,-2,10-j,4,bone,2,ink,1.1);
    at(9-j,0,()=>box(-1,-2,7,4,blush,2,ink,1.1),.66);
  },j*.09-.13);
  box(-4,-10,12,5,bone,2,ink,1.2);
}


function guitar() {
  path('M-8 -30C-76 -79 -97 52 -34 49Q-29 51 3 35C25 29 33 48 46 22L47 -16Q39 -37 24 -30Q5 -23 -8 -30Z','#81203c',ink,3);
  path('M-5 -32C-72 -82 -94 49 -34 42Q-25 43 -4 32C12 23 35 46 47 13C56 -13 39 -37 24 -32Q6 -25 -5 -32Z',lin(-60,-40,76,87,'#ffdd62','#ff8f26','#d93636'),ink,2.7);
  path('M-4 -28C-69 -76 -87 46 -34 38Q-25 40 -4 28C13 19 35 42 43 12C52 -12 39 -32 24 -28Q6 -21 -4 -28Z',null,gold,2.2);
  for(const s of [-1,1])at(0,0,()=>{
    path('M-48 -18Q-31 -40 -11 -23Q-25 -28 -28 -20Q-36 -30 -48 -18M17 -21Q35 -30 37 -14Q29 -20 17 -21','#a62240');
    star(-32,-27,5,6,3,bone);star(28,-21,5,4,2,bone);
  },0,1,s);
  dot(1,0,21,'#b7323a',ink,1.8);dot(1,0,15,ink,gold,2);
  for(let j=0;j<22;j++)dot(1+18*cos(j*TAU/22),18*sin(j*TAU/22),1.3,bone);
  box(-41,-15,9,30,ink,3,gold,1);box(17,-9,99,18,'#55143a',1,ink,2);
  for(let j=0;j<14;j++)line(22+j*6,-9,22+j*6,9,blush,.85);
  path('M109 -8L140 -13L145 0L140 13L109 8Z','#ae3632',ink,2);
  for(const s of [-1,1])for(let j=0;j<3;j++)dot(116+j*10,s*(11+j),3,gold,ink,1.5);
  for(let j=-2;j<=2;j++)line(-36,j*2,137,j*2,bone,.84);
}
function trumpet() {
  const brass=down(-10,44,'#f37017','#fffba2','#ffaf16','#923416',gold);
  box(11,2,71,25,null,12,ink,9);box(11,2,71,25,null,12,brass,5.5);
  for(let j=0;j<3;j++) {
    const x=28+j*11;box(x,-8,6,50,brass,2,ink,1.6);box(x-1,-12,8,5,gold,2,ink,1.2);
  }
  path('M0 -4H58Q91 -4 99 -33L105 31Q88 5 57 5H0Z',down(-20,40,'#f8821e','#fff897','#e57418','#ffa726'),ink,2);
  path('M4 -2H69Q85 -2 96 -12',null,bone,1.5);
  ell(104,0,15,34,'#f6921b',ink,2);ell(105,0,12,31,lin(95,0,21,0,'#89321b','#471638','#ee7022'),gold,2);
  ell(0,0,3,8,gold,ink,1.7);
}
function bass() {
  line(0,13,0,29,gold,3);
  path('M0 -96C-37 -94 -30 -75 -39 -72Q-27 -57 -40 -46C-69 -2 -34 16 0 16C36 16 62 -9 39 -46Q27 -57 39 -72C29 -75 36 -94 0 -96Z',lin(-43,-25,85,0,'#ab233b','#ff9e2d','#de4523','#7a123c'),ink,3);
  for(const s of [-1,1])at(0,0,()=>{
    path('M6 -92Q28 -90 33 -72Q24 -57 36 -43Q58 1 18 10',null,gold,2);
    path('M29 -62C16 -64 31 -32 15 -31',null,ink,3);dot(29,-62,3,ink);dot(15,-31,3,ink);
    flower(27,-12,9,true);
  },0,s,1);
  path('M-12 -48L-5 -178H5L12 -48Z',ink,gold,1.4);
  box(-8,-190,16,31,'#d04a23',7,ink,2);dot(0,-187,9,sun,ink,2);dot(0,-187,5,ink);
  for(let j=0;j<4;j++)dot(j%2?-10:10,-178+j*6,3,gold,ink,1.5);
  path('M-9 -24H9L4 12H-4Z',ink);box(-15,-41,30,5,gold,1,ink);
  for(let j=-1.5;j<=1.5;j++)line(j*4,-29,j*2,-178,bone,.85);
}
function arm(keep:Kept,i:number,x:number,y:number,X:number,Y:number) {
  at(x,y,()=>keep.piece('arm'+i,-15,-15,64,30,()=>sleeve(i)),Math.atan2(Y-y,X-x),Math.hypot(X-x,Y-y)/45,1);
}
function fingers(keep:Kept,x:number,y:number,a:number,s=1) {
  at(x,y,()=>keep.piece('hand',-11,-13,36,28,hand),a,s,1);
}
function musician(keep:Kept,m:Moment,i:number,dance:number,swing:number,strum:number,pop:number,voice:number) {
  const throwing=i===2?pop:0,t=m.t, side=i-1, note=m.band([.71,.4,.13][i]), lean=sin(swing+i*2.6);
  const hx=4*lean+side*dance*7,hy=-48+cos(swing+i*1.3)*(2+m.rush*2)-dance*5;
  const jaw=i===0?2:2+voice*(i===1?11:5)+dance*3;
  if(i===1)keep.piece('veil',-84,-90,166,170,()=>{
    path('M-32 -69Q-57 -28 -44 -4Q-74 25 -53 56L0 22L61 59Q80 28 42 -13Q59 -54 24 -68Z',ink,'#da336c',2);
    for(const s of [-1,1])for(let j=0;j<7;j++)flower(s*(40+j*2),-26+j*10,6,j%2===0);
  });
  for(let j=0;j<5;j++)box(-6,-24+j*5,12,5,blush,2,ink,1);
  keep.piece('suit'+i,-44,-16,88,185,()=>jacket(i));
  for(let j=0;j<3;j++)at(0,17+j*8,()=>keep.piece('rib',-14,-2,28,14,()=>{
    path('M-12 0Q0 10 12 0',null,ink,5);path('M-12 0Q0 10 12 0',null,bone,3);
  }),0,1-j*.19,.85+note*.57);
  const toss=sin(PI*throwing);
  at(hx-17*toss,hy-88*toss,()=>{
    box(-20,17,40,jaw+18,ink,8);
    at(0,33+jaw,()=>keep.piece('chin',-24,-12,48,26,chin));
    keep.piece('skull'+i,-48,-50,96,96,()=>skull(i));
    for(const s of [-1,1]) {
      const gaze=sin(.95*t+i*2)*3+side*(dance*5-2);
      const x=s*16+gaze,y=(i===2?3:0)-dance*3+sin(swing)*1.3;
      const open=clamp((1-cos(t*1.27+i*2.1))*31,.08,1);
      if(i===0)ell(x,y,3.2,(4+note*2)*open,gold);
      else star(x,y,i===1?4:5,(5+note*2)*open,2,i===1?gold:mint,null,0,s*.28);
      dot(x-.7,y-1,1.15*open,bone);
    }
    at(0,cos(swing-.7)*1.7-2*m.beat,()=>keep.piece('hat'+i,-81,-81,162,73,()=>hat(i)),.052*sin(swing-.42+i));
  },.105*lean+side*(.21*dance-.09)+throwing*TAU+(i===1?-.2*dance:0));
  if(i===1) {
    const a=-.34-.06*dance+.05*lean-m.bass*.07;
    at(-10,55,()=>{
      const fret=73+16*sin(swing*.53),stroke=-.54+strum*1.06;
      arm(keep,i,52,-24,61,14);arm(keep,i,61,14,fret,6);
      keep.piece('guitar',-78,-54,230,108,guitar);
      fingers(keep,fret,8,-1.8);
      arm(keep,i,-10,-59,-41,-27);
      const x=-41+33*cos(stroke),y=-7+33*sin(stroke);
      arm(keep,i,-41,-27,x,y);fingers(keep,x,y,stroke+.26);
    },a);
  } else if(i===0) {
    const lift=.06+note*.25+dance*.36+.06*lean;
    at(hx-11,hy+26,()=>{
      arm(keep,i,-26,26,13,53);arm(keep,i,13,53,54,19);
      keep.piece('horn',-5,-37,129,83,trumpet);
      const valves=1-note*6;
      arm(keep,i,22,26,2,34);arm(keep,i,2,34,26,valves);
      fingers(keep,26,valves,-.65);fingers(keep,51,23,-2.2);
    },PI+lift,1,-1);
  } else {
    const pluck=sin(swing*3)*note*8,catching=clamp(min(throwing*6,(1-throwing)*6));
    at(52,90,()=>{
      const y=-105-24*sin(swing*.64);
      arm(keep,i,-23,-87,23,-66);arm(keep,i,23,-66,8,y);
      keep.piece('bass',-54,-201,108,232,bass);fingers(keep,9,y,-2.65);
    },.14+.051*lean+dance*.17);
    const a=.14+.051*lean+dance*.17,xx=-11+pluck,yy=-56+m.beat*7;
    const x=(52+xx*cos(a)-yy*sin(a))*(1-catching)+(hx-17*toss-6)*catching;
    const y=(90+xx*sin(a)+yy*cos(a))*(1-catching)+(hy+42-35*toss)*catching;
    const elbow=-7-44*catching,bend=49-54*catching;
    arm(keep,i,-29,2,elbow,bend);arm(keep,i,elbow,bend,x,y);fingers(keep,x,y,-.08);
  }
}


function tomb() {
  path('M-26 0V-10H-21V-47Q-21 -66 0 -66Q21 -66 21 -47V-10H26V0Z',down(-66,68,'#623a81',ink),night,2);
  path('M-17 -7V-48Q0 -77 17 -48V-7Z',null,'#ac689e',1.5);
  line(0,-51,0,-22,ink,6);line(-10,-41,10,-41,ink,6);
  flower(0,-12,7);
}
function dancer(pose:number) {
  g.lineCap='round';
  for(const s of [-1,1])at(0,0,()=>{
    const p=[0,-17,7,-10+pose*s*4,10+s*pose*4,0],q=[4,-34,12,-31-pose*s*8,17,-46-pose*s*8];
    for(const a of [p,q]){poly(a,null,ink,5);poly(a,null,bone,2.8);}
    dot(17,-46-pose*s*8,3,bone);
  },0,s,1);
  box(-3,-37,6,22,bone,3,ink);ell(0,-17,6,4,bone,ink);
  for(let j=0;j<3;j++)ell(0,-33+j*5,7-j*.7,3,ink,bone,1.7);
  at(pose*3,-50,()=>{
    box(-6,4,12,9,bone,2,ink);dot(0,-1,11,bone,ink,1.6);
    for(const x of [-4,4])dot(x,0,3.4,ink);
    flower(-7,-9,5,pose===1);
    for(const x of [-3,0,3])line(x,8,x,12,ink);
  },pose*.3);
}
function firework(i:number) {
  const c=[gold,mint,pink][i];
  for(let j=0;j<43;j++) at(0,0,()=>{
    const r=64+hash(j)*26;
    line(0,55,0,r,lin(0,55,0,r-55,'#ff457000',c),1.7);star(0,r,4,3,1,bone);
  },TAU*j/43);
  dot(0,0,62,rad(0,0,62,'#4a0e58','#641769ab','#55054400'));
  g.setLineDash([.4,4]);g.lineCap='round';
  const trace='M-24 36L-24 24Q-47 20 -43 -11C-39 -57 39 -57 43 -11Q47 20 24 24L24 36Q0 49 -24 36ZM-5 20L0 13L5 20ZM-11 28V40M0 28V40M11 28V40';
  path(trace,null,c,3.7);
  for(const x of [-18,18])dot(x,-1,11,null,bone,3.3);
}
function wax() {
  box(-5,0,10,60,lin(-5,0,10,0,'#a73457','#ffca6d','#fff1ae','#db5555'),2,ink,1.2);
  ell(0,1,5,2,bone);box(1,1,2.5,12,bone,1.2);line(0,0,0,-5,ink,1.5);
}
function flame() {
  dot(0,-6,19,rad(0,-6,19,'#ffae2799','#ff700000'));
  path('M0 -2Q-8 -4 1 -18Q8 -4 0 -2',gold);
  ell(0,-6,2,4,bone);
}
function candles(half:number,draw:(x:number,y:number,h:number,band:number)=>void) {
  for(let j=0;j<2;j++)for(const s of [-1,1])for(let i=0;i<8;i++){
    const x=s*(j*99+176+i*13),y=253+28*j+floor(i/4)*28,h=12+hash(i+9*j)*31;
    if(abs(x)<=half)draw(x,y-h,h,.5+s*(j*8+i+1)/32);
  }
}
function ledge(half:number,top:number) {
  for(let j=0;j<3;j++) {
    const y=253+j*28,w=j===2?half:226+j*98;
    box(-w,y,w*2,155-top,down(y,30,'#a52b69','#56184c',ink));
    line(-w,y,w,y,gold,2);line(-w,y+5,w,y+5,pink,1);
    for(let x=-w;x<w;x+=20)star(x,y+16,4,8,3,j%2?pink:mint);
  }
  for(let y=364;y<378-top;y+=61)for(let x=-half;x<half;x+=61){
    at(x,y,()=>{
      star(0,0,8,29,13,'#34143e','#6b2358',1.4);
      for(let i=0;i<8;i++)at(0,0,()=>ell(0,-14,2,6,'#9d295a'),i*PI/4);
      flower(0,0,8,true);
    });
  }
}
function trimEdge(w:number) {
  box(3,3,68,68,null,9,ink,w+3);box(3,3,68,68,null,9,mint,w);
  path('M5 6Q20 -2 24 6Q11 8 5 6M6 5Q-2 20 6 24Q8 11 6 5',gold,ink,1);
  flower(8,8,6.7,true);
}
const look:Look={
  scene:'bones',name:'Bone Serenade',hint:'Three players wake a graveyard with a trumpet, guitar and double bass.',grain:14,
  start(keep) {
    const wrist=new Spring(320,17),pulse=new Spring(124,13),voice=new Spring(190,18);
    let swing=0,age=9,dir=1;
    return (v,m)=>{
      const {t,dt,rush}=m;
      age+=dt;if(m.drop&&age>5.7)age=0;
      const smooth=(a:number,d:number)=>{const u=clamp((age-a)/d);return u*u*(3-2*u);};
      const dance=smooth(.13,.83)-smooth(4.08,1.4),pop=smooth(1.41,1.23),lift=smooth(.01,.29)-smooth(4.34,1.22);
      if(m.hit){dir*=-1;pulse.v+=35*(.4+m.bass);}
      swing+=dt*(1.19+rush*2.22+m.bass*2);
      const step=pulse.to(m.bass*4,dt),strum=wrist.to(.57+.45*dir*(.3+m.mid)+.14*sin(t*7),dt);
      const singing=voice.to(m.voice,dt);
      const scale=min(1.12,v.h/334,v.w/630),half=v.w/scale/2+20,top=167-v.h/scale/2-16;
      at(450,167+v.top*.5-167*scale,()=>{
        keep.still('village',()=>village(half,top));
        g.translate(4*sin(t*.53),2*sin(t*.74));
        if(dance>0)for(let j=0;j<6;j++) {
          const u=clamp((age-.28-j*.65)/1.35),k=1-(1-u)**4;
          if(!u||u>=1)continue;
          const x=(j%2?1:-1)*(min(half*.63,254)+sin(j*7)*36);
          faint(clamp((1-u)*3),()=>at(x,67+top*.31+u*u*22,()=>keep.piece('burst'+j%3,-190,-190,380,380,()=>{g.scale(2,2);firework(j%3);}),sin(j)*.18,k*.52),true);
        }
        const high=top+26-41*dance;
        for(let j=-1;j<=1;j+=2) {
          const y=(x:number)=>high+33*sin((x-70)*.012);
          g.beginPath();
          for(let x=0;x<half+51;x+=12)g.lineTo(j*x,y(x));
          g.strokeStyle=ink;g.lineWidth=1.8;g.stroke();
          for(let n=0;n<half/38;n++) {
            const x=45+n*38,i=(n+(j+1)*1.5)%4;
            at(j*x,y(x),()=>{
              if(n%6===1)keep.piece('lantern',-45,-22,90,92,lantern);
              else keep.piece('flag'+i,-18,-1,36,39,()=>flag(i));
            },j*.36*cos((x-70)*.012)+(.08+.43*lift)*sin(swing*1.5+n),1,.95+.15*sin(swing+n));
          }
        }
        const graves=()=>{for(const s of [-1,1])for(let j=0;j<13;j++){
          const x=s*(86+j*28),y=220+17*sin(j*.78),q=age-j*.062;
          if(abs(x)>half+28)continue;
          const jump=clamp(q*3)*clamp((4.9-q)*2),hop=abs(sin(q*5.3));
          if(jump>0) at(x,y+20-jump*(23+25*hop),()=>keep.piece('d'+(hop>.53),-50,-138,100,148,()=>{g.scale(2,2);dancer(hop>.53?1:-1);}),s*.33*sin(q*5.3),.37*jump);
          at(x,y,()=>keep.piece('tomb',-29,-69,58,72,tomb),s*(.14+.87*jump),.68);
        }};
        if(age<5.7)graves();else keep.piece('yard',-half,148,half*2,100,graves);
        const garland=(front:boolean)=>{for(let i=-floor(half/15);i<=floor(half/15);i++) {
          const x=i*15,y=257+17*abs(sin(i*.19))+clamp((abs(x)-178)/84)*39;
          const u=clamp((age-.1*hash(i))/5.32),a=4*u*(1-u),z=hash(i+68);
          if(front!==(y-a*(155+z*280)>241))continue;
          at(x+a*(sin(i*24)*106+40*cos(t*1.6+i)),y-a*(155+z*280),()=>keep.piece(i%5?'orange':'rose',-13,-13,26,26,()=>flower(0,0,10,i%5===0)),i+u*TAU*2,.94-.23*a);
        }};
        if(age<5.45)garland(false);
        const base=146+16*dance;
        for(const i of [0,2,1]){
          const s=i-1,k=(i===1?1.11:.94)*(1-.2*dance),lean=sin(swing+i*2.6);
          const x=s*(156-dance*68)+lean*(4+3*rush),y=base+(s?7:0)-step*(i===0?.6:1)-dance*6*abs(lean);
          at(x,y,()=>musician(keep,m,i,dance,swing,strum,pop,singing),lean*(.032+.045*rush)+s*dance*.23,k);
        }
        keep.piece('altar',-half,202,half*2,159-top,()=>{
          ledge(half,top);
          candles(half,(x,y,h)=>at(x,y,wax,0,1,h/60));
        });
        candles(half,(x,y,_,band)=>{
          const b=m.band(band);
          at(x,y,()=>keep.piece('flame',-21,-27,42,43,flame),sin(t*6+x)*.1,.8+b*.55,.6+b*1.75+.12*sin(t*5+x));
        });
        if(age<5.45)garland(true);else keep.piece('strand',-half,243,half*2,85,()=>garland(true));
        for(let i=0;i<32;i++){
          const u=(hash(i)+t*(.048+hash(i+12)*.077))%1;
          const x=(hash(i+41)*2-1)*half+14*sin(t+i),y=top+u*(372-top);
          at(x,y,()=>keep.piece(i%3?'petal':'pink',-5,-3,10,6,()=>ell(0,0,4,2,i%3?gold:pink)),u*10+i,.45+lift*.86+hash(i)*.41);
        }
      },0,scale);
      keep.still('shade',()=>{
        box(v.l,v.top,v.w,v.h,rad(450,167+v.top*.5,v.w*.59,'#17082900','#17082900','#110124aa'));
        for(let s of [-1,1])at(s<0?v.l:v.r,334,()=>{
          for(let j=0;j<16;j++)at(hash(j)*112,10,()=>{
            path('M0 3Q-17 -18 12 -68Q23 -24 0 3',night);
            path('M0 1L10 -54',null,'#412654',1.8);
          },hash(j+31)-.46,.5+hash(j+14)*1.2);
          for(let i=0;i<7;i++)flower(i*18,hash(i+55)*28-16,13+hash(i)*6,i%2===0);
        },0,s<0?1:-1,1);
      });
    };
  },
  frame(){trimEdge(3.6);},panel(){trimEdge(1.4);},
  knob(){flower(0,0,27);dot(0,0,10,pink,ink,2);star(0,0,5,9,4,bone);},
  seek(b) {
    const {h,w,wave}=b,x=w*b.at,y=h*.5;
    box(0,0,w,h,ink);line(0,y,w,y,'#247e81',2);line(0,y,x,y,gold,2);
    for(let j=0;j<w;j+=max(7,h*.31)) {
      const q=wave?.length?wave[floor(j/w*wave.length)]:.45,r=(.105+.22*q)*h;
      if(j<x) {
        const rose=Math.round(j/max(7,h*.31))%6===0;
        star(j,y,9,r,r*.77,rose?pink:sun,rose?'#b62758':'#d04b0e',1);
        dot(j,y,r*.56,rose?'#ffa7a7':gold);dot(j,y,r*.27,'#bc3418');
      }
      else {ell(j,y,r*.55,r*.72,'#397281',null,0,.44);line(j-2,y+4,j+2,y-4,mint,1);}
    }
    if(b.hover>=0)line(w*b.hover,0,w*b.hover,h,pink,2);
    at(x,y,()=>{
      dot(0,-2,16,bone,ink,1.7);box(-9,6,18,12,bone,3,ink,1);
      for(const s of [-1,1])dot(s*6,-2,5,ink,pink,1.5);
      star(0,5,3,3,2,ink);for(let i=-1;i<=1;i++)line(i*5,11,i*5,17,ink,1.4);
      flower(-9,-13,6,true);
    },0,h/42);
  }
};
export default look;
