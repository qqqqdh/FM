'use strict';
const assert=require('node:assert/strict'), G=require('../engine.js');
const chosen=G.CLUBS.findIndex(c=>G.LEAGUES[c[4]].tier===3);
const leagueReceipt=(game,id,week)=>{
  const tier=game.leagues[game.clubs[id].league].tier,homes=game.fixtures[week].filter(([home])=>home===id).length;
  return Number(((tier===1?0:tier===2?1.1:1)+homes*((tier===1?8:tier===2?1.25:1.5)+G.clubFacilities(game,id).stadium*1.25)).toFixed(2));
};
const s=G.newGame(42,chosen), domestic=s.competitions.filter(c=>c.kind==='lower-cup'), continental=s.competitions.filter(c=>c.kind==='lower-continental');
assert.equal(domestic.length,46);
assert.deepEqual(continental.map(c=>c.participants.length),[40,48,4]);
assert.deepEqual(continental.map(c=>c.qualifierSlots.reduce((n,x)=>n+x,0)),[16,16,4]);
for(const cup of continental){
  assert.equal(cup.groupRounds.length,6);
  for(const group of cup.groups){
    assert(group.length>=2&&group.length<=4);
    assert.equal(new Set(group.map(row=>s.leagues[s.clubs[row.id].league].tier)).size,1,'regional qualifiers keep tiers separate');
    for(const {id} of group){
      const matches=cup.groupRounds.flat().filter(pair=>pair.includes(id));
      assert(matches.length>=4&&matches.length<=6);
      assert.equal(matches.filter(pair=>pair[0]===id).length,matches.length/2);
    }
  }
  for(const league of s.leagues.filter(l=>l.tier>=3&&cup.participants.some(id=>s.leagues[s.clubs[id].league].country===l.country))){
    const ids=cup.participants.filter(id=>s.clubs[id].league===s.leagues.indexOf(league));
    assert.equal(ids.length,2,`${league.name} sends two clubs`);
  }
}
const korean=domestic.filter(c=>s.leagues[s.clubs[c.participants[0]].league].flag==='KR');
assert.deepEqual(korean.map(c=>c.groups.map(g=>g.length)),[[4,4,3,3],[4,3,3,3]]);
for(const cup of domestic)for(const id of cup.participants){
  const matches=cup.groupRounds.flat().filter(pair=>pair.includes(id));
  assert(matches.length>=4&&matches.length<=6,`${cup.name} guarantees four group matches`);
}
assert(s.ledger.some(x=>x.label.includes('참가 기본금')),'user receives the base participation grant');
const promoted=G.newGame(45,chosen);
promoted.clubs[0].pts=1000;promoted.week=promoted.totalWeeks;assert(G.nextSeason(promoted));
assert.equal(promoted.leagues[0].tier,2);
assert(promoted.competitions.some(c=>c.kind==='lower-continental'&&c.participants.includes(0)),'promotion keeps the earned continental place');

// An AI-only cup final credits both clubs and pays the winner without a user fixture.
const cup=domestic.find(c=>c.participants.every(id=>id>0));
const [home,away]=cup.participants.slice(0,2), before=[home,away].map(id=>G.clubMarketCapacity(s,s.clubs[id]).income);
s.competitions.forEach(c=>c.nextWeek=null);
cup.next=[[home,away]];cup.round=cup.weeks.length-1;cup.nextWeek=6;s.week=5;
cup.phase='knockout';
const expectedHome=G.cupMatchIncome(s,cup,home,away,home),expectedAway=G.cupMatchIncome(s,cup,home,away,away);
while(s.week<6)G.autoWeek(s);
const result=cup.results[0], paid=[home,away].map((id,i)=>G.clubMarketCapacity(s,s.clubs[id]).income-before[i]);
assert.equal(Number(paid[0].toFixed(2)),Number((leagueReceipt(s,home,5)+expectedHome.broadcast+expectedHome.gate+(result.winner===home?4:2)).toFixed(2)));
assert.equal(Number(paid[1].toFixed(2)),Number((leagueReceipt(s,away,5)+expectedAway.broadcast+expectedAway.gate+(result.winner===away?4:2)).toFixed(2)));
assert(G.validSave(s));

const groupGame=G.newGame(43,chosen), groupCup=groupGame.competitions.find(c=>c.kind==='lower-continental'&&c.next.some(([h,a])=>h>0&&a>0));
const [groupHome,groupAway]=groupCup.next.find(([h,a])=>h>0&&a>0);
const groupBefore=[groupHome,groupAway].map(id=>G.clubMarketCapacity(groupGame,groupGame.clubs[id]).income);
const groupExpected=[groupHome,groupAway].map(id=>G.cupMatchIncome(groupGame,groupCup,groupHome,groupAway,id));
groupGame.competitions.forEach(c=>c.nextWeek=null);
groupCup.next=[[groupHome,groupAway]];groupCup.nextWeek=6;groupGame.week=5;
while(groupGame.week<6)G.autoWeek(groupGame);
const groupResult=groupCup.results[0];
for(const [i,id] of [groupHome,groupAway].entries()){
  const won=id===groupHome?groupResult.hg>groupResult.ag:groupResult.ag>groupResult.hg;
  assert.equal(Number((G.clubMarketCapacity(groupGame,groupGame.clubs[id]).income-groupBefore[i]).toFixed(2)),Number((leagueReceipt(groupGame,id,5)+groupExpected[i].broadcast+groupExpected[i].gate+(won?.5:0)).toFixed(2)));
}

const old=G.newGame(44);old.competitions=old.competitions.filter(c=>!['lower-cup','lower-continental'].includes(c.kind));
assert.equal(old.competitions.length,50);
G.upgradeSave(old);
assert.equal(old.competitions.length,99);
G.upgradeSave(old);
assert.equal(old.competitions.length,99,'save migration is idempotent');
assert(G.validSave(old));
console.log('PASS: lower cups, continental qualification and fixtures, AI prize income, and save migration');
