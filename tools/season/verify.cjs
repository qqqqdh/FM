'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {G, load} = require('./reference.cjs');
const {engineHash, root, sha256} = require('../lineup/baseline.cjs');

// Absolute margins apply to the pooled ten-season league sample. Each rate is
// per match (0.02 for an outcome or histogram share is two percentage points).
const limits = {goals: 0.15, homeWins: 0.02, draws: 0.02, awayWins: 0.02,
  yellows: 0.12, injuries: 0.10, goalBinShare: 0.025};
const artifacts = path.join(root,'test-artifacts');
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const js = read(path.join(artifacts,'season-0.3.25-js.json'));
const go = read(path.join(artifacts,'season-0.3.25-go.json'));
const audit = read(path.join(artifacts,'season-0.3.25-js-discipline.json'));
const {s,hash} = load();
for (const run of [js,go]) {
  assert.equal(run.engineHash,engineHash);
  assert.equal(run.saveSHA256,hash);
  assert.equal(run.rows.length,10);
}
assert.equal(go.seed,s.seed);
assert.deepEqual(go.rows[0].membership,s.clubs.map(c=>c.league));
assert.equal(go.rows[0].scheduleSHA256,sha256(JSON.stringify(s.fixtures)));
assert.equal(audit.engineHash,engineHash);assert.equal(audit.saveSHA256,hash);
for(const [field,value] of Object.entries(js.rows[0]))assert.deepEqual(audit.rows[0][field],value);
const workers = [go.workers];
const checkpoints=process.argv.slice(2);
if(!checkpoints.length)checkpoints.push(...[1,8].map(n=>path.join(root,'dist','season-stage2','replay-'+n+'.json')));
for (const checkpoint of checkpoints) {
  const replay = read(checkpoint);
  assert.equal(replay.seed,go.seed);
  assert.equal(replay.engineHash,go.engineHash);
  assert.equal(replay.saveSHA256,go.saveSHA256);
  assert.equal(replay.rows.length,10);
  assert.deepEqual(replay.rows,go.rows);
  workers.push(replay.workers);
}
assert.deepEqual([...new Set(workers)].sort((a,b)=>a-b),[1,4,8]);
const years = [];
// Null represents both a knockout without group rounds and an empty group week
// in Go's schedule encoding. Byes use -1 in the normalized sporting model.
const openingDraw=s.competitions.filter(c=>c.phase!=='inactive').map(c=>[
  c.id,c.weeks,c.next.map(p=>p.map(id=>id??-1)),
  c.groupRounds?.length?c.groupRounds.map(g=>g.length?g:null):null
]);
assert.equal(go.rows[0].cupDrawSHA256,sha256(JSON.stringify(openingDraw)));
for (let i=0;i<10;i++) {
  const a=js.rows[i],b=go.rows[i];
  assert.equal(b.season,2026+i);
  assert.equal(a.season,b.season);
  for (const field of ['games','cups','cupGames']) assert.equal(b[field],a[field],field+' in '+a.season);
  assert.equal(b.minutes,b.games*90*22);
  assert.equal(Object.keys(b.champions).length,b.cups);
  assert.equal(b.membership.length,s.clubs.length);
  if(i>0){
    const prior=go.rows[i-1];
    let moved=0;
    for(const [club,league] of b.membership.entries()){
      const old=prior.membership[club];if(old===league)continue;
      assert.equal(s.leagues[league].country,s.leagues[old].country);
      assert.equal(Math.abs(s.leagues[league].tier-s.leagues[old].tier),1);
      moved++;
    }
    assert.equal(moved,prior.moves);
  }
  b.membership.forEach((league,id)=>{s.clubs[id].league=league;});
  const calendar=G.schedule(s.clubs,s.leagues,4);
  assert.equal(b.scheduleSHA256,sha256(JSON.stringify(calendar)),'schedule '+a.season);
  for (const v of [a,b]) {
    assert.equal(v.homeWins+v.draws+v.awayWins,v.games);
    assert.equal(v.goalBins.reduce((x,y)=>x+y,0),v.games);
  }
  assert(b.moves>0 && b.moves%2===0 && b.playoffLegs>0);
  const rates={};
  for(const [field,margin] of Object.entries(limits)){
    if(field==='goalBinShare')continue;
    const delta=(b[field]-a[field])/a.games;
    rates[field]={js:a[field]/a.games,go:b[field]/b.games,delta};
    assert(Math.abs(delta)<=margin,field+' yearly margin '+a.season);
  }
  years.push({season:b.season,games:b.games,cups:b.cups,cupGames:b.cupGames,jsMoves:a.moves,goMoves:b.moves,playoffLegs:b.playoffLegs,scheduleSHA256:b.scheduleSHA256,rates});
}
const sum=(rows,fn)=>rows.reduce((n,v)=>n+fn(v),0);
const games=sum(js.rows,r=>r.games);
const metrics={};
function compare(key,fn,margin) {
  const reference=sum(js.rows,fn)/games,native=sum(go.rows,fn)/games;
  const delta=native-reference;
  metrics[key]={js:reference,go:native,delta,margin,pass:Math.abs(delta)<=margin};
}
for (const [key,margin] of Object.entries(limits)) {
  if(key!=='goalBinShare') compare(key,r=>r[key],margin);
}
for (let i=0;i<8;i++) compare(i===7?'goals7plus':'goals'+i,r=>r.goalBins[i],limits.goalBinShare);
const discipline={season:2026,games:audit.rows[0].games,margin:0.025};
for(const field of ['yellowBins','injuryBins']){
 const a=audit.rows[0][field],b=go.rows[0][field];
 for(const bins of [a,b])assert.equal(bins.reduce((x,y)=>x+y,0),discipline.games);
 discipline[field]=a.map((v,i)=>({js:v,go:b[i],delta:(b[i]-v)/discipline.games}));
 assert(discipline[field].every(v=>Math.abs(v.delta)<=discipline.margin),field+' histogram');
}
const pass=Object.values(metrics).every(v=>v.pass);
const result={engineHash,saveSHA256:hash,seed:go.seed,seasons:10,games,
  cupGames:sum(go.rows,r=>r.cupGames),cups:sum(go.rows,r=>r.cups),years,metrics,discipline,
  workerChecks:workers.map(workers=>({workers,seasons:10})),pass};
fs.writeFileSync(path.join(artifacts,'season-0.3.25-comparison.json'),JSON.stringify(result,null,2)+'\n');
console.table(metrics);
assert(pass,'competition distribution outside the declared margins');
console.log('Compared',games,'league fixtures in ten seasons. Workers:',workers.join(', '));
