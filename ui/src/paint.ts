import type { RGB } from './theme';

// Draws a picture made of many simple pieces in one go on the graphics card. Canvas 2D smooths the edges of every shape by
// redrawing at many times the size, which brings a busy graphics card to its knees on a big screen; here each pixel works out its own edge.
type Ink = [number, number, number, number];
/** A colour from 0 to 255, ready for the graphics card. */
export const ink = (c: RGB, a = 1): Ink => [c[0] / 255 * a, c[1] / 255 * a, c[2] / 255 * a, a];
const SIZE = 20, NONE: Ink = [0, 0, 0, 0], STRIP = 0, OVAL = 1, BAR = 2, ROAD = 3, PICTURE = 4; // and 5 to 7: the other pictures

const VERT = `#version 300 es
layout(location=0) in vec4 X; layout(location=1) in vec4 Y; layout(location=2) in vec4 A; layout(location=3) in vec4 B; layout(location=4) in vec4 C;
uniform vec2 R,shift; flat out vec4 x,y,a,b,c; out vec2 uv;
void main(){ x=X;y=Y;a=A;b=B;c=C; vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1); float grow=Y.z<4.?1.:0.;
  vec2 p=vec2(k.x<.5?(grow>0.?min(X.x,X.z):X.x)-grow:(grow>0.?max(X.y,X.w):X.y)+grow,k.y<.5?Y.x-grow:Y.y+grow); uv=mix(C.xy,C.xy+C.zw,k);
  p+=shift; gl_Position=vec4(p/R*vec2(2,-2)+vec2(-1,1),0,1); }`;
const FRAG = `#version 300 es
precision highp float; flat in vec4 x,y,a,b,c; in vec2 uv; out vec4 o; uniform vec2 R,shift,fade; uniform vec4 road; uniform sampler2D T0,T1,T2,T3;
float over(float p,float l,float r){ return clamp(min(p+.5,r)-max(p-.5,l),0.,1.); }
void main(){ vec2 q=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y),p=q-shift; float h=y.y-y.x,k=clamp((p.y-y.x)/h,0.,1.); int z=int(y.z);
  if(z>=4){ vec4 t=z==4?texture(T0,uv):z==5?texture(T1,uv):texture(T3,uv); o=t*a.a; o.a*=1.-a.r; }
  else { float l=mix(x.x,x.z,k),r=mix(x.y,x.w,k),m;
    if(z==0||z==3) m=over(p.x,l,r)*over(p.y,y.x,y.y);
    else if(z==1){ vec2 e=vec2(x.y-x.x,h)*.5,d=(p-vec2(x.x,y.x)-e)/e; float f=length(d); m=clamp(.5-(f-1.)*f/max(1e-4,length(d/e)),0.,1.); }
    else { vec2 e=vec2(x.y-x.x,h)*.5,d=abs(p-vec2(x.x,y.x)-e)-e+y.w; m=clamp(.5-(length(max(d,0.))+min(max(d.x,d.y),0.)-y.w),0.,1.); }
    if(z==3){ float s=1.+(p.y/R.y-road.x)/road.y; o=texture(T2,vec2((p.x-l)/(r-l),-((1./s-1.)/road.z+road.w)*.8))*a.a; }
    else o=c.a>0.?(k<.35?mix(a,c,k/.35):mix(c,b,(k-.35)/.65)):mix(a,b,k);
    o*=m; }
  o*=clamp((q.y/R.y-fade.x)/(fade.y-fade.x),0.,1.); }`;

