'use strict';
const api=window.touchline, $=q=>document.querySelector(q), app=$('#app'), modal=$('#modal');
const office=location.hash==='#youth';
const icons = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  squad: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 4a6 6 0 0 1 3 5"/>',
  tactics: '<rect x="3" y="2" width="18" height="20" rx="2"/><path d="M3 12h18M8 2v4h8V2m-8 20v-4h8v4"/><circle cx="12" cy="12" r="3"/>',
  market: '<path d="M4 7h16m-5-5 5 5-5 5M20 17H4m5-5-5 5 5 5"/>',
  league: '<path d="M7 3h10v5a5 5 0 0 1-10 0V3ZM7 5H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4m-5 1v6m-5 2h10"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 11h18"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  wallet: '<path d="M20 7V4H5a3 3 0 0 0 0 6h16v10H5a3 3 0 0 1-3-3V7m19 5h-5v5h5"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  save: '<path d="M5 3h12l4 4v14H3V3h2Zm2 0v6h10V3M7 21v-8h10v8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 8a3 3 0 0 1 6 0c0 3-3 2-3 5m0 3v1"/>'
};
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.overview}</svg>`;
const titles = { overview: ['감독실', '한눈에 보는 우리 팀의 오늘.'], squad: ['스쿼드', '최고의 열한 명을 찾아보세요.'], tactics: ['전술 보드', '당신의 철학이 경기를 바꿉니다.'], market: ['이적시장', '다음 승리를 위한 한 수.'], scouting: ['스카우팅', '숫자 너머에 숨어 있는 가능성.'], training: ['훈련 & 의료', '매일의 훈련이 경기력의 차이를 만듭니다.'], youth: ['유소년 아카데미', '우리 팀의 미래가 자라는 곳.'], office: ['구단 운영', '구단의 미래를 위한 책임 있는 선택.'], league: ['리그 센터', '1부의 정상부터 4부의 도전까지.'], cups: ['컵 & 유럽대항전', '국경을 넘어, 가장 큰 무대로.'] };
function metric(label, value, detail, name) { return `<div class="metric"><div class="metric-top">${label}${icon(name)}</div><strong>${value}</strong><span>${detail}</span></div>`; }
function dateLabel() { const d = new Date(Date.UTC(o.season, 7, 8 + (o.week + (Math.max(0,o.tick%52-40) || 0)) * 7 + (o.weekSlot||0)*3)); return `${d.getUTCFullYear()}. ${String(d.getUTCMonth() + 1).padStart(2, '0')}. ${String(d.getUTCDate()).padStart(2, '0')}`; }
const pages={overview:'감독실',squad:'스쿼드',tactics:'전술 보드',market:'이적시장',scouting:'스카우팅',training:'훈련 & 의료',youth:'유소년 아카데미',office:'구단 운영',league:'리그 센터',cups:'컵 & 유럽대항전',inbox:'협상함',history:'커리어 기록',settings:'저장 및 설정',live:'경기 관전'};
let page=office?'youth':'overview',rev=-1,o,filter={},catalog,picker=false,busy=false,serial=0,timer,playing=false,player,live,offers=[],lastRevision=0;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const cash=v=>(Number(v)/10000).toLocaleString('ko-KR',{maximumFractionDigits:4})+'억';
const btn=(id,text,style='')=>'<button class="'+(style==='accent'?'primary':style||'secondary')+'" data-act="'+esc(id)+'">'+esc(text)+'</button>';
const box=(title,body,cls='')=>'<section class="panel pane '+cls+'">'+(title?'<h2>'+esc(title)+'</h2>':'')+body+'</section>';
const table=(headers,rows)=>rows.length?'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="note">표시할 기록이 없습니다.</p>';
const tiles=items=>'<div class="tiles">'+items.map(([label,val])=>box('','<small>'+label+'</small><strong>'+esc(val)+'</strong>')).join('')+'</div>';
const select=(id,items,current)=>'<select id="'+id+'">'+items.map(item=>{const [v,label]=Array.isArray(item)?item:[item,item];return '<option value="'+esc(v)+'" '+(String(v)===String(current)?'selected':'')+'>'+esc(label)+'</option>'}).join('')+'</select>';
const line=(name,value)=>'<div class="line"><span class="grow">'+esc(name)+'</span>'+value+'</div>';
const input=(id,value,step=1)=>'<input type="number" min="0" id="'+id+'" step="'+step+'" value="'+value+'">';
function note(msg){
 const t=$('#toast');t.textContent=msg;t.classList.add('show');
 clearTimeout(timer);timer=setTimeout(()=>t.classList.remove('show'),4500);
 if(modal.open)$('#dialog-note').textContent=msg;
}
function dialog(title,body){
 playing=false;modal.innerHTML='<div class="tools"><strong class="grow">'+esc(title)+'</strong>'+btn('close','닫기')+'</div><p id="dialog-note" role="alert"></p>'+body;
 if(!modal.open)modal.showModal();modal.scrollTop=0;
}
async function read(name,args={}){
 const r=await api.query(name,args);
 if(r.error)throw Error(r.error);
 return r;
}
async function query(name,args={}){
 const r=await read(name,args);
 if(r.revision!==rev)throw Error('다른 창에서 변경했습니다. 다시 조회하세요.');
 return r.data;
}
async function send(name,args={},target=page){
 if(busy)return;
 busy=true;$('#busy').hidden=false;$('#busy').textContent='처리 중…';
 try{
  const result=await api.command(name,args,rev);
  if(result.canceled)return;
  if(result.error)throw Error(result.error);
  rev=result.revision;picker=false;modal.close();
  if(name==='new'||name==='import'||name==='restore'){filter={};compared=[]}
  page=target;await render();
  if(name==='backup')note('시즌 기록을 포함한 백업을 저장했습니다.');if(name==='save')note('커리어를 저장했습니다.');
  if(name==='offer')note('주간 협상에 등록했습니다.');
 }finally{busy=false;$('#busy').hidden=true;if(lastRevision>rev)refresh()}
}
function refresh(){render().catch(fail)}
function fail(err){
 playing=false;
 if(!o||o.empty||String(err).includes('엔진'))app.innerHTML='<main>'+box('커리어 확인',esc(err.message)+'<p>'+btn('refresh','다시 연결')+'</p>')+'</main>';
 note(err.message);
}
api.listen(event=>{
 if(event.stopped){playing=false;app.innerHTML='<main>'+box('엔진 연결이 종료됐습니다',esc(event.error)+'<p>'+btn('refresh','저장본 다시 열기')+'</p>')+'</main>';return}
 if(event.progress!=null){$('#busy').textContent='시즌 진행 '+event.progress+'%';return}
 lastRevision=event.revision;
 if(!busy&&lastRevision>rev){playing=false;modal.close();refresh()}
});

const identity=name=>clubIdentity.get(name)||{short:(name||'FA').slice(0,3),color:'#93a3ab'};
const badge=(name,size='')=>`<span class="crest ${size}" style="--club:${identity(name).color}"><span>${esc(identity(name).short)}</span><i>★</i></span>`;
const link=(id,text)=>`<button class="text-button" data-act="${id}">${esc(text)} ${icon('arrow')}</button>`;
let nation='EN',division=1;
function pickerList(){
 const search=$('#find-club').value.trim().toLowerCase(),valid=c=>identity(c.club).flag===nation;
 const leagues=new Map(catalog.filter(valid).map(c=>[identity(c.club).tier,c.league]));
 const countries=new Map(catalog.map(c=>[identity(c.club).flag,identity(c.club).nation]));
 $('#regions').innerHTML=[...countries].map(([flag,name])=>`<button class="${!search&&nation===flag?'active':''}" data-act="nation:${flag}"><span>${flag}</span>${esc(name)}</button>`).join('');
 $('#divisions').innerHTML=search?'전체 국가 검색 결과':[...leagues].map(([id,l])=>`<button class="${id===division?'active':''}" data-act="division:${id}">${id}부 · ${esc(l)} <small>(${catalog.filter(c=>c.league===l).length}팀)</small></button>`).join('');
 $('#clubs').innerHTML=catalog.filter(c=>search?c.club.toLowerCase().includes(search):valid(c)&&identity(c.club).tier===division).map(c=>`<button class="career-club" data-act="new:${c.id}">${badge(c.club)}<span><strong>${esc(c.club)}</strong><small>이적 예산 ${c.Budget}억 · ${search?esc(c.league):esc(c.stadium)}</small></span>${icon('arrow')}</button>`).join('')||'<p>일치하는 구단이 없습니다.</p>';
}
async function choose(){
 catalog??=(await read('catalog')).data;
 app.innerHTML=`<div class="welcome"><section class="career-modal"><div class="career-header"><span class="eyebrow">WELCOME TO TOUCHLINE</span><h2>위대한 축구는,<br>당신의 선택에서 시작됩니다<span>.</span></h2><p>구단을 선택하고 감독 커리어를 시작하세요.</p><div class="career-facts"><span><b>${new Set(catalog.map(c=>identity(c.club).flag)).size}</b>국가</span><span><b>${new Set(catalog.map(c=>c.league)).size}</b>리그</span><span><b>${catalog.length.toLocaleString()}</b>구단</span></div></div>
 <div class="career-body"><div class="tools"><input class="grow" id="find-club" placeholder="전체 국가에서 구단 검색" aria-label="구단 검색">${btn('restore','Go 백업 열기')+' '+btn('import','0.3.25 JSON 가져오기')}${!o.empty?btn('back','돌아가기'):''}</div><div id="regions" class="league-tabs"></div><div id="divisions" class="career-divisions"></div><div id="clubs" class="career-clubs"></div></div></section></div>`;
 pickerList();
}
function shell(body){
 const complete=o.week===o.weeks,summer=o.tick%52-40,w=o.tick%52;
 const open=w<5||w>=11&&w<14||w>=40&&w<44;
 const action=complete?'season':o.live?'page:live':'match';
 const navIcons={scouting:'search',training:'bolt',youth:'star',office:'wallet',cups:'league',inbox:'market',history:'calendar',settings:'save',live:'bolt'};
 const navScroll=$('.sidebar nav')?.scrollTop||0;
 app.innerHTML=`<aside class="sidebar">
 <button class="brand" data-act="page:overview"><span class="brand-symbol">t<span>l</span></span>TOUCHLINE<span class="brand-dot">®</span></button>
 <div class="club-box">${badge(o.club.Name)}<div><strong>${esc(o.club.Name)}</strong><span>${esc(o.league)}</span></div></div>
 <div class="nav-label">MANAGEMENT</div>
 <nav aria-label="주 메뉴">${Object.entries(pages).filter(([k])=>k!=='live'||o.live).map(([k,v])=>`<button class="nav-item ${page===k?'active on':''}" data-act="page:${k}" ${page===k?'aria-current="page"':''}>${icon(navIcons[k]||k)}<span>${v}</span>${k==='market'&&open?'<span class="nav-pip"></span>':''}${k==='inbox'&&o.queued?'<b>'+o.queued+'</b>':''}</button>`).join('')}</nav>
 <div class="sidebar-bottom"><div class="season-box"><span class="eyebrow">${o.season} SEASON</span><strong>당신의 축구, 당신의 철학.</strong><div class="season-progress"><i style="width:${100*o.week/o.weeks}%"></i></div><span>시즌 ${o.week} / ${o.weeks}주 · 리그 ${o.club.Played}경기 완료</span></div>
 <button class="nav-item" data-act="help">${icon('help')}<span>플레이 가이드</span></button><button class="manager" data-act="page:settings"><span class="avatar">MS</span><span><strong>나의 감독 커리어</strong><small>${esc(o.club.Name)} 감독</small></span>${icon('chevron')}</button></div></aside>
 <div class="workspace"><header class="topbar"><div class="breadcrumb">나의 커리어 <span>/</span> <b>${pages[page]}</b></div><div class="topbar-right"><button class="save-label" data-act="save" title="지금 저장"><i></i>자동 저장됨</button>
 ${complete&&summer>=0&&summer<4?btn('summer','여름 시장 '+(summer+1)+'주 진행'):!complete&&!o.live?btn('weeks:1','1주 자동')+btn('batch','연속 진행'):''}
 <span class="date">${icon('calendar')}${dateLabel()}</span><button class="primary" data-act="${action}">${complete?'다음 시즌 시작':o.live?'경기 관전':'다음 경기 진행'}${icon('arrow')}</button></div></header>
 <main><div class="page-heading"><div><div class="eyebrow">${o.season} / ${o.season+1} SEASON <span class="heading-line"></span> ${complete?'SEASON COMPLETE':'MATCHWEEK '+String(o.week+1).padStart(2,'0')}</div><h1>${office&&page==='youth'?'유스 운영실':pages[page]}<span class="title-dot"></span></h1><p>${titles[page]?.[1]||({inbox:'이번 주 제안과 협상 결과를 확인하세요.',history:'시즌별 결산과 경기 기록을 확인하세요.',settings:'자동 저장과 커리어 관리',live:'전술과 교체를 직접 지시하세요.'})[page]}</p></div>
 <button data-act="page:market" class="window-status ${open?'open':''}"><i></i>이적시장 ${open?'OPEN':'CLOSED'}<span>${open?(w<5?'개막':w<14?'시즌 중':'여름')+' 이적시장 · '+((w<5?5:w<14?14:44)-w)+'주 남음':w<11?'12주차 개장':'시즌 종료 후 개장'}</span></button></div>${body}</main>
 <footer><span>TOUCHLINE <b>MANAGER SIMULATION</b></span><span>${esc(o.club.Name)} · ${cash(o.balance)}</span></footer></div>`;
 $('.sidebar nav').scrollTop=navScroll;
}
const games=rows=>table(['주차','홈','결과','원정'],rows.map(g=>[g.week+1+(g.cup?' 컵':''),esc(g.home),g.hg==null?'vs':g.hg+' – '+g.ag,esc(g.away)]));

function leagueTable(d,compact=false){
 const rows=d.rows.slice(0,compact?5:d.rows.length);
 return `<div class="table-wrap"><table class="league-table ${compact?'compact':''}"><thead><tr><th>#</th><th>구단</th><th>경기</th>${compact?'':'<th>승</th><th>무</th><th>패</th><th>득점</th><th>실점</th><th>득실</th>'}<th>승점</th></tr></thead><tbody>${rows.map(({name,id,record:r},i)=>`<tr class="${id===0?'my-team':''}"><td>${i+1}</td><td><button class="table-club" data-act="club:${id}">${badge(name,'tiny')}${esc(name)}${id===0?'<small>MY</small>':''}</button></td><td>${r.Played}</td>${compact?'':[r.Wins,r.Draws,r.Losses,r.GF,r.GA,r.GF-r.GA].map(v=>'<td>'+v+'</td>').join('')}<td class="points">${r.Pts}</td></tr>`).join('')}</tbody></table></div>`
}
const pitchLines='<div class="pitch-lines"><div class="half-line"></div><div class="center-circle"></div><div class="box top"></div><div class="box bottom"></div><div class="goal top"></div><div class="goal bottom"></div></div>';
function formation(d,mini=false){
 return `<div class="pitch ${mini?'mini':''}">${pitchLines}<div class="pitch-players">${['FW','MF','DF','GK'].map(pos=>`<div class="pitch-row">${d.slots.map((slot,i)=>{
 if(slot.Broad!==pos)return '';
 const p=d.rows.find(v=>v.id===d.xi?.[i]);
 return `<button class="pitch-player" data-act="${mini?'page:tactics':'slot:'+i}" title="${esc(p?.name||slot.Role)}"><span class="shirt">${mini?'':p?.ovr||'–'}</span>${mini?'':`<strong>${esc(p?.name||'공석')}</strong><span>${slot.Role} <b>${p?.fitness??0}%</b></span>`}</button>`
 }).join('')}</div>`).join('')}</div></div>`
}
const group=pos=>pos==='GK'?'GK':['CB','LB','RB'].includes(pos)?'DF':['DM','CM','AM'].includes(pos)?'MF':'FW';
const positionTag=pos=>`<span class="position ${group(pos).toLowerCase()}">${esc(pos)}</span>`;
const avg=(rows,k)=>rows.length?Math.round(rows.reduce((n,p)=>n+p[k],0)/rows.length):'–';
const amount=v=>cash(v).slice(0,-1)+'<small>억</small>';
async function overview(){
 const [d,l,radar]=await Promise.all([query('tactics'),query('league'),query('market.players',{league:o.club.League})]);
 const c=o.club,g=o.fixtures?.[0],rank=l.rows.findIndex(r=>r.id===0)+1,t=d.tactics;
 const xi=d.rows.filter(p=>d.xi?.includes(p.id)),fitness=avg(d.rows,'fitness'),home=g?.home===c.Name;
 const other=home?g?.away:g?.home,action=o.live?'page:live':o.week===o.weeks?'season':'match';
 const team=(name,h)=>`<div>${badge(name,'large')}<h2>${esc(name)}</h2><span>${h?'HOME':'AWAY'}</span></div>`;
 const candidates=radar.rows.filter(p=>p.value<=o.balance-o.reserved).slice(0,4);
 if(!candidates.length){
  const free=await query('market.players',{filter:'free'});
  candidates.push(...free.rows.slice(0,4));
 }
 return `<section class="metrics">${metric('이적 예산',amount(o.balance-o.reserved),'이적·주급·시설 통합 예산','wallet')}${metric('리그 순위',(c.Played?rank:'–')+'<small> / '+l.rows.length+'</small>',c.Pts+' 승점 · '+c.Wins+'승 '+c.Draws+'무 '+c.Losses+'패','league')}${metric('스쿼드 전력',avg(xi,'ovr')+'<small>OVR</small>',d.rows.length+'명의 선수 · 선발 평균','squad')}${metric('팀 컨디션',fitness+'<small>%</small>',fitness>80?'좋은 몸 상태로 경기를 준비 중':'로테이션과 압박 조절이 필요합니다','bolt')}</section>
 <div class="dashboard-top"><section class="match-hero"><div class="hero-top"><span class="live-label"><i></i>${o.live?'LIVE':g?'NEXT MATCH':'LEAGUE COMPLETE'}</span><span>${esc(o.league)} · ${g?g.week+1+'R':'일정 완료'}</span></div>
 ${g?`<div class="hero-teams">${team(c.Name,home)}<div class="versus">VS<span>${g.week===o.week?dateLabel():g.week+1+'주차'}</span></div>${team(other,!home)}</div>`:`<h2>리그 ${rank}위 · ${c.Pts} 승점</h2>`}
 <div class="hero-bottom"><span>${icon('tactics')}${esc(catalog.find(x=>x.club===g?.home)?.stadium||o.league)}</span><button class="light-button" data-act="${action}">${o.live?'경기 관전':o.week===o.weeks?'다음 시즌 시작':g?.week===o.week?'경기 준비':'일정 진행'}${icon('arrow')}</button></div></section>
 <section class="panel tactic-preview"><div class="panel-head"><h2>우리 팀의 플레이</h2>${link('page:tactics','전술 수정')}</div><div class="mini-tactics">${formation(d,true)}<div class="tactic-summary"><span class="eyebrow">FORMATION</span><strong>${esc(t.Formation)}</strong><span class="tactic-chip">${['수비적으로','균형 잡힌 플레이','공격적으로'][t.Mentality+1]}</span><dl><dt>압박 강도</dt><dd>${['낮음','보통','높음'][t.Press]}</dd><dt>패스 템포</dt><dd>${['느리게','보통','빠르게'][t.Tempo]}</dd></dl><span class="muted">우리만의 플레이를 완성하세요</span></div></div></section></div>
 <div class="dashboard-bottom"><section class="panel"><div class="panel-head"><h2>이적 레이더 <span class="count">SCOUTING</span></h2>${link('page:market','시장 전체 보기')}</div><div class="scout-list">${(candidates.length?candidates:radar.rows.slice(0,4)).map(p=>`<button class="scout-card" data-act="player:${p.id}"><span class="player-silhouette" style="--club:${identity(p.club).color}"><span>${esc(p.name[0])}</span><i>${esc(identity(p.club).short)}</i></span><div class="scout-player"><strong>${esc(p.name)} ${positionTag(p.pos)}</strong><span>${esc(p.club)} · ${p.age}세</span><div><b>${amount(p.value)}</b><small>평가액</small></div></div><span class="rating ${p.ovr>=80?'elite':''}">${p.ovr}</span>${icon('chevron')}</button>`).join('')}</div></section>
 <section class="panel"><div class="panel-head"><h2>리그 테이블</h2>${link('page:league','전체')}</div>${leagueTable(l,true)}</section></div>
 <div class="cols">${box('경기 일정',games(o.fixtures||[]))}${box('최근 경기',games((o.results||[]).slice().reverse()))}</div>`;
}

