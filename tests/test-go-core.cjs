'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const Core=require('../desktop/core.cjs');
const G=require('../engine.js');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'touchline-core-'));
let revision=0,core;
const progress=[];
function connect(){core=new Core(dir,e=>{if(e.progress)progress.push(e.progress)})}
async function call(name,args={},type='command'){
 const result=await core.request(type,name,args,revision);
 assert.ifError(result.error);revision=result.revision;return result.data;
}
const q=(name,args)=>call(name,args,'query');
async function reopen(){
 const before=await q('overview');
 core.close();connect();
 assert.deepEqual(await q('overview'),before);
}
(async()=>{
 connect();
 const s=G.newGame(42,0);
 G.autoWeek(s);
 G.startMatch(s);for(let i=0;i<18;i++)G.advanceMinute(s);
 const source=path.join(dir,'legacy.json');
 fs.writeFileSync(source,JSON.stringify(s));
 const info=fs.statSync(source);
 const created=await core.create(source,0,42,0);
 assert.ifError(created.error);revision=created.revision;
 assert.equal(fs.statSync(source).mtimeMs,info.mtimeMs);
 let o=await q('overview');
 assert.equal(o.week,s.week);assert.equal(o.income,Math.round(G.weeklyIncome(s)*10000));assert.equal(o.club.Name,s.clubs[0].name);
 assert.equal((await q('live')).live.Minute,18);
 await call('minutes',{number:90});await call('match');
 assert.equal((await q('overview')).week,2);
 const rules=(await q('macro')).rules;
 await call('macro',{macro:{...rules,FAEnabled:false,LoanEnabled:false}});
 assert.equal((await q('macro')).report.Loans,0);
 const a=await q('market.players'),b=await q('market.players',{page:1});
 assert.equal(a.rows.length,30);assert.notEqual(a.rows[0].id,b.rows[0].id);
 const p=a.rows[0];
 await call('offer',{deal:{kind:'transfer',player:p.id,from:p.owner,fee:10000,wage:p.ask,years:3}});
 assert.equal((await q('inbox')).queue.length,1);
 const youth=(await q('youth')).rows[0];
 await call('contract',{deal:{kind:'callup',player:youth.id}});
 assert.equal((await q('player',{player:youth.id})).wage,youth.agreed);
 await call('save');await reopen();
 assert.equal((await q('inbox')).queue.length,1);
 // Force a journal rename failure and verify the uncommitted change is lost.
 const journal=path.join(dir,'journal.json');
 const watched=(await q('player',{player:p.id})).watch;
 if(fs.existsSync(journal))fs.renameSync(journal,journal+'.prev');
 fs.mkdirSync(journal);
 await assert.rejects(call('watch',{player:p.id}),/저장 실패/);
 fs.rmdirSync(journal);
 if(fs.existsSync(journal+'.prev'))fs.renameSync(journal+'.prev',journal);
 assert.equal((await q('overview')).week,2);
 assert.equal((await q('player',{player:p.id})).watch,watched);
 await call('weeks',{number:40});
 assert.equal(progress.at(-1),100);
 await call('summer');await call('save');await reopen();
 assert.equal((await q('overview')).tick%52,41);
 for(let i=0;i<3;i++)await call('summer');
 await call('season');await reopen();
 assert.equal((await q('overview')).season,2027);
 const history=await q('history',{number:0});
 assert.equal(history.season,2026);
 assert.ok(history.standings.length>1&&history.reports.length>1);
 assert.ok(Object.keys(await q('legends')).length>=11);
 assert.equal((await q('league')).results,null);
 const previous=await q('records',{player:s.players[0].id});
 assert.equal(previous[0].Season,2026);
 assert.ok(previous[0].Minutes>=0);
 console.log('PASS legacy import, market, youth, 40 weeks, summer restart, 2027 and history');
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>core.close());
