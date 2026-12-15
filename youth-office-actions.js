'use strict';
const officeGameLock='touchline-career-game';
const officeChannelName='touchline-youth-office-v1';

function officeBuyout(s,d) {
  const rec=d.loanRecord,p=FM.player(s,d.player)||s.academy.find(p=>p.id===d.player);
  let live=null,afterSale=null;
  if(p){
    const stats=p.retired?null:FM.seasonLeagueRecord(p);
    const base=rec?.seasonAtSale??(d.loanSeason!=null&&d.loanSeason<d.season?rec?.stats:null);
    if(stats&&base&&d.season===s.season){
      afterSale=Object.fromEntries(Object.keys(stats).map(k=>[k,stats[k]!=null&&base[k]!=null&&stats[k]>=base[k]?stats[k]-base[k]:null]));
    }
    const attributes=FM.detail(p).attributes;
    live={club:p.retired?'은퇴':p.club===-2?'우리 유스':s.clubs[p.club]?.name||'FA',retired:!!p.retired,age:p.age,
      ovr:FM.ovr(p),potential:p.potential,stats,attributes:Object.entries(FM.DETAILS).map(([k,label])=>[label,attributes[k]])};
  }
  return {id:d.player,name:rec?.name??p?.name??('선수 #'+d.player),pos:rec?.pos??p?.pos,to:d.to,club:s.clubs[d.to].name,
    signedSeason:d.loanSeason,signedWeek:rec?.contractWeek??null,signedSummer:rec?.contractSummer??null,
    price:d.option,promised:rec?.promised??null,stats:rec?.stats??{minutes:d.loanMinutes},boughtSeason:d.season,boughtWeek:d.week,boughtSummer:d.summerWeek??null,
    startOvr:d.startOvr,endOvr:d.endOvr,startPotential:d.startPotential,endPotential:rec?.endPotential??null,live,afterSale};
}
function officeSeasonLoans(s) {
  const rows=[];
  for(const p of s.players){
    const loan=p.loan;
    if(loan?.owner!==0)continue;
    rows.push({id:p.id,name:p.name,pos:p.pos,to:p.club,club:s.clubs[p.club].name,
      signedSeason:loan.contractSeason??null,signedWeek:loan.contractWeek??null,signedSummer:loan.contractSummer??null,
      price:loan.purchasePrice??null,promised:loan.minutes??null,stats:FM.loanLeagueRecord(s,p),boughtWeek:null,
      academy:!!loan.academy,startOvr:loan.startOvr??null,endOvr:FM.ovr(p),startPotential:loan.startPotential??null,endPotential:p.potential});
  }
  for(const d of s.loanDecisions||[]){
    if(d.from!==0||d.season!==s.season||d.decision!=='accepted')continue;
    rows.push(officeBuyout(s,d));
  }
  // Older contracts have no signing round. Match this season's outgoing loan transactions by player and club.
  const missing=new Map();
  for(const r of rows)if(r.signedWeek==null&&(r.signedSeason==null||r.signedSeason===s.season))missing.set(r.id+'/'+r.to,r);
  if(missing.size)for(const t of s.transfers){
    if(t.season<s.season)break;
    if(t.season!==s.season||t.from!==0||t.kind!=='loan')continue;
    const key=t.player+'/'+t.to,row=missing.get(key);
    if(row){row.signedWeek=t.week;row.signedSeason=t.season;missing.delete(key);}
    if(!missing.size)break;
  }
  return rows.sort((a,b)=>b.stats.minutes-a.stats.minutes||a.name.localeCompare(b.name,'ko')||a.id-b.id);
}
function officeLoanDistribution(s,rows) {
  const teams=new Map(),options={exercised:0,pending:0,expired:0};
  function team(id) {
    if(!teams.has(id))teams.set(id,{name:s.clubs[id].name,sent:new Set(),active:new Set(),bought:new Set()});
    return teams.get(id);
  }
  for(const t of s.transfers){
    if(t.season<s.season)break;
    if(t.season===s.season&&t.from===0&&t.to>0&&t.kind==='loan')team(t.to).sent.add(t.player);
  }
  for(const r of rows){
    const club=team(r.to),active=r.boughtWeek==null;
    if(r.signedSeason===s.season)club.sent.add(r.id);
    (active?club.active:club.bought).add(r.id);
    if(r.price>0)options[active?'pending':'exercised']++;
  }
  for(const d of s.loanDecisions||[])if(d.season===s.season&&d.from===0&&d.decision==='rejected'&&d.option>0)options.expired++;
  return {options,clubs:Array.from(teams.values(),t=>({name:t.name,sent:t.sent.size,active:t.active.size,bought:t.bought.size}))
    .sort((a,b)=>b.sent-a.sent||b.active-a.active||a.name.localeCompare(b.name,'ko'))};
}
function officeYouthOverview(s,loans) {
  const players=[],loanById=new Map(loans.filter(r=>r.academy&&r.boughtWeek==null).map(r=>[r.id,r]));
  const totals={home:s.academy.length,away:0,ovr:0,potential:0,measured:0,improved:0,growth:0};
  const empty=()=>({matches:0,starts:0,minutes:0,goals:0,assists:0});
  const competitions={youth:empty(),loan:empty()};
  function add(p,loan) {
    const ovr=loan?.endOvr??FM.ovr(p),now=[s.season,s.week,s.summerWeek||0,ovr,p.potential];
    const marks=(p.youthGrowth||[]).slice(),first=marks[0];
    if(loan?.startOvr!=null&&loan.signedSeason!=null) {
      const earlier=!first||loan.signedSeason<first[0]||loan.signedSeason===first[0]&&
        (loan.signedWeek==null||loan.signedWeek<first[1]||loan.signedWeek===first[1]&&(loan.signedSummer??0)<first[2]);
      if(earlier)marks.unshift([loan.signedSeason,loan.signedWeek,loan.signedSummer,loan.startOvr,loan.startPotential]);
    }
    const last=marks.at(-1);
    if(last&&last[0]===now[0]&&last[1]===now[1]&&(last[2]??0)===now[2])marks[marks.length-1]=now;
    else marks.push(now);
    const baseline=marks.find(m=>m[0]===s.season),change=baseline===now?null:ovr-baseline[3];
    const youthStats=p.youthStats||[],seasonYouth=youthStats.find(h=>h.season===s.season);
    for(const [key,stats] of [['youth',seasonYouth],['loan',loan?.stats]]){
      if(stats)for(const k of Object.keys(competitions[key]))competitions[key][k]+=stats[k]??0;
    }
    if(loan)totals.away++;
    totals.ovr+=ovr;totals.potential+=p.potential;
    if(change!=null){totals.measured++;totals.growth+=change;if(change>0)totals.improved++;}
    const seasonStats={};
    for(const k of ['minutes','goals','assists'])seasonStats[k]=(seasonYouth?.[k]??0)+(loan?.stats?.[k]??0);
    players.push({id:p.id,name:p.name,age:p.age,pos:p.position||p.pos,ovr,potential:p.potential,away:!!loan,seasonStats,
      change,marks,youthStats,youthMinutes:p.youthMinutes||0,
      history:(p.history||[]).map(h=>({season:h.season,club:h.clubName||s.clubs[h.club]?.name,matches:h.appearances,
        starts:h.starts,minutes:h.minutes,goals:h.goals,assists:h.assists,cleanSheets:h.cleanSheets}))});
  }
  for(const p of s.academy)add(p,null);
  for(const p of s.players)if(loanById.has(p.id))add(p,loanById.get(p.id));
  players.sort((a,b)=>b.ovr-a.ovr||b.potential-a.potential||a.id-b.id);
  const league=s.youthLeague?.season===s.season?s.youthLeague.table.find(t=>t.club===0):null;
  return {players,totals,competitions,league:league?{...league}:null};
}
function officeOverview(s,revision) {
  if(!s?.careerSelected)return null;
  const result=s.youthMacroLast;
  const {free,eligible}=FM.youthMacroTargets(s);
  const seasonLoans=officeSeasonLoans(s);
  return {name:s.clubs[0].name,season:s.season,week:s.week,total:s.totalWeeks,summer:s.summerWeek||0,
    revision,enabled:s.youthMacroEnabled===true,hasAcademy:!FM.reserveName(s.clubs[0].name),pending:!!s.pending,
    budget:s.budget,open:FM.windowOpen(s),free:free.length,academy:s.academy.length,eligible:eligible.length,
    rules:s.youthMacroRules||FM.defaultYouthRules,defaultRules:FM.defaultYouthRules,
    away:s.players.filter(p=>p.loan?.academy&&p.loan.owner===0&&p.loan.purchasePrice>0).length,
    seasonLoans,youth:officeYouthOverview(s,seasonLoans),distribution:officeLoanDistribution(s,seasonLoans),
    pastBuyouts:(s.loanDecisions||[]).filter(d=>d.from===0&&d.decision==='accepted'&&d.season<s.season).map(d=>officeBuyout(s,d)),
    result,moves:result?.recent||[]};
}
function officeMutation(s,action,value) {
  if(!s?.careerSelected)throw new Error('먼저 커리어를 열어 주세요.');
  if(s.pending)throw new Error('게임에서 진행 중인 경기를 마친 뒤 실행해 주세요.');
  if(action==='auto'||action==='run'||action==='rules') {
    if(FM.reserveName(s.clubs[0].name))throw new Error('이 구단은 자체 유스를 운영하지 않습니다.');
    if(action==='rules') {
      if(!FM.validYouthRules(value))throw new Error('매크로 조건의 값과 허용 범위를 확인해 주세요.');
      s.youthMacroRules={...value};
      return '매크로 조건을 저장했습니다. 다음 실행부터 적용됩니다.';
    }
    if(action==='auto') {
      s.youthMacroEnabled=value===true;
      return s.youthMacroEnabled?'다음 주부터 매크로를 자동 실행합니다.':'자동 실행을 껐습니다.';
    }
    const result=FM.runYouthMacro(s);
    if(!result.ok)throw new Error(result.message);
    return result.message;
  }
  if(action!=='advance')throw new Error('알 수 없는 작업입니다.');
  if(s.week<s.totalWeeks) {
    const week=s.week;
    while(s.week===week) {
      const slot=s.weekSlot||0;
      FM.autoWeek(s);
      if(s.week===week&&(s.weekSlot||0)<=slot)throw new Error('경기 일정을 진행할 수 없습니다.');
    }
  } else if(FM.summerOpen(s)) {
    const result=FM.advanceSummerWeek(s);
    if(!result.ok)throw new Error(result.message);
  } else if(!FM.nextSeason(s))throw new Error('새 시즌을 시작할 수 없습니다.');
  return '커리어 진행을 저장했습니다.';
}
async function officeImport(file) {
  if(!file||typeof file.text!=='function')throw new Error('커리어 세이브 파일을 선택해 주세요.');
  const imported=FM.importSave(JSON.parse(await file.text()));
  if(!imported)throw new Error('불러올 수 있는 TOUCHLINE 세이브가 아닙니다.');
  imported.careerSelected=true;
  return imported;
}
function officeExport(s) {
  if(!s?.careerSelected)throw new Error('먼저 커리어를 열어 주세요.');
  return {download:new Blob([JSON.stringify(s)],{type:'application/json'}),filename:'touchline-'+s.season+'-R'+s.week+'.json'};
}
function officeCheckRevision(expected,actual) {
  if(expected!==actual)throw new Error('커리어가 갱신되어 최신 상태를 표시했습니다. 내용을 확인한 뒤 다시 실행해 주세요.');
}
