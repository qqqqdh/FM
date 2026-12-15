const { _electron }=require('playwright'), path=require('path'),os=require('os'),fs=require('fs');
const folder=path.resolve(__dirname,'../dist/visual');
fs.mkdirSync(folder,{recursive:true});
async function capture(mode){
 const old=mode==='legacy',exe=process.env.TOUCHLINE_EXE;
 const app=await _electron.launch({executablePath:exe||require('electron'),args:exe?[]:[path.resolve(__dirname,'..'),old?'--legacy':'--go'],env:{...process.env,TOUCHLINE_TEST_USER_DATA:fs.mkdtempSync(path.join(os.tmpdir(),'tl-ui-'))}});
 const p=await app.firstWindow();
 p.on('pageerror',e=>console.error(e));p.on('dialog',d=>d.accept());
 p.setDefaultTimeout(35000);
 const snap=async key=>{await p.waitForTimeout(350);await p.screenshot({path:path.join(folder,mode+'-'+key+'.png'),animations:'disabled'});console.log(mode,key,await p.evaluate(()=>[innerWidth,innerHeight,document.body.scrollWidth,document.querySelector('h1')?.textContent]))};
 try{
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,900));
 const start=p.locator(old?'[data-start-career="0"]':'[data-act="new:0"]').first();
 await start.waitFor();await snap('start');await start.click();
 const go=k=>p.locator(old?'nav [data-page="'+k+'"]':'[data-act="page:'+k+'"]').first();
 await go('overview').waitFor();await p.locator('dialog[open]').waitFor({state:'hidden'});await snap('overview');
 for(const k of ['squad','market','tactics','office','league','youth']){
  if(await go(k).count()){await go(k).click();await snap(k)}
 }
 if(mode==='restored'){
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1024,720));
  for(const k of ['overview','squad','tactics']){await go(k).click();await snap(k+'-small')}
 }
 }catch(e){console.error(await p.locator('body').innerText().then(s=>s.slice(-240)));throw e}finally{await app.close()}
}
(async()=>{for(const mode of process.argv.slice(2))await capture(mode)})().catch(e=>{console.error(e);process.exitCode=1});
