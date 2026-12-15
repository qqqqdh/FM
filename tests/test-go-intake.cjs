'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict');
const Core=require('../desktop/core.cjs');
const root=fs.mkdtempSync(path.join(path.resolve(__dirname,'../dist/go'),'touchline-intake-'));
const file=path.join(root,'career.gz');
fs.copyFileSync(process.argv[2],file);
const read=()=>JSON.parse(z.gunzipSync(fs.readFileSync(file)));
const before=read();
const youths=d=>d.Career.Players.filter(p=>p.Registration.Owner===0&&p.Registration.Squad===1);
let core=new Core(root);
async function call(type,name,args={},rev=0){
 const res=await core.request(type,name,args,rev);
 assert.ifError(res.error);return res
}
(async()=>{
 assert.equal(before.Career.Clubs[0].Name,'브라이턴');
 assert.equal(youths(before).length,2);
 const first=await call('query','youth');assert.equal(first.data.count,5);
 const after=read(),ps=youths(after);assert.equal(after.Career.IntakeSeason,after.Career.Season);
 assert.equal(after.Career.Players.length,before.Career.Players.length+3);
 assert.deepEqual(ps.slice(0,2),youths(before));
 assert.deepEqual(after.Career.Books.Accounts[0],before.Career.Books.Accounts[0]);
 assert.equal(after.Week,before.Week);
 assert.deepEqual(ps.map(p=>p.Pos).sort(),['DF','FW','GK','MF','MF']);
 assert.ok(ps.every(p=>p.Registration.CallupWage>0&&!p.Registration.Contract));
 console.log('PASS Brighton',ps.map(p=>[p.ID,p.Name,p.Pos,p.Registration.CallupWage]));
 core.close();core=new Core(root);
 const second=await call('query','youth');assert.deepEqual(second.data,first.data);
 const recruit=ps.at(-1);
 const r=await call('command','contract',{deal:{kind:'callup',player:recruit.ID}},second.revision);
 await call('command','save',{},r.revision);
 core.close();core=new Core(root);
 assert.equal((await call('query','youth')).data.count,4);
 const p=(await call('query','player',{player:recruit.ID})).data;
 assert.equal(p.wage,recruit.Registration.CallupWage);
 assert.equal(p.end,after.Career.Season+3);
 console.log('PASS reload, agreed contract and no refill');
})().catch(e=>{console.error(e.message.slice(0,400));process.exitCode=1}).finally(()=>core.close());
