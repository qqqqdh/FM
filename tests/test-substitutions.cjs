'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const { setRating } = require('./rating-helper.cjs');
const s = G.newGame(519);
s.competitions = [];
const ownFixture = G.nextFixture(s), aiFixture = s.fixtures[0].find(pair => !pair.includes(0));
s.fixtures[0] = [ownFixture, aiFixture];
G.startMatch(s);
const [home, away] = ownFixture;
const changes = [home, away, aiFixture[0]].map(cid => {
  const club = s.clubs[cid], out = G.player(s, club.lineup[1]);
  const incoming = G.roster(s, cid).find(p => !club.lineup.includes(p.id) && G.suitability(p, G.SLOTS[club.tactics.formation][1]) >= .85);
  assert(incoming);
  out.fitness = 50;
  setRating(G, incoming, 100); incoming.fitness = 100;
  return [out.id, incoming.id];
});
const match = G.playWeek(s);
for (const [out, incoming] of changes.slice(0, 2)) {
  assert.equal(match.playerStats[out].minutes, 60);
  assert.equal(match.playerStats[incoming].minutes, 30);
  assert.equal(match.playerStats[incoming].starts, 0);
}
assert.equal(G.player(s, changes[2][0]).leagueStats.minutes, 60);
assert.equal(G.player(s, changes[2][1]).leagueStats.minutes, 30);
assert.equal(Object.values(match.playerStats).reduce((sum, p) => sum + p.minutes, 0), 1980);
console.log('PASS: automatic player and AI substitutions preserve minutes and starts');
