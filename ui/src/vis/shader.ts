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
