'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js');
const s=G.newGame(42);
const sides=s.clubs.filter(c=>G.reserveName(c.name));
assert.equal(sides.length,145);
for(const reserve of sides){
  const parent=G.reserveParent(s,reserve);
  assert(parent&&!G.reserveName(parent.name),reserve.name);
  assert.equal(s.leagues[parent.league].country,s.leagues[reserve.league].country,reserve.name);
}
for(const [side,parent] of [['레알 사라고사 B','사라고사'],['레알 마요르카 B','마요르카'],['마드리드 라요 B','라요 바예카노'],['용 AZ','AZ 알크마르'],['스탕다르 U23','스탕다르 리에주'],['수드티롤 II','쥐트티롤'],['상하이 포트 B','상하이 하이강'],['피낭 II','페낭 FC']]){
  const c=s.clubs.find(c=>c.name===side);
  assert(c&&Number.isInteger(c.reserveParentId),side);
  assert.equal(G.reserveParent(s,c)?.name,parent,side);
}
const old=structuredClone(s);
for(const c of old.clubs)delete c.reserveParentId;
for(const club of old.clubs){
  const renames=G.LEAGUES.clubRenames[G.LEAGUES[club.origin].flag]||{};
  const previous=Object.keys(renames).find(name=>renames[name]===club.name);
  if(previous){
    const league=old.leagues[club.league];
    league.teams=league.teams.map(name=>name===club.name?previous:name);
    club.name=previous;
    club.stadium=previous+' 파크';
  }
  if(G.reserveName(club.name)&&club.id%2===0)club.reserveParentId=null;
}
old.clubs.find(c=>c.name==='SD 카디스 B').reserveParentId=null;
const former=old.clubs.find(c=>c.name==='FC 본 B'), historic='FC 본 B의 지난 시즌 경기';
old.news.push({title:historic,text:historic,week:0,type:'club'});
const snapshot=JSON.stringify({players:old.players,academy:old.academy,aiAcademy:old.aiAcademy,budget:old.budget,ledger:old.ledger,seed:old.seed,transfers:old.transfers,accounts:old.clubs.map(c=>c.marketSpending)});
const loaded=G.importSave(old);assert(loaded&&G.validSave(loaded));
assert.deepEqual(loaded.clubs.map(c=>[c.id,c.name,c.reserveParentId]),s.clubs.map(c=>[c.id,c.name,c.reserveParentId]));
assert.deepEqual(loaded.leagues.map(l=>l.teams),s.leagues.map(l=>l.teams));
assert.equal(loaded.news.at(-1).text,historic);
assert.equal(G.reserveParent(loaded,loaded.clubs[former.id]).name,'쾰른');
assert.deepEqual(loaded.fixtures,s.fixtures);
assert.equal(JSON.stringify({players:loaded.players,academy:loaded.academy,aiAcademy:loaded.aiAcademy,budget:loaded.budget,ledger:loaded.ledger,seed:loaded.seed,transfers:loaded.transfers,accounts:loaded.clubs.map(c=>c.marketSpending)}),snapshot,'migration changes only reserve links');
const side=loaded.clubs.find(c=>c.name==='용 AZ'),parent=G.reserveParent(loaded,side);
parent.name='테스트 모구단';assert.equal(G.reserveParent(loaded,side).id,parent.id,'stored identity survives a display name change');
assert.equal(G.reserveParent(loaded,loaded.clubs.find(c=>c.name==='파렌세 B')).name,'파렌세');
assert.equal(loaded.clubs.find(c=>c.name==='빌럼 II').reserveParentId,undefined,'Willem II is a first team');
const once=JSON.stringify(loaded);G.upgradeSave(loaded);assert.equal(JSON.stringify(loaded),once,'migration is idempotent');
for(const bad of [side.id,999999,-1,1.5,'0',loaded.clubs.find(c=>c.name==='사라고사').id]){
  const copy=structuredClone(loaded);copy.clubs[side.id].reserveParentId=bad;assert(!G.validSave(copy),'invalid references rejected');
}
for(const [chosen,sideName,parentName] of [['사라고사','레알 사라고사 B','사라고사'],['레알 사라고사 B','레알 사라고사 B','사라고사'],['쾰른','쾰른 II','쾰른'],['쾰른 II','쾰른 II','쾰른']]){
  const game=G.newGame(43,G.CLUBS.findIndex(c=>c[0]===chosen)),b=game.clubs.find(c=>c.name===sideName);
  assert.equal(G.reserveParent(game,b).name,parentName);assert(G.validSave(game));
  assert.equal(chosen===parentName?b.reserveParentId:b.id,0,'chosen-club ID remapping is respected');
  if(chosen==='쾰른'){
    const prospect=G.roster(game,b.id).find(p=>p.age<=23&&G.canRelease(game,p.id));
    assert(prospect);assert(G.promoteReserve(game,prospect.id).ok);assert.equal(prospect.club,0);
  }
}
console.log('PASS: all 145 affiliates, legacy null/absent links, career continuity, promotion, stable IDs and invalid-link rejection');