let compared=[];
function roster(d,full=false){
 const starters=o.club.Lineup||[];
 const rows=d.rows.filter(p=>!full||!filter.status||({start:starters.includes(p.id),bench:!starters.includes(p.id),available:!p.injury&&!p.ban,out:p.injury||p.ban})[filter.status]);
 const stats=full&&filter.view==='stats',squad=full&&page==='squad';
 const cells=rows.map(p=>[(full?btn('comparePick:'+p.id,compared.includes(p.id)?'✓':'＋','pick'):'')+btn('player:'+p.id,p.name,'player-name'),positionTag(p.pos),p.age,'<b>'+p.ovr+'</b>',p.potential??'—',
 ...(stats?[p.stats.Matches,p.stats.Starts,p.minutes,p.goals,p.stats.Assists,p.stats.Shots,p.stats.OnTarget,p.stats.CleanSheets,p.cupGoals,p.minutes?(90*p.goals/p.minutes).toFixed(2):'—']:[p.fitness+'%',p.morale+'%',cash(p.value)]),
 ...(squad?[p.wage?cash(p.wage):'—',p.end||'—',p.injury?'부상 '+p.injury+'주':p.ban?'정지':p.loan?'임대':starters.includes(p.id)?'<b class="fit">선발</b>':'벤치']:[esc(p.club),p.youth?'유스':p.loan?'임대':p.end||'FA'])]);
 const n=filter.page||0;
 return table(['선수','포지션','나이','OVR','잠재력',...(stats?['경기','선발','출전 분','골','도움','슛','유효','무실점','컵 골','골/90']:['체력','사기','시장 가치']),...(squad?['주급','계약','상태']:['구단','계약'])],cells)+(full&&d.count>30?'<div class="line">'+(n?btn('list:'+(n-1),'이전'):'')+(n+1)+' / '+Math.ceil(d.count/30)+(d.count>30*(n+1)?btn('list:'+(n+1),'다음'):'')+'</div>':'');
}
function filters(){
 const field=(label,ctrl)=>'<label>'+label+ctrl+'</label>';
 return '<form id="filters" class="control-grid">'+field('보기',select('view',[['','능력·컨디션'],['stats','시즌 기록']],filter.view))+
 field('포지션',select('position',[['','전체 포지션'],'GK','DF','MF','FW','CB','LB','RB','DM','CM','AM','LW','RW','ST'],filter.position))+
 field('전체 정렬',select('sort',[['','OVR'],['pos','포지션'],['age','나이'],['fitness','체력'],['value','시장 가치'],['minutes','출전시간'],['goals','득점'],['assists','도움'],['cheap','낮은 평가액'],['wage','낮은 주급'],['stat','능력치 1']],filter.sort))+
 (page==='market'?field('영입 유형',select('filter',[['','전체 시장'],['free','FA'],['youth','23세 이하 FA'],['watch','관심 선수']],filter.filter)):page==='squad'?field('상태',select('status',[['','전체 선수'],['start','선발'],['bench','벤치'],['available','출전 가능'],['out','부상·정지']],filter.status)):'')+
 field('선수 검색',`<input id="search" placeholder="선수 또는 구단 이름" value="${esc(filter.search)}">`)+'<button class="primary">검색</button>'+(page==='market'?`<details class="expanded" ${filter.advanced?'open':''}><summary>세부 검색 · 예산 및 능력치</summary><div class="control-grid">
 ${field('주발',select('foot',[['','전체'],['left','왼발'],['right','오른발'],['both','양발']],filter.foot))}
 ${field('출전 상태',select('status',[['','전체'],['available','출전 가능']],filter.status))}
 ${['stat','stat2'].map((k,i)=>field('능력치 '+(i+1),select(k,Object.entries(skillLabels),filter[k]))).join('')}
 ${Object.entries({minAge:'최소 나이',maxAge:'최대 나이',minOvr:'최소 OVR',minFitness:'최소 체력',maxContract:'계약 잔여 연수 이하',maxWage:'주급 상한 (억)',maxPrice:'평가액 상한 (억)',minStat:'능력치 1 최소',minStat2:'능력치 2 최소'}).map(([k,label])=>field(label,input(k,filter[k]||'',k==='maxWage'||k==='maxPrice'?.01:1))).join('')}
 <label><input id="budget" type="checkbox" ${filter.budget?'checked':''}> 가용 예산 이내</label><button class="primary">전체 검색</button>${btn('resetFilters','초기화')}</div></details>`:'')+'</form>';
}
const focuses=[['balanced','균형'],['attacking','공격'],['defending','수비'],['technique','기술'],['fitness','체력'],['rest','휴식']];
const tactics={mentality:['성향',[[-1,'수비'],[0,'균형'],[1,'공격']]],press:['압박',[[0,'낮게'],[1,'보통'],[2,'강하게']]],tempo:['템포',[[0,'느리게'],[1,'보통'],[2,'빠르게']]],width:['폭',[[0,'좁게'],[1,'보통'],[2,'넓게']]],line:['수비선',[[-1,'낮게'],[0,'보통'],[1,'높게']]],passing:['패스',[[0,'짧게'],[1,'혼합'],[2,'길게']]],focus:['집중',[[0,'균형'],[1,'측면'],[2,'중앙']]],transition:['수비 전환',[['balanced','균형'],['counterpress','즉시 압박'],['regroup','복귀']]],attackPattern:['공격 전개',[['balanced','균형'],['halfSpace','하프스페이스'],['underlap','언더랩'],['switchPlay','측면 전환'],['cutback','컷백'],['falseNine','펄스 나인'],['deepPivot','후방 플레이메이커']]],finalBall:['마무리',[['balanced','균형'],['cutback','컷백'],['earlyCross','얼리 크로스'],['throughBall','침투 패스'],['lateRun','2선 침투']]]};

