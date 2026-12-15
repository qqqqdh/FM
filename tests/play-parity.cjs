const { _electron }=require('playwright'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const mode=process.argv[2],old=mode==='legacy'||mode==='legacyMatch',root=path.resolve(__dirname,'..'),out=path.join(root,'dist/parity'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'tl-play-'));
fs.mkdirSync(out,{recursive:true});
let file=path.join(out,'arsenal.json');
if(mode==='45'||mode==='legacy11'){
 const s=JSON.parse(fs.readFileSync(file));
 for(const v of s.aiAcademy.splice(0,6)){delete v.academyClub;s.academy.push(v)}
 file=path.join(out,'eleven.json');fs.writeFileSync(file,JSON.stringify(s))
}
let app,p;
(async()=>{
 const exe=process.env.TOUCHLINE_EXE;
 app=await _electron.launch({executablePath:exe||require('electron'),args:exe?[]:[root,old||mode==='legacy11'?'--legacy':'--go'],env:{...process.env,TOUCHLINE_TEST_USER_DATA:dir}});
 p=await app.firstWindow();p.setDefaultTimeout(15000);
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});p.on('dialog',d=>d.accept());
 const loc=q=>p.locator(q).first(),click=async q=>{await loc(q).click();if(!old)await loc('#busy').waitFor({state:'hidden',timeout:90000})};
 const act=k=>click('[data-act="'+k+'"]'),nav=async k=>{await click(old?'nav [data-page="'+k+'"]':'nav [data-act="page:'+k+'"]');await p.waitForTimeout(300)};
 const snap=async k=>{await p.waitForTimeout(300);await p.screenshot({path:path.join(out,(old?'legacy':'go')+'-'+k+'.png')});console.log(k,(await loc('main').innerText()).slice(0,100).replaceAll('\n',' '))};
 const q=(k,a={})=>p.evaluate(async([k,a])=>{let v=await touchline.query(k,a);if(v.error)throw Error(v.error);return v.data},[k,a]);
 if(old||mode==='legacy11'){
  await click('[data-start-career="0"]');await loc('dialog[open]').waitFor({state:'hidden'});
  if(mode==='legacyMatch'){
   await p.evaluate(s=>{state=s;page='overview';render()},JSON.parse(fs.readFileSync(file)));
   await nav('tactics');await click('[data-preset="tiki"]');await nav('overview');await click('[data-action="advance"]');await snap('44preview');await click('[data-action="kickoff"]');await loc('#live-pitch').waitFor();await click('[data-manager="live-step"]');await snap('44live');assert.ok(await p.evaluate(()=>!!state.pending));return
  }
  if(mode==='legacy11'){
   await p.evaluate(s=>{state=s;page='youth';render()},JSON.parse(fs.readFileSync(file)));
   await click('[data-join-youth-league]');console.log(await p.evaluate(()=>state.youthLeague?.clubs?.length));await p.screenshot({path:path.join(out,'legacy-45-joined.png')});
   console.log(await p.evaluate(()=>{for(let i=0;i<40;i++)G.autoWeek(state);page='youth';render();return [state.week,state.youthLeague.round,Object.keys(state.youthLeague)]}));await p.screenshot({path:path.join(out,'legacy-45full.png')});return
  }
  fs.writeFileSync(file,await p.evaluate(()=>JSON.stringify(state)));
  await nav('market');await loc('[data-market-option="sort"]').selectOption('age');await snap('42');
  await nav('squad');await loc('#squad-search').fill((await p.evaluate(()=>state.players[0].name)));await snap('43');
  await nav('tactics');await click('[data-preset="tiki"]');await loc('#tactic-plan-name').fill('테스트');await click('[data-tactic-plan="save"]');await click('[data-tactic-plan="load"]');await snap('44');
  await nav('youth');await click('[data-join-youth-league]');await snap('45');
  await nav('office');await loc('#finance-outlook').waitFor();await snap('46');
  await nav('league');await snap('47');await nav('cups');await loc('#cup-rotation').selectOption({index:1});await snap('47cup');
 }else{
  await app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async(_w,opt)=>({filePaths:[opt.filters[0].extensions.includes('json')?paths[0]:paths[1]]});dialog.showSaveDialog=async()=>({filePath:paths[1]})},[file,path.join(dir,'save.tlgo')]);
  await act('import');await loc('nav').waitFor();assert.equal((await q('overview')).club.Name,'아스널');
  for(const stage of mode.split(',')){
   await require('./play-'+stage+'.cjs')({p,loc,click,act,nav,snap,q,assert,dir});
   console.log('PASS',stage);
  }
 }
 assert.deepEqual(errors,[]);
})().catch(async e=>{console.error(e.message.slice(0,500),await p?.locator('body').innerText({timeout:1200}).then(s=>s.slice(-2000)).catch(()=>''));process.exitCode=1}).finally(async()=>{if(app)await app.close()});
