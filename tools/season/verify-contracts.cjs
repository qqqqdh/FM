'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {root,engineHash}=require('../lineup/baseline.cjs');
const {s,G,hash}=require('./reference.cjs').load();
const result=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const baseline=require('../../test-artifacts/season-0.3.25-go.json').rows[0];
assert.equal(result.saveSHA256,hash);
assert.equal(result.engineHash,engineHash);
const row=result.rows[0];
assert.equal(row.matchSHA256,baseline.matchSHA256);
assert.equal(row.scheduleSHA256,baseline.scheduleSHA256);
const money=v=>Math.round(v*10000);
const squads=G.clubRosters(s);
const homeCounts=s.clubs.map(()=>0);
for(const [h] of s.fixtures.flat())homeCounts[h]++;
let opening=0,income=0,payroll=0,short=0;
for(const club of s.clubs){
  const id=club.id;
  opening+=money(id===0?s.budget:G.clubMarketCapacity(s,club).rawCash);
  income+=money(G.weeklyIncome(s,false,id,squads[id]))*s.totalWeeks+homeCounts[id]*money(G.homeGate(s,id));
  if(squads[id].filter(p=>p.contract>s.season+1).length<11)short++;
  for(const p of squads[id])payroll+=money(G.wage(p))*s.totalWeeks;
}
const expired=s.players.filter(p=>p.contract<=s.season+1).length;
assert.deepEqual(row.financial,{
  ShortSquads:short,WeeksChecked:s.totalWeeks,FirstTeam:s.players.length-expired,
  Youth:s.academy.length+s.aiAcademy.length,FreeAgents:expired,Transactions:0,
  Opening:opening,Income:income,Payroll:payroll,Closing:opening+income-payroll
});
const report={engineHash,saveSHA256:hash,season:row.season,clubs:s.clubs.length,
  players:s.players.length,unitKRW:10000,matchSHA256:row.matchSHA256,
  incomeBasis:'Opening weekly rates and actual league home counts',...row.financial};
fs.writeFileSync(path.join(root,'test-artifacts','contracts-0.3.25.json'),JSON.stringify(report,null,2)+'\n');
console.log(report);
