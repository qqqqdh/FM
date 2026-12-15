'use strict';
const assert=require('node:assert/strict'), G=require('../engine.js');
const s=G.newGame(42), seller=s.clubs.find(c=>c.name==='뉴캐슬');
const squad=G.roster(s,seller.id), backs=squad.filter(p=>p.pos==='DF');
const target=backs[0];
function arrange(formation, count) {
  seller.tactics.formation=formation;
  backs.forEach((p,i)=>Object.assign(p,{position:i<count?'CB':'LB',injury:0,banned:0,loan:null}));
  s.transferAuctions=[];
}
const action=()=>G.marketAvailability(s)(target);
for(const [formation,slots] of [['4-3-3',2],['3-5-2',3]]){
  arrange(formation,slots+1);
  assert(G.canRelease(s,target.id,squad));
  assert.equal(action().label,'협상하기');
  assert(G.filterPlayers(s,{status:'transferable',position:'CB'}).includes(target));
  const opened=G.startTransferAuction(s,target.id);
  assert(opened.ok);
  assert.equal(action().label,'입찰 보기');
  s.transferAuctions=[];
  backs[1].loan={owner:2,until:s.season+1};
  assert(G.canRelease(s,target.id),'an available loaned centre-back can start');
  backs[1].injury=2;
  const reason=action().reason;
  assert(reason.includes(`${slots-1}/${slots}명`));
  assert.deepEqual(G.startTransferAuction(s,target.id),{ok:false,message:reason});
  assert(!G.filterPlayers(s,{status:'transferable',position:'CB'}).includes(target));
  assert.equal(s.transferAuctions.length,0);
  backs[1].injury=0;backs[1].banned=1;
  assert.equal(action().reason,reason);
}
arrange('4-3-3',3);
const keepers=squad.filter(p=>p.pos==='GK');
assert.equal(keepers.length,3);
keepers[1].loan={owner:2,until:s.season+1};
assert.match(G.marketAvailability(s)(keepers[0]).reason,/비임대 골키퍼/);
assert.match(G.marketAvailability(s)(keepers[1]).reason,/임대 중/);
s.week=6;assert.equal(action().reason,G.transferWindowLabel(s));
const free={...target,id:999999,club:-1};
assert.equal(G.marketAvailability(s)(free).label,'FA 협상');
s.pending={};assert.match(action().reason,/경기 진행/);
console.log('PASS: two- and three-CB formations, actual auction entry, filter, goalkeeper cover, loans, injury, suspension, closed market and pending match.');
