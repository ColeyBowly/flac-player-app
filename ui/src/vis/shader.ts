import { live } from '../bridge';
import type { VisDef } from './types';
import type { Audio } from './audio';

const VERT = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}`;
const HEAD = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 R; uniform float T,dt,bass,mid,treb,beat,gain,detail,fall,light; uniform vec3 cg,cw,ch; uniform sampler2D S,P;
// S: row 0 = spectrum now, row 1 = waveform; history shaders read more rows. P = previous frame.
vec3 ramp(float k){k=clamp(k,0.,1.);return k<.72?mix(cg,cw,k/.72):mix(cw,ch,(k-.72)/.28);}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
`;

const BANDS = 128, HIST = 96;

function shader(id: string, name: string, hint: string, uses: VisDef['uses'], body: string, feedback = false): VisDef {
  return { id, name, hint, uses, make(c) {
    const gl = c.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This visualizer needs a graphics card with WebGL 2.');
    const build = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`); return s; };
    const link = (fs: string) => { const p = gl.createProgram()!; gl.attachShader(p, build(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, build(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); const u: Record<string, WebGLUniformLocation | null> = {}; for (const k of ['R', 'T', 'dt', 'bass', 'mid', 'treb', 'beat', 'gain', 'detail', 'fall', 'light', 'cg', 'cw', 'ch', 'S', 'P', 'I']) u[k] = gl.getUniformLocation(p, k); return { p, u }; };
    const main = link(HEAD + body);
    // Feedback effects store plain intensity, then colour it here, so a theme change recolours the whole picture.
    const show = feedback ? link(HEAD + `uniform sampler2D I;void main(){vec2 u=gl_FragCoord.xy/R;float k=texture(I,u).r;o=vec4(ramp(k),1);}`) : null;
    gl.bindVertexArray(gl.createVertexArray());
    const tex = gl.createTexture(), data = new Float32Array(BANDS * HIST), now = new Float32Array(BANDS), sm = new Float32Array(BANDS);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, BANDS, HIST, 0, gl.RED, gl.FLOAT, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    let buf: { t: WebGLTexture; f: WebGLFramebuffer }[] = [], W = 0, H = 0, flip = 0, histAcc = 0;
    if (feedback) gl.getExtension('EXT_color_buffer_float'), gl.getExtension('OES_texture_float_linear');
    const targets = () => {
      buf.forEach(b => { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f); });
      buf = [0, 1].map(() => { const t = gl.createTexture()!, f = gl.createFramebuffer()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.HALF_FLOAT, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f }; });
    };
    return {
      frame(a: Audio, dt, p, o) {
        if (c.width !== W || c.height !== H) { W = c.width; H = c.height; if (feedback) targets(); }
        a.bands(now, o.gain); const drop = Math.exp(-dt * (2 + o.fall * 14));
        for (let i = 0; i < BANDS; i++) sm[i] = Math.max(now[i], sm[i] * drop);
        histAcc += dt; if (histAcc > 1 / 30) { histAcc %= 1 / 30; data.copyWithin(BANDS * 3, BANDS * 2, BANDS * (HIST - 1)); data.set(sm, BANDS * 2); }
        data.set(sm, 0);
        const step = Math.floor(a.mono.length / 4 / BANDS); for (let i = 0; i < BANDS; i++) data[BANDS + i] = a.mono[a.mono.length - (BANDS - i) * step] * o.gain * a.lift;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BANDS, HIST, gl.RED, gl.FLOAT, data);
        const use = (q: { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }) => {
          const u = q.u; gl.useProgram(q.p); gl.viewport(0, 0, W, H);
          gl.uniform2f(u.R, W, H); gl.uniform1f(u.T, a.time); gl.uniform1f(u.dt, dt); gl.uniform1f(u.bass, a.bass); gl.uniform1f(u.mid, a.mid); gl.uniform1f(u.treb, a.treb); gl.uniform1f(u.beat, a.beat);
          gl.uniform1f(u.gain, o.gain); gl.uniform1f(u.detail, o.detail); gl.uniform1f(u.fall, o.fall); gl.uniform1f(u.light, p.light ? 1 : 0);
          for (const [k, v] of [['cg', p.glass], ['cw', p.glow], ['ch', p.hot]] as const) gl.uniform3f(u[k], v[0] / 255, v[1] / 255, v[2] / 255);
          gl.uniform1i(u.S, 0); gl.uniform1i(u.P, 1); gl.uniform1i(u.I, 1);
        };
        if (!feedback) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); use(main); gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, buf[flip].t); gl.bindFramebuffer(gl.FRAMEBUFFER, buf[1 - flip].f); use(main); gl.drawArrays(gl.TRIANGLES, 0, 3); flip = 1 - flip;
        gl.bindTexture(gl.TEXTURE_2D, buf[flip].t); gl.bindFramebuffer(gl.FRAMEBUFFER, null); use(show!); gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      destroy() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
  } };
}

const SAMPLE = `float sp(float x,float row){float f=clamp(x,0.,1.)*127.;int i=int(f);return mix(texelFetch(S,ivec2(i,int(row)),0).r,texelFetch(S,ivec2(min(i+1,127),int(row)),0).r,fract(f));}\n`;

export const ridges = shader('ridges', 'Ridgelines', 'The last three seconds of sound as a mountain range', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 u=gl_FragCoord.xy/R; vec3 c=cg; float px=1.5/R.y, N=floor(18.+detail*30.);
  // Front to back: the first ridge that covers this pixel wins.
  for(float i=0.;i<N;i++){ float z=i/N, base=.06+.72*pow(z,.86), w=mix(1.,.62,z), x=(u.x-.5)/w+.5;
    if(x<0.||x>1.) continue;
    float m=abs(x-.5)*2., e=smoothstep(1.,.55,m), a=sp(m,2.+z*92.);
    float y=base+e*a*a*.36*(1.-z*.35)+e*.006*sin(x*60.+i*3.)*a;
    if(u.y<y+px){ float line=smoothstep(px*2.2,px*.4,abs(u.y-y)); vec3 fill=mix(cg,ramp(.1),smoothstep(.12,0.,y-u.y)*(1.-z));
      c=mix(fill,ramp(.45+a*.6),line*(1.-z*.6)); break; } }
  o=vec4(c,1); }`);

export const tunnel = shader('tunnel', 'Tunnel', 'Fly down a pipe lit by the spectrum', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 u=(gl_FragCoord.xy-.5*R)/R.y; u+=.12*vec2(sin(T*.7),cos(T*.53));
  float r=length(u)+1e-4, a=atan(u.y,u.x)/6.28318+.5, d=.32/r, z=d+T*2.2;
  float seg=floor(12.+detail*28.), tw=a+.06*sin(z*.35+T), cell=floor(tw*seg), ring=floor(z*2.);
  float band=abs(mod(cell/seg*2.+.02*ring,2.)-1.), age=clamp(d*6.,0.,90.);
  float e=sp(band,2.+age); vec2 f=abs(fract(vec2(tw*seg,z*2.))-.5);
  float tile=smoothstep(.47,.40,f.x)*smoothstep(.47,.40,f.y);
  float k=tile*(.05+e*e*1.15)*(.75+.25*h21(vec2(cell,ring)));
  k*=smoothstep(7.,.6,d); k+=exp(-r*9.)*(.25+bass*.8)+beat*.12*tile*smoothstep(4.,0.,d);
  o=vec4(ramp(k),1); }`);

export const ink = shader('ink', 'Ink', 'Slow liquid that blooms on every beat', ['gain', 'fall', 'detail'], SAMPLE + `
float psi(vec2 p){ return ns(p+vec2(T*.5,-T*.3))+.5*ns(p*2.1-vec2(T*.4,T*.6)+9.); }
void main(){ vec2 u=gl_FragCoord.xy/R, q=(gl_FragCoord.xy-.5*R)/R.y; float s=2.+detail*4., e=.02;
  vec2 p=q*s; vec2 v=vec2(psi(p+vec2(0,e))-psi(p-vec2(0,e)),psi(p-vec2(e,0))-psi(p+vec2(e,0)))/(2.*e);
  vec2 back=q-v*dt*(.05+mid*.16)-q*dt*(.10+bass*.45);
  float k=texture(P,back*R.y/R+.5).r*exp(-dt*(.25+fall*2.));
  float r=length(q), th=atan(q.y,q.x)/6.28318+.5, amp=sp(abs(th*2.-1.),0.);
  float rad=.10+bass*.10+amp*.22, ring=smoothstep(.022,.0,abs(r-rad))*(.15+amp*1.3);
  k+=ring*dt*7.+beat*dt*4.*smoothstep(.05,0.,abs(r-rad*.6)); o=vec4(min(k,1.1),0,0,1); }`, true);

export const orbit = shader('orbit', 'Corona', 'The waveform wrapped round an eclipse', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; float r=length(q), th=atan(q.x,q.y)/6.28318, m=abs(th)*2.;
  float base=.2+bass*.035+beat*.012, wav=sp(fract(th+.5),1.)*.05, s=sp(m,0.);
  float rim=base+wav, d=r-rim, rays=pow(ns(vec2(m*(20.+detail*80.),T*1.4)),1.6);
  float k=smoothstep(.006,.0015,abs(d));
  if(d>0.){ k+=exp(-d/(.03+s*s*.42))*(.3+s*.8)*(.4+rays); k+=.05*(.5+bass)*exp(-d*5.); }
  float star=step(.9975,h21(floor(q*R.y/3.)))*smoothstep(.0,.3,d)*(.15+treb*.6); o=vec4(ramp(k+star),1); }`);

export const warp = shader('warp', 'Starfield', 'Stars that jump to light speed with the bass', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; q+=.06*vec2(sin(T*.4),cos(T*.31)); float r=length(q)+1e-4, a=atan(q.y,q.x)/6.28318+.5, k=0.;
  for(float l=0.;l<4.;l++){ float n=floor(50.+detail*110.+l*37.), c=floor(a*n), h=h21(vec2(c,l*7.3)), h2=h21(vec2(c+3.1,l*3.7));
    float z=fract(h+T*(.22+h2*.3)), rad=.03/(1.02-z)-.02, len=(.012+bass*.16)*(.2+z)*rad*6., w=abs(fract(a*n)-.5)/n*6.28*r;
    float body=smoothstep(rad+.003,rad,r)*smoothstep(rad-len-.004,rad-len*.2,r), e=sp(h2,0.);
    k+=body*smoothstep(.0012+z*.0035,.0,w)*(.35+z*.6+e*.7); }
  k+=exp(-r*14.)*(.10+bass*.5)+fbm(q*2.2+T*.05)*.10*(.3+mid); o=vec4(ramp(k*smoothstep(0.,.16,gl_FragCoord.x/R.x)),1); }`);

export const hive = shader('hive', 'Honeycomb', 'Living cells that pass each sound outward', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; q.y+=.03*sin(q.x*3.+T*.5); float n=7.+detail*12.; vec2 p=q*n, s=vec2(1,1.7320508), a=mod(p,s)-s*.5, b=mod(p-s*.5,s)-s*.5, g=dot(a,a)<dot(b,b)?a:b, id=p-g;
  vec2 e=abs(g); float edge=.5-max(e.x,dot(e,vec2(.5,.8660254))), px=n/R.y, d=length(id)/n, m=abs(atan(id.x,-id.y+.0001))/3.14159, rnd=h21(floor(id*4.+.5)+7.);
  float v=sp(.04+m*.8,min(2.+d*26.+rnd*2.,90.)); v*=v; float k=clamp(v*max(.35,1.15-d*.35)+bass*bass*.5*exp(-d*d*9.),0.,1.);
  float wall=smoothstep(.05,.05+px*1.5,edge), dome=smoothstep(.0,.42,edge), rim=smoothstep(.13,.06,edge)*wall, shine=smoothstep(.16,.02,length(g-vec2(-.17,.2)))*wall;
  vec3 c=mix(cg*.55,cg+cw*.05,wall); c=mix(c,ramp(.12+k*.95),wall*k*(.35+.65*dome)); c+=cw*rim*(.05+k*.35)+mix(cw,vec3(1),.4)*shine*(.05+k*.3);
  c+=ch*(1.-wall)*exp(-abs(d-(1.-beat)*1.1)*9.)*beat*.8; o=vec4(mix(cg,c/(1.+.35*d*d),smoothstep(0.,.1,gl_FragCoord.x/R.x)),1); }`);