let focusSlot=1,phase='Attack',speed=1,planIndex=0;
function updateBoard(){
 const d=live,slot=d.slots[focusSlot];
 const name=i=>d.rows.find(p=>p.id===d.xi?.[i])?.name||'공석';
 $('#movement').innerHTML=`<div class="tools">${select('role', [['attack','공격 임무'],['balanced','지원 임무'],['defend','수비 임무']],d.roles?.[focusSlot]||'balanced')}${select('actor',d.slots.map((s,i)=>[i,(i+1)+'. '+name(i)+' · '+s.Role]),focusSlot)}${Object.entries({Attack:'공 소유 시',Finish:'마무리 시',Defend:'수비 시'}).map(([k,v])=>btn('phase:'+k,v,phase===k?'accent':'')).join('')}</div>
 <div class="scheme"><div><p class="muted">선수를 선택한 뒤 피치를 눌러 목표 위치를 정하세요. 공격 방향 →</p><div class="stadium director" id="move-field"><svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" viewBox="0 0 100 100" preserveAspectRatio="none">${d.slots.map((x,i)=>`<line x1="${x[phase==='Defend'?'Attack':'Defend'].X}" y1="${x[phase==='Defend'?'Attack':'Defend'].Y}" x2="${x[phase].X}" y2="${x[phase].Y}" stroke="${i===focusSlot?'#d3ff73':'#ffffff60'}" stroke-width=".4" stroke-dasharray="1 1"/>`).join('')}</svg>${d.slots.map((s,i)=>`<button class="marker ${i===focusSlot?'picked':''}" style="left:${Math.max(5,Math.min(95,s[phase].X))}%;top:${Math.max(6,Math.min(92,s[phase].Y))}%" data-act="focusSlot:${i}">${i+1}<span>${esc(name(i))}</span></button>`).join('')}</div></div>
 <div><h2>${esc(name(focusSlot))} · ${slot.Role}</h2>${instructions(focusSlot,true)}</div></div>`;
}
document.addEventListener('change',e=>{if(e.target.id==='actor'){focusSlot=Number(e.target.value);updateBoard()}});
document.addEventListener('click',e=>{
 if(e.target.id!=='move-field')return;if(phase==='Finish')return note('마무리 위치는 공격 지시에서 계산됩니다.');
 const r=e.target.getBoundingClientRect(),axis=phase==='Defend'?'Defend':'Attack';
 const x=Math.max(5,Math.min(95,Math.round(100*(e.clientX-r.left)/r.width))),y=Math.max(5,Math.min(95,Math.round(100*(e.clientY-r.top)/r.height)));
 $('#editor-'+axis+'X').value=x;$('#editor-'+axis+'Y').value=y;
 const b=$('#move-field .picked');b.style.left=x+'%';b.style.top=y+'%';note('개인 지시 저장을 누르면 위치가 적용됩니다.');
});
function board(d){
 live=d;
 const m=d.live;
 if(m?.Minute===90)playing=false;
 const controls=Object.entries(tactics).map(([key,[label,items]])=>'<label>'+label+select('t-'+key,items,d[key]||d.tactics[key[0].toUpperCase()+key.slice(1)]||0)+'</label>');
 const edits=controls.slice(0,m?10:7).join(''),phaseEdits=controls.slice(7).join('');
 const library=m?'':box('전술 보관함',`<div class="tools">${select('planIndex',d.plans.map((name,i)=>[i,name||'빈 전술 '+(i+1)]),planIndex)}<input type="text" maxlength="40" id="planName" placeholder="전술 이름" value="${esc(d.plans[planIndex])}">${btn('plan:save','현재 전술 저장')+btn('plan:load','불러오기')}</div>`);
 const presetsPanel=m?'':box('전술 프리셋',`<p>포메이션과 팀 지시를 적용하고 선발을 다시 선택합니다. 저장한 개인 지시는 유지됩니다.</p><div class="preset-row">${Object.entries(presets).map(([key,v])=>btn('preset:'+key,v.preset)).join('')}</div><label>주장 선임${select('captain-select',d.rows.filter(p=>p.own).map(p=>[p.id,p.name+' · '+p.pos]),o.captain)}</label>`);
 const banner=m?box('','<div class="kicker">'+m.Minute+'′ &nbsp; / &nbsp; 점유율 '+m.Possession+'% · xG '+m.XG.map(x=>x.toFixed(2)).join(' – ')+'</div><div class="score">'+esc(d.home)+'<b>'+m.HG+' : '+m.AG+'</b>'+esc(d.away)+'</div>'+(m.Minute<90?select('speed',[[1,'1배속'],[2,'2배속'],[4,'4배속'],[8,'8배속']],speed)+' '+btn('play',playing?'일시정지':'재생','accent')+' '+btn('minutes:1','1분')+' '+btn('minutes:15','15분')+' '+btn('minutes:'+Math.max(1,45-m.Minute),'전반 종료',m.Minute<45?'secondary':'hidden')+' '+btn('minutes:90','종료까지')+' '+btn('auto','자동 교체 '+(m.Auto?'켜짐':'꺼짐')):btn('match','결과 반영','accent'))+'<p>'+(m.Goals||[]).map(g=>g.Minute+'′ '+esc(d.names[g.Player])).join(' · ')+'</p>','hero'):'';
 return banner+(m?pitchView(d):'')+'<div class="cols">'+box(m?'선수 선택 · 교체':'선수 선택 · 선발 변경',formation(d)+(m?(m.Changes||[]).map(v=>line(v.Minute+'′ '+(d.names[v.Out]||v.Out),'→ '+esc(d.names[v.In]||v.In))).join(''):btn('select','자동 선발'))) +box('전술 지시',(!m?'<label>포메이션'+select('t-formation',d.forms,d.tactics.Formation)+'</label>':'')+edits)+'</div>'+presetsPanel+(m?'':library+box('움직임 설계','<div class="phase-tools">'+phaseEdits+'</div><div id="movement"></div>'));
}
const facility={training:'훈련장',recovery:'회복 시설',stadium:'경기장',coach:'코치',medic:'의료진',youth:'유소년 시설',scout:'스카우트'};
const replyLabels={approval:'매각 승인 대기',counter:'역제안',signed:'계약 완료',invalid:'등록 불가',declined:'협상 종료'};
async function content(){
 if(page==='overview'){catalog??=(await read('catalog')).data;return overview()}
 if(page==='settings')return box('커리어 관리',btn('save','지금 저장')+' '+btn('backup','Go 백업 내보내기')+' '+btn('restore','Go 백업 열기')+' '+btn('import','0.3.25 JSON 가져오기')+' '+btn('picker','새 커리어')+' '+btn('youth-window','유스 운영실 열기')+'<p class="note">명령은 자동 저장됩니다. 0.3.25에서 내보낸 JSON을 사용하세요. 진행 중인 경매는 취소됩니다.</p>');
 if(page==='history')return await honours()+btn('reports','경기 리포트')+box('시즌 기록',(o.history||[]).map((_,i)=>line((o.season-o.history.length+i)+' 시즌',btn('history:'+i,'결산 보기'))).join('')||'첫 시즌이 끝나면 여기에 기록됩니다.')+box('이번 시즌',games(o.results||[]));
 if(page==='cups')filter.value||='champions';
 const d=await query(page==='market'?'market.players':page,filter);
 if(page==='tactics'||page==='live')return board(d);
 if(page==='league')return box('리그 탐색',select('division',d.names.map((name,i)=>[i,name]),d.league))+`<section class="panel"><div class="panel-head"><h2>${o.season} ${esc(d.names[d.league])}</h2><span class="muted">${d.rows.length}개 구단</span></div>${leagueTable(d)}</section>`+leagueExtras(d);
 if(page==='cups')return cupsPage(d);
 if(page==='office')return `<section class="metrics">${metric('구단 가용 자금',amount(o.balance-o.reserved),'계좌 잔액 '+cash(o.balance),'wallet')}${metric('주간 수입',amount(o.income),'홈 경기 입장료 별도','league')}${metric('개인 주급 한도',amount(d.wageLimit),'선수 1명 기준','squad')}${metric('총 주급 한도',amount(d.payrollLimit),'전체 선수단 기준','squad')}</section>`+await financialPanel(0)+box('주간 운영 전망',line('홈 리그 경기 주간 수입',cash(o.income+d.gate))+line('원정 리그 경기 주간 수입',cash(o.income))+line('이적 제안 예약금',cash(o.reserved))+line('감독과 단장',btn('staff:0','인사 관리')))+'<div class="cols">'+box('시설과 스태프',Object.entries(d.levels).map(([k,n])=>line((facility[k]||k)+' · Lv. '+n,d.costs[k]?btn('upgrade:'+k,cash(d.costs[k])+' 투자'):'최대')).join(''))+box('최근 입출금',table(['주차','항목','금액'],(d.entries||[]).reverse().map(v=>[v.Tick%52+1,({income:'주간 수입',gate:'입장료',payroll:'급여',expense:'구단 지출',transfer:'이적료',loan:'임대료',compensation:'보상금'})[v.Kind],cash(v.Amount)])))+'</div>';
 if(page==='inbox'){
  offers=d.replies||[];
  return box('제출한 제안',table(['선수','이적료'],(d.queue||[]).map(v=>[btn('player:'+v.Player,'선수 '+v.Player),cash(v.Fee)])))+box('이번 주 협상',table(['선수','구단','금액','상태',''],offers.map(({player,team,reply:r},i)=>[btn('player:'+r.Deal.Player,player),esc(team),cash(r.Ask||r.Deal.Fee)+(r.Deal.Kind==='loan'?' · 임대 / 옵션 '+cash(r.Deal.BuyOption):''),replyLabels[r.Status],r.Status==='approval'?btn('approve:'+i,'매각 승인'):r.Status==='counter'?btn('counter:'+i,'인상 제안'):''])));
 }
 let top='';
 if(page==='training')top=box('주간 훈련 계획','<div class="tools">'+select('focus',focuses,o.training)+select('intensity',[[0,'가볍게'],[1,'보통'],[2,'강하게']],o.intensity)+btn('training','적용','accent')+'</div>');
 if(page==='market')top=`<section class="panel market-strip">${icon('wallet')}<div><small>사용 가능 예산</small><strong>${amount(o.balance-o.reserved)}</strong></div><div class="grow">주간 협상 · 대기 ${o.queued}건<p>구단 합의 후 선수가 선택합니다. 매각은 직접 승인하세요.</p></div>${btn('page:inbox','협상함 →')}</section>`;
 if(page==='scouting')top=box('조사와 관심 선수','이적시장에서 선수 조사를 의뢰하면 1~2주 뒤 잠재력이 공개됩니다.');
 if(page==='youth')top=await academyPanel()+officeRules(await query('macro'))+box('유스 계약','첫 콜업까지 주급 0원 · 콜업 시 사전 약정 주급으로 3년 계약<p>'+btn('youth-fa','유스 FA 찾기')+' '+btn('youth-window','운영실 열기')+'</p>');
 const label={squad:'스쿼드 관리',youth:'유스·임대 성적 한눈에 보기',market:'선수 탐색',scouting:'관심 선수',training:'컨디션 관리'}[page];
 return top+`<div class="tools">${btn('compare','선수 비교 ('+compared.length+'/3)')}${btn('transactions','거래 내역')}${page==='squad'?Array.from({length:o.archives},(_,i)=>btn('past:'+i,'지난 기록 '+(i+1))).join(''):''}</div><section class="panel"><div class="panel-head"><div><h2>${label} <span class="count">${d.count}명</span></h2>${page==='squad'&&d.rows.length?`<p class="muted">표시 선수 평균 ${avg(d.rows,'age')}세 · 주급 합계 ${cash(d.rows.reduce((a,p)=>a+(p.wage||0),0))}</p>`:''}</div>${page==='squad'?btn('select','베스트 11 자동 선발'):''}</div>${filters()}${roster(d,true)}</section>`;
}
async function render(){
 const token=++serial;
 const r=await read('overview');
 if(token!==serial)return;
 o=r.data;rev=r.revision;
 if(o.empty||picker)return choose();
 if(page==='live'&&!o.live)page='overview';
 const body=await content();
 if(token===serial){
  const focused=document.activeElement?.id,top=window.scrollY;
  const old=new Map([...document.querySelectorAll('[data-dot]')].map(el=>[el.dataset.dot,[el.style.left,el.style.top]]));
  shell(body);if($('#cupViewer'))$('#cupViewer').onchange=async ev=>{filter.value=ev.target.value;await render()};if(page==='tactics')updateBoard();
  for(const el of document.querySelectorAll('[data-dot]')){
   const start=old.get(el.dataset.dot);
   if(start)el.animate([{left:start[0],top:start[1]},{left:el.style.left,top:el.style.top}],{duration:320/speed})
  }
  if(focused)document.getElementById(focused)?.focus({preventScroll:true});
  window.scrollTo(0,top);
 }
}
function terms(p){
 const wage=input('wage',Math.max(p.wage||0,p.ask)/10000,.01);
 const years=input('years',4);
 const base='<label>주급 (억) '+wage+'</label><label>계약 기간 (년) '+years+'</label>';
 if(p.own){
  if(p.loan)return '임대 중 · 원소속 계약 유지';
  if(p.youth)return line('약정 주급 '+cash(p.agreed),btn('contract:callup','1군 콜업 · 3년','accent')+' '+btn('lend','운영실 조건으로 임대 제안')+' '+btn('contract:release','방출'));
  return (p.active?`<div class="tools">${btn('talk','개인 면담')}${p.listing?btn('listing:','명단 해제'):''}</div><label>최저 수령액 (억)${input('floor',p.minimum/10000,.01)}</label>${btn('listing:transfer','판매 명단')} ${btn('listing:loan','임대 명단')} <small>${p.listing==='transfer'?'판매 중':p.listing?'임대 제안 모집 중':''} · 매각 전 직접 승인</small>`:'')+base+'<p id="estimate"></p>'+btn('contract:renew','재계약')+' '+(p.demoted?btn('contract:return','1군 복귀'):p.age<=23?btn('contract:demote','유스 배치'):'')+' '+btn('contract:release','방출')+' '+(p.active?btn('captain','주장 지정'):'');
 }
 if(p.loan)return p.team===0&&p.terms.Terms.BuyOption?base+btn('contract:option',cash(p.terms.Terms.BuyOption)+' 완전이적'):'임대 중';
 return (p.reserve?btn('contract:promote','모구단 승격'):'')+(!p.free?'<label>이적료 (억) '+input('fee',p.value/10000,.01)+'</label>':'')+base+btn('offer:senior',p.free?'FA 제안':'이적 제안','accent')+' '+(p.age<=23?btn('offer:youth','유스 계약 제안'):'')+(!p.free?'<hr><label>임대료 (억) '+input('loanfee',p.value*.15/10000,.01)+'</label><label>완전이적 옵션 (억, 0이면 없음) '+input('option',0,.01)+'</label>'+btn('offer:loan','임대 제안 · 450분'):'');
}
async function profile(id){
 player=await query('player',{player:id});
 const p=player;
 dialog(p.name+' · '+p.club,tiles([['포지션',p.pos],['나이',p.age],['OVR',p.ovr],['잠재력',p.potential??'미조사']])+box('시즌 기록',p.minutes+'분 · '+p.goals+'골 · 체력 '+p.fitness+'% · 사기 '+p.morale+'<p>평가액 '+cash(p.value)+' · 요구 주급 '+cash(p.ask)+(p.end?' · 계약 만료 '+p.end+'년':'')+'</p>'+btn('watch',p.watch?'관심 해제':'관심 등록')+' '+(!p.own&&!p.scout?btn('scout','조사 의뢰 · '+cash(p.scoutCost)+' · '+p.scoutWeeks+'주'):''))
 +box('시즌별 상세 기록',btn('records:'+id,'선수 이력 보기'))+box('계약 및 등록',terms(p))+box('세부 능력','<div class="skill-grid">'+Object.entries(p.skills).map(([k,v])=>`<div><span>${esc(skillLabels[k]||k)}</span><meter max="110" value="${Number(v)}"></meter><b>${Number(v)}</b></div>`).join('')+'</div>'));
 estimate();
}
function estimate(){
 if($('#estimate'))$('#estimate').textContent='현재 만료 '+player.end+'년 · 제안 만료 '+(o.season+num('years'))+'년 · 정규 40주 급여 '+cash(money('wage')*40);
}
document.addEventListener('input',e=>{if(['wage','years'].includes(e.target.id))estimate()});
function chooseSlot(i){
 const xi=live.xi,match=live.live;
 const removed=match?.Removed[match.Home===0?0:1]||[];
 const rows=live.rows.filter(p=>!p.injury&&!p.ban&&p.id!==xi[i]&&!removed.includes(p.id)&&(!match||!xi.includes(p.id)));
 dialog('선수 변경 · '+live.slots[i].Role,btn('instruction:'+i,'개인 지시 및 목표 위치')+table(['이름','포지션','OVR','체력',''],rows.map(p=>[esc(p.name),p.pos,p.ovr,p.fitness+'%',btn('swap:'+i+':'+p.id,xi.includes(p.id)?'위치 교환':'투입')])));
}
const num=id=>Number($('#'+id)?.value||0),money=id=>Math.round(10000*num(id));
async function click(action){
 if(busy)return;
 const [key,v,w]=action.split(':'),n=Number(v);
 if(key!=='play')playing=false;
 if(key==='nation'||key==='division'){
  if(key==='nation'){nation=v;division=1}else division=n;
  $('#find-club').value='';return pickerList()
 }
 if(key==='help')return dialog('플레이 가이드',box('경기 준비','전술 보드에서 선수를 눌러 선발을 교체하거나 개인 지시를 저장하세요. 다음 경기 진행으로 직접 관전하거나 연속 진행으로 여러 주를 넘길 수 있습니다.')+box('영입과 저장','선수 이름을 눌러 조사하거나 계약을 제안하세요. 제안은 주간 진행 때 처리하며 매각은 협상함에서 직접 승인합니다. 변경 사항은 자동 저장됩니다.'));
 if(key==='page'){modal.close();page=v;filter=v==='squad'?{sort:'pos'}:v==='youth'?{view:'stats'}:{};window.scrollTo(0,0);return render()}
 if(key==='close'){modal.close();return}
 if(key==='refresh')return render();
 if(key==='picker'||key==='back'){picker=key==='picker';return render()}
 if(key==='new'||key==='import'||key==='restore'){
  if(!o.empty&&!confirm('현재 Go 커리어를 교체할까요? 기존 0.3.25 저장은 유지됩니다.'))return;
  return send(key,{club:n},office?'youth':'overview');
 }
 if(key==='youth-window'){window.open('touchline://app/youth-office.html');return}
 if(key==='youth-fa'){page='market';filter={filter:'youth'};return render()}
 if(key==='list'){filter.page=n;return render()}
 if(key==='cupPlan')return send('cupPlan',{number:num('cup-rotation'),value:$('#cup-approach').value});
 
 if(key==='pastReports')return reports(false,(await query('history',{number:n})).reports||[]);
 if(key==='records'){
  const rows=await query('records',{player:n});
  return dialog(player.name+' · 완료 시즌',btn('player:'+n,'선수 정보')+table(['연도','구단','경기','선발','교체','분','골','도움','슛','유효','무실점','컵 득점'],rows.map(r=>[r.Season,esc(r.ClubName),r.Appearances,r.Starts,r.SubIn,r.Minutes,r.Goals,r.Assists,r.Shots,r.OnTarget,r.CleanSheets,r.CupGoals])));
 }
 if(key==='staff'){
  const {current:c,pool,hires}=await query('staff',{club:n});
  const style=p=>p.Style||({balanced:'균형',youth:'유스 중심',winNow:'윈나우',win_now:'윈나우',rebuild:'리빌딩',value:'가성비'})[p.Investment]||p.Investment;
  const title=r=>r==='coach'?'감독':'단장';
  const details=(r,p)=>box(r,(p.Name?line(p.Name,esc(style(p))+' · 능력 '+p.Ability):'직접 운영')+((p.Career||[]).length?table(['부임','경기','승점','최고 순위'],p.Career.map(h=>[h.From,h.Played,h.Points,h.BestRank||'—'])):''));
  const effects=['코칭 +1','코칭 +2','코칭 +3','23세 이하 조사 1주 · 비용 절반','조사 비용 30% 할인','모든 조사 1주'];
  return dialog('감독과 단장',details('감독',c.Coach)+details('단장',c.Director)+(n===0?
   box('선임 후보','코칭은 최대 5레벨입니다. 선임비는 한 번 지급하며 같은 직책의 기존 인사를 교체합니다.'+table(['직책','이름','능력','성향','효과','선임비',''],pool.map((h,i)=>[title(h.Role),esc(h.Officer.Name),h.Officer.Ability,esc(style(h.Officer)),effects[i],cash(h.Fee),h.Officer.Name===(h.Role==='coach'?c.Coach:c.Director).Name?'재직 중':btn('hire:'+i+':'+h.Role,'선임')])))+
   box('선임 이력',table(['시즌','진행 주','직책','이름','비용'],(hires||[]).map(h=>[h.Season,h.Week,title(h.Role),esc(h.Officer.Name),cash(h.Fee)]))):''));
 }
 if(key==='hire'&&confirm('표시된 선임비를 지급하고 교체할까요?'))return send('hire',{number:n,field:w},'office');
 if(key==='comparePick'){
  if(compared.includes(n))compared=compared.filter(id=>id!==n);
  else if(compared.length<3)compared.push(n);else return note('최대 3명입니다.');
  return render()
 }
 if(key==='compare'){
  if(compared.length<2)return note('선수 이름 앞의 ＋로 두 명 이상 선택하세요.');
  const ps=await Promise.all(compared.map(player=>query('player',{player})));
  return dialog('선수 비교',table(['항목',...ps.map(p=>esc(p.name))],Object.entries({age:'나이',ovr:'OVR',potential:'잠재력',value:'시장 가치',ask:'요구 주급',minutes:'출전 분',goals:'골',...skillLabels}).map(([k,label])=>[label,...ps.map(p=>['value','ask'].includes(k)?cash(p[k]):p[k]??p.skills[k]??'—')])));
 }
 if(key==='listing')return send(key,{player:player.id,field:v,deal:{fee:v?money('floor'):0}});
 if(key==='development'){
  const d=(await query('academy')).players.find(p=>p.id===n);
  return dialog(d.name+' · 성장 이력',table(['시즌','주','OVR','성장','상태','출전 분','골'],d.series.map(r=>[r.Season,r.Week,r.Rating,`<meter min="0" max="110" value="${r.Rating}"></meter>`,r.Sold?'이적 후':r.Loan?'임대':'소속',r.Minutes,r.Goals])))
 }
 if(key==='talk')return send(key,{player:player.id}).then(()=>note('면담 완료 · 사기 최대 3 상승'));
 if(key==='past'){
  const data=await query('seasonPlayers',{number:n});
  return dialog('시즌별 구단 기록',table(['시즌','선수','경기','선발','분','골','도움','슛','유효','무실점'],data.map(({name,record:r})=>[r.Season,esc(name),r.Appearances,r.Starts,r.Minutes,r.Goals,r.Assists,r.Shots,r.OnTarget,r.CleanSheets])));
 }
 if(key==='transactions'){
  const data=await query(key);return dialog('이번 시즌 거래 내역',table(['주','선수','거래','출발','도착','금액'],data.reverse().map(({name,deal:d,from,to})=>[d.Tick%52+1,esc(name),esc(d.Kind),d.Kind==='sign'?'FA':esc(from),d.Kind==='release'?'FA':esc(to),cash(d.Fee+d.Compensation)])))
 }
 if(key==='player')return profile(n);
 if(key==='finances')return dialog('구단 분석',await financialPanel(n)+btn('club:'+n,'선수단'));
 if(key==='club'){const d=await query('club',{club:n});return dialog('구단 선수단',btn('staff:'+n,'감독과 단장')+btn('finances:'+n,'재정과 성과')+roster(d))}
 if(key==='history'){const d=await query('history',{number:n});return dialog(d.season+' 결산',tiles([['기초 잔액',cash(d.account.Opening)],['기말 잔액',cash(d.account.Closing)]])+btn('pastReports:'+n,'당시 경기 리포트')+(d.standings?leagueTable({rows:d.standings.sort((a,b)=>a.rank-b.rank)}):'')+box('컵 우승팀',Object.entries(d.winners||{}).map(([k,v])=>line(k,esc(v))).join(''))+games(d.results||[]))}
 if(key==='play'){
  playing=!playing;
  if(!playing)return render();
  while(playing&&page==='live'&&live.live.Minute<90){
   await send('minutes',{number:1});
   await new Promise(resolve=>setTimeout(resolve,360/speed));
  }
  return;
 }
 if(key==='instruction')return instructions(n);
 if(key==='order'||key==='applySlot'){
  const order={};for(const el of (key==='order'?modal:$('#edit-order')).querySelectorAll('select,input'))order[el.id.replace(/^editor-/,'')]=el.type==='number'?(el.value===''?null:Number(el.value)):el.value;
  return send('order',{number:n,order});
 }
 if(key==='plan')return send('plan',{field:v,number:planIndex,value:$('#planName').value.trim()||'전술 '+(planIndex+1)});
 if(key==='preset')return send('preset',{tactics:presets[v]});
 if(key==='phase'){phase=v;updateBoard();return}
 if(key==='focusSlot'){focusSlot=n;updateBoard();return}
 if(key==='clearSlot'){for(const el of document.querySelectorAll('#edit-order input'))el.value='';return click('applySlot:'+focusSlot)}
 if(key==='slot')return chooseSlot(n);
 if(key==='swap')return live.live?send('sub',{player:live.xi[n],other:Number(w)}):send('lineup',{player:Number(w),number:n});
 if(key==='match'&&!o.live){
  const d=await query('preview');
  return dialog('경기 준비',d.other?tiles([['상대 구단',d.other],['장소',d.home?'홈':'원정'],['상대 포메이션',d.tactics.Formation],['우리 포메이션',o.club.Tactics.Formation]])+btn('page:tactics','전술 점검')+' '+btn('kickoff',d.week===o.week?'킥오프':'이번 휴식 주 진행','accent'):btn('kickoff','일정 진행','accent'))
 }
 if(key==='kickoff'||key==='match'){
  await send('match',{},'live');
  if(!o.live&&key==='match')await reports(true);
  return;
 }
 if(key==='reports')return reports(false);
 if(key==='resetFilters'){filter={};return render()}
 if(key==='batchStart')return runWeeks(num('duration'),$('#unit').value);
 if(key==='batch')return dialog('연속 진행',select('unit',[['games','리그 경기 수'],['weeks','주 단위']],'games')+input('duration',4)+btn('batchStart','진행 시작','accent')+'<p>경기와 협상을 자동으로 처리합니다.</p>'+[4,10,40].map(i=>btn('weeks:'+i,i===40?'시즌 종료까지':i+'주')).join(' '));
 if(key==='weeks'&&n>1)return runWeeks(n,'weeks');
 if(key==='season'&&!confirm('여름 시장의 남은 주를 자동 진행한 후 다음 시즌으로 넘어갑니다. 만료 계약을 확인하셨나요?'))return;
 if(key==='training')return send(key,{value:$('#focus').value,number:num('intensity')});
 if(key==='rules'||key==='macro'){
  const macro={};for(const el of document.querySelectorAll('details input, details select'))macro[el.id]=el.type==='checkbox'?el.checked:el.tagName==='SELECT'?el.value:Number(el.value);
  return send(key,{macro});
 }
 if(key==='lend')return send(key,{player:player.id},'youth');
 if(key==='upgrade')return send(key,{field:v});
 if(['scout','watch','captain'].includes(key))return send(key,{player:player.id});
 if(key==='contract'){
  if(v==='release'&&!confirm(player.name+' 선수를 방출할까요?'))return;
  const deal={kind:v,player:player.id,from:player.owner};
  if(v==='renew'||v==='option'){deal.wage=money('wage');deal.years=num('years')}
  if(v==='option')deal.fee=player.terms.Terms.BuyOption;
  return send(key,{deal});
 }
 if(key==='offer'){
  const deal={kind:player.free?'sign':'transfer',player:player.id,from:player.owner,fee:money('fee'),years:v==='youth'?0:num('years'),wage:money('wage'),youth:v==='youth'};
  if(v==='loan')Object.assign(deal,{kind:'loan',fee:money('loanfee'),wage:0,years:1,minutes:450,buyOption:money('option')});
  return send(key,{deal},'inbox');
 }
 if(key==='approve'||key==='counter'){
  const r=offers[n].reply;
  if(key==='approve'&&!confirm('제시된 조건으로 선수 매각을 승인할까요?'))return;
  return send(key==='approve'?'approve':'offer',{deal:{...r.Deal,Fee:r.Ask||r.Deal.Fee}});
 }
 return send(key,{number:n||0},key==='season'?'overview':page);
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b){e.preventDefault();click(b.dataset.act).catch(fail)}});
document.addEventListener('input',e=>{if(e.target.id==='find-club')pickerList()});
document.addEventListener('change',e=>{
 const {id,value}=e.target;
 if(e.target.closest('#filters')&&id!=='search'&&e.target.type!=='number')$('#filters').requestSubmit();
 if(id==='role')send('role',{number:focusSlot,value}).catch(fail);if(id==='speed')speed=Number(value);if(id==='planIndex'){planIndex=Number(value);$('#planName').value=live.plans[planIndex]}
 if(id==='captain-select')send('captain',{player:Number(value)}).catch(fail);
 if(id==='division'){filter={league:Number(value)};refresh()}
 if(id.startsWith('t-')){playing=false;send('tactic',{field:id.slice(2),value,number:Number(value)||0}).catch(fail)}
});
document.addEventListener('submit',e=>{
 e.preventDefault();filter=Object.fromEntries([...e.target.querySelectorAll('input,select')].map(el=>[el.id,el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value]));filter.advanced=!!$('#filters details')?.open;refresh();
});
refresh();
function officeRules({rules:r,report:v}){
 const fields={Auto:'매주 자동 실행',FAEnabled:'FA 유스 영입',FAMaxAge:'영입 최대 나이',FAMinOvr:'최소 OVR',FAMinPotential:'최소 잠재력',LoanEnabled:'유스 임대',LoanMode:'임대 기준',LoanMaxPotential:'잠재력 상한',LoanAge:'임대 나이',LoanMinutes:'약속 출전시간',LoanWageShare:'원소속팀 급여 부담률 (%)',RequireOption:'완전이적 옵션 포함'};
 return box('유스 영입 · 임대 자동화','<p>최근 실행에서 FA 제안 '+v.Offers+'건 · 임대 제안 '+v.Loans+'건 · 대기 '+v.Waiting+'명</p><details><summary>자동화 조건 '+(r.Auto?'· 자동 실행 중':'· 수동')+'</summary>'+
 Object.entries(fields).map(([k,label])=>'<label>'+label+(typeof r[k]==='boolean'?'<input id="'+k+'" type="checkbox" '+(r[k]?'checked':'')+'>':k==='LoanMode'?select(k,[['either','하나 이상'],['both','모두'],['age','나이'],['potential','잠재력']],r[k]):input(k,r[k]))+'</label>').join('')+
 '<p>옵션을 포함하면 임차 구단이 완전이적을 선택할 수 있습니다. 제안은 주간 협상에서 처리됩니다.</p>'+btn('rules','조건 저장')+' '+btn('macro','저장 후 제안 등록','accent')+'</details>');
}
function pitchView(d){
 const m=d.live;
 const dots=d.pitch.map(p=>'<i title="'+esc(d.names[p.Player])+'" class="'+(p.Club===m.Home?'home':'away')+(m.Minute&&p.Player===m.LastAction.Player?' ball':'')+'" style="left:'+p.X+'%;top:'+p.Y+'%">'+esc(d.names[p.Player]?.split(' ').at(-1))+'</i>').join('');
 return box('경기 배치','<div class="stadium">'+dots+'</div><div class="line"><span class="grow">● '+esc(d.home)+' →</span><span>← '+esc(d.away)+' ●</span></div>');
}
function instructions(i,inline=false){
 const o=live.slots[i].Order;
 const fields={
 Movement:['움직임',{hold:'자리 유지',overlap:'오버랩',invert:'안쪽 이동',channel:'채널 침투',roam:'자유 이동'}],
 Runs:['전진',{hold:'후방 대기',support:'상황에 맞춰',forward:'적극 전진'}],
 Passing:['패스',{short:'짧게',mixed:'혼합',direct:'직선'}],
 Pressing:['압박',{contain:'지역 지키기',normal:'균형',intense:'적극 압박'}],
 Dribbling:['드리블',{safe:'패스 우선',balanced:'균형',takeOn:'돌파'}],
 Shooting:['슈팅',{patient:'좋은 기회만',balanced:'균형',often:'적극 슈팅'}],
 Crossing:['크로스',{low:'낮게',mixed:'혼합',high:'높게'}],
 Marking:['수비',{zonal:'지역',tight:'밀착',cover:'뒷공간'}]};
 const controls=Object.entries(fields).map(([k,[label,choices]])=>'<label>'+label+select(k,Object.entries(choices),o[k])+'</label>').join('')+'<p>목표 좌표 5~95 · 비워 두면 자동</p>'+['AttackX','AttackY','DefendX','DefendY'].map(k=>'<label>'+(k.startsWith('A')?'공격':'수비')+' '+k.at(-1)+input(k,o[k]??'')+'</label>').join('');
 if(inline)return '<div id="edit-order" class="order-grid">'+controls.replaceAll('id="','id="editor-')+'</div>'+btn('applySlot:'+i,'개인 지시 저장','accent')+' '+btn('clearSlot','위치 초기화');
 dialog('개인 지시 · '+live.slots[i].Role,box('',controls)+btn('order:'+i,'저장','accent'));
}

