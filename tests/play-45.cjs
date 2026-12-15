module.exports=async({p,loc,click,act,nav,snap,q,assert,dir})=>{
await nav('youth');await act('join');const d=await q('academy');assert.equal(d.teams.length,8);await snap('45');
await act('batch');await act('weeks:40');await loc('#modal').waitFor({state:'hidden',timeout:300000});const done=await q('academy');assert.equal(done.round,14);assert.equal(done.results.length,56);assert.equal(done.players[0].record.Minutes,1260);assert.ok(done.teams.every(r=>r.t.Played===14));await snap('45full');
}
