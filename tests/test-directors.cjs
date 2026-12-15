'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js');
const {setRating}=require('./rating-helper.cjs');
const s=G.newGame(42);
assert(G.validSave(s));
assert.equal(s.directors.length,s.clubs.length-1);
assert.equal(G.directorOf(s,s.clubs[0]),null);
assert.equal(s.clubs[0].directorId,undefined);
assert.deepEqual(new Set(s.directors.map(d=>d.investment)),new Set(Object.keys(G.INVESTMENT_STYLES)));
assert(s.clubs.slice(1).every(c=>G.directorOf(s,c).football===c.style));

const legacy=structuredClone(s),people=JSON.stringify([legacy.players,legacy.academy,legacy.aiAcademy]);
for(const key of ['directorVersion','directors','directorChanges','directorSeasons'])delete legacy[key];
for(const c of legacy.clubs)for(const key of ['directorId','directorActivity','directorPoorSeasons','directorMidtableSeasons','directorGoldenGeneration'])delete c[key];
legacy.clubs[1].style='게겐프레싱';
const seed=legacy.seed,tactics=JSON.stringify(legacy.clubs.map(c=>c.tactics));
assert(G.validSave(legacy));
const migrated=G.importSave(legacy);assert(migrated&&G.validSave(migrated));
assert.equal(G.directorOf(migrated,migrated.clubs[1]).football,'게겐프레싱');
assert.equal(migrated.seed,seed,'personnel migration preserves match RNG');
assert.equal(JSON.stringify([migrated.players,migrated.academy,migrated.aiAcademy]),people,'personnel migration preserves players');
assert.equal(JSON.stringify(migrated.clubs.map(c=>c.tactics)),tactics);
const personnel=JSON.stringify(migrated.directors);
assert(G.importSave(migrated));assert.equal(JSON.stringify(migrated.directors),personnel,'migration is idempotent');

const club=s.clubs.find(c=>c.id&&c.league===0),d=G.directorOf(s,club),p=G.roster(s,0).find(p=>p.pos==='FW');
for(const c of s.clubs.slice(1))c.marketSpending={season:s.season,amount:1e7,income:0,carryover:0,wages:0};
club.marketSpending={season:s.season,amount:0,income:0,carryover:5000,wages:0};
club.objective='stable';
Object.assign(p,{age:27,potential:110,position:'ST'});setRating(G,p,92);p.salary=.5;
const offers=()=>G.getTransferOffers(s,p.id).find(o=>o.club===club.id);
s.transferAuctions=[];s.incoming=[];
d.investment='balanced';const balanced=offers(),balancedLimit=G.auctionPlan(s,p,club).limit;assert(balanced,'controlled buyer can recruit the same immediate reinforcement');
d.investment='winNow';assert(offers().score>balanced.score,'win-now prefers the prime-age player');assert(G.auctionPlan(s,p,club).limit>balancedLimit,'win-now stays in the auction at a higher price');
d.investment='rebuild';assert.equal(offers(),undefined,'rebuild refuses a 27-year-old permanent signing');
d.investment='youth';assert.equal(offers(),undefined,'youth refuses a 27-year-old permanent signing');
p.age=22;d.investment='rebuild';assert(offers(),'rebuild accepts under-23 reinforcement');
d.investment='youth';assert.equal(offers(),undefined,'youth also enforces its stricter age boundary');
p.age=21;assert(offers(),'youth accepts a 21-year-old reinforcement');
d.investment='value';assert.equal(G.directorRecruitment(s,p,club,G.value(p)*1.2),null,'value refuses an overpriced deal');
assert.notEqual(G.directorRecruitment(s,p,club,G.value(p,Math.min(110,G.ovr(p)+6))),null);
const prospect=structuredClone(p);prospect.age=21;prospect.potential=G.ovr(prospect);
const unseen=G.directorRecruitment(s,prospect,club,G.value(prospect,Math.min(110,G.ovr(prospect)+6))*1.1);
prospect.potential=110;
assert.equal(G.directorRecruitment(s,prospect,club,G.value(prospect,Math.min(110,G.ovr(prospect)+6))*1.1),unseen,'value investing cannot see unscouted potential');

