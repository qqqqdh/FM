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
  const app = await electron.launch({executablePath:process.env.TOUCHLINE_EXE || path.join(root,'dist','portable','TOUCHLINE.exe'),env:{...process.env,TOUCHLINE_TEST_USER_DATA:profile}});
  try {
    const page = await app.firstWindow(), errors=[];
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
    const actual=await page.evaluate(()=>({season:state.season,club:state.clubs[0].name,weeks:state.totalWeeks,cups:state.competitions.length,status:saveStatus,formation:state.clubs[0].tactics.formation}));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(actual));
  } finally { await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