export const yarn = shader('yarn', 'Yarn', 'Strands of wool strummed by the music, wound on a rolling ball', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; float A=.5*R.x/R.y, px=1.5/R.y, rad=.27+bass*.05; vec2 bc=vec2(A-.42,-.06+beat*.02); vec3 c=cg/(1.+.25*dot(q,q)); float N=floor(4.+detail*6.);
  for(float i=0.;i<10.;i++){ if(i>=N)break; float f=(i+.5)/N, x=(q.x+A)/max(.1,bc.x+A), fr=clamp(x,0.,1.); float v=sp(.05+f*.8,0.), w=.016-.0004*N;
    float hold=sin(3.14159*fr), home=(f-.5)*.86, y=mix(home,bc.y+(f-.5)*rad*1.5,smoothstep(.35,1.,fr))+hold*(sin(fr*(7.+i*1.7)-T*(1.6+f)+i*2.)*(.012+v*v*.085)+sp(fr,1.)*.05*v)-hold*.03;
    float d=q.y-y; if(x<1.05){ float sh=smoothstep(w*3.,0.,abs(d+w*1.3)); c*=1.-.35*sh; float r=abs(d)/w, m=smoothstep(1.,1.-px/w,r), tw=.5+.5*sin((q.x*1.+d*1.1)*260.+i); float fuzz=smoothstep(2.1,.9,r)*ns(vec2(q.x*160.,d*420.+i*9.))*.35;
      vec3 k=mix(ch,cw,.15+.5*mod(i,2.)+v*.3); c=mix(c,k,fuzz*(1.-m)); c=mix(c,k*(.45+.35*tw+.35*sqrt(max(0.,1.-r*r))+v*.25),m); } }
  vec2 s=(q-bc)/rad; float r=length(s); c*=1.-.5*smoothstep(1.35,.8,length((q-bc-vec2(.02,-.05))/rad));
  if(r<1.03){ vec3 p=vec3(s,sqrt(max(0.,1.-r*r))); float a=T*.5; vec3 t=vec3(p.x*cos(a)+p.y*sin(a),-p.x*sin(a)+p.y*cos(a),p.z); t=vec3(t.x,t.y*.8-t.z*.6,t.y*.6+t.z*.8);
    vec3 ax[5]=vec3[5](vec3(.8,.6,0),vec3(-.36,.48,.8),vec3(.1,-.7,.7),vec3(.9,-.3,.3),vec3(-.6,.2,-.77)); vec3 at[5]=vec3[5](vec3(-.6,.8,.1),vec3(.9,.4,.2),vec3(-.2,.1,.97),vec3(.2,-.95,.2),vec3(.1,.2,-.97)); float best=-9.; vec3 u=ax[0]; float who=0.;
    for(int i=0;i<5;i++){ float g=dot(t,normalize(at[i]))+.1*sin(dot(t,ax[i])*9.); if(g>best){ best=g; u=normalize(ax[i]); who=float(i); } }
    float z=dot(t,u)*13., st=fract(z)-.5, ro=sqrt(max(0.,1.-st*st*3.6)), v=sp(.06+.8*fract(floor(z)*.137+who*.21),0.); vec3 side=cross(u,t); float tw=.5+.5*sin(atan(dot(side,vec3(.3,.5,.8)),dot(side,vec3(.8,-.6,.1)))*70.+st*5.);
    float lit=.35+.75*max(0.,dot(p,normalize(vec3(-.45,.6,.65)))); vec3 k=mix(ch,cw,.12*who+v*v*.6)*(.3+.55*ro+.18*tw)*lit*(.9+v*.4); c=mix(c,k,smoothstep(1.02,1.-px/rad,r)); }
  o=vec4(mix(cg,c,smoothstep(0.,.09,gl_FragCoord.x/R.x)),1); }`);

export const reactor = shader('reactor', 'Reactor', 'A molten orb that sends every sound down glowing pipes', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; q.y+=.035; float A=.5*R.x/R.y, px=1.5/R.y, r=length(q), th=atan(q.x,-q.y), m=abs(th)/3.14159, rad=.185+bass*.035+beat*.02;
  float fog=fbm(q*2.2+vec2(T*.12,-T*.07)); vec3 c=cg*(.7+fog*.5)+cw*fog*fog*.13;
  vec2 p=q*(5.+detail*6.), s=vec2(1,1.7320508), a=mod(p,s)-s*.5, b=mod(p-s*.5,s)-s*.5, g=abs(dot(a,a)<dot(b,b)?a:b); float e=.5-max(g.x,dot(g,vec2(.5,.8660254))); c+=cw*smoothstep(.045,.0,e)*(.04+.35*exp(-r*5.)*(.3+bass));
  // Pipes: what the orb hears now leaves it and travels outward.
  for(int i=0;i<4;i++){ float f=float(i), x=abs(q.x), y0=(f-1.5)*.13, y=mix(y0,(f-1.5)*.27,smoothstep(.3,min(A,1.3),x)), d=abs(q.y-y), out_=smoothstep(.40,.43,r); if(x<.2) continue;
    float v=sp(.08+f*.22,min(2.+(x-.3)*34.,92.)); v*=v; c=mix(c,cg*.35,smoothstep(.022,.018,d)*out_); c+=mix(cw,ch,v)*out_*(smoothstep(.0055+px,.0055,d)*(.16+v*1.1)+exp(-d*70.)*v*.5); }
  // Rings of segments, one per band.
  for(int i=0;i<3;i++){ float f=float(i), rr=.275+f*.052, n=48.+f*16., an=(th+T*(f==1.?-.18:.12))/6.28318*n, w=.013-.002*f, seg=smoothstep(.0,.06,.42-abs(fract(an)-.5)), v=sp(clamp(m*.6+f*.18,0.,1.),0.); v*=v; float d=abs(r-rr); c+=ramp(.25+v)*smoothstep(w+px,w,d)*seg*(.10+v*1.0)+cw*exp(-d*60.)*v*.16; }
  // Sparks jumping from the orb to the rings.
  for(int i=0;i<4;i++){ float f=float(i), at=h21(vec2(f,floor(T*2.6+f*.37)))*6.28318-3.14159, j=(ns(vec2(r*26.,T*9.+f*31.))-.5)*.55, d=abs(mod(th-at-j+3.14159,6.28318)-3.14159)*r; c+=ch*exp(-d*190.)*smoothstep(rad*.9,rad,r)*smoothstep(.40,.27,r)*min(1.,beat*.9+treb*.6); }
  c+=cw*exp(-max(0.,r-rad)*13.)*(.16+bass*.55);
  float wob=rad*(1.+(ns(vec2(th*2.2+9.,T*1.6))-.5)*.10*(1.-m)*(.4+bass*2.)), k=r/wob;
  if(k<1.02){ float z=sqrt(max(0.,1.-k*k)); vec3 n=vec3(q/wob,z); float t=T*.45; vec2 u=vec2(n.x*cos(t)+n.z*sin(t),n.y)*1.7+vec2(0,z*.6); float w=fbm(u*1.6+vec2(T*.25,0)), v=fbm(u*1.9+w*2.6-vec2(0,T*.3)); v=smoothstep(.28,.78,v+bass*.14);
    vec3 o_=mix(cg*.9+cw*.12,cw*vec3(.62,.95,.35),smoothstep(.0,.5,v)); o_=mix(o_,mix(ch,vec3(1),.35),smoothstep(.55,1.,v)); o_*=.35+.75*z; o_+=vec3(1)*pow(max(0.,dot(n,normalize(vec3(-.35,.55,.75)))),40.)*.5; c=mix(c,o_,smoothstep(1.,1.-px/rad,k)); }
  o=vec4(mix(cg,c,smoothstep(0.,.08,gl_FragCoord.x/R.x)),1); }`);


