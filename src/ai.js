// Computer rivals: score every reachable tile, then act.
import { NODES, BOARD, TRADE, TUNNELS, dist } from './board.js';
import { RES } from './data.js';
import { HPMAX, PACK } from './engine.js';
const K = BOARD.idx, CENTER = K.center;
const VALUE = { sniper: 9, emp: 7, stim: 7, plating: 7, bazooka: 8, shield: 6, jammed: 5, hollow: 5, override: 4, sabotage: 5, grapple: 5, sprint: 4, adrenaline: 3, march: 2, smoke: 3, uturn: 3, trap: 4, false: 4, pack: 5 };
const cnt = (a, r) => a.filter(x => x === r).length;
/** 0-12: how close a vault is to the Orbital Strike. */
export const threat = p => (Math.min(p.goal, p.vault.E) + Math.min(p.goal, p.vault.S)) * 6 / p.goal;
function worth(p, pawn, r) { const have = p.vault[r] + cnt(pawn.pack, r); if (r === 'C') return have < 2 ? 2.2 : have < 7 ? 1.7 : .5; return have < p.goal ? 3 : .7; }

/** A tunnel is worth as much as the best exit it leads to. */
function score(g, p, pawn, node, mood) {
  const v = rate(g, p, pawn, node, mood); return NODES[node].kind === 'tunnel' && !g.ctx.tunneled ? Math.max(v, ...TUNNELS.filter(t => t !== node).map(t => rate(g, p, pawn, t, mood) - .4)) : v;
}
function rate(g, p, pawn, node, mood) {
  const n = NODES[node], d = dist(node), full = pawn.pack.length; let s = 0;
  if (['E', 'S'].every(r => g.total(p, r, pawn) >= g.goal)) return (node === CENTER ? 500 : 0) - d[CENTER] * 12;
  if (n.kind === 'home') s += full * 3.2 + (full >= 4 ? 6 : 0) + (full ? 0 : -4);
  else for (const r of g.loot[node]) if (full < PACK) s += worth(p, pawn, r) * 1.6;
  if (n.kind === 'event') s += 1 - full * .25;
  if (n.grove) s += cnt(pawn.pack, 'C') * 2.4;
  let goal = -20;
  const pull = (t, v, k) => { goal = Math.max(goal, v - d[t] * k); };
  if (full >= 4) pull(p.home, full * 2.2, .7); else if (full) pull(p.home, full * 1.3, .4);
  if (cnt(pawn.pack, 'C') >= 2) for (const t of TRADE) pull(t, cnt(pawn.pack, 'C') * 2, .5);
  if (full < 5) for (const m of NODES) if (g.loot[m.id].length && m.id !== node) pull(m.id, g.loot[m.id].slice(0, PACK - full).reduce((a, r) => a + worth(p, pawn, r), 0), .6);
  for (const q of g.foes(p)) {
    const v = mood.aggro * 7 + (q.hp === 1 ? 3 : 0) + (threat(q) >= 9 ? 5 : 0) + (g.isEmpty(q) ? 2 : 0) - full * 1.1 + (p.hand.includes('emp') ? 1.5 : 0) + (p.hand.includes('bazooka') ? 2.5 : 0);
    for (const k of ['gateL', 'gateR']) { const gt = K[k + q.base]; if (gt === node) s += v * 1.25; pull(gt, v, .5); }
    for (const w of q.pawns) if (w.node === node && n.kind !== 'tunnel') s += (w.pack.length * 1.5 + (threat(q) >= 9 && d[CENTER] < 6 ? 5 : 0)) * .7 - full * 1.6 - .8 + (p.hand.includes('hollow') ? 1.2 : 0);
  }
  if (g.can(p, { E: 1, S: 1, C: 1 }, pawn) && threat(p) < 8) { const v = mood.aggro * 1.5 + Math.max(0, ...g.foes(p).map(q => (q.hp === 1 ? 5 : 0) + (threat(q) >= 10 ? 7 : 0))); if (node === CENTER) s += v; pull(CENTER, v, .5); }
  s += goal;
  const other = p.pawns.find(w => w !== pawn); if (pawn.node === p.home && other.node !== p.home && node !== p.home) s -= 1.6 * (1.4 - mood.aggro) + (p.hp === 1 ? 4 : 0);
  if (full >= 3 && n.kind !== 'home' && n.kind !== 'tunnel') for (const q of g.foes(p)) for (const w of q.pawns) if (w.node !== q.home && d[w.node] <= 4) s -= full * .25;
  return s;
}
function best(g, p, opts, mood) { let b = null; for (const { pawn, dests } of opts) { const base = score(g, p, pawn, pawn.node, mood) * .55; for (const [node] of dests) { const v = score(g, p, pawn, node, mood) - base + g.rng() * .6; if (!b || v > b.v) b = { v, pawn, node }; } } return b; }
const by = (a, f) => [...a].sort((x, y) => f(y) - f(x))[0];

