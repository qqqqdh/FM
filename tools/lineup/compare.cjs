'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {performance}=require('node:perf_hooks');
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events');
const {createHash}=require('node:crypto');
const {createInterface}=require('node:readline');
const {parseArgs}=require('node:util');
const assert=require('node:assert/strict');
const {G,rules,root,commit,engineHash,sha256}=require('./baseline.cjs');
const optimized=require('./optimized.cjs');
const modes=['js-original','js-optimized','go-1','go-4','go-8'];
const warmups=2, repetitions=10;

function snapshot(s) {
  // Identical input for all engines. Keep roster order, raw attributes, loan
  // contract fields and manual selections. No JS-derived scores or rankings.
  return {season:s.season,week:s.week,
    clubs:s.clubs.map(({id,style,coachStyle,tactics,lineup})=>({id,style,coachStyle,tactics:{...tactics},lineup:[...lineup]})),
    players:s.players.map(p=>{
      G.detail(p);
      return {id:p.id,club:p.club,position:p.position,attributes:p.attributes,fitness:p.fitness,
        injury:p.injury,banned:p.banned,loan:p.loan,leagueStats:{minutes:p.leagueStats?.minutes??0}};
    })};
}

function edgeCases() {
  const clubs=[],players=[];
  const attributes=Object.fromEntries(Object.keys(G.DETAILS).map(k=>[k,75]));
  for (let c=0;c<8;c++) {
    const formation=rules.formations[c].name, ids=[];
    for (let i=0;i<13;i++) {
      const id=100*c+20-i;
      ids.push(id);
      const p={id,club:c,position:'GK',attributes,fitness:100,injury:0,banned:0,leagueStats:{minutes:0}};
      if (c===2 && i<3) p.banned=1; // ten available: 0.3.25 falls back to the full squad
      if (c===3 && i===0) p.injury=1;
      if (c===4 && i===12) p.loan={minutes:450,until:2033,startMinutes:200};
      if (c===5 && i===12) {p.loan={minutes:450,startSeason:2031,contractSeason:2030,startMinutes:700};p.leagueStats.minutes=450;}
      if (c===6 && i===12) {p.loan={minutes:450,startSeason:2031,contractSeason:2031,startMinutes:700};p.leagueStats.minutes=1149;}
      players.push(p);
    }
    clubs.push({id:c,style:'',coachStyle:'',tactics:{formation,passing:1,press:1,line:0},lineup:ids.slice(1,12)});
  }
  return {season:2031,clubs,players};
}

function savedWorld(file) {
  const raw=fs.readFileSync(file),s=JSON.parse(raw);
  const noria=s.leagues.some(l=>l.country==='NORIA');
  const loader=noria?require(path.resolve(root,'../reports/noria-market-reform/load.cjs')).load('runtime').G:G;
  const career=loader.importSave(s);
  assert(career,'could not import '+file);
  return {save:path.relative(root,file).split(path.sep).join('/'),saveSHA256:sha256(raw),
    countries:new Set(career.leagues.map(l=>l.country).filter(c=>c!=='OFFICE')).size,
    input:snapshot(career)};
}

function reference(s) {
  G.fixLineups(s);
  return s.clubs.map(c=>({formation:c.tactics.formation,lineup:c.lineup}));
}
function scoreHash(s) {
  const hash=createHash('sha256'), row=Buffer.alloc(1+8*rules.positions.length);
  for (const p of s.players) {
    if (p.club<0) continue;
    row[0]=G.ovr(p);
    const tactics=p.club?s.clubs[p.club].tactics:null;
    const {scores}=optimized.rate(p,tactics,s.season);
    for (const [i,role] of rules.positions.entries()) {
      const score=G.lineupScore(p,role.name,tactics);
      if (!Object.is(scores[i],score)) throw Error('optimized JS score differs for player '+p.id+' at '+role.name);
      row.writeDoubleLE(score,1+8*i);
    }
    hash.update(row);
  }
  return hash.digest('hex');
}
function equal(expected,actual,label) {
  assert.equal(actual.length,expected.length,label+' club count');
  for (let i=0;i<expected.length;i++) {
    const a=actual[i],b=expected[i];
    if (a.formation!==b.formation || a.lineup.length!==11 || b.lineup.some((id,j)=>a.lineup[j]!==id))
      throw Error(label+' club '+i+': '+JSON.stringify({expected:b,actual:a}));
  }
}
function summary(times) {
  const v=times.slice().sort((a,b)=>a-b);
  return {medianMs:(v[4]+v[5])/2,minMs:v[0],maxMs:v.at(-1),samplesMs:times};
}

