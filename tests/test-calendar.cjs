'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const firstEnglishFourth = G.CLUBS.findIndex(c => G.LEAGUES[c[4]].flag === 'EN' && G.LEAGUES[c[4]].tier === 4);
const s = G.newGame(202627, firstEnglishFourth);
assert(G.validSave(s));
assert.equal(s.totalWeeks, 40);
assert.equal(s.leagues[0].teams.length, 24);
const games = new Map(s.clubs.map(c => [c.id, 0]));
for (const week of s.fixtures) {
  const appearances = new Map();
  for (const [home, away] of week) {
    games.set(home, games.get(home) + 1);
    games.set(away, games.get(away) + 1);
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
  assert.equal(games.get(club.id), league.rounds || 2 * (size - 1), club.name);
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
console.log('PASS: 92 league formats, 40-week calendar, and two matches in one week.');
