module.exports=async({p,loc,click,act,nav,snap,q,assert,dir})=>{
await nav('squad');await loc('#search').fill(require('../dist/parity/arsenal.json').players[0].name);await click('#filters button.primary');await p.waitForTimeout(350);await snap('43search');await nav('squad');await loc('#view').selectOption('stats');await p.waitForTimeout(400);await snap('43');
await loc('.pick').click();await p.waitForTimeout(250);await p.locator('.pick').nth(1).click();await p.waitForTimeout(250);await act('compare');await loc('#modal table').waitFor();await act('close');
const ps=(await q('squad')).rows;const player=ps.find(v=>v.age<32).id;
await act('player:'+player);await act('listing:transfer');assert.equal((await q('player',{player})).listing,'transfer');
await act('weeks:1');assert.equal((await q('player',{player})).owner,0);
await nav('squad');await act('player:'+player);await act('listing:loan');assert.equal((await q('player',{player})).listing,'loan');
}
