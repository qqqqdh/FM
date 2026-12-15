'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js');
const {setRating}=require('./rating-helper.cjs');
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const due=(s,cid)=>round(s.players.reduce((total,p)=>{
  if(p.club<0)return total;
  const owner=p.loan?.owner, share=p.loan?.wageShare||0;
  return total+(p.club===cid?G.wage(p)*(owner>=0&&owner!==p.club?(100-share)/100:1):0)+(owner===cid&&owner!==p.club?G.wage(p)*share/100:0);
},0));

const s=G.newGame(61), lender=s.clubs.find(c=>c.id>0&&s.leagues[c.league].tier===3), borrower=s.clubs.find(c=>c.id>0&&c.id!==lender.id&&s.leagues[c.league].tier===4);
const loaned=G.roster(s,lender.id).find(p=>p.pos!=='GK'&&!lender.lineup.includes(p.id));
loaned.club=borrower.id;loaned.loan={owner:lender.id,until:s.season+1,wageShare:40,fee:1,minutes:0};
const clubs=[lender,borrower,s.clubs.find(c=>c.id>0&&s.leagues[c.league].tier===2),s.clubs.find(c=>c.id>0&&s.leagues[c.league].tier===1)];
const weekly=clubs.map(c=>due(s,c.id));
clubs[1].facilities={...G.clubFacilities(s,clubs[1].id),stadium:1};
const leagueIncome=clubs.map(c=>{const homes=s.fixtures[5].filter(([home])=>home===c.id).length;return round(G.weeklyIncome(s,false,c.id)+homes*G.homeGate(s,c.id));});
assert.equal(G.weeklyIncome(s,true,lender.id),round(G.weeklyIncome(s,false,lender.id)+G.homeGate(s,lender.id)));
const restedKeepers=[G.roster(s),G.roster(s,lender.id)].map(squad=>squad.filter(p=>p.pos==='GK').at(-1));
assert(restedKeepers.every(Boolean));
restedKeepers.forEach(p=>{p.banned=10;p.fitness=100;});
s.training='balanced';s.intensity=1;
s.week=5;
G.autoWeek(s);
const loanCosts=G.playerFinances(s,loaned);
assert.equal(round(loanCosts.find(r=>r.club===lender.id).wages),round(G.wage(loaned)*.4));
assert.equal(round(loanCosts.find(r=>r.club===borrower.id).wages),round(G.wage(loaned)*.6));
assert.deepEqual(restedKeepers.map(p=>p.fitness),[98,98],'reserve keepers have the same training fatigue after recovery');
restedKeepers.forEach(p=>{p.banned=0;});
for(const [i,c] of clubs.entries()){
  assert.equal(c.marketSpending.wages,weekly[i],`${c.name} pays its own and loan shares`);
  assert(c.marketSpending.amount>=weekly[i]);
  assert(c.marketSpending.income>=leagueIncome[i],`${c.name} earns league broadcast and home receipts alongside cup or transfer income`);
}
assert(G.validSave(s));

const topGame=G.newGame(65), top=topGame.clubs.find(c=>c.id>0&&topGame.leagues[c.league].tier===1);
G.clubFacilities(topGame,top.id).stadium=2;
topGame.week=topGame.fixtures.findIndex(round=>round.some(([home])=>home===top.id));
G.autoWeek(topGame);
assert(top.marketSpending.income>=10.5,'first-tier AI club receives its home gate plus the stadium bonus');

const low=structuredClone(G.roster(s)[0]), high=structuredClone(G.roster(s).find(p=>p.pos==='FW'));
setRating(G,low,50);setRating(G,high,100);
assert.equal(G.marketWage(low),.1);
assert.equal(G.marketWage(high),1.64);
assert.equal(G.wage(low),low.salary,'existing contracts keep their signed wage');

