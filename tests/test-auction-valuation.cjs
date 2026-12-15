'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),G=require('../engine.js'),{setRating}=require('./rating-helper.cjs');
const base=G.newGame(42),baseline=process.argv[2]?require(path.resolve(process.argv[2])):null;
function fixture(peerRating){
  const s=structuredClone(base);s.transferAuctions=[];s.incoming=[];
  const buyer=s.clubs.find(c=>c.name==='리버풀'),seller=s.clubs.find(c=>c.name==='뉴캐슬');
  for(const c of s.clubs.slice(1)){c.marketSpending={season:s.season,amount:1e7,income:0};c.objective='stable';G.directorOf(s,c).investment='balanced';}
  buyer.marketSpending={season:s.season,amount:0,income:50000};
  const p=G.roster(s,seller.id).find(p=>p.pos==='FW'&&G.canRelease(s,p.id));
  Object.assign(p,{age:26,position:'ST',potential:96,transferListed:false,salary:.2,contract:s.season+2});setRating(G,p,96);
  for(const q of G.roster(s,seller.id).filter(q=>q!==p))setRating(G,q,70);
  seller.tactics.formation='4-3-3';seller.lineup=G.autoLineup(s,seller.id);
  buyer.tactics.formation='4-3-3';for(const q of G.roster(s,buyer.id).filter(q=>q.pos==='FW'))setRating(G,q,peerRating);
  buyer.lineup=G.autoLineup(s,buyer.id);
  return {s,p,buyer};
}
function trade(engine,fixture){
  const {s,p,buyer}=fixture,before=engine.clubMarketCapacity(s,buyer).budget,plan=engine.auctionPlan(s,p,buyer);
  assert(plan,'controlled club can recruit the player');
  const result=engine.startTransferAuction(s,p.id,buyer.id);assert(result.ok,result.message);
  assert.equal(result.auction.bids.length,1,'no unrelated bidder in the controlled demand experiment');
  while(engine.auctionOf(s,p.id))assert(engine.advanceTransferAuction(s,p.id).ok);
  const auction=s.auctionHistory.at(-1);assert.equal(p.club,buyer.id);assert(auction.fee<=plan.limit&&auction.fee<=before);
  assert(engine.validSave(s));return {fee:auction.fee,limit:plan.limit,base:plan.assessed};
}
const rows=[];
for(const peers of [55,60,65,70,75,80,85,90]){
  const current=fixture(peers),old=baseline?structuredClone(current):null;
  const result=trade(G,current);rows.push({peers,...result,...(baseline?{before:trade(baseline,old)}:{})});
}
assert.equal(new Set(rows.map(r=>r.base)).size,1,'the player and common valuation stay the same');
assert(rows[0].fee>rows.at(-1).fee,'a larger genuine starting-XI upgrade commands more money');
assert(new Set(rows.map(r=>Math.round(r.fee))).size>=6,'demand differences survive rounding to whole billions');
if(baseline)assert(new Set(rows.map(r=>Math.round(r.fee))).size>new Set(rows.map(r=>Math.round(r.before.fee))).size,'whole-price variety improves in the same controlled cohort');
{
  const {s,p,buyer}=fixture(70),squad=G.roster(s,buyer.id);
  buyer.tactics={...buyer.tactics,passing:1,press:1,preset:null};const neutral=G.auctionValuation(s,p,buyer,squad);
  buyer.tactics.passing=0;buyer.tactics.press=2;const suited=G.auctionValuation(s,p,buyer,squad);
  assert(suited.tactics>neutral.tactics&&suited.amount>neutral.amount,'tactical skills change the same club valuation');
  assert(G.auctionValuation(s,p,buyer,squad,2).amount<G.auctionValuation(s,p,buyer,squad,1).amount,'wage burden reduces willingness');
  const rotation=structuredClone(squad);rotation.filter(q=>q.pos==='FW').forEach(q=>setRating(G,q,110));
  assert(G.auctionValuation(s,p,buyer,rotation).role<suited.role,'a crowded stronger front line reduces expected playing time');
  assert.equal(G.auctionPlan(s,p,buyer,rotation),null,'a subjective appraisal cannot bypass the lack of squad need');
  p.age=21;p.potential=96;const hidden=G.auctionValuation(s,p,buyer,squad);p.potential=110;
  assert.deepEqual(G.auctionValuation(s,p,buyer,squad),hidden,'unscouted potential cannot change any appraisal factor');
  buyer.scouting=[{player:p.id,remaining:0}];G.directorOf(s,buyer).investment='youth';
  const training=G.clubFacilities(s,buyer.id).training;G.clubFacilities(s,buyer.id).training=1;
  const limited=G.auctionValuation(s,p,buyer,squad);G.clubFacilities(s,buyer.id).training=6;
  assert(G.auctionValuation(s,p,buyer,squad).development>limited.development,'development capacity changes the value of scouted growth room');
  G.clubFacilities(s,buyer.id).training=training;
  G.directorOf(s,buyer).investment='value';const plan=G.auctionPlan(s,p,buyer);assert(plan&&plan.limit<=plan.assessed*1.15,'value-investment safety ceiling remains tied to common known value');
}
console.log(JSON.stringify({controlled96:rows},null,2));
fs.mkdirSync('dist/reports',{recursive:true});fs.writeFileSync('dist/reports/market-valuation-controls.json',JSON.stringify({controlled96:rows},null,2));
console.log('PASS: genuine whole-price demand variation, tactics, playing role, development, wage cost, hidden potential and value ceiling');
