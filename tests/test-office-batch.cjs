'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {_electron,chromium}=require('playwright');
const net=require('node:net');
(async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'touchline-batch-office-'));
  const probe=net.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const app=await _electron.launch({executablePath:path.resolve(process.argv[2]),env:{...process.env,TOUCHLINE_TEST_USER_DATA:temp,TOUCHLINE_TEST_OFFICE_PORT:String(port)}});
  let browser,server,web;
  try {
    const game=await app.firstWindow();
    await game.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='자동 저장됨');
    await game.evaluate(async()=>{state.careerSelected=true;closeModal();render();await save();});
    const opening=app.waitForEvent('window');
    await game.evaluate(()=>window.open('youth-office.html','_blank','noopener'));
    const office=await opening;
    await office.waitForFunction(()=>current&&linked&&!busy);
    const club=await office.locator('#club').innerText();
    if(!process.argv.includes('--baseline')){
      server=require('../desktop/office-web.cjs').createOfficeServer(port);
      await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
      browser=await chromium.launch({headless:true,channel:'msedge'});
      web=await browser.newPage();await web.goto('http://127.0.0.1:'+server.address().port+'/');
      await web.waitForFunction(()=>connected&&current&&!busy);
    }
    await game.locator('.topbar [data-action="batch"]').click();
    await game.locator('#batch-count').fill('2');
    // Reproduce a long first simulation step deterministically on fast PCs.
    await game.evaluate(()=>{
      const auto=G.autoWeek;
      G.autoWeek=function(s){G.autoWeek=auto;const until=performance.now()+10500;while(performance.now()<until){}return auto(s);};
      setTimeout(()=>document.querySelector('[data-manager="batch-start"]').click(),100);
    });
    await new Promise(resolve=>setTimeout(resolve,600));
    await office.evaluate(()=>sync());
    if(web)await web.evaluate(()=>sync());
    if(process.argv.includes('--baseline')){
      await office.waitForFunction(()=>!linked&&!current,null,{timeout:9000});
      console.log('Reproduced 0.3.21: native office lost career after the handshake timeout during batch');
      await game.waitForFunction(()=>!batchRunning,null,{timeout:120000});return;
    }
    await office.waitForFunction(()=>el('link-state').textContent.includes('대기')||el('link-state').textContent.includes('연속 진행'),null,{timeout:9000});
    assert.equal(await office.locator('#club').innerText(),club);
    assert(await office.locator('#advance').isDisabled());
    await web.waitForFunction(()=>gameActivity&&el('advance').disabled);
    assert.equal(await web.locator('#club').innerText(),club);
    const blocked=await web.evaluate(async()=>{const response=await fetch('/game/auto/on',{method:'POST',headers:{'X-Touchline-Office':'1','X-Career-Revision':revision}});return response.json();});
    assert(!blocked.ok&&blocked.activity==='게임 연속 진행 중');
    await game.waitForFunction(()=>!batchRunning&&state.week>=1,null,{timeout:120000});
    const week=await game.evaluate(()=>state.week);
    await office.evaluate(()=>sync());
    await office.waitForFunction(w=>linked&&current.week===w&&!el('advance').disabled,week,{timeout:30000});
    await web.waitForFunction(w=>connected&&current.week===w&&!el('advance').disabled,week,{timeout:30000});
    console.log('PASS: slow batch retains career, prevents concurrent writes and automatically resumes on the saved round',week);
  } finally {
    if(browser)await browser.close();if(server)server.close();
    await app.close();
    if(path.dirname(temp)===path.resolve(os.tmpdir())&&path.basename(temp).startsWith('touchline-batch-office-'))fs.rmSync(temp,{recursive:true,force:true,maxRetries:4,retryDelay:250});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
