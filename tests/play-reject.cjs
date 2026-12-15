module.exports=async({p,loc,click,act,nav,snap,q,assert,dir})=>{
await nav('youth');assert.ok((await q('academy')).eligible<11);await act('join');assert.equal((await q('academy')).season,0);await snap('45short');
}