const sale=G.roster(s,club.id).find(p=>G.canRelease(s,p.id));sale.transferListed=true;sale.age=30;
d.investment='balanced';const ordinary=G.askingPrice(s,sale.id);
d.investment='rebuild';assert(G.askingPrice(s,sale.id)<ordinary,'rebuild makes older players easier to sell');
sale.age=20;d.investment='balanced';const youthPrice=G.askingPrice(s,sale.id);
d.investment='winNow';assert(G.askingPrice(s,sale.id)<youthPrice);
d.investment='youth';assert(G.askingPrice(s,sale.id)>youthPrice,'youth protects younger assets');
p.age=27;const rejectedSwap=G.deal(s,sale.id,10000,p.id,false,G.wage(sale));assert(!rejectedSwap.ok&&rejectedSwap.message.includes('단장'),'a trade cannot bypass the buyer age policy');
const core=G.corePlayers(s,club.id)[0];core.transferListed=false;
d.investment='balanced';const held=G.askingPrice(s,core.id);
d.investment='value';assert(G.askingPrice(s,core.id)<held,'value investors accept a profitable offer for a core player');
for(const [investment,improved] of [['winNow','training'],['youth','youth']]){
  d.investment=investment;club.facilities={training:1,youth:1,recovery:0,stadium:0};delete club.facilitySeason;
  G.manageAIFacilities(s);assert.equal(club.facilities[improved],2,'facility priority follows the investment philosophy');
}

const context={oldTier:1,newTier:1,crisis:false,golden:false};
for(const [input,reason,preferred] of [
  [{newTier:2},'relegation',['rebuild','value']],
  [{crisis:true},'financial_crisis',['value']],
  [{golden:true},'golden_generation',['youth']],

]){club.directorGoldenGeneration=false;const event=G.directorSituation(s,club,{...context,...input});assert.equal(event.reason,reason);assert.deepEqual(event.preferred,preferred);}
assert.equal(G.directorSituation(s,club,{...context,oldTier:2,newTier:1}),null,'promotion alone retains the director');
const seniorStarters=club.lineup.map(id=>({...G.player(s,id),age:31,salary:1,loan:null}));
const crisis=G.directorSituation(s,club,{...context,squad:seniorStarters,crisis:true});
assert.deepEqual(crisis.preferred,['rebuild']);assert.match(crisis.detail,/주급/);
const youngForwards=seniorStarters.map(p=>({...p,pos:'FW',position:'ST',age:20}));
const stocked=G.directorSituation(s,club,{...context,golden:true,squad:youngForwards});
assert.deepEqual(stocked.preferred,['balanced']);assert.match(stocked.detail,/선발 공백/);
club.directorMidtableSeasons=3;assert.equal(G.directorSituation(s,club,context).reason,'midtable_stagnation');
assert.deepEqual(G.directorSituation(s,club,{...context,squad:seniorStarters}).preferred,['rebuild']);
club.directorMidtableSeasons=0;club.directorPoorSeasons=2;assert.equal(G.directorSituation(s,club,context).reason,'missed_targets');
club.directorPoorSeasons=0;club.directorGoldenGeneration=true;assert.equal(G.directorSituation(s,club,{...context,golden:true}),null,'a continuing golden generation does not replace the director every year');

