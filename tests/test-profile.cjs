'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const server = http.createServer((req, res) => {
    const file = req.url === '/' ? 'index.html' : req.url.slice(1);
    if (!['index.html', 'world.js', 'engine.js', 'manager.js', 'career-storage.js','youth-office-actions.js', 'app.js', 'style.css'].includes(file)) return res.writeHead(404).end();
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
    res.end(fs.readFileSync(path.join(__dirname, '..', file)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const tab = await browser.newPage(), errors = [];
    tab.on('pageerror', error => errors.push(error.message));
    await tab.goto(`http://127.0.0.1:${server.address().port}`);
    const player = await tab.evaluate(() => {
      state = G.newGame(42);
      state.careerSelected = true;
      closeModal();
      page = 'squad';
      render();
      return G.roster(state)[0].id;
    });
    await tab.locator(`[data-profile="${player}"]`).first().click();
    assert(await tab.locator('#modal.player-profile-modal').isVisible());
    assert(await tab.locator('#modal [data-profile-stat="apps"]').isVisible());
    assert(await tab.locator('#modal .detail-stats').isVisible());
    assert.equal(await tab.locator('#modal .detail-stats > div').count(),15);
    assert(await tab.locator('#modal .detail-stats').getByText('킥',{exact:true}).isVisible());
    await tab.locator('#modal [data-action="close"]').click();
    assert.equal(await tab.locator('#modal').evaluate(dialog => dialog.open), false);

    await tab.evaluate(() => clubRoster(1));
    const clubName = await tab.locator('#modal h2').textContent();
    const instructions = tab.getByRole('region',{name:'감독 세부 전술'});
    assert(await instructions.getByRole('heading',{name:'포지션별 지시'}).isVisible());
    const expectedOrders = await tab.evaluate(() => {
      const plan=state.coaches[state.clubs[1].coachId-1].matchPlan;
      return [...Object.entries(G.TACTICAL_PHASES).map(([field,phase])=>phase.options[plan[field]].label),...['marking','movement','passing','shooting'].map(field=>G.INSTRUCTIONS[field][plan[field]])];
    });
    for (const order of expectedOrders) assert((await instructions.innerText()).includes(order));
    await tab.locator('#modal [data-profile]').first().click();
    assert(await tab.locator('#modal.player-profile-modal').isVisible());
    await tab.locator('#modal [data-action="close"]').click();
    assert(await tab.locator('#modal.club-roster-modal').isVisible());
    assert.equal(await tab.locator('#modal h2').textContent(), clubName);
    await tab.locator('#modal [data-action="close"]').click();
    await tab.locator('[data-page="tactics"]').first().click();
    await tab.locator('[data-phase-order="attackPattern"]').selectOption('halfSpace');
    await tab.locator('[data-phase-order="finalBall"]').selectOption('cutback');
    await tab.locator('[data-phase-order="transition"]').selectOption('regroup');
    await tab.locator('[data-target-view="attack"]').click();
    assert.equal(await tab.locator('#tactic-map g rect').count(),2);
    await tab.locator('[data-target-view="finish"]').click();
    const point=await tab.evaluate(()=>{
      const slot=G.SLOTS[me().tactics.formation].indexOf('LB');
      return [parseFloat(document.querySelector(`[data-target-player="${slot}"]`).style.left),G.tacticalPosition(state,0,slot,'finish').x];
    });
    assert(Math.abs(point[0]-point[1])<.001);
    await tab.evaluate(()=>{G.startMatch(state);openLive();});
    await tab.locator('#modal [data-phase-order="finalBall"]').selectOption('throughBall');
    assert.deepEqual(await tab.evaluate(()=>Object.keys(G.TACTICAL_PHASES).map(field=>me().tactics[field])),['halfSpace','throughBall','regroup']);
    assert.deepEqual(errors, []);
    console.log('PASS: player stats open and closing returns to the club roster.');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
