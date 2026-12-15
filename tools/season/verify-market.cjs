'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const [first, second, out] = process.argv.slice(2);
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const median = values => {
  const sorted = [...values].sort((a,b) => a-b);
  const k = sorted.length >> 1;
  return !sorted.length ? null : sorted.length%2 ? sorted[k] : (sorted[k-1]+sorted[k])/2;
};
function summarize({seed, workers, rows}) {
  assert.equal(rows.length,10);
  const prices=[], loans=[], seasons=[];
  for (const [i,r] of rows.entries()) {
    const {Prices,Completed,...m}=r.market;
    assert.equal(r.season,2026+i);
    assert.equal(m.Clubs,2127);
    assert.equal(r.financial.ShortSquads,0);
    assert.equal(r.financial.WeeksChecked,40);
    assert.equal(Prices.length,m.Paid);
    assert.ok(Prices.every(v=>Number.isSafeInteger(v)&&v>0));
    for (const spell of Completed??[]) {
      assert.ok(spell.Start<=spell.End && spell.Minutes>=0);
      if (spell.NoriaUp) loans.push(spell);
    }
    prices.push(...Prices);
    seasons.push({season:r.season,...m,medianEok:median(Prices)/10000,
      completedLoans:Completed?.length??0,shortSquads:r.financial.ShortSquads,
      weeks:r.financial.WeeksChecked,state:r.stateSHA256,matches:r.matchSHA256});
  }
  const sum = key=>seasons.reduce((n,r)=>n+r[key],0);
  const perClub=prices.length/sum('Clubs'), medianEok=median(prices)/10000;
  const negative=sum('Negative')/sum('Clubs');
  const worstNegative=Math.max(...seasons.map(r=>r.Negative/r.Clubs));
  const noria={offers:sum('NoriaOffers'),paid:sum('NoriaPaid'),rejectedOrWithdrawn:sum('NoriaRejected'),
    stayed:sum('NoriaStayed'),outbid:sum('NoriaOutbid'),failed:sum('NoriaFailed'),
    upward:sum('NoriaUp'),ongoing:sum('NoriaUp')-loans.length,completed:loans.length,
    medianMinutes:median(loans.map(r=>r.Minutes)),atLeast450:loans.filter(r=>r.Minutes>=450).length};
  const direct=noria.offers-noria.rejectedOrWithdrawn-noria.stayed-noria.outbid-noria.failed;
  // In this observer run, every AI transfer has one unique formal proposal.
  noria.directFromOfferBalance=direct;
  noria.optionsFromBalance=noria.paid-direct;
  assert.ok(direct>=0 && noria.optionsFromBalance>=0 && noria.ongoing>=0);
  const passed=perClub>=.9&&perClub<=1.8&&medianEok>=61.6*.75&&medianEok<=61.1*1.25&&worstNegative<=.013;
  const metrics={seed,workers,paid:prices.length,perClub,medianEok,negative,worstNegative,
    loans:sum('Loans'),promotions:sum('Promotions'),options:sum('Options'),noria,passed};
  console.log(metrics);
  return {...metrics,loans3to2:loans,seasons};
}
const inputs=[read(first),read(second)];
assert.deepEqual(inputs.map(x=>x.seed),[33643104,1920611126]);
const {engineHash,saveSHA256}=inputs[0];
assert.equal(inputs[1].saveSHA256,saveSHA256);
assert.equal(inputs[1].engineHash,engineHash);
const results=inputs.map(summarize);
fs.writeFileSync(out,JSON.stringify({engineHash,saveSHA256,results},null,2)+'\n');
if (!results.every(r=>r.passed)) process.exitCode=1;
