'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),G=require('../engine.js'),{setRating}=require('./rating-helper.cjs');
const hash=s=>crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex');
const base=G.newGame(42),seller=base.clubs.find(c=>c.name==='뉴캐슬');
const target=G.roster(base,seller.id).find(p=>p.pos==='FW'&&G.canRelease(base,p.id));
Object.assign(target,{age:20,potential:90,transferListed:true,salary:.2,contract:base.season+2});setRating(G,target,78);
const buyer=base.clubs.find(c=>c.name==='리버풀');buyer.marketSpending={season:base.season,amount:0,income:50000};G.directorOf(base,buyer).investment='winNow';
G.roster(base,buyer.id).filter(p=>p.pos==='FW').forEach(p=>setRating(G,p,65));
const started=G.startTransferAuction(base,target.id,buyer.id);assert(started.ok);assert(started.auction.bids.length);
while(G.auctionOf(base,target.id)){const result=G.advanceTransferAuction(base,target.id);assert(result.ok,result.message);}
assert.notEqual(target.club,seller.id);assert(target.club>0);assert(G.canRelease(base,target.id));assert(G.validSave(base));
const copy=()=>structuredClone(base);
function rejectedWithoutChanges(s,run){const before=hash(s),result=run();assert.equal(result.ok,false,'completed transfer must not reopen in the same window');assert.match(result.message,/이적시장|재이적|재입찰/);assert.equal(hash(s),before,'a rejected retry cannot change money, ownership, history or RNG');}
{
  const s=copy();rejectedWithoutChanges(s,()=>G.startTransferAuction(s,target.id));
  s.week=4;rejectedWithoutChanges(s,()=>G.startTransferAuction(s,target.id));
  const loaded=G.importSave(JSON.parse(JSON.stringify(s)));assert(loaded);rejectedWithoutChanges(loaded,()=>G.startTransferAuction(loaded,target.id));
  s.budget=100000;rejectedWithoutChanges(s,()=>G.deal(s,target.id,10000,null,false,G.wageDemand(s,G.player(s,target.id)).salary));
}
for(const week of [11,base.totalWeeks]){const s=copy();s.week=week;assert(G.startTransferAuction(s,target.id).ok,'a new market permits a new auction');}
{
  const s=copy();s.season++;s.week=0;assert(G.startTransferAuction(s,target.id).ok,'next season unlocks');
}
{
  const s=copy(),p=G.player(s,target.id);s.transfers=s.transfers.filter(t=>t.player!==p.id);
  assert(G.startTransferAuction(s,p.id).ok,'unsold history alone does not lock a player');
}
{
  const s=copy(),p=G.player(s,target.id);delete s.transfers.find(t=>t.player===p.id).kind;
  rejectedWithoutChanges(s,()=>G.startTransferAuction(s,p.id));assert(G.importSave(s),'legacy transfer logs still load');
  const entry=s.transfers.find(t=>t.player===p.id);entry.text='테스트 시즌 임대';assert(G.startTransferAuction(s,p.id).ok,'legacy loans do not create a permanent-transfer lock');
}
{
  const s=copy(),p=G.player(s,target.id),entry=s.transfers.find(t=>t.player===p.id);entry.kind='free';entry.from=-1;
  rejectedWithoutChanges(s,()=>G.startTransferAuction(s,p.id));
}
// A stale pre-fix auction may load, but must not settle a second transfer.
{
  const s=copy();s.week=11;const a=G.startTransferAuction(s,target.id).auction;assert(a);s.week=0;a.round=3;
  const owner=G.player(s,target.id).club,budget=s.budget,transfers=s.transfers.length,result=G.advanceTransferAuction(s,target.id);
  assert(!result.ok);assert(!G.auctionOf(s,target.id));assert.equal(G.player(s,target.id).club,owner);assert.equal(s.budget,budget);assert.equal(s.transfers.length,transfers);assert(G.validSave(s));
}
// A completed user signing cannot be immediately sold or used as a trade asset.
{
  const s=structuredClone(base),p=G.player(s,target.id);s.transfers=s.transfers.filter(t=>t.player!==p.id);s.transferAuctions=[];s.budget=100000;
  assert(G.deal(s,p.id,10000,null,false,G.wageDemand(s,p).salary).ok);
  while(G.auctionOf(s,p.id)){const result=G.advanceTransferAuction(s,p.id);assert(result.ok,result.message);}
  assert.equal(p.club,0);assert.deepEqual(G.getTransferOffers(s,p.id),[]);
  rejectedWithoutChanges(s,()=>G.sellPlayer(s,p.id,seller.id,10000));
  rejectedWithoutChanges(s,()=>G.negotiateSale(s,p.id,seller.id,10000));
  const other=G.roster(s,seller.id).find(q=>!q.loan&&G.canRelease(s,q.id));
  rejectedWithoutChanges(s,()=>G.deal(s,other.id,10000,p.id,false,G.wageDemand(s,other).salary));
}
{
  const s=copy(),p=G.player(s,target.id);
  s.budget=100000;
  const loan=G.deal(s,p.id,10000,null,true,G.wageDemand(s,p).salary,G.askingPrice(s,p.id));
  assert(loan.ok,loan.message);
  rejectedWithoutChanges(s,()=>G.exerciseLoanOption(s,p.id));
}
{
  const s=copy(),p=G.player(s,target.id);
  s.transfers=[];s.budget=100000;
  const swap=G.roster(s).find(q=>q.age<=23&&G.canRelease(s,q.id)&&G.wage(q)>=G.wageDemand(s,q,p.club).salary);
  assert(swap,'trade fixture requires an available player with enough wages');
  const seller=p.club, result=G.deal(s,p.id,10000,swap.id,false,G.wageDemand(s,p).salary);
  assert(result.ok,result.message);
  while(G.auctionOf(s,p.id)){const next=G.advanceTransferAuction(s,p.id);assert(next.ok,next.message);}
  assert.equal(p.club,0);assert.equal(swap.club,seller);assert(G.validSave(s));
  const loaded=G.importSave(JSON.parse(JSON.stringify(s)));assert(loaded);
  rejectedWithoutChanges(loaded,()=>G.startTransferAuction(loaded,swap.id));
}
console.log('PASS: same-window auction/resale/trade lock, reload and legacy logs, next windows, stale settlement and loan exception');
