'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {root,code,sha256,engineHash,world}=require('../lineup/baseline.cjs');
const select=require('../lineup/optimized.cjs');
const archive=path.resolve(root,'../reports/noria-world24-20');
const engines=new Map();
function referenceFor(noria,trace){
 if(!trace && engines.has(noria))return engines.get(noria);
 const base=noria?code.replace('s.competitions = [...new Set(s.leagues.map(l => l.country))]','s.competitions = [...new Set(s.leagues.filter(l=>l.country!=="OFFICE").map(l=>l.country))]')
   .replace("['IT','TR']]],['asia'","['IT','TR','NR']]],['asia'"):code;
 const source=base.replace('  api.legacyOvr = legacyOvr;', '  Object.assign(api,{schedule,fixtureSlots,simulateManaged,applyMatch,processCups,train,recoverPlayer,agePlayer,advanceAcademyPlayer,resolvePromotions,initCompetitions,lowerQualifiers,europeanOrder,groupRule,reserveMinTier,slotInstruction,playerProfile,clubRosters});\n  api.legacyOvr = legacyOvr;');
 const reference={exports:{}};
 const instrumented=trace?trace(source):source;
 new Function('module','require',instrumented)(reference,()=>noria?require(path.join(archive,'world.cjs')):world);
 if(trace)return reference.exports;
 engines.set(noria,reference.exports);return reference.exports;
}
function load(file=path.join(archive,'2026-opening.json')){
 const data=fs.readFileSync(file),s=JSON.parse(data);
 assert.equal(s.week,0,'an opening save is required');assert(!s.pending && !s.weekSlot,'unplayed first round required');
 assert(s.clubs.every(c=>!c.played) && s.competitions.every(c=>!c.round),'fixtures already played');
 return {s,hash:sha256(data),G:referenceFor(s.leagues.some(l=>l.flag==='NR'))};
}
function metrics(){return {games:0,goals:0,homeWins:0,draws:0,awayWins:0,yellows:0,injuries:0,goalBins:Array(8).fill(0)};}
function simulate(s, {weeks=s.totalWeeks,times}={}){
 const G=referenceFor(s.leagues.some(l=>l.flag==='NR'));
 const stat=metrics(),squads=G.clubRosters(s);
 stat.yellowBins=Array(8).fill(0);stat.injuryBins=Array(6).fill(0);
 for(let week=0;week<weeks;week++){
   const started=times&&performance.now();
   for(const round of G.fixtureSlots(s.fixtures[week])){
     for(const [i,t] of select(s).entries()){s.clubs[i].lineup=t.lineup;s.clubs[i].tactics.formation=t.formation;}
     for(const [h,a] of round){
       const m=G.simulateManaged(s,h,a,squads);
       const ps=[...squads[h],...squads[a]],before=ps.map(p=>[p.yellows,p.injury]);
       G.applyMatch(s,m,squads);
       const cardsBefore=stat.yellows,injuriesBefore=stat.injuries;
       ps.forEach((p,i)=>{stat.yellows+=p.yellows-before[i][0];if(p.injury>Math.max(0,before[i][1]-1))stat.injuries++;});
       stat.yellowBins[Math.min(7,stat.yellows-cardsBefore)]++;
       stat.injuryBins[Math.min(5,stat.injuries-injuriesBefore)]++;
       stat.games++;stat.goals+=m.hg+m.ag;stat.goalBins[Math.min(7,m.hg+m.ag)]++;
       if(m.hg>m.ag)stat.homeWins++;else if(m.hg===m.ag)stat.draws++;else stat.awayWins++;
     }
   }
   const played=new Set(s.fixtures[week].flat());
   for(const p of s.players)if(p.club>=0&&!played.has(p.club))G.recoverPlayer(p);
   s.week++;G.processCups(s);G.train(s);
   for(const p of [...s.academy,...s.aiAcademy])G.recoverPlayer(p);
   if(times)times.push(performance.now()-started);
 }
 if(weeks<s.totalWeeks)return stat;
 const cups=s.competitions.filter(c=>c.phase!=='inactive');
 assert(cups.every(c=>c.phase==='complete'&&Number.isInteger(c.winner)));
 const qualification=G.europeanOrder(s), lower=G.lowerQualifiers(s);
 G.resolvePromotions(s);
 const result={season:s.season,...stat,cups:cups.length,cupGames:s.cupResults.length,moves:s.promotionNews.length};
 for(const p of s.players){p.age++;p.appearances=p.banned=p.yellows=p.goals=0;p.leagueStats={matches:0,minutes:0,goals:0,starts:0,shots:0,onTarget:0,assists:0,cleanSheets:0};G.recoverPlayer(p,12);G.agePlayer(p);}
 for(const p of [...s.academy,...s.aiAcademy]){p.age++;G.advanceAcademyPlayer(s,p);}
 for(const c of s.clubs)Object.assign(c,{pts:0,played:0,gf:0,ga:0,wins:0,draws:0,losses:0,form:[]});
 s.week=0;s.season++;s.results=[];s.fixtures=G.schedule(s.clubs,s.leagues,4);
 G.initCompetitions(s,qualification,lower);
 return result;
}
if(require.main===module){
 const [file,count='10']=process.argv.slice(2),{s,hash}=load(),rows=[];
 for(let i=0;i<Number(count);i++){rows.push(simulate(s));fs.writeFileSync(file,JSON.stringify({engineHash,saveSHA256:hash,rows},null,2)+'\n');console.log('JS',rows.at(-1).season,rows.at(-1).games);}
}
module.exports={get G(){return referenceFor(true);},load,simulate,referenceFor};

