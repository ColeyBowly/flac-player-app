import { abs, at, box, clamp, cos, dot, down, ell, faint, floor, g, hash, lin, line, max, min, path, poly, sin, Spring, TAU, type Kept } from '../brush';
import type { Look, View } from '../look';

const ink = '#141214', paper = '#fff2d9', red = '#bd1022', light = '#f33630';
function ease(x: number) { x = clamp(x); return x*x*(3-2*x); }

function landscape(v: View, cy: number, scale: number) {
  box(v.l,v.top,v.w,v.h,down(v.top,v.h,'#cfbca5','#f6ead2','#fff5df','#c1ad96'));
  at(483,cy,() => {
    dot(0,0,141,down(-145,270,'#a8061e','#e42026','#bc0016'));
    for (let i=0;i<880;i++) {
      const a=hash(i)*TAU, d=140+hash(i+104)*3;
      line(d*cos(a),d*sin(a),d*cos(a)+hash(i+234)*5-2,d*sin(a),'#b6102388',hash(i+10)*1.2);
    }
    for (let y=-140;y<141;y+=1.5) {
      const x=Math.sqrt(141*141-y*y);
      line(-x,y,x,y,hash(y)>.5?'#fff0cd14':'#30130b10',hash(y+9)*1.45);
    }
  },0,scale);
  for(let i=0;i<95;i++) {
    const x=v.l+hash(i+113)*v.w, y=v.top+hash(i+21)*v.h*.69;
    if(abs(x-480)>125*scale) ell(x,y,hash(i+41)*135,.3+hash(i+98)**3*3,'#fff7de73');
  }
  // Broken ridgelines, with dry strokes running down the lee side.
  for(let j=0;j<3;j++) {
    const bottom=190+j*36, points=[v.l-14,bottom];
    for(let x=v.l-14;x<v.r+20;x+=3) {
      const k=clamp((abs(x-468)-68)/200), u=x+j*178;
      const y=bottom-18-k*(62+36*sin(u*.025)+23*sin(u*.059)+9*sin(u*.18)+hash(u)*10-v.top*.44);
      points.push(x,y);
    }
    points.push(v.r+20,bottom);
    poly(points,down(bottom-127,127,['#83786e','#625957','#363133'][j],'#f6ead222'));
    for(let i=2;i<points.length-2;i+=2) {
      const x=points[i],y=points[i+1], h=(bottom-y)*hash(i+31)*.83;
      poly([x,y,x+4,y+3,x+h*.56,y+h,x+h*.24,y+h*.6],null,'#211c1c1a',hash(i)*2);
      if(hash(i+j*5)>.61) poly([x,y,x-3,y+8,x-h*.75,y+h], '#fff4de7a');
    }
  }
  for(let i=0;i<v.w*3;i++) {
    const x=v.l+hash(i+9)*v.w,y=v.top+hash(i+62)*v.h;
    line(x,y,x+hash(i)*5,y+hash(i+33)*2,'#4d2b1e1c',.4);
  }
  for(let i=0;i<10;i++) {
    const x=165+hash(i+221)*136,y=15+v.top*.56+hash(i+312)*32;
    at(x,y,()=>path('M-10 -4Q-5 -5 0 0Q4 -7 10 -6Q4 -4 0 3Z',ink),sin(i)*.32,.42+hash(i)*.62);
  }
}

