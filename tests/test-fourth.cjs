'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js');
const s=G.newGame(42), tier=c=>s.leagues[c.league].tier, club=name=>s.clubs.find(c=>c.name===name);
assert.equal(G.LEAGUES.filter(l=>l.tier===4).length,23);
const fourthLeagues=G.LEAGUES.filter(l=>l.tier===4);
assert(fourthLeagues.every(l=>l.teams.length>=10));
assert.equal(fourthLeagues.find(l=>l.flag==='EN').teams.length,24);
assert.equal(new Set(G.LEAGUES.flatMap(l=>l.teams)).size,G.CLUBS.length);
assert(G.validSave(s));
assert.equal(G.loanOffers(s,s.academy[0].id).filter(o=>s.leagues[s.clubs[o.club].league].tier===4&&s.leagues[s.clubs[o.club].league].flag==='EN').length,2);
const fourth=G.CLUBS.findIndex(c=>G.LEAGUES[c[4]].flag==='KR'&&G.LEAGUES[c[4]].tier===4);
const own=G.newGame(43,fourth);
assert.equal(own.academy.length,5);
assert.deepEqual(own.academy.map(p=>p.pos),['GK','DF','MF','FW','MF']);
assert(G.upgrade(own,'facilities','youth').ok);
// An old save in its off year receives the full current-season intake exactly once.
own.academy=[];
delete own.userYouthIntakeSeason;
own.clubs[0].fourthYouthParity=1;
G.upgradeSave(own);
assert.equal(own.academy.length,5);
const firstIDs=own.academy.map(p=>p.id);
G.upgradeSave(own);
assert.deepEqual(own.academy.map(p=>p.id),firstIDs);
for(const c of own.clubs.filter(c=>c.league===0))c.pts=c.id===0?10:20;
own.week=own.totalWeeks;assert(G.nextSeason(own));assert.equal(own.leagues[0].tier,4);
assert.equal(own.academy.filter(p=>p.academyOrigin?.season===own.season).length,5);
G.upgradeSave(own);
assert.equal(own.academy.length,10);
// In an old intake year, a graduate already called up is still one of the five.
const oldIntake=own.academy.find(p=>p.academyOrigin.season===own.season);
own.academy=own.academy.filter(p=>p.academyOrigin.season!==own.season || p===oldIntake);
assert(G.promote(own,oldIntake.id).ok);
delete own.userYouthIntakeSeason;
G.upgradeSave(own);
assert.equal(own.academy.filter(p=>p.academyOrigin.season===own.season).length,4);
assert(G.player(own,oldIntake.id));
G.upgradeSave(own);
assert.equal(own.academy.length,9);
for(const c of own.clubs.filter(c=>c.league===0))c.pts=c.id===0?10:20;
own.week=own.totalWeeks;assert(G.nextSeason(own));assert.equal(own.leagues[0].tier,4);
assert.equal(own.academy.length,14);
assert.equal(own.academy.filter(p=>p.academyOrigin?.season===own.season).length,5);
assert(G.validSave(own));
function assertFourthIntake(){
  const counts=new Map();
  for(const p of [...s.aiAcademy,...s.players]){
    const origin=p.academyOrigin;
    if(origin?.season===s.season)counts.set(origin.club,(counts.get(origin.club)||0)+1);
  }
  for(const c of s.clubs.slice(1).filter(c=>tier(c)===4)){
    assert.equal(counts.get(c.id)||0,G.reserveName(c.name)?0:1,c.name);
  }
}
assertFourthIntake();
const krB=club('전북 현대 B'),nlB=club('용 PSV'),deB=club('울름 II'),k4=s.clubs.find(c=>s.leagues[c.league].flag==='KR'&&tier(c)===4);
const realName=k4.name,realShort=k4.short,oldName=`${G.LEAGUES[k4.origin].name} 01`;
k4.name=oldName;k4.short='KR01';k4.stadium=oldName+' 파크';s.leagues[k4.league].teams=s.leagues[k4.league].teams.slice();s.leagues[k4.league].teams[0]=oldName;
const veteran=G.roster(s,k4.id)[0];veteran.history=[{season:2025,club:k4.id,clubName:oldName}];
assert(G.validSave(s));G.upgradeSave(s);
assert.equal(k4.name,realName);assert.equal(k4.short,realShort);assert.equal(veteran.history[0].clubName,realName);assert.equal(s.leagues[k4.league].teams[0],realName);
assert.deepEqual(G.upgradeSave(JSON.parse(JSON.stringify(s))),JSON.parse(JSON.stringify(s)));
for(const c of [krB,nlB,deB,k4])c.pts=999;
s.week=s.totalWeeks;assert(G.nextSeason(s));
assertFourthIntake();
assert.equal(tier(krB),3);assert.equal(tier(nlB),2);assert.equal(tier(deB),3);assert.equal(tier(k4),3);
// Grouped lower leagues promote by their own rules (e.g. Italy Serie D sends nine group winners up).
assert.equal(s.promotionNews.length,336);assert(G.validSave(s));
assert(s.reserveSeasons.length>0);
assert(s.reserveSeasons.every(x=>x.season===2026&&x.under23+x.over30<=x.players));
assert.deepEqual(s.promotionHistory,s.promotionNews);
const firstYear=s.promotionHistory.map(n=>({...n}));
s.week=s.totalWeeks;assert(G.nextSeason(s));
assertFourthIntake();
assert.deepEqual(s.promotionHistory.slice(0,firstYear.length),firstYear);
assert.equal(s.promotionHistory.length,firstYear.length+s.promotionNews.length);
assert.equal(s.reserveSeasons.length,s.reserveSeasons.filter(x=>x.season===2026).length*2);
assert(G.validSave(s));
console.log('PASS: annual fourth-tier intakes across 23 countries, legacy save, reserve exclusions, and 3↔4 promotion.');
