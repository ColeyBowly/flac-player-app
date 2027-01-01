import { abs, at, box, clamp, cos, dot, down, ell, exp, faint, floor, g, hash, lerp, lin, line, max, min, path, PI, poly, rad, sin, Spring, star, TAU, type Kept } from '../brush';
import type { Look, View } from '../look';

const night='#07182e', jade='#16757d', foam='#c2fdf4', white='#fff6d7', gold='#ffc24e', fire='#f34721', wine='#581628';
function ease(x:number){x=clamp(x);return x*x*(3-2*x);}
function gate() {
  for(const s of [-1,1]) at(s*50,0,()=>{
    poly([-6,0,6,0,7,65,-7,65],lin(-7,0,14,0,'#811c25',fire,'#aa1820'),night,2);
    box(-9,51,18,16,night,1,gold,1);
    box(-9,48,18,4,fire,0,night,1.5);
    box(-8,3,16,6,wine,0,night);line(-6,9,6,9,gold,1.3);
  },-.04*s);
  path('M-79 -10Q-4 2 79 -10L73 3Q0 13 -73 3Z',fire,night,2);
  path('M-85 -17Q0 0 85 -17L80 -10Q0 4 -80 -10Z',night,gold,1);
  box(-66,16,132,7,'#de3221',0,night,2);line(-65,17,65,17,gold,1);
  box(-8,1,16,22,wine,2,gold,1.4);
  star(0,12,4,6,3,gold);
  path('M-45 24Q-21 42 0 24Q22 42 45 24',null,gold,1.7);
  for(let j=0;j<6;j++) at((j<3?-23:23)+(j%3-1)*11,j%3===1?33:31,()=>path('M-2 0V6L-4 10L2 13L1 8L3 5L2 0Z',white));
}
function cloud() {
  path('M-128 6Q-97 0 -72 1Q-67 -14 -50 -11Q-36 -36 -14 -26Q14 -51 40 -21Q56 -24 67 -6L134 2L91 3L114 8H-46L-21 6Z','#245375','#77b6bd',1.1);
  path('M-82 -1H-30C-9 -1 -17 -20 -30 -16C-40 -12 -32 -4 -26 -9M-11 -19C-6 -31 24 -36 26 -16C28 1 3 -3 8 -13Q12 -18 15 -12M-7 -3Q2 3 69 1M33 -5Q44 -22 62 -8',null,'#72afb6',1);
}
function sky(v:View,y:number) {
  box(v.l,v.top,v.w,v.h,down(v.top,v.h,night,'#225278','#3899a6','#9ae2ce'));
  for(let i=0;i<v.w*.43;i++) {
    const x=v.l+v.w*hash(i), yy=v.top+hash(i+376)*(y+40-v.top);
    star(x,yy,4,.6+hash(i+13)**6*3,.45,white);
  }
  at(450,y-27,()=>{
    dot(0,0,167,rad(0,0,167,'#fffdd3','#ffeb96aa','#8efbda30','#97daff00'));
    for(const r of [70,77,94])dot(0,0,r,null,'#fdffcea8',.85);
    dot(0,0,65,down(-65,130,'#ffffe6','#ffe6a0'),white,2);
    for(let i=0;i<40;i++) {
      const d=hash(i)*57,a=hash(i+34)*TAU;
      dot(cos(a)*d,sin(a)*d,hash(i+5)*8,'#e6ad6d22');
    }
  },0,1-v.top*.001);
  for(let j=0;j<2;j++) {
    const p=[v.l,190];
    for(let x=v.l;x<v.r+12;x+=10) {
      const h=(.18+clamp((abs(x-450)-65)/270))*(40+23*sin(x*.033+j)+19*hash(x+j)-v.top*.34);
      p.push(x,y+25+j*29-h);
    }
    p.push(v.r+12,191);poly(p,j?'#1d4960':'#397490','#75bdc3',1.2);
  }
  at(450,y-46,gate,0,.81);
}
function pine() {
  path('M-6 2L3 -29L19 -49L13 -73L21 -97L18 -72L24 -50L8 -27L5 0Z',night);
  for(let i=0;i<11;i++) {
    const s=i%2?1:-1, y=-27-i*6, x=i<4?6+i*4:17;
    const w=(41-i*2)*(.54+hash(i+41)*.63);
    at(x,y,()=>{
      poly([0,4,w*.45,-3,w,-7,w*.54,0],night);
      for(let j=0;j<26;j++) {
        const q=hash(j+i*7)*36-18, h=hash(j+4)*9+6-abs(q)*.51;
        ell(w+q,-8-h*.38,3.7,h*.71,night);
        if(j%4===0)ell(w+q,-9-h,3,1.6,'#468182');
      }
    },0,s,1);
  }
}
function cliff(v:View, y:number) {
  for(const side of [-1,1])at(450,y,()=>{
    const depth=334-y;
    for(let j=0;j<3;j++) {
      const start=99+j*88,top=-4-j*36+side*(10+j*4)+v.top*.24*j;
      const p=[v.w/2+2,depth+2,start+87,depth+2];
      for(let i=9;i>=0;i--) {
        const x=start+hash(i+j*11+side)*48+i*6, yy=lerp(top,depth,i/10);
        p.push(x+7,yy+7,x,yy);
      }
      for(let x=start+60;x<v.w/2+64;x+=24)p.push(x,top-hash(x+side)*33);
      p.push(v.w/2+65,depth+2);
      poly(p,down(top,depth,['#245769','#173c56',night][j],night),'#48889a',1.6);
      for(let i=2;i<p.length-4;i+=4) {
        const x=p[i], yy=p[i+1];
        poly([x,yy,x+21,yy-4,x+49,yy+58,x+15,yy+34],['#396b7c','#245268','#133148'][j]);
        line(x,yy,x+21,yy-4,'#77b0af',1.3);
        for(let z=0;z<5;z++) line(x+z*4,yy,x+19+z*5,yy+31+hash(i+z)*19,'#0919317a',1);
      }
      at(start+74,top+2,pine,side*.15,-.56-j*.32,.56+j*.32);
      at(start+108,top+3,pine,-.08,.49+j*.18);
    }
    for(let x=374;x<v.w/2+96;x+=143) {
      const top=-98+v.top*.37, base=depth+4, q=hash(x+side);
      at(x,0,()=>{
        poly([-37,top,65,top,42,60,94,base,-28,base,21,72],down(top,base-top,'#133649','#1b4158','#081b36'));
        const water=down(top,base-top,'#12334a','#33758b','#16466a');
        poly([-6,top,12,top,17,116,47,base,-4,base,6,102],water);
        for(let i=0;i<14;i++) {
          const a=hash(i+33)*17-6, b=hash(i)*123;
          line(a,b+top,a+8,base-61*q,'#589ead55',1);
        }
        const h=107+q*95;
        poly([10,h,84,h-62,140,h,140,base,-1,base,35,h+54],down(h-57,156,'#20415b',night),night,2);
        at(64,h-36,pine,-.2,-1.3-q,1.4+q);
        at(106,h-19,pine,.17,-.94,1.2);
        at(11,h+29,mist,0,.81,.13);
      });
    }
    for(let i=0;i<4;i++) {
      const x=149+37*i, h=11+46*i;
      at(x,h,()=>path('M-2 -2Q18 -3 44 -19L81 -14L103 51L49 64L19 34Z',down(-15,70,'#33667a',night),'#112f4b',2),.04);
      at(x+54,h-9,pine,-.26,-.39-i*.19,.39+i*.19);
    }
  },0,side,1);
}
function waterfall(y:number) {
  at(450,y,()=>{
    path('M-109 4Q-60 -4 0 4Q81 -5 109 4L239 650H-239Z',down(0,334-y,'#f7ffe1','#288eaa','#1c5b89','#9df6e8'));
    for(let i=-79;i<=79;i++) {
      const x=i*1.37;
      const c=['#d0ffed8a','#52efed78','#10497446','#185a8a87'][floor(hash(i+183)*4)];
      poly([x,4,x+1.8,4,x*2.08+3,650,x*2.08,650],c);
      ell(x,4+hash(i)*4,6,hash(i+544)*5+2,foam);
    }
  });
}
function torrent(){
  path('M-7 1Q0 -6 7 1L5 78L2 98L-1 71L-6 97Z',down(0,100,white,foam,'#9ffffc66','#98fff400'));
  for(let i=0;i<7;i++) {
    const x=hash(i)*16-8;
    ell(x,hash(i+10)*40+25,.7,12+hash(i+2)*26,'#e4fff890');
  }
}
function billow(){
  for(let j=0;j<10;j++){
    const x=hash(j+33)*100-50,y=hash(j+27)*25-11,r=8+hash(j+31)*18;
    dot(x,y,r,down(y-r,r*2,'#c9fff7','#62b5ce','#196187'),foam,1.4);
    pathSwirl(x,y,r);
  }
  for(let i=0;i<25;i++) dot(hash(i+46)*122-61,-24-hash(i+86)*30,.7+hash(i+17)*2.5,foam);
}
function pathSwirl(x:number,y:number,r:number) {
  at(x,y,()=>path('M-9 0C-9 -11 7 -11 6 -2C5 3 -4 3 -2 -2Q0 -4 1 -2',null,foam,1.1),0,r/10);
}
function mist(){
  dot(0,0,100,rad(0,0,100,'#bcfff6cc','#c8fff678','#b2f7ff00'));
}
function glow(){
  dot(0,0,100,rad(0,0,100,'#fffdd6','#ffe569a6','#ff6f183d','#f6871600'));
}

