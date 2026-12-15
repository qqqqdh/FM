'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const files=new Set(['youth-office.html','youth-office.css','youth-office.js','youth-office-worker.js','youth-office-actions.js','career-storage.js','world.js','engine.js','icons/touchline.svg']);
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml'};
function createOfficeServer(gamePort=47832) {
  return http.createServer((req,res)=>{
    if(req.url.startsWith('/game/')) {
      const host='127.0.0.1:'+req.socket.localPort;
      const route=req.url.slice(5);
      res.setHeader('Cache-Control','no-store');
      if(req.method!=='POST'||req.headers.host!==host||req.headers.origin!=='http://'+host||req.headers['x-touchline-office']!=='1'||
        !['/load','/sync','/run','/advance','/auto/on','/auto/off','/rules'].includes(route)){res.writeHead(403).end();return;}
      const headers={Origin:'http://127.0.0.1:47831','X-Touchline-Office':'1','X-Career-Revision':req.headers['x-career-revision']||''};
      if(route==='/rules')headers['X-Youth-Rules']=req.headers['x-youth-rules']||'';
      const upstream=http.request({hostname:'127.0.0.1',port:gamePort,path:route,method:'POST',
        headers},response=>{
        res.writeHead(response.statusCode,{'Content-Type':'application/json; charset=utf-8'});response.pipe(res);
      });
      upstream.on('error',()=>{res.writeHead(503,{'Content-Type':'application/json'});res.end('{"ok":false}');});
      upstream.end();return;
    }
    const name=req.url==='/'?'youth-office.html':req.url.slice(1);
    if(req.method!=='GET'||!files.has(name)){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',types[path.extname(name)]+'; charset=utf-8');
    res.setHeader('Cache-Control','no-cache');
    res.setHeader('X-Touchline-Office','1');
    if(name==='youth-office.html') {
      fs.readFile(path.join(root,name),'utf8',(err,html)=>{
        if(err){res.writeHead(500).end();return;}
        res.end(html.replace('<html lang="ko">','<html lang="ko" data-desktop-link>'));
      });
      return;
    }
    const stream=fs.createReadStream(path.join(root,name));
    stream.on('error',()=>{res.statusCode=500;res.end();});
    stream.pipe(res);
  });
}
if(require.main===module) {
  const host='127.0.0.1',port=47831,url='http://'+host+':'+port+'/';
  const open=()=>{if(process.argv.includes('--open'))spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,stdio:'ignore'}).unref();};
  const server=createOfficeServer();
  server.on('error',error=>{
    if(error.code!=='EADDRINUSE'){console.error(error.message);process.exitCode=1;return;}
    http.get(url,res=>{res.resume();if(res.headers['x-touchline-office']==='1')open();else{console.error('운영실 포트가 다른 프로그램에서 사용 중입니다.');process.exitCode=1;}})
      .on('error',e=>{console.error(e.message);process.exitCode=1;});
  });
  server.listen(port,host,()=>{console.log('TOUCHLINE 유스 운영실 '+url+' · 창을 닫으면 웹 서버가 종료됩니다.');open();});
}
module.exports={createOfficeServer};
