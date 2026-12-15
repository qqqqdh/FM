'use strict';
const assert=require('node:assert/strict');
const G=require('../engine.js'), {setRating}=require('./rating-helper.cjs');
const s=G.newGame(29);
const candidates=s.clubs.filter(c=>c.id && s.leagues[c.league].tier===3 && !G.reserveName(c.name));
const [poor,rich]=candidates;
const squad=G.roster(s,poor.id), healthy=G.roster(s,rich.id);
const keepers=squad.filter(p=>p.pos==='GK');
assert(keepers.length>=2);
const expiringKeeper=keepers[0], otherKeeper=keepers[1];
for(const p of squad){
  p.age=25;p.injury=0;p.banned=0;p.salary=2;p.contract=s.season+1;
}
for(const p of keepers.slice(2)){p.club=-1;}
const core=squad.find(p=>p.pos==='FW');
core.contract=otherKeeper.contract=s.season+5;
const before={salary:core.salary,contract:core.contract};
poor.marketSpending={season:s.season,carryover:-100000,amount:0,income:0};
rich.marketSpending={season:s.season,carryover:100000,saleBalance:100000,amount:0,income:0};
for(const p of healthy){p.age=25;p.contract=s.season+1;}
const youth=s.aiAcademy.find(p=>p.academyClub===poor.id);
assert(youth);
Object.assign(youth,{age:19,pos:'GK',position:'GK',salary:.04,injury:0,banned:0});
setRating(G,expiringKeeper,68);setRating(G,youth,72);
const eligible=squad.filter(p=>p.club===poor.id&&p.contract===s.season+1).length;
// This club has cash for a signing bonus but a costly, binding outfield contract.
const faClub=candidates.find(c=>c!==poor&&c!==rich&&G.clubMarketCapacity(s,c).level<68);
const faSquad=G.roster(s,faClub.id), faKeepers=faSquad.filter(p=>p.pos==='GK');
for(const p of faSquad){p.contract=s.season+4;p.age=25;}
for(const p of faKeepers.slice(2))p.club=-1;
faSquad.find(p=>p.pos==='DF').salary=200;
const incumbent=faKeepers[0];setRating(G,incumbent,70);incumbent.contract=s.season+1;
for(const p of s.aiAcademy.filter(p=>p.academyClub===faClub.id))p.age=15;
const free=keepers[2];
Object.assign(free,{club:-1,age:20,position:'GK',salary:.05,injury:0,banned:0});
setRating(G,free,64);
free.potential=G.ovr(free); // Keep the replacement's signing bonus within the savings from letting the incumbent go.
faClub.marketSpending={season:s.season,carryover:150,saleBalance:150,income:0,amount:0};
const original=poor.directorId;
s.week=s.totalWeeks;assert(G.nextSeason(s));
function review(c){return s.directorSeasons.findLast(r=>r.club===c.id).financeReview;}
const a=review(poor), b=review(rich);
assert(a.crisis && a.expired>0 && a.afterContracts>a.contractForecast);
assert.equal(a.expired+a.renewed,eligible);
assert.equal(a.academyCover,1);
assert.equal(youth.club,poor.id);
assert.equal(expiringKeeper.club,-1);
assert(G.roster(s,poor.id).length>=16 && G.roster(s,poor.id).filter(p=>p.pos==='GK'&&!p.loan).length>=2);
assert.deepEqual({salary:core.salary,contract:core.contract},before);
assert.equal(b.expired,0);assert.equal(b.renewed,healthy.length);
assert.equal(review(faClub).freeCover,1);
const coverDeal=s.transfers.find(t=>t.to===faClub.id && t.recruitmentReason?.includes('만기 선수 대체'));
assert(coverDeal && coverDeal.cost>0 && incumbent.club===-1);
assert(G.roster(s,faClub.id).filter(p=>p.pos==='GK').length>=2);
assert.equal(a.responsibleDirector,original);
assert(G.validSave(s));
const loaded=G.importSave(JSON.parse(JSON.stringify(s)));assert(loaded);
const debtEntry=loaded.directorSeasons.find(r=>r.accounts?.debtIssued>0).accounts;
assert.equal(debtEntry.nextCarry,Math.round((debtEntry.closingCash-debtEntry.idleCost+debtEntry.debtIssued)*100)/100);
debtEntry.nextCarry+=1;
assert(!G.validSave(loaded));
debtEntry.nextCarry-=1;
assert.deepEqual(loaded.directorSeasons.findLast(r=>r.club===poor.id).financeReview,a);
// A director who improves operating cash flow while carrying old debt retains the financial mandate.
poor.marketSpending={season:s.season,carryover:-100000,amount:0,income:500};
poor.directorPoorSeasons=0;poor.directorMidtableSeasons=0;poor.directorGoldenGeneration=true;
s.week=s.totalWeeks;assert(G.nextSeason(s));
assert(review(poor).closingCash<0 && review(poor).cashFlow>0);
assert(!s.directorChanges.some(c=>c.previousDirector===original && c.reason==='financial_crisis'));
console.log('PASS: portfolio renewals, academy cover, binding contracts, available cash, responsible director and save round-trip');

