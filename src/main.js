import { NODES } from './board.js';
import { Game } from './engine.js';
import { makeAI } from './ai.js';
import { World } from './world.js';
import { UI } from './ui.js';
import { online, linkedRoom, MOOD } from './online.js';
import { initCards, drawCards, openStudio } from './cards.js';
import { Studio } from './scenes.js';
import { sfx } from './audio.js';
import ASSETS from 'virtual:assets';

const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const SND = { hook: 'beam', kill: 'hit', duelStart: 'hit', damage: 'boom', snipe: 'beam', botShot: 'beam', cannon: 'charge', orbital: 'charge', trap: 'hit', eliminate: 'boom', spawn: 'click', repair: 'bank', trade: 'pick', steal: 'pick', trapSet: 'click', counter: 'beam', siegeStart: 'click', override: 'bad' };

(async () => {
  await Promise.all(['900 20px "Londrina Solid"', '400 20px "Londrina Solid"', '400 16px "Averia Sans Libre"', '700 16px "Averia Sans Libre"'].map(f => document.fonts.load(f))).catch(() => {});
  initCards(ASSETS.art);
  const world = new World(document.querySelector('#world'), { models: ASSETS.models }); await world.init(); openStudio(new Studio(world, world.kit));
  const ui = new UI(world); ui.faces = world.portraits(); ui.logo = ASSETS.art.logo;
  const loop = t => { drawCards(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  document.querySelector('#load').remove();
  const demo = new Game({ seats: [0, 1, 2, 3].map(i => ({ faction: i, base: [3, 1, 2, 0][i], ctrl: 'cpu' })), fx: async () => {}, agents: [] });
  demo.players.forEach((p, i) => { p.pawns[0].node = [20, 47, 70, 88][i]; }); let cfg = null;
  const fx = async (name, d) => {
    if (name === 'log') return ui.addLog(d); if (SND[name]) sfx(SND[name]);
    if (['card', 'dice', 'event', 'eventPick', 'win', 'turn'].includes(name)) { await world.fx(name, d); return ui.fx(name, d); }
    const a = world.fx(name, d), b = ui.fx(name, d); await Promise.all([a, b]);
  };
  /** Clears whatever a match left on screen. */
  const tidy = () => { document.querySelector('#layer').innerHTML = ''; document.querySelector('#stage').innerHTML = ''; document.querySelector('#dice').className = ''; ui.tq = null; ui.np = null; ui.hideHand = false; world.highlight(new Set()); world.firing = false; world.speed = 1; world.tweens.clear(); backdrop(); };
  const backdrop = () => { world.setup(demo); world.user = 0; world.target.set(0, 0, 3); world.zoom = world.dist = 62; };
  ui.mkAI = f => makeAI(MOOD[f]); let room = linkedRoom(); window.APOC = { world, ui, NODES };
  while (true) {
    if (!ui.again) { backdrop(); document.body.classList.add('at-title'); if (room) { const r = room; room = ''; ui.seats ||= ['human', 'cpu', 'cpu', 'cpu']; await online(ui, world, fx, tidy, r); ui.again = 0; continue; } cfg = await ui.title(); if (cfg.online) { await online(ui, world, fx, tidy); ui.again = 0; continue; } }
    ui.again = 0; const { seats, win } = cfg; const p1 = seats.filter(s => s.ctrl === 'human').sort((a, b) => a.faction - b.faction)[0], first = p1 ? seats.indexOf(p1) : 0; const order = [...seats.slice(first), ...seats.slice(0, first)];
    const g = new Game({ seats: order, win, fx, agents: order.map(s => s.ctrl === 'human' ? ui.agent : ui.mkAI(s.faction)) });
    world.setup(g); world.overview(); ui.start(g, 0); ui.mini.reset(); window.APOC = { g, world, ui, NODES };
    let quit; const q = new Promise(r => quit = r); ui.onquit = () => { document.body.classList.remove('picking'); g.halt = true; quit(); };
    await Promise.race([g.run(), q]); tidy();
  }
})();
