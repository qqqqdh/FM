'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const firstEnglishFourth = G.CLUBS.findIndex(c => G.LEAGUES[c[4]].flag === 'EN' && G.LEAGUES[c[4]].tier === 4);
const s = G.newGame(202627, firstEnglishFourth);
assert(G.validSave(s));
assert.equal(s.totalWeeks, 40);
for (const flag of ['KR', 'SC']) {
  const league = s.leagues.find(l => l.flag === flag && l.tier === 1);
  const clubs = s.clubs.filter(c => s.leagues[c.league] === league);
  assert.equal(clubs.length, 12);
  const fixtures = s.fixtures.flat().filter(([h]) => s.leagues[s.clubs[h].league] === league);
  for (const club of clubs) {
    const home = fixtures.filter(([h]) => h === club.id);
    const away = fixtures.filter(([, a]) => a === club.id);
    assert.deepEqual([home.length, away.length], [19, 19], club.name);
    for (const other of clubs.filter(c => c !== club)) {
      const hosted = home.filter(([, a]) => a === other.id).length;
      const visited = away.filter(([h]) => h === other.id).length;
      assert([3, 4].includes(hosted + visited) && Math.abs(hosted - visited) <= 1);
    }
  }
}
const international = s.competitions.slice(0, 4);
assert.deepEqual(international.map(cup => cup.id), ['club-world-cup', 'champions', 'afc-champions', 'europa']);
for (const cup of international) {
  const weeks = cup.kind === 'world' ? [2, 4, 6, 8, 10, 12, 15, 17, 20, 23] : [1, 3, 5, 7, 9, 11, 13, 16, 19, 22];
  assert.deepEqual(cup.weeks, weeks);
  assert.equal(cup.nextWeek, weeks[0]);
  assert.deepEqual(cup.next, cup.groupRounds[0]);
  for (let round = 0; round < 3; round++) {
    assert.deepEqual(cup.groupRounds[round + 3], cup.groupRounds[round].map(([h, a]) => [a, h]));
  }
}
assert.equal(s.leagues[0].teams.length, 24);
const venues = s.clubs.map(() => ({ home: 0, away: 0 }));
for (const week of s.fixtures) {
  const appearances = new Map();
  for (const [home, away] of week) {
    venues[home].home++;
    venues[away].away++;
    appearances.set(home, (appearances.get(home) || 0) + 1);
    appearances.set(away, (appearances.get(away) || 0) + 1);
  }
  assert([...appearances.values()].every(n => n <= 2));
}
for (const club of s.clubs) {
  const league = s.leagues[club.league];
  const group = league.groupSizes || [league.teams.length];
  let offset = 0, size = group[0];
  for (const n of group) {
    if (league.teams.slice(offset, offset + n).includes(club.name)) { size = n; break; }
    offset += n;
  }
  const { home, away } = venues[club.id];
  const matches = league.rounds || 2 * (size - 1);
  assert.equal(home + away, matches, club.name);
  assert.equal(Math.abs(home - away), matches % 2, club.name);
}
const count = (flag, tier) => s.leagues.find(l => l.flag === flag && l.tier === tier).teams.length;
assert.equal(count('ES', 4), 90);
assert.equal(count('DE', 4), 90);
assert.equal(count('IT', 4), 162);
assert.equal(count('FR', 4), 48);
assert.equal(count('PT', 4), 56);
assert.equal(count('KR', 4), 13);
assert.equal(count('BR', 4), 96);
assert.equal(count('TR', 4), 54);
assert.equal(count('SC', 4), 10);
assert.equal(s.fixtures.filter(week => week.filter(pair => pair.includes(0)).length === 2).length, 6);
const australian = s.clubs.find(c => s.leagues[c.league].flag === 'AU' && s.leagues[c.league].tier === 1).id;
const australianWeeks = s.fixtures.flatMap((week, i) => week.some(pair => pair.includes(australian)) ? [i] : []);
assert.equal(australianWeeks[0], 10);
assert.equal(australianWeeks.at(-1), 37);
const legacy = structuredClone(s);
legacy.calendarVersion = 3;
const australianLeague = s.clubs[australian].league;
const australianRounds = australianWeeks.map(i => legacy.fixtures[i].filter(([h]) => s.clubs[h].league === australianLeague));
assert.equal(australianRounds.length, 26);
// Version 3 replayed the first four rounds with every venue reversed.
for (const [i, round] of australianRounds.slice(22).entries()) {
  for (const [j, pair] of round.entries()) {
    const [h, a] = australianRounds[i][j];
    assert(pair.includes(h) && pair.includes(a), 'the extra-round opponents must stay the same');
    [pair[0], pair[1]] = [a, h];
  }
}
assert(G.validSave(legacy));
assert.deepEqual(G.importSave(legacy).fixtures, s.fixtures, 'an unplayed v3 calendar can adopt the new venues');
const doubleWeek = s.fixtures.findIndex(week => week.filter(pair => pair.includes(0)).length === 2);
assert(doubleWeek >= 0);
s.week = doubleWeek;
const remaining = G.remainingLeagueGames(s);
const first = G.autoWeek(s);
assert(first && !first.rest);
assert.equal(s.week, doubleWeek);
assert.equal(s.weekSlot, 1);
assert.equal(G.remainingLeagueGames(s), remaining - 1);
const second = G.autoWeek(s);
assert(second && !second.rest);
assert.equal(s.week, doubleWeek + 1);
assert.equal(s.weekSlot, 0);
assert.equal(G.remainingLeagueGames(s), remaining - 2);
assert(G.validSave(s));
console.log('PASS: 92 league formats, balanced home/away fixtures, v3 calendar migration and two matches in one week.');
