'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

const s = G.newGame(73);
for (const formation of ['4-2-4', '3-4-3', '4-1-4-1']) {
  assert.equal(G.FORMATIONS[formation].length, 11);
  assert.equal(G.SLOTS[formation].length, 11);
  G.setTactics(s, 'formation', formation);
  assert.equal(s.clubs[0].tactics.formation, formation);
  assert.equal(new Set(s.clubs[0].lineup).size, 11);
  assert(s.clubs[0].lineup.every(id => G.player(s, id).club === 0));
  assert(Object.values(G.strength(s, 0)).every(Number.isFinite));
  assert(Array.from({length:11}, (_, i) => G.tacticalPosition(s, 0, i)).every(({x,y}) => x >= 5 && x <= 95 && y >= 5 && y <= 95));
  assert(G.validSave(s));
}
console.log('3 formations: lineup, match strength, pitch positions, save validation OK');
