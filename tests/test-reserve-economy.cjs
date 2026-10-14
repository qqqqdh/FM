'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

const s = G.newGame(42, 11);
const reserve = s.clubs.find(c => G.reserveParent(s,c)?.id === 0);
assert(reserve, 'chosen parent has a linked reserve');
const prospect = G.roster(s,reserve.id).find(p => p.age <= 23 && !p.loan && G.canRelease(s,p.id));
assert(prospect);
const initialBudget = s.budget;
const move = G.promoteReserve(s,prospect.id);
assert(move.ok, move.message);
assert.equal(prospect.club,0);
assert.equal(s.budget,initialBudget);
assert(s.transfers.some(t => t.player === prospect.id && t.from === reserve.id && t.to === 0 && t.fee === 0));
assert(!G.promoteReserve(s,prospect.id).ok, 'a player cannot be promoted twice');

s.week = s.totalWeeks;
assert(G.nextSeason(s));
const funding = s.ledger.find(x => x.season === s.season && x.label === '리저브 육성 지원 및 운영비');
assert(funding && funding.amount < 0, 'parent funds reserve and coaching costs');
const account = s.clubs[reserve.id].marketSpending;
assert(account.income > 0, 'reserve receives the parent allocation');
assert(-funding.amount > account.income, 'operating cost is removed from the combined budget');
assert(G.validSave(JSON.parse(JSON.stringify(s))));

const old = G.newGame(43);
for (const [reserveName,parentName] of [['알 아인 B','알 아인 2'],['알 사드 B','알 사드 2']]) {
  const side=old.clubs.find(c=>c.name===reserveName);
  assert.equal(G.reserveParent(old,side)?.name,parentName,'same-country parent keeps its unique-name suffix');
}
const ai = old.clubs.find(c => c.id > 0 && old.leagues[c.league].tier === 1 && !old.clubs.some(r => G.reserveParent(old,r)?.id === c.id));
assert(ai);
const lower=old.clubs.filter(c=>old.leagues[c.league].tier===4).at(-1);
assert(lower);
ai.marketSpending = {season:old.season,amount:0,income:0,carryover:100000};
lower.marketSpending={season:old.season,amount:0,income:0,carryover:400};
old.budget=100000;
old.week=old.totalWeeks;
assert(G.nextSeason(old));
assert(ai.marketSpending.carryover > 98000, 'existing wealth stays available to the AI club');
assert(old.economyLog.some(x=>x.club===ai.id&&x.operating>0));
assert(G.clubMarketCapacity(old,ai).budget > 98000, 'AI cash is available to pay wages and transfers');
assert(!('reserveFunds' in ai)&&!('userReserveFunds' in old)&&old.budget>98000, 'no club wealth is split into reserves');
assert(lower.marketSpending.carryover>=400&&old.leagues[lower.league].tier===4, 'lower-league carryover remains available');
assert(G.validSave(JSON.parse(JSON.stringify(old))));
const corrupt=JSON.parse(JSON.stringify(old));corrupt.userReserveFunds=-1;
assert(!G.validSave(corrupt),'negative club reserves are rejected on import');
const aged=G.newGame(44), agedReserve=aged.clubs.find(c=>c.name==='노보리존치누 B');
const agedSquad=G.roster(aged,agedReserve.id);
agedSquad.forEach(p=>{p.age=44;});
aged.week=aged.totalWeeks;assert(G.nextSeason(aged));
assert.equal(G.roster(aged,agedReserve.id).length,agedSquad.length);
assert.equal(G.roster(aged,agedReserve.id).filter(p=>p.age<=18).length,3,'small veteran reserve receives youth replacements');
assert(G.validSave(JSON.parse(JSON.stringify(aged))));
console.log('PASS: reserve promotion and funding, first-tier operating costs and full club cash carryover');
