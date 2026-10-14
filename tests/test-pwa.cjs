'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const files = new Set(['index.html', 'style.css', 'world.js', 'engine.js', 'manager.js', 'app.js', 'sw.js', 'manifest.webmanifest', 'icons/touchline.svg', 'icons/icon-192.png', 'icons/icon-512.png']);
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
    assert.deepEqual(errors, []);
    console.log('PASS: PWA installs a service worker, loads offline, and retains its save');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
