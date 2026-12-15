'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {load,referenceFor} = require('./reference.cjs');
const {s,hash}=load();
// Observe the fatigue actually used by JS strength without changing its draws.
const G=referenceFor(true,source=>source.replace('const fit = (.65 + Math.max(30,p.fitness-fatigue)', 's.trace[cid][i]=fatigue; const fit = (.65 + Math.max(30,p.fitness-fatigue)'));
const out=fs.openSync(process.argv[2],'w');
const write=v=>fs.writeSync(out,JSON.stringify(v)+'\n');
const squads=G.clubRosters(s);
const count=64;
s.marketOpeningSeason=s.season;
s.fixtures[0]=[[0,1]];
G.startMatch(s);
const initial=structuredClone(s.pending);
const user=s.clubs[0], tactics={...user.tactics};
const patterns=['balanced','halfSpace','underlap','switchPlay','cutback','falseNine','deepPivot'];
const deliveries=['balanced','cutback','earlyCross','throughBall','lateRun'];
const forms=Object.keys(G.SLOTS);
write({hash,count});
for(let i=0;i<count;i++){
  // Same opening players, alternating venues and formations. No career carryover.
  const opponent=1+(i*137)%(s.clubs.length-1);
  const pair=i%2?[opponent,0]:[0,opponent];
  user.tactics={...tactics,formation:forms[i%forms.length]};
  user.lineup=initial.startLineup.slice();
  const players=pair.flatMap(id=>squads[id]);
  const saved=structuredClone(players);
  for(const p of players)p.fitness=50+(i+p.id*17)%51;
  s.pending=structuredClone(initial);
  const [h,a]=pair;
  Object.assign(s.pending.half,{h,a});
  s.pending.auto=i%4>=2;
  s.seed=(33643104+Math.imul(i,2654435761))>>>0;
  s.trace={[h]:[],[a]:[]};
  write({pair,seed:s.seed,auto:s.pending.auto,xi:pair.map(id=>s.clubs[id].lineup),formations:pair.map(id=>s.clubs[id].tactics.formation)});
  for(let minute=0;minute<90;minute++){
    let sub=null;
    if(i%4!==3 && [14,53,71].includes(minute)){
      const incoming=squads[0].find(p=>!user.lineup.includes(p.id)&&!s.pending.removed.includes(p.id)&&p.pos!=='GK'&&!p.banned&&!p.injury);
      sub=[user.lineup[1+minute%10],incoming.id];
      assert.ok(G.substitute(s,...sub).ok);
    }
    const edits=minute===17?{press:i%3,line:i%3-1,width:(i+1)%3,tempo:(i+2)%3}:
      minute===39?{attackPattern:patterns[i%7],finalBall:deliveries[i%5],transition:['balanced','regroup','counterpress'][i%3]}:
      minute===64?{mentality:i%3-1,passing:i%3,focus:(i+1)%3,press:2}:{};
    for(const [k,v] of Object.entries(edits))G.setTactics(s,k,v);
    const m=G.advanceMinute(s);
    assert.equal(s.trace[h].length,11);
    write({sub,edits,seed:s.seed,hg:m.hg,ag:m.ag,records:m.playerStats,final:pair.map(id=>s.clubs[id].lineup),
      fatigue:pair.map(id=>s.trace[id]),entered:s.pending.enteredAt,removed:pair.map(id=>id===0?s.pending.removed:s.pending.aiRemoved||[]),
      possession:m.possession,lastAction:m.lastAction,xg:[m.homeXg,m.awayXg],goals:m.events.map(({minute,club,player,assist})=>({minute,club,player,assist}))});
  }
  G.applyMatch(s,s.pending.half,squads);
  write(players.map(p=>p.fitness));
  players.forEach((p,j)=>Object.assign(p,saved[j]));
}
fs.closeSync(out);
console.log({count,minutes:count*90,hash});
