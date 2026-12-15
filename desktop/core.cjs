'use strict';
const path=require('node:path');
const fs=require('node:fs');
const {spawn}=require('node:child_process');
class Core {
  constructor(dir,notify=()=>{}) {
    this.dir=dir;
    this.notify=notify;
    this.pending=new Map();
    this.id=0;
  }
  start(){
    const child=spawn(process.versions.electron&&require('electron').app.isPackaged?path.join(process.resourcesPath,'touchline-core.exe'):path.resolve(__dirname,'../dist/go/touchline-core.exe'),[this.dir],{windowsHide:true});
    this.child=child;
    let buf=Buffer.alloc(0),log='';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data',v=>log=(log+v).slice(-1000));
    const stop=error=>{
      if(this.child!==child)return;
      this.child=null;
      for(const cb of this.pending.values())cb.reject(new Error(log||error?.message||'엔진이 종료됐습니다.'));
      this.pending.clear();
      this.notify({stopped:true,error:log||error?.message});
    };
    child.once('error',stop);
    child.once('close',()=>stop());
    child.stdin.on('error',stop);
    child.stdout.on('data',data=>{
      buf=Buffer.concat([buf,data]);
      while(buf.length>=4){
        const size=buf.readUInt32LE();
        if(size>16*1024*1024){child.kill();return;}
        if(buf.length<size+4)return;
        const reply=JSON.parse(buf.subarray(4,size+4));
        buf=buf.subarray(size+4);
        if(reply.progress!=null){this.notify(reply);continue;}
        const cb=this.pending.get(reply.id);
        this.pending.delete(reply.id);
        if(!cb)continue;
        if(cb.write&&!reply.error)this.notify({revision:reply.revision});
        cb.resolve(reply);
      }
    });
  }
  request(type,name,args={},revision=0){
    if(!this.child)this.start();
    const id=++this.id;
    const b=Buffer.from(JSON.stringify({id,type,name,args,revision}));
    if(b.length>65536)throw Error('요청 크기 초과');
    const frame=Buffer.alloc(4+b.length);
    frame.writeUInt32LE(b.length);b.copy(frame,4);
    return new Promise((resolve,reject)=>{
      this.pending.set(id,{resolve,reject,write:type==='command'});
      this.child.stdin.write(frame);
    });
  }
  async create(source,chosen,seed,revision,mode){
    if(this.converting)throw Error('커리어 변환 중입니다.');
    this.converting=true;
    const input=path.join(this.dir,'input.json');
    fs.mkdirSync(this.dir,{recursive:true});
    try{
      fs.rmSync(input,{force:true});
      if(source)await fs.promises.copyFile(source,input,fs.constants.COPYFILE_EXCL);
      return await this.request('command','create',{field:mode||(source?'import':'new'),club:chosen,number:seed},revision);
    }finally{this.converting=false;fs.rmSync(input,{force:true});}
  }
  close(){this.child?.stdin.end();}
}
module.exports=Core;
