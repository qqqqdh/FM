'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js');
const original=G.newGame(42);
function run(rich){
  const s=structuredClone(original),reserve=s.clubs.find(c=>c.name==='클뤼프 브뤠허 U23'),parent=G.reserveParent(s,reserve);
  for(const p of G.roster(s,reserve.id)){p.age=20;p.salary=.04;p.contract=s.season+1;}
  // Make the renewal shortfall exceed half a grant at the current league scale.
  reserve.marketSpending={season:s.season,amount:0,income:0,carryover:-G.clubMarketCapacity(s,reserve).standardGrant,wages:0};
  parent.marketSpending={season:s.season,amount:rich?0:1e7,income:0,carryover:rich?300:0,wages:0};
  const noAffiliate=structuredClone(s);noAffiliate.clubs[reserve.id].reserveParentId=null;
  parent.facilitySeason=noAffiliate.clubs[parent.id].facilitySeason=s.season+1;
  s.week=noAffiliate.week=s.totalWeeks;
  assert(G.nextSeason(s)&&G.nextSeason(noAffiliate));
  const cap=G.clubMarketCapacity(s,reserve),without=G.clubMarketCapacity(noAffiliate,noAffiliate.clubs[reserve.id]);
  const childIncome=+(cap.income-without.income).toFixed(2),donor=G.clubMarketCapacity(s,parent),noDonor=G.clubMarketCapacity(noAffiliate,noAffiliate.clubs[parent.id]);
  const cost=+(noDonor.spent-donor.spent).toFixed(2);
  assert(childIncome<=cap.baseBudget*4+.01,'annual emergency support is bounded');
  if(rich){
    assert(childIncome>cap.baseBudget*.5,'a funded parent covers more than the old half-base allowance when essential costs are short');
    assert(cap.budget>0,'a small reserve can pay its renewal cycle');
    assert(Math.abs(-cost-childIncome-Math.round(childIncome*.2*100)/100)<.02,'parent pays the full allocation plus operating cost');
    assert(donor.budget>0,'support does not bankrupt the parent');
  }else assert.equal(childIncome,0,'an insolvent parent cannot create support money');
  assert(G.validSave(s)&&G.validSave(noAffiliate));
  return {rich,childIncome,childCash:cap.budget,parentCost:-cost};
}
console.log(JSON.stringify([run(true),run(false)]));
console.log('PASS: bounded reserve essential-cost funding, parent cash conservation and no funding from insolvent parents');
