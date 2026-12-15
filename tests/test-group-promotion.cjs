'use strict';
// node tests/test-group-promotion.cjs — leagues split into groups promote by group; reserves stay below their first team.
const assert = require('node:assert/strict');
const G = require('../engine.js');
const s = G.newGame(2044);
const leagueOf = (country, tier) => s.leagues.findIndex(l => l.country === country && l.tier === tier);
const names = new Map(s.leagues.map((l, i) => [i, l.name]));
const sizes = new Map(s.leagues.map((l, i) => [l.name, s.clubs.filter(c => c.league === i).length]));

// Spain: group 2 holds the best three records, yet each group winner goes up and 2~5th play off for two more places.
const es2 = leagueOf('SPAIN', 2), es3 = leagueOf('SPAIN', 3);
const [g1, g2] = G.leagueGroups(s, es3);
g1.forEach((c, i) => { c.pts = 60 - i; });
g2.forEach((c, i) => { c.pts = 90 - i; });
const eligible = group => group.filter(c => { const parent = G.reserveParent(s, c); return !parent || s.leagues[parent.league].tier < 2; });
const groupWinners = [eligible(g1)[0], eligible(G.leagueGroups(s, es3)[1])[0]].map(c => c.id);
const playoffField = new Set([...eligible(g1).slice(1, 5), ...eligible(G.leagueGroups(s, es3)[1]).slice(1, 5)].map(c => c.id));
assert.equal(G.leaguePosition(s, g1[0].id).rank, 1, 'group winner ranks first in its group');
assert.equal(G.leaguePosition(s, g1[0].id).size, 20);
assert(G.standings(s, es3).findIndex(c => c.id === g1[0].id) >= 3, 'group 1 winner is not in the merged top three');

// A reserve side topping a single-table league must not join its first team's division.
const reserve = s.clubs.find(c => { const p = G.reserveParent(s, c); return p && p.id && s.leagues[c.league].tier === s.leagues[p.league].tier + 1 && !G.leagueGroups(s, c.league)[1]; });
assert(reserve, 'fixture: a reserve side one tier below its first team');
const reserveParentClub = G.reserveParent(s, reserve);
reserve.pts = 999; reserveParentClub.pts = 999;

s.week = s.totalWeeks;
// Season-end deals can release or transfer starters before their old club plays a promotion tie.
const playoffClub = s.clubs[[...playoffField][0]];
const [released, transferred] = playoffClub.lineup.slice(0, 2).map(id => G.player(s, id));
released.club = -1;
transferred.club = 0;
const replacementKeeper = G.autoLineup(s, playoffClub.id)[0];
assert(G.nextSeason(s));
const moved = (from, promoted) => s.promotionNews.filter(n => n.from === names.get(from) && n.promoted === promoted).map(n => n.club);
const up = moved(es3, true);
assert.equal(up.length, 4, 'Primera Federación sends four clubs up');
assert.equal(moved(es2, false).length, 4, 'Segunda División relegates four');
assert(groupWinners.every(id => up.includes(id)), 'both group winners are promoted');
assert(up.filter(id => !groupWinners.includes(id)).every(id => playoffField.has(id)), 'the other two come from the 2~5th playoff');
const esPlayoffs = s.promotionPlayoffs.filter(t => t.league === names.get(es3));
assert.equal(esPlayoffs.filter(t => t.round === 'semifinal').length, 4);
assert.equal(esPlayoffs.filter(t => t.round === 'final').length, 2);
assert(esPlayoffs.every(t => playoffField.has(t.high) && playoffField.has(t.low)));
assert(playoffClub.recordPlayers[replacementKeeper].apps >= 2, 'the replacement plays both legs');
assert.equal(playoffClub.recordPlayers[released.id], undefined);
assert.equal(playoffClub.recordPlayers[transferred.id], undefined);
assert.equal(s.clubs[0].recordPlayers?.[transferred.id], undefined, 'a former club cannot earn appearances for the new club');
assert(!s.promotionNews.some(n => n.club === reserve.id && n.promoted), `${reserve.name} stays below ${reserveParentClub.name}`);

// Every grouped league promotes its rule's number of clubs, and no league changes size.
const expectedUp = { 'ITALY:3':4, 'ITALY:4':9, 'PORTUGAL:3':2, 'PORTUGAL:4':4, 'TURKEY:3':4, 'TURKEY:4':4, 'GERMANY:4':4, 'FRANCE:4':3, 'NETHERLANDS:4':2, 'BRAZIL:4':4, 'SPAIN:4':10 };
for (const [key, count] of Object.entries(expectedUp)) {
  const [country, tier] = key.split(':');
  const name = names.get(leagueOf(country, Number(tier)));
  assert.equal(s.promotionNews.filter(n => n.from === name && n.promoted).length, count, `${key} promotes ${count}`);
}
for (const [i, l] of s.leagues.entries()) assert.equal(s.clubs.filter(c => c.league === i).length, sizes.get(l.name), `${l.name} keeps its size`);
assert(!s.promotionNews.some(n => n.promoted && n.from === names.get(leagueOf('FRANCE', 4)) && G.reserveName(s.clubs[n.club].name)), 'French reserve sides are not promoted');
assert.equal(s.promotionPlayoffs.filter(t => t.league === names.get(leagueOf('BRAZIL', 4))).length, 60, 'Série D: 64-club knockout down to four');

// Reserve sides never share a division with (or sit above) their first team after the season turns.
for (const c of s.clubs) {
  const parent = G.reserveParent(s, c);
  if (parent && s.promotionNews.some(n => n.club === c.id && n.promoted)) assert(s.leagues[parent.league].tier < s.leagues[c.league].tier, `${c.name} promoted above or beside ${parent.name}`);
}
assert(G.validSave(s));
console.log('PASS: grouped leagues promote group winners and playoff winners, sizes hold and reserves stay below their first team.');
