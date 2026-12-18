// The wasteland. Nothing here is an image: cracked earth, dust, moss, toxic lakes and the reactor pad are computed per pixel,
// so ink lines stay razor sharp at every zoom. A small "paint field" adds goo, scorch marks and energy trails on top.
import * as THREE from 'three';
import { K, KR } from './board.js';
export const FW = Math.round(76 * KR), FD = Math.round(68 * KR);                       // world size covered by the paint field
const PW = 984, PH = 880;
export class Paint {
  constructor() {
    const c = this.c = document.createElement('canvas'); c.width = PW; c.height = PH; this.g = c.getContext('2d', { willReadFrequently: false }); this.clear();
    this.tex = new THREE.CanvasTexture(c); this.tex.generateMipmaps = false; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.live = 0; this.acc = 0;
    this.u = { paintT: { value: this.tex }, uT: { value: 0 } };
  }
  clear() { this.g.globalCompositeOperation = 'source-over'; this.g.fillStyle = '#000'; this.g.fillRect(0, 0, PW, PH); if (this.tex) this.tex.needsUpdate = true; }
  /** ch: 0 goo, 1 scorch/ink, 2 energy */
  blob(x, z, r, ch = 0, v = 1) {
    const g = this.g, X = (x / FW + .5) * PW, Y = (z / FD + .5) * PH, R = r * PW / FW * 1.5, c = ['255,0,0', '0,255,0', '0,0,255'][ch], a = g.createRadialGradient(X, Y, 0, X, Y, R);
    a.addColorStop(0, `rgba(${c},${v})`); a.addColorStop(.55, `rgba(${c},${v * .75})`); a.addColorStop(1, `rgba(${c},0)`); g.globalCompositeOperation = 'lighten'; g.fillStyle = a; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill(); this.live = 30; this.tex.needsUpdate = true;
  }
  splat(x, z, r, ch = 0) { this.blob(x, z, r, ch); for (let i = 0; i < 9; i++) { const a = Math.random() * 6.28, d = r * (1 + Math.random() * 1.1); this.blob(x + Math.cos(a) * d, z + Math.sin(a) * d * .85, r * (.16 + Math.random() * .3), ch, .95); } }
  line(a, b, r, ch = 0) { const n = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / (r * .6)) || 1; for (let i = 0; i <= n; i++) this.blob(a.x + (b.x - a.x) * i / n + (Math.random() - .5) * r * .35, a.z + (b.z - a.z) * i / n + (Math.random() - .5) * r * .35, r * (.8 + Math.random() * .4), ch); }
  tick(t, dt) { this.u.uT.value = t; if (this.live <= 0) return; this.live -= dt; this.acc += dt; if (this.acc > .25) { this.acc = 0; this.g.globalCompositeOperation = 'source-over'; this.g.fillStyle = 'rgba(0,0,0,.014)'; this.g.fillRect(0, 0, PW, PH); if (this.live <= 0) this.clear(); this.tex.needsUpdate = true; } }
}
const COMMON = `varying vec3 vWP; uniform sampler2D paintT; uniform float uT;
float h1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*1.7+p.y*13.1); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return ns(p)*.55+ns(p*2.1+7.)*.3+ns(p*4.3+3.)*.15; }
vec3 hx(float r,float g,float b){ return pow(vec3(r,g,b)/255.,vec3(2.2)); }
float ln(float d,float w){ float f=fwidth(d); return 1.-smoothstep(w-f*.5,w+f*.9,abs(d)); }
vec3 overlay(vec3 c,vec2 p){ vec4 k=texture2D(paintT,vec2(p.x/${FW}.+.5,.5-p.y/${FD}.)); float n=ns(p*2.3)*.2+ns(p*6.)*.1;
  float e=k.g-n*1.3; float a=smoothstep(.16,.19+fwidth(e),e); c=mix(c,hx(34.,14.,40.),a*.86);
  e=k.b-n; a=smoothstep(.14,.17+fwidth(e),e); float s=sin((p.x+p.y)*5.-uT*7.+ns(p*3.)*6.)*.5+.5; c=mix(c,mix(hx(26.,150.,168.),hx(150.,255.,240.)*1.5,s*smoothstep(.2,.6,e)),a*.85);
  e=k.r-n; a=smoothstep(.18,.2+fwidth(e),e); vec3 g=mix(hx(40.,110.,20.),vec3(.4,1.2,.06),smoothstep(.22,.5,e)); g=mix(g,vec3(.95,1.6,.4),smoothstep(.62,.7,ns(p*2.2+3.))*smoothstep(.4,.6,e)); g=mix(g*.35,g,smoothstep(.2,.27,e)); return mix(c,g,a); }
`;
/** Toxic lakes: [x, z, radius]. The first four sit in the gaps of the path, the rest out in the open land. */
export const LAKES = [[0, -13.4 * K, 2.5], [13.4 * K, 0, 2.5], [0, 13.4 * K, 2.5], [-13.4 * K, 0, 2.5], [-37.5, -31, 7.2], [39, -33, 5.4], [-43, 17, 4.6], [41, 19, 6.2], [-29, 37.5, 5.6], [27, 39, 4.4]];
const FLOOR = `uniform vec3 uL[${LAKES.length}];
vec2 h2(vec2 p){ return vec2(h1(p),h1(p+57.3)); }
/** x: distance to the nearest crack, y: plate id */
vec2 plates(vec2 x){ vec2 n=floor(x),f=fract(x),mr=vec2(0.),mg=vec2(0.); float md=8.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)),r=g+h2(n+g)*.86+.07-f; float d=dot(r,r); if(d<md){ md=d; mr=r; mg=g; } }
  float e=8.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=mg+vec2(float(i),float(j)),r=g+h2(n+g)*.86+.07-f,q=r-mr; if(dot(q,q)>1e-4) e=min(e,dot(.5*(mr+r),normalize(q))); } return vec2(e,h1(n+mg+9.)); }
vec3 floorCol(vec2 wp){
  vec2 p=wp/${K.toFixed(3)}, wob=vec2(ns(wp*.8)-.5,ns(wp*.8+19.)-.5); float w1=fb(wp*.045+2.), w2=fb(wp*.07+40.), w3=fb(wp*.33+11.), d=length(p);
  vec2 pl=plates(wp*.198+wob*.26); float e=pl.x, id=pl.y;
  // dry earth: rust, baked orange, pale dust, scorched maroon
  vec3 c=mix(hx(146.,50.,44.),hx(186.,72.,46.),smoothstep(.4,.45,w1+(w3-.5)*.16)); c=mix(c,hx(214.,104.,56.),smoothstep(.52,.56,w1+(w3-.5)*.18)); c=mix(c,hx(232.,146.,84.),smoothstep(.63,.66,w1+(w3-.5)*.2)); c=mix(c,hx(98.,30.,52.),smoothstep(.41,.37,w2+(w3-.5)*.14)*.88);
  c*=.93+id*.1;
  // a dried river bed, with ripples
  float rv=abs(fb(wp*.028+vec2(90.,13.))-.5), bed=1.-smoothstep(.04,.046,rv+(w3-.5)*.02); vec3 sand=mix(hx(236.,170.,104.),hx(246.,196.,128.),step(.5,fract(wp.y*.42+ns(wp*.35)*2.6))); c=mix(c,sand*(.9+id*.12),bed*.82);
  // carpets of alien moss
  float mo=fb(wp*.085+vec2(7.,61.)), me=mo+(w3-.5)*.24, ms=smoothstep(.662,.669,me); vec3 moss=mix(hx(26.,104.,98.),hx(54.,158.,122.),smoothstep(.69,.7,me)); moss=mix(moss,hx(150.,222.,120.),smoothstep(.75,.76,me+(ns(wp*2.6)-.5)*.1)); c=mix(c,moss*(.9+id*.14),ms*.95);
  float ink=0.; ink=max(ink,ln(me-.665,.006)*.9);
  // toxic lakes
  float L=9., Lr=1.; for(int i=0;i<${LAKES.length};i++){ float q=length(wp-uL[i].xy)+(ns(wp*.55+float(i)*7.)-.5)*uL[i].z*.52-uL[i].z; if(q<L){ L=q; Lr=uL[i].z; } }
  float hot=smoothstep(5.5,.2,L); c=mix(c,c*vec3(.5,.62,.4),hot*.6); c=mix(c,hx(226.,232.,120.),smoothstep(.95,.9,L+(w3-.5)*.5)*.8); c=mix(c,hx(120.,150.,40.),smoothstep(.5,.45,L+(w3-.5)*.4)*.9); ink=max(ink,ln(L-.92+(w3-.5)*.5,.05)*.8);
  // cracks: dark in dry land, fluorescent near the lakes
  float wd=.019+.0275*ns(wp*.5+3.), crack=1.-smoothstep(wd,wd+fwidth(e)*1.4,e); c=mix(c,c*1.2,(1.-smoothstep(.045,.055+fwidth(e),e))*(1.-crack)*.22); crack*=1.-ms*.75; crack*=1.-bed*.6;
  float lum=.6*crack*smoothstep(.12,.5,hot+(w2-.5)*.5)*step(.02,hot); c=mix(c,c*vec3(.4,.27,.32),crack*.68*(1.-lum));
  float hair=ln(ns(wp*1.15+80.)-.5,.012)*step(.62,ns(wp*.4+5.))*(1.-bed); c=mix(c,c*.72,hair*.22);
  float pit=ns(wp*2.3+70.); c=mix(c,c*.66,smoothstep(.9,.915,pit)*.5); c=mix(c,hx(250.,206.,150.),smoothstep(.9,.92,ns(wp*1.7+7.))*(1.-ms)*.3);
  if(id>.82){ vec2 o=fract(wp*.5)-.5; c*=1.-.08*ln(fract((wp.x+wp.y*.5)*1.9)-.5,.12)*(1.-step(.3,abs(o.y)))*(1.-step(.34,abs(o.x))); }
  // steel reactor pad
  float rim=d+(ns(wp*1.3)-.5)*.1, pad=1.-smoothstep(9.36,9.42,rim), a=atan(p.y,p.x); float glowR=0.;
  if(rim<9.6){ float ring=floor(d*.62), n=8.+ring*6., sg=6.2831853/n, k=floor(a/sg), s=(fract(a/sg)-.5)*sg*d, r=h1(vec2(k,ring+4.)), f=fract(d*.62)/.62; vec3 t=mix(hx(66.,76.,94.),hx(98.,112.,128.),r); t=mix(t,hx(150.,84.,52.),smoothstep(.56,.6,w3+(r-.5)*.2)*.8); t*=.92+.1*step(0.,s);
    float sm=min(min(f,1./.62-f),sg*d*.5-abs(s)); float ik=1.-smoothstep(.04,.05+fwidth(d)*1.4,sm); vec2 bo=vec2(sg*d*.5-abs(s)-.24,min(f,1./.62-f)-.24); ik=max(ik,ln(length(bo)-.07,.045));
    if(d>8.&&d<8.95){ float st=step(.5,fract((a*d*1.1+d)*.62)); t=mix(hx(40.,32.,40.),hx(246.,190.,40.),st); t=mix(t,hx(150.,84.,52.),smoothstep(.6,.64,w3)*.7); ik=max(ln(d-8.,.06),ln(d-8.95,.06)); }
    float sp=6.2831853/8., aa=(fract(a/sp)-.5)*sp*d; float ch=abs(aa); if(d>4.&&d<7.9){ ik=max(ik*step(.3,ch),ln(ch-.3,.05)); glowR=1.-smoothstep(.22,.26,ch); } glowR=max(glowR,ln(d-7.88,.11)*step(.1,1.)); ik=max(ik,ln(rim-9.38,.1));
    c=mix(c,t,pad); ink=mix(ink,ik*(1.-glowR),pad); lum*=1.-pad; ms*=1.-pad; }
  c=mix(c,hx(34.,14.,26.),ink);
  float pu=.75+.25*sin(uT*1.4+wp.x*.3+wp.y*.2); vec3 lime=vec3(.42,1.35,.05); c=mix(c,lime*pu*1.25,lum); c=mix(c,vec3(.1,1.25,.75)*(.75+.5*smoothstep(.75,1.,sin(d*2.2-uT*3.))),glowR*pad);
  if(L<.1){ float sw=ns(wp*.5+vec2(uT*.12,-uT*.08))+ns(wp*1.1-uT*.1)*.5, q=sin(L*3.2+sw*5.+uT*.9); vec3 g=mix(vec3(.07,.5,.03),vec3(.26,1.,.05),smoothstep(-.1,0.,q)); g=mix(g,vec3(.75,1.5,.2),smoothstep(.84,.9,q)); g=mix(g,vec3(.05,.34,.06),smoothstep(-.55,-.4,L)*.8); g=mix(g,vec3(1.2,1.7,.6),smoothstep(.87,.89,ns(wp*1.9+uT*.25))*smoothstep(-.4,-.9,L)); g=mix(g,hx(34.,14.,26.),ln(L-.05,.06)); c=mix(c,g,1.-smoothstep(.04,.04+fwidth(L),L)); }
  return c; }
`;
/** Adds world-space paint (goo, scorch, energy) to a toon material; `floor` also replaces its colour with the brick shader. */
export function paintable(mat, paint, floor) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, paint.u); if (floor) s.uniforms.uL = { value: LAKES.map(l => new THREE.Vector3(...l)) }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>', '#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + (floor ? FLOOR : '')).replace('#include <color_fragment>', `#include <color_fragment>\n${floor ? 'diffuseColor.rgb=floorCol(vWP.xz);' : ''} diffuseColor.rgb=overlay(diffuseColor.rgb,vWP.xz);`);
  }; mat.customProgramCacheKey = () => 'paint' + (floor ? 1 : 0); return mat;
}
