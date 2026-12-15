'use strict';
const officeGameLock='touchline-career-game';
const officeChannelName='touchline-youth-office-v1';

function officeOverview(s,revision) {
  if(!s?.careerSelected)return null;
  const result=s.youthMacroLast;
  const {free,eligible}=FM.youthMacroTargets(s);
  return {name:s.clubs[0].name,season:s.season,week:s.week,total:s.totalWeeks,summer:s.summerWeek||0,
    revision,enabled:s.youthMacroEnabled===true,hasAcademy:!FM.reserveName(s.clubs[0].name),pending:!!s.pending,
    budget:s.budget,open:FM.windowOpen(s),free:free.length,academy:s.academy.length,eligible:eligible.length,
    rules:s.youthMacroRules||FM.defaultYouthRules,defaultRules:FM.defaultYouthRules,
    away:s.players.filter(p=>p.loan?.academy&&p.loan.owner===0&&p.loan.purchasePrice>0).length,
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
