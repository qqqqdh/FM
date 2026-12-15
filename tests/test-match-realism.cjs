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
// Settle the same completed league match so tactics cannot change the minutes or random draw.
const atWhistle = structuredClone(game);
atWhistle.fixtures[0] = [[fixture.h, fixture.a]];
atWhistle.competitions = [];
atWhistle.intensity = 0;
while (atWhistle.pending.minute < 90) G.advanceMinute(atWhistle);
const keeperId = atWhistle.clubs[0].lineup[0];
assert.equal(atWhistle.pending.half.playerStats[keeperId].minutes, 90);
Object.assign(G.player(atWhistle, keeperId), { age: 25, fitness: 90 });
function keeperFatigue(press, tempo) {
  const s = structuredClone(atWhistle);
  Object.assign(s.clubs[0].tactics, { press, tempo });
  G.playWeek(s);
  const p = G.player(s, keeperId);
  assert.equal(p.injury, 0);
  return 90 - p.fitness;
}
const normal = keeperFatigue(1, 1);
assert(normal >= 8 && normal <= 11);
assert.equal(keeperFatigue(0, 0), normal - 1);
assert.equal(keeperFatigue(2, 2), normal + 1);
assert(Math.abs(keeperFatigue(2, 0) - normal - 1 / 3) < 1e-9);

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
const ai = game.clubs[fixture.h === 0 ? fixture.a : fixture.h], plan = game.coaches[ai.coachId-1].matchPlan;
const strikers = ai.lineup.filter((id,i)=>G.SLOTS[ai.tactics.formation][i]==='ST');
function strikerShots(shooting) {
  plan.shooting = shooting;
  let total = 0;
  for (let seed=1; seed<=48; seed++) {
    game.seed = Math.imul(seed,2654435761) >>> 0;
    game.pending.minute = 0;
    game.pending.half = {...fixture,hg:0,ag:0,events:[],homeXg:0,awayXg:0,shots:[0,0],onTarget:[0,0],playerStats:{}};
    while (game.pending.minute<45) G.advanceMinute(game);
    for (const id of strikers) total += game.pending.half.playerStats[id].shots;
  }
  return total;
}
const patient = strikerShots('patient'), often = strikerShots('often');
assert(often>patient, `AI striker shot instructions must change attempts: ${often} vs ${patient}`);
console.log(`PASS: AI strikers took ${often} shots with aggressive instructions and ${patient} with patient instructions in 48 paired first halves.`);
console.log(`PASS: ${matches.length} games average ${goals.toFixed(2)} goals, ${xg.toFixed(2)} xG; late shots ${shots[0]} trailing vs ${shots[1]} leading; keeper lowers xG/shot.`);
