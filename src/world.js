// The diorama: toon-shaded 3D set, ink hulls, stand-up 2D sprites, the player's own STL models.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NODES, SCALE, K } from './board.js';
const PIT = 1.15; // how far down the ladder a scavenger waits in a sewer hole
import { FACTIONS } from './data.js';
import { spriteSet, tokenTextures, tileAtlas, rng, INK } from './paint.js';
import { Paint, paintable } from './floor.js';
import { Room } from './room.js';
import { Glow } from './glow.js';
import { railgun } from './railgun.js';
import { Action } from './action.js';

const PS = n => n ? 1.04 : 1.15; // scavenger sizes
const TOP = .55, V3 = THREE.Vector3, C = h => new THREE.Color(h);
const ease = { out: t => 1 - (1 - t) ** 3, inOut: t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, lin: t => t, back: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2, in: t => t * t * t };
const rot = (x, y, q) => { for (let i = 0; i < q; i++) [x, y] = [-y, x]; return [x, y]; };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- materials ----------
const grad = new THREE.DataTexture(new Uint8Array([95, 95, 95, 255, 178, 178, 178, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat); grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: grad, ...o });
const toonV = toon('#ffffff', { vertexColors: true });
const inkMats = new Map();
function inkMat(w) {
  if (!inkMats.has(w)) inkMats.set(w, new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { w: { value: w }, c: { value: C(INK) } },
    vertexShader: 'uniform float w; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); float s = w * clamp(-m.z/28., .75, 2.4); m.xyz += normalize(normalMatrix * normal) * s; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c,1.); \n#include <colorspace_fragment>\n }' }));
  return inkMats.get(w);
}
function hull(geo) { let g = new THREE.BufferGeometry(); g.setAttribute('position', geo.attributes.position.clone()); if (geo.index) g.setIndex(geo.index.clone()); g = mergeVertices(g, 1e-3); g.computeVertexNormals(); return g; }
function ink(mesh, w = .045) { const o = new THREE.Mesh(hull(mesh.geometry), inkMat(w)); o.raycast = () => {}; mesh.add(o); return mesh; }
const solid = (geo, color, w = .045) => { const m = ink(new THREE.Mesh(geo, toon(color)), w); m.castShadow = m.receiveShadow = true; return m; };

/** Collects static pieces and bakes them into one coloured mesh plus one ink hull. */
class Batch {
  constructor() { this.g = []; this.h = []; }
  add(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], line = true, smooth = false } = {}) {
    const m = new THREE.Matrix4().compose(new V3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new V3(...(Array.isArray(s) ? s : [s, s, s])));
    if (smooth) { const q = new THREE.BufferGeometry(); q.setAttribute('position', geo.attributes.position.clone()); if (geo.index) q.setIndex(geo.index.clone()); geo = mergeVertices(q, 1e-3); geo.applyMatrix4(m); geo.computeVertexNormals(); }
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && !(smooth && k === 'normal')) g.deleteAttribute(k); if (!smooth) { g.applyMatrix4(m); g.computeVertexNormals(); }
    const n = g.attributes.position.count, a = new Float32Array(n * 3), c = C(color); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.g.push(g); if (line) this.h.push(hull(g)); return this;
  }
  build(w = .05) { const G = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(this.g), toonV); m.castShadow = m.receiveShadow = true; G.add(m); if (this.h.length) G.add(new THREE.Mesh(mergeGeometries(this.h), inkMat(w))); return G; }
}

// ---------- supplied models ----------
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const SLOT = f => [f.color, '#dcc79a', '#2b1f2b', '#7c4d2e', '#5a4c7a', '#c9bda6', '#e8ae3c', '#8a4a5a', '#9c9088', '#6f4a8c', '#ead9b0'];
function decodeModel(m) { const p = new Int16Array(b64(m.v)), v = new Float32Array(p.length); for (let i = 0; i < p.length; i++) v[i] = p[i] / 32767 * m.q; return { v, i: new Uint16Array(b64(m.i)), s: new Uint8Array(b64(m.s)), e: m.e }; }
function modelMesh(m, colors, w = .05) {
  const n = m.i.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), cs = colors.map(C);
  for (let k = 0; k < n; k++) { const a = m.i[k] * 3; pos[k * 3] = m.v[a]; pos[k * 3 + 1] = m.v[a + 1]; pos[k * 3 + 2] = m.v[a + 2]; const c = cs[m.s[k / 3 | 0]]; col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, toonV); mesh.castShadow = mesh.receiveShadow = true; return ink(mesh, w);
}

/** Finds where the eyes sit on a supplied pawn model by casting a ray at its face. */
const EYE_AT = { pawn1: [.27, 1.62], pawn2: [.27, 1.62], pawn3: [.27, 1.62] };
function eyeSpot(mesh, k) { const [x, y] = EYE_AT[k], r = new THREE.Raycaster(new V3(x, y, 9), new V3(0, 0, -1)); mesh.updateMatrixWorld(true); const h = r.intersectObject(mesh, false)[0]; return [x, y, h ? h.point.z : .8]; }

/** Legs: below the hem each side swings in turn. uW.x = stride phase, uW.y = strength. */
const STEP = 'uniform vec2 uW; vec3 stride(vec3 p){ float L = p.x < 0. ? -1. : 1., w = smoothstep(.95, .15, p.y) * uW.y; p.z += w * sin(uW.x) * L * .5; p.y += w * max(0., cos(uW.x) * L) * .34; return p; }\n';
function legs(mesh, uW) {
  const m = mesh.material = mesh.material.clone(); m.onBeforeCompile = s => { s.uniforms.uW = uW; s.vertexShader = STEP + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = stride(transformed);'); }; m.customProgramCacheKey = () => 'legs';
  const h = mesh.children[0], k = h.material; h.material = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...k.uniforms, uW }, vertexShader: STEP + k.vertexShader.replace('vec4(position,1.)', 'vec4(stride(position),1.)'), fragmentShader: k.fragmentShader });
}

