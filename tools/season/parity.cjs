'use strict';
const fs = require('node:fs');
const {load, referenceFor} = require('./reference.cjs');
const select = require('../lineup/optimized.cjs');
const {s, hash} = load();
const output = fs.openSync(process.argv[2], 'w');
const write = row => fs.writeSync(output, JSON.stringify(row)+'\n');

// Keep the original JS sequence, including display-only draws. Mark the
// positions of the minute and the no-shot animation so Go can skip them.
const G = referenceFor(true, source => source
  .replace('function rng(s) {','function rng(s) { s.draws++;')
  .replace('const minute=offset+1+', 's.skip.push(s.draws); const minute=offset+1+')
  .replace('if(!lastAction){const cid=', 'if(!lastAction){s.skip.push(s.draws,s.draws+1,s.draws+2);const cid='));
const squads=G.clubRosters(s);
const games=s.fixtures.flat();
const count=26831;
s.training='balanced';
for(const [i,p] of s.players.entries()){
  p.morale=30+i*17%71;
  p.fitness=46+i*31%55;
  p.injury=i%17===0?2:0;
  p.banned=i%23===0?1:0;
  p.yellows=i%3;
}
const selections=select(s);
for(const [i,club] of s.clubs.entries()) club.tactics.formation=selections[i].formation;
write({hash,count,selections});
function play(h,a,i,commit){
  for(const id of [h,a])s.clubs[id].lineup=selections[id].lineup.slice();
  const seed=(33643104+Math.imul(i,2654435761))>>>0;
  s.seed=seed;
  s.skip=[];
  s.draws=0;
  const neutral=i%5===0;
  const m=G.simulateManaged(s,h,a,squads,neutral);
  write({h,a,seed,neutral,skip:s.skip,draws:s.draws,hg:m.hg,ag:m.ag,
    records:m.playerStats,final:[s.clubs[h].lineup,s.clubs[a].lineup]});
  if(commit)G.applyMatch(s,m,squads);
}
for(let i=0;i<count;i++)play(...games[i],i,false);
const pairs=Math.floor((s.clubs.length-1)/2);
write(pairs);
for(let i=0;i<pairs;i++)play(1+2*i,2+2*i,count+i,true);
function snapshot(){
  for(const p of s.players){
    const {id,fitness,morale,injury,banned,yellows,atk,def,tech,pace,attributes}=p;
    write({id,fitness,morale,injury,banned,yellows,atk,def,tech,pace,attributes});
  }
}
snapshot();
s.seed=42;
G.train(s);
snapshot();
fs.closeSync(output);
console.log({count,pairs,players:s.players.length});
