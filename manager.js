'use strict';
// Manager controls share the existing game state and save path.
const marketDefaults = {position:'ALL',foot:'ALL',sort:'ovr',stat:'passing',minStat:0,maxPrice:100000,minOvr:0,minAge:15,maxAge:45,maxWage:1000,maxContract:10,minFitness:0,status:'ALL',stat2:'vision',minStat2:0};
const marketFilters = {...marketDefaults};
let compareIds=[], tacticSlot=1, tacticPhase='attack', tacticPlanSlot=0;
let squadView='ability', squadPos='ALL', squadSort='position', squadQuery='', squadAvailable=false, squadSeason='current';
let squadSortAsc=false, squadStatsDetailed=false;
const playerStatLabels = {
  apps: '출전', starts: '선발', minutes: '출전 시간', subIn: '교체 출전', cleanSheets: '클린시트',
  goals: '리그 골', assists: '어시스트', points: '공격포인트', cupGoals: '컵 골',
  shots: '슈팅', onTarget: '유효슈팅', p90: '90분당 골'
};
const appearanceStats = ['apps', 'starts', 'minutes'];
const shootingStats = ['shots', 'onTarget', 'p90'];
const positionStats = {
  GK: { title: '골키퍼', basic: ['cleanSheets', ...appearanceStats], detailed: ['subIn'] },
  DF: { title: '수비수', basic: ['minutes', 'starts', 'apps', 'subIn'], detailed: ['goals', 'assists', 'points', 'cupGoals', ...shootingStats] },
  MF: { title: '미드필더', basic: ['assists', 'goals', 'points', 'cupGoals', ...appearanceStats], detailed: shootingStats },
  FW: { title: '포워드', basic: ['goals', 'assists', 'points', 'cupGoals', ...appearanceStats], detailed: shootingStats }
};
const footNames = {left:'왼발',right:'오른발',both:'양발'};
function playerPosition(p) { G.detail(p); return `<span class="position ${p.pos.toLowerCase()}" title="${G.POSITIONS[p.position]}">${p.position}</span><small> ${footNames[p.foot]}</small>`; }
function playerDetailsUI(p) {
  G.detail(p);
  return `<p class="muted">${G.POSITIONS[p.position]} · ${footNames[p.foot]} · 상위리그 열망 ${p.ambition}/100</p>${G.prospectFactor(p)<1 ? `<p class="field-help">유스 실전 검증: 리그·컵 누적 ${G.seniorMinutes(p).toLocaleString()} / 2,700분 · 시장 가치 ${Math.round(G.prospectFactor(p)*100)}% 반영</p>` : ''}<div class="detail-stats">${Object.entries(G.DETAILS).map(([k,n])=>`<div><span>${n}</span><b>${p.attributes[k]}</b><meter min="0" max="${G.MAX_OVR}" value="${p.attributes[k]}"></meter></div>`).join('')}</div>`;
}
function selectOptions(options, current) { return Object.entries(options).map(([v,n])=>`<option value="${v}" ${String(v)===String(current)?'selected':''}>${n}</option>`).join(''); }
function tacticalPhaseControls(showHelp=false) {
  return Object.entries(G.TACTICAL_PHASES).map(([field,{label,options}])=>{
    const selected=me().tactics[field] ?? 'balanced';
    const labels=Object.fromEntries(Object.entries(options).map(([key,option])=>[key,option.label]));
    return `<label>${label}<select data-phase-order="${field}">${selectOptions(labels,selected)}</select>${showHelp?`<small class="field-help">${options[selected].description}</small>`:''}</label>`;
  }).join('');
}
function marketFiltersUI() {
  const positions=Object.fromEntries(Object.entries(G.POSITIONS).filter(([p])=>marketPos==='ALL'||G.POSITION_GROUPS[marketPos].includes(p)));
  const selects={position:['세부 포지션',{ALL:marketPos==='ALL'?'전체 포지션':marketPos+' 전체',...positions}],foot:['주발',{ALL:'모든 주발',...footNames}],sort:['정렬',{ovr:'오버롤 높은 순',priceAsc:'요구액 낮은 순',priceDesc:'요구액 높은 순',stat:'선택 능력치 높은 순',age:'어린 순',wage:'주급 낮은 순',goals:'리그 득점 순',assists:'리그 도움 순',fitness:'체력 높은 순'}],status:['영입·출전 상태',{ALL:'전체',fit:'출전 가능',free:'자유 계약',transferable:'협상 가능'}],stat:['능력치 1',G.DETAILS],stat2:['능력치 2',G.DETAILS]};
  return '<div class="manager-filters">'+Object.entries(selects).map(([k,[label,opts]])=>`<label>${label}<select data-market-option="${k}">${selectOptions(opts,marketFilters[k])}</select></label>`).join('')+
    [['minAge','최소 나이',45],['maxAge','최대 나이',45],['maxWage','최대 현재 주급 (억)',1000],['maxContract','계약 잔여 기간 (년 이하)',10],['minFitness','최소 체력',100],['maxPrice','최대 요구액 (억)',100000],['minOvr','최소 오버롤',G.MAX_OVR],['minStat','능력치 1 최소',G.MAX_OVR],['minStat2','능력치 2 최소',G.MAX_OVR]].map(([k,label,max])=>`<label>${label}<input type="number" min="0" max="${max}" step="${k==='maxWage'?'0.01':'1'}" data-market-option="${k}" value="${marketFilters[k]}"></label>`).join('')+
    '<button class="secondary" data-manager="clear-filters">필터 초기화</button></div>'+`<div class="scout-tools"><button class="secondary small" data-market-quick="budget">현재 예산 이내</button><button class="secondary small" data-market-quick="youth">23세 이하 유망주</button><button class="secondary small" data-market-quick="free">자유 계약</button><button class="secondary small" data-manager="compare" ${compareIds.length<2?'disabled':''}>선수 비교 (${compareIds.length}/3)</button><span class="muted">도움은 업데이트 이후 기록 · 계약 기간은 현재 시즌 기준</span></div>`;
}
function wageOfferUI(p) {
  const d=G.wageDemand(state,p);
  return `<div class="tip">${d.gap ? `상위리그 열망 ${p.ambition}/100 · ${(d.gap*8).toFixed(1)}점 낮은 리그로 이적 시 주급 ${Math.round(d.premium*100)}% 보상 요구` : d.discount ? `상위리그 이적 선호 · 요구 주급 ${(d.discount*100).toFixed(1)}% 인하` : '선수 개인 계약 · 주급은 매주 구단 자금에서 지출됩니다.'}<br>요구 주급 ${d.salary.toFixed(2)}억 / 현재 ${G.wage(p).toFixed(2)}억</div><label class="field-label" for="bid-salary">선수에게 제안할 주급 (억)</label><input id="bid-salary" name="salary" type="number" min="0" step="0.01" value="${d.salary.toFixed(2)}" required>`;
}
function instructionFields(slot) {
  if (!state.instructions) G.upgradeSave(state);
  return Object.entries(G.INSTRUCTIONS).map(([field,opts])=>`<label>${{movement:'이동 경로',runs:'전진 성향',passing:'개인 패스',pressing:'개인 압박',dribbling:'드리블',shooting:'슈팅 판단',crossing:'크로스',marking:'마킹'}[field]}<select data-instruction="${field}" data-instruction-slot="${slot}">${selectOptions(opts,state.instructions[slot][field])}</select></label>`).join('');
}
function instructionModal(slot) {
  const p=G.player(state,me().lineup[slot]);
  modal(`<span class="eyebrow">INDIVIDUAL INSTRUCTIONS</span><h2>${esc(p.name)} · ${G.SLOTS[me().tactics.formation][slot]}</h2><div class="manager-filters">${instructionFields(slot)}</div>${targetFields(slot)}<p>안으로 좁히기는 중앙 지원과 볼 소유를, 오버랩은 측면 공격을 강화합니다. 적극적인 전진은 공격에 힘을 더하고 수비 복귀 공간을 남깁니다. 패스와 압박도 경기력에 반영됩니다.</p><p class="muted">지시는 전술 자리별로 저장되어 교체 선수에게 이어집니다.</p><button class="primary" data-action="close">완료</button>`);
}

