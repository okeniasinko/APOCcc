// Online rooms. A room knows who sits where, the dice seed, and the ordered list of choices people made.
// Every phone runs the same rules from the same seed and list, so nothing else has to be sent, and rejoining is a replay.
import { DurableObject } from 'cloudflare:workers';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ', CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{5}$/, KEY = /^[a-z0-9-]{16,64}$/i;
const MAX_PEOPLE = 12, MAX_MOVES = 6000, MAX_MSG = 3000, IDLE = 40e3, GONE = 12e3, HOST_GONE = 90e3, EXPIRE = 24 * 3600e3;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url), from = req.headers.get('origin');
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (from && new URL(from).host !== url.host) return json({ error: 'origin' }, 403);
    if (url.pathname === '/api/rooms' && req.method === 'POST') {
      for (let i = 0; i < 6; i++) { const code = [...crypto.getRandomValues(new Uint32Array(5))].map(n => LETTERS[n % LETTERS.length]).join(''); if (await env.ROOMS.getByName(code).create(code)) return json({ code }); }
      return json({ error: 'busy' }, 503);
    }
    const m = url.pathname.match(/^\/api\/rooms\/([A-Z]{5})$/);
    if (m && CODE.test(m[1])) { if (req.headers.get('upgrade') !== 'websocket') return json({ open: await env.ROOMS.getByName(m[1]).open() }); return env.ROOMS.getByName(m[1]).fetch(req); }
    return json({ error: 'not found' }, 404);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.rate = new WeakMap(); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.r = await ctx.storage.get('room') || null; this.moves = []; if (this.r) { this.table(); this.moves = ctx.storage.sql.exec('SELECT body FROM moves ORDER BY i').toArray().map(x => JSON.parse(x.body)); } });
  }
  table() { this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS moves (i INTEGER PRIMARY KEY, body TEXT NOT NULL)'); }
  async save() { await this.ctx.storage.put('room', this.r); }
  async create(code) {
    if (this.r) return false;
    this.r = { code, phase: 'lobby', host: null, next: 1, people: {}, seats: [0, 1, 2, 3].map(() => ({ kind: 'cpu', pid: null, away: false })), win: 4, seed: 0, game: 0, ver: '', last: Date.now() };
    this.table(); await this.save(); await this.ctx.storage.setAlarm(Date.now() + 3600e3); return true; // a room nobody enters is gone in an hour
  }
  async open() { return !!this.r; }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    if (!this.r) { server.accept(); server.close(4004, 'no room'); return new Response(null, { status: 101, webSocket: client }); }
    this.ctx.acceptWebSocket(server); return new Response(null, { status: 101, webSocket: client });
  }

  // ---------- who is here ----------
  pid(ws) { return ws.deserializeAttachment()?.pid ?? null; }
  sockets(pid) { return this.ctx.getWebSockets().filter(w => w.readyState === 1 && this.pid(w) != null && (pid == null || this.pid(w) === pid)); }
  /** Connected, and (once it has pinged) heard from lately. Phones that fall asleep never say goodbye. */
  on(pid) { return this.sockets(pid).some(w => { const t = Math.max(this.ctx.getWebSocketAutoResponseTimestamp(w)?.getTime() || 0, w.deserializeAttachment().at || 0); return Date.now() - t < 50e3; }); }
  seatOf(pid) { return this.r.seats.findIndex(s => s.kind === 'human' && s.pid === pid); }
  view(pid) {
    const r = this.r, name = id => Object.values(r.people).find(p => p.id === id)?.name || '';
    return { t: 'room', code: r.code, you: pid, host: r.host, hostName: name(r.host), phase: r.phase, win: r.win, seed: r.seed, game: r.game, ver: r.ver,
      seats: r.seats.map(s => ({ kind: s.kind, pid: s.pid, name: s.pid ? name(s.pid) : '', on: s.pid ? this.on(s.pid) : true, away: s.away })),
      people: Object.values(r.people).filter(p => this.on(p.id)).map(p => ({ id: p.id, name: p.name })) };
  }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch {} }
  tell() { for (const w of this.sockets()) this.send(w, this.view(this.pid(w))); }

  // ---------- messages ----------
  async webSocketMessage(ws, text) {
    if (typeof text !== 'string' || text.length > MAX_MSG || !this.r) return;
    const q = this.rate.get(ws) || { n: 0, t: Date.now() }; if (Date.now() - q.t > 10e3) { q.n = 0; q.t = Date.now(); } if (++q.n > 120) return ws.close(4008, 'too fast'); this.rate.set(ws, q);
    let m; try { m = JSON.parse(text); } catch { return; } if (!m || typeof m !== 'object') return;
    const r = this.r, now = Date.now();
    if (m.t === 'hi') return this.hello(ws, m);
    const pid = this.pid(ws); if (pid == null) return; const host = pid === r.host, mine = this.seatOf(pid), lobby = r.phase === 'lobby', seat = Number.isInteger(m.seat) ? r.seats[m.seat] : null;
    switch (m.t) {
      case 'name': { const p = Object.values(r.people).find(p => p.id === pid); p.name = clean(m.name) || p.name; break; }
      case 'sit': if (!lobby || !seat || (seat.kind === 'human' && seat.pid !== pid)) return; if (mine >= 0) r.seats[mine] = { kind: 'cpu', pid: null, away: false }; r.seats[m.seat] = { kind: 'human', pid, away: false }; break;
      case 'kind': if (!lobby || !host || !seat || seat.kind === 'human' || !['cpu', 'off'].includes(m.kind)) return; seat.kind = m.kind; break;
      case 'win': if (!lobby || !host || ![4, 6].includes(m.win)) return; r.win = m.win; break;
      case 'start': {
        const n = r.seats.filter(s => s.kind !== 'off').length; if (!lobby || !host || n < 2 || !r.seats.some(s => s.kind === 'human')) return;
        this.moves = []; this.ctx.storage.sql.exec('DELETE FROM moves'); r.phase = 'play'; r.game++; r.began = now; r.seed = crypto.getRandomValues(new Uint32Array(1))[0]; r.ver = String(m.ver || '').slice(0, 24); for (const s of r.seats) s.away = s.kind === 'human' && !this.on(s.pid); break;
      }
      case 'move': {
        if (r.phase !== 'play' || m.g !== r.game || m.i !== this.moves.length || m.i >= MAX_MOVES || !seat || seat.kind !== 'human') return;
        if (m.cpu ? !seat.away : seat.pid !== pid) return;
        const e = m.cpu ? { s: m.seat, cpu: 1, at: now } : { s: m.seat, a: m.a ?? null, h: m.h | 0, at: now }; this.moves.push(e); this.ctx.storage.sql.exec('INSERT INTO moves (i, body) VALUES (?, ?)', m.i, JSON.stringify(e));
        for (const w of this.sockets()) this.send(w, { t: 'moves', g: r.game, from: m.i, list: [e] });
        if (!m.cpu && seat.away) { seat.away = false; break; } return;
      }
      case 'away': { // the computer may step in for someone who left, or who has kept everyone waiting
        if (r.phase !== 'play' || !seat || seat.kind !== 'human' || seat.away || mine < 0) return;
        const left = !this.on(seat.pid) && now - (seat.left || 0) > GONE, slow = m.i === this.moves.length && now - Math.max(this.moves.at(-1)?.at || 0, r.began) > IDLE; if (!left && !slow) return; seat.away = true; break;
      }
      case 'back': if (mine < 0 || !r.seats[mine].away) return; r.seats[mine].away = false; break;
      case 'lobby': if (r.phase !== 'play' || m.g !== r.game || mine < 0) return; r.phase = 'lobby'; for (const s of r.seats) s.away = false; break;
      case 'leave': if (mine >= 0) { if (lobby) r.seats[mine] = { kind: 'cpu', pid: null, away: false }; else r.seats[mine].away = true; } if (host) r.host = this.heir(pid); ws.close(4000, 'left'); break;
      default: return;
    }
    r.last = now; await this.save(); this.tell();
  }
  async hello(ws, m) {
    const r = this.r; if (!KEY.test(m.key || '')) return ws.close(4003, 'bad key');
    let p = Object.hasOwn(r.people, m.key) ? r.people[m.key] : null;
    if (!p) { // forget people who hold no seat and are not here, then check for space
      for (const k of Object.keys(r.people)) { const x = r.people[k]; if (this.seatOf(x.id) < 0 && x.id !== r.host && !this.on(x.id)) delete r.people[k]; }
      if (Object.keys(r.people).length >= MAX_PEOPLE) return ws.close(4009, 'full');
      p = r.people[m.key] = { id: r.next++, name: '' };
      if (r.phase === 'lobby') { const i = r.seats.findIndex(s => s.kind === 'cpu'); if (i >= 0) r.seats[i] = { kind: 'human', pid: p.id, away: false }; }
    }
    p.name = clean(m.name) || p.name || 'Scavenger ' + p.id; if (r.host == null) r.host = p.id;
    for (const w of this.sockets(p.id)) if (w !== ws) w.close(4001, 'opened elsewhere');
    ws.serializeAttachment({ pid: p.id, at: Date.now() }); const i = this.seatOf(p.id); if (i >= 0) { r.seats[i].away = false; delete r.seats[i].left; }
    const have = m.g === r.game && Number.isInteger(m.have) && m.have >= 0 ? Math.min(m.have, this.moves.length) : 0;
    r.last = Date.now(); await this.save(); await this.ctx.storage.setAlarm(Date.now() + EXPIRE);
    this.send(ws, { t: 'moves', g: r.game, from: have, list: this.moves.slice(have) }); this.tell();
  }
  heir(not) { const s = this.r.seats.find(s => s.kind === 'human' && s.pid !== not && this.on(s.pid)); return s ? s.pid : this.sockets().map(w => this.pid(w)).find(p => p !== not) ?? null; }

  async webSocketClose(ws) { await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) {
    const pid = this.pid(ws), r = this.r; try { ws.serializeAttachment(null); } catch {} if (pid == null || !r || this.sockets(pid).some(w => w !== ws)) return;
    const i = this.seatOf(pid); if (i >= 0) r.seats[i].left = Date.now(); if (pid === r.host) r.hostLeft = Date.now();
    await this.save(); this.tell(); await this.ctx.storage.setAlarm(Date.now() + (pid === r.host ? HOST_GONE : EXPIRE));
  }
  /** Passes the host role on when the host has been away a while, and wipes rooms nobody uses. */
  async alarm() {
    const r = this.r; if (!r) return;
    if (r.host != null && !this.on(r.host)) { const h = this.heir(r.host); if (h != null) { r.host = h; await this.save(); this.tell(); } }
    if (!this.sockets().length && Date.now() - r.last > (Object.keys(r.people).length ? EXPIRE - 60e3 : 3500e3)) { await this.ctx.storage.deleteAll(); this.r = null; this.moves = []; return; }
    await this.ctx.storage.setAlarm(Date.now() + EXPIRE);
  }
}
const clean = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>&"'`​-‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14).trim();
