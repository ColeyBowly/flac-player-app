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
