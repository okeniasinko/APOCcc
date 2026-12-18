// Rules engine. No graphics here: it talks to `agents` (human UI or AI) for decisions and `fx` for presentation.
import { RES, CAP, ACTIONS, EVENTS, FACTIONS } from './data.js';
import { NODES, BOARD, TUNNELS, dist } from './board.js';

const K = BOARD.idx;
export const HAND = 4, PACK = 6, HPMAX = 3, WIN = 6;
export class GameOver extends Error {}

export class Game {
  constructor({ seats, fx, agents, rng = Math.random, win = WIN }) {
    this.rng = rng; this.fx = fx; this.agents = agents; this.round = 1; this.log = [];
    this.loot = NODES.map(n => n.res ? [n.res] : []);
    this.bank = { E: CAP.E - 12, S: CAP.S - 12, C: CAP.C - 16 };
    this.traps = {};
    this.deck = this.shuffle(Object.entries(ACTIONS).flatMap(([k, c]) => Array(c.n).fill(k))); this.discard = [];
    this.events = this.shuffle(Object.entries(EVENTS).flatMap(([k, c]) => Array(c.n).fill(k))); this.evDiscard = [];
    this.players = seats.map((s, i) => {
      const f = FACTIONS[s.faction], home = K['home' + s.base];
      return { id: i, faction: s.faction, name: f.short, base: s.base, home, ctrl: s.ctrl, hp: HPMAX, alive: true, goal: win, vault: { E: 0, S: 0, C: 0 }, hand: [], skip: false, off: 0, kills: 0,
        pawns: [0, 1].map(n => ({ id: i * 2 + n, n, owner: i, node: home, prev: null, trail: [], pack: [] })) };
    });
    this.goal = win; this.cur = 0; this.winner = null; this.halt = false; this.ctx = {};
  }
  d6() { return 1 + Math.floor(this.rng() * 6); }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  get me() { return this.players[this.cur]; }
  P(i) { return this.players[i]; }
  foes(p) { return this.players.filter(q => q.alive && q.id !== p.id); }
  pawnsAt(node, not = -1) { return this.players.filter(p => p.alive && p.id !== not).flatMap(p => p.pawns).filter(w => w.node === node); }
  isEmpty(p) { return !p.pawns.some(w => w.node === p.home); }
  ownerOfGate(node) { const n = NODES[node]; return n.kind === 'gate' ? this.players.find(p => p.base === n.owner && p.alive) : null; }
  has(p, card) { return p.hand.includes(card); }
  say(text, p, tone) { const e = { text, p: p ? p.id : null, tone }; this.log.push(e); this.fx('log', e); }
  async f(name, data) { if (this.halt) throw new GameOver(); await this.fx(name, data); if (this.halt) throw new GameOver(); }
  async ask(p, req) { if (this.halt) throw new GameOver(); const r = await this.agents[p.id](this, p, req); if (this.halt) throw new GameOver(); return r; }

  // ---------- cards & tokens ----------
  drawOne() {
    if (!this.deck.length) { this.deck = this.shuffle(this.discard); this.discard = []; }
    return this.deck.pop();
  }
  async draw(p, n, why) {
    const got = []; for (let i = 0; i < n; i++) { const c = this.drawOne(); if (c) { p.hand.push(c); got.push(c); } }
    if (got.length) await this.f('draw', { p, cards: got, why }); return got;
  }
  use(p, card) { const i = p.hand.indexOf(card); if (i < 0) return false; p.hand.splice(i, 1); this.discard.push(card); return true; }
  async play(p, card) { if (!this.use(p, card)) return false; const c = ACTIONS[card]; this.say(`plays ${c.t}${c.s ? ' ' + c.s : ''}`, p, 'card'); await this.f('card', { p, card }); return true; }
  async dropCards(p, n, why) {
    for (let i = 0; i < n && p.hand.length; i++) {
      const c = await this.ask(p, { type: 'pickCard', cards: [...p.hand], title: why || 'Choose a card to discard' });
      this.use(p, p.hand.includes(c) ? c : p.hand[0]); await this.f('hand', { p });
    }
  }
  fromBank(r) { if (this.bank[r] <= 0) return false; this.bank[r]--; return true; }
  total(p, r, pawn) { return p.vault[r] + (pawn ? pawn.pack.filter(x => x === r).length : 0); }
  /** Pay resources: pack first, then vault. */
  pay(p, cost, pawn) {
    for (const r of RES) for (let i = 0; i < (cost[r] || 0); i++) {
      const k = pawn ? pawn.pack.indexOf(r) : -1;
      if (k >= 0) pawn.pack.splice(k, 1); else p.vault[r]--;
      this.bank[r]++;
    }
  }
  can(p, cost, pawn) { return RES.every(r => this.total(p, r, pawn) >= (cost[r] || 0)); }
  async gain(p, pawn, r, n) {
    let got = 0;
    for (let i = 0; i < n; i++) { if (!this.fromBank(r)) break; got++; if (pawn.pack.length < PACK) pawn.pack.push(r); else this.loot[pawn.node].push(r); }
    if (got) await this.f('gain', { p, pawn, res: r, n: got });
  }
  loseRes(pawn, r) { const i = Math.max(0, pawn.pack.indexOf(r)); const x = pawn.pack.splice(i, 1)[0]; if (x) this.bank[x]++; return x; }

