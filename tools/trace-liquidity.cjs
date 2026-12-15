'use strict';
// Compare engines on the same save without changing the source save.
// node tools/trace-liquidity.cjs <save.json> <seasons> <report.json> [engine.js]
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const [file,years,out,engineArg]=process.argv.slice(2),seasons=Number(years);
assert(file&&out&&Number.isInteger(seasons)&&seasons>0,'save, positive season count and report path required');
const engine=path.resolve(engineArg||path.join(__dirname,'..','engine.js')),G=require(engine);
assert(![file,engine].some(p=>path.resolve(p).toLowerCase()===path.resolve(out).toLowerCase()),'report must not overwrite the source save or engine');
const source=fs.readFileSync(file),s=G.importSave(JSON.parse(source));
assert(s&&G.validSave(s),'input save must be valid');
const round=n=>+n.toFixed(2),median=xs=>{xs.sort((a,b)=>a-b);return xs.length?xs[xs.length>>1]:0;};
const report={input:path.resolve(file),inputSha256:crypto.createHash('sha256').update(source).digest('hex'),engineSha256:crypto.createHash('sha256').update(fs.readFileSync(engine)).digest('hex'),snapshots:[],transitions:[]};
function snapshot(stage){
  const payrolls=s.clubs.map(()=>0);
  for(const p of s.players)if(p.club>=0){
    const owner=p.loan?.owner,share=owner>=0&&owner!==p.club?(p.loan.wageShare||0)/100:0;
    payrolls[p.club]+=G.wage(p)*(1-share);if(share)payrolls[owner]+=G.wage(p)*share;
  }
  const clubs=s.clubs.slice(1).map(c=>{
    const cap=G.clubMarketCapacity(s,c),raw=round(cap.baseBudget+cap.carryover+cap.income-cap.spent);
    assert.equal(cap.budget,round(Math.max(0,raw)),'reported liquidity must include debt');
    return {club:c.id,name:c.name,flag:s.leagues[c.league].flag,tier:s.leagues[c.league].tier,cash:cap.budget,raw,base:cap.baseBudget,carry:cap.carryover,income:cap.income,spent:cap.spent,wagesPaid:cap.wages,weeklyWages:round(payrolls[c.id]),weeklyIncome:G.weeklyIncome(s,false,c.id),sales:c.marketSpending?.sales||0};
  });
  const groups=[...new Set(clubs.map(c=>`${c.flag}:${c.tier}`))].map(key=>{
    const xs=clubs.filter(c=>`${c.flag}:${c.tier}`===key);
    return {key,clubs:xs.length,zeroCash:xs.filter(c=>c.cash===0).length,inDebt:xs.filter(c=>c.raw<0).length,medianCash:median(xs.map(c=>c.cash)),medianRaw:median(xs.map(c=>c.raw)),medianWeeklyWages:median(xs.map(c=>c.weeklyWages)),medianWeeklyIncome:median(xs.map(c=>c.weeklyIncome))};
  });
  report.snapshots.push({season:s.season,week:s.week,stage,groups,clubs});
  fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2));
  console.log(JSON.stringify({season:s.season,week:s.week,stage,watch:groups.filter(g=>['BE:4','AU:4','MY:4','EN:4','ES:4'].includes(g.key))}));
  return clubs;
}
snapshot('start');
for(let i=0;i<seasons;i++){
  while(s.week<s.totalWeeks){const week=s.week;G.playWeek(s);if(s.week!==week&&s.week%10===0){assert(G.validSave(s));snapshot('league');}}
  const before=snapshot('before-transition'),oldSeason=s.season,renewed=new Map(s.players.map(p=>[p.id,p.renewedAt]));
  assert(G.nextSeason(s)&&s.season===oldSeason+1&&G.validSave(s));
  const bonuses=s.clubs.map(()=>0);
  for(const p of s.players)if(p.club>0&&p.renewedAt!==renewed.get(p.id)&&p.renewedAt!==undefined)bonuses[p.club]+=round(p.salary*(6+(p.contract-s.season)*2));
  const after=snapshot('after-transition');
  report.transitions.push({season:oldSeason,clubs:before.map(c=>{
    const next=after.find(n=>n.club===c.club),charges=s.economyLog.filter(e=>e.club===c.club&&e.season===oldSeason&&e.reason==='idle_cash');
    assert(charges.length<=1,'idle cash is charged at most once per season');
    const idle=charges[0]?.operating||0,closing=round(charges[0]?.carryover??next.carry);
    // nextSeason settles pending auctions and loan promises before carrying cash into the new year.
    assert(Math.abs(next.carry-round(closing-idle))<.02,'carryover must conserve cash after the idle charge');
    return {club:c.club,name:c.name,flag:c.flag,tierBefore:c.tier,tierAfter:next.tier,beforeSettlementsRaw:c.raw,settlementNet:round(closing-c.raw),closingRaw:closing,idleCharge:round(idle),newBase:next.base,newIncome:next.income,newSpent:next.spent,renewalBonuses:round(bonuses[c.club]),otherNewSpent:round(next.spent-bonuses[c.club]),openingRaw:next.raw};
  })});
}
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),report.inputSha256,'source save changed');
const loaded=G.importSave(JSON.parse(JSON.stringify(s)));assert(loaded&&G.validSave(loaded));assert.equal(loaded.seed,s.seed);
report.integrity='passed';fs.writeFileSync(out,JSON.stringify(report,null,2));
console.log('PASS: season cash flow, carryover conservation, save round-trip and source preservation');