export const towers = shader('towers', 'Towers', 'A city of pillars in blue fog, rising with every part of the sound', ['gain', 'fall', 'detail'], SAMPLE + `
float tall(vec2 c,out float v){ float h=h21(c+.5); v=sp(.02+.82*fract(h*7.13),0.); v*=v; return .4+2.8*h*h+v*3.9; }
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; float go=T*.9, w=.52+detail*.16, turn=.22*sin(T*.11);
  vec3 ro=vec3(1.8*sin(T*.13),10.6,go), f=normalize(vec3(turn,-.92,1.)), r=normalize(cross(vec3(0,1,0),f)), u=cross(f,r), rd=normalize(q.x*r+q.y*u+f*1.05), fog=cg*.75+cw*vec3(.05,.08,.17)*(1.+bass);
  // Step from one square of the city to the next until the ray meets a tower.
  vec2 cell=floor(ro.xz), inv=1./rd.xz, st=sign(rd.xz); float t=0., seen=60.; vec3 c=fog;
  float start=(ro.y-7.2)/-rd.y; if(rd.y<-.02&&start>0.){ t=start; cell=floor((ro+rd*t).xz); }
  for(int i=0;i<44;i++){ float v, h=tall(cell,v); vec3 lo=vec3(cell.x+.5-w*.5,-20.,cell.y+.5-w*.5), hi=vec3(cell.x+.5+w*.5,h,cell.y+.5+w*.5), a=(lo-ro)/rd, b=(hi-ro)/rd, n=min(a,b), x=max(a,b); float near=max(max(n.x,n.y),n.z), far=min(min(x.x,x.y),x.z);
    if(near<far&&far>0.){ vec3 p=ro+rd*near; bool top=near==n.y; vec2 e=abs(p.xz-cell-.5)/(w*.5); float side=top?max(e.x,e.y):max(1.-(h-p.y)*1.4,min(e.x,e.y)>.94?1.:0.), edge=smoothstep(.86,.98,side), lit=top?.30:near==n.x?.15:.08;
      c=mix(cg,mix(cw,cw*cw,.45),lit*1.5+v*(top?.75:.45*exp(-(h-p.y)*.6)))+mix(cw,ch,v)*edge*(.10+v*.9)*(top?1.:.5); seen=near; break; }
    vec2 nx=(cell+max(st,0.)-ro.xz)*inv; if(nx.x<nx.y){ t=nx.x; cell.x+=st.x; } else { t=nx.y; cell.y+=st.y; } if(ro.y+rd.y*t<-1.||t>46.) break; }
  c=mix(fog,c,exp(-max(0.,seen-7.)*.105));
  // Sparks of light that loop over the roofs, each with a tail.
  for(int i=0;i<5;i++){ float n=float(i), v=sp(.05+n*.2,0.); for(int k=0;k<9;k++){ float s=T*1.3-float(k)*.055, z=float(k)/9.; vec3 p=vec3(4.6*sin(s*.8+n*2.1)+ro.x,6.4+1.1*sin(s*1.7+n),go+9.4+3.6*sin(s*.61+n*1.4)+n*.5)-ro; float d=dot(p,f); vec2 at=vec2(dot(p,r),dot(p,u))/d*1.05; float g=length(q-at)*d, size=.10*(1.-z*.8);
    c+=mix(mix(cw,ch,fract(n*.37+.2)),vec3(1),k==0?.7:.1)*(exp(-g*g/(size*size))*(1.-z)+(k==0?exp(-g*3.2)*(.18+v*v*.9+beat*.25):0.)); } }
  o=vec4(mix(cg,c,smoothstep(0.,.08,gl_FragCoord.x/R.x)),1); }`);

