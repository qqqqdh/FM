'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const { setRating } = require('./rating-helper.cjs');
const copy = s => JSON.parse(JSON.stringify(s));
const s = G.newGame(42);
const openingIntake = [...s.academy, ...s.aiAcademy];
const eliteProspects = openingIntake.filter(p => p.potential > 100);
assert(eliteProspects.length > openingIntake.length * .01 && eliteProspects.length < openingIntake.length * .06);
assert(eliteProspects.some(p => G.clubFacilities(s,p.academyClub ?? 0).youth <= 2));
assert(eliteProspects.some(p => G.ovr(p) >= 80) && eliteProspects.some(p => G.ovr(p) < 65),
  'the intake must include both immediately useful and raw high-ceiling prospects');
s.budget = 10000;
while (s.facilities.youth < 8) {
  const cost = G.upgradeCost(s, 'facilities', 'youth'), before = s.budget;
  assert(G.upgrade(s, 'facilities', 'youth').ok);
  assert.equal(s.budget, before-cost);
  const annual = Object.entries(s.facilities).reduce((sum,[key,level]) => sum + G.facilityUpkeep(level,key), 0);
  assert.equal(G.facilityUpkeep(s), Math.round(annual / (s.totalWeeks + 4) * 100) / 100);
}
assert(!G.upgrade(s, 'facilities', 'youth').ok);
const stadiumCost=G.upgradeCost(s,'facilities','stadium'),gate=G.homeGate(s);
assert(G.upgrade(s,'facilities','stadium').ok);
assert.equal(G.homeGate(s),gate+1.25);
assert.equal(s.ledger[0].amount,-stadiumCost);
assert.equal(G.upgradeLimit('facilities', 'training'), 5);
assert(G.validSave(copy(s)));
const malformed = copy(s); malformed.facilities.youth = 9;
assert(!G.validSave(malformed));
const poor = s.clubs[1]; poor.marketSpending = {season:s.season, amount:100000};
const before = s.clubs.map(c => ({facilities:{...c.facilities}, budget:G.clubMarketCapacity(s,c).budget}));
G.manageAIFacilities(s);
assert.deepEqual(poor.facilities, before[1].facilities);
let improved = 0;
for (const c of s.clubs.slice(1)) {
  const changes = Object.keys(c.facilities).filter(k => c.facilities[k] !== before[c.id].facilities[k]);
  assert(changes.length <= 1);
  if (changes.length) {
    improved++;
    const cost = G.upgradeCost({facilities:before[c.id].facilities}, 'facilities', changes[0]);
    assert(cost <= before[c.id].budget * (changes[0]==='stadium'&&s.leagues[c.league].tier>=3?.5:.25));
    assert.equal(c.marketSpending.amount, cost, 'only the construction cost is paid');
  }
}
assert(improved > 0);
const stadiumAI=G.newGame(43), fourth=stadiumAI.clubs.find(c=>c.id>0&&stadiumAI.leagues[c.league].tier===4);
G.directorOf(stadiumAI,fourth).investment='balanced';
fourth.marketSpending={season:stadiumAI.season,amount:0,income:0,carryover:100};
const initialStadium=G.clubFacilities(stadiumAI,fourth.id).stadium;
G.manageAIFacilities(stadiumAI);
assert.equal(fourth.facilities.stadium,initialStadium+1);
assert.equal(fourth.marketSpending.amount,G.upgradeCost({facilities:{...fourth.facilities,stadium:initialStadium}},'facilities','stadium'));
const snapshot = JSON.stringify(s.clubs);
G.manageAIFacilities(s); assert.equal(JSON.stringify(s.clubs), snapshot);
const legacy = copy(s); legacy.clubs.forEach(c => { delete c.facilities; delete c.facilitySeason; });
const players = JSON.stringify(legacy.players), budget = legacy.budget;
G.upgradeSave(legacy);
assert.equal(JSON.stringify(legacy.players), players); assert.equal(legacy.budget, budget);
assert(G.validSave(legacy));
// Both academies use the same generator; AI's larger cohort exercises the upper tail.
s.clubs.slice(1).forEach(c => { c.facilities.youth = 8; });
const p = G.roster(s)[0];
// The season bonus still works at the top of the scale and stops three points short of the ceiling.
Object.assign(p, {age:20, potential:110, contract:2040});
const topRating = setRating(G, p, 104);
const topAttributes = {...p.attributes};
const young = [G.roster(s)[1], s.academy[0], s.aiAcademy[0]];
for (const q of young) Object.assign(q, {age:18, potential:105, contract:2040});
const youngBefore = young.map(q => ({atk:q.atk, rating:G.ovr(q)}));
s.week = s.totalWeeks; assert(G.nextSeason(s));
for (const [i,q] of young.entries()) {
  assert.equal(q.atk, youngBefore[i].atk + 3, 'first team and both academies develop teenage prospects with headroom');
  assert(G.ovr(q) > youngBefore[i].rating && q.potential === 105);
}
assert(G.ovr(p) >= topRating && G.ovr(p) <= 107 && Object.keys(p.attributes).some(k=>p.attributes[k]>topAttributes[k]), 'the season bonus applies near the top and stays under the ceiling');
assert(Object.values(p.attributes).every(n => n <= 110));
const rookies = s.players.filter(p => p.id > G.CLUBS.length*22 && p.club > 0);
assert(rookies.some(p => p.potential === 110));
assert(rookies.every(p => p.potential <= 110));
assert(G.validSave(copy(s)));
const badRating = copy(s); badRating.players[0].atk = 111;
assert(!G.validSave(badRating));
const badAI = copy(s); badAI.clubs[1].facilities.youth = 9;
assert(!G.validSave(badAI));
console.log('PASS: one-time facility costs, AI investment, academy LV.8, OVR 110 growth/generation and legacy saves');
