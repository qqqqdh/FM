'use strict';
const defaultEngine=require('../engine.js');
module.exports=function leagueMarketReport(s,G=defaultEngine){
  const median=xs=>{const a=xs.sort((x,y)=>x-y);return a.length?a[a.length>>1]:0;},round=n=>+n.toFixed(2),squads=s.clubs.map(()=>[]);
  for(const p of s.players)if(p.club>=0)squads[p.club].push(p);
  const rows=s.leagues.map((l,i)=>{
    const clubs=s.clubs.filter(c=>c.league===i),players=clubs.flatMap(c=>squads[c.id]),starters=clubs.flatMap(c=>c.lineup.map(id=>G.player(s,id)).filter(Boolean)),caps=clubs.map(c=>c.id?G.clubMarketCapacity(s,c):{...G.clubMarketCapacity(s,c),budget:s.budget});
    const net=caps.map((c,n)=>clubs[n].id?round(c.baseBudget+c.carryover+c.income-c.spent):s.budget);
    return {league:i,country:l.country,flag:l.flag,tier:l.tier,clubs:clubs.length,players:players.length,meanOvr:round(players.reduce((n,p)=>n+G.ovr(p),0)/Math.max(1,players.length)),startingOvr:round(starters.reduce((n,p)=>n+G.ovr(p),0)/Math.max(1,starters.length)),marketLevel:G.leagueMarketLevel?round(G.leagueMarketLevel(s,i)):null,medianRecruitmentCeiling:round(median(caps.map(c=>c.rating))),medianBaseBudget:round(median(caps.map(c=>c.standardGrant??c.baseBudget))),medianGrant:round(median(caps.map(c=>c.baseBudget))),medianCash:round(median(caps.map(c=>c.budget))),medianRawCash:round(median(net)),zeroCashClubs:caps.filter(c=>c.budget<=0).length,debtClubs:net.filter(n=>n<0).length,elite85:players.filter(p=>G.ovr(p)>=85).length};
  });
  const elite=s.players.filter(p=>G.ovr(p)>=85),count=Math.ceil(rows.length*.25),strong=[...rows].sort((a,b)=>b.startingOvr-a.startingOvr||a.league-b.league).slice(0,count),rich=[...rows].sort((a,b)=>b.medianCash-a.medianCash||a.league-b.league).slice(0,count);
  const share=xs=>round(xs.reduce((n,l)=>n+l.elite85,0)/Math.max(1,elite.length)*100);
  return {season:s.season,rows,elite85Total:elite.length,elite85Unemployed:elite.filter(p=>p.club<0).length,topQuartileLeagueCount:count,strongLeagueEliteShare:share(strong),richLeagueEliteShare:share(rich),strongLeagues:strong.map(l=>l.league),richLeagues:rich.map(l=>l.league),tierOneShare:share(rows.filter(l=>l.tier===1)),interpretation:'Country and division are reported together. Strong leagues are ranked by current starting-XI OVR; rich leagues by median actual cash. The top quartile is descriptive and changes with league composition. These shares have no uncalibrated pass threshold; tier-one share is historical information, not an economic health gate.'};
};
