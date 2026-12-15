'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium,_electron}=require('playwright');
const root=path.resolve(__dirname,'..'),G=require('../engine.js');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'touchline-office-'));
const exe=process.argv[2];
async function test() {
  let browser,app,server,page;
  try {
    if(exe) {
      app=await _electron.launch({executablePath:path.resolve(exe),args:['--youth-office'],env:{...process.env,TOUCHLINE_TEST_USER_DATA:path.join(temp,'profile')}});
      page=await app.firstWindow();
    } else {
      server=require('../desktop/office-web.cjs').createOfficeServer();
      await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
      browser=await chromium.launch({headless:true,channel:'msedge'});page=await browser.newPage();
      await page.goto('http://127.0.0.1:'+server.address().port+'/youth-office.html');
      await page.locator('#source').selectOption('local');
    }
    page.setDefaultTimeout(90000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    assert.match(page.url(),/youth-office\.html/);
    await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('JSON을 가져오세요'));
    const s=G.newGame(42);s.careerSelected=true;
    const home=s.academy[0];home.name='성장 기록 테스트';home.age=20;home.potential=105;home.youthMinutes=210;
    home.youthStats=[{season:s.season,matches:3,starts:2,minutes:210,goals:1,assists:2,cleanSheets:0}];
    const scorer=s.academy[1];scorer.name='득점 정렬 테스트';scorer.age=20;scorer.potential=106;scorer.youthMinutes=120;
    scorer.youthStats=[{season:s.season,matches:2,starts:1,minutes:120,goals:3,assists:0,cleanSheets:0}];
    const id=Math.max(...s.players.map(p=>p.id),...s.aiAcademy.map(p=>p.id),...s.academy.map(p=>p.id))+1;
    for(const [i,age,potential] of [[0,22,95],[1,23,99]]) {
      s.players.push({...structuredClone(s.players.find(p=>G.ovr(p)===80&&!p.injury)),id:id+i,club:-1,name:'매크로 선수 '+i,age,potential,salary:.1});
    }
    const input=path.join(temp,'input.json');fs.writeFileSync(input,JSON.stringify(s));
    await page.locator('#file').setInputFiles(input);
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='커리어를 가져왔습니다.');
    assert.equal(await page.locator('#free').innerText(),s.players.filter(G.youthMacroFreeAgent).length+'명');
    assert.equal(await page.locator('#auto').isChecked(),false);
    await page.locator('#rule-panel summary').click();
    await page.locator('[name="faMinPotential"]').fill('111');
    assert.equal(await page.locator('#rules-form').evaluate(f=>f.checkValidity()),false);
    await page.locator('#default-rules').click();
    await page.locator('[name="faMinPotential"]').fill('90');
    await page.locator('#save-rules').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('조건을 저장'));
    await page.locator('#auto').check();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('다음 주부터'));
    await page.locator('#run').click();
    await page.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#result').textContent.includes('옵션 임대'));
    const out=path.join(temp,'output.json');
    if(app) {
      await app.evaluate(({session},target)=>{
        globalThis.exportStatus='waiting';
        session.defaultSession.once('will-download',(_event,item)=>{
          item.setSavePath(target);
          item.once('done',(_event,state)=>{globalThis.exportStatus=state;});
        });
      },out);
      await page.locator('#export').click();
      const deadline=Date.now()+30000;
      while(await app.evaluate(()=>globalThis.exportStatus)==='waiting'&&Date.now()<deadline)
        await new Promise(resolve=>setTimeout(resolve,200));
      assert.equal(await app.evaluate(()=>globalThis.exportStatus),'completed','Windows JSON export');
    } else {
      const download=page.waitForEvent('download');await page.locator('#export').click();
      await (await download).saveAs(out);
    }
    const saved=JSON.parse(fs.readFileSync(out));assert(G.validSave(saved));
    assert.equal(saved.youthMacroRules.faMinPotential,90);
    assert(saved.academy.some(p=>p.id===id));
    assert(saved.players.some(p=>p.id===id+1&&p.loan?.purchasePrice>0&&p.loan.minutes===1350));
    assert.match(await page.locator('#loan-rows').innerText(),/매크로 선수 1/);
    assert.match(await page.locator('#option-rows').innerText(),/옵션 약정/);
    assert.equal(await page.locator('#youth-sort').inputValue(),'growth');
    for(const [sort,top] of [['minutes',home.name],['goals',scorer.name],['assists',home.name]]){
      await page.locator('#youth-sort').selectOption(sort);
      assert.equal(await page.locator('#youth-rows button').first().innerText(),top);
    }
    const destination=saved.clubs[saved.players.find(p=>p.id===id+1).club].name;
    await page.locator('#destination-search').fill(destination);
    assert((await page.locator('#destination-rows').innerText()).includes(destination));
    assert.equal(await page.locator('#option-rate').innerText(),'0%');
    await page.locator('#youth-search').fill('성장 기록 테스트');
    await page.locator('#youth-filter').selectOption('home');
    await page.locator('#youth-rows button').click();
    assert.equal(await page.locator('#profile-name').innerText(),home.name);
    assert.match(await page.locator('#profile-stats').innerText(),/유스리그/);
    assert.match(await page.locator('#profile-stats').innerText(),/210/);
    assert(await page.locator('#profile-growth tr').count()>=1);
    await page.keyboard.press('Escape');
    await page.locator('#youth-search').fill('매크로 선수 1');
    await page.locator('#youth-filter').selectOption('away');
    await page.locator('#youth-rows button').click();
    assert.match(await page.locator('#profile-experience').innerText(),/1,350/);
    await page.locator('#youth-profile button').click();
    await page.locator('#option-rows button').filter({hasText:'매크로 선수 1'}).click();
    assert.equal(await page.locator('#profile-name').innerText(),'매크로 선수 1');
    await page.keyboard.press('Escape');
    const summary=await page.evaluate(()=>current.youth);
    assert.equal(summary.totals.home,saved.academy.length);
    assert.equal(summary.totals.away,saved.players.filter(p=>p.loan?.academy&&p.loan.owner===0).length);
    assert.equal(summary.competitions.youth.minutes,330);
    console.log('PASS: academy, loan and option player profiles, name search, roster filters and club totals');
    await page.locator('#advance').click();
    await page.waitForFunction(()=>!document.querySelector('#advance').disabled&&document.querySelector('#calendar').textContent.includes('1/40R'));
    await page.locator('#reload').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='자동 저장된 커리어를 열었습니다.');
    assert(await page.locator('#auto').isChecked());
    assert.equal(await page.locator('[name="faMinPotential"]').inputValue(),'90');
    assert.match(await page.locator('#result').innerText(),/1R/);
    if(exe) {
      await page.goto('touchline://app/');
      await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='자동 저장됨');
      assert(await page.evaluate(()=>state.week===1&&state.youthMacroEnabled&&G.validSave(state)));
      console.log('PASS: game opens the career saved by the separate Windows office');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: independent office launch, worker, FA-to-youth, option loan, JSON export, weekly progression, automatic run and saved career reload');
  } finally {
    if(app)await app.close();if(browser)await browser.close();if(server)server.close();
    if(path.dirname(temp)===path.resolve(os.tmpdir())&&path.basename(temp).startsWith('touchline-office-'))
      fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});
  }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
