'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

const s = G.newGame(42);
// A registered call-up earns credit only on a league appearance for the parent.
const playing=new Set(s.fixtures[0].flat(Infinity));
const linked=s.clubs.find(c=>G.reserveParent(s,c)?.id>0 && playing.has(G.reserveParent(s,c).id));
assert(linked);
const parent=G.reserveParent(s,linked);
const starter=G.player(s,parent.lineup[0]);
starter.reserveCallUp={reserve:linked.id,parent:parent.id,season:s.season,week:0,minutes:0};
G.autoWeek(s);
assert(starter.reserveCallUp.minutes>0);
assert.equal(linked.development.firstTeamMinutes,starter.reserveCallUp.minutes);
assert.equal(linked.development.debuts,1);
const offer = s.academy[0];
s.week = s.totalWeeks;
const borrower = G.loanOffers(s,offer.id,0,900)[0];
assert(borrower);
assert(G.loanOut(s,offer.id,borrower.club,1,0,900,25).ok);
offer.leagueStats = {minutes:1080,matches:12,starts:12,goals:1,assists:1,shots:2,onTarget:1,cleanSheets:0};
assert.equal(G.loanStat(s,offer,'matches'),0);
assert.equal(G.loanStat(s,offer,'minutes'),0);
G.aiContractMarket(s);
assert.equal(offer.loan.buyoutChecks.insufficient_minutes,1);
assert(!s.loanDecisions.some(x=>x.player===offer.id && x.decision==='accepted'));

// Evaluate identical low balances with very different commitments.
const clubs=s.clubs.filter(c=>c.id && s.leagues[c.league].tier===1 && !G.reserveName(c.name));
const solvent=clubs[0], distressed=clubs[1];
for (const club of [solvent,distressed]) {
  const grant=G.clubMarketCapacity(s,club).baseBudget;
  club.marketSpending={season:s.season,amount:grant,income:0,carryover:0,wages:0};
  for (const p of G.roster(s,club.id)) { p.contract=s.season+4; p.salary=club===solvent?.01:100; }
}
const reserves=s.clubs.filter(c=>c.id && G.reserveParent(s,c));
for (const [i,club] of reserves.slice(0,2).entries()) {
  club.played=20;
  club.development={under23Minutes:9000,growth:i?0:4,debuts:0,firstTeamMinutes:0};
  club.pts=i?99:0;
}
const opening=solvent.openingExpectedRank;
assert(G.nextSeason(s));
const last=c=>s.directorSeasons.find(r=>r.club===c.id && r.season===s.season-1);
assert.equal(last(solvent).expectedRank,opening);
assert.equal(last(solvent).lowBudget,true);
assert.equal(last(solvent).financeReview.crisis,false);
assert.equal(last(distressed).financeReview.crisis,true);
assert.equal(last(reserves[0]).targetMet,true);
assert.equal(last(reserves[1]).targetMet,false);
assert.equal(G.loanStat(s,offer,'minutes'),0);
offer.leagueStats.minutes=450;
assert.equal(G.loanStat(s,offer,'minutes'),450);
assert.equal(G.loanStat(s,{loan:{until:s.season+2},leagueStats:{minutes:1080}},'minutes'),0);
assert.equal(G.loanStat(s,{loan:{startSeason:s.season,startMinutes:90},leagueStats:{minutes:120}},'minutes'),30);
assert(G.validSave(s));
console.log('PASS: summer contracts, opening expectations, reserve development and payroll-backed director reviews');
