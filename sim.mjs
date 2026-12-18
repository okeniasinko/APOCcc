// Headless balance check: node sim.mjs [games]. Also verifies that no token or card is ever created or lost.
import { Game } from './src/engine.js'; import { makeAI } from './src/ai.js';
const N = +process.argv[2] || 200, win = +process.argv[3] || 6;
for (const np of [4, 3, 2]) {
  const how = { attrition: 0, orbital: 0 }, seat = Array(np).fill(0), rounds = []; let stuck = 0, kills = 0;
  for (let i = 0; i < N; i++) {
    const g = new Game({ win, seats: [0, 1, 2, 3].slice(0, np).map(k => ({ faction: k, base: np === 2 ? k * 2 : k, ctrl: 'cpu' })), fx: async n => { if (n === 'round' && g.round > 150) g.halt = true; }, agents: Array.from({ length: np }, () => makeAI(.3 + Math.random() * .6)) });
    const w = await g.run();
    for (const r of 'ESC') { const t = g.bank[r] + g.loot.flat().filter(x => x === r).length + g.players.reduce((s, p) => s + p.vault[r] + p.pawns.reduce((a, w) => a + w.pack.filter(x => x === r).length, 0), 0); if (t !== { E: 36, S: 36, C: 48 }[r]) throw Error('token leak ' + r + t); }
    const cards = g.deck.length + g.discard.length + g.players.reduce((s, p) => s + p.hand.length, 0); if (cards !== 54) throw Error('card leak ' + cards);
    if (!w) { stuck++; continue; } how[g.how]++; seat[w.id]++; rounds.push(g.round); kills += g.players.reduce((a, p) => a + p.kills, 0);
  }
  rounds.sort((a, b) => a - b); const q = f => rounds[Math.floor(rounds.length * f)];
  console.log(`${np} players`, how, 'wins by seat', seat, `rounds 10/50/90%: ${q(.1)}/${q(.5)}/${q(.9)}`, 'unfinished', stuck, 'kills', (kills / N).toFixed(1));
}