export function makeAI(aggro = .5) {
  const mood = { aggro };
  return async (g, p, q) => {
    const c = g.ctx;
    switch (q.type) {
      case 'turn': {
        const a = q.a, play = (card, args) => p.hand.includes(card) && a.cards[p.hand.indexOf(card)] ? { t: 'card', card, args } : null;
        if (c.ended) return { t: 'end' };
        if (a.orbital) return { t: 'orbital' };
        if (a.repair && p.hp < 2) return { t: 'repair' };
        if (a.trade) { const w = a.trade, e = g.goal - p.vault.E - cnt(w.pack, 'E'), s = g.goal - p.vault.S - cnt(w.pack, 'S'); if ((e > 0 || s > 0) && !(p.vault.C + cnt(w.pack, 'C') <= 1 && p.hp < HPMAX)) return { t: 'trade', get: (e >= s && g.bank.E) || !g.bank.S ? 'E' : 'S' }; }
        if (a.strike) { const t = by(g.foes(p), f => (f.hp === 1 ? 20 : 0) + threat(f) * 1.2 - f.hp); if (t.hp === 1 || threat(p) < 7 || threat(t) >= 10) return { t: 'strike', target: t, baz: p.hand.includes('bazooka') && t.hp > 1 }; }
        if (play('pack')) return play('pack');
        const sn = play('sniper') && by(g.snipeTargets(p), w => w.pack.length + threat(g.P(w.owner)) / 4); if (sn && (sn.pack.length >= 2 || threat(g.P(sn.owner)) >= 10)) return play('sniper', { pawn: sn });
        if (play('sabotage')) return play('sabotage');
        if (a.siege.length) { const s = a.siege[0], t = s.target, boosts = ['bazooka', 'emp'].filter(k => p.hand.includes(k)); if (s.pawn.pack.length <= 3 || t.hp === 1 || boosts.includes('emp') || threat(t) >= 9) return { t: 'siege', target: t, boosts }; }
        if (play('override') && (g.foes(p).some(f => threat(f) >= 8) || g.rng() < .15)) return play('override', { foe: by(g.foes(p).filter(f => !f.off), threat) });
        for (const { pawn, nodes } of a.tunnel) { const t = by(nodes, n => rate(g, p, pawn, n, mood)), gain = rate(g, p, pawn, t, mood) - rate(g, p, pawn, pawn.node, mood); if (gain > (c.moved ? .5 : 1.5)) return { t: 'tunnel', pawn, node: t }; }
        if (a.roll) return { t: 'roll' };
        if (a.dests.length) {
          const b = best(g, p, a.dests, mood);
          if (!c.bonus) for (const k of ['sprint', 'uturn', 'adrenaline']) if (play(k)) {
            if (k === 'adrenaline') { if (!b || b.v < 1) return play(k); continue; }
            const o = { ...g.moveOpts(), uturn: k === 'uturn' || c.uturn }, alt = best(g, p, p.pawns.map(w => ({ pawn: w, dests: g.moves(w, c.roll + (k === 'sprint' ? 2 : 0), o) })), mood);
            if (alt && alt.v > (b ? b.v : -9) + 2.4) return play(k);
          }
          if (b) return { t: 'go', pawn: b.pawn, node: b.node };
        }
        if (c.moved && play('grapple')) { let bb = null; for (const w of p.pawns) { const cur = score(g, p, w, w.node, mood); for (const n of g.hookTargets(w)) { const v = score(g, p, w, n, mood) - cur; if (!bb || v > bb.v) bb = { v, pawn: w, node: n }; } } if (bb && bb.v > 3) return play('grapple', { pawn: bb.pawn, node: bb.node }); }
        if (c.moved && play('trap') && g.rng() < .45) return play('trap');
        return a.repair ? { t: 'repair' } : { t: 'end' };
      }
      case 'react':
        if (q.card === 'false') return q.groups.some(x => x.pawn.pack.length >= 2 || dist(x.pawn.node)[CENTER] <= 4) && g.rng() < .55;
        if (q.card === 'shield' && q.pawn) return q.pawn.pack.length >= 2;
        if (q.card === 'stim') return q.pawn.pack.length >= 1;
        return q.card !== 'hollow' || g.rng() < .8;
      case 'pickCard': return by(q.cards, k => q.keep ? VALUE[k] : -VALUE[k]);
      case 'pickRes': return by(q.from, r => worth(p, p.pawns[0], r) * (q.loss ? -1 : 1));
      case 'pickFoe': return by(q.foes, f => (f.hp === 1 ? 20 : 0) + threat(f) - f.hp);
      case 'pickPawn': return by(q.pawns, w => w.pack.length);
      case 'pickNode': return by(q.groups.flatMap(({ pawn, nodes }) => nodes.map(node => ({ pawn, node, v: (q.push ? dist(node)[pawn.pack.length ? g.P(pawn.owner).home : CENTER] + (g.traps[node] != null ? 20 : 0) : score(g, p, pawn, node, mood)) + g.rng() }))), x => x.v);
      case 'choose': return p.vault.E < 4 ? 1 : 0;
      case 'loot': return [...q.pool].sort((a, b) => worth(p, q.pawn, b) - worth(p, q.pawn, a)).slice(0, PACK);
      case 'event': {
        const l = q.pawn.pack.length, b = { acid: l + p.hand.length * .5 > 4 ? 0 : 1, solar: p.hand.length <= 2 ? 1 : 0, trader: l >= 2 ? 0 : 1, bot: 1, mutant: l >= 3 ? 0 : 1, cache: l === 0 ? 1 : 0, convoy: l > 4 ? 1 : 0 }[q.id];
        return q.ok[b] ? b : 1 - b;
      }
    }
  };
}
