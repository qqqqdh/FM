'use strict';
const http=require('node:http');
const origin='http://127.0.0.1:47831';
function serveOfficeLink(gameWindow,port=47832) {
  const server=http.createServer(async(req,res)=>{
    const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
    if(req.headers.host!=='127.0.0.1:'+server.address().port||req.headers.origin!==origin)return json(403,{ok:false});
    const action={'/load':'load','/sync':'sync','/run':'run','/advance':'advance','/auto/on':'auto','/auto/off':'auto','/rules':'rules'}[req.url];
    if(!action||req.method!=='POST'||req.headers['x-touchline-office']!=='1')return json(400,{ok:false});
    const revision=req.headers['x-career-revision']||null;
    if(revision!==null&&!/^\d{1,10}(-\d{1,10}){3}$/.test(revision))return json(400,{ok:false});
    let value=req.url==='/auto/on';
    if(action==='rules') {
      const raw=req.headers['x-youth-rules'];
      if(!raw||raw.length>1024)return json(400,{ok:false,message:'매크로 조건을 확인해 주세요.'});
      try {value=JSON.parse(raw);}
      catch {return json(400,{ok:false,message:'매크로 조건을 읽을 수 없습니다.'});}
    }
    const window=gameWindow();
    if(!window||window.isDestroyed()||window.webContents.getURL()!=='touchline://app/')return json(503,{ok:false,message:'설치된 TOUCHLINE 게임을 열면 연결됩니다.'});
    try {
      const request=JSON.stringify({action,value,revision});
      const result=await window.webContents.executeJavaScript('gameOfficeRequest(JSON.parse('+JSON.stringify(request)+'))');
      json(200,result);
    } catch {json(503,{ok:false,message:'게임에서 커리어를 여는 중입니다.'});}
  });
  server.on('error',error=>console.error('웹 운영실 연결 오류:',error.message));
  server.listen(port,'127.0.0.1');
  return server;
}
module.exports={serveOfficeLink};
