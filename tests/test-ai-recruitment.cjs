'use strict';
const assert = require('node:assert/strict'), G = require('../engine.js');
const s = G.newGame(42);
for(const d of s.directors){d.investment='balanced';d.ability=65;}
const buyer = s.clubs.find(c => c.id > 0 && s.leagues[c.league].flag === 'EN' && s.leagues[c.league].tier === 1);
const next = n => (Math.imul(n,1664525)+1013904223) >>> 0;
const seller = s.clubs.find(c=>c.name==='뉴캐슬');
assert.notEqual(seller.id,buyer.id);
const star = G.roster(s,seller.id).find(p => p.name === '조지 하워드');
Object.assign(star,{name:'AI 슈퍼스타',position:'ST',atk:110,def:110,tech:110,pace:110,age:23,potential:110,salary:.2});
Object.keys(star.attributes).forEach(k => { star.attributes[k] = 110; });
// A change of shape at the next market tick must still leave enough specialist strikers.
G.roster(s,seller.id).filter(p=>p.pos==='FW' && p!==star).slice(0,3).forEach(p=>{p.position='ST';});
seller.tactics.formation='4-3-3'; seller.lineup=G.autoLineup(s,seller.id);
assert(seller.lineup.includes(star.id),'test player is a starter above the former OVR 86 limit');
assert(G.corePlayers(s,seller.id).some(p=>p.id===star.id),'star is protected by the seller');
const rank=G.corePlayers(s,seller.id).findIndex(p=>p.id===star.id);
star.contract=s.season+2;
const protectedFee=Math.round(G.value(star)*.95*[2,1.8,1.6][rank]);
buyer.tactics.formation='4-3-3';
G.roster(s,buyer.id).filter(p=>p.pos==='FW').forEach(p=>{Object.assign(p,{atk:60,def:60,tech:60,pace:60});Object.keys(p.attributes).forEach(k=>{p.attributes[k]=60;});});
let id = Math.max(...s.players.map(p=>p.id),...s.academy.map(p=>p.id),...s.aiAcademy.map(p=>p.id));
while(G.roster(s,buyer.id).length<25)s.players.push({...G.roster(s,buyer.id).find(p=>p.pos==='FW'),id:++id});
buyer.marketSpending={season:s.season,amount:0,income:50000};
buyer.scouting=[{player:star.id,remaining:0}];
for(const c of s.clubs.slice(1)) c.objective='stable';
const weights=s.clubs.map(c=>c.id?1+Math.min(4,G.clubMarketCapacity(s,c).budget/(G.clubMarketCapacity(s,c).baseBudget+50)):0);
const total=weights.reduce((a,b)=>a+b,0), lower=weights.slice(0,buyer.id).reduce((a,b)=>a+b,0);
let seed=0;
while(next(seed)/4294967296*total<lower||next(seed)/4294967296*total>=lower+weights[buyer.id])seed++;
const budget=G.clubMarketCapacity(s,buyer).budget;
assert(budget>=G.value(star));
s.seed=seed;s.week=s.totalWeeks;
const expiring=structuredClone(s);
G.player(expiring,star.id).contract=s.season+1;
assert(G.advanceSummerWeek(expiring).ok);
assert(G.advanceSummerWeek(s).ok);
assert(!s.transfers.some(t=>t.player===star.id&&t.to===buyer.id),'new auctions allow one market tick for user participation');
assert(G.advanceSummerWeek(expiring).ok);assert(G.advanceSummerWeek(s).ok);
assert(s.transfers.some(t=>t.text.includes(`AI 슈퍼스타: ${seller.name} → ${buyer.name}`)));
assert(G.roster(s,buyer.id).length<=25);
assert(G.clubMarketCapacity(s,buyer).budget<budget);
const receipt = s.transfers.find(t=>t.player===star.id && t.from===seller.id && t.to===buyer.id);
assert(receipt && receipt.fee>0);
assert.equal(receipt.coachStyle,buyer.coachStyle);
assert.equal(receipt.skills.passing,star.attributes.passing);
assert(receipt.fee>=protectedFee*.95&&receipt.fee<=protectedFee*1.15,'AI-to-AI transfer includes the core-player premium and bounded negotiation');
const discounted=expiring.transfers.find(t=>t.player===star.id&&t.to===buyer.id);
assert(discounted&&discounted.fee<receipt.fee&&discounted.fee>=receipt.fee*.94,'one year versus two years left does not cause a market price cliff');
assert(seller.marketSpending.income>=receipt.fee,'AI seller receives the fee');
assert(buyer.marketSpending.amount>=receipt.fee,'AI buyer pays the fee');
assert(G.validSave(JSON.parse(JSON.stringify(s))));
// Four fullbacks must never make the only two centre-backs look surplus.
const backLine=G.roster(s,seller.id).filter(p=>p.pos==='DF');
seller.tactics.formation='4-3-3';
backLine.forEach((p,i)=>{p.position=i<2?'CB':i%2?'LB':'RB';p.injury=0;p.banned=0;});
assert(!G.canRelease(s,backLine[0].id));
backLine[2].position=backLine[3].position='CB';
assert(G.canRelease(s,backLine[0].id));
backLine[1].injury=3;backLine[2].banned=1;
assert(!G.canRelease(s,backLine[0].id));
const emergency=G.newGame(36);
const shortClub=emergency.clubs[1], squad=G.roster(emergency,shortClub.id);
shortClub.tactics.formation='4-3-3';
shortClub.marketSpending={season:emergency.season,amount:0,carryover:500,income:0};
G.directorOf(emergency,shortClub).investment='balanced';
for(const q of squad.filter(q=>q.position==='CB')) q.position='RB';
const cover=emergency.players.find(q=>q.club>1&&q.position==='CB'&&!emergency.clubs[q.club].lineup.includes(q.id));
Object.assign(cover,{club:-1,age:22,salary:.15,injury:0,banned:0});
const level=G.clubMarketCapacity(emergency,shortClub).level;
require('./rating-helper.cjs').setRating(G,cover,Math.round(level));
emergency.week=3;emergency.seed=42;
G.aiContractMarket(emergency);
assert.equal(cover.club,shortClub.id,'a funded team with no centre-back finds available free-agent cover');
assert.equal(emergency.transfers[0].recruitmentReason,'CB 선발 공백');
assert.equal(G.playerFinances(emergency,cover).find(row=>row.club===shortClub.id).paid,emergency.transfers[0].cost);
const keeperWorld=G.newGame(36);
function keeperSearch({investment='youth',youngAge=null,ready=false,funded=true}={}) {
  const state=structuredClone(keeperWorld), club=state.clubs[1];
  Object.assign(club,{marketSpending:{season:state.season,amount:funded?0:1e6,carryover:funded?500:0,income:0}});
  G.directorOf(state,club).investment=investment;
  const keepers=G.roster(state,club.id).filter(p=>p.pos==='GK');
  for (const p of keepers) p.injury=5;
  if (ready) keepers[0].injury=0;
  const agents=state.players.filter(p=>p.club>1&&p.pos==='GK'&&!state.clubs[p.club].lineup.includes(p.id)).slice(0,2);
  const level=Math.round(G.clubMarketCapacity(state,club).level);
  for (const [i,p] of agents.entries()) {
    if (i && youngAge==null) continue;
    Object.assign(p,{club:-1,age:i?youngAge:29,salary:.15,injury:0,banned:0});
    require('./rating-helper.cjs').setRating(G,p,level-i);
  }
  state.week=3;state.seed=42;G.aiContractMarket(state);
  return {transfer:state.transfers.find(t=>t.to===club.id && agents.some(p=>p.id===t.player)),
    veteran:agents[0],young:agents[1],year:state.season};
}
for(const investment of ['youth','rebuild']){
  const rescue=keeperSearch({investment});
  assert.equal(rescue.transfer?.player,rescue.veteran.id);
  assert.match(rescue.transfer.recruitmentReason,/1년 긴급 계약/);
  assert.equal(rescue.veteran.contract,rescue.year+1);
  const normal=keeperSearch({investment,youngAge:investment==='youth'?21:23});
  assert.equal(normal.transfer?.player,normal.young.id,'affordable in-policy keeper gets priority over a higher-rated veteran');
  assert.equal(normal.transfer.recruitmentReason,'GK 선발 공백');
}
assert.equal(keeperSearch({ready:true}).transfer,undefined);
assert.equal(keeperSearch({funded:false}).transfer,undefined);
console.log('PASS: a full AI squad replaces a weaker player with an affordable elite starter');
