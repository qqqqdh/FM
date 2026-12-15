'use strict';
module.exports=function project(s,G,hash,engineHash,contracts=true,desktop=false){
const plans=[],keys=new Map();
function plan(c){
 const {transition,attackPattern,finalBall}=G.teamPlan(s,c.id),formations={};
 const original=c.tactics.formation;
 for(const [name,slots] of Object.entries(G.SLOTS)){
  c.tactics.formation=name;
  const pivot=slots.includes('DM')?slots.indexOf('DM'):slots.indexOf('CM');
  formations[name]=slots.map((role,i)=>({role,broad:G.FORMATIONS[name][i],order:G.slotInstruction(s,c.id,i)||{},
    attack:G.tacticalPosition(s,c.id,i,'attack'),finish:G.tacticalPosition(s,c.id,i,finalBall&&finalBall!=='balanced'?'finish':'attack'),defend:G.tacticalPosition(s,c.id,i,'defend'),link:i===slots.indexOf('ST'),pivot:i===pivot}));
 }
 c.tactics.formation=original;
 const entry={transition,attackPattern,finalBall,formations},key=JSON.stringify(entry);
 if(!keys.has(key)){keys.set(key,plans.length);plans.push(entry);}
 return keys.get(key);
}
function player(p){
 G.detail(p);const {id,club,pos,position,attributes,age,potential,yellows,fitness,injury,banned,morale,atk,def,tech,pace,promised,loan,leagueStats}=p;
 return {id,name:desktop?p.name:undefined,club,pos,position,attributes,age,potential,yellows,fitness,injury,banned,morale,atk,def,tech,pace,promised,loan,leagueStats,profile:G.playerProfile(p)};
}
const career={engineHash:engineHash,saveSHA256:hash,seed:s.seed,season:s.season,captain:s.captain,userCoach:s.staff.coach,trainingFocus:s.training,intensity:s.intensity,roles:s.roles,
 leagues:s.leagues.map((l,i)=>({...l,rule:G.groupRule(s,i)||{}})),players:s.players.map(player),academy:[...s.academy,...s.aiAcademy].map(player),
 clubs:s.clubs.map(c=>{const f=G.clubFacilities(s,c.id);return {id:c.id,name:c.name,pts:c.pts,played:c.played,wins:c.wins,draws:c.draws,losses:c.losses,gf:c.gf,ga:c.ga,league:c.league,minTier:G.reserveMinTier(s,c),parent:G.reserveParent(s,c)?.id??-1,isReserve:!!G.reserveName(c.name),coach:s.coaches[c.coachId-1]?.ability??65,medic:c.id?1:Math.floor(s.staff.medic/2),training:f.training,recovery:f.recovery,style:c.style,coachStyle:c.coachStyle,tactics:c.tactics,lineup:c.lineup,planID:plan(c)};}),plans};
career.openingCups=s.competitions.filter(c=>c.phase!=='inactive').map(c=>({
  id:c.id,kind:c.kind,weeks:c.weeks,places:c.qualifierSlots??[],
  groups:c.groups.map(g=>g.map(t=>t.id)),next:c.next.map(g=>g.map(id=>id??-1))
}));
const user=s.clubs[0],saved=user.tactics;
const approaches={defensive:{mentality:-1,press:0,tempo:2,line:-1,passing:2},attacking:{mentality:1,press:2,tempo:2,line:1},balanced:{mentality:0,press:1,tempo:1}};
user.tactics={...saved,...approaches[s.cupPlan.approach]};
career.userCup={rotation:s.cupPlan.rotation,tactics:user.tactics,planID:plan(user)};
user.tactics=saved;
if(contracts){
  const money=value=>Math.round(value*10000);
  const squads=G.clubRosters(s);
  const accounts=s.clubs.map(c=>{
    const cap=G.clubMarketCapacity(s,c);
    const opening=money(c.id===0?s.budget:cap.rawCash);
    return {grant:money(cap.standardGrant),objective:c.objective,opening,balance:opening,wageLimit:money(cap.wage),payrollLimit:money(cap.squadWage),
      weeklyIncome:money(G.weeklyIncome(s,false,c.id,squads[c.id])),gate:money(G.homeGate(s,c.id))};
  });
  career.books={accounts,tick:s.season*52+s.week};
  career.players.push(...career.academy);
  delete career.academy;
  const originals=[...s.players,...s.academy,...s.aiAcademy];
  career.players.forEach((p,i)=>{
    const source=originals[i],loan=source.loan;
    const youth=source.club===-2||loan?.academy;
    const owner=loan?.owner??source.academyClub??(source.club<0?0:source.club);
    const squad=source.club===-1?0:youth?1:2;
    const contract=squad===2?{wage:money(G.wage(source)),endSeason:source.contract,
      signedTier:source.signedTier??s.leagues[s.clubs[owner].league].tier,signedTick:source.joinedAt??0}:null;
    p.registration={released:source.trainingCompensation?.season,former:source.trainingCompensation?.club,ambition:source.ambition,owner,squad,contract,firstTeamClubs:squad===2?[owner]:[]};
    if(loan)p.loan={...loan,terms:{fee:money(loan.fee??0),club:source.club,wageShare:loan.wageShare??0,
      youthWage:youth?money(G.wage(source)):0,buyOption:money(loan.purchasePrice??0)}};
    p.club=loan?source.club:owner;
  });
}
return career;
};
