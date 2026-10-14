'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

function agedOutYouth(seed) {
  const s = G.newGame(seed), youth = s.academy[0];
  youth.age = 23;
  youth.atk = youth.def = youth.tech = youth.pace = 80;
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
let tries=0;
while(p.club===-1&&tries++<30)G.aiContractMarket(s);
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
expired.s.season++;
assert.equal(G.trainingCompensation(expired.s,expired.p,1),null,'fee expires after the release season');
const oldIncome=expired.s.clubs[1].marketSpending?.income||0;
expired.p.trainingCompensation.club=1;
const oldBudget=expired.s.budget;
assert(G.deal(expired.s,expired.p.id,0,null,false,G.wageDemand(expired.s,expired.p).salary).ok);
assert.equal(expired.s.budget,oldBudget);
assert.equal(expired.s.clubs[1].marketSpending?.income||0,oldIncome);
console.log('PASS: youth training compensation is paid once within one season by an affordable first signing');
