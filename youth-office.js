'use strict';
const el=id=>document.getElementById(id);
let current=null,busy=true,unsaved=false,remaining=0,queuedAction='load',worker;
const externalOffice=document.documentElement.hasAttribute('data-desktop-link');
let remote=externalOffice&&localStorage.getItem('touchline-office-source')!=='local';
let revision=null,checking=false,linked=false,connected=false,generation=0,operation=0;
function status(text,error=false) {
  el('status').textContent=text;
  el('status').classList.toggle('problem',error);
}
function render() {
  const c=current,ready=c&&!busy&&!unsaved,macroReady=ready&&c.hasAcademy&&!c.pending;
  el('source-field').hidden=!externalOffice;
  el('source').disabled=busy||unsaved;
  el('link-state').textContent=remote?(connected?'Windows 게임과 연동 중':'Windows 게임 연결 대기 중'):linked?'열린 게임과 연동 중':externalOffice?'웹에 저장된 커리어 사용 중':'운영실에서 커리어 사용 중';
  el('club').textContent=c?c.name:'커리어를 열어 주세요';
  el('calendar').textContent=c?`${c.season}시즌 · ${c.week}/${c.total}R${c.summer?' · 여름 '+c.summer+'/4주':''} · 가용 자금 ${c.budget.toLocaleString('ko-KR')}억`:'이 주소에 저장된 커리어를 이어갑니다. 다른 앱이나 브라우저에서는 JSON으로 옮기세요.';
  for(const id of ['free','academy','eligible','away'])el(id).textContent=c?c[id]+'명':'—';
  if(!busy||queuedAction!=='auto')el('auto').checked=!!c?.enabled;
  el('auto').disabled=!macroReady;el('run').disabled=!macroReady;
  el('advance').disabled=!ready||c.pending;el('count').disabled=!ready||c.pending;
  el('stop').hidden=remaining<=1;
  el('reload').disabled=busy;el('import').disabled=busy||unsaved;el('export').disabled=!c||busy;
  el('import').hidden=remote;el('export').hidden=remote;
  const summer=c&&c.week===c.total;
  el('advance').textContent=summer?(c.summer<4?'여름 시장 진행':'새 시즌 개막'):'다음 주 진행';
  el('step-info').textContent=!c?'커리어를 열면 경기와 이적시장을 진행할 수 있습니다.':c.pending?'게임에서 진행 중인 경기를 마친 후 커리어를 다시 여세요.':
    '매회 정규시즌 1주, 여름 시장 1주 또는 새 시즌 개막을 진행하고 자동 저장합니다.';
  const r=c?.result;
  el('result').textContent=r?`${r.season}시즌 ${r.week}R${r.summerWeek?' · 여름 '+r.summerWeek+'주':''} · FA 영입 ${r.signed}명 · 영입 보류 ${r.skipped}명 · 옵션 임대 ${r.loaned}명 · 임대 대기 ${r.waiting}명`:
    c&&!c.hasAcademy?'이 구단은 자체 유스를 운영하지 않습니다.':'실행 기록이 없습니다.';
  const reasons=r?.waitingReasons;
  const waitingText=reasons?[[reasons.closed,'이적시장 종료'],[reasons.noOffer,'1,350분 조건에 맞는 제안 없음'],[reasons.noOption,'완전이적 옵션을 포함한 제안 없음']]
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
  try {
    const route=action==='auto'?'auto/'+(value?'on':'off'):action;
    const headers={'X-Touchline-Office':'1'};
    if(revision)headers['X-Career-Revision']=revision;
    const response=await fetch('/game/'+route,{method:'POST',headers,cache:'no-store'});
    const result=await response.json();
    if(session!==generation)return;
    if(action==='sync'&&started!==operation){checking=false;return;}
    if(!response.ok)throw new Error(result.message||'Windows 게임 연결을 확인해 주세요.');
    receive({...result,action});
  } catch(error) {
    if(session!==generation)return;
    if(action==='sync'&&started!==operation){checking=false;return;}
    receive({ok:false,offline:true,action,message:'설치된 TOUCHLINE 게임을 열면 자동으로 연결됩니다. '+(action==='sync'||action==='load'?'':'게임에서 처리 결과를 확인해 주세요.')});
  }
}
function receive(data) {
    const silent=data.action==='sync';
    if(silent){checking=false;if(busy)return;}
    else busy=false;
    if(data.offline) {
      connected=false;current=null;revision=null;remaining=0;render();status(data.message,true);return;
    }
    const first=!connected;
    connected=true;linked=!!data.linked;
    if(data.unchanged){render();return;}
    if(data.revision!==undefined)revision=data.revision;
    unsaved=!!data.unsaved;current=data.career;
    if(data.download){
      const url=URL.createObjectURL(data.download),a=document.createElement('a');
      a.href=url;a.download=data.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
    }
    if(!silent&&queuedAction==='advance'&&data.ok&&--remaining>0){send('advance');return;}
    remaining=0;render();
    if(!silent||first||!data.ok)status(data.message,!data.ok);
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