let batchRunning=false, batchStop=false, batchOfficeCheckpoint=null;
function remainingLeagueGames() { return G.remainingLeagueGames(state); }
function batchDialog() {
  if (state.pending || batchRunning) return;
  const remaining=remainingLeagueGames();
  if (!remaining) { previewMatch(); return; }
  const max=Math.min(20,remaining);
  modal(`<span class="eyebrow">ASSISTANT MANAGER</span><h2>연속 경기 진행</h2><label class="field-label" for="batch-count">진행할 리그 경기 수 (1~${max} · 시즌 잔여 ${remaining}경기)</label><input id="batch-count" type="number" min="1" max="${max}" value="${Math.min(3,max)}"><p>매 경기 체력·기량·세부 포지션을 고려해 선발을 자동 선정하고, 경기 중 체력·점수 상황에 따라 교체합니다. 컵 대회도 자동 로테이션으로 진행됩니다. 휴식 주간은 건너뛰며 시즌 종료 시 멈춥니다.</p><p class="muted">도착한 이적 제안은 주간 진행 중 만료될 수 있습니다. 매주 저장하며 중지 버튼으로 다음 주 진행을 멈출 수 있습니다.</p><button class="primary" data-manager="batch-start">자동 진행 시작</button>`);
}
async function runBatch(restOnly = false) {
  if (batchRunning || state.pending) return;
  const max=Math.min(20,remainingLeagueGames()), count=restOnly?1:Number($('#batch-count')?.value);
  if (!restOnly && (!Number.isInteger(count)||count<1||count>max)) return toast(`1~${max}경기를 입력하세요.`);
  batchRunning=true; batchStop=false;
  let completed=0, weeks=0, cups=0, failed=false;
  modal(`<h2>${restOnly?'다음 경기까지 일정을 진행합니다':'수석코치가 경기를 진행합니다'}</h2><p id="batch-progress" role="status">일정 확인 중…</p><div id="batch-results"></div><button class="secondary" data-manager="batch-stop">진행 중지</button>`);
  const results=[];
  try {
    batchOfficeCheckpoint=saveStatus==='자동 저장됨'?officeOverview(state,saveToken):null;
    await new Promise(resolve=>setTimeout(resolve,0));
    while (!batchStop && completed<count && state.week<state.totalWeeks && (!restOnly || !G.nextFixture(state))) {
      const cupStart=state.cupResults.length, weekStart=state.week, m=G.autoWeek(state); if (!m) break;
      weeks+=state.week-weekStart;
      const ownCups=state.cupResults.slice(cupStart).filter(m=>m.h===0 || m.a===0);
      cups+=ownCups.length;
      if (!m.rest) completed++;
      for (const game of [...(!m.rest?[m]:[]),...ownCups]) {
        const competition=game.competition?state.competitions.find(c=>c.id===game.competition).name:'리그';
        results.push(`${m.week+1}주 · ${esc(competition)} · ${esc(state.clubs[game.h].name)} ${game.hg} : ${game.ag} ${esc(state.clubs[game.a].name)}${game.penalties?` (승부차기 ${game.penalties.join(':')})`:''}`);
      }
      render(); $('#batch-progress').textContent=`${restOnly?'휴식 일정 처리 중':`${completed}/${count}경기 완료`} · 컵 ${cups}경기 · ${weeks}주 진행`;
      $('#batch-results').innerHTML=results.map(r=>`<p>${r}</p>`).join('');
      if (!await save()) { failed=true; break; }
      batchOfficeCheckpoint=officeOverview(state,saveToken);
      // Hidden pages throttle timers (up to a minute per tick); a message yield keeps the batch going and still lets the stop button through.
      await new Promise(resolve=>{ if(!document.hidden) return setTimeout(resolve,120); const channel=new MessageChannel(); channel.port1.onmessage=()=>resolve(); channel.port2.postMessage(null); });
    }
  } catch (err) { failed=true; toast('자동 진행 오류: ' + (err.stack || err.message)); }
  finally {
    batchRunning=false;batchOfficeCheckpoint=null;
    const ended=state.week>=state.totalWeeks, leagueEnded=!remainingLeagueGames();
    $('#batch-progress').textContent=`${restOnly?'휴식 일정 처리':`${completed}경기 완료`} · 컵 ${cups}경기 · ${weeks}주 진행${failed?' · 오류로 중단됨':batchStop?' · 중지됨':ended?' · 시즌 종료':leagueEnded?' · 우리 팀 리그 일정 완료':''}`;
    if (ended && !failed) $('#modal h2').textContent=`${state.season} 시즌 일정이 끝났습니다`;
    if (!results.length) $('#batch-results').textContent='이 기간에는 우리 팀 경기가 없었습니다. 다른 리그 일정·회복·주급 정산을 처리했습니다.';
    const stop=$('[data-manager="batch-stop"]');
    if(stop) {
      stop.disabled=false;
      const next=!failed && !batchStop && (restOnly || leagueEnded);
      stop.textContent=next?(ended?'다음 시즌 시작':leagueEnded?'남은 시즌 일정 진행':'다음 경기 준비'):'감독실로 돌아가기';
      stop.dataset.action=next?'advance':'close'; delete stop.dataset.manager;
    }
  }
}

