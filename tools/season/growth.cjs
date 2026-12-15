'use strict';
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {G,load} = require('./reference.cjs');
const {s,hash:saveSHA256}=load();
const groups={senior:s.players,academy:[...s.academy,...s.aiAcademy]};
const result={saveSHA256,groups:{}};
for(const [group,players] of Object.entries(groups)){
  const digest=createHash('sha256');
  for(const p of players){
    p.age++;
    if(group==='senior') G.agePlayer(p); else G.advanceAcademyPlayer(s,p);
    const attrs=G.detail(p).attributes;
    const row=[p.id,p.age,p.atk,p.def,p.tech,p.pace,G.ovr(p),...Object.keys(attrs).sort().map(k=>attrs[k])];
    digest.update(row.join(',')+'\n');
  }
  result.groups[group]={count:players.length,sha256:digest.digest('hex')};
}
fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
console.log(result.groups);