function gate() {
  path('M-58 0L-65 149H-50L-46 1M45 37L40 24L48 30L51 14L53 31L58 22L65 149H52Z','#352f2e');
  path('M-97 -21Q-57 -6 21 -9L15 -6L43 -6L23 -2L35 1Q-58 5 -93 -9Z M-81 -6L-78 2L8 8L-12 3M-77 19H31L24 22L33 26H-77Z',ink);
  path('M-92 -20Q-47 -9 19 -11M-57 7L-62 138M54 35L60 134M-72 21H14',null,'#fff1d895',1.3);
  path('M-51 26Q-19 64 50 38M-49 27Q-18 67 50 38',null,ink,1.2);
  for(let i=0;i<5;i++) at(-42+18*i,37+9*sin(i*.68),()=>path('M-2 0V9H0L-2 17L4 12L2 7L3 0Z',i===3?red:paper),.4);
  box(-8,-3,13,26,ink,0,'#dbc8af'); box(-6,0,9,20,red);
  for(let j=0;j<7;j++) line(-63,9+j,-42,8+j*1.1,j%2?'#675951':ink,1.4);
}
function field(v: View) {
  box(v.l,198,v.w,96,down(198,96,'#eee1cc00','#efe3d0','#78695c'));
  for(let j=0;j<3;j++) {
    const base=268+28*j;
    for(let i=0;i<v.w*.6;i++) {
      const x=v.l+hash(i+120*j)*v.w,h=22+hash(i+322*j)*53+15*sin(x*.019+j),w=10+hash(i)*37;
      const c=['#938679','#5b5250',ink][j];
      poly([x,base,x-w*.38,base-h*.69,x-w,base-h,x-w*.31,base-h*.66,x+2,base],c);
      if(i%3===1) ell(x-w,base-h,1.5,10,i%2?paper:c,null,0,-.66);
    }
    box(v.l,base-33,v.w,120,down(base-33,37,'#201c1b00',j===2?ink:'#5f5550'));
  }
}
function grasses(dark: boolean) {
  const c=dark?ink:'#fdf0da';
  for(let j=0;j<7;j++) {
    const h=42+47*hash(j+2), x=hash(j+31)*31, y=-h, w=8+hash(j+1)*26;
    g.beginPath(); g.moveTo(x,1); g.quadraticCurveTo(x-4,y*.73,x-w,y);
    g.quadraticCurveTo(x-2,y*.71,x+2.7,1); g.fillStyle=c; g.fill();
    if(j%3===0) at(x-w,y,()=>{
      for(let k=0;k<18;k++) {
        const u=k/18, a=-u*12, b=-u*20;
        poly([a,b,a-7+9*(k%2),b-9,a+1.3,b],c);
      }
      line(0,0,-17,-27,c,.72);
    },-.16);
  }
}
function head() {
  // The cheek is lit through a gap between the brim and the scarf.
  path('M-23 -33L18 -31L21 -14L27 -6L23 -4L19 11L-8 20L-23 12L-38 17L-27 -3L-40 6L-29 -25Z',ink);
  path('M12 -20L20 -15L27 -6L22 -5L22 -1L16 3L10 -6L17 -8L8 -13Z','#ffe9ce');
  path('M8 -14L21 -12L16 -9L13 -10Z',ink);
  path('M13 -11L19 -12L17 -10Z',paper);
  path('M-16 -14Q-21 10 -55 14Q-34 11 -27 -12Q-43 12 -72 3Q-47 6 -31 -19M-29 -16Q-36 4 -64 -5Q-42 -3 -36 -17',ink);
  path('M-27 -2Q-6 8 24 -5L20 8L11 17L-31 11Z',red,ink,1.4);
  path('M-9 6L22 -3L1 6L20 2L10 9L-19 9Z','#610c19');
  at(0,-23,()=>{
    ell(0,2,77,9,ink,paper,1);
    path('M-80 2Q-37 -18 -8 -37L5 -37Q28 -21 80 2Q21 -6 -80 2',down(-38,40,'#151315','#46332c',ink),ink,2);
    for(let i=-36;i<=36;i++) {
      const u=i/36, x=u*74, y=5*u*u-3;
      line(u*6,-36+abs(u)*3,x,y+hash(i)*5,i%4?'#e4c3a26b':paper,i%4 ? .63:1.2);
    }
    for(let i=0;i<5;i++) {
      const w=16+i*12.8, y=-30+i*7;
      poly([-w,y,0,y-3,w,y],null,'#191517',1.4);
    }
    path('M-82 3Q-1 -8 81 2M-78 1L-7 -36H6L76 0',null,paper,1.35);
    ell(-1,-37,9,2.2,ink,paper,.85);
    path('M-77 2Q-12 -5 77 2L42 3L-59 4Z',ink);
  },.096);
  path('M-44 -17Q-25 17 9 18M41 -13L19 12',null,'#e4caac',1);
}
function coat() {
  path('M-33 -72L-13 -82L17 -78L35 -58L42 -26L31 -8L36 8L-41 13L-33 -17L-51 -45Z',ink);
  path('M8 -79L19 -74L31 -58L28 -53L12 -66L27 -44L5 -15L17 -42L-6 -62Z','#4b3e3a');
  path('M23 -67L30 -55L11 -21L16 -40L-12 -67L8 -50Z','#a79686');
  path('M-38 -16L32 -22L35 -8L-38 -1Z',red,ink,2);
  for(let i=0;i<3;i++) line(-31,-13+i*4,33,-18+i*4,i===1?'#f05740':ink,1);
  path('M-34 -74Q-19 -93 23 -80L28 -69L12 -62L-16 -58L-48 -64Z','#8c0918',ink,2);
  path('M-40 -70Q-18 -72 27 -76Q8 -67 -23 -66L13 -65L-17 -61Z',light);
  path('M-34 -68L-19 -77L16 -79L-9 -75Z',paper);
}
function robes() {
  for(const s of [-1,1]) at(s*62,74,()=>{
    path('M-21 0L12 -7L19 32L37 45L39 54H-9L-11 38Z',ink);
    for(let i=0;i<6;i++)line(-14+i,12+5*i,15+i,8+5*i,i===4?red:'#836e60',2);
    path('M11 34L35 45L17 41L6 46Z','#ad9382');
    line(-9,50,37,50,red,2);
  },0,s,1);
  path('M-35 -11L32 -17L64 19L74 49L103 83L83 80L91 92L50 84L29 70L17 40L13 78L-4 94L-58 100L-117 82L-93 77L-129 72L-76 39Z',ink);
  path('M-26 -4L-83 69L-55 54L-88 85L-41 70L-65 83L-26 81L-7 14L-39 68L-20 24L-54 51ZM12 -7L62 55L37 43L68 75L40 67ZM23 -11L50 16L68 50L43 19Z','#433938');
  path('M26 -10L64 22L78 57L59 26ZM-40 8L-69 48L-118 71L-73 46ZM-8 32L-40 88L-30 81Z','#978679');
  path('M-43 -4Q-92 25 -171 31Q-97 32 -32 -1M16 1L82 82L63 62Z',red);
  path('M-139 24Q-68 17 32 -13L33 -5Q-64 22 -139 30Z',ink,paper,1);
  for(let i=0;i<5;i++)line(-127+i*4,23-i*.5,-126+i*4,29-i*.5,red,1.7);
}
function sleeve() {
  path('M-12 -14L1 -23L23 -19L55 -9L56 13L29 29L26 22L12 28L-18 10Z',ink,'#4b3d39',1.2);
  path('M-15 -13L2 -23L24 -19L33 -13L5 -18L-7 -12L14 -16L-7 -6Z','#a9917f');
  path('M4 21L37 3L19 18L41 8L28 25L25 19Z','#453a38');
  dot(0,0,11,ink,paper,1); dot(0,0,9,null,red,1.2);
  for(let j=0;j<3;j++) at(0,0,()=>path('M0 -8L3 -3L0 -1L-3 -3Z',paper),j*TAU/3);
}
function bracer() {
  path('M-6 -12L41 -9L49 5L1 14L-11 9Z',ink);
  for(let i=0;i<5;i++) {
    const x=i*7;
    poly([x,-11,x+8,-9,x+10,7,x+2,11],i%2?'#322625':'#51403c',ink,1.2);
    line(x,-9,x+2,6,i%2?red:paper,1);
    dot(x+4,-5,1.1,paper);
  }
  path('M30 -9L40 -10L46 7L34 8Z',red,ink,1.2);
}
function steel() {
  path('M0 -4Q71 -5 174 -18L165 -10Q86 1 0 3Z',paper,ink,1.65);
  path('M0 -3Q75 -4 169 -16L107 -6L22 0L0 0Z','#655653');
  line(0,-3,38,-4,red,1.7);
}
function grip() {
  box(-35,-4.6,50,9.2,ink,2,paper,1);
  for(let i=-32;i<11;i+=6)poly([i,-.5,i+3,-3,i+5,0,i+2,3],paper);
  box(-37,-5,5,10,red,1,ink);
  ell(13,0,3.5,14,ink,paper,1.3);
  path('M-13 -6L-9 -10L5 -8L9 -2L7 6L0 9L-11 7Z','#d2a685',ink,1.5);
  for(let i=0;i<4;i++)line(-10+i*4,1,-9+i*4,7,'#56332e',1.3);
}
function thumb() {
  path('M-10 -6L3 -7L5 -3L-4 -1L-9 -2Z',paper,ink,1);
}

