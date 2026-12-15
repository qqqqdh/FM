'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js'),{setRating}=require('./rating-helper.cjs');
const base=G.newGame(42),copy=()=>structuredClone(base);
function target(s){
  const seller=s.clubs.find(c=>c.name==='뉴캐슬'),p=G.roster(s,seller.id).find(p=>p.pos==='FW'&&G.canRelease(s,p.id));
  // Hold potential at current ability so youth pricing does not decide the auction scenarios.
  Object.assign(p,{age:20,potential:80,transferListed:true,salary:.2,contract:s.season+2});setRating(G,p,80);
  return p;
}
function finish(s,id){let result;while(G.auctionOf(s,id)){result=G.advanceTransferAuction(s,id);assert(result.ok,result.message);}return result;}
// The same club, squad and player produce different limits solely from investment philosophy.
{
  const s=copy(),p=target(s),c=s.clubs.find(c=>c.name==='리버풀');
  c.marketSpending={season:s.season,amount:0,income:10000};
  G.roster(s,c.id).filter(q=>q.pos==='FW').forEach(q=>setRating(G,q,65));
  const limits={};for(const investment of Object.keys(G.INVESTMENT_STYLES)){G.directorOf(s,c).investment=investment;limits[investment]=G.auctionPlan(s,p,c).limit;}
  assert(limits.winNow>limits.balanced&&limits.balanced>limits.rebuild&&limits.youth>limits.rebuild);
  G.directorOf(s,c).investment='value';
  assert(limits.value<=G.auctionPlan(s,p,c).assessed*1.15);p.age=25;G.directorOf(s,c).investment='youth';assert.equal(G.auctionPlan(s,p,c),null);
}
// At the same competing price, a value director withdraws while a win-now director raises.
{
  const outcomes={};
  for(const investment of ['value','winNow']){
    const s=copy(),p=target(s),c=s.clubs.find(c=>c.name==='리버풀');s.budget=100000;c.marketSpending={season:s.season,amount:0,income:10000};
    G.roster(s,c.id).filter(q=>q.pos==='FW').forEach(q=>setRating(G,q,65));
    G.directorOf(s,c).investment='value';const competing=G.auctionPlan(s,p,c).limit+1;
    G.directorOf(s,c).investment=investment;const a=G.startTransferAuction(s,p.id,c.id).auction,plan=G.auctionPlan(s,p,c,undefined,p.id);
    // Keep the reserve below both offers so this case tests a director's response to competition.
    a.reserve=Math.min(a.reserve,competing-1);
    a.bids=[{club:c.id,...plan,cash:a.reserve,credit:0,raises:0,withdrawn:false}];
    assert(G.deal(s,p.id,competing,null,false,G.wageDemand(s,p).salary).ok);outcomes[investment]=a.bids.find(b=>b.club===c.id);
  }
  assert(outcomes.value.withdrawn&&outcomes.value.withdrawReason==='price');assert(!outcomes.winNow.withdrawn&&outcomes.winNow.raises===1);
}
// A user participates in a genuinely shared auction; cash is reserved until a single atomic settlement.
{
  const prices=[];
  for(const [count,contract] of [[1,2],[2,2],[2,1]]){
    const s=copy(),p=target(s);p.age=26;p.potential=96;p.transferListed=false;p.contract=s.season+contract;p.position='ST';setRating(G,p,96);assert.equal(G.value(p),1254);
    const seller=s.clubs[p.club];p.position='ST';seller.tactics.formation='4-3-3';G.directorOf(s,seller).investment='balanced';G.roster(s,seller.id).filter(q=>q!==p).forEach(q=>setRating(G,q,70));seller.lineup=G.autoLineup(s,seller.id);assert.equal(G.corePlayers(s,seller.id)[0].id,p.id);assert.equal(G.value(p)*2,2508);
    const clubs=['리버풀','토트넘'].map(name=>s.clubs.find(c=>c.name===name));
    for(const c of clubs){c.marketSpending={season:s.season,amount:0,income:50000};G.directorOf(s,c).investment='winNow';G.roster(s,c.id).filter(q=>q.pos==='FW').forEach(q=>setRating(G,q,65));}
    const a=G.startTransferAuction(s,p.id,clubs[0].id).auction;
    a.bids=clubs.slice(0,count).map(c=>({club:c.id,...G.auctionPlan(s,p,c,undefined,p.id),cash:Math.round(a.reserve*1.03*100)/100,credit:0,raises:0,withdrawn:false}));
    finish(s,p.id);prices.push(s.auctionHistory.at(-1).fee);assert(G.validSave(s));
  }
  console.log('Controlled OVR 96 prices (one bidder, two bidders, shorter contract):',prices);
  assert(prices[1]>prices[0]*1.03,'actual competing bids increase the price of the same OVR 96 player');
  assert(prices[2]<prices[1],'a shorter contract lowers the accepted price at the same ability and competition');
  assert.equal(new Set(prices).size,3);assert(!prices.includes(2508));
}
{
  const s=copy(),p=target(s);s.budget=100000;
  s.seed=1; // Fix the shortlist draw independently of academy generation.
  const a=G.startTransferAuction(s,p.id).auction;
  assert(a.bids.length>=2);assert.equal(new Set(a.bids.map(b=>b.club)).size,a.bids.length);
  const cash=s.budget,from=p.club,sellerCash=G.clubMarketCapacity(s,s.clubs[from]).budget;
  const r=G.deal(s,p.id,10000,null,false,G.wageDemand(s,p).salary);assert(r.ok&&r.pending);assert.equal(p.club,from);assert.equal(s.budget,cash);assert.equal(G.auctionAvailable(s,0),cash-10000);
  const loaded=G.importSave(JSON.parse(JSON.stringify(s)));assert(loaded&&G.validSave(loaded));assert.deepEqual(loaded.transferAuctions,s.transferAuctions);assert.equal(loaded.seed,s.seed);
  finish(s,p.id);assert.equal(p.club,0);assert.equal(s.budget,cash-10000);assert.equal(G.clubMarketCapacity(s,s.clubs[from]).budget,sellerCash+10000);
  assert.equal(s.auctionHistory.at(-1).winner,0);assert(s.auctionHistory.at(-1).bids.some(b=>b.withdrawn&&b.reason==='price'));
  assert(!G.advanceTransferAuction(s,p.id).ok);assert.equal(s.budget,cash-10000);assert(G.validSave(s));
}
// Explicit withdrawal releases the full reservation; another target cannot reuse committed money.
{
  const s=copy(),p=target(s);s.budget=1500;
  assert(G.deal(s,p.id,1000,null,false,G.wageDemand(s,p).salary).ok);
  const other=s.players.find(q=>q.club>0&&q!==p&&!q.loan&&G.canRelease(s,q.id)&&G.askingPrice(s,q.id)<500);
  assert(!G.deal(s,other.id,700,null,false,G.wageDemand(s,other).salary).ok);
  assert(G.withdrawTransferBid(s,p.id).ok);assert.equal(G.auctionAvailable(s,0),1500);assert.equal(s.budget,1500);
}
// Cash lost to weekly operations invalidates the bid before any seller receipt or player move.
{
  const s=copy(),p=target(s);s.budget=1500;assert(G.deal(s,p.id,1000,null,false,G.wageDemand(s,p).salary).ok);s.budget=1;
  while(G.auctionOf(s,p.id))G.advanceTransferAuction(s,p.id);
  assert.notEqual(p.club,0);assert.equal(s.budget,1);assert.equal(s.auctionHistory.at(-1).status,'unsold');assert(s.auctionHistory.at(-1).bids.find(b=>b.club===0).withdrawn);
}
// User-owned players never sell automatically; real rivals raise and can be accepted explicitly.
{
  const s=copy(),a=s.transferAuctions.find(a=>a.seller===0),p=G.player(s,a.player),cash=s.budget,first=Math.max(...a.bids.map(b=>b.cash));
  G.advanceTransferAuction(s,p.id);G.advanceTransferAuction(s,p.id);assert.equal(p.club,0);assert(a.bids.some(b=>b.raises>0));
  const offer=G.getTransferOffers(s,p.id)[0];assert(offer.cash>first);assert(G.sellPlayer(s,p.id,offer.club,offer.cash).ok);assert.equal(s.budget,Math.round((cash+offer.cash)*100)/100);assert(G.validSave(s));
}
// Invalid auctions are rejected at the import boundary, while old 0.3.0 saves gain empty market fields.
{
  const s=copy(),p=G.player(s,s.transferAuctions.find(a=>a.seller===0).player);p.contract=s.season+4;
  const offer=G.loanOffers(s,p.id)[0];assert(offer);assert(G.loanOut(s,p.id,offer.club).ok);assert(!G.auctionOf(s,p.id));assert(G.validSave(s));
  const t=copy(),q=G.player(t,t.transferAuctions.find(a=>a.seller===0).player);q.age=21;
  assert(G.demote(t,q.id).ok);assert(!G.auctionOf(t,q.id));assert(G.validSave(t));
}
{
  const s=copy(),a=s.transferAuctions[0];a.bids.push(structuredClone(a.bids[0]));assert(!G.validSave(s));
  const old=copy();delete old.transferAuctions;delete old.auctionHistory;delete old.auctionTick;
  const seed=old.seed,players=JSON.stringify(old.players),loaded=G.importSave(old);assert(loaded);assert.equal(loaded.seed,seed);assert.equal(JSON.stringify(loaded.players),players);assert.deepEqual(loaded.transferAuctions,[]);
}
console.log('PASS: actual distinct bids, philosophy limits, user purchase/sale, price withdrawal, reservations, revalidation, atomic settlement, save migration.');