export class World {
  constructor(el, assets) {
    this.el = el; this.A = assets; this.tweens = new Set(); this.speed = 1; this.time = 0; this.anim = []; this.shakeAmt = 0; this.hold = 0; this.moodT = this.moodV = 0; this.paint = new Paint();
    this.react = { T: { value: 0 }, uP: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 999, 0, 0)) }, uS: { value: new THREE.Vector4(0, 0, 0, 0) }, uM: { value: C('#fff') } };
    const R = this.R = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.setClearColor('#0a2426'); this.glow = new Glow(R);
    this.S = new THREE.Scene(); this.S.fog = new THREE.Fog('#123a36', 130, 275);
    this.cam = new THREE.PerspectiveCamera(30, 1, 2, 700); this.target = new V3(0, 0, 2); this.look = new V3(0, 0, 2); this.dist = 80; this.zoom = 80; this.user = 0;
  }
  async init() {
    const a = this.A; this.sp = spriteSet(); this.tok = await tokenTextures(); this.M = {}; for (const k in a.models) this.M[k] = decodeModel(a.models[k]);
    this.lights(); this.ground(); await this.tiles(); this.scenery(); railgun(this, this.kit); this.ambient(); this.pool = []; this.resize(); this.input();
    let last = performance.now(), raf = 0; const step = now => { const dt = Math.min(.05, (now - last) / 1000); last = now; this.frame(dt, now); };
    const loop = now => { raf = now; step(now); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    setInterval(() => { const n = performance.now(); if (n - raf > 400) { last = n - 50; this.advance(n); } }, 60); // keep the game moving when the tab is hidden
  }
  async tiles() {
    const B = new Batch(), atlas = await tileAtlas(), dp = [], du = [], r = rng(99), pal = ['#ecd2a6', '#d9b98e', '#f5e0b8', '#cfae8c', '#e4c59a'];
    const slab = (poly, y0, y1, inset, color) => { // poly: [x,z] ring
      const n = poly.length, cx = poly.reduce((a, p) => a + p[0], 0) / n, cz = poly.reduce((a, p) => a + p[1], 0) / n, top = poly.map(([x, z]) => { const d = Math.hypot(x - cx, z - cz); return [x + (cx - x) / d * inset, z + (cz - z) / d * inset]; }), v = [];
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = poly[i], b = poly[j], c = top[i], d = top[j]; v.push(a[0], y0, a[1], c[0], y1, c[1], b[0], y0, b[1], b[0], y0, b[1], c[0], y1, c[1], d[0], y1, d[1], cx, y1, cz, d[0], y1, d[1], c[0], y1, c[1]); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
    };
    const fix = g => { // make every face point up/out
      const p = g.attributes.position; g.computeBoundingBox(); const c = g.boundingBox.getCenter(new V3()); c.y -= 2; const a = new V3(), b = new V3(), d = new V3(), n = new V3();
      for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2); n.crossVectors(b.clone().sub(a), d.clone().sub(a)); if (n.dot(a.clone().add(b).add(d).divideScalar(3).sub(c)) < 0) { p.setXYZ(i + 1, d.x, d.y, d.z); p.setXYZ(i + 2, b.x, b.y, b.z); } } return g;
    };
    const decal = (x, z, s, cell, ry, y) => { const c = Math.cos(ry) * s, q = Math.sin(ry) * s, P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * c - b * q, y, z + a * q + b * c]), u0 = (cell % 4) / 4, v1 = 1 - Math.floor(cell / 4) / 3, U = [[u0, v1], [u0 + .25, v1], [u0 + .25, v1 - 1 / 3], [u0, v1 - 1 / 3]]; for (const i of [0, 2, 1, 0, 3, 2]) { dp.push(...P[i]); du.push(...U[i]); } };
    for (const n of NODES) {
      if (n.kind === 'center' || n.kind === 'home') continue; let mk;
      if (n.arc) { const { c, r: R, a0, a1 } = n.arc, g = .007; mk = (e) => { const o = []; for (let i = 0; i <= 3; i++) { const a = lerp(a0 - g + e / R, a1 + g - e / R, i / 3); o.push([c[0] + Math.cos(a) * (R - 1.02 * K - e), c[1] + Math.sin(a) * (R - 1.02 * K - e)]); } for (let i = 3; i >= 0; i--) { const a = lerp(a0 - g + e / R, a1 + g - e / R, i / 3); o.push([c[0] + Math.cos(a) * (R + 1.02 * K + e), c[1] + Math.sin(a) * (R + 1.02 * K + e)]); } return o; }; }
      else { const w = (n.w || 78) * SCALE / 2 - .03, h = (n.h || 78) * SCALE / 2 - .03; mk = e => [[-w - e, -h - e], [w + e, -h - e], [w + e, h + e], [-w - e, h + e]].map(([x, y]) => { const [a, b] = rot(x, y, n.q); return [n.x + a, n.z + b]; }); }
      if (n.kind === 'tunnel') { n.y = TOP; continue; }
      const y = TOP + (n.kind === 'path' || n.kind === 'event' ? (r() - .5) * .07 : 0); n.y = y;
      const col = n.kind === 'event' ? '#6d3f86' : n.kind === 'gate' ? '#c9c3bb' : n.grove ? '#2fc4c0' : n.res ? pal[(n.id * 3) % 5] : pal[(n.id * 7) % 5];
      B.add(fix(slab(mk(.2), -.05, .3, .03, 0)), '#5a2a34'); B.add(fix(slab(mk(0), .2, y, .11, 0)), col);
      const face = n.kind === 'path' || n.kind === 'event' ? 0 : 0, big = n.arc ? .9 * K : Math.min(n.w || 70, n.h || 70) * SCALE / 2 * .9;
      const cell = n.res ? { E: 4, S: 5, C: 6 }[n.res] : n.kind === 'event' ? 7 : n.grove ? 9 : n.id % 4; if (n.kind !== 'tunnel') decal(n.x, n.z, big, cell, face, y + .015);
    }
    // centre dais
    const oct = (R, y0, y1, c) => B.add(new THREE.CylinderGeometry(R - .12, R, y1 - y0, 8).rotateY(Math.PI / 8), c, { p: [0, (y0 + y1) / 2, 0] }); oct(7.5, -.1, .3, '#2b2f3c'); oct(7, .25, .62, '#8f9aa6'); oct(6.2, .58, .63, '#a9b3bb'); oct(4.6, .6, .8, '#4a5362'); for (let i = 0; i < 8; i++) for (let k = -3; k <= 3; k++) { const a = i * Math.PI / 4, c = [Math.cos(a) * 6.28, Math.sin(a) * 6.28], o = k * .66; B.add(new THREE.BoxGeometry(.2, .03, .34), k % 2 ? '#2b2f3c' : '#ffc72e', { p: [c[0] - Math.sin(a) * o, .64, c[1] + Math.cos(a) * o], r: [0, -a, 0], line: false }); }
    NODES[0].y = .62; const tb = B.build(.05); tb.children[0].material = paintable(toon('#ffffff', { vertexColors: true }), this.paint); this.S.add(tb);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, toon('#ffffff', { map: atlas, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true; this.S.add(m);
    // selection rings
    const rg = new THREE.RingGeometry(1.25, 1.62, 6, 1).rotateZ(Math.PI / 6).rotateX(-Math.PI / 2); this.rings = NODES.map(n => { const k = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#ffd45e', transparent: true, depthWrite: false })); k.position.set(n.x, n.y || TOP, n.z); k.visible = false; k.big = n.kind === 'tunnel' ? 1.75 : 1; const a = new THREE.Mesh(new THREE.ConeGeometry(.36, .68, 4).rotateX(Math.PI), k.material); ink(a, .05); a.position.y = 1.5; k.add(a); k.arrow = a; this.S.add(k); return k; });
    this.dots = Array.from({ length: 14 }, () => { const d = new THREE.Mesh(new THREE.CircleGeometry(.24, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3c9' })); d.visible = false; this.S.add(d); return d; });
  }
  sprite(k, color, size, op = 1) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sp[k].tex, color, transparent: true, opacity: op, depthWrite: false, blending: k === 'glow' ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false })); s.scale.set(size * this.sp[k].a, size, 1); return s; }
  blob(s) { this._bm ||= new THREE.MeshBasicMaterial({ map: this.sp.blob.tex, transparent: true, depthWrite: false, opacity: .7 }); this._bg ||= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); const m = new THREE.Mesh(this._bg, this._bm); m.scale.set(s * 1.5, 1, s * 1.1); return m; }

  // ---------- game objects ----------
  setup(g) {
    this.g = g; this.clearAuras(); if (this.slime) { this.S.remove(this.slime); this.slime = null; } this.mood(0); this.paint.clear(); this.duel = null; this.charge = null; if (this.dyn) this.S.remove(this.dyn); this.dyn = new THREE.Group(); this.S.add(this.dyn); this.pawns = new Map(); this.bunkers = new Map(); this.lootG = new Map(); this.trapG = new Map();
    for (const p of g.players) { this.bunkers.set(p.id, this.makeBunker(p)); for (const w of p.pawns) { const m = this.makePawn(p, w); this.pawns.set(w.id, m); this.dyn.add(m); m.position.copy(this.spot(w)); m.rotation.y = this.restYaw(w); } }
    for (let q = 0; q < 4; q++) if (!g.players.some(p => p.base === q)) this.dyn.add(this.makeRuin(q));
    NODES.forEach(n => this.syncLoot(n.id));
  }
  out(q) { return rot(0, -1, q); }
  makePawn(p, w) {
    const f = FACTIONS[p.faction], M = this.M[f.model], G = new THREE.Group(), B = new THREE.Group(), cols = SLOT(f); if (w.n) { cols[1] = f.light; cols[3] = '#4a3340'; } G.add(B); G.body = B; const mesh = modelMesh(M, cols, .06); B.add(mesh); G.uW = { value: new THREE.Vector2(0, 0) }; G.walkT = 0; G.walking = 0; legs(mesh, G.uW);
    const e = M.e ||= eyeSpot(mesh, f.model), eyes = []; for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(.15, 12, 8).scale(1, 1.15, .45), new THREE.MeshBasicMaterial({ color: '#fff3c4' })); ink(m, .05); m.position.set(e[0] * s, e[1], e[2] + .02); B.add(m); eyes.push(m); } G.eyes = eyes; G.blink = Math.random() * 4;
    const hat = (geo, c, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = solid(geo, c, .05); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); B.add(m); return m; };
    if (f.id === 'red') for (const s of [-1, 1]) { const c = new THREE.QuadraticBezierCurve3(new V3(s * .42, 2.2, .1), new V3(s * 1.05, 2.3, .15), new V3(s * .98, 2.95, .25)); const g = new THREE.TubeGeometry(c, 7, .12, 6), pa = g.attributes.position, v = new V3(); for (let i = 0; i < pa.count; i++) { const t = Math.floor(i / 7) / 7, q = c.getPoint(t); v.fromBufferAttribute(pa, i).lerp(q, t * .85); pa.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); hat(g, '#eadbb8', 0, 0, 0); }
    if (f.id === 'yellow') { hat(new THREE.CylinderGeometry(1.02, 1.08, .1, 14), '#7c4d2e', 0, 2.38, .22, -.12); hat(new THREE.CylinderGeometry(.46, .56, .5, 10), '#7c4d2e', 0, 2.64, .18, -.12); hat(new THREE.CylinderGeometry(.58, .58, .14, 10), '#ffd86b', 0, 2.47, .2, -.12); }
    if (f.id === 'green') { for (const [a, l, z] of [[-.7, .75, 0], [-.1, 1, .05], [.6, .8, 0]]) hat(new THREE.ConeGeometry(.2, l, 5).scale(1, 1, .4).translate(0, l / 2, 0), a === -.1 ? '#b4d36a' : '#86b04d', 0, 2.5, z, 0, 0, -a); hat(new THREE.SphereGeometry(.2, 8, 5, 0, 7, 0, 1.6), '#8a5aa8', .42, 2.36, .15, 0, 0, -.5); hat(new THREE.SphereGeometry(.14, 8, 5, 0, 7, 0, 1.6), '#b98ad0', -.4, 2.42, .2, 0, 0, .5); }
    if (f.id === 'blue') { hat(new THREE.CylinderGeometry(.035, .035, .9, 5), '#2b1f2b', -.34, 2.75, -.1, 0, 0, .2); hat(new THREE.SphereGeometry(.13, 8, 6), '#ff6b4d', -.43, 3.2, -.1); hat(new THREE.TorusGeometry(.72, .09, 6, 14, Math.PI), '#e6d7b4', 0, 1.95, .05); for (const s of [-1, 1]) hat(new THREE.CylinderGeometry(.24, .24, .2, 10), '#e6d7b4', s * .74, 1.9, .05, 0, 0, Math.PI / 2); }
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(.8, .88, .1, 6), toon(f.color)); ink(ring, .045); ring.position.y = .05; ring.receiveShadow = true; G.add(ring); G.ring = ring; B.position.y = .1; const bl = this.blob(1.7); bl.position.y = .02; G.add(bl);
    const pk = G.pack = new THREE.Group(); pk.position.set(0, 1.35, -.75); B.add(pk); G.scale.setScalar(PS(w.n)); G.pawn = w; G.faction = f; this.syncPack(G); return G;
  }
  syncPack(G) { const pk = G.pack; pk.clear(); G.pawn.pack.forEach((r, i) => { const m = new THREE.Mesh(this._pk ||= new THREE.CylinderGeometry(.34, .34, .17, 6), toon({ E: '#41bfb3', S: '#7fae4c', C: '#c9733c' }[r])); ink(m, .04); m.position.set((i % 2 ? .05 : -.05), i * .2, 0); m.rotation.y = i; m.castShadow = true; pk.add(m); }); }
  makeBunker(p) {
    const f = FACTIONS[p.faction], G = new THREE.Group(), [ox, oz] = this.out(p.base), n = NODES[p.home], cells = []; G.position.set(n.x + ox * 4, 0, n.z + oz * 4); G.rotation.y = [0, -.95, 0, .95][p.base]; G.scale.setScalar(1.42);
    for (const [k, x, z, s] of [['left', -2.7, -.1, .95], ['mid', 0, .15, 1.1], ['right', 2.8, -.25, .92]]) { const m = modelMesh(this.M[k], SLOT(f), .055), h = new THREE.Group(); m.scale.setScalar(s); h.add(m); h.position.set(x, 0, z); G.add(h); cells.push(h); }
    const pole = solid(new THREE.CylinderGeometry(.07, .07, 2.7, 6), '#4a2f35'); pole.position.set(.9, 3.2, -.7); G.add(pole); const fg = new THREE.PlaneGeometry(1.7, 1, 8, 1).translate(.85, 0, 0), flag = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: f.color, side: THREE.DoubleSide })), fl2 = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: INK, side: THREE.DoubleSide })); fl2.scale.set(1.06, 1.14, 1); fl2.position.set(-.02, 0, -.03); flag.position.set(.95, 4, -.7); flag.add(fl2); G.add(flag); G.flag = flag; const base = fg.attributes.position.array.slice(); this.anim.push(t => { const a = fg.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(t * 4 - base[i * 3] * 3) * .16 * base[i * 3]); a.needsUpdate = true; });
    const gl = this.sprite('glow', f.light, 5.5, .4); gl.position.set(0, 1.2, 2.2); G.add(gl); G.glow = gl; G.cells = cells; G.order = [2, 0, 1]; G.smoke = []; this.dyn.add(G); this.setHp(G, p.hp); return G;
  }
  makeRuin(q) { const G = new THREE.Group(), n = NODES.find(n => n.key === 'home' + q), [ox, oz] = this.out(q), f = { color: '#7a6470' }; G.position.set(n.x + ox * 4, 0, n.z + oz * 4); G.rotation.y = [0, -.95, 0, .95][q]; G.scale.setScalar(1.42); for (const [k, x, s] of [['left', -2.6, .9], ['right', 1.6, .9]]) { const m = modelMesh(this.M[k], SLOT(f), .055); m.position.set(x, -.7, 0); m.rotation.z = x * .04; m.scale.setScalar(s); G.add(m); } return G; }
  setHp(G, hp) { G.order.forEach((c, i) => { const dead = i < 3 - hp, h = G.cells[c]; h.dead = dead; h.position.y = dead ? -1.15 : 0; h.rotation.z = dead ? (c === 0 ? .2 : c === 2 ? -.2 : .1) : 0; h.rotation.x = dead ? .12 : 0; const m = h.children[0]; m.material = dead ? (this._char ||= toon('#5a3f74', { vertexColors: true })) : toonV; }); G.hp = hp; G.flag.position.y = hp > 0 ? 2.6 + hp * .47 : 1.6; }
  spot(w) {
    const n = NODES[w.node], v = new V3(n.x, n.y || .2, n.z), [ox, oz] = n.q != null ? this.out(n.q) : [0, 0], p = this.g.P(w.owner);
    if (n.kind === 'home') { const s = w.n ? 1 : -1; return new V3(n.x - ox * .6 + (oz ? s * 2.3 : 0), .12, n.z - oz * .6 + (ox ? s * 2.3 : 0)); }
    if (n.kind === 'center') { const a = p.base * Math.PI / 2 - Math.PI / 2 + (w.n ? .3 : -.3); return new V3(Math.cos(a) * 5.4, .62, Math.sin(a) * 5.4); }
    if (n.kind === 'tunnel') { v.y -= PIT; v.z -= .3; } const here = this.g.players.filter(q => q.alive).flatMap(q => q.pawns).filter(o => o.node === w.node); if (here.length > 1) { const i = here.indexOf(w), a = i / here.length * 6.28 + .6, R = n.kind === 'tunnel' ? .75 : .95; v.x += Math.cos(a) * R; v.z += Math.sin(a) * R * .8; } return v;
  }
  restYaw(w) { return w.node === this.g.P(w.owner).home ? [0, -.35, 0, .35][this.g.P(w.owner).base] : this.pawns.get(w.id)?.rotation.y || 0; }
  token(r, s = 1) { const G = new THREE.Group(), h = new THREE.Mesh(this._tk ||= new THREE.CylinderGeometry(.56, .56, .16, 6).rotateX(Math.PI / 2), toon('#b08a35')); ink(h, .05); h.castShadow = true; G.add(h); for (const k of [0, Math.PI]) { const f = new THREE.Mesh(this._tp ||= new THREE.PlaneGeometry(1.42, 1.42), new THREE.MeshBasicMaterial({ map: this.tok[r], transparent: true, alphaTest: .4 })); f.rotation.y = k; f.position.z = k ? -.1 : .1; G.add(f); } G.scale.setScalar(s); return G; }
  syncLoot(id) {
    const old = this.lootG.get(id), list = this.g.loot[id], n = NODES[id]; if (old) { this.dyn.remove(old); this.lootG.delete(id); } if (!list.length) return; const G = new THREE.Group(), k = Math.min(list.length, 7);
    for (let i = 0; i < k; i++) { const t = this.token(list[i], k > 1 ? .9 : 1.3), a = i / k * 6.28, R = k > 1 ? 1 : 0; t.position.set(Math.cos(a) * R, 1.2 + (i % 2) * .25, Math.sin(a) * R * .7); t.ph = id * .7 + i; G.add(t); } const gl = this.sprite('glow', { E: '#4de0cf', S: '#b4e07a', C: '#ffa45e' }[list[0]], 2, .35); gl.position.y = .9; G.add(gl); const b = this.blob(.8); b.position.y = .03; G.add(b);
    G.position.set(n.x, n.y || .4, n.z); G.toks = G.children.filter(c => c.ph != null); this.lootG.set(id, G); this.dyn.add(G);
  }
  syncTrap(id) { const o = this.trapG.get(id); if (o) { this.dyn.remove(o); this.trapG.delete(id); } if (this.g.traps[id] == null) return; const n = NODES[id], G = new THREE.Group(), c = FACTIONS[this.g.P(this.g.traps[id]).faction].color; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28, t = solid(new THREE.ConeGeometry(.12, .42, 4), '#c8c1b0', .04); t.position.set(Math.cos(a) * .62, .18, Math.sin(a) * .62); t.rotation.set(Math.sin(a) * .5, 0, -Math.cos(a) * -.5); G.add(t); } const d = solid(new THREE.CylinderGeometry(.34, .4, .12, 8), c, .04); d.position.y = .06; G.add(d); G.position.set(n.x, n.y, n.z); G.scale.setScalar(1.7); this.trapG.set(id, G); this.dyn.add(G); }
  sync() { for (const G of this.pawns.values()) { this.syncPack(G); G.visible = this.g.P(G.pawn.owner).alive; } for (const n of NODES) { this.syncLoot(n.id); this.syncTrap(n.id); } for (const p of this.g.players) this.setHp(this.bunkers.get(p.id), p.hp); }

  // ---------- highlights ----------
  highlight(nodes, { hot = new Set(), color = '#ffd45e' } = {}) { this.rings.forEach((r, i) => { r.visible = nodes.has(i); if (r.visible) r.material.color.set(hot.has(i) ? '#ff5a45' : color); }); }
  path(p) { this.dots.forEach((d, i) => { const n = p && p[i + 1] != null && i < p.length - 2 ? NODES[p[i + 1]] : null; d.visible = !!n; if (n) d.position.set(n.x, (n.y || .5) + .1, n.z); }); }
  mark(id) { this.marked = id; }

  // ---------- particles & tweens ----------
  puff(at, { n = 8, kind = 'puff', color = '#e9c9a0', size = .9, up = 2, spread = 2.4, life = .7, grav = 0 } = {}) {
    for (let i = 0; i < n; i++) { let s = this.pool.find(p => !p.visible); if (!s) { if (this.pool.length > 220) return; s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); this.pool.push(s); this.S.add(s); }
      s.visible = true; s.material.map = this.sp[kind].tex; s.material.blending = kind === 'glow' ? THREE.AdditiveBlending : THREE.NormalBlending; s.material.color.set(Array.isArray(color) ? color[i % color.length] : color); s.material.needsUpdate = true; s.position.copy(at); const a = Math.random() * 6.28; s.v = new V3(Math.cos(a) * spread * Math.random(), up * (.5 + Math.random() * .8), Math.sin(a) * spread * Math.random()); s.t = 0; s.life = life * (.7 + Math.random() * .6); s.s = size * (.6 + Math.random() * .7); s.g = grav; s.material.rotation = Math.random() * 6; }
  }
  tw(ms, fn, e = 'out') { return new Promise(ok => this.tweens.add({ s: performance.now(), ms: ms / this.speed, fn, e: ease[e], ok })); }
  wait(ms) { return this.tw(ms, () => {}); }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  advance(now) { if (now < this.hold) { const d = now - (this.lastA || now); this.lastA = now; for (const t of this.tweens) t.s += d; return; } this.lastA = now; for (const t of [...this.tweens]) { const k = Math.min(1, (now - t.s) / t.ms); t.fn(t.e(k), k); if (k >= 1) { this.tweens.delete(t); t.ok(); } } }
  frame(dt, now) {
    this.advance(now); if (now < this.hold) dt = .0005; const t = this.time += dt; this.react.T.value = t; this.paint.tick(t, dt); for (const f of this.anim) f(t, dt); this.alive(t, dt); this.actionTick(t, dt);
    for (const s of this.pool) if (s.visible) { s.t += dt; const k = s.t / s.life; if (k >= 1) { s.visible = false; continue; } s.v.y -= s.g * dt; s.position.addScaledVector(s.v, dt); s.v.multiplyScalar(1 - dt * 1.6); const z = s.s * (k < .2 ? k / .2 : 1 - (k - .2) * .7); s.scale.set(z, z, 1); s.material.opacity = k > .6 ? (1 - k) / .4 : 1; }
    if (this.pawns) for (const G of this.pawns.values()) { this.gait(G, dt); const w = G.pawn, on = this.marked === w.id, b = G.body; if (!G.busy) { const s = Math.sin(t * (on ? 5 : 2.2) + w.id) * (on ? .045 : .02); b.scale.set(1 - s * .6, 1 + s, 1 - s * .6); } const bl = (t + G.blink) % 4.3 < .13 ? .1 : 1; G.eyes.forEach(e => e.scale.y = bl); G.ring.material.emissive && G.ring.material.emissive.set(on ? '#7a5a10' : '#000'); }
    if (this.lootG) for (const G of this.lootG.values()) for (const k of G.toks) { k.rotation.y = Math.sin(t * 1.4 + k.ph) * .55; k.rotation.x = -.25; k.position.y += (1.2 + Math.sin(t * 2 + k.ph) * .12 - k.position.y) * .1; }
    this.rings.forEach(r => { if (r.visible) { const s = (1 + Math.sin(t * 5) * .07) * r.big; r.scale.set(s, r.big, s); r.position.y = (NODES[this.rings.indexOf(r)].y || TOP) + (r.big > 1 ? .4 : .06); r.arrow.position.y = 1.9 + Math.sin(t * 5) * .16; r.arrow.rotation.y = t * 2; r.material.opacity = .95; } });
    if (this.bunkers) for (const G of this.bunkers.values()) if (G.hp < 3 && Math.random() < dt * (3 - G.hp) * 2.2) { const c = G.cells[G.order[Math.random() * (3 - G.hp) | 0]], v = c.getWorldPosition(new V3()); v.y = 1.5; this.puff(v, { n: 1, color: G.hp ? ['#5b4656', '#463443'] : '#33232f', size: 1.5, up: 2.6, spread: .5, life: 1.6 }); if (Math.random() < .5) this.puff(v, { n: 1, kind: 'dot', color: '#ff9a3d', size: .22, up: 3.4, spread: 1, life: 1 }); }
    const k = 1 - Math.exp(-dt * 3.2); this.look.lerp(this.target, k); this.dist += (this.zoom - this.dist) * k; const pitch = lerp(.8, 1.02, Math.min(1, Math.max(0, (this.dist - 28) / 92))); this.cam.position.set(this.look.x, this.look.y + Math.sin(pitch) * this.dist, this.look.z + Math.cos(pitch) * this.dist); this.cam.lookAt(this.look); if (this.shakeAmt > .01) { this.cam.position.x += (Math.random() - .5) * this.shakeAmt; this.cam.position.y += (Math.random() - .5) * this.shakeAmt; this.shakeAmt *= .9; }
    this.S.fog.near = Math.max(130, this.dist + 25); this.S.fog.far = this.S.fog.near + 145; this.sunFollow(); this.glow.render(this.S, this.cam); this.ease(dt); this.onframe && this.onframe();
  }
  /** Steps the picture quality down if the device cannot keep up. */
  ease(dt) { if (document.hidden) return; const q = this.q ||= { l: 0, t: 0, n: 0 }; q.t += dt; q.n++; if (q.t < 2.5) return; const ms = q.t / q.n * 1000; q.t = q.n = 0; if (ms < 30 || q.l > 2) { q.bad = 0; return; } if (++q.bad < 2) return; q.bad = 0; q.l++; if (q.l === 1) this.resize(); else if (q.l === 2) this.mists.forEach(m => { m.visible = false; }); else { this.glow.on = false; this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } }
  resize() { const w = innerWidth, h = innerHeight; this.R.setPixelRatio(Math.min(devicePixelRatio, Math.min(w, h) < 600 ? 1.7 : 2) * (this.q?.l ? .72 : 1)); this.R.setSize(w, h, false); const z = this.R.getDrawingBufferSize(new THREE.Vector2()); this.glow.size(z.x, z.y); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  fit() { return Math.max(125, 176 / this.cam.aspect); }
  /** Distances are written for the close-up scale; the roomier board is framed a little wider. */
  focus(v, zoom, force) { if (this.user > performance.now() && !force) return; this.target.set(v.x, 0, v.z + (zoom < 18 ? -.4 : zoom < 45 ? 1.8 : 1)); this.zoom = Math.min(this.fit(), zoom * 1.2 * (this.cam.aspect < 1 ? 1.6 : 1)); }
  /** Move the camera so that every tile in `ids` sits inside the free part of the screen `R` {l, t, r, b}, and clear of the panels `M` when one would be behind them. */
  frameTiles(ids, R, M) {
    if (this.user > performance.now()) return; let a = this.solve(ids, R, M);
    if (a.hit) a = [...M.flatMap(m => [{ ...R, t: m.b }, { ...R, l: m.r }, { ...R, r: m.l }]), { ...R, l: M[0].r, t: M.at(-1).b }, { ...R, r: M[0].l, t: M.at(-1).b }, { ...R, t: Math.max(...M.map(m => m.b)) }].filter(q => q.r - q.l > 170 && q.b - q.t > 100).map(q => this.solve(ids, q, M)).filter(q => !q.hit).sort((x, y) => x.d - y.d)[0] || a;
    this.target.copy(a.T); this.zoom = a.d;
  }
  solve(ids, R, M) {
    const c = this.cam.clone(), v = new V3(), T = new V3(), pts = ids.flatMap(id => { const n = NODES[id], k = n.kind === 'tunnel' ? 2.6 : 2; return [[-k, -k], [k, -k], [-k, k], [k, k]].map(([x, z]) => [n.x + x, n.z + z]); }), hi = this.fit(), lo = 34;
    T.set(pts.reduce((s, p) => s + p[0], 0) / pts.length, 0, pts.reduce((s, p) => s + p[1], 0) / pts.length); let d = 60;
    for (let i = 0; i < 24; i++) {
      const pitch = lerp(.8, 1.02, Math.min(1, Math.max(0, (d - 28) / 92))); c.position.set(T.x, Math.sin(pitch) * d, T.z + Math.cos(pitch) * d); c.lookAt(T); c.updateMatrixWorld(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [x, z] of pts) { v.set(x, TOP, z).project(c); const X = (v.x + 1) / 2 * innerWidth, Y = (1 - v.y) / 2 * innerHeight; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
      const u = d * Math.tan(c.fov * Math.PI / 360) * 2 / innerHeight; T.x += ((x0 + x1) / 2 - (R.l + R.r) / 2) * u; T.z += ((y0 + y1) / 2 - (R.t + R.b) / 2) * u / Math.sin(pitch); d = Math.max(lo, Math.min(hi, d * Math.max((x1 - x0) / (R.r - R.l), (y1 - y0) / (R.b - R.t), .5)));
    }
    const hit = ids.some(id => { const n = NODES[id]; v.set(n.x, TOP, n.z).project(c); const X = (v.x + 1) / 2 * innerWidth, Y = (1 - v.y) / 2 * innerHeight; return M.some(m => X > m.l && X < m.r && Y > m.t && Y < m.b); });
    return { T, d, hit };
  }
  overview() { this.user = 0; this.target.set(0, 0, .5); this.zoom = this.fit(); }
  near(id) { const n = NODES[id]; this.focus(n, 30); }
  screen(v) { const p = v.clone().project(this.cam); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; }
  pawnHead(w) { const G = this.pawns.get(w.id); return this.screen(G.position.clone().add(new V3(0, 3.8, 0))); }
  nodeAt(x, y) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), this.cam); const p = r.ray.intersectPlane(new THREE.Plane(new V3(0, 1, 0), -TOP), new V3()); if (!p) return null; let b = null, bd = 1e9; for (const n of NODES) { const d = Math.hypot(n.x - p.x, n.z - p.z) - (n.kind === 'center' ? 5 : n.kind === 'home' ? 2.4 : n.kind === 'tunnel' ? 1 : 0); const pr = this.rings[n.id].visible ? d - .7 : d; if (pr < bd) { bd = pr; b = n.id; } } return bd < 2.2 ? b : null; }
  /** Forgiving tap: the closest of the allowed tiles, if the tap was near one. */
  snap(x, y, ids) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), this.cam); const p = r.ray.intersectPlane(new THREE.Plane(new V3(0, 1, 0), -TOP), new V3()); if (!p) return null; const px = this.dist * Math.tan(this.cam.fov * Math.PI / 360) * 2 / innerHeight, pad = Math.max(1.3, 14 * px); let b = null, bd = pad; for (const id of ids) { const n = NODES[id], d = Math.hypot(n.x - p.x, n.z - p.z) - ({ tunnel: 3.4, center: 5, home: 3 }[n.kind] || 1.9); if (d < bd) { bd = d; b = id; } } return b; }
  pawnAt(x, y) { let b = null, bd = 46; for (const G of this.pawns.values()) { if (!G.visible) continue; const s = this.screen(G.position.clone().add(new V3(0, 1.3, 0))), d = Math.hypot(s.x - x, s.y - y); if (d < Math.max(20, 900 / this.dist) && d < bd) { bd = d; b = G.pawn; } } return b; }
  input() {
    addEventListener('resize', () => this.resize()); const P = new Map(); let moved = 0, pinch = 0; const el = this.el;
    const pan = (dx, dy) => { const s = this.dist * .00125 * (700 / innerHeight); this.target.x = Math.max(-46, Math.min(46, this.target.x - dx * s)); this.target.z = Math.max(-42, Math.min(44, this.target.z - dy * s * 1.25)); this.user = performance.now() + 5000; };
    el.addEventListener('pointerdown', e => { P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) moved = 0; pinch = 0; try { el.setPointerCapture(e.pointerId); } catch {} });
    el.addEventListener('pointermove', e => { const o = P.get(e.pointerId); if (!o) { this.onhover && this.onhover(e.clientX, e.clientY); return; } const dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy); if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) { this.zoom = Math.max(18, Math.min(this.fit() * 1.1, this.zoom * pinch / d)); this.dist = this.zoom; this.user = performance.now() + 5000; } pinch = d; } else if (moved > 8) pan(dx, dy); });
    const up = e => { const had = P.delete(e.pointerId); if (had && e.type === 'pointerup' && moved < 9 && !P.size) this.onclick && this.onclick(e.clientX, e.clientY); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); this.zoom = Math.max(18, Math.min(this.fit() * 1.1, this.zoom * (1 + Math.sign(e.deltaY) * .12))); this.user = performance.now() + 5000; }, { passive: false });
  }

  // ---------- choreography ----------
  /** Walk in a straight line at a steady pace. Legs, sway and footfalls follow the distance covered, so steps never slide. */
  async walk(G, to, { pace = 8.6 } = {}) {
    const a = G.position.clone(), dx = to.x - a.x, dz = to.z - a.z, L = Math.hypot(dx, dz), W = G.uW.value; if (L < .05) { G.position.copy(to); return; }
    const s0 = G.rotation.y, y = Math.atan2(dx, dz), d = Math.atan2(Math.sin(y - s0), Math.cos(y - s0)), rise = Math.abs(to.y - a.y) > .2, edge = to.y > a.y ? 1 - Math.min(.8, 2 / L) : Math.min(.8, 2 / L); G.busy = true; G.walking++; let was = 0;
    this.tw(Math.min(190, L / pace * 600), k => { G.rotation.y = s0 + d * k; });
    await this.tw(L / pace * 1000, (e, k) => {
      const f = Math.floor(W.x / Math.PI); W.x += (k - was) * L * 2.55; was = k; const q = rise ? Math.min(1, Math.max(0, (k - edge) * L / .7 + .5)) : k; G.position.set(lerp(a.x, to.x, k), lerp(a.y, to.y, q), lerp(a.z, to.z, k));
      if (Math.floor(W.x / Math.PI) !== f) { const p = G.position.clone(); p.y += .12; this.puff(p, { n: 2, size: .38, color: '#f0cfa0', up: .7, spread: 1.3, life: .35 }); this.onsound && this.onsound('step'); if (G.aura) this.puff(p, { n: 3, kind: 'spark', color: G.aura.color, size: .38, up: 2, spread: 2.4, life: .4 }); }
    }, 'lin');
    G.walking--; if (G.aura && this.trailCh != null) this.paint.line(a, to, .6, this.trailCh); this.stomp(to); G.busy = G.walking > 0;
  }
  /** Eases the walking pose in and out, on top of the idle pose. */
  gait(G, dt) {
    const w = G.uW.value, b = G.body; if (G.walking) G.walkT = .09; else G.walkT -= dt; w.y += ((G.walkT > 0 ? 1 : 0) - w.y) * Math.min(1, dt * 14);
    if (w.y < .02) { if (G.posed) { G.posed = false; w.y = 0; b.rotation.set(0, 0, 0); b.position.y = .1; G.ring.scale.setScalar(1); } return; }
    G.posed = true; b.rotation.set(.09 * w.y, Math.sin(w.x) * .1 * w.y, Math.sin(w.x) * -.085 * w.y); b.position.y = .1 - .04 * w.y + Math.abs(Math.cos(w.x)) * .13 * w.y; G.ring.scale.set(1 - .5 * w.y, 1 - .8 * w.y, 1 - .5 * w.y);
  }
  async hop(G, to, { h = 1.5, ms = 300, tilt = 0 } = {}) {
    const a = G.position.clone(), dx = to.x - a.x, dz = to.z - a.z; G.busy = true; if (Math.hypot(dx, dz) > .1) { const y = Math.atan2(dx, dz), d = Math.atan2(Math.sin(y - G.rotation.y), Math.cos(y - G.rotation.y)), s = G.rotation.y; this.tw(140, k => { G.rotation.y = s + d * k; }); }
    await this.tw(ms * .22, k => G.body.scale.set(1 + .16 * k, 1 - .22 * k, 1 + .16 * k)); await this.tw(ms, (e, k) => { G.position.lerpVectors(a, to, k); G.position.y += Math.sin(k * Math.PI) * h; const s = Math.sin(k * Math.PI) * .14; G.body.scale.set(1 - s, 1 + s * 1.3, 1 - s); G.body.rotation.x = tilt * Math.sin(k * Math.PI); }, 'lin');
    this.puff(to.clone().add(new V3(0, .15, 0)), { n: 5, size: .55, color: '#f0cfa0', up: .8, spread: 2.6, life: .45 }); this.stomp(to); if (G.aura && this.trailCh != null) { this.paint.line(a, to, .5, this.trailCh); this.puff(to.clone().add(new V3(0, .6, 0)), { n: 4, kind: 'spark', color: G.aura.color, size: .4, up: 2, spread: 3, life: .4 }); } await this.tw(ms * .25, k => { const s = .2 * (1 - k); G.body.scale.set(1 + s, 1 - s, 1 + s); }); G.busy = false;
  }
  /** Light up a tunnel. */
  pulse(id, v) { const h = this.holes.get(id); if (h) h.u.e.value = Math.max(h.u.e.value, v); }
  regroup() { for (const G of this.pawns.values()) if (!G.busy) { const s = this.spot(G.pawn); if (G.position.distanceTo(s) > .05) this.walk(G, s, { pace: 6 }).then(() => this.faceCam(G)); } }
  faceCam(G) { const s = G.rotation.y, d = Math.atan2(Math.sin(-s), Math.cos(-s)); return this.tw(220, k => { G.rotation.y = s + d * k * .75; }); }
  toss(from, to, r, n = 1) { return Promise.all(Array.from({ length: n }, async (_, i) => { const t = this.token(r, .7), a = from.clone(), b = to.clone(); this.S.add(t); await this.wait(i * 70); await this.tw(430, (e, k) => { t.position.lerpVectors(a, b, e); t.position.y += Math.sin(k * Math.PI) * 2.2; t.rotation.y = k * 9; t.scale.setScalar(.7 * (1 - k * .35)); }, 'inOut'); this.S.remove(t); this.puff(b, { n: 3, kind: 'spark', color: '#ffe28a', size: .4, up: 1.5, spread: 2, life: .35 }); })); }
  boom(v, big = 1) { this.shake(.5 * big); this.pop(v, 6 * big); this.ringWave(new V3(v.x, .3, v.z), '#ffd98a', 9 * big, 480, big); this.paint.splat(v.x, v.z, 1.3 * big, 1); this.puff(v, { n: 10 * big, color: ['#ffcf5a', '#ff8a3d', '#ff4f7a'], size: 1.8 * Math.sqrt(big), up: 4, spread: 5, life: .7 }); this.puff(v, { n: 7 * big, color: ['#6b5060', '#4a3544'], size: 2 * Math.sqrt(big), up: 3.4, spread: 3.4, life: 1.2 }); this.puff(v, { n: 8, kind: 'spark', color: '#fff1b0', size: .8, up: 6, spread: 8, life: .5, grav: 9 }); const f = this.sprite('glow', '#ffb04a', 1, 1); f.position.copy(v); this.S.add(f); this.tw(380, k => { f.scale.setScalar(12 * big * k + 1); f.material.opacity = 1 - k; }).then(() => this.S.remove(f)); }
  async beam(from, to, color, w = .35, ms = 420) { const d = to.clone().sub(from), g = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2).translate(0, 0, .5), G = new THREE.Group(); for (const [s, c, o] of [[2.4, color, .35], [1.35, color, .8], [.7, '#ffffff', 1]]) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: C(c).multiplyScalar(1.7), transparent: true, opacity: o, depthWrite: false, fog: false })); m.s = s; G.add(m); } G.position.copy(from); G.lookAt(to); this.S.add(G); await this.tw(ms, (e, k) => { const L = Math.min(1, k * 4), q = w * (k > .6 ? (1 - k) / .4 : 1) * (1 + Math.sin(k * 60) * .15); G.children.forEach(m => m.scale.set(m.s * q, m.s * q, d.length() * L)); }, 'lin'); this.S.remove(G); }
  async aimAt(v) { this.firing = true; const s = this.turret.rotation.y, t = Math.atan2(v.x, v.z), d = Math.atan2(Math.sin(t - s), Math.cos(t - s)); await this.tw(800, k => { this.turret.rotation.y = s + d * k; this.barrel.rotation.x = -.12 + .22 * k; }, 'inOut'); this.aim = t; }
  /** The core spins up: light gathers from all around and runs down the rails. */
  async charge2(ms) { this.firing = true; let a = 0; await this.tw(ms, (e, k) => { this.gun.e = k * k; this.shakeAmt = Math.max(this.shakeAmt, k * .28); if (k - a > .035) { a = k; const q = Math.random() * 6.28, R = 7 + Math.random() * 5, o = this.barrel.localToWorld(new V3(0, 0, .5)), s = this.sprite('glow', k > .6 ? '#eaffb0' : '#8dff3a', 1.5, 1), f = new V3(o.x + Math.cos(q) * R, o.y + (Math.random() - .3) * 5, o.z + Math.sin(q) * R); this.S.add(s); this.tw(340, j => { s.position.lerpVectors(f, o, j); s.scale.setScalar(1.7 * (1 - j * .5)); }, 'in').then(() => this.S.remove(s)); } }, 'lin'); }
  recoil() { this.gun.e = 1.4; this.tw(90, k => { this.barrel.position.z = -1.1 * k; }).then(() => this.tw(900, k => { this.barrel.position.z = -1.1 * (1 - k); this.gun.e = 1.4 * (1 - k); })); }
  /** A little mushroom cloud, lit from inside. */
  mushroom(v) { const p = new V3(v.x, .6, v.z); this.wave(p, 1.2); for (let i = 0; i < 9; i++) this.wait(i * 70).then(() => this.puff(new V3(v.x, 1 + i * .95, v.z), { n: 3, color: i < 4 ? ['#c9e86a', '#8fae4a'] : ['#ffe08a', '#ff8a3d', '#b6ff3a'], size: i < 6 ? 2.1 : 3.6, up: 1.6, spread: i < 6 ? .8 : 3.6, life: 1.5 })); this.wait(600).then(() => { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; this.puff(new V3(v.x + Math.cos(a) * 2.6, 9, v.z + Math.sin(a) * 2.6), { n: 1, color: ['#ffd98a', '#ff9a4a', '#d8f268'][i % 3], size: 3.6, up: 1.1, spread: 1, life: 1.6 }); } }); const g = this.sprite('glow', '#c8ff5a', 4, 1); g.position.set(v.x, 6, v.z); this.S.add(g); this.tw(1500, k => { g.scale.setScalar(6 + 20 * k); g.material.opacity = 1 - k; }).then(() => this.S.remove(g)); this.paint.splat(v.x, v.z, 2.6, 0); }
  async hitBunker(p, n = 1) { const G = this.bunkers.get(p.id); const i = Math.min(2, Math.max(0, 2 - p.hp)), c = G.cells[G.order[i]], v = c.getWorldPosition(new V3()); v.y = 1.3; this.boom(v, 1.5); this.num(new V3(v.x, 4.4, v.z), '-' + n, 'crit'); this.flash(G, 140); this.freeze(90); const x = G.position.x; await this.tw(420, (e, k) => { G.position.x = x + Math.sin(k * 40) * .25 * (1 - k); }); G.position.x = x; this.setHp(G, p.hp); this.puff(v, { n: 8, color: '#c9a58e', size: 1.5, up: 2, spread: 5, life: .9 }); }

  async fx(name, d) {
    const G = d && d.pawn ? this.pawns.get(d.pawn.id) : null, up = (v, y = 1.5) => v.clone().add(new V3(0, y, 0));
    switch (name) {
      case 'turn': { this.clearAuras(); this.mood(0); this.marked = null; const w = d.p.pawns.find(x => x.node !== d.p.home) || d.p.pawns[0]; const a = NODES[d.p.pawns[0].node], b = NODES[d.p.pawns[1].node]; const far = Math.hypot(a.x - b.x, a.z - b.z); far < 24 ? this.focus({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, 30 + far * .6) : this.focus(NODES[w.node], 34); return this.wait(250); }
      case 'step': { this.focus(NODES[d.to], 28); const t = this.spot(d.pawn); const A = NODES[d.from], N = NODES[d.to], rim = (n, v) => { const x = v.x - n.x, z = v.z - n.z, l = Math.hypot(x, z) || 1; return new V3(n.x + x / l * 2.35, n.y, n.z + z / l * 2.35); }; if (A.kind === 'tunnel') await this.hop(G, rim(A, t), { h: 1.6, ms: 300 }); if (N.kind === 'tunnel') { await this.walk(G, rim(N, G.position)); await this.hop(G, t, { h: 1.9, ms: 360 }); this.pulse(d.to, .5); } else { if (N.kind !== 'home') t.y = N.y || .12; await this.walk(G, t); } if (d.last) { this.regroup(); this.faceCam(G); } return; }
      case 'hook': { this.focus(NODES[d.to], 28); const t = this.spot(d.pawn); await this.beam(up(G.position), up(t, .6), '#e0a04a', .07, 260); await this.hop(G, t, { h: 4, ms: 460, tilt: .8 }); this.regroup(); return this.faceCam(G); }
      case 'tunnel': {
        const A = NODES[d.from], B = NODES[d.to], t = this.spot(d.pawn), a = G.position.clone(), lime = ['#b6ff3a', '#eaffb0'], steam = n => this.puff(new V3(n.x, n.y + .3, n.z), { n: 7, kind: 'glow', color: '#8dff3a', size: 3.4, up: 4, spread: 1.6, life: 1.3 }); this.focus(A, 21, true); this.mood(.35); G.busy = true; this.pulse(d.from, 1); this.onsound && this.onsound('tunnel');
        const climb = async (n, y0, y1, ms) => { let last = -1; await this.tw(ms, (e, k) => { const q = k * Math.abs(y1 - y0) / .92, i = Math.floor(q), f = q - i, g = (i + ease.inOut(f)) * .92 / Math.abs(y1 - y0); G.position.set(n.x, lerp(y0, y1, Math.min(1, g)), n.z - .42); G.body.rotation.z = Math.sin(q * Math.PI) * .13; G.body.rotation.x = -.1; G.body.position.x = Math.sin(q * Math.PI) * .12; if (i !== last) { last = i; this.onsound && this.onsound('step'); } }, 'lin'); G.body.rotation.set(0, 0, 0); G.body.position.x = 0; };
        const s0 = G.rotation.y, dy = Math.atan2(Math.sin(Math.PI - s0), Math.cos(Math.PI - s0)); await this.tw(280, k => { G.rotation.y = s0 + dy * k; G.position.lerpVectors(a, new V3(A.x, a.y, A.z - .42), k); });
        await climb(A, a.y, -8, 1150); this.pulse(d.from, 1.7); steam(A); this.puff(new V3(A.x, A.y, A.z), { n: 8, kind: 'dot', color: lime, size: .3, up: 5, spread: 2.5, life: .7 }); G.visible = false; G.position.set(B.x, -8, B.z);
        this.focus(B, 21, true); await this.wait(650); this.pulse(d.to, 1.8); steam(B); await this.wait(260); G.visible = true; await climb(B, -8, t.y, 1150); this.puff(new V3(B.x, B.y + .2, B.z), { n: 10, kind: 'dot', color: lime, size: .3, up: 6, spread: 3, life: .7 }); this.ringWave(new V3(B.x, B.y, B.z), '#b6ff3a', 6, 420, .7);
        this.mood(0); G.position.copy(t); await this.tw(180, k => { const s = .14 * (1 - k); G.body.scale.set(1 + s, 1 - s, 1 + s); }); G.busy = false; this.regroup(); return this.faceCam(G); }
      case 'pickup': { const v = G.position.clone(); this.syncLoot(d.pawn.node); if (d.got.length) { await Promise.all(d.got.slice(0, 6).map((r, i) => this.wait(i * 60).then(() => this.toss(up(v, 1), up(v, 2.2), r)))); } return this.syncPack(G); }
      case 'gain': { if (this.slime) await this.slimeEnd(true, G); await this.toss(up(G.position, 5), up(G.position, 1.5), d.res, d.n); this.syncPack(G); return this.syncLoot(d.pawn.node); }
      case 'lose': { this.syncPack(G); this.puff(up(G.position, 2), { n: 5, color: '#8fa06a', size: .7 }); return this.wait(250); }
      case 'trade': { const s = up(G.position, 1.6), b = this.stalls.reduce((a, q) => Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(a.x - s.x, a.z - s.z) ? q : a), t = new V3(b.x, 2.2, b.z + 1); this.focus({ x: (s.x + b.x) / 2, z: (s.z + b.z) / 2 }, 24); G.rotation.y = Math.atan2(b.x - s.x, b.z - s.z); await this.toss(s, t, 'C'); await this.toss(t, s, d.res); return this.syncPack(G); }
      case 'steal': { const b = this.bunkers.get(d.target.id).position; await this.toss(up(b), up(G.position), d.res); return this.syncPack(G); }
      case 'bank': { const b = up(this.bunkers.get(d.p.id).position, 1); this.syncPack(G); await Promise.all(d.got.map((r, i) => this.wait(i * 110).then(() => this.toss(up(G.position, 1.8), b, r)))); return; }
      case 'trap': { this.syncTrap(d.pawn.node); this.puff(up(G.position, .5), { n: 12, color: ['#d8b98e', '#b08c6a'], size: 1, spread: 4 }); this.shake(.3); G.busy = true; const x = G.position.x; await this.tw(450, (e, k) => { G.position.x = x + Math.sin(k * 50) * .12; }); G.position.x = x; G.busy = false; return; }
      case 'trapSet': this.syncTrap(d.node); this.puff(new V3(NODES[d.node].x, .8, NODES[d.node].z), { n: 5, size: .6 }); return this.wait(250);
      case 'duelStart': this.duel = { a: d.a, d: d.d }; return this.clash(this.pawns.get(d.a.id), this.pawns.get(d.d.id));
      case 'card': return this.power(d.p, d.card);
      case 'dice': if (d.kind === 'mutant' && this.slime) { const h = this.hero(d.rolls[0].p); this.slash(up(this.slime.position, 1.4), '#ffffff', 5); this.flash(this.slime, 120); this.num(up(this.slime.position, 3.4), String(8 + Math.random() * 9 | 0)); const t = this.slime.position.clone(); this.slimeHop(t, 2.4, 360); } return;
      case 'kill': {
        this.focus(NODES[d.at], 16, true); const D = this.duel, w = D && (D.a === d.pawn ? D.d : D.d === d.pawn ? D.a : null); this.duel = null;
        if (w) await this.finisher(this.pawns.get(w.id), G); else if (this.slime) { const t = G.position.clone(); t.y = .1; await this.slimeHop(t, 5, 420); this.shake(.6); } else if (!d.by) this.blast(up(G.position, .8), .9);
        await this.die(G, d.at); if (this.slime) this.slimeEnd(false); for (const q of this.pawns.values()) q.fight = false; this.syncPack(G); this.syncLoot(d.at); this.regroup(); return this.wait(150); }
      case 'respawn': { const t = this.spot(d.pawn), s = PS(d.pawn.n); G.position.copy(t); G.rotation.y = this.restYaw(d.pawn); await this.tw(350, k => { G.scale.setScalar(Math.max(.01, s * k)); }, 'back'); G.busy = false; return this.regroup(); }
      case 'siegeStart': { this.charge = null; this.focus(NODES[d.pawn.node], 25); this.mood(.35); const b = this.bunkers.get(d.target.id).position; this.telegraph(new V3(b.x, .3, b.z), 10, '#ff2f7a', 620); G.rotation.y = Math.atan2(b.x - G.position.x, b.z - G.position.z); return this.wait(300); }
      case 'damage': { const G2 = this.bunkers.get(d.p.id); this.focus(G2.position, 27); if (d.by && !this.firing) { const m = [...this.pawns.values()].find(g => g.pawn.owner === d.by.id && NODES[g.pawn.node].kind === 'gate' && NODES[g.pawn.node].owner === d.p.base); if (m) { const t = G2.position.clone().add(new V3(0, 1.2, 0)); for (let i = 0; i < d.n; i++) { const o = t.clone().add(new V3((i - (d.n - 1) / 2) * 3.4, 0, 0)); const b = this.bomb(up(m.position, 2), o, { big: this.charge === 'bazooka' ? 1.4 : 1 }); if (i === d.n - 1) await b; else await this.wait(170); } } } this.firing = false; this.charge = null; this.duel = null; await this.hitBunker(d.p, d.n); return this.mood(0); }
      case 'miss': { const b = this.bunkers.get(d.target.id).position, m = [...this.pawns.values()].find(g => g.pawn.owner === d.p.id && NODES[g.pawn.node].owner === d.target.base); if (m) await this.bomb(up(m.position, 2), b.clone().add(new V3(b.x ? 0 : 6.4, .2, b.x ? 6.4 : 2.2)), { miss: 1, size: .45 }); this.num(up(b, 4), 'MISS', 'miss'); return this.mood(0); }
      case 'counter': { const b = up(this.bunkers.get(d.p.id).position, 1.9); this.telegraph(G.position, 3.4, '#ff3b3b', 420); await this.wait(420); for (let i = 0; i < 3; i++) { this.beam(b, up(G.position, 1).add(new V3((Math.random() - .5) * .8, 0, 0)), '#ff4f7a', .12, 150); this.pop(up(G.position, 1.2), 3); this.flash(G, 70); this.num(up(G.position, 3), String(4 + i * 3)); this.shake(.25); await this.wait(120); } return; }
      case 'snipe': { this.focus(NODES[d.pawn.node], 30); const o = this.pawns.get(d.p.pawns.reduce((a, w) => { const D = x => Math.hypot(NODES[x.node].x - G.position.x, NODES[x.node].z - G.position.z); return D(w) < D(a) ? w : a; }).id); this.telegraph(G.position, 3.6, '#ff2f5a', 620, 5); await this.wait(620); await this.beam(up(o.position, 1.8), up(G.position, 1.5), '#ff5fae', .12, 200); this.flash(G, 140); this.pop(up(G.position, 1.4), 5); this.num(up(G.position, 3.2), '99', 'crit'); this.freeze(110); this.wave(G.position, .8); return; }
      case 'botShot': { const b = up(this.bunkers.get(d.target.id).position); this.focus(b, 36); return this.beam(up(G.position, 3), b, '#6ff2df', .2, 400); }
      case 'cannon': { const b = this.bunkers.get(d.target.id).position; this.mood(.55); this.focus({ x: b.x * .3, z: b.z * .3 }, 46, true); await this.aimAt(b); await this.charge2(1300); this.focus({ x: b.x / 2, z: b.z / 2 }, 60, true); const m = this.muzzle.getWorldPosition(new V3()); this.recoil(); this.shake(1.3); this.mood(0); this.pop(m, 5); this.ringWave(new V3(0, .9, 0), '#b6ff3a', 14, 620, 1); this.wave(new V3(0, 0, 0), 1); this.beam(m, up(b, 1.2), '#e9ffd0', .28, 820); return this.beam(m, up(b, 1.2), '#7dff3a', .8, 760); }
      case 'orbital': { this.mood(.85); this.focus({ x: 0, z: 0 }, 60, true); this.firing = true; const r0 = this.barrel.rotation.x; await this.tw(1200, k => { this.barrel.rotation.x = r0 + (-1.5 - r0) * k; this.shakeAmt = k * .2; }, 'inOut'); await this.charge2(1700); this.focus({ x: 0, z: 0 }, 84, true); const m = this.muzzle.getWorldPosition(new V3()); this.recoil(); this.shake(1.6); this.wave(new V3(0, 0, 0), 1.3); this.ringWave(new V3(0, .9, 0), '#b6ff3a', 24, 900, 1.6); this.beam(m, up(m, 80), '#f0ffe0', .5, 1100); await this.beam(m, up(m, 80), '#7dff3a', 1.5, 1000); for (const q of this.g.foes(d.p)) { const b = this.bunkers.get(q.id).position; this.focus(b, 46, true); this.beam(new V3(b.x, 70, b.z), new V3(b.x, 0, b.z), '#8dff3a', 2, 900); await this.wait(350); this.boom(up(b, 1), 2.4); this.mushroom(b); this.setHp(this.bunkers.get(q.id), 0); q.pawns.forEach(w => { this.pawns.get(w.id).visible = false; }); await this.wait(900); } this.firing = false; this.mood(0); return; }
      case 'repair': { this.ringWave(this.bunkers.get(d.p.id).position, '#7fffb0', 8, 500, .5); const B = this.bunkers.get(d.p.id); this.focus(B.position, 27); this.puff(up(B.position, 1.5), { n: 10, kind: 'spark', color: ['#9ff3e6', '#fff1b0'], size: .7, up: 4, spread: 5 }); await this.wait(300); this.setHp(B, d.p.hp); return this.wait(300); }
      case 'override': { const b = up(this.bunkers.get(d.p.id).position); this.focus(b, 30); this.mood(.75); for (let i = 0; i < 5; i++) { this.bolt(up(b, 7), b.clone().add(new V3((Math.random() - .5) * 7, -.8, (Math.random() - .5) * 2)), '#7df5ff'); await this.wait(90); } this.mood(0); this.puff(b, { n: 14, kind: 'spark', color: '#6ff2df', size: .8, up: 3, spread: 7 }); return this.wait(600); }
      case 'eliminate': { const B = this.bunkers.get(d.p.id); this.focus(B.position, 30, true); for (let i = 0; i < 4; i++) { this.boom(B.position.clone().add(new V3((Math.random() - .5) * 6, 1 + Math.random(), (Math.random() - .5) * 2)), 1.6); await this.wait(230); } d.p.pawns.forEach(w => { this.pawns.get(w.id).visible = false; }); this.sync(); return this.wait(500); }
      case 'spawn': { const n = NODES[d.node], v = new V3(n.x, n.y + 1, n.z); await this.toss(v.clone().add(new V3(0, 8, 0)), v, d.res); return this.syncLoot(d.node); }
      case 'event': this.focus(NODES[d.pawn.node], 23); return this.eventFx(d.id, G);
      case 'eventPick': if (this.slime && !d.b) this.slimeEnd(false); return;
      case 'endTurn': this.clearAuras(); this.mood(0); this.duel = null; return;
    }
  }
  /** Character portrait for the HUD, drawn from the live model. */
  portraits() {
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setSize(220, 220); const out = {}, cam = new THREE.PerspectiveCamera(26, 1, .1, 50); cam.position.set(.9, 2.35, 6.4); cam.lookAt(0, 1.95, 0);
    const g = this.g; this.g = { P: () => ({ alive: true }), players: [] }; FACTIONS.forEach((f, i) => { const S = new THREE.Scene(); S.add(new THREE.HemisphereLight('#fff0d8', '#6b3f7b', 1.8)); const d = new THREE.DirectionalLight('#ffe0b0', 2.6); d.position.set(-3, 5, 5); S.add(d); const p = this.makePawn({ faction: i }, { n: 0, pack: [], id: 0 }); p.rotation.y = .12; p.ring.visible = false; p.children.forEach(o => { if (o.material === this._bm) o.visible = false; }); S.add(p); R.render(S, cam); out[f.id] = R.domElement.toDataURL(); }); this.g = g; R.dispose(); R.forceContextLoss(); return out;
  }
}

const TK = { toon, ink, solid, Batch, rot, modelMesh, SLOT };
Object.assign(World.prototype, Room(TK), Action(TK), { kit: TK });
