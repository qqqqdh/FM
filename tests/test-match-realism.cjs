'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

const season = G.newGame(42);
G.playWeek(season);
const matches = season.results;
const goals = matches.reduce((sum, m) => sum + m.hg + m.ag, 0) / matches.length;
const xg = matches.reduce((sum, m) => sum + m.homeXg + m.awayXg, 0) / matches.length;
assert(goals > 2 && goals < 3, `implausible league goals per match: ${goals}`);
assert(Math.abs(goals - xg) < .35, `goals and xG diverge: ${goals}, ${xg}`);

const game = G.newGame(7), fixture = G.startMatch(game);
assert(fixture);
const shots = [0, 0];
for (let seed = 1; seed <= 600; seed++) {
  for (let scenario = 0; scenario < 2; scenario++) {
    game.seed = Math.imul(seed, 2654435761) >>> 0;
    game.pending.minute = 85;
    game.pending.half = { ...fixture, hg: scenario ? 1 : 0, ag: scenario ? 0 : 1,
      events: [], homeXg: 0, awayXg: 0, shots: [0, 0], onTarget: [0, 0], playerStats: {} };
    shots[scenario] += G.advanceMinute(game).shots[0];
  }
}
assert(shots[0] > shots[1] * 1.1, `trailing side should attack more: ${shots}`);
const keeper = G.detail(G.player(game, game.clubs[fixture.a].lineup[0])).attributes;
const quality = [0, 0], attempts = [0, 0];
for (let seed = 1; seed <= 600; seed++) {
  for (let scenario = 0; scenario < 2; scenario++) {
    keeper.reflexes = keeper.handling = scenario ? 100 : 40;
    game.seed = Math.imul(seed, 2654435761) >>> 0;
    game.pending.minute = 85;
    game.pending.half = { ...fixture, hg: 0, ag: 0, events: [], homeXg: 0, awayXg: 0,
      shots: [0, 0], onTarget: [0, 0], playerStats: {} };
    const match = G.advanceMinute(game);
    quality[scenario] += match.homeXg;
    attempts[scenario] += match.shots[0];
  }
}
assert(quality[0] / attempts[0] > quality[1] / attempts[1] + .04, 'better goalkeeper should lower chance quality');
console.log(`PASS: ${matches.length} games average ${goals.toFixed(2)} goals, ${xg.toFixed(2)} xG; late shots ${shots[0]} trailing vs ${shots[1]} leading; keeper lowers xG/shot.`);
