'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const { _electron }=require('playwright');

async function main() {
  const [executable,backup]=process.argv.slice(2);
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'touchline-coach-market-'));
  const errors=[];
  let app;
  try {
    fs.cpSync(backup,path.join(profile,'IndexedDB'),{recursive:true});
    app=await _electron.launch({executablePath:path.resolve(executable),env:{...process.env,TOUCHLINE_TEST_USER_DATA:profile},timeout:90000});
    const page=await app.firstWindow();
    page.on('pageerror',e=>errors.push(e.message));
    const waitForSave=()=>page.waitForFunction(()=>typeof state!=='undefined' && state && saveStatus==='자동 저장됨',null,{timeout:180000});
    await waitForSave();
    const before=await page.evaluate(()=>({club:state.clubs[0].name,season:state.season,week:state.week,total:state.totalWeeks,
      changes:state.coachChanges.length,seasons:state.coachSeasons.length,all:state.coaches.length,seed:state.seed,
      startTactics:state.clubs.map(c=>[c.coachId,c.tactics.press,c.tactics.tempo,c.tactics.line,c.tactics.passing])}));
    if(before.week!==before.total){
      assert(await page.evaluate(()=>G.validSave(state)));
      await page.reload();await waitForSave();
      assert.deepEqual(await page.evaluate(()=>state.clubs.map(c=>[c.coachId,c.tactics.press,c.tactics.tempo,c.tactics.line,c.tactics.passing])),before.startTactics);
      assert.deepEqual(await page.evaluate(()=>[state.seed,state.coachChanges.length,state.coachSeasons.length]),[before.seed,before.changes,before.seasons]);
      console.log(JSON.stringify({club:before.club,season:before.season,week:before.week,history:before.seasons,appointments:before.changes,reload:true}));
      return;
    }
    const oldHistory=()=>page.evaluate(({n,h})=>JSON.stringify([state.coachChanges.slice(0,n),state.coachSeasons.slice(0,h)]),{n:before.changes,h:before.seasons});
    const historyBefore=await oldHistory();
    await page.locator('.topbar [data-action="advance"]').click();
    await page.waitForFunction(y=>!seasonStarting && state.season===y && saveStatus==='자동 저장됨',before.season+1,{timeout:180000});
    const assess=()=>page.evaluate(n=>{
      const changes=state.coachChanges.slice(n), rehired=changes.filter(c=>c.candidates[0].previousClub!=null);
      const sample=rehired[0], veteran=sample && state.coaches[sample.newCoach-1];
      return {season:state.season,week:state.week,valid:G.validSave(state),hires:changes.length,rehired:rehired.length,
        first:changes.length-rehired.length,thirdClub:rehired.filter(c=>new Set(state.coaches[c.newCoach-1].career.map(j=>j.club)).size>=3).length,
        incumbents:new Set(state.clubs.slice(1).map(c=>c.coachId)).size,clubs:state.clubs.length-1,
        applied:changes.every(c=>{
          const club=state.clubs[c.club],coach=state.coaches[c.newCoach-1],chosen=c.candidates[0];
          return chosen.coachId===coach.id && chosen.score===Math.max(...c.candidates.map(x=>x.score)) &&
            (chosen.previousClub??null)===(coach.career.at(-2)?.club??null) &&
            ['press','tempo','line','passing'].every(k=>club.tactics[k]===coach.preferences[k] && coach.preferences[k]===chosen.preferences[k]);
        }),
        club:sample?.club,example:veteran && [veteran.name,state.clubs[sample.candidates[0].previousClub].name,state.clubs[sample.club].name],
        exceptions:state.directorChanges.filter(c=>c.season===state.season && c.decisionDetail).length};
    },before.changes);
    const result=await assess();
    assert(result.hires>0 && result.rehired>0 && result.applied && result.valid);
    assert.equal(result.clubs,result.incumbents);
    assert.equal(await oldHistory(),historyBefore);
    assert(await page.evaluate(old=>state.clubs.slice(1).every(c=>c.coachId!==old[c.id][0] || [c.tactics.press,c.tactics.tempo,c.tactics.line,c.tactics.passing].every((v,k)=>v===old[c.id][k+1])),before.startTactics));
    await page.evaluate(id=>clubRoster(id),result.club);
    assert.match(await page.locator('#modal').innerText(),/감독 선임 후보와 이전 구단/);
    assert.match(await page.locator('#modal').innerText(),/수비 라인/);
    await page.reload();await waitForSave();
    assert.deepEqual(await assess(),result);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(result));
  } finally {
    if (app) await app.close();
    if (path.dirname(profile)===os.tmpdir() && path.basename(profile).startsWith('touchline-coach-market-'))
      fs.rmSync(profile,{recursive:true,force:true,maxRetries:4,retryDelay:600});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
