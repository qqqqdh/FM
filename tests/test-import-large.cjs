'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) throw new Error('Usage: node tests/test-import-large.cjs <save.json>');
const expected = JSON.parse(fs.readFileSync(file,'utf8'));
const root = path.join(__dirname, '..');
const allowed = new Set(['index.html','career-storage.js','youth-office-actions.js', 'app.js','engine.js','world.js','manager.js','style.css','sw.js','manifest.webmanifest']);
const server = http.createServer((req,res) => {
  const name = req.url === '/' ? 'index.html' : req.url.slice(1);
  if (!allowed.has(name)) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html');
  res.end(fs.readFileSync(path.join(root,name)));
});
(async () => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true,channel:process.env.TOUCHLINE_BROWSER || 'msedge'});
    const page = await browser.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('crash',()=>errors.push('renderer crashed'));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator('[data-start-career]').first().click();
    await page.locator('[data-action="settings"]').click();
    const picker=page.waitForEvent('filechooser',{timeout:10000});
    await page.locator('.file-label').click();
    await (await picker).setFiles(file);
    await page.waitForFunction(({season,club}) => state?.season === season && state.clubs[0].name === club && !document.querySelector('#modal').open || document.querySelector('#toast')?.textContent.includes('읽을 수 없는 저장 파일'),{season:expected.season,club:expected.clubs[0].name},{timeout:120000});
    await page.waitForFunction(() => saveStatus === '자동 저장됨' || saveStatus.startsWith('저장 실패'),null,{timeout:120000});
    const result=await page.evaluate(() => ({season:state.season,week:state.week,club:state.clubs[0].name,status:saveStatus,toast:document.querySelector('#toast')?.textContent}));
    console.log(JSON.stringify({fileSize:fs.statSync(file).size,result,errors}));
    if(result.season!==expected.season || result.club!==expected.clubs[0].name || errors.length) process.exitCode=1;
  } finally {
    if(browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