function fin() {
  path('M5 1C-4 37 -47 58 -103 41C-78 40 -68 23 -54 12Q-72 19 -94 11C-52 12 -28 -19 5 1',down(0,49,fire,'#fc812a','#ffde81',white),wine,1.9);
  path('M0 0Q-9 24 -56 32Q-89 43 -102 41Q-58 49 -27 33Q-3 19 0 0M-17 2L-64 14L-44 13L-79 33Z','#bd2a24');
  for(let i=0;i<8;i++) {
    const x=-42-6*i, y=7+4.9*i;
    g.beginPath(); g.moveTo(0,1);g.quadraticCurveTo(x*.56,y*1.19,x,y);
    g.strokeStyle=i%2?wine: white;g.lineWidth=i%2 ? .75:1.3;g.stroke();
  }
  path('M-80 44Q-41 54 -6 21M-70 13Q-23 -6 -6 2',null,white,1.5);
}
function tail(){
  path('M5 9C-34 10 -33 71 -97 58C-72 50 -84 38 -54 21Q-74 26 -91 18Q-60 15 -55 1C-88 -1 -73 -31 -113 -42C-41 -53 -29 -10 5 -9Z',down(-42,106,white,gold,fire,'#fe8d35',white),wine,2);
  path('M0 1Q-26 12 -53 43L-44 28L-74 48L-51 23L-65 27L-35 10L-66 17L-49 5L-67 -5L-54 -6L-92 -32Q-61 -33 -28 -10L-53 -29L-13 -7Z',fire);
  for(let i=0;i<12;i++) {
    const y=-39+i*8;
    g.beginPath();g.moveTo(2,0);g.bezierCurveTo(-26,y*.22,-39,y*1.03,-67-abs(y)*.38,y);
    g.strokeStyle=i%2?'#b92b1c':white;g.lineWidth=i%2 ? .8:1.35;g.stroke();
  }
  path('M-9 -4Q-56 -48 -103 -42M-13 5Q-50 61 -91 58',null,white,1.65);
}
function fishHead(){
  path('M-17 -35Q14 -42 45 -22Q54 -17 59 -8Q78 -7 67 2Q65 12 51 16Q30 36 -18 34Q-31 -4 -17 -35Z',down(-34,68,'#ffb133','#ffe892','#fff6c9','#f8a435'),wine,2);
  path('M-16 -35Q14 -46 43 -24L53 -13Q31 -20 16 -7Q8 0 -10 -1L-20 -10L-13 -19L-23 -20Z',fire);
  path('M-17 -32Q11 -42 42 -24L31 -24L39 -19L14 -23L17 -17L-16 -19Z','#ff7825');
  path('M-17 -26C-27 -8 -30 21 -8 33Q16 33 22 12C13 22 6 15 10 5Q-16 6 -17 -26',down(-19,48,'#ff8624',fire,'#a01e29'),wine,1.6);
  path('M-14 -7Q-16 17 7 21Q-14 28 -19 4M-13 -32Q4 -41 28 -28L8 -30L11 -27M16 29Q47 20 53 10Q27 22 19 20Z',white);
  path('M-20 -13Q-31 11 -16 28M-6 26Q7 32 14 23M49 1Q58 -6 68 -3M47 4L58 5Q68 5 68 0',null,wine,1.6);
  ell(27,-6,12,11,wine);
  dot(27,-6,9.5,gold,white,1.5);dot(29,-6,7,night);
  dot(31,-9,2.6,white);dot(26,-3,1.2,white);
  path('M16 -16Q24 -23 39 -14Q26 -17 16 -12Z',wine);
  dot(50,-10,2.2,wine); dot(49,-11,1,white);
  for(let i=0;i<9;i++)dot(15+hash(i+3)*30,5+hash(i+42)*9,hash(i)*1.7+.8,'#f98a29');
}
function row(j:number,dragon:boolean) {
  const n=dragon?3:4;
  for(let i=-n;i<n;i++) {
    const y=i*9, x=(i+4)%2*4.6, patch=sin(i*1.38+j*.7)+cos(i*.8-j*.75);
    const hot=patch>.31, pale=i>1||patch<-.9;
    const c=dragon?(i===2?gold:i===-3?'#58e5be':i===1?'#137e84':'#26b3a1'):pale?white:hot?'#ff5921':'#ffce40';
    const shade=dragon?(i===2?'#e05518':'#093555'):pale?'#e49225':hot?'#a71927':'#e86013';
    at(x,y,()=>{
      path('M5 -2Q-8 -2 -9 4Q-6 11 5 10L11 5Z',lin(-8,0,12,0,c,shade),dragon?night:'#902326',.95);
      path('M-7 4Q-4 -1 4 0M-7 5Q-5 8 -1 8',null,dragon?gold:white,1.1);
      if(hash(j*12+i)>.55)dot(-2,3,1.3,white);
    });
  }
}
// Each column of scales bends with its section of the spine. The tail feels the stroke last.
function fish(keep:Kept,t:number,power:number,voice:number) {
  const bend=(u:number)=>u*u*(25+power*23)*sin(t-u*4.68)+u*7;
  const angle=(u:number)=>Math.atan((bend(u-.012)-bend(u+.012))/3.24);
  const radius=(u:number)=>12+25*(1-ease((u-.23)/.91))+4*sin(u*4.4);
  const wing=()=>keep.piece('fin',-109,-13,119,69,fin);
  at(-126,bend(.94),()=>keep.piece('tail',-118,-50,130,115,tail),angle(1)*.71+.18);
  at(-28,bend(.21)-25,wing,-.17+.12*sin(t-1),1.09,-.66);
  at(-88,bend(.65)+14,wing,.08+.23*sin(t-3),.63,.53);
  const contour:number[]=[];
  for(const s of [-1,1])for(let i=0;i<=24;i++){
    const u=s<0?i/24:1-i/24;
    contour.push(-135*u,bend(u)+s*radius(u));
  }
  poly(contour,gold,wine,3.5);
  g.save();g.clip();
  for(let i=15;i>=0;i--){
    const u=i/15;
    at(-135*u,bend(u),()=>keep.piece('scales'+i,-11,-39,28,78,()=>row(i,false)),angle(u)*.46,1.04,radius(u)/35);
  }
  g.restore();
  at(-82,bend(.62)-16,wing,-.55+.2*sin(t-2),.52,-.41);
  keep.piece('head',-31,-44,107,84,fishHead);
  at(-2,16,wing,-.12+.31*sin(t-.85),.96,.85+.12*cos(t));
  at(59,5,()=>{
    path('M-4 -2C23 13 -3 29 -33 42Q-52 49 -53 59M3 0Q31 8 12 32',null,wine,3.5);
    path('M-4 -2C23 13 -3 29 -33 42Q-52 49 -53 59M3 0Q31 8 12 32',null,white,1.65);
  },.16*sin(t)+.17*voice);
}
function small(){
  path('M24 0Q14 -14 -8 -6L-22 0L-36 -9L-32 0L-35 10L-20 3Q13 16 24 0',white,night,1.7);
  path('M13 -6Q9 -10 -6 -6L-10 2L-4 7L5 5L1 0L12 2M-14 -3L-26 -1L-17 3Z',fire);
  path('M4 2Q-4 14 -17 12L-5 4Z',gold,wine);
  dot(15,-1,2.4,night);dot(16,-2,.8,white);
}

