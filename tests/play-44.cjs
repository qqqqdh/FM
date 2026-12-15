module.exports=async({p,loc,click,act,nav,snap,q,assert,dir})=>{
await nav('tactics');await act('preset:tiki');await loc('#planName').fill('테스트');await act('plan:save');const t=await q('tactics');assert.equal(t.plans[0],'테스트');await act('preset:counter');await act('plan:load');assert.deepEqual((await q('tactics')).tactics,t.tactics);await p.evaluate(()=>window.scrollTo(0,0));await snap('44');
await act('match');await snap('44preview');await act('kickoff');await act('minutes:15');await snap('44live');await act('slot:1');await act('instruction:1');await loc('#modal #Pressing').selectOption('intense');await act('order:1');assert.equal((await q('live')).slots[1].Order.Pressing,'intense');await act('minutes:90');await act('match');assert.ok((await q('reports')).length);await act('close');
}