  // ---------- movement ----------
  /** All landing spots for a pawn. Returns Map node -> path. Gates, trade tiles, tunnels, the cannon and home may be entered without an exact roll. */
  moves(pawn, steps, { flex = 0, uturn = false, smoke = false, noPvp = false } = {}) {
    const out = new Map(), me = pawn.owner, max = steps + flex;
    const special = n => n.grove || n.kind === 'tunnel' || n.kind === 'center' || n.kind === 'gate' || n.kind === 'home';
    const enemy = id => this.pawnsAt(id, me).length > 0 && NODES[id].kind !== 'tunnel';
    const walk = startPrev => {
      const seen = new Set(); let fr = [{ at: pawn.node, prev: startPrev, path: [pawn.node] }];
      for (let s = 1; s <= max && fr.length; s++) {
        const nx = [];
        for (const c of fr) for (const b of NODES[c.at].links) {
          const n = NODES[b], key = b + ',' + c.at;
          if (b === c.prev || (n.kind === 'home' && b !== this.P(me).home) || c.path.includes(b)) continue;
          const path = [...c.path, b], foe = enemy(b), sk = key + ',' + s; if (seen.has(sk)) continue; seen.add(sk);
          if (foe && noPvp && !smoke) continue;
          if ((s >= steps || special(n) || foe) && !(foe && noPvp) && !out.has(b)) out.set(b, path);
          if (n.kind === 'home' || n.kind === 'tunnel' || n.kind === 'center' || (foe && !smoke)) continue;
          nx.push({ at: b, prev: c.at, path });
        }
        fr = nx;
      }
    };
    const free = ['home', 'tunnel', 'center'].includes(NODES[pawn.node].kind);
    walk(uturn || free ? null : pawn.prev);
    if (!out.size) walk(null);
    return out;
  }
  async walk(pawn, path) {
    for (let i = 1; i < path.length; i++) {
      pawn.prev = path[i - 1]; pawn.trail.push(path[i - 1]); if (pawn.trail.length > 8) pawn.trail.shift(); pawn.node = path[i];
      await this.f('step', { pawn, from: path[i - 1], to: path[i], last: i === path.length - 1 });
      if (await this.springTrap(pawn)) break;
    }
    await this.land(pawn);
  }
  /** Hop into one tunnel and climb out of another. Free, once per turn, before or after moving. */
  async tunnel(pawn, to) {
    const p = this.P(pawn.owner), from = pawn.node; this.ctx.tunneled = true; pawn.node = to; pawn.prev = null; pawn.trail = []; this.say('climbs through the sewer', p); await this.f('tunnel', { p, pawn, from, to }); await this.pickup(pawn);
  }
  async springTrap(pawn) {
    const t = this.traps[pawn.node]; if (t == null || t === pawn.owner) return false;
    delete this.traps[pawn.node]; this.ctx.ended = true; this.say('is caught in a booby trap', this.P(pawn.owner), 'bad'); await this.f('trap', { pawn }); return true;
  }
  async land(pawn, { quiet = false } = {}) {
    const p = this.P(pawn.owner), n = NODES[pawn.node];
    if (n.kind === 'home') {
      if (pawn.pack.length) { const k = pawn.pack.length; for (const r of pawn.pack) p.vault[r]++; const got = pawn.pack; pawn.pack = []; this.say(`banks ${k} token${k > 1 ? 's' : ''} in the vault`, p, 'good'); await this.f('bank', { p, pawn, got }); }
      pawn.prev = null; pawn.trail = []; return;
    }
    if (n.kind !== 'tunnel') {
      const foe = this.pawnsAt(pawn.node, p.id)[0];
      if (foe && !(await this.duel(pawn, foe))) return;
    }
    await this.pickup(pawn);
    if (n.kind === 'event' && !quiet && !this.ctx.ended) await this.event(pawn);
  }
  async pickup(pawn) {
    const p = this.P(pawn.owner), g = this.loot[pawn.node]; if (!g.length) return;
    if (pawn.pack.length + g.length <= PACK) { const got = g.splice(0); pawn.pack.push(...got); this.say(`picks up ${got.length > 1 ? got.length + ' tokens' : { E: 'an Energy Cell', S: 'Supplies', C: 'Scrap' }[got[0]]}`, p); await this.f('pickup', { p, pawn, got }); }
    else await this.swap(pawn);
  }
  /** Full pack: swap or drop. */
  async swap(pawn) {
    const p = this.P(pawn.owner), pool = [...pawn.pack, ...this.loot[pawn.node]];
    const keep = await this.ask(p, { type: 'loot', pawn, pool });
    const rest = [...pool], k = []; for (const r of (keep || pawn.pack).slice(0, PACK)) { const i = rest.indexOf(r); if (i >= 0) { rest.splice(i, 1); k.push(r); } }
    pawn.pack = k; this.loot[pawn.node] = rest; await this.f('pickup', { p, pawn, got: [] });
  }

