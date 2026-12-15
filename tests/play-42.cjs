module.exports=async({p,loc,click,act,nav,snap,q,assert,dir})=>{
await nav('market');await loc('#sort').selectOption('age');await p.waitForTimeout(300);
const a=await q('market.players',{sort:'age'}),b=await q('market.players',{sort:'age',page:1});assert.ok(a.rows.at(-1).age<=b.rows[0].age);
await click('#filters summary');await loc('#maxAge').fill('18');await click('#filters details button.primary');await p.waitForTimeout(250);assert.ok((await q('market.players',{maxAge:18})).rows.every(x=>x.age<=18));await snap('42');
await nav('settings');await act('backup');const prior=await q('overview');
await act('batch');await act('batchStart');await click('#stop');await loc('#modal').waitFor({state:'hidden',timeout:60000});
const after=await q('overview');assert.ok(after.week>prior.week&&after.week<prior.week+4);
await act('restore');assert.deepEqual(await q('overview'),prior);
}
