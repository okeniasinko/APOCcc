// HUD, dialogs and the human player's decisions.
import { FACTIONS, ACTIONS, EVENTS, RES, RES_NAME, STORY } from './data.js';
import { NODES } from './board.js';
import { tokenSVG, icon } from './icons.js';
import { cardEl, artEl, TYPE } from './cards.js';
import { sfx, setSound, unlock } from './audio.js';
import { MiniMap } from './minimap.js';

const $ = s => document.querySelector(s), esc = s => String(s).replace(/[<&>]/g, c => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;' }[c]));
/** What to call a player on screen: the person's own name online, otherwise the faction. */
const nm = p => p.who ? esc(p.who) : p.name;
const sleep = ms => new Promise(r => setTimeout(r, ms)), h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const WHEN = { pre: 'Play this before you move.', rolled: 'Play this after rolling, before you move.', siege: 'Offered when you attack a bunker.', duel: 'Offered when a duel starts.', react: 'Offered automatically when you are attacked.', foe: 'Offered at the start of a rival\'s turn.' };
const WHY = { grapple: 'No tile in reach.', sniper: 'No rival within 4 tiles.', trap: 'Your scavenger must stand on an open tile.', sabotage: 'Stand in a rival\'s vicinity zone, with space in your pack and loot in their vault.', override: 'Every rival is already offline.', march: 'You need a Supply token in a pack.' };

/** Torn-edge 9-slice panels, generated once. */
function skins() {
  const r = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(77), rag = (a, n) => { const p = [], j = () => a + (r() - .5) * 5; for (let i = 0; i < n; i++) p.push([6 + i * 108 / n, j()]); for (let i = 0; i < n; i++) p.push([120 - j(), 6 + i * 108 / n]); for (let i = 0; i < n; i++) p.push([114 - i * 108 / n, 120 - j()]); for (let i = 0; i < n; i++) p.push([j(), 114 - i * 108 / n]); return p.map(q => q.map(v => v.toFixed(1)).join()).join(' '); };
  const mk = (c, line, hi, n = 9) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><polygon points="${rag(5, n)}" fill="${c}" stroke="#1b1016" stroke-width="4" stroke-linejoin="round"/><path d="M12 11H108" stroke="${hi}" stroke-width="2.500"/><path d="M11 109H109V14" fill="none" stroke="${line}" stroke-width="3"/></svg>`)}")`;
  const S = { paper: ['#eedfba', '#cdb686', '#fff6da'], wood: ['#5d3d31', '#3d2622', '#8a6049', 5], dark: ['#2a1826', '#180c16', '#4b2f44'], red: ['#c44a33', '#8c2c22', '#f08a63', 5], teal: ['#2f8a86', '#1d5c5e', '#7fd6c5', 5], gold: ['#e2a52c', '#a66f17', '#ffe08a', 5], plum: ['#6a2a55', '#431637', '#a85a8b', 5] };
  for (const k in S) document.documentElement.style.setProperty('--s-' + k, mk(...S[k]));
}

export class UI {
  constructor(world) { this.w = world; this.faces = {}; this.handEls = []; this.sel = null; this.speed = 1; skins(); this.mini = new MiniMap(this, world); this.bind(); }
  bind() {
    const t = $('#tools'); const b = (id, ic, label, f) => { const e = h(`<button class="tool" id="${id}" aria-label="${label}" title="${label}">${icon(ic)}</button>`); e.onclick = () => { sfx('click'); f(e); }; t.append(e); };
    b('t-map', 'map', 'See the whole board', () => this.w.overview()); b('t-speed', 'speed', 'Rival speed', e => { this.speed = this.speed === 1 ? 2.2 : 1; e.classList.toggle('on', this.speed > 1); this.toast(this.speed > 1 ? 'Rivals play fast' : 'Rivals play at normal speed'); });
    b('t-snd', 'sound', 'Sound', e => { this.mute = !this.mute; setSound(!this.mute); e.innerHTML = icon(this.mute ? 'mute' : 'sound'); }); b('t-book', 'book', 'How to play', () => this.rules()); b('t-who', 'people', 'Who is playing', () => this.net ? this.net.people() : this.seating()); b('t-quit', 'close', 'Leave match', async () => { if (await this.modal({ title: 'Leave this match?', body: this.net ? '<p>The computer plays for you until you come back. Use the same link to return.</p>' : '<p>The match will not be saved.</p>', buttons: [{ t: 'Leave', v: 1, c: 'red' }, { t: 'Keep playing', v: 0 }] })) this.onquit(); });
    this.w.onclick = (x, y) => this.click(x, y); this.w.onhover = (x, y) => this.hover(x, y); this.w.onframe = () => { this.tags(); this.mini.tick(); }; this.w.onsound = sfx; this.w.onnum = (v, t, c) => { const s = this.w.screen(v), e = h(`<div class="dmg ${c}" style="left:${s.x + (Math.random() - .5) * 26}px;top:${s.y}px;--r:${((Math.random() - .5) * 16).toFixed(1)}deg">${t}</div>`); $('#tags').append(e); setTimeout(() => e.remove(), 1000); };
    addEventListener('keydown', e => { if (e.target.matches('input') || $('#layer').children.length) return; if (e.code === 'Space') { e.preventDefault(); const k = $('#acts .go'); k && k.click(); } if (e.key === 'm') this.mini.open(); if (e.key === 'Tab' && this.tq) { e.preventDefault(); this.select(this.tq.p.pawns.find(q => q !== this.sel)); } });
  }
  face(p, c = '') { const f = FACTIONS[p.faction]; return `<span class="face-ic ${c}" style="--c:${f.color};--d:${f.dark}"><img src="${this.faces[f.id]}" alt=""></span>`; }

  // ---------- title & setup ----------
  title() {
    document.body.className = 'at-title'; const T = $('#title'); T.hidden = false; $('#hud').hidden = true; const seat = this.seats ||= ['human', 'cpu', 'cpu', 'cpu'], LAB = { human: 'Player', cpu: 'CPU', off: 'Empty' }; this.len ||= 4;
    const cnt = k => seat.filter(s => s === k).length, pick = [0, 1, 2, 3], first = (k, r) => (r ? [...pick].reverse() : pick).find(i => seat[i] === k);
    const people = n => { while (cnt('human') > n) seat[first('human', 1)] = 'cpu'; while (cnt('human') < n) { let i = first('cpu'); if (i == null) i = first('off'); seat[i] = 'human'; } }, table = n => { while (4 - cnt('off') > n) { let i = first('cpu', 1); if (i == null) i = first('human', 1); seat[i] = 'off'; } while (4 - cnt('off') < n) seat[first('off')] = 'cpu'; };
    const seg = (k, l, o, v) => `<div class="pick"><label>${l}</label><div class="seg" role="group" aria-label="${l}">${o.map(([n, t]) => `<button data-${k}="${n}" class="${v === n ? 'on' : ''}" aria-pressed="${v === n}"><b>${t}</b></button>`).join('')}</div></div>`;
    return new Promise(ok => { const draw = () => { let pn = 0;
      T.innerHTML = `<img class="logo" src="${this.logo}" alt="APOC Scavengers"><p class="tag">400 years after the Reset. One cannon. Trust no one.</p><div class="seats">${FACTIONS.map((f, i) => `<button class="seat ${seat[i]}" data-i="${i}" style="--c:${f.color};--d:${f.dark};--l:${f.light}"><span class="cloth"><img src="${this.faces[f.id]}" alt=""><b>${f.name}</b><i>${f.motto}</i></span><em>${seat[i] === 'human' && cnt('human') > 1 ? 'Player ' + ++pn : LAB[seat[i]]}</em></button>`).join('')}</div>
      <div class="opts">${seg('h', 'People playing', [[1, 1], [2, 2], [3, 3], [4, 4], [0, 'Watch']], cnt('human'))}${seg('n', 'Factions', [[2, 2], [3, 3], [4, 4]], 4 - cnt('off'))}${seg('l', 'Match', [[4, 'Quick raid'], [6, 'Full war']], this.len)}</div>
      <div class="row"><button class="btn gold big" id="go">Enter the wasteland</button><button class="btn teal big" id="ol">${icon('people')}Play online</button></div><div class="row"><button class="btn" id="st">${icon('flag')}Story</button><button class="btn" id="hw">${icon('book')}How to play</button><button class="btn" id="cb">${icon('cards')}Cards</button></div><p class="fine">${cnt('cpu') ? `The CPU plays the ${cnt('cpu') === 1 ? 'empty seat' : cnt('cpu') + ' empty seats'}. ` : ''}${cnt('human') > 1 ? 'Pass the device around each turn. ' : ''}Tap a banner to change who plays it.</p>`;
      T.querySelectorAll('.seat').forEach(b => b.onclick = () => { unlock(); sfx('click'); const i = +b.dataset.i, o = ['human', 'cpu', 'off']; seat[i] = o[(o.indexOf(seat[i]) + 1) % 3]; draw(); }); T.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { unlock(); sfx('click'); people(+b.dataset.h); draw(); }); T.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { unlock(); sfx('click'); table(+b.dataset.n); draw(); }); T.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { sfx('click'); this.len = +b.dataset.l; draw(); });
      $('#ol').onclick = () => { unlock(); sfx('click'); ok({ online: 1 }); }; $('#st').onclick = () => { unlock(); this.story(); }; $('#hw').onclick = () => { unlock(); this.rules(); }; $('#cb').onclick = () => { unlock(); this.gallery(); };
      const n = seat.filter(s => s !== 'off').length, go = $('#go'); go.disabled = n < 2; if (n < 2) go.textContent = 'Pick at least 2 factions'; go.onclick = () => { unlock(); sfx('turn'); T.hidden = true; document.body.className = 'in-game'; ok({ seats: seat.map((c, i) => ({ faction: i, base: [3, 1, 2, 0][i], ctrl: c })).filter(s => s.ctrl !== 'off').sort((a, b) => a.base - b.base), win: this.len }); };
    }; draw(); });
  }
  async story() { for (let i = 0; i < STORY.length; i++) { const s = STORY[i], b = h('<div class="story"></div>'); b.append(artEl(s.art, ['rain', 'volt', 'dust', 'ember'][i]), h(`<p>${s.x}</p>`)); const r = await this.modal({ title: s.t, body: b, c: 'wide', buttons: [...(i < STORY.length - 1 ? [{ t: 'Skip', v: 0 }] : []), { t: i < STORY.length - 1 ? 'Next' : 'Begin', v: 1, c: 'gold' }] }); if (!r) return; } }
  rules() {
    const t = r => tokenSVG(r), g = this.g ? this.g.goal : this.len || 6;
    return this.modal({ title: 'How to play', c: 'wide book', buttons: [{ t: 'Got it', v: 1, c: 'gold' }], body: `<div class="rules">
    <section><h3>Win in one of two ways</h3><p><b>Orbital Strike:</b> reach the central cannon with ${g} ${t('E')} and ${g} ${t('S')}. Your vault counts. Every rival falls at once.</p><p><b>Attrition:</b> destroy every rival bunker. Each has 3 HP, shown by its three cells.</p></section>
    <section><h3>Your turn</h3><p>Draw up to 4 cards, roll, and move <b>one</b> of your two scavengers the exact number. You cannot reverse on the path. You may stop early at your bunker, a trade tile, a sewer hole, the cannon, a rival's grey zone, or on an enemy.</p></section>
    <section><h3>Scavenge</h3><p>Landing on a token picks it up. A pack holds 6. Walk home to bank tokens safely in the vault. On a turquoise tile beside a shop, swap ${t('C')} for ${t('E')} or ${t('S')}, one for one.</p></section>
    <section><h3>Sewer holes</h3><p>Four round sewer holes sit at the ends of the side paths. Climb down the ladder and come up out of any other hole you choose. It is free, once per turn, before or after you move. Nobody can duel you in a sewer.</p></section>
    <section><h3>Siege</h3><p>Stand on a rival's 2 grey tiles and attack. Roll 4+ to deal 1 damage, or 2 if nobody is home. The bunker fires back: on 4+ your scavenger dies.</p></section>
    <section><h3>Duels</h3><p>Moving onto a rival starts a duel. High roll wins. The loser drops everything on that tile and respawns at home.</p></section>
    <section><h3>Cannon and repairs</h3><p>At the centre, pay ${t('C')}${t('E')}${t('S')} to hit any bunker for 1 unblockable damage. The same price repairs 1 HP, as long as someone is home.</p></section>
    <section><h3>World events</h3><p>Landing on <b>?</b> draws an event. You choose how to face it.</p></section>
    <section><h3>Players</h3><p>One to four people can share this device, or press <b>Play online</b> to make a room and send friends the link. The CPU plays every empty seat. If someone leaves an online match, the CPU covers for them until they return.</p></section>
    <section><h3>Controls</h3><p>Drag to look around, pinch or scroll to zoom. Tap a glowing tile to move. Tap your other scavenger to switch. The small map at the top shows everyone. Tap it to look somewhere else. Space rolls, M opens the big map.</p></section></div>` });
  }
  gallery() { const b = h('<div class="gal"></div>'); for (const k in ACTIONS) b.append(cardEl(k)); for (const k in EVENTS) b.append(cardEl(k, 'event')); return this.modal({ title: 'Cards of the wasteland', c: 'wide book', body: b, buttons: [{ t: 'Close', v: 1, c: 'gold' }] }); }

  /** Hand a seat to the CPU, or take it back. A turn that is waiting for input is finished by its new owner. */
  seat(p, ctrl) { const g = this.g; if (p.ctrl === ctrl) return; p.ctrl = ctrl; g.agents[p.id] = ctrl === 'human' ? this.agent : this.mkAI(p.faction); const q = this.tq; if (q && q.p === p && ctrl === 'cpu') { this.w.speed = 1.5 * this.speed; this.hint(`The CPU plays for ${p.name}`, p); this.w.highlight(new Set()); this.w.path(null); $('#acts').innerHTML = ''; this.tq = null; this.syncHand(); g.agents[p.id](g, p, { type: 'turn', a: q.a }).then(q.ok); } const hm = g.players.find(x => x.alive && x.ctrl === 'human'); if (g.P(this.view).ctrl !== 'human' && hm && !g.players.some(x => x.ctrl === 'human' && x.id === this.view)) this.view = g.me.ctrl === 'human' ? g.me.id : hm.id; this.refresh(); }
  async seating() {
    if (this.np) return this.toast('Finish this choice first'); const g = this.g, b = h('<div class="seating"></div>'), want = new Map(g.players.map(p => [p, p.ctrl])), draw = () => { b.innerHTML = '<p>Someone stepped away? Let the CPU play for them. They can take the seat back at any time.</p>'; for (const p of g.players) { const r = h(`<div class="sr ${p.alive ? '' : 'dead'}" style="--c:${FACTIONS[p.faction].color}">${this.face(p)}<b>${FACTIONS[p.faction].name}</b><div class="seg"></div></div>`); if (p.alive) for (const [k, t] of [['human', 'Person'], ['cpu', 'CPU']]) { const e = h(`<button class="${want.get(p) === k ? 'on' : ''}" aria-pressed="${want.get(p) === k}"><b>${t}</b></button>`); e.onclick = () => { sfx('click'); want.set(p, k); draw(); }; r.lastElementChild.append(e); } else r.lastElementChild.append('Out'); b.append(r); } }; draw();
    if (await this.modal({ title: 'Who is playing', body: b, buttons: [{ t: 'Back', v: 0 }, { t: 'Done', v: 1, c: 'gold' }] })) for (const [p, k] of want) if (p.alive) this.seat(p, k);
  }

  // ---------- generic dialog ----------
  modal({ title, body = '', buttons = [], c = '', who, dock }) {
    return new Promise(ok => { const m = h(`<div class="modal ${dock ? 'dock' : ''}"><div class="panel ${c}" role="dialog" aria-label="${esc(title)}"><h2>${who ? this.face(who) : ''}<span>${title}</span></h2><div class="body"></div><div class="row"></div></div></div>`), B = m.querySelector('.body'); typeof body === 'string' ? B.innerHTML = body : B.append(body);
      const done = v => { m.classList.add('bye'); setTimeout(() => m.remove(), 160); this.closer = null; ok(v); }; for (const b of buttons) { const e = h(`<button class="btn ${b.c || ''}" ${b.off ? 'disabled' : ''}>${b.ic ? icon(b.ic) : ''}${b.t}</button>`); e.onclick = () => { sfx('click'); done(typeof b.v === 'function' ? b.v() : b.v); }; m.querySelector('.panel > .row').append(e); } m.done = done; this.closer = done; $('#layer').append(m); const f = m.querySelector('.panel > .row .btn:last-child'); f && f.focus({ preventScroll: true }); });
  }
  toast(t) { const e = h(`<div class="toast">${t}</div>`); $('#toasts').append(e); setTimeout(() => e.remove(), 2200); }

  // ---------- HUD ----------
  start(g, view) { this.g = g; this.view = view; this.log = []; $('#log').innerHTML = ''; this.handEls.forEach(x => x.el.remove()); this.handEls = []; $('#hud').hidden = false; this.tagEls = new Map(); $('#tags').innerHTML = ''; for (const p of g.players) for (const w of p.pawns) { const e = h(`<div class="tag-p" style="--c:${FACTIONS[p.faction].color}"></div>`); $('#tags').append(e); this.tagEls.set(w.id, e); } this.refresh(); }
  hpRow(p) { return `<span class="hp" aria-label="${p.hp} bunker HP">${[0, 1, 2].map(i => `<i class="${i < p.hp ? '' : 'x'}">${icon('bunker')}</i>`).join('')}</span>`; }
  refresh() {
    const g = this.g; if (!g) return; const me = g.P(this.view), gl = g.goal, vault = (p) => RES.map(r => `<span class="v v-${r} ${r !== 'C' && p.vault[r] >= gl ? 'full' : ''}">${tokenSVG(r)}<b>${p.vault[r]}${r !== 'C' ? `<small>/${gl}</small>` : ''}</b></span>`).join('');
    $('#me').innerHTML = `${this.face(me, 'lg')}<div><b class="nm">${FACTIONS[me.faction].name}</b>${this.hpRow(me)}<div class="vault" title="Vault">${vault(me)}</div></div>`; $('#me').style.setProperty('--c', FACTIONS[me.faction].color);
    const P = $('#packs'); P.innerHTML = ''; me.pawns.forEach(w => { const k = NODES[w.node].kind, e = h(`<button class="pack ${this.sel === w ? 'on' : ''}" aria-label="Scavenger ${w.n + 1}"><span class="pn">${w.n + 1}</span>${Array.from({ length: 6 }, (_, i) => `<i class="slot">${w.pack[i] ? tokenSVG(w.pack[i]) : ''}</i>`).join('')}<em>${NODES[w.node].grove ? 'Trade tile' : { home: 'Home', tunnel: 'Sewer', center: 'Cannon', gate: NODES[w.node].q === me.base ? 'Doorstep' : 'Siege zone' }[k] || 'Out'}</em></button>`); e.onclick = () => { sfx('click'); this.w.user = 0; this.w.near(w.node); this.select(w); }; P.append(e); });
    $('#rivals').innerHTML = g.players.filter(p => p.id !== me.id).map(p => { const f = FACTIONS[p.faction], hot = p.alive && p.vault.E + p.vault.S >= gl * 2 - 3; return `<button class="rival ${p.alive ? '' : 'dead'} ${g.cur === p.id ? 'now' : ''}" data-p="${p.id}" style="--c:${f.color};--d:${f.dark}">${this.face(p)}<b>${p.who ? esc(p.who) : f.short}</b>${p.alive ? this.hpRow(p) : `<span class="hp">${icon('skull')}</span>`}<span class="mini">${tokenSVG('E')}${p.vault.E} ${tokenSVG('S')}${p.vault.S}</span><span class="mini c">${icon('cards')}${p.hand.length}${p.skip ? ' · sheltering' : ''}${p.off ? ' · offline' : ''}${p.alive && p.away ? ' · CPU' : ''}</span>${hot ? '<u>Near launch</u>' : ''}</button>`; }).join('');
    $('#rivals').querySelectorAll('button').forEach(b => b.onclick = () => { const p = g.P(+b.dataset.p); this.w.user = 0; const n = NODES[p.home]; this.w.focus({ x: n.x, z: n.z }, 34); this.w.user = performance.now() + 4000; });
    $('#dial b').textContent = g.round; const c = g.ctx || {}, ph = c.moved ? 2 : c.roll ? 1 : 0; $('#dial').style.setProperty('--a', [-60, 0, 60][ph] + 'deg'); $('#dial').style.setProperty('--c', FACTIONS[g.me.faction].color);
    this.syncHand();
  }
  tags() { if (!this.g || !this.tagEls) return; for (const [id, e] of this.tagEls) { const G = this.w.pawns && this.w.pawns.get(id); if (!G) continue; const w = G.pawn, v = G.visible && w.pack.length; e.hidden = !v; if (v) { const s = this.w.pawnHead(w); e.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%)`; if (e.k !== w.pack.length) { e.k = w.pack.length; e.textContent = w.pack.length; } } } }
  hint(t, p) { const e = $('#hint'); e.innerHTML = t ? `${p ? this.face(p) : ''}<span>${t}</span>` : ''; e.hidden = !t; }
  syncHand() {
    const g = this.g, p = g.P(this.view), show = p.ctrl === 'human' && !this.hideHand, want = show ? [...p.hand] : [], keep = []; const H = $('#hand');
    for (const x of this.handEls) { const i = want.indexOf(x.k); if (i >= 0) { want.splice(i, 1); keep.push(x); } else { x.el.classList.add('gone'); setTimeout(() => x.el.remove(), 260); if (this.pick === x) this.pick = null; } }
    want.forEach((k, i) => { const el = h('<div class="hc"></div>'), c = cardEl(k), b = h('<button class="btn gold play">Play</button>'), x = { k, el, c }; c.tabIndex = 0; c.setAttribute('role', 'button'); c.setAttribute('aria-label', ACTIONS[k].t); el.append(c, b); el.style.setProperty('--dl', i * 90 + 'ms'); c.classList.add('deal'); setTimeout(() => c.classList.remove('deal'), 700 + i * 90); c.onclick = () => this.tapCard(x); c.onkeydown = e => { if (e.key === 'Enter') this.tapCard(x); }; b.onclick = e => { e.stopPropagation(); this.playCard(x); }; H.append(el); keep.push(x); }); if (want.length) sfx('card');
    this.handEls = keep; const n = keep.length; keep.forEach((x, i) => { const m = i - (n - 1) / 2, j = p.hand.indexOf(x.k), ok = !!(this.tq && this.tq.p === p && this.tq.a.cards[j]); x.ok = ok; x.el.style.cssText += `;--m:${m};--am:${Math.abs(m)};z-index:${i + 1}`; x.el.classList.toggle('ok', ok); x.el.classList.toggle('up', this.pick === x); });
  }
  tapCard(x) { sfx('click'); this.pick = this.pick === x ? null : x; if (this.pick && !x.ok) { const c = ACTIONS[x.k]; this.toast(WHEN[c.when] && !WHY[x.k] ? WHEN[c.when] : WHY[x.k] || 'Not playable right now.'); } this.syncHand(); }
  playCard(x) { if (!x.ok || !this.tq) return; this.pick = null; this.cmd({ t: 'card', card: x.k }); }

  // ---------- my turn ----------
  cmd(c) { const q = this.tq; if (!q) return; this.tq = null; this.w.highlight(new Set()); this.w.path(null); $('#acts').innerHTML = ''; this.syncHand(); q.ok(c); }
  /** The part of the screen that no panel covers. */
  clear() {
    const q = s => [...document.querySelectorAll(s)].map(e => e.getBoundingClientRect()).filter(r => r.width), W = innerWidth, H = innerHeight, tall = H > W, R = { l: 14, t: 14, r: W - 14, b: H * (H > 560 ? .745 : .63) }, hint = q('#hint')[0];
    for (const r of q('.rival')) { if (r.left > W * .7) R.r = Math.min(R.r, r.left - 6); else if (tall) R.t = Math.max(R.t, r.bottom + 12); else R.l = Math.max(R.l, r.right + 6); }
    if (hint) { if (hint.top > H / 2) R.b = hint.top - 8; else if (!tall) R.t = Math.max(R.t, hint.bottom - 6); } if (tall) for (const r of q('#t-quit')) R.r = Math.min(R.r, r.left - 6); return R;
  }
  boxes() { return [...document.querySelectorAll('#mini, #packs')].map(e => e.getBoundingClientRect()).filter(r => r.width).sort((a, b) => b.width * b.height - a.width * a.height).map(r => ({ l: r.left - 14, t: r.top - 14, r: r.right + 18, b: r.bottom + 14 })); }
  select(w) { if (!w) return; if (this.tq && w.owner === this.tq.p.id) { this.sel = w; this.showTurn(); } }
  showTurn() {
    const { p, a, g } = this.tq, c = g.ctx, A = $('#acts'); A.innerHTML = ''; const add = (t, ic, f, cls = '', sub = '', off) => { const b = h(`<button class="act ${cls}" ${off ? 'disabled' : ''}>${ic.startsWith('<') ? ic : icon(ic)}<span>${t}${sub ? `<small>${sub}</small>` : ''}</span></button>`); b.onclick = () => { sfx('click'); f(); }; A.append(b); };
    const tk = s => [...s].map(r => tokenSVG(r)).join(''); let hint = '';
    const dest = a.dests.filter(d => d.dests.size); if (dest.length && !dest.some(d => d.pawn === this.sel)) this.sel = dest[0].pawn; if (!dest.length && c.active) this.sel = c.active; if (!this.sel || this.sel.owner !== p.id) this.sel = p.pawns[0];
    if (a.orbital) add('Orbital Strike', 'orbit', () => this.cmd({ t: 'orbital' }), 'red pulse', 'Ends the war');
    a.siege.forEach(s => add(`Siege ${s.target.name}`, 'attack', () => this.siege(s), 'red', '4+ to hit'));
    if (a.cannon && !a.orbital) add('Fire cannon', 'cannon', () => this.strike(), 'teal', a.strike ? tk('CES') : c.acted ? 'Already acted' : `Needs ${tk('CES')}`, !a.strike);
    a.tunnel.forEach(t => add('Sewer', 'tunnel', () => this.tunnel(t), 'teal pulse', 'Pick an exit'));
    if (a.trade) for (const r of ['E', 'S']) add(`Trade`, 'swap', () => this.cmd({ t: 'trade', get: r }), 'plum', `${tk('C')} for ${tk(r)}`, !g.bank[r]);
    if (a.repair) add('Repair bunker', 'wrench', () => this.cmd({ t: 'repair' }), 'teal', tk('CES'));
    a.loot.forEach(w => add('Sort loot', 'swap', () => this.cmd({ t: 'loot', pawn: w }), '', 'Tokens on this tile'));
    if (a.roll) { add('Roll', dieSVG(), () => this.cmd({ t: 'roll' }), 'go die pulse'); hint = 'Roll the die, or play a move card first'; }
    else if (dest.length) { const n = c.roll + c.bonus; hint = `Move <b>${n}${c.flex ? '–' + (n + c.flex) : ''}</b>. Tap a glowing tile`; if (dest.length > 1) hint += '. Tap your other scavenger to switch'; }
    else if (p.skip) hint = 'Sheltering from acid rain. You cannot move';
    if (a.end) { add('End turn', 'flag', () => this.cmd({ t: 'end' }), a.siege.length || a.trade || a.strike || a.orbital || a.tunnel.length ? '' : 'go gold'); if (!hint) hint = c.ended ? 'Caught in a trap. Your turn is over' : a.siege.length || a.trade || a.strike || a.repair || a.tunnel.length ? 'Choose an action, or end your turn' : 'Play a card, or end your turn'; }
    this.hint(hint, p); const d = dest.find(x => x.pawn === this.sel), nodes = new Set(d ? d.dests.keys() : []), hot = new Set([...nodes].filter(n => g.pawnsAt(n, p.id).length && NODES[n].kind !== 'tunnel')); this.w.highlight(nodes, { hot }); this.w.mark(this.sel.id);
    if (d) this.w.frameTiles([...nodes, ...(NODES[this.sel.node].kind === 'home' ? [] : [this.sel.node])], this.clear(), this.boxes());
    this.refresh();
    const idle = a.end && !a.roll && !a.cards.some(Boolean) && !a.siege.length && !a.tunnel.length && !a.trade && !a.strike && !a.orbital && !a.repair && !a.loot.length; if (idle) { const q = this.tq; setTimeout(() => { if (this.tq === q) this.cmd({ t: 'end' }); }, 900); }
  }
  /** Choose an exit: tap a glowing sewer hole on the board, or use the buttons. */
  tunnel({ pawn, nodes }) {
    const A = $('#acts'), p = this.tq.p, done = v => { document.body.classList.remove('picking'); this.np = null; this.w.highlight(new Set()); A.innerHTML = ''; this.hint(''); v ? this.cmd({ t: 'tunnel', pawn: v.pawn, node: v.node }) : this.showTurn(); }; document.body.classList.add('picking'); this.pick = null; this.w.path(null); this.w.highlight(new Set(nodes), { color: '#7df5e3' }); this.w.overview(); this.hint('Which sewer hole do you want to come out of?', p); A.innerHTML = ''; this.np = { groups: [{ pawn, nodes }], done };
    const name = n => (n.z < 0 ? 'Top ' : 'Bottom ') + (n.x < 0 ? 'left' : 'right'); for (const id of [...nodes].sort((a, b) => NODES[a].z * 9 + NODES[a].x - NODES[b].z * 9 - NODES[b].x)) { const b = h(`<button class="act teal">${icon('tunnel')}<span>${name(NODES[id])}</span></button>`); b.onclick = () => { sfx('click'); done({ pawn, node: id }); }; A.append(b); } const c = h(`<button class="act">${icon('close')}<span>Stay here</span></button>`); c.onclick = () => { sfx('click'); done(null); }; A.append(c);
  }
  async siege(s) {
    const g = this.g, p = this.tq.p, t = s.target, emp = p.hand.includes('emp'), baz = p.hand.includes('bazooka'), sel = new Set(), b = h(`<div><p>Roll <b>4+</b> to deal <b>${g.isEmpty(t) ? 2 : 1}</b> damage${g.isEmpty(t) ? ' (nobody is home)' : ''}. ${t.off ? 'Their guns are offline.' : `${t.name} fires back: on 4+ your scavenger dies${s.pawn.pack.length ? ` and drops ${s.pawn.pack.length} token${s.pawn.pack.length > 1 ? 's' : ''}` : ''}.`}</p><div class="pickrow"></div></div>`);
    for (const k of [baz && 'bazooka', emp && 'emp'].filter(Boolean)) { const c = cardEl(k); c.onclick = () => { sfx('click'); sel.has(k) ? sel.delete(k) : sel.add(k); c.classList.toggle('chosen', sel.has(k)); }; b.lastElementChild.append(c); } if (baz || emp) b.append(h('<p class="dim">Tap a card to add it to the attack.</p>'));
    if (await this.modal({ title: `Siege ${t.name}`, who: t, body: b, buttons: [{ t: 'Back', v: 0 }, { t: 'Attack', v: 1, c: 'red', ic: 'attack' }] })) this.cmd({ t: 'siege', target: t, boosts: [...sel] });
  }
  async strike() { const p = this.tq.p; let baz = false; const b = h('<div><p>1 damage to any bunker. It cannot be blocked.</p></div>'); if (p.hand.includes('bazooka')) { const c = cardEl('bazooka'); c.onclick = () => { baz = !baz; c.classList.toggle('chosen', baz); }; const r = h('<div class="pickrow"></div>'); r.append(c); b.append(r, h('<p class="dim">Tap Bazooka to add 1 more damage.</p>')); } const t = await this.pickFoe(this.g.foes(p), 'Aim the Plasma Cannon', true, b); if (t) this.cmd({ t: 'strike', target: t, baz }); }
  pickFoe(foes, title, cancel, extra) { const b = h('<div></div>'); if (extra) b.append(extra); const r = h('<div class="foes"></div>'); b.append(r); const m = this.modal({ title, body: b, buttons: cancel ? [{ t: 'Back', v: null }] : [] }), done = this.closer; foes.forEach(f => { const e = h(`<button class="rival" style="--c:${FACTIONS[f.faction].color};--d:${FACTIONS[f.faction].dark}">${this.face(f)}<b>${f.name}</b>${this.hpRow(f)}<span class="mini">${tokenSVG('E')}${f.vault.E} ${tokenSVG('S')}${f.vault.S}</span></button>`); e.onclick = () => { sfx('click'); done(f); }; r.append(e); }); return m; }
  click(x, y) {
    const w = this.w.pawnAt(x, y); let n = this.w.nodeAt(x, y); if (this.np) { const all = this.np.groups.flatMap(q => q.nodes); if (!all.includes(n)) n = this.w.snap(x, y, all); const o = this.np.groups.find(q => q.nodes.includes(n)); if (o) { sfx('click'); this.np.done({ pawn: o.pawn, node: n }); } return; }
    if (this.tq) { const d = this.tq.a.dests.find(q => q.pawn === this.sel); if (d && d.dests.has(n)) { sfx('click'); return this.cmd({ t: 'go', pawn: this.sel, node: n }); } if (w && w.owner === this.tq.p.id && w !== this.sel) { sfx('click'); return this.select(w); } if (d && (n = this.w.snap(x, y, d.dests.keys())) != null) { sfx('click'); return this.cmd({ t: 'go', pawn: this.sel, node: n }); } }
    if (this.pick) { this.pick = null; this.syncHand(); }
  }
  hover(x, y) { if (!this.tq) return; const n = this.w.nodeAt(x, y); if (n === this.hv) return; this.hv = n; const d = this.tq.a.dests.find(q => q.pawn === this.sel); this.w.path(d && d.dests.get(n)); this.w.el.style.cursor = d && d.dests.has(n) ? 'pointer' : 'grab'; }

  /** Takes an unanswered question off the screen, because someone else (the computer) answered it. */
  cancel() { this.tq = null; this.np = null; this.pick = null; document.body.classList.remove('picking'); this.w.highlight(new Set()); this.w.path(null); $('#acts').innerHTML = ''; document.querySelectorAll('#layer .modal').forEach(m => m.remove()); this.closer = null; if (this.ev) { this.ev.classList.remove('live'); this.ev.querySelectorAll('.opt').forEach(b => { b.disabled = true; }); } this.syncHand(); }

  // ---------- agent ----------
  agent = async (g, p, q) => {
    if (g.me !== p) sfx('event'); const own = () => this.view === p.id;
    switch (q.type) {
      case 'turn': return new Promise(ok => { this.tq = { g, p, a: q.a, ok }; this.showTurn(); });
      case 'react': { const b = h('<div class="react"></div>'); b.append(cardEl(q.card), h(`<p>${esc(q.text)}</p>`)); return this.modal({ title: own() ? 'Play a card?' : `${p.name}: play a card?`, who: p, body: b, dock: true, buttons: [{ t: 'Keep it', v: false }, { t: 'Play it', v: true, c: 'gold' }] }); }
      case 'pickCard': { const b = h('<div class="pickrow"></div>'), m = this.modal({ title: q.title, who: p, body: b, dock: true }), d = this.closer; q.cards.forEach(k => { const c = cardEl(k); c.onclick = () => { sfx('card'); d(k); }; b.append(c); }); return m; }
      case 'pickRes': { const b = h('<div class="pickrow"></div>'), m = this.modal({ title: q.title, who: p, body: b, dock: true, buttons: q.cancel ? [{ t: 'Back', v: null }] : [] }), d = this.closer; q.from.forEach(r => { const e = h(`<button class="res">${tokenSVG(r)}<b>${RES_NAME[r]}</b></button>`); e.onclick = () => { sfx('pick'); d(r); }; b.append(e); }); return m; }
      case 'pickFoe': return this.pickFoe(q.foes, q.title, q.cancel);
      case 'pickPawn': { const b = h('<div class="foes"></div>'), m = this.modal({ title: q.title, who: p, body: b, dock: true, buttons: q.cancel ? [{ t: 'Back', v: null }] : [] }), d = this.closer; q.pawns.forEach(w => { const o = g.P(w.owner), e = h(`<button class="rival" style="--c:${FACTIONS[o.faction].color};--d:${FACTIONS[o.faction].dark}">${this.face(o)}<b>${o.name} ${w.n + 1}</b><span class="mini">${w.pack.map(r => tokenSVG(r)).join('') || 'Empty pack'}</span></button>`); e.onmouseenter = () => this.w.near(w.node); e.onclick = () => { sfx('click'); d(w); }; b.append(e); }); return m; }
      case 'choose': return this.modal({ title: q.title, who: p, dock: true, buttons: q.options.map((t, v) => ({ t, v, c: 'gold' })) });
      case 'pickNode': return new Promise(ok => { this.hint(q.title, p); const all = new Set(q.groups.flatMap(x => x.nodes)); this.w.highlight(all, { color: '#7df5e3' }); this.w.near(q.groups[0].pawn.node); const done = v => { this.np = null; this.w.highlight(new Set()); $('#acts').innerHTML = ''; this.hint(''); ok(v); }; this.np = { groups: q.groups, done }; if (q.cancel) { const b = h(`<button class="act">${icon('close')}<span>Cancel</span></button>`); b.onclick = () => done(null); $('#acts').innerHTML = ''; $('#acts').append(b); } });
      case 'loot': return this.loot(p, q);
      case 'event': return new Promise(ok => { const E = this.ev; E.classList.add('live'); E.querySelectorAll('.opt').forEach((b, i) => { b.disabled = !q.ok[i]; b.onclick = () => { sfx('click'); ok(i); }; }); });
    }
  };
  loot(p, q) {
    const keep = q.pool.map((_, i) => i < Math.min(6, q.pool.length) && i < q.pawn.pack.length || q.pool.length <= 6), b = h('<div><p>A pack holds 6 tokens. Tap to choose what to carry. The rest stays on the tile.</p><div class="pickrow lootrow"></div><p class="dim"></p></div>'), R = b.querySelector('.lootrow');
    const draw = () => { const n = keep.filter(Boolean).length; R.innerHTML = ''; q.pool.forEach((r, i) => { const e = h(`<button class="res ${keep[i] ? 'chosen' : ''}" aria-pressed="${keep[i]}">${tokenSVG(r)}</button>`); e.onclick = () => { if (!keep[i] && n >= 6) return this.toast('Pack is full. Drop something first'); sfx('pick'); keep[i] = !keep[i]; draw(); }; R.append(e); }); b.lastElementChild.textContent = `${n} of 6 carried`; }; draw();
    return this.modal({ title: 'Swap or drop', who: p, body: b, dock: true, buttons: [{ t: 'Done', c: 'gold', v: () => q.pool.filter((_, i) => keep[i]) }] });
  }

  // ---------- presentation ----------
  float(w, html, c = '') { const s = this.w.pawnHead(w), e = h(`<div class="float ${c}" style="left:${s.x}px;top:${s.y}px">${html}</div>`); $('#tags').append(e); setTimeout(() => e.remove(), 1300); }
  addLog(e) { const p = e.p != null ? this.g.P(e.p) : null, L = $('#log'); L.append(h(`<p class="t-${e.tone || 0}">${p ? `<b style="color:${FACTIONS[p.faction].light}">${p.name}</b> ` : ''}${esc(e.text)}</p>`)); while (L.children.length > 4) L.firstChild.remove(); }
  async dice({ rolls, kind, mute }) {
    sfx('dice'); const D = $('#dice'), sp = this.w.speed, ms = 900 / sp, pips = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }, R = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] };
    D.innerHTML = rolls.map((r, i) => `${i ? '<em class="vs">vs</em>' : ''}<div class="dw">${kind === 'move' ? '' : `<span class="dn">${r.as ? icon('skull') : this.face(r.p)}${r.as || r.p.name}</span>`}<div class="cube-p"><div class="cube" style="--ms:${ms}ms">${[1, 6, 2, 5, 3, 4].map(v => `<i class="f${v}">${Array.from({ length: 9 }, (_, k) => `<s class="${pips[v].includes(k) ? 'o' : ''}"></s>`).join('')}</i>`).join('')}</div></div><span class="dr"></span></div>`).join(''); D.className = 'show k-' + kind; void D.offsetWidth;
    D.querySelectorAll('.cube').forEach((c, i) => { const [x, y] = R[rolls[i].v], s = i % 2 ? -1 : 1; c.style.transform = `rotateX(${x + 720 * s}deg) rotateY(${y + 720}deg)`; }); await this.w.wait(1000); sfx('hop');
    const t = r => r.v + (r.mod || 0); D.querySelectorAll('.dr').forEach((e, i) => { const r = rolls[i]; let x = r.mod ? `${r.v}+${r.mod} = ${t(r)}` : ''; if (r.need) { const ok = r.v >= r.need; x = kind === 'siege' ? (i ? (ok ? 'Returns fire!' : 'Missed') : ok ? 'Direct hit!' : 'Missed') : ok ? 'Success' : 'Failed'; e.className = 'dr ' + (ok ? 'ok' : 'no'); } else if (rolls.length > 1) { const o = t(rolls[1 - i]); x = `${r.mod ? x + '. ' : ''}${t(r) > o ? 'Wins' : t(r) < o ? 'Loses' : 'Tie, roll again'}`; e.className = 'dr ' + (t(r) > o ? 'ok' : t(r) < o ? 'no' : ''); } else if (kind === 'move') x = ''; e.textContent = x; });
    if (mute) D.append(h('<span class="mute">Their guns are offline</span>')); await this.w.wait(kind === 'move' ? 500 : 1150); D.className = '';
  }
  async showCard(p, key) { sfx('play'); const b = h(`<div class="played"><div class="by">${this.face(p)}<span>${nm(p)} plays</span></div></div>`); b.append(cardEl(key)); $('#stage').append(b); await this.w.wait(1250); b.classList.add('burn'); await this.w.wait(380); setTimeout(() => b.remove(), 350); }
  async fx(name, d) {
    const g = this.g, cpu = d.p && d.p.ctrl !== 'human';
    switch (name) {
      case 'turn': {
        const humans = g.players.filter(p => p.ctrl === 'human' && p.alive); this.sel = null; this.pick = null; this.w.speed = cpu ? 1.5 * this.speed : 1;
        if (!cpu) { if (humans.length > 1) { this.hideHand = true; this.refresh(); const here = await this.modal({ title: `Pass to ${d.p.name}`, who: d.p, body: '<p>Everyone else, look away.</p>', buttons: [{ t: 'Not here, CPU plays', v: 0 }, { t: 'I am ready', v: 1, c: 'gold' }] }); this.hideHand = false; if (!here) { this.seat(d.p, 'cpu'); this.w.speed = 1.5 * this.speed; this.hint(`The CPU plays for ${d.p.name}`, d.p); return this.refresh(); } } this.view = d.p.id; sfx('turn'); this.banner('Your turn', d.p); } else if (!humans.length) this.view = d.p.id;
        this.hint(cpu ? `${nm(d.p)} is on the move` : '', d.p); this.refresh(); return;
      }
      case 'draw': if (d.p.id === this.view) { this.refresh(); return this.w.wait(d.why === 'turn' ? 350 : 700); } this.refresh(); return;
      case 'hand': if (d.burned && d.p.id === this.view) sfx('bad'); this.refresh(); return this.w.wait(200);
      case 'card': this.refresh(); return this.showCard(d.p, d.card);
      case 'gain': this.float(d.pawn, `+${d.n}${tokenSVG(d.res)}`); sfx('pick'); this.refresh(); return;
      case 'pickup': if (d.got.length) { this.float(d.pawn, `+${d.got.length === 1 ? tokenSVG(d.got[0]) : d.got.length}`); sfx('pick'); } this.refresh(); return;
      case 'lose': this.float(d.pawn, `-1${tokenSVG(d.res)}`, 'bad'); this.refresh(); return;
      case 'bank': sfx('bank'); this.refresh(); return;
      case 'dice': return this.dice(d);
      case 'event': { sfx('event'); const E = EVENTS[d.id], o = (x, i) => `<button class="opt" disabled><b>${x[0]}</b><span>${x[1]}</span></button>`; const e = this.ev = h(`<div class="event"><h2>${this.face(d.p)}<span>${cpu ? nm(d.p) + ' finds' : 'World event'}</span></h2><div class="evrow">${o(E.a, 0)}<div class="evc"></div>${o(E.b, 1)}</div></div>`); const c = cardEl(d.id, 'event'); c.classList.add('deal'); e.querySelector('.evc').append(c); $('#stage').append(e); return this.w.wait(cpu ? 1300 : 600); }
      case 'eventPick': { const e = this.ev; e.classList.remove('live'); e.querySelectorAll('.opt')[d.b ? 1 : 0].classList.add('chosen'); await this.w.wait(cpu ? 900 : 450); e.classList.add('bye'); setTimeout(() => e.remove(), 250); return; }
      case 'kill': this.float(d.pawn, icon('skull'), 'bad'); this.refresh(); return;
      case 'damage': this.refresh(); this.banner(`${nm(d.p)} loses ${d.n} HP`, d.p, 'bad'); return;
      case 'override': this.banner(`${d.p.name} bunker offline`, d.p, 'bad'); return;
      case 'eliminate': this.banner(`${nm(d.p)} has fallen`, d.p, 'bad'); this.refresh(); return;
      case 'orbital': this.banner('Orbital Strike', d.p, 'bad'); return;
      case 'round': this.refresh(); return;
      case 'win': return this.ending(d);
      case 'refresh': case 'tunnel': case 'trade': case 'steal': case 'repair': case 'respawn': case 'endTurn': case 'trapSet': this.refresh(); return;
    }
  }
  banner(t, p, c = '') { const e = h(`<div class="banner ${c}" style="--c:${FACTIONS[p.faction].color}">${this.face(p)}<b>${t}</b></div>`); $('#stage').append(e); setTimeout(() => e.remove(), 1700); }
  async ending({ p, how }) {
    const g = this.g; await sleep(600); sfx('win'); this.hint(''); this.w.overview(); const f = FACTIONS[p.faction];
    const v = await this.modal({ title: p.ctrl === 'human' ? 'The wasteland is yours' : `${p.who ? esc(p.who) : f.name} rules the wasteland`, c: 'wide end', body: `<div class="winner" style="--c:${f.color}">${this.face(p, 'xl')}<p>${how === 'orbital' ? 'The Plasma Cannon fired at full power. Every rival bunker went dark in a single flash.' : 'One by one the other bunkers fell. Only one vault is still locked.'}</p></div><div class="stats">${g.players.map(q => `<div style="--c:${FACTIONS[q.faction].color}">${this.face(q)}<b>${nm(q)}</b><span>${q.hp} HP</span><span>${q.kills} kill${q.kills === 1 ? '' : 's'}</span></div>`).join('')}</div><p class="dim">Match lasted ${g.round} round${g.round === 1 ? "" : "s"}.</p>`, buttons: this.net ? [{ t: 'Leave room', v: 0 }, { t: 'Back to the room', v: 1, c: 'gold' }] : [{ t: 'Main menu', v: 0 }, { t: 'Play again', v: 1, c: 'gold' }] }); this.again = v;
  }
}
const dieSVG = () => `<svg class="ic" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="4.500" fill="#c9653a" stroke="#1b1016" stroke-width="1.800"/><g fill="#8ff0e0" stroke="#1b1016" stroke-width=".8"><circle cx="7" cy="7" r="1.900"/><circle cx="17" cy="7" r="1.900"/><circle cx="12" cy="12" r="1.900"/><circle cx="7" cy="17" r="1.900"/><circle cx="17" cy="17" r="1.900"/></g></svg>`;