async function runWeeks(n,unit){
 if(!Number.isInteger(n)||n<1||n>o.weeks*3)throw Error('진행할 수를 확인하세요.');
 busy=true;let stopped=false,count=0;
 dialog('연속 진행','<p id="count"></p><button class="primary" id="stop">이번 주 저장 후 중지</button>');
 $('#stop').onclick=()=>{stopped=true;$('#stop').disabled=true};
 try{
  while(!stopped&&count<n&&o.week<o.weeks){
   $('#count').textContent=`${count} / ${n} · ${o.week+1}주차 처리 중`;
   const prev=o.club.Played,r=await api.command('weeks',{number:1},rev);
   if(r.error)throw Error(r.error);
   rev=r.revision;o=await query('overview');count+=unit==='games'?o.club.Played-prev:1;
  }
 }finally{busy=false;modal.close();await render()}
 note(`${count}${unit==='games'?'경기':'주'} 진행 · 저장 완료`);
}
modal.addEventListener('cancel',e=>{if(busy){e.preventDefault();$('#stop')?.click()}});

async function reports(last,archive){
 const list=(archive||await query('reports')||[]).reverse();
 dialog('경기 리포트', (last?list.filter(r=>r.Week===list[0]?.Week):list).map(r=>box((r.Week+1)+'주 · '+(r.Cup?'컵':'리그')+' · '+r.Home+' '+r.HG+' – '+r.AG+' '+r.Away,line('슈팅',r.Shots.join(' / '))+line('유효 슈팅',r.Target.join(' / '))+(r.Live?line('기대 득점',r.XG.map(x=>x.toFixed(2)).join(' / ')):'')+esc((r.Goals||[]).join(' · ')))).join('')||'경기 기록이 없습니다.');
}

