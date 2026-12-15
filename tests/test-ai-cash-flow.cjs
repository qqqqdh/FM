'use strict';
const assert=require('node:assert/strict'), G=require('../engine.js');
const s=G.newGame(47), round=n=>Math.round(n*100)/100;
const clubs=s.clubs.filter(c=>c.id && s.leagues[c.league].tier===1 && !G.reserveName(c.name));
const [rich,poor,loss]=clubs;
for(const c of [rich,poor,loss]) {
  const cap=G.clubMarketCapacity(s,c);
  c.marketSpending={season:s.season,carryover:c===poor?-cap.baseBudget-100:100000,income:0,amount:0};
  for (const p of G.roster(s,c.id)) {p.salary=c===loss?30:.1;p.contract=s.season+3;}
}
rich.marketSpending.saleBalance=90000;
const old=structuredClone(s);
assert(G.importSave(old));
for(const c of [rich,poor,loss]) assert.deepEqual(old.clubs[c.id].marketSpending,c.marketSpending);
const currentGrant=G.clubMarketCapacity(s,rich).baseBudget;
s.week=5;
while(s.week===5)G.autoWeek(s);
assert.equal(G.clubMarketCapacity(s,rich).baseBudget,currentGrant,'the current grant remains fixed');
for(const c of [rich,poor,loss]){
  const a=c.marketSpending;
  assert.equal(a.incomeWeeks,1);
  const cost=c===rich?round((a.weeklyReceipts-a.wages)*.4):0;
  assert.equal(a.weeklyOperating,cost);
  assert(a.amount>=a.wages+cost-.01);
}
assert(rich.marketSpending.weeklyOperating>0);
assert.equal(G.clubMarketCapacity(s,rich).saleBalance,90000);
assert(s.clubs[0].marketSpending?.weeklyOperating===undefined);
s.week=s.totalWeeks;s.weekSlot=0;
const beforeSummer=rich.marketSpending.weeklyOperating;
assert(G.advanceSummerWeek(s).ok);
assert.equal(rich.marketSpending.weeklyOperating,beforeSummer);
assert.equal(rich.marketSpending.incomeWeeks,1);
assert(G.nextSeason(s));
const richCap=G.clubMarketCapacity(s,rich),poorCap=G.clubMarketCapacity(s,poor);
assert.equal(richCap.baseBudget,richCap.standardGrant*.25);
assert.equal(poorCap.baseBudget,poorCap.standardGrant);
for(const c of [rich,poor,loss]){
  const r=s.directorSeasons.findLast(row=>row.club===c.id),a=r.accounts;
  assert.equal(a.incomeWeeks,1,'a partial season reports only measured league weeks');
  assert.equal(a.nextCarry,c.marketSpending.carryover);
  assert.equal(a.nextCarry,round(a.closingCash-a.idleCost));
  assert.equal(a.closingCash,round(a.grant+a.openingCarry+a.income-a.spent));
  assert.equal(r.financeReview.nextGrant,G.clubMarketCapacity(s,c).baseBudget);
}
assert(rich.marketSpending.carryover>=90000);
const account=structuredClone(rich.marketSpending);
assert(G.validSave(s) && G.importSave(s));
assert.deepEqual(rich.marketSpending,account,'loading cannot charge the grant or weekly costs again');
rich.marketSpending.grantReduction=richCap.standardGrant+1;
assert(!G.validSave(s));
console.log('PASS: rich and indebted clubs, loss-making weeks, summer wages, protected sales, actual grants, reconciled accounts and legacy save import');