function cloth(t: number, wind: number) {
  const wave=(x:number)=>sin(t*5-x*.039)*(.07+.073*wind)*x + x*(.21-.33*wind);
  function ribbon(y:number, width:number, length:number, tone:string, slope:number) {
    g.beginPath(); g.moveTo(-9,y);
    for(let i=0;i<=24;i++) {
      const x=i*length/24;
      g.lineTo(-12-x,y+wave(x)+x*slope);
    }
    for(let i=24;i>=0;i--) {
      const x=i*length/24;
      g.lineTo(-12-x,y+wave(x)+x*slope+width*(1-i/26));
    }
    g.fillStyle=tone; g.fill();
  }
  const a=wave(98), b=wave(177), c=wave(219);
  g.beginPath(); g.moveTo(-7,-72);
  g.bezierCurveTo(-94,-94+a,-97,-39+b,-206,-60+c);
  g.lineTo(-180,-44+c); g.lineTo(-232,-47+c);
  g.quadraticCurveTo(-191,-21+b,-121,-30+a);
  g.lineTo(-193,-8+b); g.lineTo(-174,-7+b); g.lineTo(-211,7+b);
  g.lineTo(-131,-2+a); g.lineTo(-157,12+a); g.lineTo(-78,0);
  g.lineTo(-126,24+a); g.quadraticCurveTo(-74,22+a,-28,-6);
  g.fillStyle=ink; g.fill();
  for(let i=0;i<7;i++) {
    const h=i*8;
    g.beginPath(); g.moveTo(-21,-71+h);
    const end=-179+i*13;
    g.bezierCurveTo(-85,-91+a+h,-104,-33+b+h,end,-55+c*.63+1.12*h);
    g.bezierCurveTo(-103,-35+b+h,-80,-79+a+h,-21,-71+h);
    g.fillStyle=i===0?paper:i===4?red:'#554642'; g.fill();
  }
  ribbon(-79,15,235,red,-.073); ribbon(-77,2.7,219,light,-.073);
  ribbon(-80,9,201,'#8d0c1b',-.17);
  ribbon(-107,6,161,ink,-.1); ribbon(-107,2,187,ink,-.18);
}
function trail() {
  path('M-104 -125C66 -163 236 -61 215 35C209 63 161 89 101 94Q213 73 206 17C196 -74 59 -146 -104 -125',red);
  path('M-15 -124C138 -118 227 -30 210 36C213 -28 133 -120 -15 -124',paper,paper,1);
  for(let i=0;i<110;i++) {
    const u=hash(i)*2.7-1.8;
    at(212*cos(u),120*sin(u),()=>ell(hash(i+57)*20-10,0,hash(i+3)*2,hash(i+7)*8,ink),u);
  }
}
function fighter(keep:Kept, t:number, wind:number, tilt:number, reach:number, lift:number, angle:number, blade:number, gleam:number, slash:number) {
  keep.piece('robes',-142,-23,250,158,robes);
  at(0,0,()=>{
    cloth(t,wind);
    keep.piece('coat',-55,-99,105,120,coat);
    at(28,-42,()=>keep.piece('offhand',-48,-15,80,64,()=>{
      path('M-9 -2L14 -11L26 19L-32 40L-31 25L5 12Z',ink,'#54423e');
      path('M-31 24L-22 24L-24 40L-34 42L-45 38L-42 31Z','#ba896a',ink,1.5);
      for(let i=0;i<4;i++)line(-40+i*4,34,-38+i*4,39,ink);
      line(12,-8,22,16,'#bea38d',1.8);
    }));
    at(-5,-91,()=>keep.piece('hat',-87,-69,175,96,head),-.44*tilt+.024*sin(t*3));
    faint(gleam,()=>at(12,-102,()=>keep.piece('eye',-27,-6,54,12,()=>ell(0,0,27,6,lin(-27,0,54,0,'#ff231000',light,paper,light,'#ff231000'))),.055,1,.32));
    const x=34+reach*46,y=-12-lift*59, dx=x-3, dy=y+56;
    const a=Math.atan2(dy,dx)+Math.acos(clamp(Math.hypot(dx,dy)/91)), ex=3+46*cos(a),ey=-56+46*sin(a);
    at(3,-56,()=>keep.piece('arm',-22,-26,82,58,sleeve),a);
    at(ex,ey,()=>keep.piece('wrist',-14,-16,65,34,bracer),Math.atan2(y-ey,x-ex),Math.hypot(y-ey,x-ex)/45,1);
    faint(abs(slash),()=>at(30,-34,()=>keep.piece('arc',-115,-156,360,273,trail),angle*.31,1.16,slash<0?-1:1));
    at(x,y,()=>{
      at(14,0,()=>keep.piece('blade',-2,-21,179,28,steel),0,blade,1);
      keep.piece('hilt',-41,-17,60,34,grip);
      at(0,0,()=>keep.piece('thumb',-13,-12,22,16,thumb),-.08*(1-blade),1+(1-blade)*.74,1);
    },angle);
  },tilt);
}