async function compare(exe,dir,world,edge=false) {
  const {input,...meta}=world;
  const json=JSON.stringify(input),file=path.join(dir,'snapshot.json');
  fs.writeFileSync(file,json);
  const child=spawn(exe,[file],{stdio:['pipe','pipe','inherit'],windowsHide:true});
  const closed=once(child,'close');
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  async function read() {
    const {value,done}=await lines.next();if(done) throw Error('Go exited before returning a result');
    return JSON.parse(value);
  }
  const orig=input.clubs.map(c=>({formation:c.tactics.formation,lineup:c.lineup.slice()}));
  function restore() {
    for (const [i,c] of input.clubs.entries()) {
      c.tactics.formation=orig[i].formation;c.lineup=orig[i].lineup;
    }
  }
  try {
    const greeting=await read();
    assert(greeting.ready);
    assert.equal(greeting.scoreSHA256,scoreHash(input),'Go OVR and positional scores must match JS bit-for-bit');
    const expected=reference(input);restore();
    if (edge) {
      assert.deepEqual(expected[0].lineup,orig[0].lineup);
      assert.deepEqual(expected.map(x=>x.lineup[0]),[19,120,220,319,408,520,608,720]);
      assert.deepEqual(expected.map(x=>x.formation),orig.map(x=>x.formation));
    }
    const times=Object.fromEntries(modes.map(mode=>[mode,[]]));
    for (let r=0;r<(edge?1:warmups+repetitions);r++) {
      for (let j=0;j<modes.length;j++) {
        const mode=modes[(r+j)%modes.length];
        restore();
        let ms,teams;
        if (mode.startsWith('go')) {
          child.stdin.write(mode.slice(3)+'\n');
          ({ms,teams}=await read());
        } else {
          const start=performance.now();
          teams=mode==='js-original'?reference(input):optimized(input);
          ms=performance.now()-start;
        }
        equal(expected,teams,mode);
        if (r>=warmups) times[mode].push(ms);
      }
    }
    if (edge) return;
    return {...meta,season:input.season,week:input.week,players:input.players.length,clubs:expected.length,
      slots:expected.length*11,formationOrSlotMismatches:0,inputSHA256:sha256(json),
      scoreSHA256:greeting.scoreSHA256,orderedResultSHA256:sha256(JSON.stringify(expected)),
      timings:Object.fromEntries(modes.map(m=>[m,summary(times[m])]))};
  } finally {
    child.stdin.end();
    const [code]=await closed;
    if (code!==0) throw Error('Go exited with code '+code);
  }
}
async function main() {
  const {values,positionals}=parseArgs({allowPositionals:true,options:{output:{type:'string'}}});
  const files=positionals.length?positionals:[path.join(root,'fixtures/saves/touchline-2035-R0.json')];
  const embedded=JSON.parse(fs.readFileSync(path.join(root,'core/internal/rules/lineup-0.3.25.json')));
  assert.deepEqual(embedded,rules,'Go rule tables differ from release');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'touchline-lineup-'));
  try {
    const exe=path.join(dir,process.platform==='win32'?'lineupbench.exe':'lineupbench');
    execFileSync('go',['build','-o',exe,'./cmd/lineupbench'],{cwd:path.join(root,'core'),stdio:'inherit'});
    const results={baselineCommit:commit,engineSHA256:engineHash,node:process.version,
      go:execFileSync('go',['version'],{encoding:'utf8'}).trim(),cpu:os.cpus()[0].model,
      logicalCPUs:os.cpus().length,warmups,repetitions,inputs:[]};
    await compare(exe,dir,{input:edgeCases()},true);
    for (const file of files) {
      const result=await compare(exe,dir,savedWorld(path.resolve(file)));
      results.inputs.push(result);
      console.log(result.save, result.clubs+' clubs, '+result.slots+' slots, 0 mismatches');
      console.table(Object.fromEntries(modes.map(m=>[m,{medianMs:result.timings[m].medianMs.toFixed(2)}])));
    }
    if(values.output) fs.writeFileSync(values.output,JSON.stringify(results,null,2)+'\n');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