  // ---------- combat ----------
  async duel(a, d) {
    const A = this.P(a.owner), B = this.P(d.owner); this.say(`ambushes ${B.name}`, A, 'bad'); await this.f('duelStart', { a, d });
    let am = 0, dm = 0, x, y;
    if (this.has(A, 'hollow') && await this.ask(A, { type: 'react', card: 'hollow', text: `You are fighting ${B.name}. Load Hollow Points for +1?` })) { await this.play(A, 'hollow'); am = 1; }
    if (this.has(B, 'hollow') && await this.ask(B, { type: 'react', card: 'hollow', text: `${A.name} attacks your scavenger. Load Hollow Points for +1?` })) { await this.play(B, 'hollow'); dm = 1; }
    const show = () => this.f('dice', { kind: 'duel', rolls: [{ p: A, v: x, mod: am }, { p: B, v: y, mod: dm }] });
    do {
      x = this.d6(); y = this.d6(); await show();
      if (x + am > y + dm && this.has(B, 'jammed') && await this.ask(B, { type: 'react', card: 'jammed', text: `${A.name} rolled ${x + am} against your ${y + dm}. Jam their weapon and force a reroll?` })) { await this.play(B, 'jammed'); x = this.d6(); await show(); }
    } while (x + am === y + dm);
    const aw = x + am > y + dm, L = aw ? d : a, W = aw ? A : B;
    if (await this.hit(L, `${W.name} wins the duel`, W)) return aw;
    // loser was saved: the attacker falls back a step
    const back = a.trail[a.trail.length - 1];
    if (back != null && a.node === d.node && !(NODES[back].kind === 'home' && back !== A.home)) { const from = a.node; a.node = back; a.prev = NODES[back].kind === 'home' ? null : from; await this.f('step', { pawn: a, from, to: back, last: true }); }
    return false;
  }
  /** A scavenger would die. Returns true if it did. */
  async hit(pawn, why, by) {
    const p = this.P(pawn.owner), k = pawn.pack.length;
    for (const c of ['stim', 'shield']) if (this.has(p, c) && await this.ask(p, { type: 'react', card: c, text: `${why}. Your scavenger is about to die carrying ${k} token${k === 1 ? '' : 's'}. Save them?`, pawn })) {
      await this.play(p, c); this.say('survives', p, 'good'); return false;
    }
    await this.kill(pawn, by); return true;
  }
  async kill(pawn, by) {
    const p = this.P(pawn.owner), at = pawn.node, drop = pawn.pack.splice(0);
    if (by && by.id !== p.id) by.kills++;
    this.loot[at].push(...drop);
    this.say(drop.length ? `goes down and spills ${drop.length} token${drop.length > 1 ? 's' : ''}` : 'goes down', p, 'bad');
    await this.f('kill', { p, pawn, at, drop, by }); pawn.node = p.home; pawn.prev = null; pawn.trail = []; await this.f('respawn', { p, pawn });
  }
  async siege(pawn, target, boosts = []) {
    const p = this.P(pawn.owner); this.ctx.acted = true; this.say(`lays siege to ${target.name}`, p, 'bad'); await this.f('siegeStart', { p, pawn, target });
    const baz = boosts.includes('bazooka') && await this.play(p, 'bazooka'), emp = boosts.includes('emp') && await this.play(p, 'emp');
    const a = this.d6(), mute = emp || target.off > 0, d = mute ? 0 : this.d6(), empty = this.isEmpty(target);
    await this.f('dice', { kind: 'siege', rolls: [{ p, v: a, need: 4 }, ...(mute ? [] : [{ p: target, v: d, need: 4 }])], mute });
    let dmg = (a >= 4 ? 1 + (empty ? 1 : 0) : 0) + (baz ? 1 : 0);
    if (dmg) dmg = await this.block(target, dmg, p.name);
    if (dmg) await this.damage(target, dmg, p); else await this.f('miss', { p, target });
    if (d >= 4) { await this.f('counter', { p: target, pawn }); await this.hit(pawn, `${target.name} returns fire`, target); }
  }
  async block(t, dmg, who) {
    if (t.off > 0) return dmg;
    for (const c of ['plating', 'shield']) while (dmg > 0 && this.has(t, c) && await this.ask(t, { type: 'react', card: c, text: `${who} is about to deal ${dmg} damage to your bunker (${t.hp} HP left). Block 1 damage?` })) { await this.play(t, c); dmg--; }
    return dmg;
  }
  async damage(t, n, by) {
    t.hp = Math.max(0, t.hp - n); this.say(`loses ${n} bunker HP`, t, 'bad'); await this.f('damage', { p: t, n, by });
    if (t.hp <= 0) await this.eliminate(t, by);
  }
  async eliminate(t, by) {
    t.alive = false; const gate = K['gateL' + t.base];
    for (const w of t.pawns) { this.loot[w.node === t.home ? gate : w.node].push(...w.pack); w.pack = []; }
    for (const r of RES) { for (let i = 0; i < t.vault[r]; i++) this.loot[gate].push(r); t.vault[r] = 0; }
    this.discard.push(...t.hand.splice(0)); this.say('has fallen. The vault bursts open', t, 'bad'); await this.f('eliminate', { p: t, by });
    const left = this.players.filter(p => p.alive); if (left.length === 1) await this.win(left[0], 'attrition');
  }
  async win(p, how) { this.winner = p; this.how = how; await this.f('win', { p, how }); throw new GameOver(); }