async function academyPanel(){
 const d=await query('academy'),rows=d.players||[],teams=(d.teams||[]).sort((a,b)=>b.t.Pts-a.t.Pts||(b.t.GF-b.t.GA)-(a.t.GF-a.t.GA));
 const current=d.season===o.season;
 const destinations=new Map();let offered=0,sold=0;
 const data=rows.map(p=>{
  const r=p.series.at(-1),l=p.series.find(v=>v.Loan),v=p.record;
  if(p.series.some(v=>v.Option))offered++;
  if(r.Exercised)sold++;
  if(r.Loan)destinations.set(p.club,(destinations.get(p.club)||0)+1);
  return [btn('development:'+p.id,p.name,'player-name'),r.Sold?'이적 · '+esc(p.club):r.Loan?'임대 · '+esc(p.club):'소속',r.Rating,r.Rating-p.series[0].Rating,l?r.Rating-l.Rating:'—',v?.Minutes||0,v?.Goals||0,v?.Assists||0,r.Minutes,r.Goals,r.Exercised?'행사':r.Option?'약정':'—']
 });
 const content=teams.length?table(['순위','구단','경기','승','무','패','득실','승점'],teams.map(({name,t},i)=>[i+1,esc(name),t.Played,t.Wins,t.Draws,t.Losses,t.GF-t.GA,t.Pts]))+'<details><summary>라운드별 결과</summary>'+games(d.results||[])+'</details>':'';
 return (o.club.IsReserve?'':box('유소년 선발','매 시즌 5명 · 골키퍼 1명, 수비수 1명, 미드필더 2명, 공격수 1명'))+box('유스리그 · '+(teams.length?d.season+' 시즌 '+d.round+'/14경기':d.eligible+'/11명'),'<p>8팀 홈·원정 14경기 · 360분마다 성장 판정 · 11명 미만은 몰수패</p>'+(current?'':btn('join','유스리그 참가하기','accent'))+content)+box('성장과 임대 추적',line('옵션 행사 선수 / 옵션 약정 경험 선수',sold+' / '+offered+' <meter max="'+Math.max(1,offered)+'" value="'+sold+'"></meter>')+line('현재 임대처',[...destinations].map(([club,n])=>esc(club)+' '+n+'명').join(' · ')||'없음')+table(['선수','상태','OVR','추적 후','첫 임대 후','유스 분','골','도움','리그 분','골','옵션'],data));
}

