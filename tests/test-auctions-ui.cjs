'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
  const root=path.resolve(__dirname,'..'),server=http.createServer((req,res)=>{
    const file=req.url==='/'?'index.html':req.url.slice(1);
    if(!['index.html','world.js','engine.js','manager.js','career-storage.js','youth-office-actions.js','app.js','style.css'].includes(file))return res.writeHead(404).end();
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(path.join(root,file)));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
  try{
    browser=await chromium.launch({headless:true,channel:'msedge'});
    const tab=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];tab.on('pageerror',e=>errors.push(e.message));
    await tab.goto(`http://127.0.0.1:${server.address().port}`);await tab.waitForSelector('[data-start-career]');
    const id=await tab.evaluate(()=>{
      state=G.newGame(42);state.careerSelected=true;state.budget=100000;closeModal();page='market';render();
      const c=state.clubs.find(c=>c.name==='뉴캐슬'),p=G.roster(state,c.id).find(p=>p.pos==='FW'&&G.canRelease(state,p.id));
      p.age=20;p.transferListed=true;negotiate(p.id);return p.id;
    });
    assert(await tab.locator('#auction-form').isVisible());assert(await tab.locator('.auction-bids .sale-offer').count()>=2);
    assert(!await tab.locator('#modal').innerText().then(t=>t.includes('limit')),'private willingness is not shown');
    await tab.locator('#auction-cash').fill('10000');await tab.locator('#auction-form [type=submit]').click();
    assert.equal(await tab.evaluate(id=>G.auctionOf(state,id).round,id),2);assert.equal(await tab.evaluate(()=>state.budget-G.auctionAvailable(state,0)),10000);
    await tab.evaluate(()=>saveQueue);await tab.reload();await tab.waitForSelector('.nav-item');
    assert.equal(await tab.evaluate(id=>G.auctionOf(state,id).bids.find(b=>b.club===0).cash,id),10000);
    await tab.evaluate(id=>auctionModal(id),id);await tab.locator('[data-auction-withdraw]').click();assert.equal(await tab.evaluate(()=>state.budget-G.auctionAvailable(state,0)),0);
    const sale=await tab.evaluate(()=>{const a=state.transferAuctions.find(a=>a.seller===0);auctionModal(a.player);return a.player;});
    const first=await tab.evaluate(id=>Math.max(...G.auctionOf(state,id).bids.map(b=>b.cash)),sale);
    await tab.locator('[data-auction-next]').click();assert(await tab.evaluate(({id,first})=>G.auctionOf(state,id).bids.some(b=>b.cash>first),{id:sale,first}));
    const rejected=await tab.evaluate(id=>{closeModal();page='market';render();return state.incoming.find(o=>o.player===id);},sale);
    await tab.locator(`[data-offer="${rejected.id}"]`).click();await tab.locator('[data-reject]').click();
    assert(await tab.evaluate(({player,club})=>G.auctionOf(state,player).bids.find(b=>b.club===club).withdrawReason==='seller'&&!G.getTransferOffers(state,player).some(b=>b.club===club),rejected));
    await tab.evaluate(id=>auctionModal(id),sale);
    fs.mkdirSync(path.join(root,'dist','reports'),{recursive:true});
    await tab.screenshot({path:path.join(root,'dist','reports','auction-0.3.1-desktop.png')});
    await tab.setViewportSize({width:390,height:844});assert(await tab.locator('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth),'mobile auction dialog fits');
    await tab.screenshot({path:path.join(root,'dist','reports','auction-0.3.1-mobile.png')});
    const buyer=Number(await tab.locator('[data-accept-sell]').first().getAttribute('data-buyer'));
    await tab.locator('[data-accept-sell]').first().click();assert.equal(await tab.evaluate(id=>G.player(state,id).club,sale),buyer);
    await tab.evaluate(()=>saveQueue);await tab.reload();await tab.waitForSelector('.nav-item');assert.equal(await tab.evaluate(id=>G.player(state,id).club,sale),buyer);
    await tab.evaluate(id=>negotiate(id),sale);
    assert.equal(await tab.locator('#transfer-type').inputValue(),'loan');
    assert.equal(await tab.locator('#transfer-type [value="permanent"]').isDisabled(),true);
    assert(await tab.evaluate(()=>G.validSave(state)));assert.deepEqual(errors,[]);
    console.log('PASS UI: shared auction, user bid, reservation, withdrawal, AI raise, user sale, mobile layout and IndexedDB reload.');
  }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
