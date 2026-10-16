'use strict';
// node --max-old-space-size=12288 tools/validate-economy.cjs <new:SEED|save.json> <seasons> <output-prefix>
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const [input,seasonsArg,prefix]=process.argv.slice(2),seasons=Number(seasonsArg);
assert(input&&Number.isInteger(seasons)&&seasons>0&&prefix,'input, positive season count and output prefix required');
const root=path.resolve(__dirname,'..'),base=path.resolve(prefix),G=require('../engine.js');
fs.mkdirSync(path.dirname(base),{recursive:true});
const hash=()=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'engine.js'))).digest('hex');
const started=Date.now(),summary={version:require('../package.json').version,input,seasons,engineSha256:hash(),weeks:0,intraWeekChecks:0,transitions:0,roundTrips:0,snapshots:[],dataIntegrity:'running'};
const log=console.log;
fs.writeFileSync(base+'.log','');
console.log=(...args)=>{fs.appendFileSync(base+'.log',args.join(' ')+'\n');log(...args);};
const saveSummary=()=>fs.writeFileSync(base+'.validation.json',JSON.stringify({...summary,elapsedSeconds:Math.round((Date.now()-started)/1000)},null,2));
const verify=s=>{summary.season=s.season;summary.week=s.week;assert(G.validSave(s),`invalid save at ${s.season}/${s.week}`);};
const originalImport=G.importSave,newGame=G.newGame,playWeek=G.playWeek,nextSeason=G.nextSeason;
function checkpoint(s){
  verify(s);
  const people=['players','academy','aiAcademy','retiredPlayers'].flatMap(k=>s[k]||[]);
  assert.equal(new Set(people.map(p=>p.id)).size,people.length,'duplicate player IDs');
  for(const p of people)assert(Object.keys(G.DETAILS).every(k=>Number.isFinite(p.attributes?.[k])&&p.attributes[k]>=1&&p.attributes[k]<=G.MAX_OVR),`invalid attributes for ${p.id}`);
  const json=JSON.stringify(s),loaded=originalImport(JSON.parse(json));
  assert(loaded&&G.validSave(loaded),'save import failed');
  assert.equal(loaded.seed,s.seed,'import changes the random state');
  for(const key of ['players','academy','aiAcademy','retiredPlayers','directors','directorChanges','directorSeasons','transferAuctions','auctionHistory','auctionTick'])assert(JSON.stringify(loaded[key])===JSON.stringify(s[key]),`import changes ${key}`);
  if(s.directorVersion===1){const report=require('./director-report.cjs')(s);fs.writeFileSync(base+'.directors.json',JSON.stringify(report,null,2));summary.directorTargetsPassed=report.passed;}
  if(s.auctionHistory){const report=require('./auction-report.cjs')(s);fs.writeFileSync(base+'.auctions.json',JSON.stringify(report,null,2));summary.auctionTargetsPassed=report.passed;}
  fs.writeFileSync(base+'.leagues.json',JSON.stringify(require('./league-market-report.cjs')(s),null,2));
  summary.roundTrips++;
  summary.snapshots.push({season:s.season,players:s.players.length,allPlayers:people.length});
  fs.writeFileSync(base+'.checkpoint.json.gz.tmp',zlib.gzipSync(json));
  fs.renameSync(base+'.checkpoint.json.gz.tmp',base+'.checkpoint.json.gz');
  saveSummary();
}
G.newGame=(...args)=>{const s=newGame(...args);checkpoint(s);return s;};
G.importSave=s=>{const loaded=originalImport(s);assert(loaded,'input cannot be imported');checkpoint(loaded);return loaded;};
G.playWeek=s=>{
  const before=s.week,slot=s.weekSlot||0,result=playWeek(s);
  assert(s.week>before||s.week===before&&(s.weekSlot||0)>slot,'week and fixture slot both failed to advance');
  verify(s);summary.weeks+=s.week-before;if(s.week===before)summary.intraWeekChecks++;
  if(s.week>before&&s.week%10===0){console.log(`validated ${s.season} week ${s.week}/${s.totalWeeks}`);saveSummary();}
  return result;
};
G.nextSeason=s=>{const before=s.season,result=nextSeason(s);assert(result&&s.season===before+1&&s.week===0,'season transition failed');summary.transitions++;checkpoint(s);return result;};
try{
  process.argv=[process.argv[0],path.join(__dirname,'economy-report.cjs'),input,String(seasons),base+'.economy.json'];
  require('./economy-report.cjs');
  assert.equal(summary.transitions,seasons);assert.equal(summary.roundTrips,seasons+1);
  assert.equal(hash(),summary.engineSha256,'engine changed during validation');
  summary.dataIntegrity='passed';
  const report=JSON.parse(fs.readFileSync(base+'.economy.json','utf8'));
  summary.economyTargetsPassed=report.checks.every(c=>c.ok!==false);
  console.log(`PASS data: ${summary.weeks} weeks, ${summary.intraWeekChecks} intra-week checks, ${summary.transitions} transitions, ${summary.roundTrips} save round-trips; economy targets ${summary.economyTargetsPassed?'PASS':'FAIL'}`);
  if(!summary.economyTargetsPassed||summary.directorTargetsPassed===false||summary.auctionTargetsPassed===false)process.exitCode=2;
}catch(error){summary.dataIntegrity='failed';summary.error=error.stack;throw error;}finally{saveSummary();}
