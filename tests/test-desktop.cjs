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
    assert.deepEqual(errors, []);
    console.log('PASS: desktop app opens, stores a save, and reloads it in an isolated profile');
  } finally {
    if (app) await app.close();
    if (path.resolve(profile).startsWith(path.resolve(os.tmpdir()) + path.sep)) fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
