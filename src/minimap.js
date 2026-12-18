// The map at the top of the screen: a live, flat drawing of the whole board. Tap it to look somewhere else.
import * as THREE from 'three';
import { NODES, K, KR } from './board.js';
import { LAKES } from './floor.js';
import { rng } from './paint.js';
import { FACTIONS, RES_NAME } from './data.js';
import { icon } from './icons.js';

const INK = '#1b1016', EXT = 47, RESC = { E: '#4fe0d2', S: '#a9d65c', C: '#ff9a4a' }, $ = s => document.querySelector(s);
const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), v2 = new THREE.Vector2();

export class MiniMap {
  constructor(ui, world) {
    this.ui = ui; this.w = world; this.img = {}; this.base = {};
    const el = $('#mini'), c = this.c = document.createElement('canvas'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Map of the board. Tap to look somewhere else'); c.width = c.height = 420;
    const b = document.createElement('button'); b.innerHTML = icon('zoom'); b.title = 'Open the big map'; b.setAttribute('aria-label', 'Open the big map'); b.onclick = () => this.open(); el.append(c, b);
    let down = false; const go = e => { const r = c.getBoundingClientRect(); this.goto((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
    // on small screens the map is too small to aim at, so a tap opens the big one
    c.onpointerdown = e => { if (c.getBoundingClientRect().width < 130) return; down = true; c.setPointerCapture(e.pointerId); go(e); };
    c.onpointermove = e => down && go(e); c.onpointerup = c.onpointercancel = () => { down = false; }; c.onclick = () => { if (c.getBoundingClientRect().width < 130) this.open(); };
  }
  reset() { this.base = {}; for (const f of FACTIONS) if (!this.img[f.id]) { const i = new Image(); i.src = this.ui.faces[f.id]; this.img[f.id] = i; } }
  goto(u, v, zoom) { const w = this.w; w.focus({ x: (u - .5) * 2 * EXT, z: (v - .5) * 2 * EXT }, zoom || 36, true); w.user = performance.now() + 6000; }
  /** Everything that never moves, drawn once per size. */
  plate(S) {
    const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), k = S / (EXT * 2), X = x => (x + EXT) * k, big = S > 500, lw = big ? 3 : 2.4;
    const q = 8.5 * KR * k, e = 8; g.beginPath(); for (const [x, y] of [[q, e], [S - q, e], [S - e, q], [S - e, S - q], [S - q, S - e], [q, S - e], [e, S - q], [e, q]]) g.lineTo(x, y); g.closePath();
    g.fillStyle = '#b5553a'; g.fill(); g.lineWidth = lw * 4.6; g.lineJoin = 'round'; g.strokeStyle = INK; g.stroke(); g.lineWidth = lw * 1.7; g.strokeStyle = '#d9b048'; g.stroke();
    g.save(); g.clip(); const R0 = rng(7); for (let i = 0; i < 46; i++) { g.fillStyle = ['#c96a42', '#8f3a3c', '#d98a52', '#a1473a'][i % 4]; g.beginPath(); g.ellipse(R0() * S, R0() * S, (4 + R0() * 9) * k, (2 + R0() * 5) * k, R0() * 3, 0, 7); g.fill(); } g.strokeStyle = '#8a3430'; g.lineWidth = 1; for (let i = 0; i < 38; i++) { let x = R0() * S, y = R0() * S; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 3; j++) g.lineTo(x += (R0() - .5) * 8 * k, y += (R0() - .5) * 8 * k); g.stroke(); } for (const [x, z, r] of LAKES) { g.beginPath(); for (let i = 0; i <= 12; i++) { const a = i / 12 * 6.283, q = r * (1 + Math.sin(i * 2.3 + x) * .14) * k; g.lineTo(X(x) + Math.cos(a) * q, X(z) + Math.sin(a) * q); } g.closePath(); g.fillStyle = '#8dee2e'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke(); } g.restore();
    const O = X(0), R = 9.4 * K * k; g.beginPath(); g.arc(O, O, R, 0, 7); g.fillStyle = '#5a6676'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke(); g.strokeStyle = '#ffc72e'; g.lineWidth = lw * 2; g.setLineDash([6, 6]); g.beginPath(); g.arc(O, O, R * .9, 0, 7); g.stroke(); g.setLineDash([]);
    const players = this.ui.g.players, who = b => players.find(p => p.base === b);
    const tile = (n, grow) => {
      g.beginPath();
      if (n.arc) { const { c: o, r, a0, a1 } = n.arc, t = 1.02 * K + grow, d = grow / r - .004; g.arc(X(o[0]), X(o[1]), (r + t) * k, a0 + d, a1 - d, true); g.arc(X(o[0]), X(o[1]), (r - t) * k, a1 - d, a0 + d); g.closePath(); }
      else { const W = (n.w || 78) * K / 54 + grow - .05, H = (n.h || 78) * K / 54 + grow - .05, odd = n.q % 2, w = odd ? H : W, h = odd ? W : H; g.rect(X(n.x - w), X(n.z - h), w * 2 * k, h * 2 * k); }
    };
    const T = NODES.filter(n => n.kind !== 'home' && n.kind !== 'center'); g.fillStyle = INK; for (const n of T) { tile(n, big ? .5 : .75); g.fill(); } g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const n of T) {
      const p = n.kind === 'gate' && who(n.q), u = X(n.x), v = X(n.z); tile(n, 0); g.fillStyle = n.kind === 'event' ? '#7d4a9a' : n.kind === 'tunnel' ? '#8a8f98' : p ? FACTIONS[p.faction].light : n.grove ? '#2fd0cf' : '#f0dcb4'; g.fill();
      if (n.kind === 'event') { g.fillStyle = '#ffd0ee'; g.font = `900 ${3.2 * k}px "Londrina Solid"`; g.fillText('?', u, v + .2 * k); }
      if (n.grove && n.arc) { g.fillStyle = INK; g.font = `900 ${3.6 * k}px "Londrina Solid"`; g.fillText('$', u, v + .2 * k); }
      if (n.kind === 'tunnel') { g.beginPath(); g.arc(u, v, 2 * k, 0, 7); g.fillStyle = INK; g.fill(); g.lineWidth = lw; g.strokeStyle = '#8dff3a'; g.stroke(); g.strokeStyle = '#ffc72e'; g.lineWidth = lw * .8; g.beginPath(); for (const s of [-.6, .6]) { g.moveTo(u + s * k, v - 1.7 * k); g.lineTo(u + s * k, v + 1.7 * k); } for (const s of [-.9, 0, .9]) { g.moveTo(u - .6 * k, v + s * k); g.lineTo(u + .6 * k, v + s * k); } g.stroke(); }
    }
    g.beginPath(); for (let i = 0; i < 8; i++) g.lineTo(O + Math.cos(i * .7854 + .3927) * 6.8 * k, O + Math.sin(i * .7854 + .3927) * 6.8 * k); g.closePath(); g.fillStyle = '#b4bec6'; g.fill(); g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.arc(O, O, 4.2 * k, 0, 7); g.fillStyle = '#ffc72e'; g.fill(); g.stroke(); g.fillStyle = INK; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(O, O); g.arc(O, O, 3.5 * k, i * 2.0944 - 2.094, i * 2.0944 - 1.047); g.fill(); } g.beginPath(); g.arc(O, O, 1.1 * k, 0, 7); g.fillStyle = '#ffc72e'; g.fill(); return c;
  }
  draw(c, t) {
    const g = c.getContext('2d'), S = c.width, big = S > 500, k = S / (EXT * 2), X = x => (x + EXT) * k, G = this.ui.g, w = this.w; g.clearRect(0, 0, S, S); g.drawImage(this.base[S] ||= this.plate(S), 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const dot = (x, y, r, f, l = 2) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = f; g.fill(); if (l) { g.lineWidth = l; g.strokeStyle = INK; g.stroke(); } };
    for (const n of NODES) {
      const L = G.loot[n.id], a = X(n.x), b = X(n.z), r = (big ? 1.05 : 1.25) * k; if (L && L.length === 1) dot(a, b, r, RESC[L[0]], big ? 2 : 1.4); else if (L) L.slice(0, 4).forEach((q, i) => dot(a + Math.cos(i * 1.57) * k * .9, b + Math.sin(i * 1.57) * k * .9, r * .8, RESC[q], 1.4));
      if (G.traps[n.id] != null) { const s = 1.2 * k; g.strokeStyle = '#ff3b4e'; g.lineWidth = big ? 4 : 3; g.beginPath(); g.moveTo(a - s, b - s); g.lineTo(a + s, b + s); g.moveTo(a + s, b - s); g.lineTo(a - s, b + s); g.stroke(); }
    }
    for (const p of G.players) { // bunkers, with a lit window per HP
      const b = w.bunkers.get(p.id).position, x = X(b.x), y = X(b.z), s = 3.4 * k; g.fillStyle = p.alive ? FACTIONS[p.faction].color : '#5a4c66'; g.lineWidth = big ? 3.5 : 3; g.strokeStyle = INK; g.beginPath(); g.moveTo(x - s * 1.25, y + s * .8); g.lineTo(x - s * 1.25, y - s * .1); g.quadraticCurveTo(x - s * 1.1, y - s, x, y - s); g.quadraticCurveTo(x + s * 1.1, y - s, x + s * 1.25, y - s * .1); g.lineTo(x + s * 1.25, y + s * .8); g.closePath(); g.fill(); g.stroke();
      for (let i = 0; i < 3; i++) dot(x + (i - 1) * s * .72, y + s * .22, s * .25, i < p.hp ? '#fff0c4' : INK, 0);
    }
    const pulse = .5 + Math.sin(t * .006) * .5; w.rings.forEach((r, i) => { if (!r.visible) return; const n = NODES[i]; g.beginPath(); g.arc(X(n.x), X(n.z), (2 + pulse * .5) * k * (n.kind === 'tunnel' ? 1.5 : 1), 0, 7); g.lineWidth = big ? 4.5 : 3.6; g.strokeStyle = '#' + r.material.color.getHexString(); g.stroke(); });
    // what the camera sees
    const V = []; for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { ray.setFromCamera(v2.set(a, b), w.cam); if (ray.ray.intersectPlane(ground, hit)) V.push([X(hit.x), X(hit.z)]); }
    if (V.length === 4) { g.save(); g.beginPath(); g.rect(5, 5, S - 10, S - 10); g.clip(); g.beginPath(); V.forEach(p => g.lineTo(...p)); g.closePath(); g.fillStyle = '#fff3c416'; g.fill(); g.lineWidth = big ? 6 : 5.5; g.strokeStyle = '#1b1016aa'; g.stroke(); g.lineWidth = big ? 3 : 2.6; g.strokeStyle = '#fff3c4'; g.stroke(); g.restore(); }
    for (const q of [...w.pawns.values()].filter(q => q.visible).sort((a, b) => (a.pawn.owner === G.cur) - (b.pawn.owner === G.cur))) {
      const f = q.faction, x = X(q.position.x), y = X(q.position.z), me = q.pawn.owner === G.cur, r = (big ? 2.5 : 2.3) * k * (me ? 1.15 : 1), im = this.img[f.id];
      if (me) { g.beginPath(); g.arc(x, y, r + (2 + pulse * 4) * (big ? 1.5 : 1), 0, 7); g.lineWidth = 3; g.strokeStyle = '#ffe28a'; g.stroke(); } dot(x, y, r, f.color, big ? 3 : 2.6);
      if (big && im && im.complete) { g.save(); g.beginPath(); g.arc(x, y, r - 1, 0, 7); g.clip(); g.drawImage(im, x - r * 1.35, y - r * 1.2, r * 2.7, r * 2.7); g.restore(); } else { g.fillStyle = f.id === 'yellow' ? INK : '#fff'; g.font = `900 ${r * 1.45}px "Londrina Solid"`; g.fillText(q.pawn.n + 1, x, y + r * .08); }
      if (big && q.pawn.pack.length) { dot(x + r * .85, y - r * .8, r * .5, '#fff0c4', 2); g.fillStyle = INK; g.font = `900 ${r * .85}px "Londrina Solid"`; g.fillText(q.pawn.pack.length, x + r * .85, y - r * .76); }
    }
  }
  tick() { const n = performance.now(); if (!this.ui.g || !this.w.pawns || this.w.g !== this.ui.g || $('#hud').hidden || n - (this.last || 0) < 66) return; this.last = n; this.draw(this.c, n); if (this.bigC) this.draw(this.bigC, n); }
  open() {
    if (!this.ui.g || $('#layer').children.length) return; const b = document.createElement('div'), c = document.createElement('canvas'), key = document.createElement('div'); b.className = 'bigmap'; key.className = 'key'; c.width = c.height = 1100;
    const L = [...this.ui.g.players.map(p => [FACTIONS[p.faction].color, FACTIONS[p.faction].name, 'q']), ...['E', 'S', 'C'].map(r => [RESC[r], RES_NAME[r]]), ['#7d4a9a', 'World event', 'q'], ['#2fd0cf', 'Trade tile', 'q'], ['#8dff3a', 'Sewer hole']];
    key.innerHTML = L.map(([a, t, q]) => `<span><i class="${q || ''}" style="--c:${a}"></i>${t}</span>`).join('') + '<span>Tap a spot to look there.</span>'; b.append(c, key); this.bigC = c; this.draw(c, performance.now());
    this.ui.modal({ title: 'Map', c: 'wide', body: b, buttons: [{ t: 'Close', v: 1, c: 'gold' }] }).then(() => { this.bigC = null; }); const done = this.ui.closer;
    c.onclick = e => { const r = c.getBoundingClientRect(); this.goto((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, 32); done(); };
  }
}
