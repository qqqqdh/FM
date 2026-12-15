'use strict';
const G=require('../engine.js');
function directorReport(s){
  const rows=s.directorSeasons||[],round=n=>+n.toFixed(3),ratio=(a,b)=>b?round(a/b):null;
  const groups=Object.keys(G.INVESTMENT_STYLES).map(investment=>{
    const records=rows.filter(x=>x.investment===investment),sum=k=>records.reduce((n,x)=>n+x[k],0),signings=sum('signings');
    const academyRecords=records.filter(x=>x.tier<4&&!G.reserveName(s.clubs[x.club].name));
    return {investment,label:G.INVESTMENT_STYLES[investment].label,clubSeasons:records.length,signings,meanSigningAge:ratio(sum('ageTotal'),signings),u23Share:ratio(sum('u23')*100,signings),u21Share:ratio(sum('u21')*100,signings),attemptsPerClubSeason:ratio(sum('attempts'),records.length),signingsPerClubSeason:ratio(signings,records.length),paidTransfers:sum('paid'),paidFeeToAssessedValue:ratio(sum('paidFees'),sum('paidValue')),faShare:ratio(sum('fa')*100,signings),loansPerClubSeason:ratio(sum('loans'),records.length),academyPromotionsPerClubSeason:ratio(sum('academyPromotions'),records.length),academyEligibleClubSeasons:academyRecords.length,academyPromotionsPerEligibleClubSeason:ratio(academyRecords.reduce((n,x)=>n+x.academyPromotions,0),academyRecords.length),olderSalesShare:ratio(sum('olderSales')*100,sum('sales')),targetMetShare:ratio(records.filter(x=>x.targetMet).length*100,records.filter(x=>x.assessed!==false).length)};
  });
  const by=Object.fromEntries(groups.map(x=>[x.investment,x]));
  const transfers=s.transfers.filter(t=>t.directorId&&['free','transfer'].includes(t.kind));
  const valueDeals=transfers.filter(t=>t.investment==='value'&&t.kind==='transfer');
  const jobs=s.directors.flatMap(d=>d.career),sum=(xs,k)=>xs.reduce((n,x)=>n+x[k],0);
  const checks=[
    {name:'all five investment philosophies observed',ok:groups.every(x=>x.clubSeasons>0&&x.signings>0)},
    {name:'youth permanent signings are at most 21',ok:transfers.filter(t=>t.investment==='youth').every(t=>t.age<=21)},
    {name:'rebuild permanent signings are at most 23',ok:transfers.filter(t=>t.investment==='rebuild').every(t=>t.age<=23)},
    {name:'value investors enforce assessed-price limit',ok:valueDeals.every(t=>t.fee<=t.assessedValue*1.15+.01)},
    {name:'win-now signings are older than youth signings',ok:by.winNow.meanSigningAge>by.youth.meanSigningAge+2},
    {name:'win-now shops more frequently than rebuild',ok:by.winNow.attemptsPerClubSeason>by.rebuild.attemptsPerClubSeason},
    {name:'value investors pay less per assessed value than win-now',ok:by.value.paidTransfers>0&&by.winNow.paidTransfers>0&&by.value.paidFeeToAssessedValue<by.winNow.paidFeeToAssessedValue},
    {name:'careers reconcile with recorded seasons and spending',ok:sum(jobs,'seasons')===rows.length&&sum(jobs,'targetsMet')===rows.filter(x=>x.targetMet).length&&Math.abs(sum(jobs,'spent')-sum(rows,'fees'))<.02&&Math.abs(sum(jobs,'sales')-sum(rows,'salesFees'))<.02},
    {name:'AI-only employment with matching football philosophy',ok:s.clubs[0].directorId===undefined&&s.clubs.slice(1).every(c=>G.directorOf(s,c)?.football===c.style)},
  ];
  const changes=s.directorChanges||[];
  return {season:s.season,completedSeasons:[...new Set(rows.map(x=>x.season))].length,groups,appointments:changes.length,reasons:Object.fromEntries(Object.keys(G.DIRECTOR_REASONS).filter(k=>k!=='initial').map(k=>[k,changes.filter(x=>x.reason===k).length])),footballChanges:changes.filter(x=>x.previousFootball!==x.newFootball).length,rehiredDirectors:s.directors.filter(d=>d.career.length>1).length,checks,passed:checks.every(c=>c.ok),interpretation:'Observed cohorts differ in league, wealth and objectives. Controlled same-club tests in tests/test-directors.cjs establish the policy differences; aggregate outcomes describe this run.'};
}
module.exports=directorReport;
if(require.main===module){
  const fs=require('node:fs'),[input,out]=process.argv.slice(2);
  if(!input)throw Error('Usage: node tools/director-report.cjs save.json [out.json]');
  const s=G.importSave(JSON.parse(fs.readFileSync(input,'utf8')));if(!s||!G.validSave(s))throw Error('Invalid save');
  const report=directorReport(s);if(out)fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=2;
}
