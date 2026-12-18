// Peaked cards with living illustrations: scenes.js paints a backdrop and a cast for each card, and a shader moves the two
// layers against each other, makes glows flow and drifts the ink.
import { ACTIONS, EVENTS } from './data.js';
import { icon } from './icons.js';
export const W = 250, H = 427;
export const TYPE = { move: ['#2f7f86', '#8fe0d6', 'Move'], attack: ['#b5402c', '#ffb08a', 'Attack'], defend: ['#5f7d38', '#d3e68f', 'Defend'], trick: ['#6a4189', '#d9b5f2', 'Trick'], event: ['#7b2146', '#ffc857', 'World event'] };
// Rounded, peaked silhouette. k = inset.
export function shape(k = 0) {
  const P = [[125, 3 + k * 1.07], [246 - k, 51 + k * .62], [246 - k, 376 - k * .62], [125, 424 - k * 1.07], [4 + k, 376 - k * .62], [4 + k, 51 + k * .62]], R = [9, 15, 15, 9, 15, 15]; let d = '';
  P.forEach((p, i) => { const a = P[(i + 5) % 6], b = P[(i + 1) % 6], u = (q) => { const x = q[0] - p[0], y = q[1] - p[1], l = Math.hypot(x, y); return [p[0] + x / l * R[i], p[1] + y / l * R[i]]; }, s = u(a), e = u(b); d += `${i ? 'L' : 'M'}${s.map(v => v.toFixed(1))}Q${p.map(v => v.toFixed(1))} ${e.map(v => v.toFixed(1))}`; }); return d + 'Z';
}
const OUT = shape(0), IN = shape(9), IN2 = shape(14);
const rays = c => Array.from({ length: 18 }, (_, i) => { const a = i / 18 * 6.283, b = a + .09; return `<path d="M125 330L${125 + Math.cos(a) * 260} ${330 + Math.sin(a) * 260}L${125 + Math.cos(b) * 260} ${330 + Math.sin(b) * 260}Z" fill="${c}" opacity=".09"/>`; }).join('');
const corner = `<g fill="none" stroke="#e0b64e" stroke-width="1.800" stroke-linecap="round"><path d="M104 23 Q116 24 118 34 Q122 24 125 23 Q128 24 132 34 Q134 24 146 23"/><path d="M125 13 V28 M112 20 L118 26 M138 20 L132 26"/></g><path d="M125 13l4 6-4 6-4-6z" fill="#e0b64e"/>`;
function frame(type, id) {
  const [c, hi] = TYPE[type], ev = type === 'event';
  return `<svg viewBox="0 0 ${W} ${H}" class="fr"><defs><clipPath id="cp${id}"><path d="${IN}"/></clipPath><mask id="mk${id}"><rect width="250" height="427" fill="#fff"/><path d="${IN2}" fill="#000"/></mask></defs>
  <path d="${OUT}" fill="${c}" mask="url(#mk${id})"/><g clip-path="url(#cp${id})"><path d="M0 262 L14 258 L31 263 L55 257 L83 262 L108 258 L137 263 L166 257 L193 262 L219 257 L250 262 V427 H0Z" fill="#eedfba"/>${rays(c)}
  <path d="M0 262 L14 258 L31 263 L55 257 L83 262 L108 258 L137 263 L166 257 L193 262 L219 257 L250 262" fill="none" stroke="#1b1016" stroke-width="3"/><g fill="#8a6a42" opacity=".25"><circle cx="30" cy="352" r="11"/><circle cx="222" cy="318" r="8"/><ellipse cx="205" cy="372" rx="18" ry="7"/></g></g>
  <path d="${IN}" fill="none" stroke="#1b1016" stroke-width="5"/><path d="${IN}" fill="none" stroke="#e0b64e" stroke-width="2.600"/><path d="${shape(13.5)}" fill="none" stroke="#e0b64e" stroke-width=".9" opacity=".8"/>
  ${corner}<g transform="rotate(180 125 213.500)">${corner}</g><path d="M14 205l7 8.500-7 8.500zM236 205l-7 8.500 7 8.500z" fill="#e0b64e" stroke="#1b1016" stroke-width="1.500"/>
  ${ev ? '' : `<path d="M22 40 H62 V112 L42 98 L22 112Z" fill="#1b1016"/><path d="M25 40 H59 V106 L42 94 L25 106Z" fill="${c}"/><path d="M28.500 42 V99 M55.500 42 V99" stroke="${hi}" stroke-width="1.400" opacity=".75"/>`}
  <path d="M17 238 L233 232 L235 272 L228 276 L236 281 L18 284 L23 270 L15 258Z" fill="#1b1016"/><path d="M21 241.500 L229 236 L231 270 L223 276 L230 278 L23 280 L27.500 270 L19.500 258Z" fill="${c}"/><path d="M24 245 L226 239.500" stroke="${hi}" stroke-width="1.600" opacity=".7"/>
  <path d="${OUT}" fill="none" stroke="#1b1016" stroke-width="4"/></svg>`;
}
let uid = 0;
export function cardEl(key, kind = 'action', big) {
  const c = kind === 'event' ? EVENTS[key] : ACTIONS[key], type = kind === 'event' ? 'event' : c.type, el = document.createElement('div'); el.className = `card k-${type}`; el.dataset.card = key;
  const long = (c.text || c.flavor).length > 96 ? ' long' : '', tl = (c.t + (c.s ? ' ' + c.s : '')).length;
  el.innerHTML = `<div class="ci"><div class="flip"><div class="face front" style="clip-path:path('${OUT}')"><canvas width="${CW}" height="${CH}"></canvas>${frame(type, ++uid)}
    ${kind === 'event' ? '' : `<i class="rib">${icon(type)}</i>`}<h4 class="${tl > 16 ? 'sm' : ''}">${c.t}${c.s ? ` <span>${c.s}</span>` : ''}</h4><p class="${long}${kind === 'event' ? ' flav' : ''}">${c.text || c.flavor}</p>${kind === 'event' ? '' : `<b class="big">${c.big}</b>`}<i class="sheen"></i></div>
    <div class="face back" style="clip-path:path('${OUT}')"><img src="${art.back}" alt=""><svg viewBox="0 0 ${W} ${H}" class="fr"><path d="${OUT}" fill="none" stroke="#5a1738" stroke-width="20"/><path d="${IN}" fill="none" stroke="#e0b64e" stroke-width="2.600"/>${corner}<g transform="rotate(180 125 213.500)">${corner}</g><path d="${OUT}" fill="none" stroke="#1b1016" stroke-width="4"/></svg></div></div></div>`;
  el._live = { cv: el.querySelector('canvas'), key: kind === 'event' ? 'e_' + key : key, fx: c.fx, tx: 0, ty: 0, x: 0, y: 0, seed: Math.random() * 99 }; live.add(el);
  const tilt = e => { const r = el.getBoundingClientRect(); el._live.tx = ((e.clientX - r.left) / r.width - .5) * 2; el._live.ty = ((e.clientY - r.top) / r.height - .5) * 2; }; el.addEventListener('pointermove', tilt); el.addEventListener('pointerleave', () => { el._live.tx = el._live.ty = 0; });
  return el;
}

