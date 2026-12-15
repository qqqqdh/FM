'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js');
const {setRating}=require('./rating-helper.cjs');
const s=G.newGame(83);
const league=(flag,tier)=>s.leagues.find(l=>l.flag===flag&&l.tier===tier);
const flag=id=>s.leagues[s.clubs[id].league].flag;
const afc=s.competitions.find(c=>c.id==='afc-champions');
const kr=afc.participants.find(id=>flag(id)==='KR'),jp=afc.participants.find(id=>flag(id)==='JP');
// The second game ends level after extra time; the saved shoot-out winner earns the final.
afc.results=[{h:kr,a:jp,hg:2,ag:0},{h:jp,a:kr,hg:1,ag:1,winner:kr,label:'결승'}];
const regional=s.competitions.find(c=>c.id==='lower-continent-europe');
const entrant=nation=>regional.participants.find((id,i)=>flag(id)===nation&&regional.qualifyingTiers[i]===4);
regional.results=[{h:entrant('EN'),a:entrant('DE'),hg:1,ag:0}];
s.competitions.find(c=>c.kind==='domestic').results=[{h:jp,a:kr,hg:9,ag:0}];
s.week=s.totalWeeks;assert(G.nextSeason(s));
assert.equal(league('KR',1).prestige,4);assert.equal(league('JP',1).prestige,-4);
assert.equal(league('KR',2).prestige,1);
assert.equal(league('EN',4).prestige,.65);assert.equal(league('DE',4).prestige,-.65);
const restored=G.importSave(structuredClone(s));assert(restored);
assert.deepEqual(restored.leagues.map(l=>l.prestige),s.leagues.map(l=>l.prestige));
const leagueId=s.leagues.indexOf(league('KR',1)),club=s.clubs.find(c=>c.league===leagueId);
const player=G.roster(s,s.clubs.find(c=>s.leagues[c.league].flag==='JP'&&s.leagues[c.league].tier===1).id)[0];
player.salary=1;player.ambition=100;
const high=G.wageDemand(s,player,club.id),level=G.leagueMarketLevel(s,leagueId);
league('KR',1).prestige=-4;
assert.equal(G.leagueMarketLevel(s,leagueId),level-8);
assert(G.wageDemand(s,player,club.id).salary>high.salary && high.discount>0);
assert.equal(player.salary,1);
league('KR',1).prestige=8.1;assert(!G.validSave(s));league('KR',1).prestige=4;
s.week=s.totalWeeks;assert(G.nextSeason(s));assert.equal(league('KR',1).prestige,2.8);

const legacy=G.newGame(17);
const champions=legacy.competitions.find(c=>c.id==='champions');
const oldWinner=champions.participants[0],nation=legacy.leagues[legacy.clubs[oldWinner].league].flag;
legacy.leagues.forEach(l=>delete l.prestige);
legacy.honors.push({competition:champions.name,winner:oldWinner,season:legacy.season-1});
G.upgradeSave(legacy);
const seeded=legacy.leagues.find(l=>l.flag===nation&&l.tier===1);assert.equal(seeded.prestige,1);
G.upgradeSave(legacy);assert.equal(seeded.prestige,1);

const loan=G.newGame(42), q=loan.academy.find(p=>G.loanOffers(loan,p.id,0,450).some(o=>o.optionLimit>0));
assert(q);
const offer=G.loanOffers(loan,q.id,0,450).find(o=>o.optionLimit>0);
const highQuote=G.loanOut(loan,q.id,offer.club,offer.optionLimit+1000,0,450,25);
assert(!highQuote.ok);assert.equal(highQuote.purchaseCounter,offer.purchasePrice);
assert(G.loanOut(loan,q.id,offer.club,1,0,450,25).ok);
const borrower=loan.clubs[offer.club];borrower.marketSpending.income+=100;
// The borrower wants this affordable starter. Only half the promised minutes have been played.
for(const peer of G.roster(loan,borrower.id).filter(p=>p!==q&&p.position===q.position)){
  setRating(G,peer,40);
}
q.salary=.1; q.leagueStats={matches:3,starts:3,minutes:225,goals:0,assists:0,shots:0,onTarget:0,cleanSheets:0}; q.loan.startClubPlayed=0;
const poor=structuredClone(loan),poorClub=poor.clubs[offer.club];
poorClub.marketSpending.amount+=G.clubMarketCapacity(poor,poorClub).budget+1;
for(const game of [loan,poor]){game.week=game.totalWeeks;game.summerWeek=4;assert(!G.windowOpen(game));assert(G.nextSeason(game));}
const decision=game=>game.loanDecisions.filter(d=>d.player===q.id&&d.from===0);
assert.equal(decision(loan).length,1);assert.equal(decision(loan)[0].decision,'accepted');
assert.equal(decision(poor).length,1);assert.equal(decision(poor)[0].reason,'insufficient_budget');
for(const game of [loan,poor]){
  assert.equal(game.ledger.filter(e=>e.label.includes(q.name)&&e.label.includes('위약금')).length,1);
  assert(G.validSave(game));
}
// The same fourth-tier club can bid for a productive top-division player once it can fund the fee and wages.
const funded=G.newGame(83);
const fourth=funded.clubs.find(c=>c.id && funded.leagues[c.league].flag==='KR' && funded.leagues[c.league].tier===4 && !G.reserveName(c.name));
const source=funded.clubs.find(c=>c.name==='대구 FC');
G.directorOf(funded,fourth).investment='balanced';
const star=G.roster(funded,source.id).find(p=>p.pos==='FW'&&G.canRelease(funded,p.id));
Object.assign(star,{age:25,position:'ST',salary:.45,ambition:65,potential:96,transferListed:true,
  history:[{season:funded.season-1,goals:12},{season:funded.season-2,goals:14}]});
setRating(G,star,88);
for(const peer of G.roster(funded,fourth.id).filter(p=>p.pos==='FW'))setRating(G,peer,60);
const line=G.clubMarketCapacity(funded,fourth);
assert.equal(G.auctionPlan(funded,star,fourth),null);
fourth.marketSpending={season:funded.season,amount:0,income:0,carryover:3000,saleBalance:2900};
const wealth=G.clubMarketCapacity(funded,fourth),plan=G.auctionPlan(funded,star,fourth);
assert.equal(wealth.level,line.level);
assert(wealth.wage>line.wage && wealth.rating>=88 && wealth.rating>line.rating);
assert(plan && plan.salary>line.wage && plan.limit>=G.askingPrice(funded,star.id)*.5);
assert.equal(G.clubMarketCapacity(funded,fourth,0).financialAppeal,0);
console.log('PASS: international results, shoot-outs, domestic exclusion, qualifying division, wage response, decay, legacy imports, fourth-tier negotiation and final affordable buyout');
