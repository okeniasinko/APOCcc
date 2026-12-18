// Board topology: same network as the printed board (4 bunkers, 4 tunnels, 4 two-tile trading posts, 1 cannon), made perfectly symmetric.
const D = Math.PI / 180;
/** K: how much roomier the diorama is than the printed board. KR: how far out the room's walls sit. */
export const K = 1.8, KR = 1.62;
export const SCALE = K / 27;
function rot(x, y, q) { for (let i = 0; i < q; i++) [x, y] = [-y, x]; return [x, y]; }
export function buildBoard() {
  const nodes = [], idx = {};
  const add = (key, x, y, o) => { idx[key] = nodes.length; nodes.push({ id: nodes.length, key, x: x * SCALE, z: y * SCALE, links: [], ...o }); };
  const link = (a, b) => { const A = idx[a], B = idx[b]; if (A == null || B == null) throw Error(a + '-' + b); if (!nodes[A].links.includes(B)) { nodes[A].links.push(B); nodes[B].links.push(A); } };
  const C = 605, R = 590, A0 = 164.8, SP = 59.6, N = 11;
  const arcRes = ['C', null, 'E', 'S', 'C', 'event', 'C', 'S', 'grove', null, 'E'];
  add('center', 0, 0, { kind: 'center' });
  for (let q = 0; q < 4; q++) {
    const at = (k, x, y, o) => { const [a, b] = rot(x, y, q); add(k + q, a, b, { q, rot: q * 90, w: 54, h: 54, ...o }); };
    at('home', 0, -566, { kind: 'home', owner: q });
    at('gateL', -30, -480, { kind: 'gate', owner: q, w: 58, h: 62 });
    at('gateR', 30, -480, { kind: 'gate', owner: q, w: 58, h: 62 });
    for (let i = 0; i < N; i++) {
      const a = (A0 - SP * (i + .5) / N) * D, r = arcRes[i];
      at('arc' + i + '_', C + R * Math.cos(a), -C + R * Math.sin(a), { kind: r === 'event' ? 'event' : 'path', res: 'ESC'.includes(r || '-') ? r : null, grove: r === 'grove',
        arc: { c: rot(C, -C, q).map(v => v * SCALE), r: R * SCALE, a0: (A0 - SP * i / N) * D + q * Math.PI / 2, a1: (A0 - SP * (i + 1) / N) * D + q * Math.PI / 2 } });
    }
    const arm = ['event', null, 'event', 'E'];
    for (let i = 0; i < 4; i++) at('arm' + i + '_', 0, -296 + i * 54, { kind: arm[i] === 'event' ? 'event' : 'path', res: arm[i] === 'E' ? 'E' : null, w: 54, h: 52 });
    at('conA', 45, -302, { kind: 'path', w: 34, h: 50, grove: false });
    at('conB', -45, -302, { kind: 'path', w: 34, h: 50, grove: true });
    const spur = ['C', 'S', 'event'];
    for (let i = 0; i < 3; i++) at('spur' + i + '_', 146 + i * 58, -316, { kind: spur[i] === 'event' ? 'event' : 'path', res: spur[i] === 'event' ? null : spur[i], w: 56, h: 54 });
    at('tunnel', 334, -316, { kind: 'tunnel' });
  }
  for (let q = 0; q < 4; q++) {
    const n = (q + 1) % 4, p = (q + 3) % 4;
    link('home' + q, 'gateL' + q); link('home' + q, 'gateR' + q); link('gateL' + q, 'gateR' + q);
    link('gateR' + q, 'arc0_' + q);
    for (let i = 0; i < N - 1; i++) link(`arc${i}_${q}`, `arc${i + 1}_${q}`);
    link('arc10_' + q, 'gateL' + n);
    link('arc2_' + q, 'conA' + q); link('conA' + q, 'arm0_' + q);
    link('arc8_' + p, 'conB' + q); link('conB' + q, 'arm0_' + q);
    for (let i = 0; i < 3; i++) link(`arm${i}_${q}`, `arm${i + 1}_${q}`);
    link('arm3_' + q, 'center');
    link('arc2_' + q, 'spur0_' + q); link('spur0_' + q, 'spur1_' + q); link('spur1_' + q, 'spur2_' + q); link('spur2_' + q, 'tunnel' + q);
  }
  return { nodes, idx };
}
export const BOARD = buildBoard();
export const NODES = BOARD.nodes;
/** `grove` marks the turquoise tiles, where scavengers trade. */
export const TRADE = NODES.filter(n => n.grove).map(n => n.id), TUNNELS = NODES.filter(n => n.kind === 'tunnel').map(n => n.id);
const cache = new Map();
/** BFS distance map from a node. Enemy homes are not walk-through. */
export function dist(from) {
  if (cache.has(from)) return cache.get(from);
  const d = Array(NODES.length).fill(99); d[from] = 0; const q = [from];
  while (q.length) { const a = q.shift(); for (const b of NODES[a].links) if (d[b] === 99) { if (NODES[a].kind === 'home' && a !== from) continue; d[b] = d[a] + 1; q.push(b); } }
  cache.set(from, d); return d;
}