function plume(){
  path('M8 7Q-4 -17 -35 -18Q-27 -8 -50 -8Q-72 -8 -83 -28Q-85 -10 -71 -2L-94 -4Q-70 17 -51 11Q-62 19 -73 17Q-55 31 -25 18L-31 27Z',lin(-77,0,81,0,gold,fire,'#a6152e'),wine,2);
  path('M-74 -14Q-56 9 -31 -8L-38 2L-3 2Q-31 16 -65 5L-42 5Q-65 3 -74 -14Z',gold);
  path('M-81 -22Q-67 3 -39 -9M-79 -1L-61 4',null,white,1.5);
}
function horns(){
  path('M-4 5Q-31 -18 -44 -19Q-81 -25 -98 -51L-65 -33Q-84 -59 -69 -75Q-70 -43 -50 -37Q-42 -33 -50 -57Q-38 -55 -39 -31L-16 -23L-22 -46L-6 -26L8 2Z',down(-75,80,white,gold,'#cd5423'),wine,2);
  path('M-64 -52Q-59 -31 -30 -26L-9 -13M-78 -37L-52 -24',null,white,1.8);
}
function dragonHead(){
  at(-4,-12,horns,.36,.89);
  at(-22,-16,horns,-.21,.92);
  path('M-36 -18L-18 -31L13 -25L35 -6L61 -12L75 -4L66 13L34 12L12 32L-13 34L-42 13Z',down(-30,67,'#a2f6b9','#27aa88','#095576'),night,2.8);
  path('M-24 11L13 5L68 8L48 36L10 39L-23 27Z',wine,night,2);
  path('M-1 23Q12 19 26 27L42 29L19 37Z','#ff6943');
  path('M-20 19Q0 29 44 31Q63 21 62 34Q51 50 27 45L16 50L-2 43L-29 48L-22 33L-44 33Z',gold,wine,2);
  path('M-14 34L13 37L3 32L36 40L48 34L38 43L13 41L18 46Z',white);
  path('M9 9L19 21L23 9L29 17L33 10L39 18L43 8L54 25L60 5M29 30L31 24L35 31L45 28L44 16L52 28',white,night,1.2);
  path('M-10 12Q1 4 18 4L42 -5Q45 -20 64 -17L78 -9Q81 4 71 10L42 8Q1 7 -10 22Z',gold,wine,2);
  path('M18 5Q66 -11 72 -3L65 2L44 1L30 5Z',white);
  ell(62,-10,7,4,wine,null,0,.25);dot(65,-12,1.6,white);
  path('M-30 -8L-52 -26L-40 -6L-62 -7L-45 9L-55 21L-30 14L-41 35L-7 20L-30 24L-11 9L-38 8Z','#72f4b4',night,1.9);
  path('M-15 -23Q5 -19 26 -3Q-5 7 -15 -23Z',night);
  path('M-9 -16L19 -5Q-4 2 -9 -16Z',white,gold,2);
  ell(5,-7,2.5,5,night);dot(7,-9,1.8,white);
  path('M-58 -39Q-39 -25 -27 -35L-32 -45L-12 -33Q-1 -35 13 -19L29 -6Q3 -15 -15 -20Q-41 -16 -58 -39Z',fire,wine,2);
  path('M-43 -32L-26 -27L-15 -30L7 -18L-20 -24Q-32 -20 -43 -32Z',gold);
  path('M-12 15Q-11 31 -37 45Q-22 44 -14 37L-24 56L-6 40L-9 55Q11 43 5 29Z',fire,wine,1.8);
}
function claw(){
  path('M-14 -3L9 -10L26 17L13 26L29 41L43 41L37 56L15 54L-5 29L3 13Z',jade,night,2.3);
  path('M-9 3L13 18L4 26L21 48L14 47L-2 29L5 15Z','#82f0c5');
  path('M-3 22L-19 26L-12 14L-41 12L-26 22L-54 23L-36 31L-51 38L-21 34L-11 40L1 36Z',fire,wine,1.7);
  for(let i=0;i<4;i++)at(42-i*7,43+i*3,()=>{
    path('M-6 -4Q9 -12 15 1L19 18L12 14L7 5L-5 7Z',gold,wine,1.7);
    path('M11 9L18 12L18 24L11 17Z',white,night,1.3);
  },i*.65-1.24,.82);
}
function dragon(keep:Kept,t:number,grow:number,power:number) {
  const knots=[[257,-93],[285,-25],[205,36],[102,98],[31,92],[-98,37],[-188,70],[-241,8],[-193,-73],[-68,-95],[136,-46],[129,19],[9,51],[-75,5],[18,-25]];
  // Keep the same scales and claws on each bend while the spine flexes.
  const points:number[][]=[];
  let px=0,py=0;
  const spans=[11,14,15,10,18,13,12,13,16,26,10,16,13,13];
  for(let j=0;j<knots.length-1;j++)for(let i=0;i<spans[j];i++){
    const u=i/spans[j];
    const coord=(a:number)=>{
      const p=knots[max(0,j-1)][a],q=knots[j][a],r=knots[j+1][a],s=knots[min(knots.length-1,j+2)][a];
      return q+.5*u*((r-p)+u*(2*p-5*q+4*r-s+u*(3*(q-r)+s-p)));
    };
    const x=coord(0)+sin(t+(j+u)*.88)*14,y=coord(1)+cos(t*1.36+(j+u)*1.1)*12;
    points.push([x,y,Math.atan2(y-py,x-px)]);px=x;py=y;
  }
  const flames=()=>keep.piece('mane',-98,-34,112,66,plume);
  const reveal=(i:number)=>ease((grow-.81*(1-i/points.length))/.19);
  const tip=reveal(0);
  if(tip>0)at(points[0][0],points[0][1],flames,1.14,.7*tip);
  for(let i=1;i<points.length;i++) {
    const appear=reveal(i);
    if(!appear)continue;
    const [x,y,a]=points[i],u=i/points.length, k=(.31+.74*ease(u*2.8))*(.75+.26*u)*appear;
    at(x,y,()=>{
      if(i%4===0)at(0,-19*k,flames,.6+sin(u*41-t*4)*.24,.4*k,.47*k);
      keep.piece('dragon',-11,-32,31,64,()=>{
        ell(2,0,11,27.9,night);
        row(1,true);
      });
    },a,1,k);
  }
  for(const [i,s] of [[68,-1],[164,1]]) {
    const [x,y]=points[i], size=reveal(i);
    if(size>0)at(x,y,()=>keep.piece('claw',-59,-13,137,100,claw),s*(-.49+.28*sin(t*2+i)),s*1.13*size,1.14*size);
  }
  at(px,py,()=>{
    for(let j=0;j<6;j++)at(-22,8*j-23,flames,.64-j*.266+.14*sin(t*5+j),1.2+.33*sin(j+t*4),.9);
    keep.piece('dragonHead',-131,-123,218,189,dragonHead);
    for(const s of [-1,1])at(57,3,()=>{
      const y=sin(t*2+s)*21;
      g.beginPath();g.moveTo(0,0);g.bezierCurveTo(80,11+y,78,86,-17,67);
      g.bezierCurveTo(-83,54+y,-139,119,-170,43+y);
      for(const [c,w] of [[wine,4.4],[white,2]] as const){g.strokeStyle=c;g.lineWidth=w;g.stroke();}
    },s*.14,1,s*.87);
    faint(.3+power*.7,()=>at(4,-8,()=>keep.piece('gold',-100,-100,200,200,glow),0,.33,.16),true);
  },-.14+.11*sin(t*2),1.05+.15*grow);
}
function bolt(){
  path('M-136 -154L-77 -102L-88 -89L-21 -50L-40 -39L23 0L-10 -6L42 53L-28 -12L0 -10L-54 -37L-34 -48L-104 -88L-89 -101Z',foam);
  path('M-45 -66L-50 -91L-39 -91L-80 -148M-79 -79L-127 -80L-121 -68L-174 -69M-14 -7L-52 12L-90 53',null,foam,2);
}