export const jellyfish = shader('jellyfish', 'Jellyfish', 'Glowing jellyfish that each swim to their own part of the sound', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; float A=.5*R.x/R.y, N=floor(5.+detail*6.);
  float ray=ns(vec2((q.x+q.y*.35)*3.2+T*.12,T*.16))*ns(vec2((q.x+q.y*.28)*8.-T*.1,3.)); vec3 c=mix(cg*.75,cg*1.1+cw*.09,smoothstep(-.6,.6,q.y))+cw*ray*smoothstep(-.35,.6,q.y)*(.24+mid*.25);
  for(float i=0.;i<11.;i++){ if(i>=N) break; float h=h21(vec2(i,3.)), h2=h21(vec2(i,8.)), v=sp(.03+.85*i/N,0.); v*=v; float z=.45+.55*h2, size=(.075+.055*z)*(1.+(i==0.?.5:0.)), beatv=.5+.5*sin(T*(2.2+h)+i*2.), pump=clamp(v*1.1+beatv*.15,0.,1.);
    vec2 at=vec2(mix(-A,A,fract((i+.5)/N*1.0+.07*h))+.05*sin(T*.4+i*2.),fract(h+T*(.028+.03*h2))*1.7-.85); at.y+=v*.03; float lean=.25*cos(T*.4+i*2.); vec2 p=(q-at)/size; p=vec2(p.x+p.y*lean,p.y);
    if(abs(p.x)>3.||p.y<-5.||p.y>2.2){ continue; } vec3 k=mix(cw,ch,step(.6,fract(h*5.3))*.9); float wide=1.08-.26*pump, high=.82+.22*pump; vec2 b=vec2(p.x/wide,p.y/high); float r=length(b), foot=-.12+.07*cos(b.x*14.)*(1.-pump*.5), px=2.5/(R.y*size);
    float bell=smoothstep(1.,1.-px,r)*smoothstep(foot-px,foot+px,b.y), rim=smoothstep(.62,1.,r), ribs=.5+.5*cos(atan(b.x,b.y+.35)*13.);
    // Arms trail behind the bell, thinner toward the tips.
    float arms=0.; if(b.y<.05){ float down=-p.y; for(int j=0;j<6;j++){ float n=float(j)-2.5, len=2.2+1.5*h21(vec2(n,i)), sway=(.10+.10*down)*sin(down*1.9-T*(3.2+h)+n*.7+i); arms+=smoothstep(.055+px,.0,abs(p.x-n*.27*(1.-down*.05)-sway))*smoothstep(len,.2,down)*(abs(n)<1.?1.2:.7); } }
    float glow=exp(-max(0.,length(p-vec2(0,.25))-.7)*2.4); c+=k*glow*(.05+v*.42)*z; c+=k*arms*(.16+v*.65)*z*(1.-bell); c=mix(c,mix(cg,k,.30+.35*v),bell*.5*z); c+=k*bell*(rim*.55+ribs*.16+.10)*(.45+v*1.1)*z; c+=mix(k,vec3(1),.6)*exp(-length((p-vec2(0,.30))*vec2(1.,1.5))*5.)*(.15+v*1.1)*z; c+=vec3(1)*bell*smoothstep(.20,.0,length(b-vec2(-.42,.55)))*.20; }
  // Bubbles.
  for(float l=0.;l<2.;l++){ vec2 g=vec2(q.x*(9.+l*5.),q.y*(5.+l*3.)-T*(.55+l*.3)), id=floor(g); float h=h21(id+l*17.); if(h>.80){ vec2 d=(fract(g)-.5-vec2(.25*sin(T*2.+h*40.),0))/vec2(9.+l*5.,5.+l*3.); float rr=.006+.012*fract(h*91.), e=length(d); c+=mix(cw,vec3(1),.4)*(smoothstep(.0022,.0,abs(e-rr))*.45+smoothstep(rr*.35,0.,length(d-vec2(-.35,.35)*rr))*.6); } }
  o=vec4(mix(cg,c,smoothstep(0.,.08,gl_FragCoord.x/R.x)),1); }`);

export const pixels = shader('pixels', 'Pixel party', 'Little pixel critters riding towers of blocks', ['gain', 'fall', 'detail'], SAMPLE + `
const int BOD[16]=int[16](2049,3075,4095,3315,3579,3999,2046,780, 0,3075,4095,4095,3315,3999,1902,1542);
void main(){ float px=max(2.,floor(R.y/(74.+detail*70.))); vec2 g=floor(gl_FragCoord.xy/px), G=floor(R/px), inpx=fract(gl_FragCoord.xy/px); float n=floor(G.x/16.), off=floor((G.x-n*16.)*.5), x=g.x-off, c=floor(x/16.), lx=x-c*16.; bool in_=c>=0.&&c<n; float v=in_?sp(.02+.9*(c+.5)/n,0.):0.; v*=v;
  float top=floor(min(1.,v*1.45)*(G.y*.66-14.)/5.)*5.+3.; vec3 col=cg; float sk=g.y/G.y;
  // A setting sun of scan lines and a few stars.
  vec2 s=(g-vec2(G.x*.5,G.y*.52))/G.y; float sun=step(length(s),.34+bass*.03)*step(.18+.5*clamp(-s.y*1.6+.1,0.,1.),fract(g.y/6.+T*.0)+.001); col=mix(col,mix(mix(cg,ch,.5),mix(cg,cw,.42),clamp(.5-s.y*1.7,0.,1.)),sun*.55);
  float star=step(.9965,h21(g+3.)); col+=cw*star*step(.4,sk)*(1.-sun)*(.25+.75*step(.5,fract(T*.8+h21(g.yx)*3.)));
  if(in_&&g.y<top&&lx>=1.&&lx<15.){ float row=floor(g.y/5.), ly=g.y-row*5.; vec3 k=mix(cw,ch,clamp(row*5./(G.y*.55),0.,1.)); float lit=ly<4.?(ly==3.||lx==1.?1.15:ly==0.||lx==14.?.55:.85):.12; col=mix(cg,k,.92)*lit; if(row*5.+5.>top-1.&&ly<4.) col=mix(col,vec3(1),.25); }
  // One critter on every tower. They crouch and hop with the beat, out of step with their neighbours.
  if(in_){ float who=mod(c,2.), hop=floor(5.*beat*(who<.5?1.:.45)+.5), y=g.y-top-1.-hop, X=lx-2.; bool alt=beat>.35!=(who<.5); if(X>=0.&&X<12.&&y>=0.&&y<8.){ int bits=BOD[(alt?8:0)+7-int(y)]; if((bits>>int(X)&1)==1){ float hue=fract(h21(vec2(c,5.))*3.); vec3 k=hue<.34?ch:hue<.67?cw:mix(cw.gbr,vec3(1),.25); col=k*(.92+.35*beat); } } }
  float grid=smoothstep(0.,.14,min(inpx.x,inpx.y)); col*=mix(.62,1.,px>2.5?grid:1.); col*=.93+.07*sin(gl_FragCoord.y*2.1); vec2 u=gl_FragCoord.xy/R-.5; col*=1.-.55*dot(u,u);
  o=vec4(mix(cg,col,smoothstep(0.,.06,gl_FragCoord.x/R.x)),1); }`);

export const lights = shader('lights', 'Light wall', 'A stage wall of colored bulbs running patterns to the music', ['gain', 'fall', 'detail'], SAMPLE + `
vec3 hue(float h){ return .5+.5*cos(6.28318*(h+vec3(0.,.67,.33))); }
float pat(float m,vec2 p,float A){ float x=abs(p.x)/A, y=abs(p.y)*2., r=length(p), v;
  if(m<1.){ v=sp(x*.92,0.); v=v*v*1.05; return smoothstep(v+.06,v-.02,y)*(.55+.45*y/max(v,.05)); }
  if(m<2.){ v=sp(.03+.5*abs(atan(p.x,-p.y))/3.14159,min(2.+r*58.,92.)); return v*v*1.25; }
  if(m<3.){ float d=x*.8+y*.5; v=sp(clamp(.04+.8*abs(fract(d*1.5-T*.5)*2.-1.),0.,1.),min(2.+d*30.,92.)); return v*v*1.2; }
  v=sp(fract(p.x/A*.5+.5),1.)*.42+.10*sin(p.x*5.+T*2.); return exp(-abs(p.y-v)*11.)*1.1+exp(-abs(p.y+v)*11.)*.6; }
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; float A=.5*R.x/R.y, n=floor(16.+detail*22.); vec2 g=q*n, id=floor(g)+.5, f=g-id, p=id/n; float when=T/9., m=mod(floor(when),4.), blend=smoothstep(.93,1.,fract(when));
  float k=mix(pat(m,p,A),pat(mod(m+1.,4.),p,A),blend); k=clamp(k+beat*.22*exp(-abs(length(p)-(1.-beat)*.95)*9.),0.,1.2);
  vec3 h=mix(hue(abs(p.x)/A*.55+p.y*.25-T*.06),vec3(1),max(0.,k-.85)*1.6); float r=length(f), px=n/R.y, bulb=smoothstep(.36+px,.36-px,r), cup=smoothstep(.47+px,.47-px,r);
  vec3 c=cg*.8; c=mix(c,cg*1.35+vec3(.016),cup); c=mix(c,mix(cg+vec3(.045),h*(.55+.65*exp(-r*r*9.)),k)*(1.+.25*k),bulb); c+=h*k*k*exp(-r*3.2)*.34; c+=vec3(1)*smoothstep(.10,.0,length(f-vec2(-.13,.14)))*(.07+.3*k);
  o=vec4(mix(cg,c,smoothstep(0.,.07,gl_FragCoord.x/R.x)),1); }`);

export const ghost = shader('ghost', 'Ghost signal', 'Something in the static that sings along', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 F=gl_FragCoord.xy, q=(F-.5*R)/R.y; float clk=floor(T*34.), line=floor(F.y/3.), y=F.y/R.y;
  // Lines slip sideways with the wave, and a band of worse trouble drifts up the tube.
  float trouble=smoothstep(.09,.0,abs(fract(y-T*.09)-.5)), slip=sp(y,1.)*(.05+.22*trouble)+(h21(vec2(line,clk))-.5)*(.006+.09*trouble*mid)+beat*.05*(ns(vec2(line*.08,clk))-.5); vec2 p=q; p.x+=slip;
  float cell=max(1.5,R.y/320.), snow=h21(floor(vec2(F.x,F.y)/cell)+fract(clk*vec2(.137,.731))*91.), k=snow*(.10+.20*treb+.16*trouble);
  float here=smoothstep(.16,.62,ns(vec2(T*.42,2.)))*.75+.25; vec2 s=(p-vec2(.07*sin(T*.5),.02*sin(T*.8)))/(.40+bass*.035); s.x*=1.+.10*sin(s.y*3.+T); float open=clamp(mid*1.25-.12,0.,1.);
  float face=smoothstep(1.05,.35,length(vec2(s.x*1.42,s.y<0.?s.y*.92:s.y*1.12))), cheek=.72+.28*smoothstep(.1,.5,abs(abs(s.x)-.30)+abs(s.y+.22)*.7); vec2 e=vec2(abs(s.x)-.27,s.y-.17+.10*abs(s.x)); float shut=step(.965,fract(T*.23))*.9;
  float eye=smoothstep(1.25,.55,length(e/vec2(.165,.215*(1.-shut)))), mouth=smoothstep(1.25,.6,length((s-vec2(0,-.42-open*.10))/vec2(.13+.03*(1.-open),.035+open*.27))), nose=smoothstep(1.2,.5,length((vec2(abs(s.x)-.035,s.y+.10))/vec2(.025,.05)));
  float wisp=.62+.38*fbm(p*5.+vec2(0,-T*.6)); k*=1.-.55*here*face; k+=here*face*cheek*wisp*(.80+.22*bass)*(1.-.97*max(max(eye,mouth),nose*.7)); k+=here*(1.-shut)*exp(-length(e-vec2(.02*sin(T*.9),.0))*34.)*(.7+beat*.6);
  k+=exp(-max(0.,length(s*vec2(1.2,.85))-.9)*4.5)*.10*here*(.5+bass); float w=(y-.09)*R.y/R.y-sp(F.x/R.x,1.)*.05; k+=exp(-abs(w)*150.)*.5;
  k*=.80+.20*sin(F.y*3.14159*2./max(3.,R.y/170.)); vec2 u=F/R-.5; k*=1.-1.15*dot(u,u); k*=.94+.06*sin(T*40.);
  vec3 c=ramp(min(k,.76))+vec3(1)*max(0.,k-.76)*.5; o=vec4(mix(cg,c,smoothstep(0.,.08,F.x/R.x)),1); }`);

