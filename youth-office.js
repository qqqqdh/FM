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
const reportPages={loan:0,option:0},rowsPerPage=25;
let renderedCareer,reportSeason='';
function reportTable(id,rows,columns) {
  const pages=Math.max(1,Math.ceil(rows.length/rowsPerPage)),page=reportPages[id]=Math.min(reportPages[id],pages-1);
  const body=el(id+'-rows');
  body.replaceChildren(...rows.slice(page*rowsPerPage,(page+1)*rowsPerPage).map(row=>{
    const tr=document.createElement('tr');
    for(const value of columns(row)){const td=document.createElement('td');td.textContent=value??'—';tr.append(td);}
    return tr;
  }));
  body.closest('.loan-scroll').hidden=!rows.length;
  el(id+'-pages').hidden=pages<=1;el(id+'-page').textContent=(page+1)+' / '+pages;
  el(id+'-prev').disabled=page===0;el(id+'-next').disabled=page+1>=pages;
}
function reportDate(season,week,summer){
  if(season==null)return '기록 없음';
  return season+'시즌'+(week==null?'':summer?' 여름 '+summer+'주':' '+week+'R');
}
function renderLoanReports(c,force=false) {
  if(!force&&renderedCareer===c)return;
  renderedCareer=c;
  const key=c?.name+' / '+c?.season;
  if(key!==reportSeason){reportPages.loan=reportPages.option=0;reportSeason=key;}
  const rows=c?.seasonLoans||[],prefix=c?c.season+'시즌 ':'';
  el('loan-heading').textContent=prefix+'임대 선수 리그 성적';
  el('option-heading').textContent=prefix+'완전이적 옵션 기록';
  el('loan-count').textContent=rows.length?`우리 구단에서 보낸 임대 선수 ${rows.length}명 · 출전 시간순`:'이번 시즌에 기록된 임대 선수가 없습니다.';
  const minutes=n=>n==null?'—':n.toLocaleString('ko-KR')+'분';
  reportTable('loan',rows,r=>[r.name,r.club,r.stats.matches,r.stats.starts,minutes(r.stats.minutes),minutes(r.promised),
    r.stats.goals,r.stats.assists,r.pos==='GK'?r.stats.cleanSheets:null,r.boughtWeek==null?'임대 중':'완전이적 완료']);
  const options=rows.filter(r=>r.price>0&&(r.signedSeason===c.season||r.boughtWeek!=null));
  options.sort((a,b)=>(b.boughtWeek??-1)-(a.boughtWeek??-1)||(b.boughtSummer??0)-(a.boughtSummer??0)||(b.signedWeek??-1)-(a.signedWeek??-1)||(b.signedSummer??0)-(a.signedSummer??0)||a.name.localeCompare(b.name,'ko'));
  el('option-count').textContent=options.length?`이번 시즌 신규 약정 ${options.filter(r=>r.signedSeason===c.season).length}건 · 완전이적 완료 ${options.filter(r=>r.boughtWeek!=null).length}건`:'이번 시즌에 약정하거나 행사한 완전이적 옵션이 없습니다.';
  reportTable('option',options,r=>[r.name,r.club,r.price.toLocaleString('ko-KR')+'억',reportDate(r.signedSeason,r.signedWeek,r.signedSummer),
    r.boughtWeek==null?'—':reportDate(c.season,r.boughtWeek,r.boughtSummer),r.boughtWeek==null?'옵션 약정':'완전이적 완료']);
}
for(const id of ['loan','option']){
  el(id+'-prev').onclick=()=>{reportPages[id]--;renderLoanReports(current,true);};
  el(id+'-next').onclick=()=>{reportPages[id]++;renderLoanReports(current,true);};
}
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