const career=G.newGame(42),bottom=career.clubs.find(c=>c.id&&c.league===0),old=G.directorOf(career,bottom);
for(const c of career.clubs.filter(c=>c.league===0)){c.played=20;c.pts=60;}
bottom.pts=0;career.week=career.totalWeeks;
assert(G.nextSeason(career));assert(G.validSave(career));
const change=career.directorChanges.find(x=>x.club===bottom.id);
assert.equal(change.reason,'relegation');assert(['rebuild','value'].includes(change.newInvestment));
assert.equal(old.career.at(-1).to,2026);assert.equal(old.career.at(-1).played,20);assert.equal(old.career.at(-1).relegations,1);
assert.equal(G.directorOf(career,bottom).career.at(-1).from,2027);
assert.equal(career.directorSeasons.length,career.clubs.length-1);
assert(career.directorChanges.some(c=>c.previousFootball!==c.newFootball),'strategic reversals can change football philosophy');
assert(career.directorChanges.some(c=>c.previousFootball===c.newFootball),'other appointments can preserve it');
assert(career.news.some(n=>n.title==='단장 교체'));
const roundTrip=G.importSave(JSON.parse(JSON.stringify(career)));assert(roundTrip&&G.validSave(roundTrip));
assert.deepEqual(roundTrip.directors,career.directors);assert.deepEqual(roundTrip.directorSeasons,career.directorSeasons);
for(const mutate of [x=>x.directors[0].ability=NaN,x=>x.clubs[0].directorId=1,x=>x.clubs[1].directorId=x.clubs[2].directorId,x=>x.directorChanges[0].reason='fake',x=>x.directorSeasons[0].signings=-1,x=>x.directors[0].career[0].spent=Infinity]){
  const corrupt=structuredClone(career);mutate(corrupt);assert(!G.validSave(corrupt),'malformed personnel and financial history are rejected');
}

const situations=G.newGame(42),[stagnant,distressed,missed,golden]=situations.clubs.slice(1,5),originalStagnant=stagnant.directorId;
G.directorOf(situations,golden).investment='balanced';
for(const p of G.roster(situations,golden.id).slice(0,3)){p.age=18;setRating(G,p,65);p.potential=110;}
for(let year=0;year<3;year++){
  const targets=[stagnant,distressed,missed,golden],others=situations.clubs.filter(c=>c.league===0&&!targets.includes(c));
  others.forEach((c,i)=>{c.played=20;c.pts=i<8?60:10;});
  targets.forEach((c,i)=>{c.played=20;c.pts=30-i;c.objective=c===missed&&year<2?'title':'stable';c.marketSpending={season:situations.season,amount:0,income:0,carryover:10000,wages:0};c.directorGoldenGeneration=c!==golden||year>0;});
  distressed.marketSpending={season:situations.season,amount:G.clubMarketCapacity(situations,distressed).baseBudget*3,income:0,carryover:0,wages:0};
  // A financial crisis without a concentration of veteran wages uses the standard value policy.
  for (const p of G.roster(situations,distressed.id)) p.age=26;
  for (const p of G.roster(situations,stagnant.id)) p.age=26;
  situations.week=situations.totalWeeks;assert(G.nextSeason(situations));assert(G.validSave(situations));
  if(year===0){const x=situations.directorChanges.find(x=>x.club===golden.id);assert.equal(x.reason,'golden_generation');assert.equal(x.newInvestment,'youth');}
  if(year===1){assert.equal(situations.directorChanges.find(x=>x.club===distressed.id).reason,'financial_crisis');assert.equal(G.directorOf(situations,distressed).investment,'value');assert.equal(situations.directorChanges.find(x=>x.club===missed.id).reason,'missed_targets');assert.equal(stagnant.directorId,originalStagnant,'midtable pressure waits for three actual seasons');}
}
assert.equal(situations.directorChanges.find(x=>x.club===stagnant.id).reason,'midtable_stagnation');
assert.equal(G.directorOf(situations,stagnant).investment,'winNow');
assert.equal(situations.coachChanges.filter(x=>x.club===missed.id).at(-1).directorId,G.directorOf(situations,missed).id);

const market=G.newGame(42);for(let i=0;i<4;i++)G.autoWeek(market);
const trades=market.transfers.filter(t=>t.directorId&&['transfer','free'].includes(t.kind));assert(trades.length);
assert(trades.every(t=>t.investment!=='youth'||t.age<=21));assert(trades.every(t=>t.investment!=='rebuild'||t.age<=23));
assert(trades.every(t=>G.directorOf(market,market.clubs[t.to]).id===t.directorId));
assert(G.validSave(market));
console.log('PASS directors: migration, persistence, controlled recruitment/price differences, appointments, careers, football changes, actual transactions and malformed-save rejection.');