// Presentation uses recorded minute events; sampling never consumes the match RNG.
function liveShape(s, possession, ball, kickoff=false) {
  const m=s.pending.half, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const players=[m.h,m.a].flatMap(cid=>s.clubs[cid].lineup.map((id,slot)=>{
    const advanced=(cid===m.h ? ball.x : 100-ball.x)>=75;
    const phase=cid!==possession ? 'defend' : advanced && !kickoff ? 'finish' : 'attack';
    const role=G.SLOTS[s.clubs[cid].tactics.formation][slot], pos=G.tacticalPosition(s,cid,slot,phase);
    let x=cid===m.h?pos.x:100-pos.x, y=cid===m.h?pos.y:100-pos.y;
    if(kickoff && slot!==0) x=cid===m.h?Math.min(47,x*.52+4):Math.max(53,100-((100-x)*.52+4));
    else if(slot!==0) {x+=(ball.x-50)*.24;y+=(ball.y-50)*.16;}
    else y=50+(ball.y-50)*.13;
    return {id,cid,slot,role,x:clamp(x,4,96),y:clamp(y,6,94)};
  }));
  if(!kickoff) for(const cid of [m.h,m.a].filter(cid=>cid!==possession)) {
    const near=players.filter(p=>p.cid===cid&&p.slot!==0).sort((a,b)=>Math.hypot(a.x-ball.x,a.y-ball.y)-Math.hypot(b.x-ball.x,b.y-ball.y)).slice(0,3);
    const response=G.teamPlan(s,cid).transition;
    const pursuit=response==='counterpress'?1.25:response==='regroup'?.65:1;
    near.forEach((p,i)=>{const press=(.16+s.clubs[cid].tactics.press*.12)*pursuit/(1+i*.7);p.x=clamp(p.x+(ball.x-p.x)*press,4,96);p.y=clamp(p.y+(ball.y-p.y)*press,6,94);});
  }
  return players;
}
function initialLiveFrame(s) {
  const m=s.pending.half, raw=m.lastAction, action=raw&&[m.h,m.a].includes(raw.club)?raw:null, restart=!s.pending.minute||action?.type==='goal';
  const possession=action?.type==='goal'?(action.club===m.h?m.a:m.h):action?.club??m.h;
  const players=liveShape(s,possession,{x:50,y:50},restart);
  const carrier=players.find(p=>p.id===action?.receiver)||players.find(p=>p.id===action?.player)||players.find(p=>p.cid===possession&&p.role==='CM')||players[9];
  return {players,ball:restart?{x:50,y:50}:{x:carrier.x+.7,y:carrier.y+2},possession,carrier:restart?null:carrier.id,score:[m.hg,m.ag],shots:m.shots.slice(),onTarget:(m.onTarget||[0,0]).slice(),xg:[m.homeXg,m.awayXg],goals:[],kind:restart?'kickoff':'control'};
}
function liveMoment(s) {
  const m=s.pending.half;
  return {score:[m.hg,m.ag],shots:m.shots.slice(),onTarget:(m.onTarget||[0,0]).slice(),xg:[m.homeXg,m.awayXg],stats:Object.fromEntries(Object.entries(m.playerStats||{}).map(([id,p])=>[id,{shots:p.shots,onTarget:p.onTarget,goals:p.goals}]))};
}
function buildLiveScene(s, previous, before) {
  const m=s.pending.half, minute=s.pending.minute, action=[m.h,m.a].includes(m.lastAction?.club)?m.lastAction:null, segments=[];
  let players=previous.players.map(p=>({...p})), ball={...previous.ball}, possession=previous.possession, carrier=previous.carrier;
  const lineup=liveShape(s,action?.club??m.h,ball);
  // Slot continuity also covers automatic substitutions without leaving an old player's dot behind.
  players=lineup.map(p=>{const old=previous.players.find(q=>q.cid===p.cid&&q.slot===p.slot);return {...p,x:old?.x??p.x,y:old?.y??p.y};});
  const find=id=>players.find(p=>p.id===id);
  const nearest=cid=>players.filter(p=>p.cid===cid&&p.slot!==0).sort((a,b)=>Math.hypot(a.x-ball.x,a.y-ball.y)-Math.hypot(b.x-ball.x,b.y-ball.y))[0];
  function add(kind,cid,target,actor=null,toPlayer=null,outcome=null) {
    const from={...ball}, start=players.map(p=>({...p})), distance=Math.hypot(target.x-from.x,target.y-from.y);
    let end=liveShape(s,cid,target,kind==='restart').map(p=>{
      const old=find(p.id)||p, dx=p.x-old.x,dy=p.y-old.y,d=Math.hypot(dx,dy),limit=kind==='restart'?100:p.slot===0?3:14;
      return {...p,x:old.x+dx*Math.min(1,limit/(d||1)),y:old.y+dy*Math.min(1,limit/(d||1))};
    });
    if(kind==='shot'&&outcome==='save'){const keeper=end.find(p=>p.cid!==cid&&p.slot===0);if(keeper){keeper.x=target.x-.7;keeper.y=target.y-2;}}
    const receiver=end.find(p=>p.id===toPlayer);
    if(receiver){const old=find(receiver.id),dx=target.x-.7-old.x,dy=target.y-2-old.y,d=Math.hypot(dx,dy),limit=kind==='carry'?10:14;receiver.x=old.x+dx*Math.min(1,limit/(d||1));receiver.y=old.y+dy*Math.min(1,limit/(d||1));target={x:receiver.x+.7,y:receiver.y+2};}
    const weight=kind==='restart'?1.5:kind==='celebrate'?1:kind==='shot'?.65:Math.max(.55,distance/28);
    segments.push({kind,cid,actor,toPlayer,outcome,from,to:{...target},start,end,weight});
    players=end;ball={...target};possession=cid;carrier=toPlayer;
  }
  function connect(id,cid) {
    const target=find(id);if(!target)return;
    if(possession!==cid){const winner=nearest(cid);add('turnover',cid,{x:winner.x+.7,y:winner.y+2},winner.id,winner.id);}
    let from=find(carrier)||nearest(cid);
    if(carrier!==from.id)add('control',cid,{x:from.x+.7,y:from.y+2},from.id,from.id);
    for(let hop=0;hop<2&&Math.hypot(from.x-target.x,from.y-target.y)>36;hop++){
      const remaining=Math.hypot(from.x-target.x,from.y-target.y);
      const next=players.filter(p=>p.cid===cid&&p.id!==from.id&&p.id!==id&&p.slot!==0&&Math.hypot(p.x-target.x,p.y-target.y)<remaining-6).sort((a,b)=>Math.abs(Math.hypot(a.x-from.x,a.y-from.y)-22)-Math.abs(Math.hypot(b.x-from.x,b.y-from.y)-22))[0];
      if(!next)break;add('pass',cid,{x:next.x+.7,y:next.y+2},from.id,next.id);from=find(next.id);
    }
    if(from.id!==id){const q=find(id);add('pass',cid,{x:q.x+.7,y:q.y+2},from.id,id);}
  }
  const attempts=[];
  for(const cid of [m.h,m.a])for(const id of s.clubs[cid].lineup){
    const now=m.playerStats?.[id],old=before.stats[id]||{shots:0,onTarget:0,goals:0};if(!now)continue;
    const shots=Math.max(0,now.shots-old.shots),onTarget=Math.max(0,now.onTarget-old.onTarget),goals=Math.max(0,now.goals-old.goals);
    for(let i=0;i<shots;i++)attempts.push({cid,id,outcome:i<goals?'goal':i<onTarget?'save':'miss'});
  }
  if(!attempts.length&&['goal','shot'].includes(action?.type)&&find(action.player)?.cid===action.club){
    const cid=action.club,side=cid===m.h?0:1;
    attempts.push({cid,id:action.player,outcome:[m.hg,m.ag][side]>before.score[side]?'goal':(m.onTarget?.[side]||0)>before.onTarget[side]?'save':'miss'});
  }
  for(const shot of attempts) {
    if(!find(shot.id))continue;
    const event=shot.outcome==='goal'&&m.events.find(e=>e.minute===minute&&e.player===shot.id),assist=find(event?.assist);
    if(assist&&assist.cid===shot.cid&&assist.id!==shot.id){
      connect(assist.id,shot.cid);const target=find(shot.id);
      add('pass',shot.cid,{x:target.x+.7,y:target.y+2},assist.id,shot.id);
    }else connect(shot.id,shot.cid);
    const shooter=find(shot.id),dir=shot.cid===m.h?1:-1;
    const anchor=G.tacticalPosition(s,shot.cid,shooter.slot,'finish'),shotX=dir>0?anchor.x:100-anchor.x;
    for(let run=0;run<4&&Math.abs(find(shot.id).x-shotX)>10;run++){
      const runner=find(shot.id);add('carry',shot.cid,{x:shotX+.7,y:runner.y+2},shot.id,shot.id);
    }
    add('carry',shot.cid,{x:Math.max(8,Math.min(92,shooter.x+dir*5))+.7,y:shooter.y+2},shot.id,shot.id);
    const keeper=players.find(p=>p.cid!==shot.cid&&p.slot===0);
    const target=shot.outcome==='goal'?{x:dir>0?98:2,y:48+(shot.id%5)}:shot.outcome==='save'?{x:keeper.x+.7,y:keeper.y+2}:{x:dir>0?99:1,y:shot.id%2?32:68};
    add('shot',shot.cid,target,shot.id,null,shot.outcome);
    if(shot.outcome==='goal'){add('celebrate',shot.cid,target,shot.id);add('restart',keeper.cid,{x:50,y:50});}
    else {const q=players.find(p=>p.id===keeper.id);add(shot.outcome==='save'?'keeper':'goalKick',keeper.cid,{x:q.x+.7,y:q.y+2},keeper.id,keeper.id);}
  }
  if(!attempts.length) {
    const cid=action?.club??possession??m.h,candidate=find(action?.player),actor=candidate?.cid===cid?candidate:nearest(cid);
    connect(actor.id,cid);
    const receiver=find(action?.receiver);
    if(action?.type==='pass'&&receiver&&receiver.cid===cid&&receiver.id!==actor.id)connect(receiver.id,cid);
    const holder=find(carrier)||actor,dir=cid===m.h?1:-1;
    add(action?.type==='carry'?'carry':'control',cid,{x:Math.max(7,Math.min(93,holder.x+dir*(action?.type==='carry'?7:2)))+.7,y:Math.max(7,Math.min(93,holder.y+(minute+holder.id)%5-2))+1},holder.id,holder.id);
  }
  const total=segments.reduce((sum,p)=>sum+p.weight,0);let time=0;
  for(const p of segments){p.begin=time;p.endTime=time+=p.weight/total;}
  return {minute,segments,before,after:{score:[m.hg,m.ag],shots:m.shots.slice(),onTarget:(m.onTarget||[0,0]).slice(),xg:[m.homeXg,m.awayXg]}};
}
function sampleLiveScene(scene,progress) {
  const p=Math.max(0,Math.min(1,progress)),part=scene.segments.find(q=>p<q.endTime)||scene.segments.at(-1),t=Math.max(0,Math.min(1,(p-part.begin)/(part.endTime-part.begin))),ease=t*t*(3-2*t);
  const players=part.end.map((q,i)=>({...q,x:part.start[i].x+(q.x-part.start[i].x)*ease,y:part.start[i].y+(q.y-part.start[i].y)*ease,moving:Math.hypot(q.x-part.start[i].x,q.y-part.start[i].y)>.3}));
  let ball={x:part.from.x+(part.to.x-part.from.x)*t,y:part.from.y+(part.to.y-part.from.y)*t,height:['pass','shot'].includes(part.kind)?Math.sin(Math.PI*t)*Math.min(7,Math.hypot(part.to.x-part.from.x,part.to.y-part.from.y)*.1):0};
  if(part.kind==='carry'&&part.toPlayer){const q=players.find(q=>q.id===part.toPlayer);ball={x:q.x+.7,y:q.y+2,height:0};}
  const completed=scene.segments.filter(q=>q.kind==='shot'&&p>=q.endTime-1e-9),goals=completed.filter(q=>q.outcome==='goal');
  const score=scene.before.score.slice(),shots=scene.before.shots.slice(),onTarget=scene.before.onTarget.slice();
  for(const shot of completed){const side=shot.cid===scene.segments[0].start[0].cid?0:1;shots[side]++;if(shot.outcome!=='miss')onTarget[side]++;if(shot.outcome==='goal')score[side]++;}
  if(p===1){score.splice(0,2,...scene.after.score);shots.splice(0,2,...scene.after.shots);onTarget.splice(0,2,...scene.after.onTarget);}
  const count=scene.segments.filter(q=>q.kind==='shot').length,portion=count?completed.length/count:p;
  return {players,ball,possession:part.cid,carrier:['control','carry','keeper'].includes(part.kind)?part.toPlayer:null,score,shots,onTarget,xg:scene.before.xg.map((v,i)=>v+(scene.after.xg[i]-v)*portion),goals,kind:part.kind,actor:part.actor,receiver:part.toPlayer,outcome:part.outcome,trail:['pass','shot'].includes(part.kind)?{from:part.from,to:part.to,opacity:1-t*.55}:null};
}
function livePitchLines() {
  return '<svg class="live-field" viewBox="0 0 105 68" preserveAspectRatio="none" aria-hidden="true"><rect x="3" y="3" width="99" height="62"/><path d="M52.5 3V65M3 14H19.5V54H3M102 14H85.5V54H102M3 25H8.5V43H3M102 25H96.5V43H102"/><circle cx="52.5" cy="34" r="9.15"/><circle class="spot" cx="52.5" cy="34" r=".4"/><circle class="spot" cx="14" cy="34" r=".3"/><circle class="spot" cx="91" cy="34" r=".3"/><path d="M19.5 26.8A9.15 9.15 0 0 1 19.5 41.2M85.5 26.8A9.15 9.15 0 0 0 85.5 41.2"/><path class="net" d="M3 30.34H.8V37.66H3M102 30.34H104.2V37.66H102"/></svg><svg class="live-trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path id="live-trail-path"/></svg>';
}
let liveRunning=false, liveTimer=null, liveLast=0, liveFraction=1, liveSpeed=1, liveSlot=0, liveSequence=null, liveFrame=null, liveNodes=new Map(), livePaintKey='';
function pauseLive() { liveRunning=false; if(liveTimer!==null) { cancelAnimationFrame(liveTimer); liveTimer=null; } }
function openLive(autoplay = false) {
  if (!state.pending) return;
  pauseLive(); liveFraction=1; liveSequence=null; livePaintKey=""; G.upgradeSave(state); liveFrame=initialLiveFrame(state);
  const m=state.pending.half;
  modal(`<div class="live-heading"><span class="eyebrow">2D TACTICAL MATCH · 감독 관전</span><div class="match-scoreboard"><div class="live-team" data-live-side="${m.h}">${badge(m.h)}<div><small>HOME</small><strong>${esc(state.clubs[m.h].name)}</strong></div></div><div class="live-scorebox"><span class="broadcast-label">MATCHDAY LIVE</span><h2 id="live-score"></h2><span id="live-state"></span></div><div class="live-team away" data-live-side="${m.a}"><div><small>AWAY</small><strong>${esc(state.clubs[m.a].name)}</strong></div>${badge(m.a)}</div></div><div class="live-toolbar"><b id="live-minute"></b><button class="primary" data-manager="live-toggle">재생</button><button class="secondary" data-manager="live-step">장면 넘기기</button><label>배속 <select id="live-speed">${selectOptions({1:'1× · 전후반 각각 5분',3:'3×',10:'10×'},liveSpeed)}</select></label><button class="secondary" data-manager="live-finish">남은 경기 자동 진행</button></div></div><div class="live-layout"><section><div class="live-pitch" id="live-pitch">${livePitchLines()}${initialLiveFrame(state).players.map(q=>`<button class="live-player ${q.cid===0?'own':'opponent'}" data-live-player="${q.slot}" data-live-club="${q.cid}" data-player-dot="${q.id}" title="${esc(G.player(state,q.id).name)}"><b>${q.slot+1}</b><small>${esc(G.player(state,q.id).name)}</small></button>`).join('')}<span class="live-ball" aria-hidden="true"></span><div class="live-goal-banner" id="live-goal-banner" hidden aria-hidden="true"><strong>GOAL</strong><span id="live-goal-name"></span></div></div><div class="live-legend"><span class="${m.h===0?'own':'opponent'}">${esc(state.clubs[m.h].name)} →</span><span>선수를 선택해 개인 지시</span><span class="${m.a===0?'own':'opponent'}">← ${esc(state.clubs[m.a].name)}</span></div><div class="live-progress"><i id="live-progress"></i></div><p id="live-action" role="status"></p><div id="live-summary"></div><div id="live-events" aria-live="polite"></div></section><aside class="live-instructions"><h3>경기 중 팀 지시</h3><div class="manager-filters">${[['mentality','성향',{'-1':'수비',0:'균형',1:'공격'}],['press','압박',{0:'낮게',1:'보통',2:'높게'}],['tempo','템포',{0:'느리게',1:'보통',2:'빠르게'}],['passing','패스',{0:'짧게',1:'혼합',2:'다이렉트'}],['line','수비 라인',{'-1':'낮게',0:'보통',1:'높게'}]].map(([k,n,o])=>`<label>${n}<select data-live-tactic="${k}">${selectOptions(o,me().tactics[k])}</select></label>`).join('')}</div><h3>선수별 움직임</h3><select id="live-slot">${me().lineup.map((id,i)=>`<option value="${i}" ${i===liveSlot?'selected':''}>${G.SLOTS[me().tactics.formation][i]} · ${esc(G.player(state,id).name)}</option>`).join('')}</select><div id="live-personal" class="manager-filters">${instructionFields(liveSlot)}${targetFields(liveSlot)}</div><h3>선수 교체 <small id="live-sub-count">${state.pending.substitutions}/5</small></h3><label>OUT<select id="live-out">${me().lineup.map(id=>`<option value="${id}">${esc(G.player(state,id).name)}</option>`).join('')}</select></label><label>IN<select id="live-in">${G.roster(state).filter(p=>G.available(p)&&!me().lineup.includes(p.id)&&!state.pending.removed.includes(p.id)).map(p=>`<option value="${p.id}">${esc(p.name)} · ${p.position} · ${p.fitness}%</option>`).join('')}</select></label><button class="secondary" data-manager="live-sub" ${state.pending.substitutions>=5?'disabled':''}>교체 지시</button><p class="muted">지시 변경은 이후 경기 계산에 반영됩니다. 창을 닫거나 다른 탭으로 이동하면 일시정지합니다.</p></aside></div>`, 'live-modal');
  $('#modal .live-instructions .manager-filters').insertAdjacentHTML('beforeend',tacticalPhaseControls());
  liveNodes=new Map([...document.querySelectorAll('#live-pitch .live-player')].map(el=>[el.dataset.liveClub+':'+el.dataset.livePlayer,el]));
  paintLive();
  if (autoplay && state.pending.minute !== 45) toggleLive();
}
function paintLive() {
  if (!state.pending || !$('#live-minute')) return;
  const m=state.pending.half, minute=state.pending.minute;
  if(liveSequence?.minute!==minute){liveSequence=null;liveFraction=1;}
  const frame=liveSequence?sampleLiveScene(liveSequence,liveFraction):initialLiveFrame(state);
  liveFrame=frame;
  const clock=Math.max(0,Math.min(90,liveSequence?minute-1+liveFraction:minute)),seconds=Math.floor(clock*60+1e-6);
  const half=minute===45&&liveFraction>=1,finished=minute===90&&liveFraction>=1;
  const text=(selector,value)=>{const el=$(selector);if(el&&el.textContent!==value)el.textContent=value;};
  text('#live-score',frame.score.join(' : '));
  text('#live-minute',String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'));
  text('#live-state',finished?'FULL TIME':half?'HALF TIME':(clock<45?'전반':'후반')+' · '+(liveRunning?'LIVE':'일시정지'));
  text('[data-manager="live-toggle"]',liveRunning?'일시정지':half?'후반전 시작':finished?'결과 보기':'재생');
  if($('#live-progress'))$('#live-progress').style.width=(clock/90*100)+'%';
  frame.players.forEach(q=>{
    const el=liveNodes.get(q.cid+':'+q.slot);if(!el)return;
    if(el.dataset.playerDot!==String(q.id)){
      el.dataset.playerDot=q.id;el.querySelector('small').textContent=G.player(state,q.id)?.name||'';
    }
    el.title=(G.player(state,q.id)?.name||'')+' · '+q.role;
    el.setAttribute('aria-label',el.title);if(q.cid===0)el.setAttribute('aria-pressed',String(q.slot===liveSlot));
    el.style.left=q.x+'%';el.style.top=q.y+'%';
    el.classList.toggle('keeper',q.slot===0);el.classList.toggle('moving',!!q.moving&&liveRunning);
    el.classList.toggle('has-ball',frame.carrier===q.id);el.classList.toggle('selected',q.cid===0&&q.slot===liveSlot);
  });
  const ball=$('#live-pitch .live-ball');
  ball.style.left=frame.ball.x+'%';ball.style.top=frame.ball.y+'%';
  ball.style.transform='translate(-50%,-50%) translateY('+(-frame.ball.height*1.3)+'px) scale('+(1+frame.ball.height*.05)+')';
  const trail=$('#live-trail-path');
  if(trail){trail.style.opacity=frame.trail?frame.trail.opacity:0;if(frame.trail)trail.setAttribute('d','M'+frame.trail.from.x+' '+frame.trail.from.y+' L'+frame.trail.to.x+' '+frame.trail.to.y);}
  const goal=frame.kind==='celebrate'&&frame.goals.length>0;
  if($('#live-goal-banner'))$('#live-goal-banner').hidden=!goal;
  text('#live-goal-name',goal?(G.player(state,frame.actor)?.name||''):'');
  const labels={kickoff:'킥오프',control:'볼 컨트롤',pass:'패스 연결',carry:'드리블 전진',turnover:'공수 전환',shot:'슈팅',celebrate:'득점',restart:'센터서클에서 재시작',keeper:'골키퍼 선방',goalKick:'골킥'};
  const actor=G.player(state,frame.actor),receiver=G.player(state,frame.receiver);
  text('#live-action',(actor?actor.name+(frame.kind==='pass'&&receiver?' → '+receiver.name:'')+' · ':'')+(labels[frame.kind]||'경기 진행'));
  document.querySelectorAll('[data-live-side]').forEach(el=>el.classList.toggle('in-possession',Number(el.dataset.liveSide)===frame.possession));
  const slotSelect=$('#live-slot'),lineupKey=me().lineup.join(',')+':'+state.pending.removed.join(',')+':'+me().tactics.formation;
  if(slotSelect.dataset.lineup!==lineupKey){
    slotSelect.dataset.lineup=lineupKey;
    const fill=(selector,rows)=>{const el=$(selector),value=el.value;el.replaceChildren(...rows.map(([id,label])=>new Option(label,id)));if(rows.some(([id])=>String(id)===value))el.value=value;};
    fill('#live-slot',me().lineup.map((id,i)=>[i,G.SLOTS[me().tactics.formation][i]+' · '+G.player(state,id).name]));
    fill('#live-out',me().lineup.map(id=>[id,G.player(state,id).name]));
    fill('#live-in',G.roster(state).filter(p=>G.available(p)&&!me().lineup.includes(p.id)&&!state.pending.removed.includes(p.id)).map(p=>[p.id,p.name+' · '+p.position+' · '+p.fitness+'%']));
  }
  const key=minute+':'+frame.score.join('-')+':'+frame.shots.join('-')+':'+state.pending.substitutions;
  if(key!==livePaintKey){
    livePaintKey=key;
    $('#live-summary').innerHTML='<div><small>점유율</small><b>'+m.possession+' <em>:</em> '+(100-m.possession)+'<small>%</small></b></div><div><small>슈팅 / 유효슈팅</small><b>'+frame.shots[0]+' / '+frame.onTarget[0]+' <em>:</em> '+frame.shots[1]+' / '+frame.onTarget[1]+'</b></div><div><small>기대 득점 · xG</small><b>'+frame.xg[0].toFixed(2)+' <em>:</em> '+frame.xg[1].toFixed(2)+'</b></div>';
    const revealed=new Map();frame.goals.forEach(q=>{const k=q.cid+':'+q.actor;revealed.set(k,(revealed.get(k)||0)+1);});
    const events=m.events.filter(e=>{if(e.minute<minute||!liveSequence||liveFraction>=1)return true;const k=e.club+':'+e.player,n=revealed.get(k)||0;if(n){revealed.set(k,n-1);return true;}return false;});
    $('#live-events').innerHTML=events.slice(-4).reverse().map(e=>'<p><b>'+e.minute+'′</b><span>'+esc(e.name)+(e.assistName?' <small>도움 '+esc(e.assistName)+'</small>':'')+'</span><small>'+esc(e.text)+'</small></p>').join('')||'<p class="muted">양 팀이 패스와 움직임으로 기회를 만들고 있습니다.</p>';
    text('#live-sub-count',state.pending.substitutions+'/5');
  }
}
function beginLiveMinute() {
  if(!state.pending||state.pending.minute>=90)return false;
  const previous=liveFrame||initialLiveFrame(state),before=liveMoment(state);
  G.advanceMinute(state);liveSequence=buildLiveScene(state,previous,before);liveFraction=0;
  if(state.pending.minute%5===0)save();
  return true;
}
function completeLive() {
  if(!state.pending)return;
  pauseLive();liveSequence=null;const m=G.playWeek(state);save();render();matchReport(m);
}
function stepLive() {
  if (!state.pending) return;
  if(!liveSequence||liveSequence.minute!==state.pending.minute||liveFraction>=1)beginLiveMinute();
  liveFraction=1;paintLive();
  if(state.pending.minute===90)completeLive();
}
function toggleLive() {
  if(liveRunning){pauseLive();save();paintLive();return;}
  if(!state.pending)return;
  if(state.pending.minute>=90&&liveFraction>=1){completeLive();return;}
  if(!liveSequence||liveSequence.minute!==state.pending.minute||liveFraction>=1)beginLiveMinute();
  liveRunning=true;liveLast=performance.now();
  const tick=now=>{
    if(!liveRunning)return;
    if(!state.pending||!$('#modal').open||!$('#live-minute')){pauseLive();return;}
    let progress=liveFraction+Math.min(.2,Math.max(0,(now-liveLast)/1000))*.15*liveSpeed;liveLast=now;
    while(progress>=1){
      liveFraction=1;paintLive();progress-=1;
      if(state.pending.minute===90){completeLive();return;}
      if(state.pending.minute===45){pauseLive();save();paintLive();return;}
      if(!beginLiveMinute()){pauseLive();return;}
    }
    liveFraction=progress;paintLive();liveTimer=requestAnimationFrame(tick);
  };
  paintLive();liveTimer=requestAnimationFrame(tick);
}
document.addEventListener('click', async e=>{
  const b=e.target.closest('button'); if(!b || b.disabled) return;
  if(b.dataset.action==='batch') batchDialog();
  if(b.dataset.instructions!==undefined) instructionModal(Number(b.dataset.instructions));
  if(b.dataset.salaryCounter) $('#bid-salary').value=b.dataset.salaryCounter;
  if(b.dataset.livePlayer!==undefined && b.dataset.liveClub==='0') { liveSlot=Number(b.dataset.livePlayer); $('#live-slot').value=liveSlot; $('#live-personal').innerHTML=instructionFields(liveSlot)+targetFields(liveSlot); paintLive(); }
  if(b.dataset.manager==='clear-filters') {Object.assign(marketFilters,marketDefaults);marketPos='ALL';marketQuery='';marketLeague='ALL';watchOnly=false;render();}
  if(b.dataset.manager==='batch-start') await runBatch();
  if(b.dataset.manager==='batch-stop') {batchStop=true;b.disabled=true;b.textContent='현재 주 저장 후 중지…';}
  if(b.dataset.manager==='live-toggle') toggleLive();
  if(b.dataset.manager==='live-step') {pauseLive();stepLive();save();}
  if(b.dataset.manager==='live-finish') completeLive();
  if(b.dataset.manager==='live-sub') {pauseLive();const r=G.substitute(state,Number($('#live-out').value),Number($('#live-in').value));if(r.ok){save();render();openLive();}toast(r.message);}
});
document.addEventListener('change', e=>{
  const el=e.target;
  if(el.dataset.marketOption) {const k=el.dataset.marketOption;marketFilters[k]=typeof marketDefaults[k]==='number'?Math.max(0,Number(el.value)||0):el.value;marketLimit=40;render();}
  if(el.dataset.instruction) {G.setInstruction(state,Number(el.dataset.instructionSlot),el.dataset.instruction,el.value);save();render();paintLive();}
  if(el.dataset.liveTactic) {G.setTactics(state,el.dataset.liveTactic,Number(el.value));save();render();paintLive();}
  if(el.dataset.phaseOrder) {G.setTactics(state,el.dataset.phaseOrder,el.value);save();render();paintLive();}
  if(el.id==='live-speed') liveSpeed=Number(el.value);
  if(el.id==='live-slot') {liveSlot=Number(el.value);$('#live-personal').innerHTML=instructionFields(liveSlot)+targetFields(liveSlot);paintLive();}
});
document.addEventListener('click', e=>{if(batchRunning && e.target.closest('[data-action="close"]')){e.stopImmediatePropagation();batchStop=true;}},true);
document.addEventListener('visibilitychange',()=>{if(document.hidden && liveRunning){pauseLive();save();paintLive();}});
document.querySelector('#modal').addEventListener('close',()=>{if(liveRunning){pauseLive();save();}if(batchRunning)batchStop=true;});
document.querySelector('#modal').addEventListener('cancel',e=>{if(batchRunning){e.preventDefault();batchStop=true;}});

// Tactical targets use the same coordinates as the match model: own goal on the left.
function targetFields(slot) {
  return '<details class="target-fields" open><summary>정확한 이동 위치 (5~95 · 공격 방향 →)</summary><div class="manager-filters">'+['attack','defend'].map(phase=>{
    const pos=G.tacticalPosition(state,0,slot,phase);
    return ['x','y'].map(axis=>`<label>${phase==='attack'?'공 소유':'수비'} · ${axis==='x'?'전진 위치':'측면 위치'}<input type="number" min="5" max="95" value="${Math.round(pos[axis])}" data-target-slot="${slot}" data-target-phase="${phase}" data-target-axis="${axis}"></label>`).join('');
  }).join('')+'</div></details>';
}
function tacticWorkshop() {
  const plan=state.tacticPlans?.[tacticPlanSlot];
  const pattern=me().tactics.attackPattern ?? 'balanced';
  const showLanes=tacticPhase==='attack' && (pattern==='halfSpace' || pattern==='underlap');
  return `<section class="panel tactic-workshop"><div class="panel-head"><h2>움직임 설계</h2><span>공격 방향 →</span></div><div class="scout-tools"><label>선수 <select id="tactic-slot">${me().lineup.map((id,i)=>`<option value="${i}" ${i===tacticSlot?'selected':''}>${i+1}. ${esc(G.player(state,id).name)} · ${G.SLOTS[me().tactics.formation][i]}</option>`).join('')}</select></label><button class="${tacticPhase==='attack'?'primary':'secondary'} small" data-target-view="attack">공 소유 시</button><button class="${tacticPhase==='finish'?'primary':'secondary'} small" data-target-view="finish">마무리 시</button><button class="${tacticPhase==='defend'?'primary':'secondary'} small" data-target-view="defend">수비 시</button><button class="secondary small" data-instructions="${tacticSlot}">선수 플레이 지시</button><button class="secondary small" data-reset-target="${tacticSlot}">선택 선수 위치 초기화</button></div>
  <div class="manager-filters tactic-phases">${tacticalPhaseControls(true)}</div>
  <div class="tactic-workspace"><div><p class="field-help">${tacticPhase==='finish'?'마무리 위치는 전개와 마무리 지시로 계산합니다.':'선수를 선택한 뒤 피치의 원하는 지점을 누르세요.'} 선은 수비 위치에서 공격 위치로 이어집니다. 위쪽은 왼쪽 측면입니다.</p><div id="tactic-map" class="live-pitch tactic-map"><div class="live-center"></div><div class="live-box left"></div><div class="live-box right"></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${showLanes ? '<g fill="#e1ff82" opacity=".16"><rect y="24" width="100" height="14"/><rect y="62" width="100" height="14"/></g>' : ''}${me().lineup.map((id,i)=>{const a=G.tacticalPosition(state,0,i,tacticPhase==='finish'?'finish':'attack'),d=G.tacticalPosition(state,0,i,'defend');return `<line x1="${d.x}" y1="${d.y}" x2="${a.x}" y2="${a.y}" class="${i===tacticSlot?'selected':''}"/><circle cx="${tacticPhase==='defend'?a.x:d.x}" cy="${tacticPhase==='defend'?a.y:d.y}" r="1.2"/>`;}).join('')}</svg>${me().lineup.map((id,i)=>{const pos=G.tacticalPosition(state,0,i,tacticPhase);return `<button class="live-player ${i===tacticSlot?'selected':''}" data-target-player="${i}" style="left:${pos.x}%;top:${pos.y}%" aria-label="${esc(G.player(state,id).name)} 위치 편집"><b>${i+1}</b><small>${esc(G.player(state,id).name)}</small></button>`;}).join('')}</div></div><div><h3>${esc(G.player(state,me().lineup[tacticSlot]).name)}</h3><div class="manager-filters">${instructionFields(tacticSlot)}</div>${targetFields(tacticSlot)}<p class="field-help">높은 공격 위치는 공격 지원과 수비 복귀 부담을 함께 늘립니다. 밀착 수비·돌파·슈팅 빈도는 선수 능력과 함께 계산됩니다.</p></div></div>
  <div class="scout-tools"><label>전술 보관함 <select id="tactic-plan-slot">${selectOptions(Object.fromEntries([0,1,2].map(i=>[i,state.tacticPlans?.[i]?.name||'빈 전술 '+(i+1)])),tacticPlanSlot)}</select></label><label>이름 <input id="tactic-plan-name" maxlength="40" value="${esc(plan?.name||'')}"></label><button class="secondary small" data-tactic-plan="save" ${state.pending?'disabled':''}>현재 전술 저장</button><button class="secondary small" data-tactic-plan="load" ${!plan||state.pending?'disabled':''}>불러오기</button><span class="muted">팀 전술·개인 지시·이동 위치를 보관합니다. 불러올 때 선발을 자동 선정합니다.</span></div></section>`;
}
function playerStatsForSeason(p, season = 'current') {
  const current = season === 'current';
  const history = current ? undefined : p.history?.find(row => String(row.season) === String(season));
  const totals = current ? p : history || {};
  const stats = current ? p.leagueStats || {} : totals;
  const apps = totals.appearances || 0, starts = stats.starts || 0;
  const leagueGoals = totals.goals || 0, cupGoals = totals.cupGoals || 0, assists = stats.assists || 0;
  return {
    season: current ? state.season : history?.season ?? season, apps, starts,
    subIn: history?.subIn || Math.max(0, apps - starts),
    leagueGoals, cupGoals, totalGoals: leagueGoals + cupGoals, assists, points: leagueGoals + assists,
    minutes: stats.minutes || 0, shots: stats.shots || 0, onTarget: stats.onTarget || 0,
    cleanSheets: p.pos === 'GK' ? stats.cleanSheets || 0 : 0
  };
}
function squadPlayers() {
  const ps = G.roster(state).filter(p => (squadPos === 'ALL' || p.pos === squadPos) && (!squadAvailable || G.available(p)) && p.name.toLowerCase().includes(squadQuery.toLowerCase()));
  const score = p => {
    if (squadView === 'stats') {
      const st = playerStatsForSeason(p, squadSeason);
      const key = squadSort === 'role' ? positionStats[p.pos]?.basic[0] : squadSort;
      if (key === 'goals') return st.leagueGoals;
      if (key === 'p90') return st.minutes ? st.leagueGoals * 90 / st.minutes : -1;
      if (Object.hasOwn(st, key)) return st[key];
      return G.ovr(p);
    }
    return squadSort === 'goals' ? p.goals : squadSort === 'assists' ? p.leagueStats?.assists || 0 : squadSort === 'minutes' ? p.leagueStats?.minutes || 0 : squadSort === 'fitness' ? p.fitness : squadSort === 'wage' ? G.wage(p) : G.ovr(p);
  };
  return ps.sort((a, b) => squadSort === 'position' ? ['GK', 'DF', 'MF', 'FW'].indexOf(a.pos) - ['GK', 'DF', 'MF', 'FW'].indexOf(b.pos) || G.ovr(b) - G.ovr(a) : (score(b) - score(a)) * (squadView === 'stats' && squadSortAsc ? -1 : 1) || a.id - b.id);
}
function squadScreen() {
  const roster = G.roster(state);
  const avgAge = (roster.reduce((a, p) => a + p.age, 0) / Math.max(1, roster.length)).toFixed(1);
  const bestOvr = Math.round(me().lineup.reduce((a, id) => a + G.ovr(G.player(state, id)), 0) / 11);
  const pastSeasons = [...new Set(roster.flatMap(p => p.history?.map(h => h.season) || []))].sort((a, b) => b - a);

  const seasonOptions = { current: `${state.season} 시즌 (현재)` };
  pastSeasons.forEach(s => { seasonOptions[s] = `${s} 시즌 (지난 시즌)`; });

  const viewOptions = { ability: '능력·컨디션', stats: '시즌 성적 (기록)', contract: '계약 & 재정' };
  const sortOptions = squadView === 'stats'
    ? { role: '포지션별 주요 성적', goals: '리그 득점', assists: '리그 어시스트', points: '리그 공격포인트', minutes: '출전 시간', apps: '출전 경기', starts: '선발 경기', subIn: '교체 출전', cupGoals: '컵 득점', p90: '리그 90분당 골', shots: '슈팅', onTarget: '유효슈팅', cleanSheets: 'GK 클린시트', position: '포지션', ovr: '오버롤' }
    : squadView === 'contract'
    ? { wage: '주급 높은 순', ovr: '오버롤 높은 순', position: '포지션' }
    : { position: '포지션', ovr: '오버롤 높은 순', fitness: '체력 높은 순', wage: '주급 높은 순' };

  let totalTeamGoals = 0, totalTeamAssists = 0, totalCupGoals = 0, topScorer = null;
  roster.forEach(p => {
    const st = playerStatsForSeason(p, squadSeason);
    totalTeamGoals += st.leagueGoals;
    totalCupGoals += st.cupGoals;
    totalTeamAssists += st.assists;
    if (!topScorer || st.leagueGoals > topScorer.goals) topScorer = { name: p.name, goals: st.leagueGoals };
  });

  return `<section class="panel">
    <div class="panel-head">
      <div>
        <h2>스쿼드 관리 · <span class="count">${roster.length} / 25명</span></h2>
        <span class="muted">평균 ${avgAge}세 · 베스트11 ${bestOvr} OVR · 주간 급여 ${cash(G.payroll(state))}</span>
      </div>
      <button class="secondary small" data-action="auto" ${state.pending ? 'disabled' : ''}>베스트 11 자동 선정</button>
    </div>
    ${squadView === 'stats' ? `
      <div class="squad-season-bar">
        <label>시즌 선택 <select data-squad-option="season">${selectOptions(seasonOptions, squadSeason)}</select></label>
        <label class="squad-detail-toggle"><input type="checkbox" data-squad-option="detailed" ${squadStatsDetailed ? 'checked' : ''}> 상세 기록 표시 <span class="muted">포지션별 추가 기록</span></label>
      </div>
      <div class="squad-season-summary" aria-label="현재 스쿼드의 선택 시즌 기록 합계">
        <div><span>리그 득점</span><strong>${totalTeamGoals}<small>골</small></strong></div>
        <div><span>리그 도움</span><strong>${totalTeamAssists}<small>도움</small></strong></div>
        <div><span>컵 득점</span><strong>${totalCupGoals}<small>골</small></strong></div>
        <div><span>리그 최다 득점</span><strong class="squad-top-scorer">${topScorer?.goals > 0 ? esc(topScorer.name) : '기록 없음'}</strong><small>${topScorer?.goals > 0 ? topScorer.goals + '골 · ' : ''}현재 스쿼드 기준</small></div>
      </div>
    ` : ''}
    <div class="manager-filters">
      <label>보기<select data-squad-option="view">${selectOptions(viewOptions, squadView)}</select></label>
      <label>포지션<select data-squad-option="position">${selectOptions({ ALL: '전체', GK: 'GK', DF: 'DF', MF: 'MF', FW: 'FW' }, squadPos)}</select></label>
      <label>정렬<select data-squad-option="sort">${selectOptions(sortOptions, squadSort)}</select></label>
      <label>선수 검색<input id="squad-search" value="${esc(squadQuery)}" placeholder="선수 이름"></label>
      <label>상태<select data-squad-option="available">${selectOptions({ all: '전체 선수', fit: '출전 가능만' }, squadAvailable ? 'fit' : 'all')}</select></label>
    </div>
    <div id="squad-table">${squadTable()}</div>
  </section>${loanPanel()}`;
}
function squadTable() {
  const ps = squadPlayers();
  if (squadView === 'stats') {
    if (!ps.length) return '<p class="empty-state">해당 조건에 맞는 선수가 없습니다.</p>';
    return `<p class="squad-stat-help">열 제목을 누르면 정렬됩니다 · ${squadSort === 'role' ? '포지션별 주요 성적 · ' : ''}${squadSort === 'position' ? '포지션 순' : squadSortAsc ? '낮은 순 ↑' : '높은 순 ↓'} · 컵 골을 제외한 모든 기록은 리그 기준</p>` + Object.entries(positionStats).map(([pos, { title, basic, detailed }]) => {
      const players = ps.filter(p => p.pos === pos);
      if (!players.length) return '';
      const columns = (squadStatsDetailed ? [...basic, ...detailed] : basic).map(key => [key, playerStatLabels[key]]);
      const activeSort = squadSort === 'role' ? basic[0] : squadSort;
      return `<section class="squad-stat-group"><h3>${title} <span>${players.length}명</span></h3><div class="table-wrap squad-stats-scroll" tabindex="0" role="region" aria-label="${title} 시즌 기록"><table class="players-table squad-stats-table"><caption class="sr-only">${squadSeason === 'current' ? state.season : squadSeason} 시즌 ${title} 기록</caption><thead><tr><th scope="col">선수 / 포지션</th>${columns.map(([key, label]) => `<th scope="col" aria-sort="${activeSort === key ? squadSortAsc ? 'ascending' : 'descending' : 'none'}"><button data-squad-sort="${key}" aria-label="${label} ${activeSort === key && !squadSortAsc ? '낮은' : '높은'} 순 정렬">${label}<span aria-hidden="true">${activeSort === key ? squadSortAsc ? '↑' : '↓' : '↕'}</span></button></th>`).join('')}</tr></thead><tbody>${players.map(p => {
        const st = playerStatsForSeason(p, squadSeason);
        const values = {...st, goals: st.leagueGoals, minutes: st.minutes.toLocaleString() + '분', p90: st.minutes ? (st.leagueGoals * 90 / st.minutes).toFixed(2) : '—'};
        return `<tr data-stat-player="${p.id}"><td><button class="player-name" data-profile="${p.id}" title="${esc(p.name)}">${esc(p.name)}</button><small><span class="position ${p.pos.toLowerCase()}">${p.position}</span> ${G.POSITIONS[p.position]}</small></td>${columns.map(([key]) => `<td data-stat="${key}" class="${activeSort === key ? 'stat-sorted' : ''} ${values[key] === 0 ? 'stat-zero' : ''}">${values[key]}</td>`).join('')}</tr>`;
      }).join('')}</tbody></table></div></section>`;
    }).join('') + `<p class="panel-note">${ps.length}명 표시 · 공격포인트 = 리그 골 + 도움 · 클린시트 = 60분 이상 출전한 골키퍼의 팀 무실점 경기<br>선수 이름을 누르면 프로필을 확인할 수 있습니다. 과거 저장에 누락된 세부 기록은 소급되지 않습니다.</p>`;
  }

  if (squadView === 'contract') {
    const headers = ['나이', 'OVR', '주급', '계약 만료', '잔여 기간', '예상 위약금', '이적 명단', '관리'];
    return `<div class="table-wrap"><table class="players-table"><thead><tr><th>선수</th><th>포지션</th>${headers.map(h => '<th>' + h + '</th>').join('')}</tr></thead><tbody>${ps.map(p => {
      const penalty = G.contractTerminationPenalty(state, p.id);
      const isListed = state.transferList?.includes(p.id) || p.transferListed;
      return `<tr>
        <td><button class="player-name" data-profile="${p.id}">${esc(p.name)}</button></td>
        <td>${playerPosition(p)}</td>
        <td>${p.age}세</td>
        <td>${rating(p)}</td>
        <td>${G.wage(p).toFixed(2)}억</td>
        <td>${p.contract}년</td>
        <td>${Math.max(1, p.contract - state.season)}년</td>
        <td class="warning-text">${penalty.toFixed(1)}억</td>
        <td>${isListed ? '<span class="tag" style="background:var(--accent);color:#000">등록 중</span>' : '<span class="muted">미등록</span>'}</td>
        <td><div style="display:flex;gap:0.3rem"><button class="secondary small" data-renew="${p.id}">계약 관리</button><button class="secondary small" data-transfer-list="${p.id}">${isListed ? '해제' : '이적 등록'}</button></div></td>
      </tr>`;
    }).join('')}</tbody></table>${ps.length ? '' : '<p class="empty-state">해당 조건에 맞는 선수가 없습니다.</p>'}</div><p class="panel-note">${ps.length}명 표시 · 계약 관리에서 재계약 제안 및 상호 합의 계약 해지를 진행할 수 있습니다.</p>`;
  }

  const headers = ['나이', 'OVR', '공격', '수비', '기술', '속도', '체력', '시장 가치', '사기', '주급', '계약', '상태'];
  return `<div class="table-wrap"><table class="players-table"><thead><tr><th>선수</th><th>포지션</th>${headers.map(h => '<th>' + h + '</th>').join('')}</tr></thead><tbody>${ps.map(p => {
    const status = p.injury ? '부상 ' + p.injury + '주' : p.banned ? '출장 정지' : (state.transferList?.includes(p.id) || p.transferListed) ? '이적 명단' : me().lineup.includes(p.id) ? '선발' : '벤치';
    const values = [p.age, G.ovr(p), p.atk, p.def, p.tech, p.pace, p.fitness + '%', G.value(p) + '억', p.morale + '%', G.wage(p).toFixed(2) + '억', p.contract + '년', status];
    return `<tr><td><button class="player-name" data-profile="${p.id}">${esc(p.name)}</button></td><td>${playerPosition(p)}</td>${values.map(v => '<td>' + v + '</td>').join('')}</tr>`;
  }).join('')}</tbody></table>${ps.length ? '' : '<p class="empty-state">조건에 맞는 선수가 없습니다.</p>'}</div><p class="panel-note">${ps.length}명 표시 · 선수 이름을 눌러 능력·계약·개인 면담을 확인하세요.</p>`;
}
function comparePlayers() {
  const ps=compareIds.map(id=>G.player(state,id)).filter(Boolean);
  if(ps.length<2)return;
  const rows=[['나이',p=>p.age],['오버롤',p=>G.ovr(p)],['요구액 (억)',p=>G.askingPrice(state,p.id)],['현재 주급 (억)',p=>G.wage(p).toFixed(2)],['체력',p=>p.fitness],['리그 득점',p=>p.goals],...Object.entries(G.DETAILS).map(([k,label])=>[label,p=>G.detail(p).attributes[k]])];
  modal(`<h2>선수 비교</h2><div class="table-wrap"><table><thead><tr><th>항목</th>${ps.map(p=>'<th>'+esc(p.name)+'<br>'+playerPosition(p)+'</th>').join('')}</tr></thead><tbody>${rows.map(([label,get])=>'<tr><th>'+label+'</th>'+ps.map(p=>'<td>'+get(p)+'</td>').join('')+'</tr>').join('')}</tbody></table></div><p class="field-help">이적료와 현재 주급을 비교합니다. 이적 시 요구 주급은 협상 화면에서 확인하세요.</p>`);
}
function repaintTactics() { render(); if($('#modal').open && !$('#live-minute') && $('#modal [data-target-axis]'))instructionModal(Number($('#modal [data-target-slot]').dataset.targetSlot)); }
document.addEventListener('click',e=>{
 const b=e.target.closest('button'); if(b?.disabled)return;
 if(b?.dataset.squadSort){const key=b.dataset.squadSort;squadSortAsc=b.closest('th').getAttribute('aria-sort')==='descending';squadSort=key;const region=b.closest('.squad-stats-scroll'),left=region.scrollLeft,label=region.getAttribute('aria-label');render();const next=[...document.querySelectorAll('.squad-stats-scroll')].find(x=>x.getAttribute('aria-label')===label);if(next){next.scrollLeft=left;next.querySelector(`[data-squad-sort="${key}"]`)?.focus({preventScroll:true});}return;}
 if(b?.dataset.targetPlayer!==undefined){tacticSlot=Number(b.dataset.targetPlayer);render();return;}
 if(b?.dataset.targetView){tacticPhase=b.dataset.targetView;render();}
 if(b?.dataset.resetTarget!==undefined){const slot=Number(b.dataset.resetTarget);G.setTarget(state,slot,'attack',null,null);G.setTarget(state,slot,'defend',null,null);save();render();}
 if(b?.dataset.tacticPlan){const ok=G.tacticPlan(state,tacticPlanSlot,b.dataset.tacticPlan,$('#tactic-plan-name').value);if(ok){save();render();toast(b.dataset.tacticPlan==='save'?'전술을 보관했습니다.':'전술을 불러오고 선발을 재선정했습니다.');}}
 if(b?.dataset.comparePlayer){const id=Number(b.dataset.comparePlayer);if(compareIds.includes(id))compareIds=compareIds.filter(x=>x!==id);else if(compareIds.length<3)compareIds.push(id);else return toast('비교는 최대 3명까지 가능합니다.');render();}
 if(b?.dataset.manager==='compare')comparePlayers();
 if(b?.dataset.marketQuick){const kind=b.dataset.marketQuick;if(kind==='budget')marketFilters.maxPrice=Math.max(0,state.budget);if(kind==='youth')marketFilters.maxAge=23;if(kind==='free')marketFilters.status='free';marketLimit=40;render();}
 const pitch=e.target.closest('#tactic-map');
 if(pitch&&!b&&tacticPhase!=='finish'){const r=pitch.getBoundingClientRect();G.setTarget(state,tacticSlot,tacticPhase,Math.max(5,Math.min(95,Math.round((e.clientX-r.left)/r.width*100))),Math.max(5,Math.min(95,Math.round((e.clientY-r.top)/r.height*100))));save();render();}
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='tactic-slot'){tacticSlot=Number(el.value);render();}
 if(el.id==='tactic-plan-slot'){tacticPlanSlot=Number(el.value);render();}
 if(el.dataset.targetAxis){const slot=Number(el.dataset.targetSlot),phase=el.dataset.targetPhase,p=G.tacticalPosition(state,0,slot,phase);p[el.dataset.targetAxis]=Number(el.value);if(!G.setTarget(state,slot,phase,p.x,p.y))toast('위치는 5~95 사이로 지정하세요.');else save();repaintTactics();paintLive();}
 if(el.dataset.squadOption){const k=el.dataset.squadOption;if(k==='view'){squadView=el.value;squadSort=squadView==='stats'?'role':'position';squadSortAsc=false;}if(k==='season')squadSeason=el.value;if(k==='position')squadPos=el.value;if(k==='sort'){squadSort=el.value;squadSortAsc=false;}if(k==='detailed')squadStatsDetailed=el.checked;if(k==='available')squadAvailable=el.value==='fit';render();}
});
document.addEventListener('input',e=>{if(e.target.id==='squad-search'){squadQuery=e.target.value;$('#squad-table').innerHTML=squadTable();}});
