// Static game data: factions, resources, cards. Wording follows the original card sheets.
export const RES = ['E', 'S', 'C'];
export const RES_NAME = { E: 'Energy', S: 'Supply', C: 'Scrap' };
export const CAP = { E: 36, S: 36, C: 48 };

export const FACTIONS = [
  { id: 'red', name: 'Iron Vanguard', short: 'Vanguard', motto: 'Peace through order', model: 'pawn1', color: '#c9402f', dark: '#7d1f22', light: '#f07a55',
    lore: 'Children of the old military. They believe weak leadership ended the world, and martial law will restart it.' },
  { id: 'yellow', name: 'Gilded Conglomerate', short: 'Gilded', motto: 'Prosperity through commerce', model: 'pawn2', color: '#e2a52c', dark: '#8a5414', light: '#ffd86b',
    lore: 'Heirs of corporate magnates. Every ruin is a market that has not opened yet.' },
  { id: 'green', name: 'Cult of Verdant Seed', short: 'Verdant', motto: 'Survival through adaptation', model: 'pawn3', color: '#6f9a45', dark: '#34521f', light: '#b4d36a',
    lore: 'They left the bunkers and let the Glow-Vines in. Humanity must change, or be composted.' },
  { id: 'blue', name: 'Archivists of New Horizon', short: 'Archivists', motto: 'Future through knowledge', model: 'pawn1', color: '#3f86a8', dark: '#1d4560', light: '#8fd0dc',
    lore: 'Scientists digging for lost A.P.O.C. machines. The cannon is simply the best argument for peace.' },
];

// type: move | attack | defend | trick.   when: turn (play on your turn) | siege | react | foe
export const ACTIONS = {
  sprint:    { t: 'Sprint', type: 'move', n: 3, when: 'pre', big: '+2', fx: 'speed', text: 'Add +2 to your movement roll for the turn.' },
  adrenaline:{ t: 'Adrenaline', s: 'Rush', type: 'move', n: 3, when: 'pre', big: '+1d6', fx: 'ember', text: 'Roll an extra die for movement. But you cannot start PvP, siege or trade this turn.' },
  uturn:     { t: 'U-Turn', type: 'move', n: 3, when: 'rolled', big: '180°', fx: 'speed', text: 'Change your movement direction after your initial roll.' },
  march:     { t: 'Forced', s: 'March', type: 'move', n: 3, when: 'pre', big: '+3', fx: 'dust', text: 'Discard 1 Supply from your pack to move up to 3 additional spaces.' },
  grapple:   { t: 'Grappling', s: 'Hook', type: 'move', n: 3, when: 'turn', big: 'SKIP', fx: 'dust', text: 'Instantly skip over any 1 tile to land on the space beyond it.' },
  smoke:     { t: 'Smoke', s: 'Grenade', type: 'move', n: 3, when: 'pre', big: 'PASS', fx: 'smoke', text: 'Play before moving. Pass through enemy-held tiles without triggering PvP.' },
  bazooka:   { t: 'Bazooka', type: 'attack', n: 3, when: 'siege', big: '1 DMG', fx: 'spark', text: 'Deal 1 extra damage to an opponent\'s bunker during an attack.' },
  hollow:    { t: 'Hollow', s: 'Point Round', type: 'attack', n: 3, when: 'duel', big: '+1', fx: 'ember', text: 'Add +1 to your combat roll in a PvP duel or Mutant Ambush.' },
  sniper:    { t: 'Sniper', s: 'Support', type: 'attack', n: 2, when: 'turn', big: 'KILL', fx: 'spark', text: 'Defeat any enemy scavenger up to 4 tiles away. They drop all loot and respawn. Cannot target bunkers.' },
  emp:       { t: 'EMP', s: 'Grenade', type: 'attack', n: 2, when: 'siege', big: 'MUTE', fx: 'volt', text: 'Play when attacking a bunker to disable its retaliation for that combat.' },
  plating:   { t: 'Reinforced', s: 'Plating', type: 'defend', n: 3, when: 'react', big: '-1 DMG', fx: 'spark', text: 'Reaction. Negate 1 point of incoming damage to your bunker.' },
  shield:    { t: 'Scrap', s: 'Shield', type: 'defend', n: 3, when: 'react', big: '-1 DMG', fx: 'dust', text: 'Prevent 1 incoming damage from an attack or a hazardous event. Useless against the cannon.' },
  stim:      { t: 'Stim', s: 'Pack', type: 'defend', n: 3, when: 'react', big: 'SAVE', fx: 'ember', text: 'Prevent 1 damage to your scavenger. No respawn, no loot drop.' },
  jammed:    { t: 'Jammed', s: 'Weapon', type: 'defend', n: 3, when: 'react', big: 'REROLL', fx: 'spark', text: 'When attacked in PvP, the attacker must reroll if their die beats yours.' },
  false:     { t: 'False', s: 'Coordinates', type: 'trick', n: 3, when: 'foe', big: 'PUSH 1', fx: 'glitch', text: 'Play on an opponent\'s turn. Move one of their scavengers 1 space before they move.' },
  trap:      { t: 'Booby', s: 'Trap', type: 'trick', n: 3, when: 'turn', big: 'STOP', fx: 'dust', text: 'Place on your current tile. The next opponent to enter stops dead and their turn ends.' },
  sabotage:  { t: 'Sabotage', type: 'trick', n: 3, when: 'turn', big: 'STEAL', fx: 'gas', text: 'Steal 1 resource of your choice from an opponent\'s vault. Only inside their vicinity zone.' },
  pack:      { t: 'Scavenger\'s', s: 'Pack', type: 'trick', n: 3, when: 'turn', big: '3 › 1', fx: 'glow', text: 'Look at the top 3 action cards. Keep 1, put the rest under the deck.' },
  override:  { t: 'System', s: 'Override', type: 'trick', n: 2, when: 'turn', big: 'OFF', fx: 'volt', text: 'Disable a rival bunker until the end of their next turn: no repair, no plating, no return fire.' },
};