// ---------- living art ----------
export const art = {}; let studio; const CW = innerWidth < 800 || innerHeight < 500 ? 360 : 500, CH = CW * 7 / 6, CS = CW / 300; const live = new Set(), texs = {}; let gl, prog, U, glc;
const FS = `precision mediump float; varying vec2 v; uniform sampler2D s, s2; uniform float t; uniform vec2 m;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float lit(vec3 c){ float a=max(c.r,max(c.g,c.b)), b=min(c.r,min(c.g,c.b)); return smoothstep(.78,.95,a)*smoothstep(.12,.4,a-b); }
void main(){ vec2 c=(v-.5), sw=m*.6+vec2(sin(t*.55),cos(t*.43))*.5;
 vec2 ub=c*.9+.5+sw*.026; float w=n(ub*5.+vec2(t*.22,-t*.3)); ub+=(w-.5)*.012; vec3 b=texture2D(s,ub).rgb; b+=b*lit(b)*.25*smoothstep(.4,.8,n(ub*7.+vec2(0.,t*.8)));
 vec2 uf=c*.965+.5-sw*.022; uf.y+=(uf.y-.86)*sin(t*2.1)*.009; uf.x+=sin(t*1.3+uf.y*5.)*.0022; vec4 f=texture2D(s2,uf); float g=lit(f.rgb/max(f.a,.01)); f.rgb+=f.rgb*g*(.1+.3*smoothstep(.45,.85,n(uf*9.+vec2(t*.6,-t*1.4))));
 float sh=texture2D(s2,uf+vec2(-.022,-.016)).a; b*=1.-.42*sh*(1.-f.a); gl_FragColor=vec4(b*(1.-f.a)+f.rgb,1.); }`;
