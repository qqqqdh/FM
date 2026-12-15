'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js'),{setRating}=require('./rating-helper.cjs');
const s=G.newGame(42),club=(flag,tier)=>s.clubs.find(c=>c.id&&s.leagues[c.league].flag===flag&&s.leagues[c.league].tier===tier&&!G.reserveName(c.name));
const strong=club('DE',2),weak=club('TH',1),top=club('EN',1);
for(const c of [strong,weak,top]){c.objective='stable';c.marketSpending={season:s.season,amount:0,income:10000};G.directorOf(s,c).investment='balanced';}
assert(G.leagueMarketLevel(s,strong.league)>G.leagueMarketLevel(s,weak.league),'strong-country second division can outrank a weaker first division');
assert(G.clubMarketCapacity(s,strong).rating>G.clubMarketCapacity(s,weak).rating);
assert(G.clubMarketCapacity(s,strong).rating>84,'second divisions no longer have a blanket OVR 84 limit');
const p=G.roster(s,weak.id).find(p=>p.pos==='FW'&&G.canRelease(s,p.id));
Object.assign(p,{age:26,position:'ST',salary:.2,potential:86,contract:s.season+3,transferListed:true,ambition:100});setRating(G,p,86);
G.roster(s,strong.id).filter(q=>q.pos==='FW').forEach(q=>setRating(G,q,60));
assert.equal(G.wageDemand(s,p,strong.id).premium,0,'moving to the stronger second division has no downward wage surcharge');
assert(G.auctionPlan(s,p,strong),'a funded second-division club can bid for an OVR 86 reinforcement');
const before=JSON.stringify([s.seed,s.players,s.clubs.map(c=>c.marketSpending)]),loaded=G.importSave(structuredClone(s));
assert(loaded&&G.validSave(loaded));assert.equal(JSON.stringify([loaded.seed,loaded.players,loaded.clubs.map(c=>c.marketSpending)]),before,'loading preserves player contracts and club money');
{
  const tie=structuredClone(loaded),buyers=[tie.clubs[weak.id],tie.clubs[strong.id]],seller=tie.clubs[top.id];
  const candidate=G.roster(tie,seller.id).find(q=>q.pos==='FW'&&G.canRelease(tie,q.id));
  Object.assign(candidate,{age:31,position:'ST',salary:.2,potential:75,transferListed:true,contract:tie.season+2});setRating(G,candidate,75);
  for(const c of buyers){G.roster(tie,c.id).filter(q=>q.pos==='FW').forEach(q=>setRating(G,q,60));c.lineup=G.autoLineup(tie,c.id);}
  tie.transferAuctions=[];const opened=G.startTransferAuction(tie,candidate.id,strong.id);assert(opened.ok);
  const a=opened.auction,plans=buyers.map(c=>G.auctionPlan(tie,candidate,c,undefined,candidate.id));assert(plans.every(Boolean));
  const salary=Math.max(...plans.map(p=>p.salary));
  a.bids=buyers.map((c,i)=>({club:c.id,...plans[i],cash:a.reserve,credit:0,salary,raises:0,withdrawn:false}));a.round=3;
  assert(G.advanceTransferAuction(tie,candidate.id).ok);assert.equal(candidate.club,strong.id,'equal cash and wages favor the stronger league over the first-division label');
  assert(G.validSave(tie));
}
strong.marketSpending={season:s.season,amount:1e7,income:0};assert.equal(G.auctionPlan(s,p,strong),null,'higher league appeal does not create spending money');
strong.marketSpending={season:s.season,amount:0,income:10000};
const level=G.leagueMarketLevel(s,weak.league);p.potential=110;p.fitness=5;p.injury=8;
assert.equal(G.leagueMarketLevel(s,weak.league),level,'hidden potential and temporary fitness do not change league status');
p.injury=0;p.fitness=100;
const star=G.roster(s,top.id).find(p=>p.pos==='FW'&&G.canRelease(s,p.id));
Object.assign(star,{age:26,position:'ST',salary:.2,potential:86,contract:s.season+3,transferListed:true});setRating(G,star,86);
G.roster(s,weak.id).filter(q=>q.pos==='FW').forEach(q=>setRating(G,q,60));
assert(G.wageDemand(s,star,weak.id).premium>0,'moving to a materially weaker first division still requires a wage premium');
star.history=[{season:s.season-1,goals:12},{season:s.season-2,goals:12}];
assert.equal(G.auctionPlan(s,star,weak),null,'a productive prime-age star can refuse a weaker league even when both are first divisions');
console.log(JSON.stringify({strongSecond:G.clubMarketCapacity(s,strong).rating,weakFirst:G.clubMarketCapacity(s,weak).rating,strongLevel:G.leagueMarketLevel(s,strong.league),weakLevel:G.leagueMarketLevel(s,weak.league)}));
console.log('PASS: country and current-XI appeal, OVR eligibility, wage direction, player refusal, affordability, hidden information and legacy import');