  // ---------- events ----------
  async event(pawn) {
    if (!this.events.length) { this.events = this.shuffle(this.evDiscard); this.evDiscard = []; }
    const id = this.events.pop(); this.evDiscard.push(id); const p = this.P(pawn.owner), hasE = this.total(p, 'E', pawn) > 0;
    const ok = { acid: [1, 1], solar: [1, 1], trader: [pawn.pack.length, 1], bot: [1, hasE], mutant: [1, 1], cache: [hasE, 1], convoy: [1, 1] }[id].map(Boolean);
    await this.f('event', { p, pawn, id });
    const pick = await this.ask(p, { type: 'event', id, ok, pawn }), b = ok[pick ? 1 : 0] ? !!pick : !pick;
    this.say(`${EVENTS[id].t} ${EVENTS[id].s}: ${EVENTS[id][b ? 'b' : 'a'][0]}`, p); await this.f('eventPick', { p, id, b });
    const roll = async need => { const v = this.d6(); await this.f('dice', { kind: 'event', rolls: [{ p, v, need }] }); return v; };
    const burn = async (title, why) => { if (!pawn.pack.length) return; const r = await this.ask(p, { type: 'pickRes', from: [...new Set(pawn.pack)], title, loss: true }); const x = this.loseRes(pawn, r); await this.f('lose', { p, pawn, res: x, why }); };
    const payE = async () => { this.pay(p, { E: 1 }, pawn); await this.f('lose', { p, pawn, res: 'E' }); };
    if (id === 'acid') {
      if (!b) p.skip = true; else { await this.dropCards(p, 1, 'Acid burns a card. Choose one to lose'); await burn('Acid burns a token. Choose one to lose'); }
    } else if (id === 'solar') {
      if (!b) {
        const e = pawn.pack.includes('E');
        if (e && (!p.hand.length || await this.ask(p, { type: 'choose', title: 'Ground the flare', options: ['Discard 1 Energy', 'Discard 1 card'], tag: 'solar' }) === 0)) { this.loseRes(pawn, 'E'); await this.f('lose', { p, pawn, res: 'E' }); } else await this.dropCards(p, 1);
      } else if (await roll(5) >= 5) await this.gain(p, pawn, 'E', 2); else { this.discard.push(...p.hand.splice(0)); await this.f('hand', { p, burned: true }); }
    } else if (id === 'trader') {
      if (!b) { await burn('Trade which token for a card?'); await this.draw(p, 1); }
      else if (await roll(4) >= 4) { const r = await this.ask(p, { type: 'pickRes', from: RES.filter(r => this.bank[r] > 0), title: 'Grab 2 of which resource?' }); await this.gain(p, pawn, r, 2); } else await this.hit(pawn, 'The traders shoot back');
    } else if (id === 'bot') {
      if (!b) { if (await roll(4) >= 4) await this.gain(p, pawn, 'C', 2); else await this.dropCards(p, 1, 'The bot lashes out. Choose a card to lose'); }
      else {
        await payE(); const foes = this.foes(p); let t = foes.length > 1 ? await this.ask(p, { type: 'pickFoe', foes, title: 'Aim the War Bot at' }) : foes[0]; if (!foes.includes(t)) t = foes[0];
        await this.f('botShot', { p, target: t, pawn }); const d = await this.block(t, 1, 'The War Bot'); if (d) await this.damage(t, d, p);
      }
    } else if (id === 'mutant') {
      if (!b) {
        for (let i = 0; i < 3; i++) { const to = pawn.trail.pop(); if (to == null || (NODES[to].kind === 'home' && to !== p.home)) break; const from = pawn.node; pawn.prev = from; pawn.node = to; await this.f('step', { pawn, from, to, last: i === 2 }); if (to === p.home) break; }
        await this.land(pawn, { quiet: true });
      } else {
        const foes = this.foes(p), r = foes[Math.floor(this.rng() * foes.length)]; let m = 0, x, y;
        if (this.has(p, 'hollow') && await this.ask(p, { type: 'react', card: 'hollow', text: 'You are fighting the mutant. Load Hollow Points for +1?' })) { await this.play(p, 'hollow'); m = 1; }
        do { x = this.d6(); y = this.d6(); await this.f('dice', { kind: 'mutant', rolls: [{ p, v: x, mod: m }, { p: r, v: y, as: 'Mutant' }] }); } while (x + m === y);
        if (x + m > y) await this.gain(p, pawn, 'C', 2); else await this.hit(pawn, 'The mutant tears into you');
      }
    } else if (id === 'cache') {
      if (!b) { await payE(); await this.draw(p, 2); } else if (await roll(5) >= 5) await this.draw(p, 2); else await this.hit(pawn, 'The cache explodes');
    } else if (!b) await this.gain(p, pawn, 'C', 1); else await this.draw(p, 1);
  }

