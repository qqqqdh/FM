'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'touchline-desktop-'));
  const packaged = process.argv[2];
  let app;
  try {
    app = await _electron.launch({
      executablePath: packaged || path.join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe'),
      args: packaged ? [] : [path.join(__dirname, '..')],
      env: { ...process.env, TOUCHLINE_TEST_USER_DATA: profile }
    });
    const page = await app.firstWindow(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => document.querySelector('#save-state')?.textContent === '자동 저장됨');
    assert.equal(await page.evaluate(() => location.origin), 'touchline://app');
    await page.locator('[data-start-career]').first().click();
    await page.evaluate(()=>clubRoster(state.clubs.find(c=>c.id && c.development).id));
    assert.match(await page.locator('#modal .modal-desc').innerText(),/개막 기대 순위/);
    assert.match(await page.locator('#modal .modal-desc').innerText(),/승격 후 1군 데뷔/);
    await page.evaluate(()=>clubRoster(state.clubs.find(c=>c.name==='쾰른 II').id));
    await page.locator('#modal').getByRole('button',{name:'쾰른',exact:true}).click();
    assert.equal(await page.locator('#modal h2').innerText(),'쾰른 로스터');
    await page.locator('#modal').getByRole('button',{name:'쾰른 II',exact:true}).click();
    assert.equal(await page.locator('#modal h2').innerText(),'쾰른 II 로스터');
    await page.evaluate(()=>closeModal());
    await page.locator('[data-page="tactics"]').first().click();
    assert.equal(await page.locator('[data-preset]').count(),14);
    await page.locator('[data-preset="tiki"]').click();
    assert.equal(await page.evaluate(() => state.clubs[0].tactics.preset),'티키타카');
    await page.locator('[data-preset="hybrid"]').click();
    assert.equal(await page.evaluate(() => state.clubs[0].tactics.preset),'유연한 하이브리드');
    const budget = await page.evaluate(() => state.budget);
    assert.equal(await page.evaluate(async () => { state.budget += 1; return save(); }), true);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#save-state')?.textContent === '자동 저장됨');
    assert.equal(await page.evaluate(() => state.budget), budget + 1);
    assert.equal(await page.evaluate(() => state.clubs[0].tactics.preset),'유연한 하이브리드');
    const fourth = await page.evaluate(() => {
      careerPicker();
      return G.LEAGUES.findIndex(l=>l.flag==='ES' && l.tier===4);
    });
    await page.locator('[data-pick-nation="SPAIN"]').click();
    await page.locator(`[data-pick-division="${fourth}"]`).click();
    const club = await page.evaluate(li=>G.CLUBS.findIndex(c=>c[4]===li&&!G.reserveName(c[0])),fourth);
    await page.locator(`[data-start-career="${club}"]`).click();
    await page.locator('[data-page="youth"]').first().click();
    assert.match(await page.locator('.youth-hero').innerText(),/매 시즌 새 유망주 5명/);
    assert.equal(await page.locator('.academy-card').count(),5);
    const playerId=await page.evaluate(()=>G.roster(state)[0].id);
    await page.evaluate(id=>profile(id),playerId);
    assert(await page.locator('.player-profile-modal').isVisible());
    await page.evaluate(()=>closeModal());
    await page.waitForFunction(()=>saveStatus==='자동 저장됨');
    await page.reload();
    await page.waitForFunction(()=>state?.careerSelected && saveStatus==='자동 저장됨');
    assert.equal(await page.evaluate(()=>state.leagues[0].tier),4);
    assert.equal(await page.evaluate(()=>state.academy.length),5);
    await page.evaluate(()=>careerPicker());
    await page.locator('[data-pick-nation="SPAIN"]').click();
    await page.locator(`[data-pick-division="${fourth}"]`).click();
    const reserve=await page.evaluate(li=>G.CLUBS.findIndex(c=>c[4]===li&&G.reserveName(c[0])),fourth);
    await page.locator(`[data-start-career="${reserve}"]`).click();
    await page.locator('[data-page="youth"]').first().click();
    assert.equal(await page.evaluate(()=>state.academy.length),0);
    assert(await page.getByRole('heading',{name:'2군 선수 수급'}).isVisible());
    assert.deepEqual(errors, []);
    console.log('PASS: desktop app opens, stores a save, and reloads it in an isolated profile');
  } finally {
    if (app) await app.close();
    if (path.resolve(profile).startsWith(path.resolve(os.tmpdir()) + path.sep)) fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