function spill() {
  for(let i=0;i<350;i++) {
    const x=hash(i)*1200-600, y=hash(i+454)**3*166, r=(1-y/200)*(1+hash(i+46)**5*41);
    at(x,y,()=>ell(0,0,r*1.08,r*1.34,ink),.45*sin(i));
    if(i%17===0) {
      const h=50+hash(i+5)*154;
      poly([x-7,0,x+3,0,x+1,h,x-2,h],ink); dot(x,h,3,ink);
    }
  }
  for(let i=0;i<35;i++) {
    const x=hash(i+32)*1200-600;
    poly([x-36,-3,x+58,-8,x-136,45*hash(i)],red);
  }
}
// Cut a single rendered frame, so both banks of grass and every petal match as it closes.
function split(keep:Kept, copy:CanvasRenderingContext2D, v:View, age:number, cy:number) {
  const gap=ease(age/.53)*(1-ease((age-2.41)/1.46)), flood=.36*ease((age-.1)/.7)*(1-ease((age-1.3)/1.5));
  const w=v.w,h=v.h, d=gap*(22+h*.047), slide=gap*(43+w*.033), slope=-.34;
  if(gap>0) {
    const c=copy.canvas;
    if(c.width!==g.canvas.width||c.height!==g.canvas.height) { c.width=g.canvas.width;c.height=g.canvas.height; }
    copy.drawImage(g.canvas,0,0);
    box(v.l,v.top,w,h,ink);
    for(const s of [-1,1]) {
      g.save();g.translate(450,cy);
      g.beginPath();g.moveTo(-w,-w*slope+s*d);g.lineTo(w,w*slope+s*d);
      g.lineTo(w,s*(w+h));g.lineTo(-w,s*(w+h));g.closePath();g.clip();
      const k=1+slide*2/w;
      g.drawImage(c,-w*k/2+s*slide,(v.top-cy)*k+s*(slide*slope+d),w*k,h*k);
      g.restore();
      at(450,cy+s*(d-3),()=>keep.piece('spill',-610,-14,1220,231,spill),Math.atan(slope),w/1020,s*(.02+flood*h/344));
    }
  }
  const length=ease(age/.145), bright=1-ease((age-.12)/.37);
  at(450,cy,()=>{
    faint(gap,()=>path('M-610 -6L282 -3L600 -10L114 6L-347 3L-600 14L-95 0Z',red));
    faint(bright,()=>at(-600,0,()=>{
      path('M0 -7L272 -15L1250 -1L940 9L0 5Z',ink);
      path('M0 3L481 -6L1240 -1L273 4Z',paper);
      line(5,9,1178,-3,light,2);
    },0,length,1));
  },Math.atan(slope),w/1050,1);
}
function seal() {
  dot(0,0,11,red,ink,1.2);
  for(let i=0;i<5;i++)at(0,0,()=>path('M0 -1Q-6 -9 0 -7Q6 -9 0 -1Z',paper),TAU*i/5);
  dot(0,0,1.6,paper);
}
function trim(w:number) {
  box(3,3,69,69,null,0,ink,w);
  box(5.6,5.6,65,65,null,0,red,1);
  path('M1 24L2 1L24 1L13 6L6 14Z',ink);
  at(8,8,seal,0,.6);
}

