'use strict';
// node tools/trace-reserves.cjs <save.json> <seasons> <report.json> [engine.js]
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const [file,years,out,engineArg]=process.argv.slice(2),seasons=Number(years);
assert(file&&out&&Number.isInteger(seasons)&&seasons>0,'save, positive season count and report required');
const engine=path.resolve(engineArg||path.join(__dirname,'..','engine.js')),G=require(engine),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
assert(![file,engine].some(p=>path.resolve(p).toLowerCase()===path.resolve(out).toLowerCase()),'do not overwrite source files');
assert(!fs.existsSync(out),'use a new report name');
const source=fs.readFileSync(file),input=JSON.parse(source),people=s=>hash(JSON.stringify([s.players,s.academy,s.aiAcademy,s.budget,s.seed,s.transfers,s.clubs.map(c=>c.marketSpending)])),before=people(input);
const s=G.importSave(input);assert(s&&G.validSave(s));assert.equal(people(s),before,'import must preserve players, contracts, money, RNG and history');
const start=s.season,ids=new Set(s.clubs.filter(c=>G.reserveName(c.name)).map(c=>c.id)),round=n=>+n.toFixed(2),median=xs=>{xs.sort((a,b)=>a-b);return xs.length?round(xs[xs.length>>1]):null;};
const report={input:path.resolve(file),sourceSha256:hash(source),engineSha256:hash(fs.readFileSync(engine)),seasons,weeks:0,roundTrips:0,snapshots:[],integrity:'running'};
function snapshot(stage){
  const squads=s.clubs.map(()=>[]);for(const p of s.players)if(p.club>=0)squads[p.club].push(p);
  const rows=[...ids].map(id=>{const c=s.clubs[id],ps=squads[id],cap=G.clubMarketCapacity(s,c),parent=G.reserveParent(s,c);return {id,name:c.name,parent:parent?.id??null,tier:s.leagues[c.league].tier,players:ps.length,u23:ps.filter(p=>p.age<=23).length,over23:ps.filter(p=>p.age>23).length,u23Minutes:ps.filter(p=>p.age<=23).reduce((n,p)=>n+(p.leagueStats?.minutes||0),0),listedAdults:ps.filter(p=>p.age>23&&p.transferListed).length,cash:cap.budget,rawCash:round(cap.baseBudget+cap.carryover+cap.income-cap.spent),base:cap.baseBudget,cashRatio:round(cap.budget/Math.max(1,cap.baseBudget))};});
  const summarize=xs=>{const total=k=>xs.reduce((n,c)=>n+c[k],0);return {clubs:xs.length,players:total('players'),over23Share:round(total('over23')/Math.max(1,total('players'))*100),under18Players:xs.filter(c=>c.players<18).length,listedAdults:total('listedAdults'),medianCash:median(xs.map(c=>c.cash)),medianCashRatio:median(xs.map(c=>c.cashRatio)),zeroCash:xs.filter(c=>c.cash===0).length,debt:xs.filter(c=>c.rawCash<0).length};};
  const moves=s.transfers.filter(t=>t.season>=start),auctions=(s.auctionHistory||[]).filter(a=>a.season>=start&&a.status==='sold');
  const transfers={promotions:moves.filter(t=>ids.has(t.from)&&t.text.startsWith('[1군 승격]')).length,affiliateLoans:moves.filter(t=>ids.has(t.to)&&t.text.startsWith('[2군 임대]')).length,auctionPurchases:auctions.filter(a=>ids.has(a.winner)).length,auctionSales:auctions.filter(a=>ids.has(a.seller)).length};
  const all=summarize(rows),linked=summarize(rows.filter(c=>c.parent!==null));
  assert.equal(rows.length,ids.size);assert(all.players>=0&&linked.clubs<=all.clubs);
  report.snapshots.push({season:s.season,week:s.week,stage,all,linked,transfers,rows});
  fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(JSON.stringify({season:s.season,week:s.week,stage,all,linked,transfers}));
}
snapshot('start');
for(let y=0;y<seasons;y++){
  while(s.week<s.totalWeeks){const week=s.week;G.playWeek(s);report.weeks+=s.week-week;if(s.week!==week&&s.week%10===0){assert(G.validSave(s));console.log(`validated ${s.season}/${s.week}`);}}
  snapshot('end');assert(G.nextSeason(s)&&G.validSave(s));snapshot('opening');
  const json=JSON.stringify(s),loaded=G.importSave(JSON.parse(json));assert(loaded&&G.validSave(loaded));
  assert.equal(JSON.stringify(loaded),json,'save round-trip must be exact');report.roundTrips++;
}
assert.equal(hash(fs.readFileSync(file)),report.sourceSha256,'source save changed');
assert.equal(hash(fs.readFileSync(engine)),report.engineSha256,'engine changed during validation');
report.integrity='passed';fs.writeFileSync(out,JSON.stringify(report,null,2));console.log('PASS: reserve season progression, exact save round-trip, unchanged source and engine');