export const lava = shader('lava', 'Lava', 'Warm wax that swells, splits and climbs with the music', ['gain', 'fall', 'detail'], SAMPLE + `
void main(){ vec2 q=(gl_FragCoord.xy-.5*R)/R.y; float A=.5*R.x/R.y, N=floor(8.+detail*10.), f=0.; vec2 g=vec2(0); float hot=0.;
  for(float i=0.;i<18.;i++){ if(i>=N) break; float h=h21(vec2(i,2.)), h2=h21(vec2(i,6.)), v=sp(.02+.8*i/N,0.); v*=v; float a=T*(.16+.17*h)+h2*6.283, up=-cos(a); vec2 at=vec2(A*.92*(fract(i*.618+.13)*2.-1.)+.09*sin(a*1.3+i),up*.56); float r=.055+.055*h2+v*.085, tall=1.+.55*sin(a)*sin(a); vec2 d=q-at; d.y/=tall; float w=r*r/(dot(d,d)+.0004); f+=w; g-=2.*w*d/(dot(d,d)+.0004); hot+=w*v; }
  // Pools at the foot and the cap that the wax leaves and rejoins.
  float wob=.02*sin(q.x*5.+T*.7)+.015*sin(q.x*11.-T), lo=q.y+.60+wob-bass*.03, hi=.60-q.y+wob; float a1=.012/max(.002,lo*lo), a2=.007/max(.002,hi*hi); f+=a1+a2; g.y+=-2.*a1/max(.05,lo)+2.*a2/max(.05,hi); hot/=f;
  float px=length(g)*1.5/R.y, m=smoothstep(1.-px,1.+px,f), deep=clamp((f-1.)*.55,0.,1.); vec3 n=normalize(vec3(-g*.16*(1.-deep),.42+deep)); float low=smoothstep(.62,-.6,q.y);
  vec3 oil=mix(cg,mix(cg,mix(cw,ch,.35),.42+bass*.22),low*low)+cw*.05*fbm(q*2.+vec2(0,-T*.15)); oil+=mix(ch,cw,.4)*smoothstep(.25,1.,f)*(1.-m)*(.10+hot*.35+low*.08);
  float under=clamp(.5-.6*n.y,0.,1.), rim=1.-n.z; vec3 wax=mix(ch*vec3(.62,.42,.42),ch,.35+.65*low); wax=mix(wax,cw,clamp(under*.45*low+hot*.75+deep*.12,0.,.9)); wax*=.62+.42*n.z+under*.35*low; wax+=mix(cw,vec3(1),.5)*pow(max(0.,dot(n,normalize(vec3(-.42,.62,.66)))),26.)*.55; wax+=cw*rim*rim*.18;
  vec3 c=mix(oil,wax,m); o=vec4(mix(cg,c,smoothstep(0.,.08,gl_FragCoord.x/R.x)),1); }`);

