'use strict';
// node tests/test-ai-academy.cjs — AI academies, FA compensation on every departure, and cash-backed wage ceilings.
const assert = require('node:assert/strict');
const G = require('../engine.js');
const s = G.newGame(31);
const eligible=s.clubs.slice(1).filter(c=>!G.reserveName(c.name)&&s.leagues[c.league].tier<4);
const fourthOpening=s.clubs.slice(1).filter(c=>s.leagues[c.league].tier===4&&!G.reserveName(c.name));
assert.equal(s.aiAcademy.length,eligible.length*2+fourthOpening.length,'eligible academies start with their first intake');
assert(s.aiAcademy.every(p=>p.age>=16&&p.age<=18));

// A wealthy fourth-tier club can spend part of its two-year payroll reserve on a player.
const club = s.clubs.find(c => c.id && s.leagues[c.league].tier === 4);
const before = G.clubMarketCapacity(s, club).wage;
club.marketSpending = { season:s.season, amount:0, income:100000, carryover:0 };
const rich = G.clubMarketCapacity(s, club);
const extraWeeklyWage = rich.fourthSurplus / (104 * 8);
assert(rich.wage > before * 2.5 && rich.wage <= before * 2.5 + extraWeeklyWage + .01);
club.marketSpending = { season:s.season, amount:0, income:0, carryover:0 };

// One season: the intake joins AI academies (not the senior squad), only for clubs that run one.
s.week = s.totalWeeks;
assert(G.nextSeason(s));
assert(s.aiAcademy.length > 0, 'AI academies receive the intake');
const clubsWithAcademy = new Set(s.aiAcademy.map(p => p.academyClub));
for (const p of s.aiAcademy) {
  const c = s.clubs[p.academyClub];
  assert.equal(p.club, -2); assert(p.youthProduct);
  assert(c.id > 0 && !G.reserveName(c.name), `${c.name} is a first team`);
}
assert(Math.max(...[...clubsWithAcademy].map(id => s.aiAcademy.filter(p => p.academyClub === id).length)) <= 10, 'academies hold at most ten');
const all = [...s.players, ...s.academy, ...s.aiAcademy, ...(s.retiredPlayers || [])];
assert.equal(new Set(all.map(p => p.id)).size, all.length, 'player ids stay unique');
assert(G.validSave(JSON.parse(JSON.stringify(s))));

// A prospect turning 24 leaves as a free agent; the signing club owes his academy 15% of his value that season.
const prospect = s.aiAcademy[0], home = prospect.academyClub;
prospect.age = 23;
// Players released by AI clubs carry 10% compensation for their last club, waived if that club re-signs them.
const released = s.players.find(p => p.club === -1 && p.trainingCompensation?.rate === .1);
assert(released, 'a released senior carries FA compensation');
assert.equal(G.trainingCompensation(s, released, released.trainingCompensation.club), null, 'former club re-signs for free');
const buyer = s.clubs.find(c => c.id && c.id !== released.trainingCompensation.club).id;
assert.equal(G.trainingCompensation(s,released,buyer).label,'전 소속 구단 보상금');
assert.equal(G.trainingCompensation(s, released, buyer).fee, Math.round(G.value(released) * .1 * 100) / 100);
s.week = s.totalWeeks;
assert(G.nextSeason(s));
assert(!s.aiAcademy.includes(prospect));
assert.equal(prospect.club, -1, 'the graduate is a free agent');
assert.deepEqual(prospect.trainingCompensation, { club:home, season:s.season });
const other = s.clubs.find(c => c.id && c.id !== home).id;
assert.equal(G.trainingCompensation(s,prospect,other).label,'유스 육성 보상금');
assert.equal(G.trainingCompensation(s, prospect, other).fee, Math.round(G.value(prospect) * .15 * 100) / 100);
assert(G.validSave(JSON.parse(JSON.stringify(s))));
console.log('PASS: AI academies take the intake, graduates and released seniors carry FA compensation, rich clubs pay higher wages.');
