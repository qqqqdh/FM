'use strict';
// Runs only when creating a world or translating an exported legacy file.
// The renderer never receives the world, the path or the old engine.
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {referenceFor}=require('../tools/season/reference.cjs');
const {engineHash}=require('../tools/lineup/baseline.cjs');
const project=require('./project.cjs');

function convert(destination,source,chosen,seed) {
  const bytes=source?fs.readFileSync(source):null;
  const old=bytes?JSON.parse(bytes):null;
  const noria=old?.leagues?.some(l=>l.flag==='NR')??false;
  const G=referenceFor(noria);
  if (!old&&!G.CLUBS[chosen]) throw Error('구단을 선택하세요.');
  const hash=createHash('sha256').update(bytes||JSON.stringify([seed,chosen])).digest('hex');
  // The archived experiment has an extra non-playing OFFICE league.
  const observer=hash==='7ab10840b6f8f249340b3f338c7b32fc2631a1e0834a7ec8d5b8b2df4a7cb47d';
  const s=observer?old:old?G.importSave(old):G.newGame(seed,chosen);
  if (!s) throw Error('0.3.25에서 내보낸 커리어 JSON을 선택하세요.');
  s.transferAuctions=[];
  s.players=s.players.filter(p=>!p.retired);
  const career=project(s,G,hash,engineHash,true,true);
  const cups=s.competitions.filter(c=>c.phase!=='inactive');
  for(const [i,c] of cups.entries()){
    const draw=career.openingCups[i];
    draw.round=c.round;
    draw.winner=c.winner??-1;
    draw.table=Object.fromEntries(c.groups.flat().map(t=>[t.id,t]));
    draw.games=c.results.length;
  }
  const input={career,macro:{...G.defaultYouthRules,...s.youthMacroRules,auto:!!s.youthMacroEnabled},week:s.week,calendar:s.fixtures,watch:s.watch,
    results:s.results.filter(m=>m.h===0||m.a===0).map(m=>({home:m.h,away:m.a,hg:m.hg,ag:m.ag,week:m.week})),
    upgrades:{...s.facilities,...s.staff},scouts:Object.fromEntries((s.scouting||[]).map(r=>[r.player,s.season*52+s.week+r.remaining]))};
  input.slot=s.weekSlot||0;
  career.books.tick+=s.summerWeek||0;
  if(s.pending){
    const {half:m,minute,enteredAt,removed,aiRemoved,auto}=s.pending;
    const {transition,attackPattern,finalBall}=s.clubs[0].tactics;
    input.live={home:m.h,away:m.a,hg:m.hg,ag:m.ag,minute:minute??45,seed:s.seed,auto:!!auto,
      final:[s.clubs[m.h].lineup,s.clubs[m.a].lineup],records:m.playerStats||{},
      possession:m.possession,xg:[m.homeXg,m.awayXg],lastAction:m.lastAction,goals:m.events.filter(e=>e.kind==='goal'),
      removed:[m.h,m.a].map(id=>id===0?removed:aiRemoved||[]),entered:enteredAt||{},
      tactics:s.clubs[0].tactics,transition,attackPattern,finalBall};
  }
  fs.writeFileSync(destination,JSON.stringify(input),{flag:'wx'});
}
if(require.main===module)convert(process.argv[2],process.argv[3],Number(process.argv[4]),Number(process.argv[5]));
module.exports=convert;
