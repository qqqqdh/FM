'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const { chromium } = require('playwright');

// Exercise the real storage functions with small snapshots in an isolated browser profile.
const source = fs.readFileSync(`${__dirname}/../app.js`, 'utf8');
const storage = fs.readFileSync(`${__dirname}/../career-storage.js`, 'utf8') + '\n' + source.slice(0, source.indexOf('const $ ='));
const save = source.slice(source.indexOf('function save()'), source.indexOf('function dateLabel()'));
const boot = `const FM = {}; ${storage}
const $ = q => document.querySelector(q);
${save}
async function load() { saveDatabase = await openSaveDatabase(); state = await saveRecord('readonly') || {budget:242}; }
`;

(async () => {
  const server = http.createServer((req, res) => { res.setHeader('Content-Type','text/html'); res.end('<span id="save-state"></span><div id="toast"></div>'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true, channel:process.env.TOUCHLINE_BROWSER || 'msedge'});
    const context = await browser.newContext(), a = await context.newPage();
    // getRandomValues also works on HTTP origins where randomUUID is unavailable.
    await context.addInitScript(() => Object.defineProperty(crypto,'randomUUID',{value:undefined}));
    const url = `http://127.0.0.1:${server.address().port}/`;
    async function open(page) { await page.goto(url); await page.addScriptTag({content:boot}); await page.evaluate(() => load()); }
    const legacy = await context.newPage(); await legacy.goto(url);
    await legacy.evaluate(async () => {
      const request = indexedDB.open('touchline',1);
      request.onupgradeneeded = () => request.result.createObjectStore('saves');
      window.oldDatabase = await new Promise((resolve,reject) => { request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error); });
      oldDatabase.onversionchange = () => oldDatabase.close();
      const tx = oldDatabase.transaction('saves','readwrite'); tx.objectStore('saves').put({budget:242},'touchline-save-v3');
      await new Promise((resolve,reject) => { tx.oncomplete=resolve; tx.onabort=reject; });
    });
    await open(a);
    assert.equal(await a.evaluate(() => state.budget),242,'version-1 saves survive the database upgrade');
    assert.equal(await legacy.evaluate(() => {
      try { const tx=oldDatabase.transaction('saves','readwrite'); tx.abort(); return true; } catch { return false; }
    }),false,'an old unprotected app must lose its write connection');
    await legacy.close();
    const b = await context.newPage(); await open(b);
    assert.equal(await a.evaluate(async () => { state.budget += 100; return save(); }), true);
    assert.equal(await b.evaluate(async () => { state.budget += 1; return save(); }), false, 'a stale tab must reject its write');
    assert.equal(await a.evaluate(async () => (await saveRecord('readonly')).budget), 342);
    assert.match(await b.locator('#save-state').textContent(), /충돌/);
    assert.match(await b.locator('#toast').textContent(), /다른 탭/);
    assert.equal(await b.evaluate(() => state.budget), 243, 'keep unsaved local progress available for export');
    assert.equal(await b.evaluate(() => save()), false, 'reading or retrying cannot authorize a stale overwrite');
    await open(b);
    assert.equal(await b.evaluate(async () => { state.budget += 1; return save(); }), true);
    assert.equal(await a.evaluate(() => save()), false, 'the former writer also detects newer writes');
    await open(a);
    assert.deepEqual(await a.evaluate(async () => {
      const observed = [], real = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function(value, key) { if (key === SAVE_KEY) observed.push(value.budget); return real.call(this, value, key); };
      try { state.budget = 400; const first = save(); state.budget = 401; const second = save(); return {ok:await Promise.all([first,second]),observed,stored:(await saveRecord('readonly')).budget}; }
      finally { IDBObjectStore.prototype.put = real; }
    }), {ok:[true,true],observed:[400,401],stored:401});
    assert.deepEqual(await a.evaluate(async () => {
      const real = saveDatabase.transaction.bind(saveDatabase);
      saveDatabase.transaction = (...args) => { const tx = real(...args); queueMicrotask(() => tx.abort()); return tx; };
      state.budget = 402;
      const failed = await save(); saveDatabase.transaction = real;
      const preserved = (await saveRecord('readonly')).budget;
      return {failed,preserved,retry:await save(),stored:(await saveRecord('readonly')).budget};
    }), {failed:false,preserved:401,retry:true,stored:402});
    const archiveChecks = await a.evaluate(async () => {
      state = {season:2041,players:[{id:7,history:[{season:2040,goals:5}]}],retiredPlayers:[],
        transfers:[{player:7,week:0}],auctionHistory:[{player:3,week:0}]};
      const same = async () => JSON.stringify(await saveRecord('readonly')) === JSON.stringify(state);
      let writes = 0;
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function(value,key) {
        if (key === archiveKey) writes++;
        return put.call(this,value,key);
      };
      try {
        const initial = await save() && await same();
        state.retiredPlayers.push(state.players.pop());
        state.transfers.unshift({player:9,week:1});
        state.auctionHistory.push({player:9,week:1});
        const delta = await save() && await same() && writes === 1;
        const old = JSON.stringify(state);
        state = structuredClone(state); // Import a different career in the same season with reused IDs.
        state.retiredPlayers[0].history[0].goals = 99;
        state.uncloneable = () => {};
        const failed = !await save();
        delete state.uncloneable;
        const preserved = JSON.stringify(await saveRecord('readonly')) === old;
        const retry = await save() && await same();
        state.season++; state.retiredPlayers[0].history.push({season:2041,goals:2});
        const first = save();
        state = structuredClone(state); state.retiredPlayers[0].history[0].goals = 11;
        const second = save();
        const queued = (await Promise.all([first,second])).every(Boolean) && await same();
        return {initial,delta,failed,preserved,retry,queued};
      } finally { IDBObjectStore.prototype.put = put; }
    });
    assert.deepEqual(archiveChecks,{initial:true,delta:true,failed:true,preserved:true,retry:true,queued:true});
    assert.equal(await b.evaluate(() => save()),false,'a stale tab cannot overwrite an archived career');
    // A missing archive must surface as an unreadable save, even when the current week is intact.
    assert.equal(await a.evaluate(async () => {
      const tx=saveDatabase.transaction('saves','readwrite'); tx.objectStore('saves').delete(archiveKey);
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=reject;});
      try { await saveRecord('readonly'); return false; } catch { return true; }
    }),true);
    await context.close();
    console.log('PASS: legacy save, cross-tab conflicts in both directions, conflict feedback, local progress, ordered snapshots and aborted-write retry');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
