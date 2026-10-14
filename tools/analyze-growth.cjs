'use strict';
// Usage: node tools/analyze-growth.cjs <save.json> [seasons]
const fs = require('node:fs');
const G = require('../engine.js');

const path = process.argv[2], seasons = Number(process.argv[3] || 5);
if (!path || !Number.isInteger(seasons) || seasons < 1 || seasons > 10) throw new Error('Provide a save path and 1–10 seasons.');
const s = JSON.parse(fs.readFileSync(path,'utf8'));
G.upgradeSave(s);
if (!G.validSave(s)) throw new Error('Invalid save.');
const startSeason = s.season;
const initial = [...s.players,...s.academy], initialIds = new Set(initial.map(p => p.id));
const cohort = initial.filter(p => p.age >= 16 && p.age <= 18 && [100,110].includes(p.potential))
  .map(p => ({id:p.id,potential:p.potential,startOvr:G.ovr(p)}));
const mean = (xs,fn) => xs.length ? +(xs.reduce((sum,x) => sum + fn(x),0) / xs.length).toFixed(2) : null;

function report() {
  const all = [...s.players,...s.academy], byId = new Map(all.map(p => [p.id,p]));
  const potential = Object.fromEntries([100,110].map(pot => {
    const group = cohort.filter(x => x.potential === pot && byId.has(x.id));
    return [pot,{n:group.length,start:mean(group,x => x.startOvr),now:mean(group,x => G.ovr(byId.get(x.id))),growth:mean(group,x => G.ovr(byId.get(x.id)) - x.startOvr),atCap:group.filter(x => G.ovr(byId.get(x.id)) >= pot).length}];
  }));
  const fresh = all.filter(p => !initialIds.has(p.id) && p.age <= 23 && G.ovr(p) >= 70 && G.ovr(p) <= 89);
  const profiles = Object.fromEntries([['ST','finishing','heading'],['CM','passing','dribbling']].map(([pos,a,b]) => {
    const group = fresh.filter(p => p.position === pos);
    const bins = new Map();
    for (const p of group) {
      const rating = G.ovr(p);
      if (!bins.has(rating)) bins.set(rating,[]);
      bins.get(rating).push(p);
    }
    const mixed = [...bins].filter(([,players]) => players.some(p => p.attributes[a]-p.attributes[b] >= 10) && players.some(p => p.attributes[b]-p.attributes[a] >= 10));
    const positive = mixed[0]?.[1].find(p => p.attributes[a]-p.attributes[b] >= 10);
    const negative = mixed[0]?.[1].find(p => p.attributes[b]-p.attributes[a] >= 10);
    return [pos,{n:group.length,meanGap:mean(group,p => Math.abs(p.attributes[a]-p.attributes[b])),shareGap10:group.length ? +(group.filter(p => Math.abs(p.attributes[a]-p.attributes[b]) >= 10).length / group.length).toFixed(3) : null,
      exactOvrMixedRatings:mixed.length,playersInMixedRatings:mixed.reduce((sum,[,players]) => sum+players.length,0),example:mixed.length ? {ovr:mixed[0][0],positive:[positive.id,positive.attributes[a],positive.attributes[b]],negative:[negative.id,negative.attributes[a],negative.attributes[b]]} : null}];
  }));
  const transfers = s.transfers.filter(t => t.season >= startSeason && t.skills && t.age <= 25 && t.ovr >= 65 && t.ovr <= 85 && byId.get(t.player)?.position === 'CM');
  const styles = {
    possession: ['점유','티키타카','포지셔널 플레이','관계주의 축구'],
    pressing: ['압박','게겐프레싱','맨투맨 하이프레스']
  };
  const recruitment = Object.fromEntries(Object.entries(styles).map(([key,names]) => {
    const group = transfers.filter(t => names.includes(t.coachStyle));
    return [key,{n:group.length,passingVision:mean(group,t => (t.skills.passing+t.skills.vision)/2),runningDefending:mean(group,t => (t.skills.stamina+t.skills.acceleration+t.skills.tackling)/3),meanOvr:mean(group,t => t.ovr)}];
  }));
  console.log(JSON.stringify({season:s.season,potential,profiles,recruitment,ovr100:all.filter(p => G.ovr(p) >= 100).length}));
}

report();
for (let year=0;year<seasons;year++) {
  while (s.week < s.totalWeeks) if (!G.playWeek(s)) throw new Error(`Could not play ${s.season} week ${s.week}.`);
  if (!G.nextSeason(s)) throw new Error(`Could not advance past ${s.season}.`);
  report();
}
if (!G.validSave(s)) throw new Error('Simulation produced an invalid save.');
