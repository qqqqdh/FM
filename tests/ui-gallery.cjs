'use strict';
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../dist/visual');
const sections={overview:'감독실',start:'구단 선택',squad:'스쿼드',tactics:'전술 보드',market:'이적시장',office:'구단 운영',league:'리그 센터',youth:'유소년'};
const labels={legacy:'0.3.25 · 기존',before:'0.4.0 · 복원 전',restored:'0.4.1 · 복원 후'};
const files={};
for(const k of Object.keys(sections))for(const mode of Object.keys(labels)){
 const id=mode+'-'+k;
 files[id]='data:image/png;base64,'+fs.readFileSync(path.join(dir,id+'.png')).toString('base64');
}
const html=`<!doctype html><html lang="ko"><meta charset="utf-8"><title>TOUCHLINE · 화면 비교</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:3vw;max-width:1960px;background:#101519;color:#edf1ef;font:14px/1.5 "Segoe UI","Malgun Gothic",sans-serif}
h1{margin:0;font-size:26px}b{color:#c4f56b}p{color:#aab8ba}nav,header{display:flex;gap:7px;flex-wrap:wrap;margin:15px 0}button{border:1px solid #36444b;background:#20272d;color:inherit;padding:9px 14px;cursor:pointer;border-radius:6px}button.on{background:#c4f56b;color:#142019}
main{display:grid;grid-template-columns:1fr 1fr;gap:18px}figure{margin:0;min-width:0}img{width:100%;display:block;cursor:zoom-in;border:1px solid #374148;border-radius:9px}figcaption{margin-bottom:10px;font-weight:600}figure.big{grid-column:1/-1;grid-row:1}figure.big img{cursor:zoom-out}
@media(max-width:900px){main{display:block}figure{margin:12px 0}}
</style><h1>TOUCHLINE <b> / </b> 화면 비교</h1><p>아스널 · 2026 시즌 개막 · Electron 1440 × 900 　각 버전에서 새로 시작한 커리어라 선수와 능력치가 다릅니다. 이미지를 누르면 확대됩니다.</p>
<nav></nav><header></header><main></main>
<script>
const files=${JSON.stringify(files)},sections=${JSON.stringify(sections)},labels=${JSON.stringify(labels)};
let section='overview',source='legacy';
function draw(){
 const buttons=(tag,options,selected,update)=>{const container=document.querySelector(tag);container.replaceChildren();for(const [key,title] of Object.entries(options)){const b=document.createElement('button');b.className=key===selected?'on':'';b.textContent=title;b.onclick=()=>{update(key);draw()};container.append(b)}};
 buttons('nav',sections,section,k=>section=k);
 buttons('header',{legacy:'0.3.25와 비교',before:'0.4.0과 비교'},source,k=>source=k);
 const main=document.querySelector('main');main.replaceChildren();
 for(const mode of [source,'restored']){
 const f=document.createElement('figure'),t=document.createElement('figcaption'),im=new Image();t.textContent=labels[mode];im.alt=t.textContent+' '+sections[section];im.src=files[mode+'-'+section];im.onclick=()=>{for(const o of main.children)if(o!==f)o.classList.remove('big');f.classList.toggle('big');f.scrollIntoView({block:'nearest'})};f.append(t,im);main.append(f)
 }}
draw();
</script></html>`;
fs.writeFileSync(path.join(dir,'TOUCHLINE-UI-0.4.1.html'),html);
