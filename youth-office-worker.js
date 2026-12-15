'use strict';
importScripts('./world.js','./engine.js','./career-storage.js','./youth-office-actions.js');
let career=null,unsaved=false,queue=Promise.resolve();
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(officeChannelName):null;
function askGame(request) {
  return new Promise((resolve,reject)=>{
    const id=crypto.getRandomValues(new Uint32Array(4)).join('-');
    let sent=false,timeout;
    function disconnected(){finish();reject(new Error('게임 연결이 끊겼습니다. 최신 진행 상황을 확인한 뒤 다시 실행해 주세요.'));}
    const hello=()=>channel.postMessage({type:'hello',id});
    function finish() {clearTimeout(timeout);clearInterval(interval);channel.removeEventListener('message',receive);}
    function receive({data}) {
      if(data?.id!==id)return;
      if(data.type==='ready'&&!sent) {
        sent=true;clearInterval(interval);clearTimeout(timeout);timeout=setTimeout(disconnected,180000);
        channel.postMessage({type:'command',id,request});
      } else if(data.type==='reply') {finish();resolve(data.result);}
    }
    const interval=setInterval(hello,400);
    timeout=setTimeout(disconnected,6000);
    channel.addEventListener('message',receive);hello();
  });
}
async function refreshLocal() {
  saveDatabase??=await openSaveDatabase();
  const revision=await new Promise((resolve,reject)=>{
    const read=saveDatabase.transaction('saves').objectStore('saves').get(SAVE_KEY+'-revision');
    read.onsuccess=()=>resolve(read.result??null);read.onerror=()=>reject(read.error);
  });
  if(revision===saveToken)return;
  saveToken=undefined;committedArchive=null;
  const raw=await saveRecord('readonly');
  career=raw==null?null:FM.importSave(typeof raw==='string'?JSON.parse(raw):raw);
  if(raw!=null&&!career){saveToken=undefined;throw new Error('저장된 커리어를 읽을 수 없습니다.');}
}
function localReply(ok,message,extra) {
  return {ok,message,career:officeOverview(career,saveToken),revision:saveToken,unsaved,linked:false,...extra};
}
async function localRequest({action,value,revision}) {
  if(!unsaved)await refreshLocal();
  if(action==='export')return localReply(true,'세이브 파일을 내보냈습니다.',officeExport(career));
  if(unsaved)throw new Error('저장이 완료되지 않았습니다. JSON을 내보내거나 커리어를 다시 열어 주세요.');
  if(action==='sync'&&revision===saveToken)return {ok:true,unchanged:true,linked:false};
  if(action==='load'||action==='sync')return localReply(true,career?.careerSelected?'자동 저장된 커리어를 열었습니다.':'게임에서 커리어를 시작하거나 내보낸 JSON을 가져오세요.');
  officeCheckRevision(revision,saveToken);
  let message;
  if(action==='import') {career=await officeImport(value);message='커리어를 가져왔습니다.';}
  else message=officeMutation(career,action,value);
  unsaved=true;
  await saveRecord('readwrite',career);
  unsaved=false;
  return localReply(true,message);
}
async function handle(request) {
  if(unsaved||!navigator.locks||!channel)return localRequest(request);
  // The game owns the exclusive lock while open. An office working alone holds a shared
  // lock through its commit. A second office waits for the first one's action to finish.
  return navigator.locks.request('touchline-office-action',()=>navigator.locks.request(officeGameLock,
    {mode:'shared',ifAvailable:true},lock=>lock?localRequest(request):askGame(request)));
}
self.onmessage=({data})=>{
  queue=queue.then(async()=>{
    let result;
    try {result=await handle(data);}
    catch(error){result=localReply(false,error.message);}
    self.postMessage({...result,action:data.action});
  });
};