// Keep the last picture when paused. A resize or palette edit still needs one fresh frame.
function picture(id: string, name: string, hint: string, body: string): VisDef {
  const def = shader(id, name, hint, ['gain', 'fall', 'detail'], SAMPLE + `
float halo(float d,float w){return w*w/(w*w+d*d);}
float edge(float d){return 1.-smoothstep(-.9/R.y,.9/R.y,d);}
void show(vec3 c){o=vec4(mix(cg,c,smoothstep(0.,.08,gl_FragCoord.x/R.x)),1);}
` + body);
  return { ...def, async make(c) {
    const v = await def.make(c), still = matchMedia('(prefers-reduced-motion:reduce)');
    let w = 0, h = 0, pal: unknown, opts: unknown;
    return { ...v, frame(a, dt, p, o) {
      if ((!live.playing || still.matches) && w === c.width && h === c.height && pal === p && opts === o) return;
      w = c.width; h = c.height; pal = p; opts = o;
      v.frame(a, dt, p, o);
    } };
  } };
}

export const tape = picture('tape', 'Tape monitor', 'Two banks of peak lights and the signal printed on moving tape', `
void main(){
  vec2 u=gl_FragCoord.xy/R, p=vec2(u.x,abs(u.y-.5));
  float n=floor(22.+detail*44.), i=floor(u.x*n), f=(i+.5)/n;
  float y=(p.y-.153)*3.45, v=sp(f,0.), held=sp(f,7.);
  vec3 c=cg;
  if(y>=0. && y<1.){
    vec2 uv=fract(vec2(u.x*n,y*13.))-.5;
    float row=floor(y*13.)/13., d=length(max(abs(uv)-vec2(.33,.28),0.));
    float k=step(row,v*v)*.86+step(abs(row-held*held),.037)*.48;
    vec3 bulb=mix(cw,ch,smoothstep(.52,.86,row));
    c=mix(c,bulb,(.07+k)*edge((d-.076)*.021)); c+=bulb*.2*k*halo(d,.16);
  } else if(y<0.){
    float wave=sp(u.x,1.)*.12, d=abs(u.y-.5-wave);
    float markers=step(.73,fract(u.x*41.+T*1.58))*edge(abs(p.y-.121)-.01);
    c+=cw*(.04+.26*markers+.36*halo(d,.019))+mix(cw,ch,beat)*halo(d,.007);
    c+=ch*edge(abs(p.y-.146)-.002)*.66;
  }
  show(c);
}`);

