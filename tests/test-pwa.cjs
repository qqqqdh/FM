'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const files = new Set(['index.html', 'style.css', 'world.js', 'engine.js', 'season-worker.js', 'manager.js', 'career-storage.js','youth-office-actions.js', 'youth-office.html', 'youth-office.css', 'youth-office.js', 'youth-office-worker.js', 'app.js', 'sw.js', 'manifest.webmanifest', 'icons/touchline.svg', 'icons/icon-192.png', 'icons/icon-512.png']);
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml', '.png':'image/png' };
const server = http.createServer((req,res) => {
  const file = req.url === '/' ? 'index.html' : req.url.slice(1);
  if (!files.has(file)) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', types[path.extname(file)]);
  res.end(fs.readFileSync(path.join(__dirname,'..',file)));
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({headless:true,channel:process.env.TOUCHLINE_BROWSER || 'msedge'});
  try {
    const context = await browser.newContext(), page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => document.querySelector('#save-state')?.textContent === '자동 저장됨');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => state?.budget !== undefined && document.querySelector('#save-state')?.textContent === '자동 저장됨');
    assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true);
    const budget = await page.evaluate(() => state.budget);
    assert.equal(await page.evaluate(async () => { state.budget += 1; return save(); }), true);
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#save-state')?.textContent === '자동 저장됨');
    assert.equal(await page.evaluate(() => state.budget), budget + 1);
    // A failed calculation must leave the original season available for another click.
    await page.evaluate(() => {
      state.careerSelected = true;
      state.week = state.totalWeeks;
      closeModal();
      render();
      window.originalWorker = Worker;
      window.Worker = class { constructor() { throw new Error('worker startup failed'); } };
    });
    const advance = page.locator('.topbar [data-action="advance"]');
    await advance.click();
    await page.waitForFunction(() => !seasonStarting && document.querySelector('#toast').textContent.includes('worker startup failed'));
    assert.deepEqual(await page.evaluate(() => [state.season, state.week, state.budget]), [2026, 40, budget + 1]);
    await page.evaluate(() => { window.Worker = window.originalWorker; });
    const workerStarted = page.waitForEvent('worker');
    await advance.click();
    await workerStarted;
    await page.keyboard.press('Escape');
    await page.evaluate(() => previewMatch());
    assert.equal(await page.locator('#modal').evaluate(d => d.open), true);
    await page.waitForFunction(() => !seasonStarting && state.season === 2027 && saveStatus === '자동 저장됨', null, {timeout:60000});
    await page.reload();
    await page.waitForFunction(() => state?.season === 2027 && saveStatus === '자동 저장됨');
    assert.equal(await page.evaluate(() => state.week), 0);
    assert.deepEqual(errors, []);
    console.log('PASS: offline season transition, failure retry, duplicate input and saved season reload');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