async function financialPanel(club){
 const d=await query('projection',{club}),t=d.totals;
 const goal=({title:'우승 도전',promotion:'승격',survival:'잔류',develop:'육성',stable:'안정'})[d.objective]||'전력 기준';
 const result=!d.played?'개막 전':(d.rank<=d.target?'목표권':'목표까지 '+(d.rank-d.target)+'계단');
 const trade=(t.transfer||0)+(t.loan||0)+(t.compensation||0);
 return '<div class="cols">'+box(d.name+' · 시즌 재정 전망',
 line('계좌 잔액',cash(d.balance))+line('주간 급여 · 임대 분담 포함',cash(d.wages))+line('주간 수지 · 입장료 제외',cash(d.margin))+line('남은 홈 리그 '+d.home+'경기',cash(d.gate*d.home))+line('남은 '+d.left+'주 후 예상 잔액','<strong id="finance-outlook">'+cash(d.closing)+'</strong>')+'<p class="muted">현재 수입과 급여 유지 가정 · 향후 이적, 투자, 상금 제외</p>')+
 box('이사회 목표와 운영 평가',line(goal+' · 추정 목표 '+d.target+'위 이내','전력 '+d.expected+'위')+line((d.staff.Coach.Name||'감독')+' · '+d.played+'경기',d.played?d.rank+'위 · '+result:result)+line((d.staff.Director.Name||'단장')+' · 거래 순수입',cash(trade))+line('급여 / 정기 수입',d.income?(100*d.wages/d.income).toFixed(1)+'%':'—')+line('시즌말 전망',d.closing<0?'현금 부족 예상':d.margin<0?'입장료에 의존':'정기 수입으로 급여 충당')+esc(d.facilities)+btn('staff:'+club,'인사 이력'))+'</div>'+
 box('이번 시즌 및 다음 시즌 만료 계약 · 시장 주급 기준',line('모두 갱신할 때 40주 급여 증감 추정',cash(d.change*40))+table(['선수','만료','계약 주급','시장 주급'],(d.due||[]).map(v=>[btn('player:'+v.id,v.name),v.end,cash(v.now),cash(v.ask)])));
}