const summer=G.newGame(62);
summer.week=summer.totalWeeks;
assert(G.advanceSummerWeek(summer).ok);
const summerClub=summer.clubs.find(c=>c.id>0&&summer.leagues[c.league].tier===4);
assert.equal(summerClub.marketSpending.wages,due(summer,summerClub.id));

const saved=G.newGame(63), ai=saved.clubs.find(c=>c.id>0&&saved.leagues[c.league].tier===1);
ai.marketSpending={season:saved.season,amount:3,income:5,carryover:7};
ai.reserveFunds=12345.67;saved.userReserveFunds=23456.78;saved.economyPolicyVersion=1;
const userBefore=saved.budget, aiBefore=G.clubMarketCapacity(saved,ai).budget;
assert(G.validSave(saved));
G.upgradeSave(saved);
assert.equal(saved.budget,round(userBefore+23456.78));
assert.equal(G.clubMarketCapacity(saved,ai).budget,round(aiBefore+12345.67));
assert(!('userReserveFunds' in saved)&&!('reserveFunds' in ai));
const migrated=JSON.stringify([saved.budget,ai.marketSpending]);
G.upgradeSave(saved);
assert.equal(JSON.stringify([saved.budget,ai.marketSpending]),migrated,'migration credits reserves once');
const graduate=G.roster(saved,ai.id).find(p=>!p.loan);
Object.assign(graduate,{age:25,atk:95,def:95,tech:95,pace:95,potential:110,salary:.08,contract:saved.season+1,promised:'rotation',joinedClub:ai.id,joinedAt:(saved.season-8)*52});
setRating(G,graduate,95);
const underContract=G.roster(saved,ai.id).find(p=>p!==graduate&&!p.loan);
Object.assign(underContract,{age:25,atk:95,def:95,tech:95,pace:95,potential:110,salary:.08,contract:saved.season+2});
setRating(G,underContract,95);
assert.equal(G.wage(graduate),.08,'an active AI contract keeps its agreed wage');
ai.facilitySeason=saved.season+1;
const noRenewal=structuredClone(saved);
const priorCash=G.clubMarketCapacity(saved,ai).baseBudget+ai.marketSpending.carryover+ai.marketSpending.income-ai.marketSpending.amount;
const protectedCash=G.clubMarketCapacity(saved,ai).baseBudget*(ai.objective==='promotion'?.75:.5);
const expectedCarry=round(priorCash-Math.max(0,priorCash-protectedCash)*.9);
noRenewal.players.find(p=>p.id===graduate.id).contract=saved.season+2;
noRenewal.week=noRenewal.totalWeeks;
assert(G.nextSeason(noRenewal));
saved.week=saved.totalWeeks;
assert(G.nextSeason(saved));
assert.equal(graduate.contract,saved.season+2);
assert(graduate.salary>.08&&graduate.salary<G.marketWage(graduate),'an AI renewal raises the wage while loyalty discounts the market rate');
assert.equal(round(ai.marketSpending.amount-noRenewal.clubs[ai.id].marketSpending.amount),round(graduate.salary*10),'AI renewal pays the same two-year signing bonus as the user');
assert.equal(underContract.salary,.08,'a signed wage is not changed before the contract expires');
assert(saved.budget>20000&&ai.marketSpending.carryover===expectedCarry,'migration preserves cash before the normal scale-based annual operating charge');
assert(!('userReserveFunds' in saved)&&!('reserveFunds' in ai));
assert(G.validSave(saved));

const debt=G.newGame(64), poor=debt.clubs.find(c=>c.id>0&&debt.leagues[c.league].tier===4);
poor.marketSpending={season:debt.season,amount:G.clubMarketCapacity(debt,poor).baseBudget+20,income:0,carryover:0,wages:20};
debt.week=debt.totalWeeks;
assert(G.nextSeason(debt));
assert.equal(poor.marketSpending.carryover,-20,'unpaid overspend remains a debt next season');
assert(G.validSave(debt));
console.log('PASS: AI weekly and summer wages, market-rate renewals with loyalty, loan shares, reserve refunds, operating charges and debt');
