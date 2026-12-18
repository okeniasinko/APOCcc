// Light that spills: everything brighter than white (toxic lakes, plasma, spores) bleeds into the picture. Plus the drifting radioactive gas.
import * as THREE from 'three';
import { NODES } from './board.js';
import { LAKES, FW, FD } from './floor.js';
import { canvas } from './paint.js';
const VS = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Glow {
  constructor(R) {
    this.R = R; this.on = R.extensions.has('EXT_color_buffer_float') || R.extensions.has('EXT_color_buffer_half_float'); const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.scene = rt({ samples: 4, depthBuffer: true }); this.mips = [0, 1, 2].map(() => [rt(), rt()]); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.cam = new THREE.Camera();
    const m = (fs, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: 'varying vec2 u;' + fs, depthTest: false, depthWrite: false });
    this.bright = m('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec3 s=min(texture2D(t,u+px*(vec2(float(i%2),float(i/2))*2.-1.)).rgb,vec3(4.)); float m=max(s.r,max(s.g,s.b)), n=min(s.r,min(s.g,s.b)), k=max(0.,m-1.22)+max(0.,(m-n)-.8)*.55; c+=s*k/max(m,.01); } gl_FragColor=vec4(c*.25,1.); }', { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.blur = m('uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=texture2D(t,u).rgb*.227; c+=(texture2D(t,u+d*1.385).rgb+texture2D(t,u-d*1.385).rgb)*.316; c+=(texture2D(t,u+d*3.231).rgb+texture2D(t,u-d*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.); }', { t: { value: null }, d: { value: new THREE.Vector2() } });
    this.mix = m('uniform sampler2D t,a,b,c; uniform float k; void main(){ vec3 o=texture2D(t,u).rgb+(texture2D(a,u).rgb*.55+texture2D(b,u).rgb*.75+texture2D(c,u).rgb*.9)*k; gl_FragColor=vec4(o,1.);\n#include <colorspace_fragment>\n}', { t: { value: null }, a: { value: null }, b: { value: null }, c: { value: null }, k: { value: 1 } });
  }
  size(w, h) { this.scene.setSize(w, h); this.mips.forEach((m, i) => m.forEach(r => r.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2))))); this.bright.uniforms.px.value.set(1 / w, 1 / h); }
  pass(mat, to) { this.q.material = mat; this.R.setRenderTarget(to); this.R.render(this.q, this.cam); }
  render(S, cam) {
    const R = this.R; if (!this.on) return R.render(S, cam); R.setRenderTarget(this.scene); R.render(S, cam); this.bright.uniforms.t.value = this.scene.texture; this.pass(this.bright, this.mips[0][0]); const B = this.blur.uniforms;
    this.mips.forEach(([x, y], i) => { if (i) { B.t.value = this.mips[i - 1][0].texture; B.d.value.set(0, 0); this.pass(this.blur, x); } for (let k = 1; k < 3; k++) { B.t.value = x.texture; B.d.value.set(k / x.width, 0); this.pass(this.blur, y); B.t.value = y.texture; B.d.value.set(0, k / x.height); this.pass(this.blur, x); } });
    const M = this.mix.uniforms; M.t.value = this.scene.texture; M.a.value = this.mips[0][0].texture; M.b.value = this.mips[1][0].texture; M.c.value = this.mips[2][0].texture; this.pass(this.mix, null);
  }
}
const NOISE = 'float h(vec2 p){ p=fract(p*vec2(.1031,.103)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*1.7+p.y*13.1); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fb(vec2 p){ return n(p)*.5+n(p*2.1+5.)*.28+n(p*4.3+1.)*.15+n(p*8.7)*.07; }\n';
/** Sheets of gas lying over the land. Scavengers push it aside and blasts blow it away. It stays thin above the path so tiles remain readable. */
export function gas(W) {
  const mask = new THREE.CanvasTexture(canvas(256, 256, (g, w, h) => {
    const X = x => (x / FW + .5) * w, Y = z => (z / FD + .5) * h, k = w / FW; g.fillStyle = '#4a0000'; g.fillRect(0, 0, w, h); g.filter = 'blur(5px)';
    g.fillStyle = '#000'; for (const n of NODES) { g.beginPath(); g.arc(X(n.x), Y(n.z), (n.kind === 'center' ? 9 : n.kind === 'home' ? 7 : 3.4) * k, 0, 7); g.fill(); }
    g.globalCompositeOperation = 'lighten'; for (const [x, z, r] of LAKES) { g.fillStyle = r < 3 ? '#b00000' : '#ff0000'; g.beginPath(); g.arc(X(x), Y(z), (r < 3 ? 3 : r + 4) * k, 0, 7); g.fill(); } g.fillStyle = '#900000'; for (const n of NODES) if (n.kind === 'tunnel') { g.beginPath(); g.arc(X(n.x), Y(n.z), 2.6 * k, 0, 7); g.fill(); }
  })); const out = [];
  for (const [y, s, o, sp] of [[1, .075, .46, 1], [2.6, .05, .3, -.7]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(FW * .93, FD * .93).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { mask: { value: mask }, T: W.react.T, uP: W.react.uP, uS: W.react.uS, uM: W.react.uM }, vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: 'varying vec3 w; uniform sampler2D mask; uniform float T; uniform vec4 uP[8]; uniform vec4 uS; uniform vec3 uM;\n' + NOISE + `void main(){ vec2 p=w.xz; float k=texture2D(mask,vec2(p.x/${FW}.+.5,.5-p.y/${FD}.)).r; if(k<.01) discard; for(int i=0;i<8;i++){ vec2 d=p-uP[i].xy; float l=dot(d,d); k*=1.-.85*min(1.,uP[i].z)*exp(-l*.12); p+=d*exp(-l*.1)*.6*uP[i].z; } vec2 d=p-uS.xy; float l=length(d); k*=1.-min(1.,uS.w)*smoothstep(uS.z+4.,uS.z-6.,l);
        vec2 q=p*${s}; float t=T*.05*${sp.toFixed(1)}; vec2 wa=vec2(fb(q*1.3+t),fb(q*1.3-t+9.)); float v=fb(q*1.6+wa*1.7+vec2(t*1.4,-t)); v=smoothstep(.46,.84,v+k*.14-.06); float edge=smoothstep(1.,.86,max(abs(p.x)/${(FW * .465).toFixed(1)},abs(p.y)/${(FD * .465).toFixed(1)}));
        vec3 c=mix(vec3(.3,.85,.12),vec3(.75,1.3,.2),v); c=mix(c,vec3(1.2,.32,.8),smoothstep(.56,.72,n(p*.045+30.))*.75); gl_FragColor=vec4(c*mix(vec3(1.),uM,.6),v*k*edge*${o});\n#include <colorspace_fragment>\n}` })); m.position.y = y; m.renderOrder = 4; W.S.add(m); out.push(m);
  } return out;
}
/** The sea of glowing mist around the mesa. */
export function mist(W) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(460, 400).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { T: W.react.T, uM: W.react.uM }, vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 p; uniform float T; uniform vec3 uM;\n' + NOISE + `void main(){ vec2 q=p*.021; vec2 a=vec2(fb(q+T*.012),fb(q-T*.01+7.)); float v=fb(q*1.5+a*2.2+T*.01); vec3 c=mix(vec3(.012,.07,.075),vec3(.02,.2,.15),smoothstep(.36,.44,v)); c=mix(c,vec3(.07,.42,.16),smoothstep(.5,.55,v)); c=mix(c,vec3(.3,.8,.12),smoothstep(.61,.66,v)); c=mix(c,vec3(.012,.055,.065),smoothstep(70.,175.,length(p*vec2(.9,1.)))); gl_FragColor=vec4(c*uM,1.);\n#include <colorspace_fragment>\n}` })); m.position.y = -13; W.S.add(m); return m;
}