function leagueExtras(d){
 return box('개인 순위 · 현재 소속 기준','<div class="cols">'+Object.entries(d.leaders).map(([title,rows])=>table([title,'구단','기록'],(rows||[]).map(r=>[btn('player:'+r.id,r.name),esc(r.team),r.n]))).join('')+'</div>')+
 box('리그 일정과 결과','<details><summary>지난 경기 ('+(d.results||[]).length+')</summary>'+games((d.results||[]).reverse())+'</details><details><summary>남은 일정 ('+(d.next||[]).length+')</summary>'+games(d.next||[])+'</details>');
}
function cupTitle(c){
 return ({champions:'유럽 챔피언스 컵',europa:'유로파 컵','afc-champions':'아시아 챔피언스 컵','club-world-cup':'클럽 월드컵'})[c.id]||c.title||c.id;
}
function cupBracket(c){
 const weeks=new Map();
 for(const g of c.played||[]){
  const label=(g.week+1)+'주차';
  if(!weeks.has(label))weeks.set(label,[]);
  weeks.get(label).push(g);
 }
 if(c.games?.length)weeks.set('다음 대진',c.games.map(([home,away])=>({home,away})));
 const row=(team,x,y)=>`<span class="${x>y?'winner':''}">${esc(team)}<b>${x??'—'}</b></span>`;
 return '<div class="bracket">'+[...weeks].map(([title,games])=>`<section class="bracket-stage"><h3>${title}</h3>${games.map(g=>`<div class="bracket-match">${row(g.home,g.hg,g.ag)}${row(g.away,g.ag,g.hg)}</div>`).join('')}</section>`).join('')+'</div>';
}
function cupsPage(rows){
 if(!rows.length)return box('컵 대회','진행 중인 대회가 없습니다.');
 const u=rows[0],d=rows.find(c=>c.id===filter.value)||rows.find(c=>c.id==='champions')||u;
 return `<div class="league-browser"><label for="cupViewer">대회 선택</label>${select('cupViewer',rows.map(c=>[c.id,cupTitle(c)]),d.id)}<span>${rows.length}개 대회</span></div>
 <section class="cup-hero ${esc(d.kind)}"><div><div class="eyebrow">${o.season} / ${o.season+1} SEASON</div><h2>${esc(cupTitle(d))}</h2><div class="cup-status"><span>${d.round} / ${d.total} 라운드</span><strong>${d.winner==='미정'?'대회 진행 중':'우승 · '+esc(d.winner)}</strong></div></div><div class="cup-art">${icon('league')}</div></section>
 <section class="panel cup-plan"><div><h2>컵 대회 경기 계획</h2><p>모든 컵 경기에 적용됩니다. 리그 경기 후 자동으로 진행합니다.</p></div><label>선수 기용${select('cup-rotation',[[0,'주전 중심'],[1,'체력·벤치 중심 로테이션']],+u.rotation)}</label><label>경기 접근${select('cup-approach',[['same','리그 전술 유지'],['balanced','균형 있게'],['defensive','수비 후 역습'],['attacking','공격적 압박']],u.approach||'same')}</label>${btn('cupPlan','계획 저장','accent')}</section>
 <div id="draw">${box('대진과 결과',cupBracket(d)+(d.groups||[]).map((rows,i)=>'<h3>'+(i+1)+'조</h3>'+leagueTable({rows})).join(''))}</div>`;
}
async function honours(){
 const list=Object.values(await query('legends')||{}).sort((a,b)=>b.Apps-a.Apps||b.Goals-a.Goals);
 return box('구단 레전드 · Go 기록 시작 이후 리그와 컵',list.length?table(['선수','출장','분','골','도움'],list.slice(0,20).map(v=>[esc(v.Name),v.Apps,v.Minutes,v.Goals,v.Assists])):'첫 공식전 이후 누적 기록이 표시됩니다.');
}
