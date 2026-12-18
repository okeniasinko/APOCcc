// Playing together on different devices. The server keeps the dice seed and the list of choices people made;
// every device runs the whole match itself from those, so all of them see the same game.
import { FACTIONS } from './data.js';
import { Game } from './engine.js';
import { makeAI } from './ai.js';
import { icon } from './icons.js';
import { sfx, unlock } from './audio.js';

/* global __VER__ */
const VER = __VER__, HOME = 'https://apoc-scavengers.okeniasinko.workers.dev', here = /^https?:$/.test(location.protocol) && !/claude/.test(location.hostname);
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[<&>"]/g, c => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' }[c])), el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const store = { get: k => { try { return localStorage.getItem('apoc.' + k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem('apoc.' + k, v); } catch {} } };
const myKey = () => { let k = store.get('key') || myKey.k; if (!k) { k = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); myKey.k = k; store.set('key', k); } return k; };
const address = code => { try { history.replaceState(null, '', code ? '?room=' + code : location.pathname); } catch {} };
export const linkedRoom = () => here ? (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) : '';
export const MOOD = [.45, .8, .6, .7];

// ---------- shared rules of a match ----------
const dice = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Seat order: around the table, starting from a random faction. */
export const order = room => { const L = room.seats.map((s, i) => ({ faction: i, base: [3, 1, 2, 0][i], kind: s.kind })).filter(s => s.kind !== 'off').sort((a, b) => a.base - b.base), k = room.seed % L.length; return [...L.slice(k), ...L.slice(0, k)]; };
/** Scavengers and players inside a choice are sent as their numbers. */
const pack = v => v == null || typeof v !== 'object' ? v ?? null : Array.isArray(v) ? v.map(pack) : v.pack && 'owner' in v ? { $w: v.id } : v.vault ? { $p: v.id } : Object.fromEntries(Object.entries(v).filter(([, x]) => x != null).map(([k, x]) => [k, pack(x)]));
const unpack = (v, g) => v == null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(x => unpack(x, g)) : '$w' in v ? g.players[v.$w >> 1]?.pawns[v.$w & 1] : '$p' in v ? g.players[v.$p] : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x, g)]));
/** A fingerprint of the board, to notice if two devices ever disagree. */
const print = g => { const s = JSON.stringify([g.cur, g.round, g.bank, g.deck.length, g.loot, g.traps, g.ctx.roll, g.players.map(p => [p.hp, p.vault, p.hand, p.skip, p.off, p.pawns.map(w => [w.node, w.prev, w.pack])])]); let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; };