export function initCards(images) {
  Object.assign(art, images); glc = document.createElement('canvas'); glc.width = CW; glc.height = CH; gl = glc.getContext('webgl', { preserveDrawingBuffer: true }); if (!gl) return;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 v; void main(){v=vec2(p.x,-p.y)*.5+.5;gl_Position=vec4(p,0,1);}')); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); const l = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); U = { t: gl.getUniformLocation(prog, 't'), m: gl.getUniformLocation(prog, 'm') }; gl.uniform1i(gl.getUniformLocation(prog, 's'), 0); gl.uniform1i(gl.getUniformLocation(prog, 's2'), 1);
}
const load = (c, pm) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pm); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
let queue = [];
/** The studio paints cards between frames, the ones on screen first, and closes when the deck is done. */
export function openStudio(s) { studio = s; const p = s.paint('back'), c = document.createElement('canvas'); c.width = 600; c.height = 1025; const g = c.getContext('2d'); g.drawImage(p.bg, 0, 0, 600, 1025); g.save(); g.translate(0, 110); g.drawImage(p.fg, 0, 0); g.restore(); const i = new Image(); i.onload = () => { g.drawImage(i, 110, 700, 380, 380 * i.height / i.width); art.back = c.toDataURL('image/jpeg', .9); document.querySelectorAll('.face.back img').forEach(e => { e.src = art.back; }); }; i.src = art.logo; queue = [...Object.keys(ACTIONS), ...Object.keys(EVENTS).map(k => 'e_' + k)]; setTimeout(work, 600); }
function make(k) { if (texs[k]) return texs[k]; const p = studio.paint(k), o = texs[k] = { p }; if (gl) { gl.activeTexture(gl.TEXTURE0); o.t = load(p.bg, false); o.t2 = load(p.fg, true); o.p = null; } queue = queue.filter(q => q !== k); if (!queue.length) { studio.dispose(); studio = null; } return o; }
function work() { if (!studio || !queue.length) return; make(queue[0]); setTimeout(work, 90); }
function texFor(k) { return texs[k] || (studio ? make(k) : null); }
const hs = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5; return x - Math.floor(x); };
const FX = { // stateless particle overlays; g = 2d context 300x350
  rain(g, t) { g.strokeStyle = 'rgba(190,255,214,.75)'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 30; i++) { const k = (t * (1.3 + hs(i, 1) * .6) + hs(i, 2)) % 1, x = hs(i, 3) * 360 - k * 50, y = k * 400 - 30; g.moveTo(x, y); g.lineTo(x - 6, y + 24); } g.stroke(); if (Math.sin(t * 1.1) > .985) { g.fillStyle = 'rgba(230,255,240,.45)'; g.fillRect(0, 0, 300, 350); } },
  ember(g, t) { for (let i = 0; i < 16; i++) { const k = (t * (.16 + hs(i, 1) * .16) + hs(i, 2)) % 1; g.fillStyle = `rgba(255,${150 + hs(i, 4) * 90 | 0},70,${Math.sin(k * 3.14)})`; g.beginPath(); g.arc(hs(i, 3) * 300 + Math.sin(t * 2 + i) * 14, 350 - k * 370, 1.5 + hs(i, 5) * 3, 0, 7); g.fill(); } },
  speed(g, t) { g.lineCap = 'round'; for (let i = 0; i < 11; i++) { const k = (t * (.9 + hs(i, 1)) + hs(i, 2)) % 1, y = hs(i, 3) * 340, x = 340 - k * 460, l = 40 + hs(i, 5) * 70; g.strokeStyle = `rgba(220,255,248,${.65 * Math.sin(k * 3.14)})`; g.lineWidth = 1.5 + hs(i, 4) * 2.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 6, x + l, y); g.stroke(); } },
  dust(g, t) { for (let i = 0; i < 14; i++) { const k = (t * (.06 + hs(i, 1) * .1) + hs(i, 2)) % 1; g.fillStyle = `rgba(255,226,178,${.6 * Math.sin(k * 3.14)})`; g.beginPath(); g.arc(k * 340 - 20, hs(i, 3) * 340 + Math.sin(t + i) * 10, 1.5 + hs(i, 4) * 2.6, 0, 7); g.fill(); } },
  smoke(g, t) { for (let i = 0; i < 8; i++) { const k = (t * .13 + i / 8) % 1, x = 40 + hs(i, 3) * 220 + Math.sin(t + i) * 10, y = 320 - k * 220, r = 8 + k * 20; g.globalAlpha = .75 * Math.sin(k * 3.14); for (const [q, f] of [[3, '#1a0f17'], [0, '#8fd86a'], [-r * .35, '#d8ffae']]) { g.fillStyle = f; g.beginPath(); g.arc(x + (q < 0 ? q * .4 : 0), y + (q < 0 ? q * .5 : 0), r + q, 0, 7); g.fill(); } } g.globalAlpha = 1; },
  spark(g, t) { for (let i = 0; i < 8; i++) { const c = t * 1.2 + hs(i, 1) * 9, k = c % 1, s = Math.floor(c), x = hs(i, s) * 280 + 10, y = hs(i, s + 7) * 280 + 10, r = Math.sin(k * 3.14) * (6 + hs(i, 9) * 9); g.beginPath(); for (let j = 0; j < 8; j++) { const a = j * .785, q = j % 2 ? r * .28 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.lineWidth = 3; g.strokeStyle = '#1a0f17'; g.stroke(); g.fillStyle = i % 2 ? '#c9fff4' : '#fff0b0'; g.fill(); } },
  volt(g, t) { for (let i = 0; i < 3; i++) { const s = Math.floor(t * 9 + i * 3.3); if (hs(s, i) < .45) continue; let x = hs(s, 1 + i) * 260 + 20, y = hs(s, 2 + i) * 200 + 10; const p = [[x, y]]; for (let j = 0; j < 6; j++) p.push([x += (hs(s, j + i * 9) - .5) * 56, y += hs(s, j + 20) * 26]); for (const [w, c] of [[6, 'rgba(65,214,195,.5)'], [2.2, '#eafffb']]) { g.lineWidth = w; g.strokeStyle = c; g.lineJoin = 'round'; g.beginPath(); p.forEach((q, j) => g[j ? 'lineTo' : 'moveTo'](...q)); g.stroke(); } } },
  glitch(g, t) { const s = Math.floor(t * 7); if (hs(s, 3) > .55) for (let i = 0; i < 4; i++) { const y = hs(s, i) * 320, h = 5 + hs(s, i + 5) * 20, d = (hs(s, i + 9) - .5) * 40; g.drawImage(g.canvas, 0, y * CS, CW, h * CS, d, y, 300, h); g.fillStyle = i % 2 ? 'rgba(255,90,60,.25)' : 'rgba(80,240,220,.25)'; g.fillRect(0, y, 300, h); } },
  spore(g, t) { for (let i = 0; i < 18; i++) { const k = (t * (.07 + hs(i, 1) * .1) + hs(i, 2)) % 1; g.fillStyle = `rgba(214,168,255,${.85 * Math.sin(k * 3.14)})`; g.beginPath(); g.arc(hs(i, 3) * 300 + Math.sin(t * .9 + i * 2) * 24, 350 - k * 360, 1.6 + hs(i, 5) * 3, 0, 7); g.fill(); } },
  gas(g, t) { for (let i = 0; i < 12; i++) { const k = (t * (.14 + hs(i, 1) * .16) + hs(i, 2)) % 1; g.strokeStyle = `rgba(178,255,214,${.9 * Math.sin(k * 3.14)})`; g.lineWidth = 2; g.beginPath(); g.arc(hs(i, 3) * 300 + Math.sin(t + i) * 6, 350 - k * 210, 2 + hs(i, 5) * 6, 0, 7); g.stroke(); } },
  glow(g, t) { g.save(); g.translate(200, 110); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 9; i++) { g.rotate(.698); const a = .07 + .05 * Math.sin(t * 2 + i * 2); g.fillStyle = `rgba(255,220,130,${a})`; g.beginPath(); g.moveTo(0, 0); g.lineTo(230, -22 + Math.sin(t + i) * 8); g.lineTo(230, 22); g.fill(); } g.restore(); FX.dust(g, t); },
};
let lastT = 0;
export function drawCards(now) {
  if (now - lastT < 32) return; lastT = now; const t = now / 1000; let painted = 0;
  for (const el of live) { if (!el.isConnected) { if (el._seen) live.delete(el); continue; } el._seen = true; const L = el._live; if (el.offsetParent === null) continue;
    L.x += (L.tx - L.x) * .14; L.y += (L.ty - L.y) * .14; const ci = el.firstElementChild; ci.style.setProperty('--rx', (-L.y * 11).toFixed(2) + 'deg'); ci.style.setProperty('--ry', (L.x * 14).toFixed(2) + 'deg'); ci.style.setProperty('--sh', (50 + L.x * 45 + Math.sin(t * .7 + L.seed) * 12).toFixed(1) + '%');
    if (!texs[L.key] && painted++) continue; const o = texFor(L.key); if (!o) continue; const g = L.cv.getContext('2d');
    if (gl) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, o.t2); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o.t); gl.uniform1f(U.t, t + L.seed); gl.uniform2f(U.m, L.x, L.y); gl.drawArrays(gl.TRIANGLES, 0, 3); g.drawImage(glc, 0, 0); } else { g.drawImage(o.p.bg, 0, 0, CW, CH); g.drawImage(o.p.fg, 0, 0, CW, CH); }
    if (!el.classList.contains('still') && FX[L.fx]) { g.setTransform(CS, 0, 0, CS, 0, 0); FX[L.fx](g, t + L.seed); g.setTransform(1, 0, 0, 1, 0, 0); }
  }
}
/** A bare living illustration (story panels). */
export function artEl(key, fx) { const el = document.createElement('div'); el.className = 'art'; el.innerHTML = `<canvas width="${CW}" height="${CH}"></canvas>`; el._live = { cv: el.firstElementChild, key, fx, tx: 0, ty: 0, x: 0, y: 0, seed: 3 }; live.add(el); return el; }
