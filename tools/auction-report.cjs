'use strict';
const G=require('../engine.js');
module.exports=function auctionReport(s){
  const history=s.auctionHistory||[],sold=history.filter(a=>a.status==='sold'),round=n=>+n.toFixed(3),ratio=(a,b)=>b?round(a/b):null;
  const groups=Object.keys(G.INVESTMENT_STYLES).map(investment=>{
    const bids=history.flatMap(a=>a.bids.filter(b=>b.investment===investment).map(b=>({...b,won:a.winner===b.club&&a.status==='sold'})));
    return {investment,bids:bids.length,raises:bids.reduce((n,b)=>n+b.raises,0),priceWithdrawals:bids.filter(b=>b.reason==='price').length,priceWithdrawalShare:ratio(bids.filter(b=>b.reason==='price').length*100,bids.length),conditionWithdrawals:bids.filter(b=>b.reason==='conditions').length,wins:bids.filter(b=>b.won).length,meanLimitToValue:ratio(bids.reduce((n,b)=>n+b.limit/Math.max(1,b.assessed),0),bids.length),meanWinningFeeToValue:ratio(bids.filter(b=>b.won).reduce((n,b)=>n+b.cash/Math.max(1,b.assessed),0),bids.filter(b=>b.won).length)};
  });
  const transfers=s.transfers.filter(t=>t.kind==='transfer'&&t.auctionBidders!==undefined),elite=transfers.filter(t=>t.ovr>=90),ovr96=transfers.filter(t=>t.ovr===96);
  const prices=xs=>{const counts=new Map();for(const t of xs)counts.set(t.fee,(counts.get(t.fee)||0)+1);return {trades:xs.length,distinctPrices:counts.size,uniqueShare:ratio(counts.size*100,xs.length),wholeBillionDistinct:new Set(xs.map(t=>Math.round(t.fee))).size,wholeBillionUniqueShare:ratio(new Set(xs.map(t=>Math.round(t.fee))).size*100,xs.length),mostRepeated:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([fee,count])=>({fee,count}))};};
  const by=Object.fromEntries(groups.map(g=>[g.investment,g]));
  const checks=[
    {name:'actual competition observed',ok:sold.filter(a=>a.bids.length>=2).length>=sold.length*.2},
    {name:'distinct bidders, at most three rounds',ok:history.every(a=>new Set(a.bids.map(b=>b.club)).size===a.bids.length&&a.rounds<=3)},
    {name:'winning cash never exceeds available funds',ok:sold.every(a=>a.fee<=a.funds+.001)},
    {name:'AI bids stay within their willingness limits',ok:history.every(a=>a.bids.filter(b=>b.club!==0).every(b=>b.cash<=b.limit+.001))},
    {name:'value investors respect 1.15 assessed-value ceiling',ok:history.every(a=>a.bids.filter(b=>b.investment==='value').every(b=>b.cash<=b.assessed*1.15+.001))},
    {name:'all five philosophies submit bids and withdraw on price',ok:groups.every(g=>g.bids>0&&g.priceWithdrawals>0)},
    {name:'win-now willingness exceeds value investors',ok:by.winNow.meanLimitToValue>by.value.meanLimitToValue},
    {name:'90+ prices have at least 85 percent distinct values',ok:elite.length>=30?new Set(elite.map(t=>t.fee)).size/elite.length>=.85:null},
    {name:'90+ prices remain varied at whole-billion precision',ok:elite.length>=30?new Set(elite.map(t=>Math.round(t.fee))).size/elite.length>=.7:null},
    {name:'no OVR 96 cluster at 2508 (at least three observations)',ok:ovr96.length>=3?ovr96.filter(t=>t.fee===2508).length<=1:null},
  ];
  return {season:s.season,auctions:history.length,sold:sold.length,multiBidderSales:sold.filter(a=>a.bids.length>=2).length,groups,prices90plus:prices(elite),prices96:prices(ovr96),ovr96at2508:ovr96.filter(t=>t.fee===2508).length,checks,passed:checks.every(c=>c.ok!==false),interpretation:'Cohorts differ in age, tier, wealth and need; controlled same-club tests establish policy differences. Repeated prices use exact stored fees, not rounded UI labels.'};
};
