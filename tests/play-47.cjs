module.exports=async({p,loc,click,act,nav,snap,q,assert,dir})=>{
await nav('league');const d=await q('league');assert.equal(d.rows.length,20);assert.ok(d.next.length);await snap('47');
await nav('cups');await loc('#cup-rotation').selectOption("1");await loc('#cup-approach').selectOption("defensive");await act('cupPlan');let c=(await q('cups'))[0];assert.equal(c.rotation,true);assert.equal(c.approach,'defensive');await snap('47cup');await loc('#cupViewer').selectOption({index:0});await p.waitForTimeout(350);await loc('#draw').waitFor();await nav('overview');await act('weeks:1');await nav('league');assert.ok((await q('league')).results.length);await nav('history');assert.ok(Object.keys(await q('legends')).length>=11);await snap('47history');
}
