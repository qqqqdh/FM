'use strict';
importScripts('./world.js','./engine.js','./career-storage.js');
let career=null, unsaved=false;
function overview() {
  if(!career) return null;
  const s=career, result=s.youthMacroLast;
  return {name:s.clubs[0].name,season:s.season,week:s.week,total:s.totalWeeks,summer:s.summerWeek||0,
    enabled:s.youthMacroEnabled===true,hasAcademy:!FM.reserveName(s.clubs[0].name),pending:!!s.pending,
    budget:s.budget,open:FM.windowOpen(s),free:s.players.filter(p=>p.club===-1&&!p.retired&&p.age<=23).length,
    academy:s.academy.length,eligible:s.academy.filter(p=>!p.loan&&(p.potential<=90||p.age===23)).length,
    away:s.players.filter(p=>p.loan?.academy && p.loan.owner===0 && p.loan.purchasePrice>0).length,
    result,moves:result?.recent||[]};
}
async function handle({action,value}) {
  if(action==='load') {
    saveDatabase=await openSaveDatabase();
    const raw=await saveRecord('readonly');
    if(raw!=null) {
      career=FM.importSave(typeof raw==='string'?JSON.parse(raw):raw);
      if(!career) throw new Error('저장된 커리어를 읽을 수 없습니다.');
      if(!career.careerSelected) career=null;
    }
    return career?'자동 저장된 커리어를 열었습니다.':'게임에서 커리어를 시작하거나 내보낸 JSON을 가져오세요.';
  }
  if(action==='export' && career) {
    self.postMessage({download:new Blob([JSON.stringify(career)],{type:'application/json'}),filename:'touchline-'+career.season+'-R'+career.week+'.json'});
    return '세이브 파일을 내보냈습니다.';
  }
  if(unsaved)throw new Error('저장이 완료되지 않았습니다. JSON을 내보내거나 커리어를 다시 열어 주세요.');
  let message;
  if(action==='import') {
    const imported=FM.importSave(JSON.parse(await value.text()));
    if(!imported)throw new Error('불러올 수 있는 TOUCHLINE 세이브가 아닙니다.');
    unsaved=true;
    career=imported;career.careerSelected=true;message='커리어를 가져왔습니다.';
  } else {
    if(!career)throw new Error('먼저 커리어를 열어 주세요.');
    if(action==='auto') {
      if(FM.reserveName(career.clubs[0].name))throw new Error('이 구단은 자체 유스를 운영하지 않습니다.');
      unsaved=true;
      career.youthMacroEnabled=value===true;
      message=career.youthMacroEnabled?'다음 주부터 매크로를 자동 실행합니다.':'자동 실행을 껐습니다.';
    } else if(action==='run') {
      if(career.pending||FM.reserveName(career.clubs[0].name))throw new Error('경기 종료 후 자체 유스가 있는 구단에서 실행할 수 있습니다.');
      unsaved=true;
      const result=FM.runYouthMacro(career);
      if(!result.ok)throw new Error(result.message);
      message=result.message;
    } else if(action==='advance') {
      if(career.pending)throw new Error('진행 중인 경기를 게임에서 마친 뒤 커리어를 다시 열어 주세요.');
      unsaved=true;
      if(career.week<career.totalWeeks) {
        const week=career.week;
        while(career.week===week) {
          const slot=career.weekSlot||0;
          FM.autoWeek(career);
          if(career.week===week && (career.weekSlot||0)<=slot)throw new Error('경기 일정을 진행할 수 없습니다.');
        }
      } else if(FM.summerOpen(career)) {
        const result=FM.advanceSummerWeek(career);if(!result.ok)throw new Error(result.message);
      } else if(!FM.nextSeason(career))throw new Error('새 시즌을 시작할 수 없습니다.');
      message='커리어 진행을 저장했습니다.';
    } else throw new Error('알 수 없는 작업입니다.');
  }
  await saveRecord('readwrite',career);
  unsaved=false;
  return message;
}
let busy=false;
self.onmessage=async ({data})=>{
  if(busy)return;
  busy=true;
  try {
    const message=await handle(data);
    self.postMessage({ok:true,message,career:overview(),unsaved});
  } catch(error) {
    self.postMessage({ok:false,message:error.name==='SaveConflictError'?'다른 창이 먼저 저장했습니다. 현재 결과를 JSON으로 보관하거나 커리어를 다시 여세요.':error.message,career:overview(),unsaved});
  } finally {busy=false;}
};
