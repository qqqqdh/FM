'use strict';
const el=id=>document.getElementById(id);
let current=null,busy=true,unsaved=false,remaining=0,queuedAction='load',worker;
const externalOffice=document.documentElement.hasAttribute('data-desktop-link');
let remote=externalOffice&&localStorage.getItem('touchline-office-source')!=='local';
let revision=null,checking=false,linked=false,connected=false,generation=0,operation=0;
let gameActivity='';
const ruleForm=el('rules-form'),fields=ruleForm.elements;
let draftBase=null,displayedRules=null;
function ruleKey(c) {
  return c?.rules?JSON.stringify([c.name,...Object.keys(c.defaultRules).map(k=>c.rules[k])]):null;
}
function fillRules(rules) {
  for(const [name,value] of Object.entries(rules)) {
    if(typeof value==='boolean')fields[name].checked=value;
    else fields[name].value=value;
  }
}
function readRules() {
  const rules={};
  for(const name of Object.keys(current.defaultRules)) {
    const input=fields[name];
    if(input.type==='checkbox')rules[name]=input.checked;
    else if(input.type==='number'){
      const n=input.valueAsNumber,valid=Number.isInteger(n)&&n>=Number(input.min)&&n<=Number(input.max);
      rules[name]=input.disabled&&!valid?current.rules[name]:n;
    }
    else rules[name]=input.value;
  }
  return rules;
}
function renderRules(c,ready) {
  const r=c?.rules,key=ruleKey(c);
  if(r&&draftBase===null&&key!==displayedRules){fillRules(r);displayedRules=key;}
  el('rule-fields').disabled=!ready||!r;
  for(const name of ['faMaxAge','faMinOvr','faMinPotential'])fields[name].disabled=!fields.faEnabled.checked;
  const loan=fields.loanEnabled.checked,mode=fields.loanMode.value;
  for(const name of ['loanMode','loanMinutes','loanWageShare','requireOption'])fields[name].disabled=!loan;
  fields.loanMaxPotential.disabled=!loan||mode==='age';fields.loanAge.disabled=!loan||mode==='potential';
  const conflict=draftBase!==null&&key!==draftBase;
  el('save-rules').disabled=draftBase===null||conflict;
  el('reload-rules').hidden=!conflict;
  el('rule-hint').textContent=conflict?'다른 곳에서 조건이 변경되었습니다. 최신 조건을 불러온 뒤 수정해 주세요.':
    draftBase!==null?'조건 저장을 누르면 다음 실행부터 적용됩니다.':c&&!r?'게임을 업데이트하면 조건을 설정할 수 있습니다.':'';
  if(!r){el('fa-summary').textContent='';el('loan-summary').textContent='';return;}
  el('fa-summary').textContent=r.faEnabled?`FA 영입 · ${r.faMaxAge}세 이하, 현재 OVR ${r.faMinOvr} 이상${r.faMinPotential>1?', 잠재력 '+r.faMinPotential+' 이상':''}`:'FA 영입 꺼짐';
  const pot='잠재력 '+r.loanMaxPotential+' 이하',age='정확히 '+r.loanAge+'세';
  const target={either:pot+' 또는 '+age,both:pot+'이면서 '+age,potential:pot,age}[r.loanMode];
  el('loan-summary').textContent=r.loanEnabled?`우리 유스 임대 · ${target} · 출전 약속 ${r.loanMinutes.toLocaleString('ko-KR')}분 · 우리 구단 주급 ${r.loanWageShare}% 부담 · ${r.requireOption?'완전이적 옵션 필수':'옵션 없는 제안도 수락'}`:'유스 임대 꺼짐';
}
function markDraft(){draftBase??=ruleKey(current);render();}
ruleForm.addEventListener('input',markDraft);
ruleForm.onsubmit=event=>{event.preventDefault();if(current&&draftBase===ruleKey(current))send('rules',readRules());};
el('default-rules').onclick=()=>{fillRules(current.defaultRules);markDraft();};
el('reload-rules').onclick=()=>{draftBase=null;displayedRules=null;render();};
function status(text,error=false) {
  el('status').textContent=text;
  el('status').classList.toggle('problem',error);
}
const reportPages={loan:0,option:0,youth:0,destination:0,sold:0},rowsPerPage=25;
let renderedCareer,reportSeason='';
let selectedPlayer=null;
const fmt=n=>n==null?'—':n.toLocaleString('ko-KR');
const signed=n=>n==null?'—':n>0?'+'+n:String(n);
function tableRow(values) {
  const tr=document.createElement('tr');
  for(const value of values){
    const td=document.createElement('td');
    if(value instanceof Node)td.append(value);else td.textContent=value??'—';
    tr.append(td);
  }
  return tr;
}
function playerLink(r,contract=false){
  const button=document.createElement('button');
  button.type='button';button.className='player-link';button.textContent=r.name;
  button.onclick=()=>{
    selectedPlayer={id:r.id,to:contract?r.to:null,boughtWeek:contract?r.boughtWeek:null,boughtSeason:r.boughtSeason??current.season};
    renderPlayer(current);
    if(selectedPlayer)el('youth-profile').showModal();
  };
  return button;
}
function closePlayer(){
  if(el('youth-profile').open)el('youth-profile').close();
  selectedPlayer=null;
}
el('youth-profile').addEventListener('close',()=>{selectedPlayer=null;});
function reportTable(id,rows,columns) {
  const pages=Math.max(1,Math.ceil(rows.length/rowsPerPage)),page=reportPages[id]=Math.min(reportPages[id],pages-1);
  const body=el(id+'-rows');
  body.replaceChildren(...rows.slice(page*rowsPerPage,(page+1)*rowsPerPage).map(row=>tableRow(columns(row))));
  body.closest('.loan-scroll').hidden=!rows.length;
  el(id+'-pages').hidden=pages<=1;el(id+'-page').textContent=(page+1)+' / '+pages;
  el(id+'-prev').disabled=page===0;el(id+'-next').disabled=page+1>=pages;
}
function reportDate(season,week,summer){
  if(season==null)return '기록 없음';
  return season+'시즌'+(week==null?'':summer?' 여름 '+summer+'주':' '+week+'R');
}
function renderPlayer(c){
  if(!selectedPlayer)return;
  const {id,to,boughtWeek,boughtSeason}=selectedPlayer;
  const loans=boughtSeason===c?.season?c.seasonLoans:c?.pastBuyouts||[];
  const loan=to==null?loans.find(r=>r.id===id&&r.boughtWeek==null):
    loans.find(r=>r.id===id&&r.to===to&&r.boughtWeek===boughtWeek&&(r.boughtSeason??c.season)===boughtSeason)||loans.find(r=>r.id===id&&r.to===to&&(r.boughtSeason??c.season)===boughtSeason);
  const p=loan?.boughtWeek!=null?null:c?.youth?.players.find(p=>p.id===id);
  if(!p&&!loan){closePlayer();return;}
  const complete=loan?.boughtWeek!=null;
  el('profile-name').textContent=p?.name??loan.name;
  el('profile-meta').textContent=[p?.pos??loan?.pos,p?p.age+'세':null,loan?loan.club+(complete?' · 완전이적 완료':' · 임대 중'):'아카데미',
    (complete?'행사 시점 OVR ':'현재 OVR ')+fmt(p?.ovr??loan?.endOvr),'잠재력 '+fmt(p?.potential??loan?.endPotential)].filter(Boolean).join(' · ');
  const live=complete?loan.live:null;
  if(live)el('profile-meta').textContent+=` · ${live.club} · ${live.age}세 · ${live.retired?'은퇴 시점':'현재'} OVR ${live.ovr} / 잠재력 ${live.potential}`;
  el('profile-skills').hidden=!live;
  el('profile-attributes').replaceChildren(...(live?.attributes||[]).map(([label,value])=>{
    const pair=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=label;dd.textContent=fmt(value);pair.append(dt,dd);return pair;
  }));
  const records=[];
  if(p){
    for(const h of p.youthStats)records.push({label:'유스리그',season:h.season,stats:h});
    for(const h of p.history)records.push({label:'리그 · '+(h.club||'소속 미상'),season:h.season,stats:h});
  }
  if(loan)records.push({label:'임대 리그 · '+loan.club,season:complete?boughtSeason:c.season,stats:loan.stats});
  if(live?.stats)records.push({label:'시즌 리그 전체',season:c.season,stats:live.stats});
  if(loan?.afterSale)records.push({label:'옵션 행사 후 리그',season:boughtSeason,stats:loan.afterSale});
  records.sort((a,b)=>b.season-a.season);
  const keeper=(p?.pos??loan?.pos)==='GK';
  el('profile-stats').replaceChildren(...records.map(({label,season,stats:s})=>tableRow([season,label,s.matches,s.starts,fmt(s.minutes),s.goals,s.assists,keeper?s.cleanSheets:null])));
  el('profile-experience').textContent=[p?'유스리그 누적 출전 '+fmt(p.youthMinutes)+'분':null,
    loan?.promised!=null?'임대 출전 약속 '+fmt(loan.promised)+'분':null,complete&&!live?'현재 선수 기록 없음':null,
    complete&&live?.stats&&boughtSeason===c.season&&!loan.afterSale?'기존 세이브에는 행사 시점의 시즌 누계가 없어 시즌 전체 기록을 표시합니다.':null,
    !records.length?'시즌별 출전 기록이 아직 없습니다.':null].filter(Boolean).join(' · ');
  const marks=p?p.marks:[];
  if(!p){
    if(loan.startOvr!=null)marks.push([loan.signedSeason,loan.signedWeek,loan.signedSummer,loan.startOvr,loan.startPotential]);
    if(loan.endOvr!=null)marks.push([complete?boughtSeason:c.season,complete?loan.boughtWeek:c.week,complete?loan.boughtSummer:c.summer,loan.endOvr,loan.endPotential]);
    if(live&&!live.retired&&(boughtSeason!==c.season||loan.boughtWeek!==c.week||loan.boughtSummer!==c.summer||loan.endOvr!==live.ovr))marks.push([c.season,c.week,c.summer,live.ovr,live.potential]);
  }
  const first=marks[0],last=marks.at(-1);
  el('profile-trend').textContent=marks.length>=2?`첫 관측 대비 OVR ${signed(last[3]-first[3])} · ${first[3]} → ${last[3]}`:'첫 관측 이후부터 OVR 변화를 비교합니다.';
  el('profile-growth').replaceChildren(...marks.map(([season,week,summer,ovr,pot],i)=>tableRow([
    reportDate(season,week,summer),ovr,pot,signed(i?ovr-marks[i-1][3]:null)])).reverse());
}
function renderYouth(c){
  const youth=c?.youth,players=youth?.players||[],n=players.length,t=youth?.totals;
  const season=c?c.season+'시즌 ':'';
  el('youth-heading').textContent=season+'구단 전체 유스 통계';
  el('youth-squad').textContent=t?`보유 유스 ${fmt(n)}명 · 아카데미 ${fmt(t.home)}명 · 임대 중 ${fmt(t.away)}명`:'커리어의 유스 통계를 기다리고 있습니다.';
  el('youth-development').textContent=n?`평균 OVR ${(t.ovr/n).toFixed(1)} · 평균 잠재력 ${(t.potential/n).toFixed(1)} · ${t.measured?'시즌 첫 관측 대비 평균 OVR 변화 '+signed(Number((t.growth/t.measured).toFixed(1)))+' (비교 가능 '+fmt(t.measured)+'명 중 '+fmt(t.improved)+'명 상승)':'이번 시즌 성장 비교 대기 중'}`:'';
  const league=youth?.league;
  el('youth-league').textContent=league?`유스리그 팀 성적 · ${league.played}경기 ${league.wins}승 ${league.draws}무 ${league.losses}패 · 승점 ${league.pts} · ${league.gf}득점 ${league.ga}실점`:youth?'이번 시즌 유스리그 미참가':'';
  el('youth-totals').replaceChildren(...(youth?['youth','loan']:[]).map(k=>{const v=youth.competitions[k];
    return tableRow([k==='youth'?'유스리그':'임대 리그',fmt(v.matches),fmt(v.starts),fmt(v.minutes)+'분',fmt(v.goals),fmt(v.assists)]);}));
  const filter=el('youth-filter').value,query=el('youth-search').value.trim().toLocaleLowerCase();
  const shown=players.filter(p=>(filter==='all'||p.away===(filter==='away'))&&p.name.toLocaleLowerCase().includes(query));
  const sort=el('youth-sort'),value=p=>sort.value==='growth'?p.change:sort.value==='ovr'?p.ovr:p.seasonStats?.[sort.value];
  shown.sort((a,b)=>descending(value(a),value(b))||b.ovr-a.ovr||a.id-b.id);
  const loanClubs=new Map((c?.seasonLoans||[]).filter(r=>r.academy&&r.boughtWeek==null).map(r=>[r.id,r.club]));
  el('youth-count').textContent=shown.length?`선수 ${fmt(shown.length)}명 · ${sort.selectedOptions[0].text} · 이번 시즌 유스리그와 임대 리그 합계`:'표시할 유스 선수가 없습니다.';
  reportTable('youth',shown,p=>[playerLink(p),p.away?loanClubs.get(p.id):'아카데미',p.pos,p.age,p.ovr,p.potential,signed(p.change),
    fmt(p.seasonStats?.minutes),fmt(p.seasonStats?.goals),fmt(p.seasonStats?.assists)]);
}
function descending(a,b){
  if(a==null||b==null)return Number(a==null)-Number(b==null);
  return b-a;
}
function loanGrowth(r){return r.startOvr==null||r.endOvr==null?null:r.endOvr-r.startOvr;}
function renderDestinations(c){
  const clubs=c?.distribution?.clubs||[],query=el('destination-search').value.trim().toLocaleLowerCase();
  const shown=clubs.filter(t=>t.name.toLocaleLowerCase().includes(query));
  el('destination-heading').textContent=(c?c.season+'시즌 ':'')+'구단별 임대 인원';
  el('destination-count').textContent=clubs.length?`신규 임대를 받은 구단 ${fmt(clubs.filter(t=>t.sent).length)}곳 · 같은 구단으로 간 선수는 한 명씩 집계합니다.`:'이번 시즌 임대 기록이 없습니다.';
  if(query)el('destination-count').textContent+=' 검색 결과 '+fmt(shown.length)+'곳';
  reportTable('destination',shown,t=>[t.name,fmt(t.sent),fmt(t.active),fmt(t.bought)]);
}
function renderOptionChart(options){
  const groups=[['exercised','행사','#267755'],['pending','진행 중','#e3b557'],['expired','미행사 종료','#718493']];
  const total=groups.reduce((n,[key])=>n+(options?.[key]||0),0);
  const percent=count=>(count*100/total).toLocaleString('ko-KR',{maximumFractionDigits:1})+'%';
  const canvas=el('option-pie'),ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,320,320);ctx.lineWidth=48;
  function arc(from,to,color){ctx.beginPath();ctx.arc(160,160,130,from,to);ctx.strokeStyle=color;ctx.stroke();}
  let angle=-Math.PI/2;
  arc(angle,angle+Math.PI*2,'#e2e8e4');
  const legend=groups.map(([key,label,color])=>{
    const count=options?.[key]||0,next=angle+(total?count/total*Math.PI*2:0);
    if(count)arc(angle,next,color);angle=next;
    const li=document.createElement('li');li.className=key;li.textContent=label+' '+fmt(count)+'건'+(total?' ('+percent(count)+')':'');return li;
  });
  el('option-legend').replaceChildren(...legend);
  el('option-rate').textContent=total?percent(options.exercised):'—';
  canvas.setAttribute('aria-label',total?'옵션 '+fmt(total)+'건 중 행사 '+fmt(options.exercised)+'건, 행사율 '+percent(options.exercised):'해당 시즌 옵션 계약 없음');
}
function renderSold(c,rows){
  const select=el('sold-season'),season=c?.season;
  const sold=rows.filter(r=>r.boughtWeek!=null).concat(c?.pastBuyouts||[]);
  const years=season?[...new Set([season,...sold.map(r=>r.boughtSeason??season)])].sort((a,b)=>b-a):[];
  if(Array.from(select.options,o=>o.value).join()!==years.join()){
    const selected=Number(select.value);
    select.replaceChildren(...years.map(y=>new Option(y+'시즌',y)));
    if(years.includes(selected))select.value=String(selected);
  }
  const chosen=sold.filter(r=>(r.boughtSeason??season)===Number(select.value))
    .sort((a,b)=>b.boughtWeek-a.boughtWeek||(b.boughtSummer??0)-(a.boughtSummer??0)||a.name.localeCompare(b.name,'ko'));
  el('sold-count').textContent=chosen.length?`완전이적 ${fmt(chosen.length)}건 · 출전·골·도움은 ${season}시즌 리그 전체 성적입니다.`:'선택한 시즌에 행사된 옵션이 없습니다.';
  reportTable('sold',chosen,r=>[playerLink(r,true),r.club,r.live?.club,r.endOvr,r.live?.ovr,r.live?.stats?.matches,
    fmt(r.live?.stats?.minutes),r.live?.stats?.goals,r.live?.stats?.assists]);
}
function renderLoanReports(c,force=false) {
  if(!force&&renderedCareer===c)return;
  renderedCareer=c;
  const key=c?.name+' / '+c?.season;
  if(key!==reportSeason){for(const id of Object.keys(reportPages))reportPages[id]=0;el('sold-season').replaceChildren();reportSeason=key;closePlayer();}
  renderYouth(c);renderPlayer(c);
  const rows=c?.seasonLoans||[],prefix=c?c.season+'시즌 ':'';
  el('loan-heading').textContent=prefix+'임대 선수 리그 성적';
  el('option-heading').textContent=prefix+'완전이적 옵션 기록';
  const loanSort=el('loan-sort'),metric=r=>loanSort.value==='growth'?loanGrowth(r):r.stats[loanSort.value];
  const sortedLoans=rows.slice().sort((a,b)=>descending(metric(a),metric(b))||a.name.localeCompare(b.name,'ko')||a.id-b.id);
  el('loan-count').textContent=rows.length?`우리 구단에서 보낸 임대 선수 ${rows.length}명 · ${loanSort.selectedOptions[0].text}`:'이번 시즌에 기록된 임대 선수가 없습니다.';
  const minutes=n=>n==null?'—':n.toLocaleString('ko-KR')+'분';
  reportTable('loan',sortedLoans,r=>[playerLink(r,true),r.club,r.stats.matches,r.stats.starts,minutes(r.stats.minutes),minutes(r.promised),
    r.stats.goals,r.stats.assists,r.pos==='GK'?r.stats.cleanSheets:null,signed(loanGrowth(r)),r.boughtWeek==null?'임대 중':'완전이적 완료']);
  renderDestinations(c);renderOptionChart(c?.distribution?.options);renderSold(c,rows);
  const options=rows.filter(r=>r.price>0&&(r.signedSeason===c.season||r.boughtWeek!=null));
  options.sort((a,b)=>(b.boughtWeek??-1)-(a.boughtWeek??-1)||(b.boughtSummer??0)-(a.boughtSummer??0)||(b.signedWeek??-1)-(a.signedWeek??-1)||(b.signedSummer??0)-(a.signedSummer??0)||a.name.localeCompare(b.name,'ko'));
  el('option-count').textContent=options.length?`이번 시즌 신규 약정 ${options.filter(r=>r.signedSeason===c.season).length}건 · 완전이적 완료 ${options.filter(r=>r.boughtWeek!=null).length}건`:'이번 시즌에 약정하거나 행사한 완전이적 옵션이 없습니다.';
  reportTable('option',options,r=>[playerLink(r,true),r.club,r.price.toLocaleString('ko-KR')+'억',reportDate(r.signedSeason,r.signedWeek,r.signedSummer),
    r.boughtWeek==null?'—':reportDate(c.season,r.boughtWeek,r.boughtSummer),r.boughtWeek==null?'옵션 약정':'완전이적 완료']);
}
for(const id of Object.keys(reportPages)){
  el(id+'-prev').onclick=()=>{reportPages[id]--;renderLoanReports(current,true);};
  el(id+'-next').onclick=()=>{reportPages[id]++;renderLoanReports(current,true);};
}
for(const id of ['youth-search','youth-filter','youth-sort'])el(id).addEventListener('input',()=>{reportPages.youth=0;renderYouth(current);});
el('loan-sort').onchange=()=>{reportPages.loan=0;renderLoanReports(current,true);};
el('destination-search').oninput=()=>{reportPages.destination=0;renderDestinations(current);};
el('sold-season').onchange=()=>{reportPages.sold=0;renderSold(current,current?.seasonLoans||[]);};
function render() {
  const c=current,ready=c&&connected&&!gameActivity&&!busy&&!unsaved,macroReady=ready&&c.hasAcademy&&!c.pending;
  el('source-field').hidden=!externalOffice;
  el('source').disabled=busy||unsaved;
  el('link-state').textContent=remote?(connected?'Windows 게임과 연동 중':'Windows 게임 연결 대기 중'):linked?'열린 게임과 연동 중':externalOffice?'웹에 저장된 커리어 사용 중':'운영실에서 커리어 사용 중';
  if(gameActivity)el('link-state').textContent+=' · '+gameActivity;
  el('club').textContent=c?c.name:'커리어를 열어 주세요';
  el('calendar').textContent=c?`${c.season}시즌 · ${c.week}/${c.total}R${c.summer?' · 여름 '+c.summer+'/4주':''} · 가용 자금 ${c.budget.toLocaleString('ko-KR')}억`:'이 주소에 저장된 커리어를 이어갑니다. 다른 앱이나 브라우저에서는 JSON으로 옮기세요.';
  for(const id of ['free','academy','eligible','away'])el(id).textContent=c?c[id]+'명':'—';
  renderLoanReports(c);
  if(!busy||queuedAction!=='auto')el('auto').checked=!!c?.enabled;
  renderRules(c,macroReady);
  el('auto').disabled=!macroReady;el('run').disabled=!macroReady||draftBase!==null;
  el('advance').disabled=!ready||c.pending;el('count').disabled=!ready||c.pending;
  el('stop').hidden=remaining<=1;
  el('reload').disabled=busy;el('import').disabled=busy||unsaved||!!gameActivity;el('export').disabled=!c||busy||!!gameActivity;
  el('import').hidden=remote;el('export').hidden=remote;
  const summer=c&&c.week===c.total;
  el('advance').textContent=summer?(c.summer<4?'여름 시장 진행':'새 시즌 개막'):'다음 주 진행';
  el('step-info').textContent=!c?'커리어를 열면 경기와 이적시장을 진행할 수 있습니다.':c.pending?'게임에서 진행 중인 경기를 마친 후 커리어를 다시 여세요.':
    '매회 정규시즌 1주, 여름 시장 1주 또는 새 시즌 개막을 진행하고 자동 저장합니다.';
  const r=c?.result;
  const loans=r&&r.loanedWithOption!=null&&r.loanedWithOption!==r.loaned?`임대 ${r.loaned}명 (옵션 포함 ${r.loanedWithOption}명)`:`옵션 임대 ${r?.loaned}명`;
  el('result').textContent=r?`${r.season}시즌 ${r.week}R${r.summerWeek?' · 여름 '+r.summerWeek+'주':''} · FA 영입 ${r.signed}명 · 영입 보류 ${r.skipped}명 · ${loans} · 임대 대기 ${r.waiting}명`:
    c&&!c.hasAcademy?'이 구단은 자체 유스를 운영하지 않습니다.':'실행 기록이 없습니다.';
  const reasons=r?.waitingReasons;
  const waitingText=reasons?[[reasons.closed,'이적시장 종료'],[reasons.noOffer,`출전 약속 ${(r.loanMinutes??1350).toLocaleString('ko-KR')}분 및 계약 조건에 맞는 제안 없음`],[reasons.noOption,'완전이적 옵션을 포함한 제안 없음']]
    .filter(([n])=>n>0).map(([n,label])=>label+' '+n+'명').join(' · '):'';
  el('waiting-reasons').textContent=waitingText;el('waiting-reasons').hidden=!waitingText;
  el('moves').replaceChildren(...(c?.moves||[]).map(t=>{const li=document.createElement('li');li.textContent=t;return li;}));
}
function send(action,value) {
  if(busy)return;
  operation++;busy=true;queuedAction=action;render();
  status(action==='advance'?'주차 진행 중…':action==='run'?'FA 계약과 임대 제안을 처리하고 있습니다…':'커리어 처리 중…');
  dispatch(action,value);
}
async function dispatch(action,value) {
  const request={action,value,revision},session=generation,started=operation;
  if(!remote){worker.postMessage(request);return;}
  const reading=action==='sync'||action==='load';
  const slow=reading?setTimeout(()=>{
    if(session===generation&&started===operation){gameActivity='게임 응답 대기 중';render();}
  },4000):null;
  try {
    const route=action==='auto'?'auto/'+(value?'on':'off'):action;
    const headers={'X-Touchline-Office':'1'};
    if(revision)headers['X-Career-Revision']=revision;
    if(action==='rules')headers['X-Youth-Rules']=JSON.stringify(value);
    const response=await fetch('/game/'+route,{method:'POST',headers,cache:'no-store',signal:reading?AbortSignal.timeout(30000):undefined});
    const result=await response.json();
    if(session!==generation)return;
    if(action==='sync'&&started!==operation){checking=false;return;}
    if(!response.ok)throw new Error(result.message||'Windows 게임 연결을 확인해 주세요.');
    receive({...result,action});
  } catch(error) {
    if(session!==generation)return;
    if(action==='sync'&&started!==operation){checking=false;return;}
    if(error.name==='TimeoutError')receive({ok:false,waiting:true,linked:true,action,message:'게임 응답을 기다리고 있습니다.'});
    else receive({ok:false,offline:true,action,message:'설치된 TOUCHLINE 게임을 열면 자동으로 연결됩니다. '+(reading?'':'게임에서 처리 결과를 확인해 주세요.')});
  } finally {clearTimeout(slow);}
}
function receive(data) {
    const silent=data.action==='sync';
    if(silent){checking=false;if(busy)return;}
    else busy=false;
    const wasWaiting=!!gameActivity||!connected;
    if(data.offline) {
      connected=false;gameActivity='';remaining=0;render();status(data.message,true);return;
    }
    const first=!connected;
    connected=true;linked=!!data.linked;
    gameActivity=data.activity||(data.waiting?'게임 응답 대기 중':'');
    if(data.waiting){remaining=0;render();status(data.message);return;}
    if(data.unchanged){render();if(wasWaiting&&!gameActivity)status('최신 커리어와 연결되었습니다.');return;}
    if(data.revision!==undefined)revision=data.revision;
    unsaved=!!data.unsaved;current=data.career;
    if(data.ok&&(data.action==='rules'||data.action==='import')){draftBase=null;displayedRules=null;}
    if(data.download){
      const url=URL.createObjectURL(data.download),a=document.createElement('a');
      a.href=url;a.download=data.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
    }
    if(!silent&&queuedAction==='advance'&&data.ok&&--remaining>0){send('advance');return;}
    remaining=0;render();
    if(!silent||first||wasWaiting||!data.ok)status(data.message,!data.ok);
}
function sync() {
  if(!busy&&!checking&&!unsaved&&(remote||worker)){checking=true;dispatch('sync');}
}
function start(){
  if(remote){dispatch('load');return;}
  try {worker=new Worker('youth-office-worker.js');}
  catch {busy=false;render();status('Windows 유스 운영실 바로가기 또는 로컬 웹 서버에서 열어 주세요.',true);return;}
  worker.onmessage=({data})=>receive(data);
  worker.onerror=()=>{worker.terminate();remaining=0;busy=false;render();for(const id of ['run','auto','advance','import','export'])el(id).disabled=true;
    status('운영실을 시작하거나 작업을 마치지 못했습니다. 바로가기 또는 로컬 웹 서버에서 커리어를 다시 여세요.',true);};
  dispatch('load');
}
el('source').value=remote?'game':'local';
el('source').onchange=()=>{
  remote=el('source').value==='game';localStorage.setItem('touchline-office-source',el('source').value);
  draftBase=null;displayedRules=null;gameActivity='';
  generation++;worker?.terminate();worker=null;checking=false;linked=false;connected=false;current=null;revision=null;busy=true;queuedAction='load';
  render();start();
};
window.addEventListener('focus',sync);
setInterval(()=>{if(!document.hidden)sync();},2000);
el('run').onclick=()=>send('run');
el('auto').onchange=()=>send('auto',el('auto').checked);
el('advance').onclick=()=>{remaining=Number(el('count').value);send('advance');};
el('stop').onclick=()=>{remaining=1;render();status('현재 주차를 저장한 후 중지합니다.');};
el('reload').onclick=()=>{if(!unsaved||confirm('저장되지 않은 작업을 버리고 최신 커리어를 열까요?')){unsaved=false;location.reload();}};
el('export').onclick=()=>send('export');
el('import').onclick=()=>el('file').click();
el('file').onchange=()=>{const f=el('file').files[0];el('file').value='';if(f&&(!current||confirm('선택한 파일로 현재 자동 저장 커리어를 교체할까요?')))send('import',f);};
window.addEventListener('beforeunload',event=>{if(busy&&queuedAction!=='load'||unsaved){event.preventDefault();event.returnValue='';}});
render();start();