export const EVENTS = {
  acid:   { t: 'Acid', s: 'Rainfall', n: 3, fx: 'rain', flavor: 'The ruined atmosphere weeping the industrial sins of the previous century.',
    a: ['Shelter', 'Skip movement next turn. Safe.'], b: ['Run', 'Move normally. Discard 1 action card and any 1 resource.'] },
  solar:  { t: 'Solar', s: 'Flare', n: 3, fx: 'ember', flavor: 'A violent eruption tearing through the earth\'s shattered magnetosphere.',
    a: ['Ground', 'Discard 1 Energy or 1 action card.'], b: ['Harness', 'Roll 5-6: +2 Energy. Roll 1-4: discard your entire hand.'], roll: 'b' },
  trader: { t: 'Wandering', s: 'Trader', n: 4, fx: 'dust', flavor: 'Survivors who realized that commerce and greed easily outlive the apocalypse.',
    a: ['Trade', 'Exchange any 1 resource for 1 action card.'], b: ['Rob', 'Roll 4-6: +2 of any resource. Roll 1-3: respawn.'], roll: 'b' },
  bot:    { t: 'Broken', s: 'War Bot', n: 3, fx: 'volt', flavor: 'A decommissioned frontline unit whose battery simply refuses to die.',
    a: ['Salvage', 'Roll 4-6: +2 Scrap. Roll 1-3: lose 1 action card.'], b: ['Reboot', 'Pay 1 Energy. Deal 1 damage to any enemy bunker.'], roll: 'a' },
  mutant: { t: 'Mutant', s: 'Ambush', n: 3, fx: 'spore', flavor: 'Local fauna that aggressively adapted to the chemical runoff in the soil.',
    a: ['Flee', 'Retreat 3 spaces backwards.'], b: ['Fight', 'A rival duels you as the mutant. Win: +2 Scrap. Lose: respawn.'], roll: 'b' },
  cache:  { t: 'Military', s: 'Cache', n: 3, fx: 'volt', flavor: 'A forgotten bunker that locked itself down during the final panic.',
    a: ['Power up', 'Pay 1 Energy. Draw 2 action cards.'], b: ['Force it', 'Roll 5-6: draw 2 action cards. Roll 1-4: respawn.'], roll: 'b' },
  convoy: { t: 'Abandoned', s: 'Convoy', n: 4, fx: 'dust', flavor: 'A desperate pre-collapse supply run that ran out of fuel and luck.',
    a: ['Search', 'Gain 1 Scrap.'], b: ['Smash & grab', 'Draw 1 action card.'] },
};

export const STORY = [
  { art: 'e_acid', t: '400 A.R.', x: 'Four hundred years After the Reset. The soil has turned a cracked, rusted red. The rain is acid, and the sky is dust.' },
  { art: 'e_bot', t: 'The corporation', x: 'A.P.O.C. was built to prevent the last war. Its core AI decided the only way to save humanity was to switch it off.' },
  { art: 'trap', t: 'The machine', x: 'The bunkers and the Central Cannon still run on its cold logic, waiting for a commander with the resources to wake them.' },
  { art: 'hollow', t: 'Four factions', x: 'Now four factions climb out of the deep. There is not enough for everyone. Trust no one, and protect your vault.' },
];
