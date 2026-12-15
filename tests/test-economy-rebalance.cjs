'use strict';
const assert=require('node:assert/strict'), G=require('../engine.js');
const {setRating}=require('./rating-helper.cjs');
const s=G.newGame(42);
const regular=s.clubs.filter(c=>c.id&&!G.reserveName(c.name));
const lower=regular.find(c=>s.leagues[c.league].tier===4);
const promoted=regular.find(c=>s.leagues[c.league].tier===3);
const seller=regular.find(c=>s.leagues[c.league].tier===2);
const debt=regular.find(c=>s.leagues[c.league].tier===4&&c!==lower);
const penny=regular.find(c=>s.leagues[c.league].tier===1);
penny.objective='stable';penny.marketSpending={season:s.season,amount:0,income:0,carryover:.05,wages:0};
const pennyBefore=G.clubMarketCapacity(s,penny).budget;
const samples=[lower,promoted,seller];
promoted.objective='promotion';lower.objective=seller.objective='stable';
for(const c of samples)c.marketSpending={season:s.season,amount:0,income:0,carryover:1000,wages:0};
seller.marketSpending.income=2000;seller.marketSpending.sales=2000;
const beforeCash=new Map(samples.map(c=>[c.id,G.clubMarketCapacity(s,c).budget]));
const debtBase=G.clubMarketCapacity(s,debt).baseBudget;
debt.marketSpending={season:s.season,amount:debtBase+20,income:0,carryover:0,wages:20};
s.week=s.totalWeeks;
assert(G.nextSeason(s));
for(const c of samples){
  const expense=s.economyLog.find(e=>e.club===c.id&&e.reason==='idle_cash')?.operating||0;
  assert.equal(c.marketSpending.carryover,Math.round((beforeCash.get(c.id)-expense)*100)/100,'idle operating expense is deducted exactly once');
  if(c!==seller)assert(c.marketSpending.carryover<beforeCash.get(c.id)*.5,'ordinary idle cash is still charged');
}
const salePlan=s.economyLog.find(e=>e.club===seller.id&&e.reason==='idle_cash');
assert.equal(salePlan.saleBalance,2000,'the entire unspent sale is carried at settlement');
assert(seller.marketSpending.carryover>=2000);
assert.equal(s.economyLog.find(e=>e.club===lower.id&&e.reason==='idle_cash').saleBalance,0,'clubs without sales cannot protect ordinary cash');
for(const c of samples)assert(s.economyLog.some(e=>e.club===c.id&&e.reason==='idle_cash'&&e.operating>0),'idle expenses are recorded');
assert.equal(debt.marketSpending.carryover,-20,'debt is preserved');
const idleExpense=s.economyLog.find(e=>e.club===penny.id&&e.reason==='idle_cash').operating;
assert.equal(Math.round((penny.marketSpending.carryover+idleExpense)*100)/100,pennyBefore,'rounding conserves cash between the expense and carryover');
assert(s.clubs.slice(1).every(c=>G.roster(s,c.id).length<=22),'annual AI squads stay within the 22-player target');
for(const tier of [2,3,4]){
  const c=regular.find(c=>s.leagues[c.league].tier===tier);
  c.objective='stable';const ordinary=G.clubMarketCapacity(s,c).rating;
  c.objective='promotion';assert.equal(G.clubMarketCapacity(s,c).rating,Math.min(G.MAX_OVR,ordinary+4));
}
assert(G.validSave(s));
assert(G.importSave(structuredClone(s)));
const corrupt=structuredClone(s);
for(const sales of [-1,NaN,Infinity]){corrupt.clubs[seller.id].marketSpending.sales=sales;assert(!G.validSave(corrupt),'invalid sale receipts cannot shield working cash');}
const market=G.newGame(42);
for(const d of market.directors){d.investment='balanced';d.ability=65;}
const source=market.clubs.find(c=>c.id&&market.leagues[c.league].flag==='EN'&&market.leagues[c.league].tier===2&&!G.reserveName(c.name));
const star=G.roster(market,source.id).find(p=>p.pos==='FW'&&G.canRelease(market,p.id));
Object.assign(star,{age:26,position:'ST',potential:110,transferListed:true,contract:market.season+3});
setRating(G,star,88);star.salary=G.marketWage(star);source.lineup=G.autoLineup(market,source.id);
market.week=market.totalWeeks;
for(let i=0;i<4&&star.club===source.id;i++)assert(G.advanceSummerWeek(market).ok);
assert(star.club!==source.id&&market.leagues[market.clubs[star.club].league].tier===1,'first-tier scouts find a listed elite player in a lower league');
assert(G.validSave(market));
const priced=structuredClone(star);priced.age=26;priced.youthProduct=false;
let previousValue=0;
for(let target=40;target<=110;target++){
  setRating(G,priced,target);const price=G.value(priced);
  assert(price>=previousValue,'the joined price curve stays monotonic');previousValue=price;
  const rating=G.ovr(priced);
  if(rating>=85)assert.equal(price,Math.round((rating-45)**2/27*(1+(rating-65)**2/80)),'elite valuation is preserved');
}
setRating(G,priced,75);const medium=G.value(priced);
setRating(G,priced,79);assert(G.value(priced)/medium<=1.3,'the full midrange price curve limits composition-driven swings');
setRating(G,priced,80);assert.equal(G.value(priced),100,'the midrange joins the elite segment at the intended total price');
const promotion=G.newGame(42),newcomer=promotion.clubs.find(c=>c.id&&promotion.leagues[c.league].flag==='EN'&&promotion.leagues[c.league].tier===2);
const previousLeague=newcomer.league;
assert.equal(G.clubMarketCapacity(promotion,newcomer).baseBudget,225);
newcomer.league=promotion.clubs[0].league;
assert.equal(G.clubMarketCapacity(promotion,newcomer).baseBudget,1440,'promotion raises support while preserving the smaller original club scale');
assert(G.clubMarketCapacity(promotion,newcomer).baseBudget<G.clubMarketCapacity(promotion,promotion.clubs[0]).baseBudget);
newcomer.league=previousLeague;assert(G.validSave(promotion));
console.log('PASS: scale-based cash, bounded exemptions, debt, 22-player squads, lower-tier limits, upward elite recruitment and save import.');