// ---------- connection ----------
class Net {
  constructor(code, name) { this.code = code; this.name = name; this.room = null; this.logs = new Map(); this.waiters = []; this.subs = new Set(); this.tries = 0; this.connect(); this.beat = setInterval(() => this.pulse(), 5000); this.wake = () => { if (!document.hidden) this.pulse(true); }; document.addEventListener('visibilitychange', this.wake); addEventListener('online', this.wake); this.drop = () => { this.up = false; this.change(); }; addEventListener('offline', this.drop); }
  connect() {
    if (this.dead) return; clearTimeout(this.again); const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${this.code}`); this.heard = Date.now();
    ws.onopen = () => { const g = this.room ? this.room.game : 0; this.send({ t: 'hi', key: myKey(), name: this.name, g, have: this.log(g).length }); };
    ws.onmessage = e => { if (ws !== this.ws) return; this.heard = Date.now(); if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.t === 'room') { this.tries = 0; this.up = true; this.room = m; for (const w of [...this.waiters]) if (m.game !== w.g || m.phase !== 'play') this.settle(w, null); this.change(); } else if (m.t === 'moves') { const L = this.log(m.g); m.list.forEach((x, i) => { if (m.from + i === L.length) L.push(x); }); for (const w of [...this.waiters]) if (w.g === m.g && L[w.i]) this.settle(w, L[w.i]); } };
    ws.onclose = e => { if (ws !== this.ws || this.dead) return; this.up = false; const why = { 4000: 'left', 4001: 'elsewhere', 4003: 'bad', 4004: 'none', 4009: 'full' }[e.code]; if (why) return this.end(why); this.change(); if (!this.room && this.tries > 4) return this.end('offline'); this.again = setTimeout(() => this.connect(), Math.min(8000, 400 * 1.8 ** this.tries++)); };
  }
  /** Keeps the line alive, and redials if it went silent (phones drop it when they sleep). */
  pulse(now) { if (this.dead) return; const st = this.ws.readyState, quiet = Date.now() - this.heard; if ((st !== 3 && quiet > 21e3) || (now && (st > 1 || !this.up))) this.redial(); else if (st === 1 && (quiet > 8e3 || now)) this.ws.send('ping'); }
  redial() { const ws = this.ws; ws.onclose = ws.onmessage = ws.onopen = null; try { ws.close(); } catch {} if (this.up) { this.up = false; this.change(); } this.connect(); }
  send(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  log(g) { if (!this.logs.has(g)) this.logs.set(g, []); return this.logs.get(g); }
  settle(w, v) { this.waiters.splice(this.waiters.indexOf(w), 1); w.ok(v); }
  wait(g, i) { const L = this.log(g); if (L[i]) return Promise.resolve(L[i]); if (this.dead || this.room.game !== g || this.room.phase !== 'play') return Promise.resolve(null); return new Promise(ok => this.waiters.push({ g, i, ok })); }
  change() { for (const f of [...this.subs]) f(); }
  /** Resolves once `f` returns something truthy, checking after every change. */
  until(f) { return new Promise(ok => { const go = () => { const v = f(); if (v) { this.subs.delete(go); ok(v); } }; this.subs.add(go); go(); }); }
  end(why) { if (this.dead) return; this.dead = why; clearInterval(this.beat); clearTimeout(this.again); document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake); removeEventListener('offline', this.drop); const ws = this.ws; ws.onclose = null; setTimeout(() => ws.close(), 150); for (const w of [...this.waiters]) this.settle(w, null); this.change(); }
  leave() { this.send({ t: 'leave' }); this.end('left'); }
}
const WHY = { none: 'That room does not exist any more. Check the code, or make a new room.', full: 'That room is full.', offline: 'Could not reach the game server. Check your connection and try again.', elsewhere: 'You opened this room in another tab or device, so this one stopped.', bad: 'Could not join that room. Please try again.' };

// ---------- screens ----------
/** Name, then make a room or join one. Resolves to { code, name } or null to go back. */
function door(ui, code, err) {
  const T = $('#title'); T.hidden = false; T.className = 'net'; $('#hud').hidden = true; document.body.className = 'at-title';
  return new Promise(ok => {
    T.innerHTML = `<img class="logo" src="${ui.logo}" alt="APOC Scavengers"><div class="panel"><h2><span>Play online</span></h2><form class="joinbox"><label>Your name<input id="nm" maxlength="14" autocomplete="nickname" enterkeyhint="done" value="${esc(store.get('name'))}"></label>${code ? `<button class="btn gold big" id="jn" type="submit">Join room ${code}</button>` : `<button class="btn gold big" id="mk" type="submit">Make a room</button><p class="or">or join a friend's room</p><div class="cd"><label>Room code<input id="cd" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(store.get('room'))}"></label><button class="btn teal" id="jn" type="button">Join</button></div>`}<p class="err" role="alert">${err ? esc(err) : ''}</p></form></div><div class="row"><button class="btn" id="bk">Back</button></div>`;
    const name = $('#nm'), fail = t => { $('.joinbox .err').textContent = t; }, busy = b => T.querySelectorAll('.joinbox .btn').forEach(x => { x.disabled = b; });
    const ready = () => { unlock(); const n = name.value.trim(); if (!n) { fail('Type your name first, so friends know who you are.'); name.focus(); return null; } store.set('name', n); return n; };
    const join = c => { const n = ready(); if (!n) return; c = c.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length !== 5) return fail('A room code has 5 letters.'); sfx('click'); ok({ code: c, name: n }); };
    const make = async () => { const n = ready(); if (!n) return; sfx('click'); busy(true); fail(''); try { const r = await fetch('/api/rooms', { method: 'POST' }), j = await r.json(); if (!j.code) throw 0; ok({ code: j.code, name: n }); } catch { busy(false); fail(WHY.offline); } };
    T.querySelector('form').onsubmit = e => { e.preventDefault(); const c = $('#cd'); code ? join(code) : c && document.activeElement === c ? join(c.value) : make(); }; if (!code) $('#jn').onclick = () => join($('#cd').value); $('#bk').onclick = () => { sfx('click'); ok(null); }; if (!name.value && matchMedia('(hover:hover)').matches) name.focus();
  });
}
async function share(ui, code) {
  const url = location.origin + '/?room=' + code; if (navigator.share && matchMedia('(pointer:coarse)').matches) try { return await navigator.share({ title: 'APOC Scavengers', text: `Join my APOC Scavengers room ${code}`, url }); } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); ui.toast('Link copied. Paste it to your friends'); } catch { ui.modal({ title: 'Send this link', body: `<p style="user-select:text;-webkit-user-select:text">${esc(url)}</p>`, buttons: [{ t: 'Done', v: 1, c: 'gold' }] }); }
}
/** The room before a match. Resolves when the match starts, or the player leaves. */
async function lobby(ui, net) {
  const T = $('#title'); T.hidden = false; T.className = 'net'; $('#hud').hidden = true; document.body.className = 'at-title'; let out = false;
  const draw = () => {
    if (out || !net.room || net.room.phase !== 'lobby') return; const r = net.room, host = r.host === r.you, n = r.seats.filter(s => s.kind !== 'off').length, seated = r.seats.some(s => s.pid === r.you), watch = r.people.filter(p => !r.seats.some(s => s.pid === p.id));
    T.innerHTML = `<img class="logo" src="${ui.logo}" alt="APOC Scavengers"><div class="codebox"><small>Room code</small><b class="code">${r.code}</b></div><div class="row"><button class="btn teal" id="sh">${icon('people')}Invite friends</button></div>
    <div class="seats">${r.seats.map((s, i) => { const f = FACTIONS[i], me = s.pid === r.you; return `<div class="seat ${s.kind} ${me ? 'me' : ''} ${s.on ? '' : 'gone'}" style="--c:${f.color};--d:${f.dark};--l:${f.light}"><button class="cl" data-i="${i}" ${s.kind === 'human' ? 'disabled' : ''} aria-label="${s.kind === 'human' ? `${f.name}: ${esc(s.name)}` : 'Play as ' + f.name}"><span class="cloth"><img src="${ui.faces[f.id]}" alt=""><b>${f.name}</b><i>${f.motto}</i></span></button><em>${s.kind === 'human' ? (me ? 'You' : esc(s.name)) : s.kind === 'cpu' ? 'CPU' : 'Empty'}</em>${s.kind === 'human' ? `<span class="sw gap">${s.on ? (s.pid === r.host ? 'Host' : 'Ready') : 'Away'}</span>` : host ? `<button class="sw" data-k="${i}">${s.kind === 'cpu' ? 'Remove CPU' : 'Add CPU'}</button>` : '<span class="sw gap">&nbsp;</span>'}</div>`; }).join('')}</div>
    <div class="opts"><div class="pick"><label>Match</label><div class="seg" role="group" aria-label="Match">${[[4, 'Quick raid'], [6, 'Full war']].map(([v, t]) => `<button data-w="${v}" class="${r.win === v ? 'on' : ''}" aria-pressed="${r.win === v}" ${host ? '' : 'disabled'}><b>${t}</b></button>`).join('')}</div></div></div>
    <div class="row">${host ? `<button class="btn gold big" id="go" ${n < 2 || !seated ? 'disabled' : ''}>${n < 2 ? 'Add a rival first' : 'Start the match'}</button>` : `<p class="tag" style="display:block">Waiting for ${esc(r.hostName)} to start</p>`}</div><p class="fine" style="display:block">${net.up ? `Tap a banner marked CPU or Empty to switch faction.${watch.length ? ` Watching: ${esc(watch.map(p => p.name).join(', '))}.` : ''}` : 'Reconnecting…'}</p><div class="row"><button class="btn" id="lv">Leave room</button></div>`;
    T.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { unlock(); sfx('click'); net.send({ t: 'sit', seat: +b.dataset.i }); }); T.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { sfx('click'); const i = +b.dataset.k; net.send({ t: 'kind', seat: i, kind: r.seats[i].kind === 'cpu' ? 'off' : 'cpu' }); }); T.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { sfx('click'); net.send({ t: 'win', win: +b.dataset.w }); });
    $('#sh').onclick = () => { unlock(); share(ui, r.code); }; $('#lv').onclick = () => { sfx('click'); net.leave(); }; if ($('#go')) $('#go').onclick = () => { unlock(); sfx('turn'); net.send({ t: 'start', ver: VER }); };
  };
  net.subs.add(draw); draw(); await net.until(() => net.dead || net.room.phase === 'play'); out = true; net.subs.delete(draw);
}

// ---------- the match ----------
/** One run of the match on this device. Returns 'over', 'quit', 'moved' (the room went on without us) or 'resync'. */
async function match(ui, world, net, show) {
  const R = net.room, G = R.game, log = net.log(G), L = order(R), mine = L.findIndex(s => R.seats[s.faction].pid === R.you), bar = $('#netbar'); let g, at = 0, ff = log.length > 0, lastEvent = null, end = 'over', stop;
  const stopped = new Promise(r => { stop = r; }), seat = p => net.room.seats[p.faction], ai = L.map(s => makeAI(MOOD[s.faction])), quit = why => { if (end === 'over') end = why; g.halt = true; stop(); };
  const say = (t, btn, f) => { const k = t ? t + (btn || '') : ''; if (bar.k === k) return; bar.k = k; bar.hidden = !t; bar.innerHTML = t ? `<span>${t}</span>` : ''; if (btn) { const b = el(`<button class="btn gold">${btn}</button>`); b.onclick = () => { sfx('click'); f(); }; bar.append(b); } };
  const people = () => { for (const p of g.players) { const s = seat(p); p.who = s.kind === 'human' ? s.name : ''; p.away = s.away; } };
  /** Shows the board as it is now, after skipping ahead without pictures. */
  const resume = async (p, q) => { ff = false; $('#stage').innerHTML = ''; $('#dice').className = ''; world.tweens.clear(); world.firing = false; people(); world.setup(g); world.sync(); ui.start(g, mine < 0 ? g.cur : mine); ui.mini.reset(); world.speed = p && p.id === mine ? 1 : 1.5 * ui.speed; if (q && q.type === 'event') await ui.fx('event', lastEvent); else if (p && p.id === mine && g.me === p) ui.banner('Your turn', p); };
  const fx = async (name, d) => { if (name === 'event') lastEvent = d; if (name === 'turn' && log.length - at > 12) ff = true; if (ff) { if (name !== 'win') return; await resume(); } return show(name, d); };
  const ask = async (_, p, q) => {
    const i = at; if (!log[i] && ff) await resume(p, q); let m = log[i];
    if (!m) m = await decide(i, p, q); if (g.halt) return null; if (!m) { quit('moved'); return null; } at++;
    if (m.s !== p.faction || (!m.cpu && m.h !== print(g))) { console.warn('out of step at', i); quit('resync'); return null; }
    return m.cpu ? ai[p.id](g, p, q) : unpack(m.a, g);
  };
  /** Waits for the choice everyone will use. If it is ours, asks here and sends it. */
  const decide = async (i, p, q) => {
    const me = p.id === mine, t0 = Date.now(), got = net.wait(G, i), base = { t: 'move', g: G, i, seat: p.faction }; let open = false, sent = null, late = 0, over = false;
    const step = () => {
      if (over || g.halt) return; const s = seat(p), now = Date.now(), name = esc(s.name);
      if (s.away) { if (open) { open = false; ui.cancel(); } sent = null; ui.hint(me ? 'The computer is playing for you' : `${name} is away. The CPU plays`, p); if (now - late > 2500) { late = now; net.send({ ...base, cpu: 1 }); } return; }
      if (me) { if (sent) { if (now - late > 3000) { late = now; net.send(sent); } } else if (!open) { open = true; if (q.type === 'event' && !ui.ev) return; const h = print(g); ui.agent(g, p, q).then(a => { if (open && !over) { open = false; sent = { ...base, a: pack(a), h }; late = Date.now(); net.send(sent); } }); } return; }
      if (g.me !== p) ui.hint(`Waiting for ${name}`, p);
      const away = () => net.send({ t: 'away', seat: p.faction, i }); if (!s.on && now - late > 3000) { late = now; away(); }
      wait = !s.on ? [`${name} lost the connection`] : now - t0 > 42e3 && mine >= 0 ? [`Still waiting for ${name}`, 'Let the CPU play', away] : null; status();
    };
    net.subs.add(step); const tick = setInterval(step, 1000); step(); const m = await Promise.race([got, stopped]); over = true; clearInterval(tick); net.subs.delete(step); wait = null; status(); if (open) ui.cancel(); return m || null;
  };
  let wait = null; const status = () => { if (!net.up) return say('Connection lost. Reconnecting…'); if (mine >= 0 && net.room.seats[L[mine].faction].away && g.players[mine].alive) return say('The computer is playing for you', 'Take over', () => net.send({ t: 'back' })); say(...(wait || [''])); };
  g = new Game({ seats: L.map((s, i) => ({ ...s, ctrl: i === mine ? 'human' : s.kind === 'cpu' ? 'cpu' : 'remote' })), win: R.win, rng: dice(R.seed), fx, agents: L.map((s, i) => s.kind === 'cpu' ? ai[i] : ask) });
  $('#title').hidden = true; document.body.className = 'in-game'; people(); world.setup(g); world.overview(); ui.start(g, Math.max(0, mine)); ui.mini.reset(); window.APOC = { ...window.APOC, g, world, ui, net };
  const upd = () => { if (net.dead) return quit('dead'); people(); ui.refresh(); status(); }; net.subs.add(upd); status();
  ui.net = { people: () => ui.modal({ title: 'Who is playing', body: `<div class="seating">${g.players.map(p => { const s = seat(p); return `<div class="sr ${p.alive ? '' : 'dead'}" style="--c:${FACTIONS[p.faction].color}">${ui.face(p)}<b>${s.kind === 'cpu' ? 'CPU' : esc(s.name)}</b><span>${!p.alive ? 'Out' : s.kind === 'cpu' ? FACTIONS[p.faction].short : s.away ? 'Away, CPU plays' : s.on ? 'Playing' : 'Reconnecting'}</span></div>`; }).join('')}</div><p>Room <b>${R.code}</b></p>`, buttons: [{ t: 'Invite to watch', v: 1 }, { t: 'Close', v: 0, c: 'gold' }] }).then(v => v && share(ui, R.code)) };
  ui.onquit = () => { document.body.classList.remove('picking'); quit('quit'); };
  try { await Promise.race([g.run(), stopped]); } catch (e) { console.error(e); end = 'broken'; g.halt = true; stop(); }
  net.subs.delete(upd); ui.net = null; bar.k = null; say(''); return end;
}

/** Everything online, from the door to the last match. Returns when the player goes back to the main menu. */
export async function online(ui, world, show, tidy, code = '') {
  if (!here) { await ui.modal({ title: 'Play online', body: `<p>Online rooms are on the game's website:</p><p><a href="${HOME}" target="_blank" rel="noopener" style="color:#7b2146;font-weight:700">${HOME.slice(8)}</a></p>`, buttons: [{ t: 'Back', v: 0 }] }); return; }
  let err = '', quick = !!code && !!store.get('name');
  while (true) {
    const who = quick ? { code, name: store.get('name') } : await door(ui, code, err); quick = false; if (!who) { address(''); return; }
    const net = new Net(who.code, who.name); await net.until(() => net.dead || net.room);
    if (!net.dead) { address(who.code); store.set('room', who.code); } let fixes = 0;
    while (!net.dead) {
      if (net.room.phase === 'lobby') { fixes = 0; await lobby(ui, net); continue; }
      if (net.room.ver !== VER) { const v = await ui.modal({ title: 'The game was updated', body: '<p>Refresh to load the version this match is using.</p>', buttons: [{ t: 'Leave', v: 0 }, { t: 'Refresh', v: 1, c: 'gold' }] }); if (v) { location.reload(); return new Promise(() => {}); } net.leave(); break; }
      const game = net.room.game, end = await match(ui, world, net, show); tidy();
      if (end === 'quit') { net.leave(); break; } if (net.dead) break;
      if (end === 'resync' && fixes++ < 2) continue;
      if (end === 'resync' || end === 'broken') { await ui.modal({ title: 'This match broke', body: '<p>Sorry, something went wrong in the match. You can go back to the room and start a new one.</p>', buttons: [{ t: 'Back to the room', v: 1, c: 'gold' }] }); net.send({ t: 'lobby', g: game }); }
      if (end === 'over') { const a = ui.again; ui.again = 0; if (!a) { net.leave(); break; } net.send({ t: 'lobby', g: game }); }
      if (end === 'over' || end === 'resync' || end === 'broken') { let k = 0; const again = setInterval(() => { if (k++ < 20) net.send({ t: 'lobby', g: game }); }, 2000); await net.until(() => net.dead || net.room.game !== game || net.room.phase === 'lobby'); clearInterval(again); }
    }
    $('#title').className = ''; if (net.dead === 'left') { address(''); return; } err = WHY[net.dead] || ''; code = net.dead === 'elsewhere' || net.dead === 'offline' ? who.code : ''; if (!code) address('');
  }
}