export const bumpers = picture('bumpers', 'Bumper run', 'A field of pinball targets lights up across the spectrum', `
void main(){
  vec2 u=gl_FragCoord.xy/R;
  float rows=3.+floor(detail*3.), cols=max(2.,floor(rows*R.x/R.y*.84));
  vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
  vec2 g=p*rows; g.x-=mod(floor(g.y),2.)*.5;
  vec2 id=floor(g), f=fract(g)-.5;
  float band=fract(.5+(id.x+.5)/cols+.081*id.y);
  float v=sp(band,1.+abs(id.y)*4.+2.), hit=smoothstep(.32,.94,v)*(.62+.38*beat);
  float r=length(f), a=atan(f.y,f.x), t=h21(id);
  vec3 bulb=mix(ch,cw,step(.47,t));
  float z=sqrt(max(0.,1.-r*r*12.)), shine=max(0.,dot(vec3(f*2.8,z),vec3(-.5,.67,.55)));
  vec3 c=cg+bulb*(.07+.36*hit)*halo(r,.42);
  c+=cw*(.32+.19*sin(a))*halo(r-.396,.012);
  c+=bulb*(.29+.62*hit)*halo(r-.327,.024);
  c=mix(c,bulb*(.14+hit*.55+shine*.26),edge((r-.282)/rows));
  c+=mix(cw,ch,.38)*(.35+hit)*edge((r-.142-.044*cos(a*5.-1.57))/rows);
  c+=vec3(.93)*pow(shine,13.)*.68*edge((r-.28)/rows);
  vec2 b=p-vec2(sin(T*1.84)*.37*R.x/R.y,.34*sin(4.7*T));
  float d=length(b); c=mix(c,vec3(.35+.27*sin(57.*b.y)+.72*halo(length(b-vec2(-.019,.025)),.013)),edge(d-.053));
  show(c);
}`);

