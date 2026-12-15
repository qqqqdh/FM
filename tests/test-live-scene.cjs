'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const G=require('../engine.js');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','manager.js'),'utf8');
const V=vm.runInNewContext(source.slice(source.indexOf('function liveShape('),source.indexOf('let liveRunning='))+';({initialLiveFrame,liveMoment,buildLiveScene,sampleLiveScene})',{G});
const plain=v=>JSON.parse(JSON.stringify(v));
const base=G.newGame(42);G.startMatch(base);
function fixture(){return {...base,pending:structuredClone(base.pending)};}
function digest(s){return crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex');}
function check(outcomes,away=false){
  const s=fixture(),m=s.pending.half,cid=away?m.a:m.h,side=away?1:0,id=s.clubs[cid].lineup[10],assist=s.clubs[cid].lineup[6];
  const previous=V.initialLiveFrame(s),before=V.liveMoment(s);s.pending.minute++;
  const stats=m.playerStats[id]||(m.playerStats[id]={shots:0,onTarget:0,goals:0});
  for(const outcome of outcomes){stats.shots++;m.shots[side]++;if(outcome!=='miss'){stats.onTarget++;m.onTarget[side]++;}if(outcome==='goal'){stats.goals++;m[away?'ag':'hg']++;m.events.push({minute:s.pending.minute,club:cid,player:id,assist});}}
  m.lastAction={club:cid,player:id,type:outcomes.includes('goal')?'goal':'shot'};
  const hash=digest(s),seed=s.seed,scene=V.buildLiveScene(s,previous,before);
  assert.equal(digest(s),hash,'planning must not mutate state');assert.equal(s.seed,seed,'planning must not use match RNG');
  assert.deepEqual(plain(scene),plain(V.buildLiveScene(s,previous,before)),'planning is deterministic');
  assert.deepEqual(plain(scene.segments[0].from),plain(previous.ball));
  const shots=scene.segments.filter(p=>p.kind==='shot');assert.equal(shots.length,outcomes.length);
  for(const part of scene.segments){
    if(part.outcome==='miss')assert(part.to.y<44||part.to.y>56,'misses stay outside goal mouth');
    if(part.outcome==='save'){const keeper=part.end.find(p=>p.cid!==cid&&p.slot===0);assert(Math.hypot(part.to.x-keeper.x-.7,part.to.y-keeper.y-2)<1e-6);}
    if(part.outcome==='goal'){const pre=V.sampleLiveScene(scene,part.endTime-1e-5),post=V.sampleLiveScene(scene,part.endTime+1e-5);assert.equal(post.score[side],pre.score[side]+1,'score changes at impact');}
    if(part.endTime<1-1e-8){const a=V.sampleLiveScene(scene,part.endTime-1e-8),b=V.sampleLiveScene(scene,part.endTime+1e-8);assert(Math.hypot(a.ball.x-b.ball.x,a.ball.y-b.ball.y)<.001,'ball stays continuous at '+part.kind);}
  }
  for(let i=0;i<=100;i++){const frame=V.sampleLiveScene(scene,i/100);assert.equal(frame.players.length,22);for(const p of frame.players)assert(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=100&&p.y>=0&&p.y<=100);}
  const end=V.sampleLiveScene(scene,1);assert.deepEqual(plain(end.score),[m.hg,m.ag]);assert.deepEqual(plain(end.shots),m.shots);assert.deepEqual(plain(end.onTarget),m.onTarget);
  if(outcomes.includes('goal'))assert(scene.segments.some(p=>p.kind==='pass'&&p.actor===assist&&p.toPlayer===id),'actual assist supplies the final pass');
}
check(['goal']);check(['goal'],true);check(['save']);check(['miss']);check(['goal','goal','miss']);
const s=fixture(),previous=V.initialLiveFrame(s),before=V.liveMoment(s);s.pending.minute++;
s.pending.half.lastAction={club:s.pending.half.h,player:s.clubs[s.pending.half.h].lineup[6],receiver:s.clubs[s.pending.half.h].lineup[10],type:'pass'};
assert(!V.buildLiveScene(s,previous,before).segments.some(p=>p.kind==='shot'),'ordinary play cannot invent shots');
s.pending.half.lastAction={club:-1,player:-1,type:'shot'};assert.doesNotThrow(()=>V.buildLiveScene(s,previous,before));
const match=fixture();match.clubs=structuredClone(base.clubs);let frame=V.initialLiveFrame(match),substituted=false;
for(let minute=1;minute<=90;minute++){
  if(minute===61)for(const id of match.clubs[match.pending.half.h===0?match.pending.half.a:match.pending.half.h].lineup)G.player(match,id).fitness=35;
  const before=V.liveMoment(match),oldIds=frame.players.map(p=>p.id);G.advanceMinute(match);
  const hash=digest(match),scene=V.buildLiveScene(match,frame,before);
  assert.equal(digest(match),hash);
  assert.equal(scene.segments.filter(p=>p.kind==='shot').length,match.pending.half.shots.reduce((a,b)=>a+b,0)-before.shots.reduce((a,b)=>a+b,0),'all actual attempts are visualized at minute '+minute);
  for(const part of scene.segments)if(part.endTime<1-1e-8){const a=V.sampleLiveScene(scene,part.endTime-1e-8),b=V.sampleLiveScene(scene,part.endTime+1e-8);assert(Math.hypot(a.ball.x-b.ball.x,a.ball.y-b.ball.y)<.001,'real-game ball continuity at minute '+minute);}
  frame=V.sampleLiveScene(scene,1);assert.deepEqual(plain(frame.score),[match.pending.half.hg,match.pending.half.ag]);
  if(oldIds.some((id,i)=>frame.players[i].id!==id))substituted=true;
}
assert(substituted,'real fixture includes automatic substitutions');
console.log('PASS: goal/save/miss/multiple-shot/assist fixtures, continuity, bounds, determinism, state isolation and 90 actual match minutes with automatic substitutions');