  // ---------- turn ----------
  playable(p, card) {
    const c = this.ctx, w = ACTIONS[card].when;
    if (c.ended) return false;
    if (w === 'pre') { if (c.moved || p.skip) return false; if (card === 'march') return p.pawns.some(x => x.pack.includes('S')); return !(card === 'smoke' && c.smoke); }
    if (w === 'rolled') return c.roll > 0 && !c.moved && !c.uturn;
    if (card === 'grapple') return !p.skip && p.pawns.some(x => this.hookTargets(x).length);
    if (card === 'sniper') return this.snipeTargets(p).length > 0;
    if (card === 'trap') return this.trapSpots(p).length > 0;
    if (card === 'sabotage') return !!this.robbers(p).length;
    if (card === 'pack') return true;
    if (card === 'override') return this.foes(p).some(q => !q.off);
    return false;
  }
  trapSpots(p) { return p.pawns.filter(x => !['home', 'tunnel', 'center'].includes(NODES[x.node].kind) && this.traps[x.node] == null); }
  robbers(p) { return p.pawns.filter(x => { const t = this.ownerOfGate(x.node); return t && t !== p && x.pack.length < PACK && RES.some(r => t.vault[r] > 0); }); }
  hookTargets(pawn) {
    const out = new Set(), home = this.P(pawn.owner).home;
    for (const a of NODES[pawn.node].links) { if (NODES[a].kind === 'home') continue; for (const b of NODES[a].links) if (b !== pawn.node && !(NODES[b].kind === 'home' && b !== home)) out.add(b); }
    return [...out];
  }
  snipeTargets(p) { const r = []; for (const q of this.foes(p)) for (const w of q.pawns) if (w.node !== q.home && p.pawns.some(m => dist(m.node)[w.node] <= 4)) r.push(w); return r; }
  moveOpts() { const c = this.ctx; return { flex: c.flex, uturn: c.uturn, smoke: c.smoke, noPvp: c.noPvp }; }
  allMoves() { const c = this.ctx; if (!c.roll || c.moved) return []; return this.me.pawns.map(w => ({ pawn: w, dests: this.moves(w, c.roll + c.bonus, this.moveOpts()) })); }
  /** Everything the current player may do right now. */
  actions() {
    const p = this.me, c = this.ctx, o = { roll: false, dests: [], cards: p.hand.map(k => this.playable(p, k)), siege: [], tunnel: [], trade: null, cannon: null, strike: null, orbital: null, repair: false, end: false, loot: [] };
    if (c.ended) { o.end = true; return o; }
    o.roll = !c.roll && !c.moved && !p.skip; o.dests = this.allMoves(); o.end = c.moved || p.skip || (c.roll > 0 && !o.dests.some(d => d.dests.size));
    for (const w of p.pawns) {
      const t = this.ownerOfGate(w.node), kind = NODES[w.node].kind;
      if (t && t !== p && !c.acted && !c.noPvp && (c.moved || p.skip)) o.siege.push({ pawn: w, target: t });
      if (kind === 'tunnel' && !c.tunneled && !p.skip) o.tunnel.push({ pawn: w, nodes: TUNNELS.filter(t => t !== w.node) });
      if (NODES[w.node].grove && !c.noPvp && w.pack.includes('C') && (this.bank.E || this.bank.S)) o.trade = w;
      if (kind === 'center') { o.cannon = w; if (!c.acted && this.can(p, { E: 1, S: 1, C: 1 }, w)) o.strike = w; if (this.can(p, { E: this.goal, S: this.goal }, w)) o.orbital = w; }
      if (this.loot[w.node].length && kind !== 'home') o.loot.push(w);
    }
    if (!c.acted && p.hp < HPMAX && !this.isEmpty(p) && !p.off && this.can(p, { E: 1, S: 1, C: 1 })) o.repair = true;
    return o;
  }
  async doCard(p, card, args = {}) {
    const c = this.ctx;
    if (card === 'grapple') {
      let { pawn, node } = args; const groups = p.pawns.map(w => ({ pawn: w, nodes: this.hookTargets(w) })).filter(x => x.nodes.length);
      if (node == null) { const r = await this.ask(p, { type: 'pickNode', groups, title: 'Hook onto which tile?', cancel: true }); if (!r) return; ({ pawn, node } = r); }
      await this.play(p, card); const from = pawn.node; pawn.prev = NODES[from].links.find(a => NODES[a].links.includes(node)); pawn.trail.push(from); pawn.node = node; await this.f('hook', { pawn, from, to: node });
      await this.springTrap(pawn); return this.land(pawn);
    }
    if (card === 'sniper') {
      const w = args.pawn || await this.ask(p, { type: 'pickPawn', pawns: this.snipeTargets(p), title: 'Choose a target', cancel: true }); if (!w) return;
      await this.play(p, card); await this.f('snipe', { p, pawn: w }); const q = this.P(w.owner);
      if (this.has(q, 'stim') && await this.ask(q, { type: 'react', card: 'stim', text: `${p.name} has you in a sniper scope. Save your scavenger?`, pawn: w })) return this.play(q, 'stim');
      return this.kill(w, p);
    }
    if (card === 'override') { const fs = this.foes(p).filter(q => !q.off); const t = args.foe || (fs.length > 1 ? await this.ask(p, { type: 'pickFoe', foes: fs, title: 'Override which bunker?', cancel: true }) : fs[0]); if (!t) return; await this.play(p, card); t.off = 1; this.say('bunker systems go dark', t, 'bad'); return this.f('override', { p: t }); }
    if (card === 'sabotage') {
      const w = this.robbers(p)[0], t = this.ownerOfGate(w.node), r = await this.ask(p, { type: 'pickRes', from: RES.filter(r => t.vault[r] > 0), title: `Steal from the ${t.name} vault`, cancel: true }); if (!r) return;
      await this.play(p, card); t.vault[r]--; w.pack.push(r); this.say(`steals from ${t.name}`, p, 'good'); return this.f('steal', { p, pawn: w, target: t, res: r });
    }
    if (card === 'trap') { const ws = this.trapSpots(p), w = args.pawn || (ws.length > 1 ? await this.ask(p, { type: 'pickPawn', pawns: ws, title: 'Lay the trap under which scavenger?', cancel: true }) : ws[0]); if (!w) return; await this.play(p, card); this.traps[w.node] = p.id; return this.f('trapSet', { p, node: w.node }); }
    if (card === 'pack') { await this.play(p, card); const top = [this.drawOne(), this.drawOne(), this.drawOne()].filter(Boolean), k = await this.ask(p, { type: 'pickCard', cards: [...top], title: 'Keep one, bury the rest', keep: true }), i = Math.max(0, top.indexOf(k)); if (top.length) { p.hand.push(top.splice(i, 1)[0]); this.deck.unshift(...top); } return this.f('hand', { p }); }
    await this.play(p, card);
    if (card === 'march') { const w = p.pawns.find(x => x.pack.includes('S')); this.loseRes(w, 'S'); c.flex += 3; await this.f('lose', { p, pawn: w, res: 'S' }); }
    if (card === 'sprint') c.bonus += 2;
    if (card === 'uturn') c.uturn = true;
    if (card === 'smoke') c.smoke = true;
    if (card === 'adrenaline') { c.noPvp = true; const v = this.d6(); await this.f('dice', { kind: 'move', rolls: [{ p, v }] }); c.bonus += v; }
    await this.f('refresh', {});
  }

