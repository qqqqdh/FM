'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) throw new Error('Usage: node tests/test-import-desktop.cjs <save.json>');
const root = path.join(__dirname,'..'), expected = JSON.parse(fs.readFileSync(file,'utf8'));
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'touchline-import-'));
(async () => {
  const options={executablePath:process.env.TOUCHLINE_EXE || path.join(root,'dist','win-unpacked','TOUCHLINE.exe'),env:{...process.env,TOUCHLINE_TEST_USER_DATA:profile}};
  let app;
  const errors=[];
  try {
    app=await electron.launch(options);
    const page = await app.firstWindow();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('crash',()=>errors.push('renderer crashed'));
    await page.locator('[data-start-career]').first().click();
    await page.locator('[data-action="settings"]').click();
    const chooser=page.waitForEvent('filechooser',{timeout:10000});
    await page.locator('[data-action="import"]').click();
    await (await chooser).setFiles(file);
    await page.waitForFunction(({season,club})=>state?.season===season&&state.clubs[0].name===club&&saveStatus==='자동 저장됨',{season:expected.season,club:expected.clubs[0].name},{timeout:120000});
    const old424=expected.clubs.find(c=>c.tactics.formation==='4-2-4');
    if(old424) assert.equal(await page.evaluate(name=>state.clubs.find(c=>c.name===name)?.tactics.formation,old424.name),'4-2-4');
    await page.locator('[data-page="tactics"]').first().click();
    assert.equal(await page.locator('.formation-options button').count(),8);
    assert.equal(await page.locator('.formation-options').evaluate(el=>getComputedStyle(el).display),'grid');
    for(const formation of ['4-2-4','3-4-3','4-1-4-1']) {
      await page.locator(`.formation-options [data-value="${formation}"]`).click();
      assert.equal(await page.evaluate(()=>state.clubs[0].tactics.formation),formation);
    }
    await page.evaluate(()=>saveQueue);
    await page.waitForFunction(()=>saveStatus==='자동 저장됨',null,{timeout:120000});
    const read=()=>({season:state.season,club:state.clubs[0].name,weeks:state.totalWeeks,cups:state.competitions.length,players:state.players.length,status:saveStatus,formation:state.clubs[0].tactics.formation});
    const actual=await page.evaluate(read);
    await app.close();
    app=await electron.launch(options);
    const reloaded=await app.firstWindow();
    reloaded.on('pageerror',e=>errors.push(e.message));
    reloaded.on('crash',()=>errors.push('renderer crashed'));
    await reloaded.waitForFunction(({season,club})=>state?.season===season&&state.clubs[0].name===club&&saveStatus==='자동 저장됨',{season:actual.season,club:actual.club},{timeout:120000});
    assert.deepEqual(await reloaded.evaluate(read),actual,'large imported save survives application restart');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({...actual,relaunch:'passed',appVersion:await app.evaluate(({app})=>app.getVersion())}));
  } finally {
    if(app){await app.evaluate(({BrowserWindow})=>{for(const w of BrowserWindow.getAllWindows())w.destroy();}).catch(()=>{});await app.close().catch(()=>{});}
    const resolved=path.resolve(profile);
    assert(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('touchline-import-'));
    fs.rmSync(resolved,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