function trim(w:number){
  box(3,3,69,69,null,2,night,w+2);
  box(3,3,69,69,null,2,gold,w);
  for(let j=0;j<3;j++)at(7,7,()=>ell(7,0,8,3,fire,wine,1),PI*j/4);
  dot(7,7,4,white,night,1.2);
}
const look:Look={
  scene:'koi',name:'Dragon Gate',hint:'A carp climbs the waterfall, leaps the gate and takes to the sky.',grain:15,
  start(keep) {
    let since=10,swim=0,flow=0;
    const thrust=new Spring(103,11), strength=new Spring(58,11), streams=Array.from({length:35},()=>new Spring(140,16));
    const halo=()=>keep.piece('gold',-100,-100,200,200,glow);
    return (v,m)=>{
      const {rush,dt,t}=m;
      if(m.drop&&since>5.2)since=0;
      // Up the falls and through the gate in well under a second, so the dragon arrives with the music.
      const age=since<.4?since*2.6:since+.64;
      if(m.hit) thrust.v+=10;
      const beat=thrust.to(0,dt), power=strength.to(.55*rush+.45*m.bass,dt);
      const leap=ease((age-.13)/.61)*(1-ease((age-4.45)/.85)), transform=ease((age-.72)/.57)*(1-ease((age-4.18)/1.14));
      const burst=exp(-((age-.94)**2)/.035)+exp(-((age-4.79)**2)/.095);
      const scale=min(1.38,v.h/334), y=69+v.top*.61, center=155+v.top*.43;
      swim+=dt*(1.82+power*2.83+beat*3.4+m.beat*2.9);
      flow+=dt*(.59+power*.78+.32*m.beat+transform*.6);
      keep.still('sky',()=>sky(v,y));
      for(let i=0;i<6;i++) {
        const s=i%2?1:-1, x=450+s*(171+floor(i/2)*207+32*sin(t*.15+i));
        at(x,v.top+32+sin(i+t*.26)*19,()=>keep.piece('cloud',-136,-42,272,53,cloud),0,s*.9,.91);
      }
      keep.still('water',()=>waterfall(y));
      streams.forEach((stream,i)=>{
        const u=i/34,x=(u-.5)*215,b=stream.to(m.band(u),dt), speed=flow*(.63+hash(i)*.74);
        at(450+x,y+5,()=>{
          faint(.42+b*.58,()=>keep.piece('torrent',-10,-7,20,110,torrent));
          for(let j=0;j<3;j++) {
            const f=(speed+hash(i)+j/3)%1;
            g.fillStyle=j?'#ccfff6a1':'#7cf7ff9a';
            g.fillRect(-3+2*j,f*108,.9+hash(i+j)*1.6,5+hash(i+3)*11);
          }
        },-x*.00166,.55+hash(i)*.8,(.26+1.07*b+.15*power)*scale);
      });
      keep.still('cliff',()=>cliff(v,y));
      if(transform>0)for(let j=0;j<3;j++) {
        const a=age-1.14-j*1.16;
        faint(transform*exp(-a*a*19),()=>at(450+(j%2?-260:261),y+61,()=>{
          keep.piece('bolt',-180,-160,230,220,bolt);
          at(-28,-85,()=>keep.piece('mist',-100,-100,200,200,mist));
        },0,j%2?1.15:-1.2,1.2),true);
      }
      for(let i=0;i<7;i++) {
        const s=i%2?-1:1;
        at(450+s*(104+16*i+32*sin(t*.4+i)),y+13+i*38+8*cos(t*.76+i),()=>keep.piece('mist',-100,-100,200,200,mist),0,.98,.26);
      }
      faint(.85*(1-transform),()=>{
        for(let i=0;i<6;i++) {
          const s=i%2?1:-1, a=swim*.46+i*3.5;
          at(450+s*(153+24*floor(i/2)+sin(a*.6)*13),center-36+floor(i/2)*60+sin(a*.4)*18-12*beat,()=>keep.piece('small',-39,-14,66,31,small),s*(.74+sin(a)*.29),-s*(.58+hash(i)*.27),.77);
        }
      });
      const x=lerp(493+sin(t*.9)*23+beat*14,441,leap),fy=lerp(189+v.top*.36-power*49+8*sin(swim*.77)-beat*20,y-45,leap);
      faint(1-ease((age-.74)/.24)+ease((age-4.64)/.49),()=>{
        at(x,fy,()=>{
          faint(.12+power*.56+m.voice*.22+leap*.3,()=>at(-49,1,halo,0,1.67,1.28),true);
          fish(keep,swim,power,m.voice);
          faint(.22+.72*m.voice,()=>at(28,-6,halo,0,.18),true);
        },-.42+.09*sin(swim-.3)-beat*.19-leap*.78,scale*(1-leap*.6));
      });
      if(transform>0) {
        const k=.15+.85*transform;
        // Make the pieces at flying size even when the first frame is a tiny glint.
        if(age<.72+dt) at(v.l-580,center,()=>dragon(keep,t,1,0));
        faint(transform,()=>at(450,lerp(y-6,center,transform),()=>dragon(keep,t*1.48,transform,m.voice),0,k*min(scale,1.075)*(1+beat*.035)));
      }
      if(burst>.001) {
        const py=lerp(y-11,center,age>3 ? .83:.06);
        faint(burst,()=>at(450,py,halo,0,2.1,1.86),true);
      }
      if(age<5.65)for(let i=0;i<112;i++) {
        const end=age>3, u=clamp((age-(end?4.04:.48)-hash(i+4)*.44)/1.16);
        if(!u||u===1)continue;
        const a=hash(i)*TAU,d=(end?280:240)*(.4+hash(i+21))*(end?1-u:u);
        const x=450+cos(a)*d,yy=(end?lerp(center,fy,u):y)+sin(a)*d*.57+u*56;
        at(x,yy,()=>keep.piece('spark',-7,-7,14,14,()=>star(0,0,4,6,2,white,gold)),a,(.32+hash(i+7)*.64)*sin(PI*u));
      }
      for(let i=0;i<82;i++) {
        const p=(hash(i)+flow*(.57+hash(i+43)))%1;
        const x=450+(i%2?1:-1)*(hash(i+11)*129+p*97),yy=300-sin(PI*p)*(48+hash(i+41)*142)*(1+.35*power);
        at(x,yy,()=>keep.piece('drop',-3,-5,6,10,()=>ell(0,0,1.7,3.7,foam)),sin(i)*.72,(.42+hash(i+9)*.55)*sin(PI*p));
      }
      for(let i=-Math.ceil(v.w/205);i<=Math.ceil(v.w/205);i++){
        at(450+i*107+18*sin(t+i),322+7*sin(i*5+flow*2)-beat*9,()=>keep.piece('foam',-80,-60,160,104,billow),0,1.21,.87+.23*sin(i+flow*2)+.21*power);
      }
      since+=dt;
    };
  },
  seek({w,h,at:pos,hover,wave,t}){
    const x=pos*w,y=h/2;
    box(0,0,w,h,night);box(0,0,x,h,jade);
    for(let i=0;i<w;i+=4){
      const q=wave?.length?wave[floor(i/w*wave.length)]:.4;
      const a=1+q*(y-1),p=.5+.5*sin(i*.19-t*2);
      if(i<x){
        g.fillStyle='#52babc';g.fillRect(i,y-a*.47,4.1,a*.94);
        g.fillStyle=foam;g.fillRect(i,y+p*3,4,1.5);
      }else{
        g.fillStyle='#336888';g.fillRect(i,y-a,3,a*2);
        g.fillStyle='#79afc7';g.fillRect(i,y-a,3,1+p*3);
      }
    }
    at(w-h*.89,h*.24,gate,0,h/115,h/96);
    if(hover>=0)line(w*hover,0,w*hover,h,white,1.4);
    line(x,0,x,h,gold,2);
    at(x,y,small,.1*sin(4*t),h/31);
  },
  knob(){
    dot(0,0,28,night,gold,2);dot(0,0,23,jade,foam,1);
    for(let j=0;j<2;j++)at(0,0,()=>{
      path('M-22 0Q-19 -25 6 -20Q21 -17 24 0L15 -3L9 6L11 -10C-6 -23 -4 7 -22 0Z',j?fire:white,night,1.4);
      dot(-15,-6,2.2,night);
    },PI*j);
    dot(0,0,5,gold,night,1.4);
  },
  frame(){trim(3);},panel(){trim(1.35);},
};
export default look;
