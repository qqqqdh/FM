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
    await page.evaluate(()=>clubRoster(1));
    const person=await page.evaluate(()=>G.directorOf(state,state.clubs[1]));
    const summary=page.locator('.director-summary');
    assert((await summary.textContent()).includes(person.name));
    assert((await summary.textContent()).includes(person.football));
    assert((await summary.textContent()).includes(await page.evaluate(()=>G.INVESTMENT_STYLES[G.directorOf(state,state.clubs[1]).investment].label)));
    await summary.locator('summary').click();assert(await summary.locator('table').isVisible());
    await page.screenshot({path:path.join(root,'dist','reports',`director-${require('../package.json').version}-desktop.png`)});
    await page.evaluate(()=>clubRoster(0));assert.equal(await page.locator('.director-summary').count(),0,'the user club has no director panel');
    await page.evaluate(()=>closeModal());
    await page.locator('[data-page="tactics"]').first().click();
    assert.equal(await page.locator('.formation-options button').count(),8);
    assert.equal(await page.locator('.formation-options').evaluate(el=>getComputedStyle(el).display),'grid');
    for(const formation of ['4-2-4','3-4-3','4-1-4-1']) {
      await page.locator(`.formation-options [data-value="${formation}"]`).click();
      assert.equal(await page.evaluate(()=>state.clubs[0].tactics.formation),formation);
    }
    await page.evaluate(()=>saveQueue);
    await page.waitForFunction(()=>saveStatus==='자동 저장됨',null,{timeout:120000});
    const read=()=>({season:state.season,club:state.clubs[0].name,weeks:state.totalWeeks,cups:state.competitions.length,players:state.players.length,status:saveStatus,formation:state.clubs[0].tactics.formation,directors:state.directors.length,directorChanges:state.directorChanges.length,directorSeasons:state.directorSeasons.length,auctions:state.transferAuctions.length,auctionHistory:state.auctionHistory.length,firstDirector:G.directorOf(state,state.clubs[1])});
    const actual=await page.evaluate(read);
    await app.close();
    app=await electron.launch(options);
    const reloaded=await app.firstWindow();
    reloaded.on('pageerror',e=>errors.push(e.message));
    reloaded.on('crash',()=>errors.push('renderer crashed'));
    await reloaded.waitForFunction(({season,club})=>state?.season===season&&state.clubs[0].name===club&&saveStatus==='자동 저장됨',{season:actual.season,club:actual.club},{timeout:120000});
    assert.deepEqual(await reloaded.evaluate(read),actual,'large imported save survives application restart');
    const bid=await reloaded.evaluate(()=>{
      state.budget=100000;
      const p=state.players.find(p=>p.club>0&&!p.loan&&!p.retired&&p.age<=23&&G.value(p)<1000&&G.canRelease(state,p.id));
      const r=G.deal(state,p.id,10000,null,false,G.wageDemand(state,p).salary);if(!r.pending)throw Error(r.message);
      auctionModal(p.id);return {player:p.id,seller:p.club,cash:state.budget};
    });
    await reloaded.evaluate(()=>saveQueue);await app.close();app=await electron.launch(options);
    const auctionPage=await app.firstWindow();auctionPage.on('pageerror',e=>errors.push(e.message));
    await auctionPage.waitForFunction(id=>typeof G!=='undefined'&&state&&G.auctionOf(state,id)?.bids.some(b=>b.club===0&&b.cash===10000),bid.player,{timeout:120000});
    assert.equal(await auctionPage.evaluate(()=>G.auctionAvailable(state,0)),bid.cash-10000);
    await auctionPage.evaluate(id=>auctionModal(id),bid.player);
    await auctionPage.locator('[data-auction-next]').click();await auctionPage.locator('[data-auction-next]').click();
    assert.equal(await auctionPage.evaluate(id=>G.player(state,id).club,bid.player),0);
    assert.equal(await auctionPage.evaluate(()=>state.budget),bid.cash-10000);assert(await auctionPage.evaluate(()=>G.validSave(state)));
    await auctionPage.screenshot({path:path.join(root,'dist','reports','auction-0.3.1-exe.png')});
    assert.deepEqual(errors,[]);
    const result={...actual,relaunch:'passed',auctionRelaunchAndSettlement:'passed',appVersion:await app.evaluate(({app})=>app.getVersion())};
    assert.equal(result.appVersion,require('../package.json').version);
    fs.writeFileSync(path.join(root,'dist','reports',`director-${result.appVersion}${expected.auctionHistory?'':'-legacy'}-desktop.json`),JSON.stringify({...result,input:file},null,2));
    console.log(JSON.stringify(result));
  } finally {
    if(app){await app.evaluate(({BrowserWindow})=>{for(const w of BrowserWindow.getAllWindows())w.destroy();}).catch(()=>{});await app.close().catch(()=>{});}
    const resolved=path.resolve(profile);
    assert(resolved.startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(resolved).startsWith('touchline-import-'));
    fs.rmSync(resolved,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
