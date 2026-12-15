'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const {setRating} = require('./rating-helper.cjs');

function agedOutYouth(seed) {
  const s = G.newGame(seed), youth = s.academy[0];
  youth.age = 23;
  setRating(G,youth,80);
  youth.potential = 90;
  s.week = s.totalWeeks;
  assert(G.nextSeason(s));
  return {s,p:G.player(s,youth.id)};
}

const {s,p} = agedOutYouth(42);
const fee = Math.round(G.value(p)*15)/100;
assert.equal(p.age,24);
assert.deepEqual(p.trainingCompensation,{club:0,season:s.season});
assert.equal(G.trainingCompensation(s,p,1).fee,fee);
assert.equal(G.trainingCompensation(s,p,0),null,'the training club can re-sign its own youth for free');
const startingBudget=s.budget;
// Isolate the first signing and select the two market rolls; a 3.5% chance is not a test guarantee.
s.players=s.players.filter(q=>q.club!==-1||q===p);
const buyer=s.clubs.find(c=>c.id>0&&s.leagues[c.league].flag==='EN'&&s.leagues[c.league].tier===1&&G.directorOf(s,c).investment==='balanced');
assert(buyer);
buyer.marketSpending={season:s.season,amount:0,income:10000};
buyer.tactics.formation='4-4-2';
G.roster(s,buyer.id).filter(q=>q.pos===p.pos).forEach(q=>setRating(G,q,40));
const next=n=>(Math.imul(n,1664525)+1013904223)>>>0;
let seed=0; while(next(seed)/4294967296>=.035||next(next(seed))/4294967296>=.35)seed++;
s.seed=seed;
G.aiContractMarket(s);
assert(p.club>0,'AI signs an attractive youth free agent');
assert.equal(s.budget,Math.round((startingBudget+fee)*100)/100,'training club receives the fee');
assert.equal(p.trainingCompensation,undefined,'first signing clears the claim');
assert(s.transfers.some(t=>t.player===p.id&&t.text.includes(`유스 육성 보상금 ${fee}억`)));
assert(G.validSave(JSON.parse(JSON.stringify(s))));

const other=agedOutYouth(43);
other.p.trainingCompensation.club=1;
const owed=G.trainingCompensation(other.s,other.p,0).fee;
const demand=G.wageDemand(other.s,other.p).salary;
other.s.budget=owed-.01;
assert.equal(G.deal(other.s,other.p.id,0,null,false,demand).ok,false,'fee cannot exceed budget');
assert.equal(other.p.club,-1);
assert.equal(other.s.clubs[1].marketSpending?.income||0,0);
other.s.budget=owed+1;
const income=other.s.clubs[1].marketSpending?.income||0;
assert(G.deal(other.s,other.p.id,0,null,false,demand).ok);
assert.equal(other.s.budget,1);
assert.equal(other.s.clubs[1].marketSpending.income,Math.round((income+owed)*100)/100);
assert.equal(other.p.trainingCompensation,undefined);
assert(G.validSave(JSON.parse(JSON.stringify(other.s))));

const expired=agedOutYouth(44);
expired.p.trainingCompensation.season--;
assert.equal(G.trainingCompensation(expired.s,expired.p,1),null,'fee expires after the release season');
const oldIncome=expired.s.clubs[1].marketSpending?.income||0;
expired.p.trainingCompensation.club=1;
const oldBudget=expired.s.budget;
assert(G.deal(expired.s,expired.p.id,0,null,false,G.wageDemand(expired.s,expired.p).salary).ok);
assert.equal(expired.s.budget,oldBudget);
assert.equal(expired.s.clubs[1].marketSpending?.income||0,oldIncome);
assert(G.validSave(JSON.parse(JSON.stringify(expired.s))));
console.log('PASS: youth training compensation is paid once within one season by an affordable first signing');