  async takeTurn() {
    const p = this.me; this.ctx = { roll: 0, bonus: 0, flex: 0, uturn: false, smoke: false, noPvp: false, moved: false, acted: false, ended: false, tunneled: false };
    const skipping = p.skip; await this.f('turn', { p }); await this.draw(p, Math.max(0, HAND - p.hand.length), 'turn');
    // False Coordinates window, before the movement phase
    for (const q of this.foes(p)) {
      const groups = p.pawns.filter(w => w.node !== p.home).map(w => ({ pawn: w, nodes: NODES[w.node].links.filter(b => NODES[b].kind !== 'home') })).filter(x => x.nodes.length);
      if (!groups.length || !this.has(q, 'false') || !(await this.ask(q, { type: 'react', card: 'false', text: `${p.name} is about to move. Feed them false coordinates and push a scavenger 1 space?`, groups }))) continue;
      const r = await this.ask(q, { type: 'pickNode', groups, title: 'Push them where?', push: true, cancel: true }); if (!r) continue;
      await this.play(q, 'false'); const from = r.pawn.node; r.pawn.prev = from; r.pawn.node = r.node; await this.f('step', { pawn: r.pawn, from, to: r.node, last: true }); await this.springTrap(r.pawn); break;
    }
    if (skipping) this.say('shelters from the acid and cannot move', p);
    for (let guard = 0; guard < 80; guard++) {
      const a = this.actions(), cmd = await this.ask(p, { type: 'turn', a }); if (!cmd) continue;
      if (cmd.t === 'end') { if (a.end) break; continue; }
      if (cmd.t === 'roll' && a.roll) { const v = this.d6(); await this.f('dice', { kind: 'move', rolls: [{ p, v }] }); this.ctx.roll = v; await this.f('refresh', {}); }
      else if (cmd.t === 'go' && !this.ctx.moved) { const d = a.dests.find(d => d.pawn === cmd.pawn), path = d && d.dests.get(cmd.node); if (path) { this.ctx.moved = true; this.ctx.active = cmd.pawn; await this.walk(cmd.pawn, path); } }
      else if (cmd.t === 'card') { const i = p.hand.indexOf(cmd.card); if (i >= 0 && a.cards[i]) await this.doCard(p, cmd.card, cmd.args); }
      else if (cmd.t === 'siege' && a.siege.length) { const s = a.siege.find(s => s.target === cmd.target) || a.siege[0]; await this.siege(s.pawn, s.target, cmd.boosts); }
      else if (cmd.t === 'tunnel') { const t = a.tunnel.find(t => t.pawn === cmd.pawn) || a.tunnel[0]; if (t && t.nodes.includes(cmd.node)) await this.tunnel(t.pawn, cmd.node); }
      else if (cmd.t === 'trade' && a.trade) { const w = a.trade, r = cmd.get; if (this.fromBank(r)) { this.loseRes(w, 'C'); w.pack.push(r); this.say(`trades Scrap for ${r === 'E' ? 'Energy' : 'Supplies'}`, p); await this.f('trade', { p, pawn: w, res: r }); } }
      else if (cmd.t === 'strike' && a.strike) { this.ctx.acted = true; this.pay(p, { E: 1, S: 1, C: 1 }, a.strike); const t = cmd.target, baz = cmd.baz && await this.play(p, 'bazooka'); this.say(`fires the Plasma Cannon at ${t.name}`, p, 'bad'); await this.f('cannon', { p, target: t }); await this.damage(t, baz ? 2 : 1, p); }
      else if (cmd.t === 'orbital' && a.orbital) { this.pay(p, { E: this.goal, S: this.goal }, a.orbital); this.say('launches the ORBITAL STRIKE', p, 'bad'); await this.f('orbital', { p }); for (const q of this.foes(p)) { q.hp = 0; q.alive = false; } await this.win(p, 'orbital'); }
      else if (cmd.t === 'repair' && a.repair) { this.ctx.acted = true; this.pay(p, { E: 1, S: 1, C: 1 }); p.hp++; this.say('repairs 1 bunker HP', p, 'good'); await this.f('repair', { p }); }
      else if (cmd.t === 'loot' && a.loot.length) await this.swap(a.loot.find(x => x === cmd.pawn) || a.loot[0]);
    }
    if (skipping) p.skip = false;
    if (p.hand.length > HAND) await this.dropCards(p, p.hand.length - HAND, 'Hand limit is 4. Choose a card to discard');
    if (p.off) p.off--;
    await this.f('endTurn', { p });
  }
  /** Each round the bank drops a few tokens back onto empty resource tiles. */
  async refill() {
    for (const r of RES) for (let k = 0; k < Math.max(1, this.players.length - 2); k++) {
      const free = NODES.filter(n => n.res === r && !this.loot[n.id].length && !this.pawnsAt(n.id).length); if (!free.length || !this.fromBank(r)) break;
      const n = free[Math.floor(this.rng() * free.length)]; this.loot[n.id].push(r); await this.f('spawn', { node: n.id, res: r });
    }
  }
  async run() {
    try {
      await this.f('start', {});
      while (true) {
        await this.takeTurn();
        let wrap = false; do { this.cur = (this.cur + 1) % this.players.length; if (this.cur === 0) wrap = true; } while (!this.me.alive);
        if (wrap) { this.round++; await this.refill(); await this.f('round', { n: this.round }); }
      }
    } catch (e) { if (!(e instanceof GameOver)) throw e; }
    return this.winner;
  }
}