export const sonar = picture('sonar', 'Sonar', 'A rotating beam reveals echoes left by each frequency', `
void main(){
  vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
  float r=length(p), a=atan(p.y,p.x)/6.2831853+.5, age=fract(a+T*.24);
  float ring=abs(fract(r*9.+.5)-.5)/9., axis=min(abs(p.x),abs(p.y));
  float grid=halo(ring,.0016)*.26+halo(axis,.0014)*.26;
  float tick=step(.77,fract(a*96.))*edge(abs(r-.453)-.013);
  float disc=edge(r-.46), sweep=exp(-age*11.), beam=halo(age*r,.0015);
  vec3 c=cg+cw*(grid+.42*tick+.12*halo(r-.46,.017));
  c+=cw*disc*(.27*sweep+.45*beam+.04);
  float n=floor(44.+96.*detail), j=floor(a*n), x=(j+.5)/n;
  float v=sp(x,2.+floor(age*92.)), d=length(vec2((fract(a*n)-.5)*r*6.28/n,r-.09-.34*v));
  c+=mix(cw,ch,v)*(.19+1.31*sweep)*halo(d,.005+.009*v);
  c+=ch*(.27+.42*beat)*halo(r-.053-.34*sp(a,0.),.003);
  float side=abs(p.x)-.55;
  if(side>0.){
    float y=abs(p.y)*2., signal=sp(y,0.), h=step(side,signal*(.5*R.x/R.y-.59));
    c+=mix(cw,ch,y)*(.06+.55*h)*step(.23,fract(y*27.))*step(.22,fract(side*32.));
  }
  show(c);
}`);

export const spirits = picture('spirits', 'Ghost lights', 'Bubbles climb luminous tubes as the music rises', `
void main(){
  vec2 u=gl_FragCoord.xy/R; float n=floor(10.+detail*24.), x=u.x*n;
  float j=floor(x), h=h21(vec2(j,1)), s=sp((j+.5)/n,0.);
  float y=u.y, f=fract(x)-.5, d=abs(f);
  vec3 col=mix(cw,ch,.5+.5*sin(j*.74+T*.55));
  vec3 c=cg+col*.11*halo(f,.43);
  float tube=edge((d-.358)/n), level=.1+.81*s*s;
  float lit=.17+.65*smoothstep(-.02,.02,level-y);
  c+=col*(tube*lit*(.76-.58*d)+.56*halo(d-.34,.028)+.32*halo(f+.2,.037));
  c+=col*tube*halo(y-level,.017)*.51;
  vec2 b=vec2(f+.12*sin(y*9.+j),fract(y*5.-T*(.34+h*.66)-h)-.5);
  b.y*=R.y*n/(5.*R.x);
  float r=length(b);
  c+=mix(col,vec3(1),.55)*tube*(.29+.54*s)*(halo(r-.107,.023)+halo(length(b-vec2(-.04,.06)),.031));
  c*=.76+.24*sin(y*3.14159);
  show(c);
}`);

export const downpour = picture('downpour', 'Rain on glass', 'Spectrum towers reflected in the flooded street', `
void main(){
  vec2 u=gl_FragCoord.xy/R;
  float wet=step(u.y,.32), depth=abs(u.y-.32);
  float ripple=h21(vec2(floor(u.y*218.),floor(T*13.)))-.5;
  float x=u.x+wet*.068*ripple*depth, y=depth*(1.+wet*.86);
  float dusk=exp(-y*4.);
  vec3 c=mix(cg,ch,.26*dusk)+cw*.043;
  vec2 q=(vec2(x,y)-vec2(.68,.32))*vec2(R.x/R.y,1);
  c+=ch*(.27*halo(length(q),.26)+.54*edge(length(q)-.168)*step(.16,fract(y*43.)));
  for(int i=0;i<2;i++){
    float k=float(i), n=floor(16.+detail*21.+11.*(1.-k)), j=floor(x*n), f=fract(x*n), seed=h21(vec2(j,k));
    float h=.03+.14*seed+.36*sp((j+.5)/n,2.+6.*(1.-k))-.118*k;
    vec3 bulb=mix(cw,ch,seed);
    float lit=step(.46,h21(vec2(j*4.+floor(f*4.),floor(y*61.))));
    vec3 city=cg+bulb*(.081+.53*lit*step(.36,fract(f*4.))*step(.44,fract(y*61.)));
    city+=bulb*(.68*halo(y-h,.004)+.54*halo(f-.04,.036));
    c=mix(c,city,step(y,h)*step(.04,f)); c+=bulb*halo(length(vec2((f-.5)*.043,y-h)),.013)*.18;
  }
  c=mix(c,c*(.45+.39*ripple)+cw*.076,wet); c+=ch*halo(depth,.004)*.41;
  vec2 rain=vec2((u.x-u.y*.038)*131.,u.y*4.+T*2.9);
  rain.y+=h21(vec2(floor(rain.x),0.));
  c+=cw*step(.74,h21(floor(rain)))*step(.82,fract(rain.x))*step(.76,fract(rain.y))*(.19+.34*treb);
  show(c);
}`);

export const spell = picture('spell', 'Spell circle', 'Threads of starlight wind through a spinning magic circle', `
void main(){
  vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
  float r=length(p), a=atan(p.y,p.x), phase=T*.6, scale=.26+.046*bass;
  vec3 c=cg+cw*.17*halo(r,.38);
  float spokes=abs(fract((a+phase)*7.6394)-.5);
  c+=ch*(halo(r-.421,.002)+halo(r-.47,.002)+.6*edge(abs(r-.446)-.014)*step(.4,spokes))*.59;
  for(int i=0;i<3;i++){
    float f=float(i), t=a+phase+f*2.0944;
    float u=fract(t/6.2831853+.5);
    float v=sp(abs(u*2.-1.),f*4.);
    float d=r-scale-.071*sin(t*2.+r*9.)-.098*(v-.5);
    vec3 silk=mix(cw,ch,f*.39);
    c+=silk*(.26*halo(d,.035)+.74*halo(d,.004));
    c+=silk*.097*halo(sin(2.*t+8.*r),.24)*halo(r,.46);
  }
  float n=7.+floor(detail*12.);
  vec2 g=vec2(a*3.81972,(r+T*.021)*n);
  float star=h21(floor(g));
  vec2 b=abs(fract(g)-.5);
  c+=mix(cw,ch,star)*step(.75,star)*(.53+.41*sin(star*52.+T*3.))*(halo(length(b),.069)+halo(b.x,.023)*halo(b.y,.23)+halo(b.y,.021)*halo(b.x,.19));
  c+=cw*(.49+.38*beat)*halo(r,.073)+ch*halo(r,.023);
  show(c);
}`);
