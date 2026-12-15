'use strict';
const fs = require('node:fs');
const {execFileSync}=require('node:child_process');
const {load,simulate}=require('./reference.cjs');
const {engineHash}=require('../lineup/baseline.cjs');
const assert=require('node:assert/strict');
const [exe,input,out]=process.argv.slice(2);
const weeks=4, trials=3, js=[],go=[];
const {hash}=load();
function runJS(record){const {s}=load(),times=[];simulate(s,{weeks,times});if(record)js.push(times);}
function runGo(record){
  const r=JSON.parse(execFileSync(exe,['-input',input,'-workers','4','-time-weeks',String(weeks)],{encoding:'utf8'}));
  assert.equal(r.SaveSHA256,hash);if(record)go.push(r.Milliseconds);
}
// Both sides begin each trial at the same opening. Startup, conversion and
// next-season accounting are outside the timers. Alternate the measurement order.
runJS(false);runGo(false);
for(let i=0;i<trials;i++){if(i%2){runGo(true);runJS(true);}else{runJS(true);runGo(true);}}
const perWeek=rows=>rows.map(r=>r.reduce((a,b)=>a+b,0)/weeks).sort((a,b)=>a-b)[1];
const result={engineHash,saveSHA256:hash,weeks,trials,workers:4,js,go,jsMsPerWeek:perWeek(js),goMsPerWeek:perWeek(go)};
result.speedup=result.jsMsPerWeek/result.goMsPerWeek;
fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
console.log('JS/Go ms per week',result.jsMsPerWeek,result.goMsPerWeek,'ratio',result.speedup);

