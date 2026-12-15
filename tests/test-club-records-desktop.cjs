'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function main() {
  const [backup,previous,update] = process.argv.slice(2);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'touchline-club-records-'));
  const errors = [];
  let app;
  async function launch(executablePath, profile) {
    app = await _electron.launch({executablePath, env:{...process.env, TOUCHLINE_TEST_USER_DATA:profile}});
    const page = await app.firstWindow();
    page.on('pageerror', e => errors.push(e.message));
    await page.waitForFunction(() => document.querySelector('#save-state')?.textContent === '자동 저장됨', null, {timeout:120000});
    return page;
  }
  const readCareer = () => ({club:state.clubs[0].name,season:state.season,week:state.week,slot:state.weekSlot,budget:state.budget,players:state.players.length,seed:state.seed,lineup:state.clubs[0].lineup,transfers:state.transfers.length});
  try {
    const oldProfile=path.join(temp,'before'), newProfile=path.join(temp,'after');
    fs.cpSync(backup,oldProfile,{recursive:true});
    fs.cpSync(backup,newProfile,{recursive:true});
    const oldPage=await launch(previous,oldProfile);
    const before=await oldPage.evaluate(readCareer);
    await app.close();
    const page=await launch(update,newProfile);
    assert.deepEqual(await page.evaluate(readCareer),before);
    await page.locator('[data-page="records"]').click();
    assert.equal(await page.locator('.records-identity h2').innerText(),before.club);
    assert.match(await page.locator('.record-table').innerText(),/승점/);
    assert.ok(await page.locator('.record-table tbody tr').count()>1);
    await page.locator('[data-record-tab="players"]').click();
    for (const sort of ['assists','apps','sheets','goals']) {
      await page.locator(`[data-record-sort="${sort}"]`).click();
      const values=await page.locator('.record-value').allTextContents();
      assert.ok(values.length);
      assert.deepEqual(values.map(Number),values.map(Number).sort((a,b)=>b-a));
    }
    if (await page.locator('[data-record-more]').count()) {
      const count=await page.locator('.record-table tbody tr').count();
      await page.locator('[data-record-more]').click();
      assert.ok(await page.locator('.record-table tbody tr').count()>count);
    }
    await page.locator('.record-table [data-profile]').first().click();
    await page.locator('#modal.player-profile-modal [data-action="close"]').click();
    await page.locator('[data-record-tab="legends"]').click();
    assert.match(await page.locator('.record-note').first().innerText(),/6시즌 이상.*150경기 이상.*250경기 출장, 120골, 90도움, 골키퍼 무실점 90경기/);
    const legendCount=await page.evaluate(()=>G.clubRecords(state,0).legends.length);
    if(legendCount){
      assert.equal(await page.locator('.record-table tbody tr').count(),Math.min(25,legendCount));
      assert.match(await page.locator('.record-table tbody tr td:last-child').first().innerText(),/250경기 출장|120골|90도움|무실점 90경기/);
    }else{
      assert.match(await page.locator('.record-empty').innerText(),/아직 선정 기준/);
    }
    const signature=await page.evaluate(() => JSON.stringify(G.clubRecords(state,0)));
    await page.locator('[data-page="league"]').click();
    const rival=page.locator('.league-table [data-club-roster]:not([data-club-roster="0"])').first();
    const rivalId=Number(await rival.getAttribute('data-club-roster'));
    const otherClub=await page.evaluate(id=>state.clubs[id].name,rivalId);
    await rival.click();
    await page.locator('#modal [data-club-records]').click();
    assert.equal(await page.locator('.records-identity h2').innerText(),otherClub);
    await app.close();
    const reopened=await launch(update,newProfile);
    assert.deepEqual(await reopened.evaluate(readCareer),before);
    assert.equal(await reopened.evaluate(() => JSON.stringify(G.clubRecords(state,0))),signature);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({career:before,otherClub,records:JSON.parse(signature).players.length,legends:JSON.parse(signature).legends.length}));
  } finally {
    if(app) await app.close().catch(()=>{});
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
main().catch(error => {console.error(error);process.exitCode=1;});
