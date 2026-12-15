'use strict';
const {G,rules} = require('./baseline.cjs');
const roles = rules.positions.map(p=>p.name);
const formations = rules.formations.map(f=>({name:f.name, slots:f.slots.map(p=>roles.indexOf(p))}));
const deep = new Set(['CB','LB','RB','DM']);

function rate(player,tactics,season) {
  const a=player.attributes, rating=G.ovr(player);
  let common=0, defensive=0, style=0;
  if (tactics) {
    if (tactics.passing===0) common=((a.passing+a.vision)/2-70)*.45;
    if (tactics.passing===2) common=((a.acceleration+a.strength)/2-70)*.35;
    if (tactics.press===2) common+=((a.stamina+a.acceleration)/2-70)*.35;
    if (tactics.line===-1) defensive=((a.marking+a.positioning)/2-70)*.3;
    const weights=rules.styles[tactics.preset];
    if (weights) style=(weights.reduce((v,t)=>v+a[t.attribute]*t.weight,0)-70)*.4;
  }
  const fitness=.35+player.fitness/100*.65;
  const scores=roles.map(role=>{
    const bonus=(common+(deep.has(role)?defensive:0))+style;
    return (rating+bonus)*fitness*G.suitability(player,role)+a.stamina*.06;
  });
  const loanBonus=tactics && player.loan && G.loanStat({season},player,'minutes')<(player.loan.minutes||0)?20:0;
  return {id:player.id,scores,loanBonus};
}

function select(s,club,squad) {
  let pool=squad.filter(G.available);
  if (club.id===0 && club.lineup.length===11 && club.lineup.every(id=>pool.some(p=>p.id===id)))
    return {formation:club.tactics.formation,lineup:club.lineup.slice()};
  if (pool.length<11) pool=squad;
  const players=pool.map(p=>rate(p,club.id?club.tactics:null,s.season));
  const ranked=roles.map((_,pos)=>players.map((p,i)=>({i,score:p.scores[pos]+p.loanBonus}))
    .sort((a,b)=>b.score-a.score||a.i-b.i).map(row=>row.i));
  const current=formations.find(f=>f.name===club.tactics.formation);
  let bestScore=-Infinity, best;
  const used=new Uint8Array(players.length);
  function tryFormation(f) {
    const lineup=[];
    let score=0;
    used.fill(0);
    for (const pos of f.slots) {
      for (const i of ranked[pos]) {
        if (used[i]) continue;
        used[i]=1; lineup.push(players[i].id); score+=players[i].scores[pos]; break;
      }
    }
    const preference=(f.name===rules.preferred[club.coachStyle]?2:0)+(f.name===rules.preferred[club.style]?1:0);
    score+=preference;
    if (score>bestScore) {bestScore=score; best={formation:f.name,lineup};}
  }
  tryFormation(current);
  if (club.id) for (const f of formations) if (f!==current) tryFormation(f);
  return best;
}

module.exports=function selectAll(s) {
  const squads=s.clubs.map(()=>[]);
  for (const p of s.players) if (p.club>=0) squads[p.club].push(p);
  return s.clubs.map(c=>select(s,c,squads[c.id]));
};
module.exports.rate=rate;