export class Paint {
  readonly gl: WebGL2RenderingContext; w = 0; h = 0;
  private data = new Float32Array(SIZE * 512); private n = 0; private u!: Record<string, WebGLUniformLocation | null>; private sizes: [number, number][] = [[1, 1], [1, 1], [1, 1], [1, 1]];
  /** Called at the start, and again if the graphics card ever forgets everything. */
  constructor(private c: HTMLCanvasElement, private fill: () => void) {
    const gl = c.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('The game needs a graphics card with WebGL 2.'); this.gl = gl;
    c.addEventListener('webglcontextlost', e => e.preventDefault()); c.addEventListener('webglcontextrestored', () => this.build());
  }
  build() {
    const gl = this.gl, p = gl.createProgram()!; for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? ''); }
    gl.linkProgram(p); gl.useProgram(p); this.u = Object.fromEntries(['R', 'shift', 'fade', 'road', 'T0', 'T1', 'T2', 'T3'].map(k => [k, gl.getUniformLocation(p, k)])); for (let i = 0; i < 4; i++) gl.uniform1i(this.u['T' + i], i);
    gl.bindVertexArray(gl.createVertexArray()); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SIZE * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); this.fill();
  }
  /** Hands a picture to the graphics card. Number 2 is the surface of the road and repeats. */
  load(i: number, from: HTMLCanvasElement | HTMLImageElement) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + i); gl.deleteTexture(gl.getParameter(gl.TEXTURE_BINDING_2D)); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from); gl.generateMipmap(gl.TEXTURE_2D);
    const wrap = i === 2 ? gl.REPEAT : gl.CLAMP_TO_EDGE; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const x = gl.getExtension('EXT_texture_filter_anisotropic'); if (x && i === 2) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 8); this.sizes[i] = [from.width, from.height];
  }
  begin(most = 2) { const c = this.c, r = Math.min(most, devicePixelRatio || 1), W = Math.max(2, Math.round(c.clientWidth * r)), H = Math.max(2, Math.round(c.clientHeight * r)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } this.w = W; this.h = H; this.n = 0; }
  private add(kind: number, x0: number, x1: number, x2: number, x3: number, y0: number, y1: number, w: number, a: Ink, b: Ink, c: Ink) {
    let d = this.data, i = this.n++ * SIZE; if (i + SIZE > d.length) { d = new Float32Array(d.length * 2); d.set(this.data); this.data = d; }
    d[i] = x0; d[i + 1] = x1; d[i + 2] = x2; d[i + 3] = x3; d[i + 4] = y0; d[i + 5] = y1; d[i + 6] = kind; d[i + 7] = w; d.set(a, i + 8); d.set(b, i + 12); d.set(c, i + 16);
  }
  /** A flat-topped shape with straight sides, from x0 to x1 at the top and x2 to x3 at the bottom. Colours run from top to bottom, with `mid` a third of the way. */
  strip(x0: number, x1: number, y0: number, x2: number, x3: number, y1: number, a: Ink, b = a, mid = NONE) { this.add(STRIP, Math.min(x0, x1), Math.max(x0, x1), Math.min(x2, x3), Math.max(x2, x3), y0, y1, 0, a, b, mid); }
  box(x: number, y: number, w: number, h: number, a: Ink, b = a, mid = NONE) { this.add(STRIP, x, x + w, x, x + w, y, y + h, 0, a, b, mid); }
  /** A box with round ends. */
  bar(x: number, y: number, w: number, h: number, a: Ink, b = a, mid = NONE) { this.add(BAR, x, x + w, x, x + w, y, y + h, h / 2, a, b, mid); }
  oval(x: number, y: number, rx: number, ry: number, a: Ink) { this.add(OVAL, x - rx, x + rx, x - rx, x + rx, y - ry, y + ry, 0, a, a, NONE); }
  road(x0: number, x1: number, y0: number, x2: number, x3: number, y1: number, alpha: number) { this.add(ROAD, x0, x1, x2, x3, y0, y1, 0, [0, 0, 0, alpha], NONE, NONE); }
  /** Part of a loaded picture. `light` adds it to what is behind it. A negative width turns it round. */
  picture(i: number, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number, alpha = 1, light = false) { const [W, H] = this.sizes[i]; this.add(PICTURE + i, x, x + w, x, x + w, y, y + h, 0, [light ? 1 : 0, 0, 0, alpha], NONE, [sx / W, sy / H, sw / W, sh / H]); }
  /** Shows everything added since `begin`. The top fades in between the two heights of `fade`. `road`: where the buttons are, and how distance grows from there. */
  end(shiftX: number, shiftY: number, fade: [number, number], road: [number, number, number, number]) {
    const gl = this.gl, u = this.u; gl.viewport(0, 0, this.w, this.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(u.R, this.w, this.h); gl.uniform2f(u.shift, shiftX, shiftY); gl.uniform2f(u.fade, ...fade); gl.uniform4f(u.road, ...road);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * SIZE), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
  }
  clear() { this.gl.clearColor(0, 0, 0, 0); this.gl.clear(this.gl.COLOR_BUFFER_BIT); }
}