const look:Look={
  scene:'ronin',name:'Crimson Ronin',hint:'Silver grass bends with the notes. One stroke of the sword splits the sun.',grain:26,
  start(keep) {
    const copy=document.createElement('canvas').getContext('2d',{alpha:false})!;
    const gust=new Spring(85,13), body=new Spring(210,23), wrist=new Spring(410,32), arm=new Spring(378,29), lift=new Spring(350,29), steel=new Spring(260,27);
    const reeds=Array.from({length:48},()=>new Spring(148,19));
    steel.x=1;
    let age=12, action=4, beat=9, t=0;
    return (v,m)=>{
      const {dt,rush}=m;
      if(m.drop&&age>4.68) age=0;
      if(m.hit&&age>4.68) {action=(action+1)%5;beat=0;}
      // One held breath, then the cut lands with the music.
      const cut=age-.13, still=age<.11, big=age<4.2, draw=ease(cut/.115)*(1-ease((cut-2.06)/1.75));
      const wind=gust.to(.15+.53*rush+.29*m.mid+.41*m.beat,still?0:dt);
      t+=dt*(still ? .04:.32+wind+draw*.8);
      const k=min(1.42,v.h/334), hip=max(316-128*k,184+v.top*.41), cy=hip-37*k, pan=sin(t*.48)*5;
      keep.still('world',()=>landscape(v,cy,k));
      at(450+min(220*k,243)+pan,hip-83*k,()=>keep.piece('gate',-103,-27,176,190,gate),.12,.96*k);
      keep.still('field',()=>field(v));
      reeds.forEach((s,i)=>s.to(m.band(i/47),still?0:dt));
      function grass(front:boolean) {
        const n=Math.ceil(v.w/(front?23:18))+5;
        for(let i=0;i<n;i++) {
          const u=i/n, x=v.l+u*(v.w+95), b=reeds[floor(u*48)].x;
          const h=(front ? .94:.72)+.37*hash(i)+(front ? .47:1.04)*b+.15*sin(x*.019+t*3);
          const low=.71+.29*clamp((abs(x-474)-42)/145);
          at(x+pan*(front?2:.6),front?354:315,()=>keep.piece(front?'rush':'reed',-56,-126,92,130,()=>grasses(front)),-.09-.19*wind+.135*sin(t*3+x*.018),.92,h*low);
        }
      }
      grass(false);
      const push=beat<.31?1-ease((beat-.095)/.215):0, strike=action===2||action===3;
      const follow=big?draw:push, lean=big?draw*.22-.13*(1-draw)*(1-ease((age-3.5)/.7)):[-.038,-.079,.16,.09,-.05][action]*push;
      const tilt=body.to(lean+.016*sin(t*3),dt), reach=arm.to(big?draw:[-.2,.47,.95,.52,.035][action]*push,dt);
      const high=lift.to(big?draw*.95:[.08,.27,.49,.77,.2][action]*push,dt);
      const angle=wrist.to(big?-.08-draw*.61:.088+[.16,-.55,.18,-1.05,-.26][action]*push,dt);
      const sheathed=(action===4||action===0)&&beat<.79;
      const length=steel.to(big ? .06+.94*draw:sheathed ? .04+(action===0 ? .12*push:0):1,dt);
      const flash=big?-draw*(1-ease((cut-.1)/.36)):strike?follow*(action===2?1:-1):0;
      at(443+pan*1.5,hip+sin(t*2)*2,()=>fighter(keep,t,wind,tilt,reach,high,angle,max(.055,length),m.voice,flash),0,k);
      grass(true);
      for(let i=0;i<54;i++) {
        const x=v.r+26-(hash(i)*(v.w+52)+t*(31+hash(i+63)*121))%(v.w+52);
        const y=v.top+hash(i+34)*v.h+sin(t*2+i)*23;
        at(x,y,()=>keep.piece(i%4?'petal':'ash',-8,-5,17,11,()=>path('M-7 0Q-4 -5 7 -2L4 0L7 1Q0 5 -7 0',i%4?red:ink)),sin(i+t*2)*1.7,.32+hash(i+22)**3*1.08,.25+.78*abs(cos(t*4+i)));
      }
      if(cut>0&&cut<3.9) split(keep,copy,v,cut,cy);
      age+=dt;beat+=dt;
    };
  },
  seek({w,h,at:pos,wave,hover}) {
    box(0,0,w,h,'#f4e8d2');
    const x=w*pos,y=h/2;
    for(let i=0;i<w;i+=2) {
      const q=wave?.length?wave[floor(i/w*wave.length)]:.32;
      const b=y*(.21+.72*q)+hash(i)*1.5;
      g.fillStyle=i<x?ink:'#b7a58f';g.fillRect(i,y-b,2.1,b*2);
    }
    for(let j=0;j<15;j++) {
      const d=(hash(j)-.5)*h*.64;
      line(0,y+d,x,y+d*.41,j%3?'#191313a8':'#ffe3bc4d',.85);
    }
    line(0,y,x,y,red,2);
    at(x,y,()=>{
      path('M-64 12L-22 -7L0 0L-61 18Z',paper,ink,2);
      path('M-64 12L-22 -7L-6 -2L-61 15Z','#68595a');
      path('M-22 -7L0 0L-16 4Z',red);
      line(0,-22,0,22,red,2.7);
      dot(0,0,4,red,paper,1.2);
    },0,h/46);
    if(hover>=0)line(hover*w,0,hover*w,h,red,1.5);
  },
  frame(){trim(4.5);},panel(){trim(1.5);},
  knob(){
    dot(0,0,28,ink,paper,1.5);dot(0,0,24,null,'#cbb399',1);
    for(let i=0;i<12;i++)at(0,0,()=>poly([-4,-19,0,-24,4,-19,0,-14],paper),TAU*i/12);
    at(0,0,seal,0,1.25);
  },
};
export default look;
