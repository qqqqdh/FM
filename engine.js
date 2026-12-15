/* Local, dependency-free game rules. Also loaded by the Node smoke test. */
(function (root) {
  'use strict';
  const LEAGUES = typeof module !== 'undefined' && module.exports ? require('./world.js') : root.TOUCHLINE_WORLD;
  const ROSTERS = LEAGUES.rosters || {};
  const COLORS = ['#ed8b85', '#f47e87', '#87c9ef', '#ef8e81', '#82a8fc', '#e0e6ed', '#b8c4c7', '#d29fae', '#87b5f4', '#c3a0c2', '#7ca5e5', '#ecd586', '#96d18e', '#e1a96d', '#87d2c8', '#c992d1', '#d4b17d', '#84a6d8', '#ef9b9b', '#9cb8a4'];
  const oldCount=l=>l.tier===4?12:l.flag==='PT'&&l.tier===2?15:l.flag==='PT'&&l.tier===3?19:l.flag==='KR'&&l.tier===3?15:l.teams.length;
  const BASE_CLUBS=LEAGUES.reduce((n,l)=>n+oldCount(l),0);
  const CLUBS = LEAGUES.flatMap((l, li) => l.teams.map((name, i) => [name, l.tier===4?name.replace(/\s/g,'').slice(0,3).toUpperCase():`${l.flag}${String(i + 1).padStart(2, '0')}`, COLORS[i % COLORS.length], name + ' 파크', li, Math.round((90 + (l.teams.length - 1 - i) * 8) * (l.tier === 1 ? (li < 15 ? 1 : .6) : l.tier === 2 ? .32 : .12))]));
  const LEGACY_LEAGUES=LEAGUES.filter(l=>l.tier<4).length, LEGACY_CLUBS=LEAGUES.filter(l=>l.tier<4).reduce((n,l)=>n+oldCount(l),0);
  const FORMATIONS = {
    '4-3-3': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW'],
    '4-4-2': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW'],
    '3-5-2': ['GK', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW'],
    '4-2-3-1': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW'],
    '5-3-2': ['GK', 'DF', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW'],
    '4-2-4': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW', 'FW', 'FW'],
    '3-4-3': ['GK', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW'],
    '4-1-4-1': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW']
  };
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const round = n => Math.round(n * 100) / 100;
  const MAX_OVR = 110;
  const START_OVR_BONUS = { EN:8, ES:8, DE:8, IT:8, FR:8, PT:5, NL:5, BE:5, TR:4, SC:4, BR:6, KR:0, JP:0, SA:-1, CN:-2, AU:-2, QA:-2, AE:-2, IR:-2, TH:-4, MY:-4, UZ:-2, IQ:-2 };
  const upgradeLimit = (group, key) => group === 'facilities' && key === 'youth' ? 8 : 5;
  const clubFacilities = (s, club = 0) => club === 0 ? s.facilities : (s.clubs[club].facilities ||= { training: 6 - s.leagues[s.clubs[club].league].tier, youth: Math.max(1,4 - s.leagues[s.clubs[club].league].tier), recovery: 0, stadium: 0 });
  function rng(s) {
    s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
    return s.seed / 4294967296;
  }
  const roster = (s, team = 0) => s.players.filter(p => p.club === team);
  function clubRosters(s) {
    const squads = s.clubs.map(() => []);
    for (const p of s.players) if (p.club >= 0) squads[p.club].push(p);
    return squads;
  }
  // Pre-0.2 OVR from the four base stats; kept only to migrate saves (potential moves with each player's OVR shift).
  const legacyOvr = p => Math.round(p.pos === 'GK' ? p.def * .7 + p.tech * .2 + p.pace * .1 : p.pos === 'DF' ? p.def * .55 + p.pace * .2 + p.tech * .25 : p.pos === 'MF' ? p.tech * .55 + p.def * .2 + p.atk * .25 : p.atk * .6 + p.pace * .25 + p.tech * .15);
  // OVR from the fifteen in-game attributes, weighted by detailed position (OVR_WEIGHTS) and mapped onto the usual scale.
  // The fitted scale preserves the 85+ population; compress ratings above 86 by 10% to preserve the 90+ population too.
  const ovr = p => { const [a, b] = OVR_SCALE[detail(p).position], lin = rawOvr(p) * a + b; return clamp(Math.round(lin - Math.max(0, lin - 86) * .1), 1, MAX_OVR); };
  const seniorMinutes = p => (p.leagueStats?.minutes ?? (p.appearances || 0) * 60) + (p.cupMinutes || 0) + (p.history || []).reduce((n, h) => n + (h.minutes ?? (h.appearances || 0) * 60), 0);
  const prospectFactor = p => p.youthProduct ? .25 + .75 * Math.min(1, seniorMinutes(p) / 2700) : 1;
  // Under 24, price in growth room: 2.2% per point of headroom, so the typical prospect (ten points) keeps the old flat
  // 1.22x and bigger ceilings cost more, up to 1.7x. The owning club knows the true potential; a bidding club passes
  // what it knows (scouted or estimated).
  const ageFactor = (p, potential) => p.age < 24 ? Math.min(1.7, 1 + Math.max(0, (potential ?? ovr(p)) - ovr(p)) * .022) : p.age > 30 ? .75 : 1;
  // Moderate players use a gentler price curve, joined smoothly to the existing elite premium at OVR 85.
  const abilityPremium = rating => {
    const q=Math.max(0,rating-65);
    if(rating<=75)return 1+q/8;
    if(rating>=85)return 1+q*q/80;
    // Interpolate total prices, so the base quadratic cannot amplify a small shift within the 75-79 cohort.
    const [start,low,high,left,right]=rating<80?[75,75,100,55/6,5]:[80,100,3200/9,5,1280/27];
    const t=(rating-start)/5;
    const price=(2*t**3-3*t*t+1)*low+(t**3-2*t*t+t)*5*left+(-2*t**3+3*t*t)*high+(t**3-t*t)*5*right;
    return price/((rating-45)**2/27);
  };
  const baseValueAt=(rating,age)=>Math.max(0,rating-45)**2/27*abilityPremium(rating)*(age>30?.75:1);
  function value(p,potential=p.potential,revealed=true) {
    const rating=ovr(p),current=Math.max(1,Math.round(Math.max(0,rating-45)**2/27*ageFactor(p,potential)*prospectFactor(p)*abilityPremium(rating)));
    if(p.age>=24||!revealed||!Number.isFinite(potential))return current;
    const years=24-p.age,target=Math.min(potential,rating+years*3);
    return Math.max(current,Math.round(baseValueAt(target,24)*.9**years));
  }
  // A gradual contract discount avoids two-year AI renewals swinging the whole market between cheap and full-price seasons.
  const contractPriceFactor = (s,p) => p.transferListed ? .9 : 1 - .1 / Math.max(1,p.contract-s.season);
  const estimatedPotential = p => Math.min(MAX_OVR, ovr(p) + Math.max(0, 24 - p.age) * 2);
  const knowsPotential=(p,club)=>(p.loan?.owner??p.club)===club.id||club.scouting?.some(r=>r.player===p.id&&r.remaining===0)===true;
  const knownPotential = (p,club) => knowsPotential(p,club)?p.potential:estimatedPotential(p);
  const assessedMarketValue=(p,club)=>value(p,knownPotential(p,club),knowsPotential(p,club));
  const wageForOvr = rating => round(.1 + Math.max(0,rating-60)**2*.0009 + Math.max(0,rating-90)**2*.001);
  const marketWage = p => wageForOvr(ovr(p));
  const wage = p => p.salary ?? marketWage(p);
  function recordPlayerCost(p,club,key,amount) {
    if (!amount) return;
    p.clubCosts ||= {};
    const account=p.clubCosts[club] ||= {};
    account[key]=Math.round(((account[key]||0)+amount)*10000)/10000;
  }
  function clubPayrolls(s,post=false) {
    const due=new Float64Array(s.clubs.length);
    for(const p of s.players)if(p.club>=0){
      const amount=wage(p), owner=p.loan?.owner, share=p.loan?.wageShare||0;
      const ownerShare=owner>=0 && owner!==p.club ? amount*share/100 : 0;
      due[p.club]+=amount-ownerShare;
      if (ownerShare) due[owner]+=ownerShare;
      if (post) {
        recordPlayerCost(p,p.club,'wages',amount-ownerShare);
        recordPlayerCost(p,owner,'wages',ownerShare);
      }
    }
    return Array.from(due,round);
  }
  const payroll = (s,cid=0) => clubPayrolls(s)[cid];
  const weeklyWages = s => round(payroll(s) + Object.values(s.staff).reduce((sum, level) => sum + level * .05, 0));
  // Sponsorship and broadcasting continue during league bye weeks; summer has no league income.
  const homeGate = (s, cid = 0) => round((s.leagues[s.clubs[cid].league].tier === 1 ? 8 : 1.5) + (clubFacilities(s,cid).stadium || 0) * 1.25);
  // Below the top flight, broadcast and sponsor money is 95% of the league's average wage bill: gate and cup money close
  // the gap for a typical club, big spenders lose money, and one club raising wages barely moves its own income.
  const payrollNorms = new WeakMap();
  // The club's own wage bill is left out, so it cannot move its own income at all.
  function leaguePayrollNorm(s, cid) {
    const key = `${s.season}:${s.week}:${s.summerWeek || 0}:${s.players.length}`;
    let cached = payrollNorms.get(s);
    if (cached?.key !== key) {
      const due = clubPayrolls(s), sums = new Float64Array(s.leagues.length), counts = new Uint32Array(s.leagues.length);
      s.clubs.forEach(c => { sums[c.league] += due[c.id]; counts[c.league]++; });
      cached = { key, due, sums, counts };
      payrollNorms.set(s, cached);
    }
    const league = s.clubs[cid].league;
    return (cached.sums[league] - cached.due[cid]) / Math.max(1, cached.counts[league] - 1);
  }
  function commercialBonus(s, cid = 0, squad = null) {
    const coefficient=({1:1,2:.5,3:.25,4:.1})[s.leagues[s.clubs[cid].league].tier]||0;
    const ratings = (squad || roster(s,cid)).map(ovr).sort((a,b) => b-a).slice(0,18);
    // Ability drives commercial value; paying inflated wages never raises income.
    return round(Math.max(0, ratings.reduce((sum,n) => sum+n,0) / Math.max(18,ratings.length) - 75) * 1.75*coefficient);
  }
  const LOWER_WEEKLY_GRANT = {2:.5,3:1.5,4:1.25};
  const FOURTH_WEEKLY_GRANT = LOWER_WEEKLY_GRANT[4];
  const WAGE_FUNDS_DIVISOR = {1:1500,2:800,3:400,4:240};
  const SURPLUS_WEIGHT = {1:0,2:.5,3:.8,4:1};
  const grantSchedules = new WeakMap();
  function lowerWeeklyGrant(tier,s,cid) {
    if (!s || tier!==2 && tier!==3) return LOWER_WEEKLY_GRANT[tier] || 0;
    let schedule=grantSchedules.get(s);
    if (schedule?.season!==s.season) {
      const countries=new Map(), weeks=s.totalWeeks||40;
      for (const club of s.clubs) {
        const league=s.leagues[club.league], t=league.tier;
        if (t<2 || t>4) continue;
        if (!countries.has(league.country)) countries.set(league.country,{grants:[[],[],[],[],[]],weekly:{}});
        const {total}=annualMarketGrant(s,club);
        const reduction=club.marketSpending?.season===s.season?club.marketSpending.grantReduction||0:0;
        countries.get(league.country).grants[t].push(total-reduction);
      }
      for (const country of countries.values()) {
        let below=0;
        for (const t of [4,3,2]) {
          const values=country.grants[t].sort((a,b)=>a-b);
          if (!values.length) continue;
          const middle=(values[(values.length-1)>>1]+values[values.length>>1])/2;
          const weekly=Math.max(LOWER_WEEKLY_GRANT[t],Math.ceil((below-middle)*100/weeks-1e-8)/100);
          country.weekly[t]=weekly;
          below=middle+weekly*weeks;
        }
      }
      schedule={season:s.season,countries}; grantSchedules.set(s,schedule);
    }
    return schedule.countries.get(s.leagues[s.clubs[cid].league].country)?.weekly[tier] ?? LOWER_WEEKLY_GRANT[tier];
  }
  function weeklyIncome(s, home = false, cid = 0, squad = null) {
    const tier = s.leagues[s.clubs[cid].league].tier;
    const broadcast = tier === 1 ? 5.5 : Math.max(1, leaguePayrollNorm(s,cid) * .95);
    return round(broadcast + commercialBonus(s,cid,squad) + parachutePayment(s.clubs[cid]) + lowerWeeklyGrant(tier,s,cid) + (home ? homeGate(s,cid) : 0));
  }
  const parachutePayment=club=>round((club.parachute?.amount||0)*(club.parachute?.left===2?.5:club.parachute?.left===1?.25:0));
  function migrateContractTiers(s) {
    for(const p of [...s.players,...(s.academy||[]),...(s.aiAcademy||[])]) {
      const id=p.loan?.owner??p.academyClub??(p.club===-2?0:p.club);
      if(s.clubs[id])p.signedTier??=s.leagues[s.clubs[id].league].tier;
    }
  }
  function settleLowerSupport(s) {
    if (s.lowerSupportSeason===s.season) return;
    const broadcast=new Float64Array(s.clubs.length);
    for (const cup of s.competitions.filter(c=>c.kind==='lower-continental')) {
      for (const m of cup.results) if (m.h!=null && m.a!=null) for (const id of [m.h,m.a]) {
        broadcast[id]+=cupMatchIncome(s,cup,m.h,m.a,id).broadcast;
      }
    }
    const groups=new Map();
    for (const club of s.clubs) {
      const {country,tier}=s.leagues[club.league];
      if (tier<2 || tier>4) continue;
      if (!groups.has(country)) groups.set(country,[[],[],[],[],[]]);
      const regular=clubMarketFinances(s,club).baseBudget+s.totalWeeks*lowerWeeklyGrant(tier,s,club.id);
      groups.get(country)[tier].push({club,regular,amount:regular+broadcast[club.id]});
    }
    for (const divisions of groups.values()) {
      let below=0, regularBelow=0;
      for (const tier of [4,3,2]) {
        const teams=divisions[tier].sort((a,b)=>a.amount-b.amount);
        if (!teams.length) continue;
        const mid=(teams[(teams.length-1)>>1].amount+teams[teams.length>>1].amount)/2;
        teams.sort((a,b)=>a.regular-b.regular);
        const regularMid=(teams[(teams.length-1)>>1].regular+teams[teams.length>>1].regular)/2;
        const gap=Math.max(below-mid,regularBelow-regularMid);
        const topup=Math.max(0,Math.ceil(gap*100-1e-8)/100);
        if (topup) for (const {club} of teams) {
          if (club.id) {
            receiveTransferIncome(s,club.id,topup);
            club.marketSpending.supportTopup=topup;
          } else transact(s,topup,'하부리그 지원금 정산');
        }
        below=mid+topup; regularBelow=regularMid+topup;
      }
    }
    s.lowerSupportSeason=s.season;
  }
  const boardGrant = s => Math.round((100 + clamp(s.confidence, 0, 100) * 4) / s.leagues[0].tier ** 2);
  const summerOpen = s => s.week === s.totalWeeks && (s.summerWeek || 0) < 4;
  const windowOpen = s => s.week < 5 || (s.week >= 11 && s.week < 14) || summerOpen(s);
  const loanEnd = s => s.season + (s.week === s.totalWeeks ? 2 : 1);
  const reserveName = name => name === '빌럼 II' ? null : ({'바르셀로나 아틀레틱':'바르셀로나','레알 마드리드 카스티야':'레알 마드리드','세비야 아틀레티코':'세비야','레알 베티스 Deportivo':'레알 베티스','마리노스 B':'요코하마 F. 마리노스','고베 B':'비셀 고베','안데를레흐트 U23':'안더레흐트'})[name] || (/(?: B\d*| II| U-?23| 리저브(?:팀)?| Reserves?)$/.test(name) ? name.replace(/(?: B\d*| II| U-?23| 리저브(?:팀)?| Reserves?)$/, '') : name.startsWith('용 ') ? name.slice(2) : null);
  const under23Side = club => / U-?23$/.test(club.name) || club.name.startsWith('용 ');
  const RESERVE_PARENT_NAMES = {
    ES:{'레알 사라고사':'사라고사','레알 마요르카':'마요르카','마드리드 라요':'라요 바예카노','SD 카디스':'카디스','Real 에이바르':'에이바르'},
    DE:{'울름':'SSV 울름','빌레펠트':'아르미니아 빌레펠트'},
    IT:{'수드티롤':'쥐트티롤','유베스타비아':'유베 스타비아','CS 피사':'피사','AC 엠폴리':'엠폴리','Sporting 페루자':'페루자','SS 테르니':'테르나나'},
    FR:{'CS 갱강':'갱강','RC 브레스트':'브레스트','Entente 콩카르노':'콩카르노','CS 로리앙':'로리앙'},
    PT:{'UD 톤델라':'톤델라','AD 코비야':'스포르팅 코빌량'},
    BR:{'Esporte 산투스':'산투스'},
    NL:{'AZ':'AZ 알크마르','알메러':'알메러 시티','SV 알메르':'알메러 시티'},
    BE:{'RAAL 라 루비에르':'라 루비에르','스탕다르':'스탕다르 리에주'},
    TR:{'카슴파샤':'카심파샤','코자엘리스포르':'코카엘리스포르','파티흐 카라귐뤼크':'카라귀므뤼크','나질리':'나질리 벨레디예'},
    CN:{'상하이 포트':'상하이 하이강'}, AE:{'샤르자':'샤르자 FC'},
    TH:{'부리람':'부리람 유나이티드','BG 빠툼':'BG 빠툼 유나이티드','방콕 U':'방콕 유나이티드'},
    MY:{'슬랑오르':'슬랑오르 FC','트렝가누':'트렝가누 FC','사바':'사바 FC','피낭':'페낭 FC','파항':'스리 파항'},
    UZ:{'네프치':'네프치 페르가나','로코모티브':'로코모티브 타슈켄트'},
    IQ:{'카르발라':'카르발라 SC','알 쿠와':'알 쿠와 알 자위야','에르빌':'에르빌 SC','나자프':'알 나자프','알 사마와':'사마와 SC'}
  };
  // AI market passes never rename clubs or move them between leagues, so one lookup per club is enough for the pass.
  let marketMemo = null;
  const withMarketMemo = fn => {
    if (marketMemo) return fn();
    marketMemo = { parents: new Map(), fits: new Map(), levels: new Map() };
    try { return fn(); } finally { marketMemo = null; }
  };
  function findReserveParent(s, club) {
    const stem = reserveName(club.name), flag = s.leagues[club.league].flag;
    const name = RESERVE_PARENT_NAMES[flag]?.[stem] || stem;
    return name && s.clubs.find(c => c.id !== club.id && !reserveName(c.name) && (c.name === name || c.name === `${name} 2`) && s.leagues[c.league].flag === flag);
  }
  function restoreReserveLinks(s) {
    for (const club of s.clubs) {
      if (club.reserveParentId == null && reserveName(club.name)) club.reserveParentId = findReserveParent(s,club)?.id ?? null;
    }
  }
  const reserveParent = (s, club) => {
    if (club.reserveParentId !== undefined) return s.clubs[club.reserveParentId];
    if (marketMemo?.parents.has(club.id)) return marketMemo.parents.get(club.id);
    const parent = findReserveParent(s,club);
    marketMemo?.parents.set(club.id, parent);
    return parent;
  };
  const reserveMinTier = (s,club) => reserveName(club.name) ? (['DE','KR','JP'].includes(s.leagues[club.league].flag) ? 3 : 2) : 1;
  const marketTick = s => s.season * 52 + s.week + (s.summerWeek || 0);
  const transferWindow = (s,week) => week===s.totalWeeks ? 'summer' : week<5 ? 'opening' : week>=11&&week<14 ? 'midseason' : null;
  const permanentTransfer = t => t.kind===undefined
    ? Number.isInteger(t.from)&&Number.isInteger(t.to)&&!/시즌 임대|임대료|\[(?:AI|2군) 임대\]|내부 이동/.test(t.text)
    : t.kind==='transfer'||t.kind==='free';
  function playerFinances(s,p) {
    const rows = new Map();
    function row(club) {
      if (!rows.has(club)) rows.set(club,{club,paid:0,received:0,wages:0,otherPaid:0,otherReceived:0});
      return rows.get(club);
    }
    for (const t of s.transfers) {
      if (t.player!==p.id || !Number.isInteger(t.to) || !Number.isInteger(t.from)) continue;
      if (t.to>=0) row(t.to).paid+=t.cost??t.fee??0;
      if (t.from>=0) row(t.from).received+=t.fee||0;
      if (t.compensation?.club>=0) row(t.compensation.club).received+=t.compensation.fee||0;
    }
    for (const [club,account] of Object.entries(p.clubCosts||{})) Object.assign(row(Number(club)),account);
    return [...rows.values()];
  }
  function lockedTransfers(s){
    const window=transferWindow(s,s.week);
    const ids=new Set();
    if(window)for(const t of s.transfers){
      if(t.season!==s.season||!Number.isInteger(t.week)||transferWindow(s,t.week)!==window||!permanentTransfer(t))continue;
      ids.add(t.player);
      if(t.swapPlayer!==undefined)ids.add(t.swapPlayer);
    }
    return ids;
  }
  const transferLocked = (s,id) => (marketMemo ? (marketMemo.lockedTransfers ||= lockedTransfers(s)) : lockedTransfers(s)).has(Number(id));
  const transferLockedMessage = '이번 이적시장에서 이미 영입된 선수는 다음 이적시장부터 다시 완전이적할 수 있습니다.';
  function leagueMarketLevel(s,li){
    if(marketMemo?.levels.has(li))return marketMemo.levels.get(li);
    const league=s.leagues[li],base=74+(START_OVR_BONUS[league.flag]||0)-(league.tier-1)*8;
    let total=0,count=0;
    for(const c of s.clubs)if(c.league===li)for(const id of c.lineup){const p=player(s,id);if(p?.club===c.id){total+=ovr(p);count++;}}
    // Blend the country's baseline with visible current-XI ratings, never hidden potential.
    const level=(count?(base+total/count)/2:base) + (league.prestige || 0);
    marketMemo?.levels.set(li,level);return level;
  }
  const INTERNATIONAL_WEIGHTS = { champions:1, 'afc-champions':1, europa:.7, 'club-world-cup':1.4 };
  function initializeLeaguePrestige(s) {
    if (s.leagues.every(l => l.prestige !== undefined)) return;
    // Older saves retain past winners but only this season's full match results.
    const majorCups = new Map(s.competitions.filter(c => Object.hasOwn(INTERNATIONAL_WEIGHTS,c.id)).map(c => [c.name,INTERNATIONAL_WEIGHTS[c.id]]));
    const champions = new Map();
    for (const h of s.honors || []) {
      const age = s.season-h.season, weight = majorCups.get(h.competition);
      if (!weight || age < 1 || age > 3 || !s.clubs[h.winner]) continue;
      const flag = s.leagues[s.clubs[h.winner].league].flag;
      champions.set(flag,(champions.get(flag)||0) + weight * .7 ** (age-1));
    }
    for (const l of s.leagues) l.prestige ??= round(Math.min(8,champions.get(l.flag)||0) * (l.tier===1 ? 1 : .25));
  }
  function updateLeaguePrestige(s) {
    const scores = new Map(), entries = new Map();
    const priorTiers = new Map((s.directorSeasons || []).filter(r=>r.season===s.season-1).map(r=>[r.club,r.tier]));
    for (const move of s.promotionHistory || []) if (move.season===s.season-1) {
      const old = s.leagues.find(l=>l.name===move.from);
      if (old) priorTiers.set(move.club,old.tier);
    }
    for (const cup of s.competitions) {
      const lower = cup.kind==='lower-continental', weight = lower ? .65 : Object.hasOwn(INTERNATIONAL_WEIGHTS,cup.id) ? INTERNATIONAL_WEIGHTS[cup.id] : 0;
      if (!weight || !cup.results.length) continue;
      const flags = new Set(cup.participants.map(id=>s.leagues[s.clubs[id].league].flag));
      if (flags.size < 2) continue;
      const representatives = new Map();
      for (const [i,id] of cup.participants.entries()) {
        const home = s.leagues[s.clubs[id].league];
        const tier = lower ? (cup.qualifyingTiers?.[i] ?? priorTiers.get(id) ?? home.tier) : 1;
        const league = s.leagues.find(l=>l.flag===home.flag && l.tier===tier);
        if (league) representatives.set(id,league);
      }
      const played = new Set();
      for (const m of cup.results) {
        const home=representatives.get(m.h), away=representatives.get(m.a);
        if (!home || !away) continue;
        played.add(m.h); played.add(m.a);
        const result = m.winner===m.h ? 1 : m.winner===m.a ? -1 : Math.sign(m.hg-m.ag);
        const points = result * weight * (m.label==='결승' ? 3 : m.winner!=null ? 2 : 1);
        scores.set(home,(scores.get(home)||0)+points);
        scores.set(away,(scores.get(away)||0)-points);
      }
      for (const id of played) {
        const league = representatives.get(id);
        entries.set(league,(entries.get(league)||0)+1);
      }
    }
    const performance = l => (scores.get(l)||0)/Math.max(1,entries.get(l)||0);
    const top = new Map(s.leagues.filter(l=>l.tier===1).map(l=>[l.flag,performance(l)]));
    for (const l of s.leagues) {
      const change = performance(l) + (l.tier===1 ? 0 : .25*(top.get(l.flag)||0));
      l.prestige = round(clamp((l.prestige||0)*.7 + change,-8,8));
    }
  }
  function trackFourthSigning(s,p,club) {
    if (p && club && p.age<=23 && s.leagues[club.league].tier===4)
      (p.fourthRecruitments ||= []).push({club:club.id,start:marketTick(s),minutes:0});
  }
  const recordTransfer = (s, p, entry) => {
    const buyer=s.clubs[entry.to];
    const recruitment=buyer?.id>0?{coachStyle:buyer.coachStyle,skills:Object.fromEntries(['passing','vision','dribbling','stamina','acceleration','tackling'].map(key=>[key,detail(p).attributes[key]]))}:{};
    const director=directorOf(s,buyer),seller=directorOf(s,s.clubs[entry.from]);
    const kind=entry.kind || (entry.to===undefined?'release':entry.text.includes('[1군 승격]')?'internal':p.loan?'loan':entry.from===-1?'free':'transfer');
    if (kind==='free'||kind==='transfer') {
      trackFourthSigning(s,p,buyer);
      if (entry.swapPlayer!==undefined) trackFourthSigning(s,player(s,entry.swapPlayer),s.clubs[entry.from]);
    }
    const assessedValue=director?assessedMarketValue({...p,club:entry.from},buyer):value(p);
    if(director&&kind!=='internal'){
      const a=directorActivity(s,buyer);
      if (kind==='transfer' && domesticLowerSeller(s,buyer,s.clubs[entry.from])) countDomesticSearch(a,'signed');
      if(kind==='loan'){a.loans++;a.fees+=entry.cost??entry.fee??0;}
      else if(['free','transfer'].includes(kind)){a.signings++;a.ageTotal+=p.age;a.u23+=Number(p.age<=23);a.u21+=Number(p.age<=21);a.fees+=entry.cost??entry.fee??0;a.fa+=Number(kind==='free');if(kind==='transfer'&&entry.fee>0){a.paid++;a.paidFees+=entry.fee;a.paidValue+=assessedValue;}}
    }
    if(kind==='internal')p.reserveCallUp={reserve:entry.from,parent:entry.to,season:s.season,week:s.week,minutes:0};
    if(seller&&kind==='transfer'){const a=directorActivity(s,s.clubs[entry.from]);a.sales++;a.salesFees+=entry.fee||0;a.olderSales+=Number(p.age>=29);}
    s.transfers.unshift({ ...entry, kind, age:p.age, ovr:ovr(p), ...(buyer?{toTier:s.leagues[buyer.league].tier}:{}), ...(s.clubs[entry.from]?{fromTier:s.leagues[s.clubs[entry.from].league].tier}:{}), ...recruitment, ...(director?{directorId:director.id,investment:director.investment,football:director.football,assessedValue}:{}), ...(seller?{sellerDirectorId:seller.id,sellerInvestment:seller.investment}:{}) });
    if(marketMemo?.lockedTransfers&&transferWindow(s,s.week)&&(kind==='transfer'||kind==='free')){
      marketMemo.lockedTransfers.add(p.id);
      if(entry.swapPlayer!==undefined)marketMemo.lockedTransfers.add(entry.swapPlayer);
    }
  };
  // FA compensation: within the season a player leaves, the signing club pays his last club. Academy graduates 15%, others 10%.
  const FA_COMPENSATION = .1, YOUTH_COMPENSATION = .15;
  function trainingCompensation(s,p,buyer=0) {
    const claim=p.trainingCompensation;
    if (p.club!==-1 || claim?.season!==s.season || claim.club===buyer) return null;
    const rate=claim.rate ?? YOUTH_COMPENSATION;
    return {club:claim.club,fee:round(value(p)*rate),label:rate===FA_COMPENSATION?'전 소속 구단 보상금':'유스 육성 보상금'};
  }
  const transferWindowLabel = s => summerOpen(s) ? `여름 이적시장 · ${4 - (s.summerWeek || 0)}주 남음` : s.week < 5 ? `개막 이적시장 · ${5-s.week}주 남음` : s.week >= 11 && s.week < 14 ? `중간 이적시장 · ${14-s.week}주 남음` : s.week < 11 ? '12라운드 재개장 · FA 상시 영입' : s.week < s.totalWeeks ? '시즌 종료 후 여름 시장 · FA 상시 영입' : '다음 시즌 재개장 · FA 상시 영입';
  const loyalty = (s, p) => p.joinedClub === (p.loan?.owner ?? (p.club === -2 ? 0 : p.club)) && p.club !== -1 ? clamp(Math.floor((marketTick(s) - (p.joinedAt ?? marketTick(s))) / 52 * 10), 0, 80) : 0;
  function movePlayer(s, p, club) {
    const offer = p.contractOffer;
    const spell=p.fourthRecruitments?.at(-1);
    if (spell && spell.end===undefined && spell.club!==club) spell.end=marketTick(s);
    const from = p.loan?.owner ?? p.club;
    discardAuction(s,p.id,'cancelled');
    if(marketMemo?.auctionSquads){if(p.club>=0)marketMemo.auctionSquads[p.club]=marketMemo.auctionSquads[p.club].filter(q=>q!==p);if(club>=0)marketMemo.auctionSquads[club].push(p);}
    p.transferListed=false;
    s.incoming=s.incoming.filter(o=>o.player!==p.id);
    s.transferList=(s.transferList||[]).filter(id=>id!==p.id);
    if (p.reserveCallUp && club!==p.reserveCallUp.parent) delete p.reserveCallUp;
    p.club = club; p.joinedClub = club; p.joinedAt = marketTick(s);
    if (club>=0) p.signedTier=s.leagues[s.clubs[club].league].tier;
    delete p.contractOffer; delete p.freeSince; delete p.renewedAt; delete p.retirementRequestSeason;
    if (club !== -1) delete p.trainingCompensation;
    if (club === -1) { p.freeSince = marketTick(s); if (offer?.expires >= marketTick(s)) p.contractOffer = offer; }
    if (club === -1 && from >= 0) p.trainingCompensation = { club:from, season:s.season, rate:FA_COMPENSATION };
  }
  const outsideOffer = (s, p) => p.club === 0 && !p.loan && p.contract <= s.season + 1 && p.contractOffer?.expires >= marketTick(s) ? p.contractOffer : null;
  // Every pool that holds player ids, so new players never collide with AI academy prospects.
  const nextPlayerId = s => [...s.players, ...s.academy, ...(s.aiAcademy || []), ...(s.retiredPlayers || [])].reduce((n, p) => Math.max(n, p.id), 0) + 1;
  const indexes = new WeakMap();
  function player(s, id) {
    let index = indexes.get(s);
    if (!index || index.size !== s.players.length + (s.retiredPlayers?.length || 0)) { index = new Map([...(s.retiredPlayers || []), ...s.players].map(p => [p.id, p])); indexes.set(s, index); }
    return index.get(Number(id));
  }
  function singleRoundRobin(ids) {
    const rotation = ids.slice(), rounds = [];
    if (rotation.length % 2) rotation.push(null);
    for (let r = 0; r < rotation.length - 1; r++) {
      const matches = [];
      for (let i = 0; i < rotation.length / 2; i++) {
        const h = rotation[i], a = rotation[rotation.length - 1 - i];
        if (h !== null && a !== null) matches.push(r % 2 ? [a, h] : [h, a]);
      }
      rounds.push(matches);
      rotation.splice(1, 0, rotation.pop());
    }
    return rounds;
  }
  function roundRobin(ids) {
    const rounds = singleRoundRobin(ids);
    return rounds.concat(rounds.map(r => r.map(([h, a]) => [a, h])));
  }
  const CURRENT_CALENDAR = 4;
  function scheduleFor12Teams(ids, balancedVenues) {
    const single = singleRoundRobin(ids);
    const r2 = single.map(r => r.map(([h, a]) => [a, h]));
    const top6 = ids.slice(0, 6), bot6 = ids.slice(6, 12);
    const topRounds = singleRoundRobin(top6), botRounds = singleRoundRobin(bot6);
    const finalRounds = Array.from({ length: 5 }, (_, w) => [...topRounds[w], ...botRounds[w]]);
    if (!balancedVenues) {
      const r3 = single.map((r, i) => r.map(([h, a]) => i % 2 === 0 ? [h, a] : [a, h]));
      return [...single, ...r2, ...r3, ...finalRounds];
    }
    // Three of the six cross-group offsets are home. Within a group the split reverses the third meeting.
    function thirdMeeting([a, b]) {
      const i = ids.indexOf(a), j = ids.indexOf(b);
      const first = Math.min(i, j), second = Math.max(i, j);
      const offset = (second - first) % 6;
      return offset < 3 ? [ids[first], ids[second]] : [ids[second], ids[first]];
    }
    const third = single.map(round => round.map(thirdMeeting));
    const split = finalRounds.map(round => round.map(pair => thirdMeeting(pair).reverse()));
    return [...single, ...r2, ...third, ...split];
  }
  function balanceRoundPair(first, second) {
    const opponents = round => new Map(round.flatMap(([a, b]) => [[a, b], [b, a]]));
    const firstOpponent = opponents(first), secondOpponent = opponents(second);
    const firstHosts = new Set();
    // Two rounds without byes form even cycles. Alternate hosts along each cycle to give each club one home game.
    for (const [a, b] of first) {
      if (firstHosts.has(a) || firstHosts.has(b)) continue;
      let club = a;
      while (!firstHosts.has(club)) {
        firstHosts.add(club);
        club = secondOpponent.get(firstOpponent.get(club));
      }
    }
    for (const match of first) if (!firstHosts.has(match[0])) match.reverse();
    for (const match of second) if (firstHosts.has(match[0])) match.reverse();
  }
  function schedule(clubs, leagues, calendarVersion) {
    const compact = calendarVersion >= 2;
    const leagueRounds = leagues.map((league, group) => {
      const ids = Array.isArray(clubs) ? clubs.filter(c => c.league === group).map(c => c.id) : Array.from({ length: league.teams.length }, (_, i) => i);
      if (league.rounds === 38 && ids.length === 12 || !compact && ids.length === 12 && league.tier === 1) return scheduleFor12Teams(ids, calendarVersion >= 3);
      const sizes = Array.isArray(league.groupSizes) && league.groupSizes.reduce((a, n) => a + n, 0) === ids.length ? league.groupSizes : [ids.length];
      let offset = 0;
      const groupedRounds = sizes.map(size => {
        const rounds = roundRobin(ids.slice(offset, offset + size)); offset += size;
        if (sizes.length === 1 && league.rounds > rounds.length) {
          const extra = league.rounds - rounds.length;
          const draw = extra >= rounds.length ? rounds : singleRoundRobin(ids);
          const extraRounds = draw.slice(0, extra).map(round => round.map(([h, a]) => [a, h]));
          if (calendarVersion >= 4 && extra < rounds.length && ids.length % 2 === 0) {
            for (let i = 1; i < extraRounds.length; i += 2) balanceRoundPair(extraRounds[i - 1], extraRounds[i]);
          }
          rounds.push(...extraRounds);
        }
        return rounds;
      });
      const total = Math.max(0, ...groupedRounds.map(rounds => rounds.length));
      return Array.from({ length: total }, (_, week) => groupedRounds.flatMap(rounds => rounds[week] || []));
    });
    if (compact) {
      const weeks=40, calendar=Array.from({length:weeks},()=>[]);
      for (let li=0;li<leagues.length;li++) {
        const rounds=leagueRounds[li], count=rounds.length;
        if (!count) continue;
        const span=leagues[li].calendarSpan || (count>=34?40:count>=30?38:count>=26?34:count>=22?32:Math.min(30,count+10));
        const start=leagues[li].calendarStart ?? Math.floor((weeks-span)/2);
        rounds.forEach((matches,i)=>calendar[start+Math.floor((i+.5)*span/count)].push(...matches));
      }
      return calendar;
    }
    const total = Math.max(0, ...leagueRounds.map(r => r.length));
    return Array.from({ length: total }, (_, week) => leagueRounds.flatMap(rounds => rounds[week] || []));
  }
  function fixtureSlots(fixtures) {
    const slots=[], occupied=[];
    for(const match of fixtures||[]) {
      const [home,away]=match;
      let i=0;
      while(occupied[i]?.has(home)||occupied[i]?.has(away))i++;
      if(!occupied[i]){occupied.push(new Set());slots.push([]);}
      occupied[i].add(home);occupied[i].add(away);
      slots[i].push(match);
    }
    return slots.length?slots:[[]];
  }
  const available = p => p.injury === 0 && p.banned === 0;
  const ageWear = p => clamp(Math.floor((p.age - 30) / 3) + 1, 0, 4);
  function agingLoss(p) {
    // Goalkeepers decline one year later; technical skills fade more slowly than physical ones.
    const age = p.age - (p.pos === 'GK' ? 1 : 0);
    const [ability, technique, physical] = age < 30 ? [0,0,0] : age < 32 ? [0,0,1] : age < 35 ? [1,0,3] : age < 38 ? [4,2,6] : [6,4,8];
    return {atk:ability,def:ability,tech:technique,pace:physical,physical};
  }
  function injuryDuration(s, p, base) {
    const medic = p.club === 0 ? Math.floor(s.staff.medic / 2) : 1;
    return Math.max(1, Math.ceil(base * (1 + ageWear(p) * .35)) - medic);
  }
  function recoverPlayer(p, weeks = 1) {
    for (let week = 0; week < weeks; week++) {
      const injured = p.injury > 0;
      p.injury = Math.max(0, p.injury - 1);
      const gain = injured ? Math.max(1, 4-ageWear(p)) : 15-ageWear(p)*2;
      // Rehabilitation ends before match fitness returns; no instant 100% on clearance.
      p.fitness = clamp(p.fitness + gain, 35, p.injury ? 65 : injured ? 75 : 100);
    }
  }
  // kicking: long-range shots, curled efforts and set pieces.
  const DETAILS = { finishing: '골 결정력', passing: '패스', vision: '시야', dribbling: '드리블', crossing: '크로스', tackling: '태클', marking: '마킹', positioning: '위치 선정', acceleration: '가속력', stamina: '지구력', strength: '몸싸움', heading: '헤더', reflexes: '반사신경', handling: '볼 처리', kicking: '킥' };
  // The original fourteen are generated from the base stats; kicking is derived from them (see kickRating).
  const GENERATED_DETAILS = Object.keys(DETAILS).filter(k => k !== 'kicking');
  const DETAIL_GROUPS = { atk: ['finishing', 'heading'], tech: ['passing', 'vision', 'dribbling', 'crossing', 'kicking'], def: ['tackling', 'marking', 'positioning', 'reflexes', 'handling'], pace: ['acceleration', 'stamina', 'strength'] };
  // OVR weights per detailed position over the fifteen attributes (each row sums to 1). OVR_SCALE then maps the raw
  // weighted sum onto the long-standing OVR scale (fitted on a new game), so value, wage and league thresholds still hold.
  const OVR_WEIGHTS = {
    GK: { reflexes:.35, handling:.30, positioning:.15, passing:.05, kicking:.05, acceleration:.05, strength:.05 },
    CB: { tackling:.25, marking:.25, positioning:.20, heading:.12, strength:.10, acceleration:.04, passing:.04 },
    LB: { tackling:.18, marking:.14, positioning:.12, acceleration:.16, stamina:.14, crossing:.14, passing:.07, dribbling:.05 },
    RB: { tackling:.18, marking:.14, positioning:.12, acceleration:.16, stamina:.14, crossing:.14, passing:.07, dribbling:.05 },
    DM: { tackling:.20, positioning:.20, passing:.18, marking:.12, stamina:.12, strength:.10, vision:.08 },
    CM: { passing:.24, vision:.18, stamina:.12, positioning:.10, tackling:.10, dribbling:.10, kicking:.08, acceleration:.08 },
    AM: { vision:.22, passing:.20, dribbling:.18, kicking:.14, finishing:.12, acceleration:.08, positioning:.06 },
    LW: { dribbling:.22, acceleration:.20, crossing:.16, finishing:.12, passing:.10, kicking:.10, stamina:.10 },
    RW: { dribbling:.22, acceleration:.20, crossing:.16, finishing:.12, passing:.10, kicking:.10, stamina:.10 },
    ST: { finishing:.30, heading:.14, acceleration:.14, positioning:.12, strength:.12, kicking:.10, dribbling:.08 },
  };
  const OVR_SCALE = { GK:[.978,-4.38], CB:[.968,-.69], LB:[.999,-.69], RB:[.998,-.58], DM:[1,.32], CM:[.955,.07], AM:[.976,-1.73], LW:[1.008,1.44], RW:[.998,2.02], ST:[1.003,.4] };
  const kickRating = p => clamp(Math.round(p.attributes.passing * .5 + p.attributes.finishing * .3 + p.attributes.vision * .2 + ((p.id * 13 + 5) % 9) - 4), 1, MAX_OVR);
  const rawOvr = p => { const a = detail(p).attributes, w = OVR_WEIGHTS[p.position]; let n = 0; for (const k in w) n += a[k] * w[k]; return n; };
  const PLAYER_PROFILES = {
    GK: [{reflexes:12,handling:4,passing:-8,vision:-8}, {reflexes:-4,handling:8,passing:14,vision:10,dribbling:-8,crossing:-8}],
    CB: [{tackling:10,marking:10,passing:-8,vision:-8}, {tackling:-6,positioning:8,passing:14,vision:10,dribbling:-10,crossing:-10}],
    FB: [{acceleration:12,stamina:-8,crossing:14,marking:-8}, {acceleration:-8,stamina:12,crossing:-10,marking:10,tackling:6}],
    DM: [{passing:12,vision:12,dribbling:-10,crossing:-10}, {tackling:12,marking:8,stamina:10,passing:-10,vision:-8}],
    CM: [{passing:14,vision:12,dribbling:-12,crossing:-12}, {stamina:14,positioning:10,tackling:8,finishing:-8}, {dribbling:14,acceleration:10,passing:-8,vision:-8}],
    AM: [{passing:10,vision:14,dribbling:-8}, {dribbling:14,acceleration:10,vision:-8}],
    W: [{dribbling:14,acceleration:12,crossing:-10,passing:-8}, {crossing:14,passing:8,dribbling:-8,acceleration:-6}],
    ST: [{heading:14,strength:12,acceleration:-10}, {finishing:14,acceleration:12,heading:-12,strength:-8}]
  };
  const DETAIL_BIAS = {
    GK: {reflexes:4,handling:4,tackling:-8,marking:-8,positioning:-4},
    field: {reflexes:-16,handling:-16}
  };
  function playerProfile(p) {
    const position = p.position || POSITION_GROUPS[p.pos][p.id % POSITION_GROUPS[p.pos].length];
    const key = ['LB','RB'].includes(position) ? 'FB' : ['LW','RW'].includes(position) ? 'W' : position;
    const options = PLAYER_PROFILES[key];
    return options[((Math.imul(p.id, 2654435761) >>> 0) >>> 12) % options.length];
  }
  const POSITIONS = { GK: '골키퍼', CB: '센터백', LB: '왼쪽 풀백', RB: '오른쪽 풀백', DM: '수비형 미드필더', CM: '중앙 미드필더', AM: '공격형 미드필더', LW: '왼쪽 윙어', RW: '오른쪽 윙어', ST: '스트라이커' };
  const POSITION_GROUPS = { GK:['GK'], DF:['LB','CB','CB','RB'], MF:['DM','CM','AM','CM'], FW:['LW','ST','RW','ST'] };
  const positionGroup = position => Object.keys(POSITION_GROUPS).find(group => POSITION_GROUPS[group].includes(position));
  const SLOTS = {
    '4-3-3': ['GK','LB','CB','CB','RB','DM','CM','CM','LW','ST','RW'],
    '4-4-2': ['GK','LB','CB','CB','RB','LW','CM','CM','RW','ST','ST'],
    '3-5-2': ['GK','CB','CB','CB','LB','DM','CM','AM','RB','ST','ST'],
    '4-2-3-1': ['GK','LB','CB','CB','RB','DM','DM','LW','AM','RW','ST'],
    '5-3-2': ['GK','LB','CB','CB','CB','RB','DM','CM','AM','ST','ST'],
    '4-2-4': ['GK','LB','CB','CB','RB','DM','CM','LW','ST','ST','RW'],
    '3-4-3': ['GK','CB','CB','CB','LB','CM','CM','RB','LW','ST','RW'],
    '4-1-4-1': ['GK','LB','CB','CB','RB','DM','LW','CM','CM','RW','ST']
  };
  const INSTRUCTIONS = { movement: { hold: '자리 유지', overlap: '바깥으로 오버랩', invert: '안으로 좁히기', channel: '채널 침투', roam: '자유롭게 이동' }, runs: { hold: '후방 대기', support: '상황에 맞춰 전진', forward: '적극적으로 전진' }, passing: { short: '짧은 패스', mixed: '혼합 패스', direct: '직선적인 패스' }, pressing: { contain: '지역 지키기', normal: '균형 압박', intense: '적극 압박' } };
  Object.assign(INSTRUCTIONS, { dribbling: { safe:'패스 우선', balanced:'상황 판단', takeOn:'돌파 우선' }, shooting: { patient:'좋은 기회만', balanced:'상황 판단', often:'적극 슈팅' }, crossing: { low:'낮은 크로스', mixed:'혼합', high:'높은 크로스' }, marking: { zonal:'지역 수비', tight:'밀착 수비', cover:'뒷공간 커버' } });
  const AI_STYLES = {
    '점유': {formation:'4-3-3',passing:0,press:1,tempo:0,line:1},
    '압박': {formation:'4-2-3-1',passing:1,press:2,tempo:2,line:1},
    '역습': {formation:'4-4-2',passing:2,press:0,tempo:2,line:-1},
    '수비': {formation:'5-3-2',passing:1,press:0,tempo:0,line:-1},
    '티키타카': {formation:'4-3-3',passing:0,press:1,tempo:0,line:1},
    '게겐프레싱': {formation:'4-2-3-1',passing:1,press:2,tempo:2,line:1},
    '토탈 풋볼': {formation:'4-3-3',passing:0,press:2,tempo:1,line:1},
    '포지셔널 플레이': {formation:'4-2-3-1',passing:0,press:1,tempo:1,line:1},
    '로우 블록': {formation:'5-3-2',passing:1,press:0,tempo:0,line:-1},
    '맨투맨 하이프레스': {formation:'3-5-2',passing:1,press:2,tempo:2,line:1},
    '다이렉트 플레이': {formation:'4-4-2',passing:2,press:1,tempo:2,line:0},
    '윙 플레이': {formation:'4-3-3',passing:1,press:1,tempo:1,line:0},
    '수직적 점유 축구': {formation:'4-2-3-1',passing:0,press:1,tempo:2,line:1},
    '관계주의 축구': {formation:'4-3-3',passing:0,press:1,tempo:1,line:0},
    '유연한 하이브리드': {formation:'4-2-3-1',passing:1,press:1,tempo:1,line:0}
  };
  const STYLE_WEIGHTS = {
    '티키타카': {passing:.4,vision:.3,dribbling:.2,positioning:.1},
    '게겐프레싱': {stamina:.3,acceleration:.3,tackling:.2,positioning:.2},
    '토탈 풋볼': {positioning:.3,passing:.25,vision:.2,stamina:.25},
    '포지셔널 플레이': {positioning:.35,passing:.3,vision:.25,dribbling:.1},
    '로우 블록': {marking:.3,tackling:.25,positioning:.3,heading:.15},
    '맨투맨 하이프레스': {acceleration:.3,stamina:.3,marking:.2,tackling:.2},
    '다이렉트 플레이': {heading:.3,strength:.25,passing:.25,positioning:.2},
    '윙 플레이': {acceleration:.3,dribbling:.25,crossing:.3,stamina:.15},
    '수직적 점유 축구': {passing:.35,vision:.3,dribbling:.2,acceleration:.15},
    '관계주의 축구': {passing:.3,dribbling:.3,vision:.25,positioning:.15},
    '유연한 하이브리드': {passing:.2,vision:.2,stamina:.2,positioning:.2,acceleration:.2}
  };
  const styleRating = (p, style) => Object.entries(STYLE_WEIGHTS[style] || {}).reduce((n,[key,weight])=>n+detail(p).attributes[key]*weight,0);
  function applyAIStyle(club, fresh = false) {
    if (!club.id || club.style) return;
    club.style = fresh ? Object.keys(AI_STYLES)[club.id % 4] : club.tactics.passing === 0 ? '점유' : club.tactics.passing === 2 ? '역습' : club.tactics.press === 2 ? '압박' : '수비';
    club.coachStyle = club.style;
    if (fresh) Object.assign(club.tactics, AI_STYLES[club.style], {formation:club.tactics.formation,preset:club.style});
  }
  const defaultInstruction = () => ({ movement:'hold', runs:'support', passing:'mixed', pressing:'normal', dribbling:'balanced', shooting:'balanced', crossing:'mixed', marking:'zonal', attackX:null, attackY:null, defendX:null, defendY:null });
  const ATTACK_PATTERNS = {
    balanced: {label:'균형 전개', description:'포메이션과 선수별 지시에 따라 패스 길을 찾습니다.'},
    halfSpace: {label:'하프스페이스 침투', description:'윙어가 중앙과 측면 사이로 파고들어 전진 패스를 받습니다. 윙어가 없으면 중앙 미드필더가 침투합니다.', finish:'하프스페이스 침투 후 슈팅'},
    underlap: {label:'언더랩', description:'윙어가 폭을 유지하고 풀백이 그 안쪽으로 침투합니다. 윙어가 없으면 윙백이 벌리고 미드필더가 안쪽으로 뜁니다.', finish:'언더랩 패스를 받아 마무리'},
    switchPlay: {label:'반대 측면 전환', description:'양쪽 측면 선수가 넓게 서서 반대편에서 오는 대각선 패스를 받습니다.', finish:'반대 측면 전환 후 슈팅'},
    cutback: {label:'골라인 측면 돌파', description:'측면 선수가 골라인 가까이 전진합니다. 기본 마무리는 뒤에서 들어오는 동료에게 주는 컷백입니다.', finish:'컷백을 받아 마무리'},
    falseNine: {label:'펄스 나인', description:'스트라이커 한 명이 내려와 공을 연결하고 윙어나 짝 공격수가 그 앞 공간으로 침투합니다.', finish:'내려온 스트라이커와 연계 후 슈팅'},
    deepPivot: {label:'후방 플레이메이커', description:'미드필더 한 명이 센터백 앞에 내려와 첫 패스를 받고 전방을 연결합니다.', finish:'후방 플레이메이커의 전진 패스 후 슈팅'}
  };
  const FINAL_BALLS = {
    balanced:{label:'상황에 맞게',description:'전개 패턴과 선수별 지시에 따라 마지막 패스를 고릅니다.'},
    cutback:{label:'컷백',description:'골라인 근처에서 뒤로 내주고 중앙의 동료가 마무리합니다.',finish:'컷백을 받아 마무리'},
    earlyCross:{label:'얼리 크로스',description:'풀백이 골라인에 닿기 전에 크로스를 올려 박스 안 주자의 헤더를 노립니다.',finish:'얼리 크로스에 이은 헤더'},
    throughBall:{label:'침투 패스',description:'중앙에서 수비 뒷공간을 향해 뛰는 선수에게 전진 패스를 넣습니다.',finish:'수비 뒷공간으로 들어간 패스 후 슈팅'},
    lateRun:{label:'2선 침투',description:'전방에서 공을 연결하는 동안 중앙 미드필더가 뒤늦게 박스에 들어와 슈팅합니다.',finish:'2선에서 침투해 마무리'}
  };
  const TRANSITIONS = {
    balanced:{label:'균형 유지',description:'기존 압박 강도와 수비 라인에 따라 대응합니다.'},
    counterpress:{label:'즉시 압박',description:'공 주변을 압박해 짧은 전개를 방해합니다. 압박을 넘기는 긴 패스에 뒷공간을 내줍니다.'},
    regroup:{label:'대형 복귀',description:'먼저 물러나 뒷공간을 지킵니다. 상대가 짧은 패스로 올라올 시간은 늘어납니다.'}
  };
  const TACTICAL_PHASES = {
    attackPattern:{label:'공격 전개',options:ATTACK_PATTERNS},
    finalBall:{label:'마무리 방식',options:FINAL_BALLS},
    transition:{label:'수비 전환',options:TRANSITIONS}
  };
  const validPhases = plan => Object.entries(TACTICAL_PHASES).every(([field,{options}]) =>
    plan?.[field]===undefined || typeof plan[field]==='string' && Object.hasOwn(options,plan[field]));
  function teamPlan(s, cid) {
    const club = s.clubs[cid];
    return cid===0 ? club.tactics : s.coaches?.[club.coachId-1]?.matchPlan ?? club.tactics;
  }
  const COACH_FIELD_BY_SLOT = { CB:'marking', LB:'movement', RB:'movement', DM:'passing', CM:'passing', AM:'passing', ST:'shooting' };
  const COACH_ORDERS = {
    movement: {
      hold: { movement:'hold', runs:'hold' },
      overlap: { movement:'overlap', runs:'forward' },
      invert: { movement:'invert', runs:'support' }
    }
  };
  for (const field of ['marking','passing','shooting']) {
    COACH_ORDERS[field] = Object.fromEntries(Object.keys(INSTRUCTIONS[field]).map(value => [value, { [field]:value }]));
  }
  function coachRandomState(coach) {
    const local = { seed:coach.id };
    for (const char of coach.name) local.seed = Math.imul(local.seed ^ char.charCodeAt(0), 16777619);
    return local;
  }
  const COACH_AXES = ['press','tempo','line','passing'];
  const SIGNATURE_AXIS = {'점유':'passing','역습':'passing','압박':'press','수비':'line','티키타카':'passing','게겐프레싱':'press','로우 블록':'line','맨투맨 하이프레스':'press','다이렉트 플레이':'passing'};
  const validCoachPreferences = prefs => prefs===undefined || !!prefs && Object.keys(prefs).length===4 && COACH_AXES.every(k=>
    Number.isInteger(prefs[k]) && prefs[k]>=(k==='line'?-1:0) && prefs[k]<=(k==='line'?1:2));
  function coachPreferences(coach) {
    if (coach.preferences) return coach.preferences;
    const local = coachRandomState(coach), preset = AI_STYLES[coach.style];
    const preferences = Object.fromEntries(COACH_AXES.map(key=>[key,preset[key]]));
    const axes = shuffle(local, COACH_AXES.filter(key=>key!==SIGNATURE_AXIS[coach.style])).slice(0, rng(local)<.5 ? 1 : 2);
    for (const key of axes) {
      const min = key==='line' ? -1 : 0, max = key==='line' ? 1 : 2;
      const direction = preferences[key]===min ? 1 : preferences[key]===max ? -1 : rng(local)<.5 ? -1 : 1;
      preferences[key]+=direction;
    }
    return preferences;
  }
  function createCoachPlan(coach) {
    // A legacy coach gets the same plan on every import without advancing the career RNG.
    const local = coachRandomState(coach);
    function pick(options, preferred) {
      const choices=Object.keys(options);
      if (preferred) choices.push(preferred,preferred);
      return choices[Math.floor(rng(local)*choices.length)];
    }
    const plan = {};
    for (const [field,orders] of Object.entries(COACH_ORDERS)) plan[field]=pick(orders);
    plan.attackPattern=pick(ATTACK_PATTERNS);
    const build=coach.matchPlan?.attackPattern ?? plan.attackPattern;
    const preferredBall={balanced:'balanced',halfSpace:'lateRun',underlap:'cutback',switchPlay:'earlyCross',cutback:'cutback',falseNine:'throughBall',deepPivot:'throughBall'}[build];
    const style=AI_STYLES[coach.style];
    plan.finalBall=pick(FINAL_BALLS,preferredBall);
    plan.transition=pick(TRANSITIONS,style.press===2 ? 'counterpress' : style.line<0 ? 'regroup' : 'balanced');
    return plan;
  }
  function slotInstruction(s, cid, slot) {
    if (cid === 0) return s.instructions?.[slot];
    const club = s.clubs[cid], field = COACH_FIELD_BY_SLOT[SLOTS[club.tactics.formation][slot]];
    const plan = s.coaches?.[club.coachId - 1]?.matchPlan;
    return field && plan ? COACH_ORDERS[field][plan[field]] : undefined;
  }
  const emptyLeagueStats = () => ({ matches:0, starts:0, minutes:0, goals:0, assists:0, shots:0, onTarget:0, cleanSheets:0 });
  function detail(p) {
    p.position ||= POSITION_GROUPS[p.pos][p.id % POSITION_GROUPS[p.pos].length];
    if (!p.attributes) {
      const bases = [p.atk,p.tech,p.tech,p.tech,p.tech,p.def,p.def,p.def,p.pace,(p.pace+p.def)/2,(p.atk+p.def)/2,p.atk,p.def,p.def];
      const profile = playerProfile(p), bias = DETAIL_BIAS[p.pos === 'GK' ? 'GK' : 'field'], keys = GENERATED_DETAILS;
      const offsets = keys.map((k,i) => (profile[k] || 0) + (bias[k] || 0) + ((p.id * 7 + i * 11) % 9) - 4);
      // Centre the profile offsets within the original attacking, technical and physical groups.
      for (const group of [['finishing','heading'], ['passing','vision','dribbling','crossing'], ['acceleration','stamina']]) {
        const mean = group.reduce((sum,k) => sum + offsets[keys.indexOf(k)],0) / group.length;
        for (const k of group) offsets[keys.indexOf(k)] -= mean;
      }
      p.attributes = Object.fromEntries(keys.map((k,i) => [k, clamp(Math.round(bases[i] + offsets[i]), 1, MAX_OVR)]));
    }
    if (p.attributes.kicking === undefined) p.attributes.kicking = kickRating(p);
    p.foot ||= p.id % 10 < 3 ? 'left' : p.id % 10 === 3 ? 'both' : 'right';
    p.ambition ??= 40 + p.id % 61;
    return p;
  }
  function upgradeSave(s, freshCareer=false) {
    migrateContractTiers(s);
    for(const c of s.clubs){c.debt??=0;c.parachute??=null;}
    const currentRatingScale=s.ovrVersion===2;
    s.cupPlan ||= { rotation: false, approach: 'same' };
    s.clubs.forEach(c => { c.scouting ||= []; applyAIStyle(c); if (c.id) { c.coachStyle ||= c.style; c.coachSince ??= s.season; c.coachPoorSeasons ??= 0; } });
    if(s.coachPolicyVersion!==2){
      for(const club of s.clubs.slice(1)){
        club.coachPoorSeasons=0;
        if(club.objective==='develop')club.directorPoorSeasons=0;
      }
      const seen=new Set();
      for (const move of s.transfers||[]) {
        if (move.season!==s.season || move.week!==s.week || seen.has(move.player)) continue;
        seen.add(move.player);
        if (move.kind==='internal') {
          const p=player(s,move.player);
          if (p?.club===move.to && !p.loan) p.reserveCallUp={reserve:move.from,parent:move.to,season:s.season,week:s.week,minutes:0,legacy:true};
        }
      }
      s.coachPolicyVersion=2;
    }
    const renamed = new Map();
    for (const club of s.clubs) {
      const origin = LEAGUES[club.origin];
      if (origin?.tier !== 4) continue;
      const oldPrefix = `${origin.nation} ${origin.name.slice(origin.nation.length + 1)} `;
      if (!club.name.startsWith(oldPrefix)) continue;
      const slot = Number(club.name.slice(oldPrefix.length)) - 1;
      if (!Number.isInteger(slot) || slot < 0 || slot >= origin.teams.length) continue;
      const oldName = club.name, newName = origin.teams[slot];
      club.name = newName; club.short = newName.replace(/\s/g,'').slice(0,3).toUpperCase(); club.stadium = newName + ' 파크'; renamed.set(oldName, newName);
    }
    if (renamed.size) {
      for (const league of s.leagues) league.teams = league.teams.map(name => renamed.get(name) || name);
      for (const p of s.players) for (const h of p.history || []) if (renamed.has(h.clubName)) h.clubName = renamed.get(h.clubName);
      for (const item of [...s.news,...s.transfers]) for (const [oldName,newName] of renamed) item.text=item.text.replaceAll(oldName,newName);
    }
    // A change of affiliation is prospective. Match IDs and historical reports keep their original identity.
    const affiliationRenames = new Map();
    for (const club of s.clubs) {
      const newName = LEAGUES.clubRenames[LEAGUES[club.origin]?.flag]?.[club.name];
      if (!newName) continue;
      const oldName = club.name;
      affiliationRenames.set(oldName,newName);
      club.name = newName;
      if (LEAGUES[club.origin].tier===4) club.short = newName.replace(/\s/g,'').slice(0,3).toUpperCase();
      if (club.stadium===oldName+' 파크') club.stadium = newName+' 파크';
    }
    if (affiliationRenames.size) {
      for (const league of s.leagues) league.teams = league.teams.map(name=>affiliationRenames.get(name)||name);
    }
    if (s.clubs.length < BASE_CLUBS) {
      const oldCount=s.clubs.length;
      [...s.players,...s.academy,...(s.retiredPlayers||[])].forEach(p=>{if(p.id>oldCount*22)p.youthProduct=true;});
      expandWorld(s);
      s.fixtures=schedule(s.clubs,s.leagues,s.calendarVersion);s.totalWeeks=s.fixtures.length;
    }
    s.leagues.forEach(l=>{l.pyramid=4;});
    restoreReserveLinks(s);
    s.clubs.slice(1).forEach(c => clubFacilities(s, c.id));
    s.summerWeek ??= 0;
    s.loanDecisions ||= [];
    s.coachChanges ||= [];
    s.coachSeasons ||= [];
    s.promotionHistory ||= s.promotionNews.slice();
    s.promotionPlayoffs ||= [];
    s.reserveSeasons ||= [];
    s.coaches ||= [];
    if (!s.coachCareerVersion) {
      for (const c of s.clubs.slice(1)) {
        const coach={id:s.coaches.length+1,name:randomName(s,s.leagues[c.league].flag),style:c.coachStyle,ability:55+c.id%26,career:[{club:c.id,from:c.coachSince,played:0,points:0,bestRank:null}]};
        s.coaches.push(coach); c.coachId=coach.id;
        if (freshCareer) {
          coach.preferences=coachPreferences(coach);
          Object.assign(c.tactics,coach.preferences);
        }
      }
      s.coachCareerVersion=1;
      if (freshCareer) fixLineups(s);
    }
    for (const coach of s.coaches) {
      if (coach.matchPlan === undefined) coach.matchPlan = createCoachPlan(coach);
      else if (!coach.matchPlan.attackPattern || !coach.matchPlan.finalBall || !coach.matchPlan.transition) {
        const generated = createCoachPlan(coach);
        // The original byline pattern already supplies cutbacks without a separate final-ball order.
        coach.matchPlan.finalBall ??= coach.matchPlan.attackPattern==='cutback' ? 'balanced' : generated.finalBall;
        coach.matchPlan.attackPattern ??= generated.attackPattern;
        coach.matchPlan.transition ??= generated.transition;
      }
    }
    const repairedNames = new Map();
    const repairedText = new Map();
    for (const p of [...s.players,...s.academy,...(s.retiredPlayers||[])]) {
      const fixed = repairKoreanName(p.name);
      if (fixed !== p.name) { repairedNames.set(p.id, [p.name, fixed]); repairedText.set(p.name, fixed); p.name = fixed; }
    }
    for (const coach of s.coaches) {
      const fixed = repairKoreanName(coach.name);
      if (fixed !== coach.name) { repairedText.set(coach.name, fixed); coach.name = fixed; }
    }
    if (repairedNames.size) for (const item of s.transfers) {
      const names = repairedNames.get(item.player);
      if (names) item.text = item.text.replaceAll(names[0], names[1]);
    }
    if (repairedText.size) for (const item of s.news) {
      for (const [oldName, fixed] of repairedText) {
        item.title = item.title.replaceAll(oldName, fixed);
        item.text = item.text.replaceAll(oldName, fixed);
      }
    }
    for (const change of s.coachChanges) for (const candidate of change.candidates || []) candidate.name = repairKoreanName(candidate.name);
    if(s.userReserveFunds!==undefined){s.budget=round(s.budget+s.userReserveFunds);delete s.userReserveFunds;}
    for(const club of s.clubs.slice(1))if(club.reserveFunds!==undefined){
      const account=club.marketSpending?.season===s.season?club.marketSpending:{season:s.season,amount:0,income:0,carryover:0};
      account.carryover=round((account.carryover||0)+club.reserveFunds);
      club.marketSpending=account;delete club.reserveFunds;
    }
    delete s.economyPolicyVersion;
    s.academy.forEach(p => { p.joinedClub ??= 0; p.joinedAt ??= marketTick(s); });
    s.aiAcademy ||= [];
    s.costTrackingStart ??= {season:s.season,week:s.week,summerWeek:s.summerWeek||0};
    s.facilities.recovery ??= 0;
    s.facilities.stadium ??= 0;
    // Reprice outstanding offers once when loading the new economy; keep cash and player progress.
    if (!s.economyVersion) {
      s.incoming.forEach(o => { o.cash = Math.min(o.cash, Math.ceil(value(player(s, o.player)) * 1.3)); });
      s.economyVersion = 1;
    }
    s.players.forEach(p => {
      if (p.joinedAt === undefined) {
        let since = s.season;
        const club = p.loan?.owner ?? p.club;
        for (const h of (p.history || []).slice().sort((a,b) => b.season-a.season)) {
          if (h.season >= since) continue;
          if (h.season !== since-1 || h.club !== club) break;
          since = h.season;
        }
        p.joinedClub = club; p.joinedAt = since < s.season ? since * 52 : marketTick(s);
      }
      if (p.club === -1) p.freeSince ??= marketTick(s);
      // Seed IDs survive transfers, loans and promotion/relegation. Names alone can collide with youth players.
      const origin = s.clubs[Math.floor((p.id - 1) / 22)];
      const seed = ROSTERS[origin?.name]?.[(p.id - 1) % 22];
      if (seed && p.name === seed[0]) { p.position = seed[1]; p.pos = positionGroup(p.position); }
      if (p.pos !== 'GK') {
        if (p.leagueStats) p.leagueStats.cleanSheets = 0;
        p.history?.forEach(h => { if (h.cleanSheets !== undefined) h.cleanSheets = 0; });
      }
    });
    initializeClubRecords(s);
    if(!s.pending&&enforceU23Age(s))fixLineups(s);
    // 0.2 moved OVR onto the fifteen attributes. Shift each potential by the player's OVR change once, before the
    // potential cap runs, so growth room is preserved and nobody loses ability in the switch.
    if (s.ovrVersion !== 2) {
      for (const p of [...s.players, ...s.academy, ...(s.aiAcademy || []), ...(s.retiredPlayers || [])]) {
        const before = legacyOvr(p), after = ovr(p);
        p.potential = clamp(p.potential + after - before, after, MAX_OVR);
      }
      s.ovrVersion = 2;
    }
    [...s.players, ...s.academy].forEach(p => { detail(p); capPotential(p); });
    s.instructions = Array.from({length:11}, (_,i) => ({...defaultInstruction(),...s.instructions?.[i]}));
    s.tacticPlans ||= [null,null,null];
    s.transferList ||= [];
    s.players.forEach(p => { p.transferListed ??= s.transferList.includes(p.id); p.history ||= []; });
    if (s.pending) s.pending.minute ??= 45;
    if (s.season > 2026 && !s.pending) worldYouthIntake(s);
    const userClub=s.clubs[0];
    if (s.leagues[userClub.league].tier===4 && !reserveName(userClub.name) && s.userYouthIntakeSeason!==s.season) {
      // A graduate still counts after promotion, a loan or a sale. The old schedule also covers a removed player.
      const cohort=[...s.academy,...s.players,...(s.aiAcademy||[]),...(s.retiredPlayers||[])]
        .filter(p=>p.academyOrigin?.club===0 && p.academyOrigin.season===s.season);
      const previousQuota=Number(userClub.fourthYouthParity===s.season%2);
      youthIntake(s,Math.max(cohort.length,previousQuota));
    }
    if(s.week===0&&s.competitions.length===50)addLowerCups(s,lowerQualifiers(s,true));
    else if(s.week===0&&s.competitions.some(c=>['lower-cup','lower-continental'].includes(c.kind)&&c.formatVersion!==2)&&!s.cupResults.length){
      s.competitions=s.competitions.filter(c=>!['lower-cup','lower-continental'].includes(c.kind));
      addLowerCups(s,lowerQualifiers(s,true));
    }
    initializeLeaguePrestige(s);
    requestRetirements(s);
    const needsObjectives=s.clubs.slice(1).some(c=>!c.objective);
    if (needsObjectives || s.week===0 && !s.clubs.some(c=>c.played) && s.clubs.slice(1).some(c=>c.openingSeason!==s.season))
      assignClubObjectives(s,!needsObjectives);
    initializeDirectors(s);
    s.transferAuctions ||= []; s.auctionHistory ||= []; s.auctionTick ??= 0;
    s.incoming=s.incoming.filter(o=>{const p=player(s,o.player),club=s.clubs[o.club];return p&&club&&club.id>0&&transferTerms(s,p,club,o.cash,roster(s,club.id),p.id).ok;});
    if(!freshCareer&&currentRatingScale)restoreYouthGrowth(s);
    captureYouthGrowth(s,true);
    return s;
  }
  function recordYouthGrowth(s,p) {
    const points=(p.youthGrowth??=[]),last=points.at(-1);
    const mark=[s.season,s.week,s.summerWeek||0,ovr(p),p.potential];
    if(last&&last[0]===mark[0]&&last[1]===mark[1]&&last[2]===mark[2])points[points.length-1]=mark;
    else points.push(mark);
  }
  function restoreYouthGrowth(s) {
    const missing=new Map();
    for(const p of s.academy)if(!p.youthGrowth?.length)missing.set(p.id,p);
    for(const p of s.players)if(!p.youthGrowth?.length&&p.loan?.owner===0&&p.loan.academy)missing.set(p.id,p);
    if(!missing.size)return;
    // Older saves stored ratings at transfers and option decisions, but did not sample academy training.
    for(const t of s.transfers){
      const p=missing.get(t.player);
      if(!p||!Number.isInteger(t.week)||t.week<0||!Number.isInteger(t.season)||t.season<2026||t.season>s.season||
        !Number.isInteger(t.ovr)||t.ovr<1||t.ovr>MAX_OVR)continue;
      const outgoing=t.kind==='loan'&&t.from===0;
      if(!outgoing&&!(t.to===0&&['free','transfer'].includes(t.kind)))continue;
      const loan=p.loan,atLoan=outgoing&&loan&&loan.contractSeason===t.season&&p.club===t.to&&loan.startOvr===t.ovr;
      (p.youthGrowth??=[]).push([t.season,t.week,atLoan?(loan.contractSummer??0):0,t.ovr,atLoan?(loan.startPotential??null):null]);
    }
    for(const d of s.loanDecisions||[]){
      const p=missing.get(d.player);
      if(p&&d.from===0&&d.season>=2026&&d.season<=s.season&&d.endOvr>0)(p.youthGrowth??=[]).push([d.season,d.week,d.summerWeek??0,d.endOvr,d.loanRecord?.endPotential??null]);
    }
    for(const p of missing.values())if(p.youthGrowth?.length){
      p.youthGrowth.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||Number(a[4]!=null)-Number(b[4]!=null));
      p.youthGrowth=p.youthGrowth.filter((a,i,points)=>{const b=points[i+1];return !b||a[0]!==b[0]||a[1]!==b[1]||a[2]!==b[2];});
      recordYouthGrowth(s,p);
    }
  }
  function captureYouthGrowth(s,onlyMissing=false) {
    const capture=p=>{if(!onlyMissing||p.youthGrowth?.at(-1)?.[0]!==s.season)recordYouthGrowth(s,p);};
    s.academy.forEach(capture);
    for(const p of s.players)if(p.loan?.owner===0&&p.loan.academy)capture(p);
  }
  function suitability(p, slot) {
    const position = detail(p).position;
    if (position === slot) return 1;
    if ([position,slot].includes('GK')) return .3;
    const group = x => ['CB','LB','RB'].includes(x) ? 'back' : ['DM','CM','AM'].includes(x) ? 'mid' : 'front';
    return group(position) === group(slot) ? .88 : .68;
  }
  function tacticalValue(p, slot, tactics) {
    const d = detail(p).attributes;
    if (!tactics) return ovr(p);
    let bonus = tactics.passing === 0 ? ((d.passing + d.vision) / 2 - 70) * .45 : tactics.passing === 2 ? ((d.acceleration + d.strength) / 2 - 70) * .35 : 0;
    if (tactics.press === 2) bonus += ((d.stamina + d.acceleration) / 2 - 70) * .35;
    if (tactics.line === -1 && ['CB','LB','RB','DM'].includes(slot)) bonus += ((d.marking + d.positioning) / 2 - 70) * .3;
    if (STYLE_WEIGHTS[tactics.preset]) bonus += (styleRating(p,tactics.preset)-70)*.4;
    return ovr(p) + bonus;
  }
  function corePlayers(s, cid) {
    const club = s.clubs[cid];
    if (!cid || !club) return [];
    const ranked = club.lineup.map(id => player(s,id)).filter(p => p?.club === cid && !p.loan).map(p => {
      const position = detail(p).position;
      return {p, score:tacticalValue(p,position,club.tactics) + Math.min(5,(p.goals + (p.leagueStats?.assists || 0)) * .3) + (SLOTS[club.tactics.formation].filter(slot => slot === position).length === 1 ? 2 : 0)};
    }).sort((a,b) => b.score - a.score || a.p.id - b.p.id);
    return ranked.slice(0,3).filter((entry,i) => i === 0 || entry.score >= ranked[0].score - 4).map(entry => entry.p);
  }
  function retentionMultiplier(s, p, cores = null) {
    if (p.club <= 0) return 1;
    const policy=directorSaleFactor(s,p);
    if(p.transferListed)return policy;
    if (cores && !cores.has(p.club)) cores.set(p.club, corePlayers(s,p.club));
    const rank = (cores ? cores.get(p.club) : corePlayers(s,p.club)).findIndex(q => q.id === p.id);
    const premium=rank < 0 ? 1 : [2,1.8,1.6][rank];
    return (directorOf(s,s.clubs[p.club])?.investment==='value'?Math.min(premium,1.35):premium)*policy;
  }
  function lineupScore(p, slot, tactics = null) { return tacticalValue(p, slot, tactics) * (.35 + p.fitness / 100 * .65) * suitability(p, slot) + detail(p).attributes.stamina * .06; }
  function lineupScores(squad, tactics) {
    const slots = [...new Set(Object.values(SLOTS).flat())];
    return new Map(squad.map(p => [p.id, Object.fromEntries(slots.map(slot => [slot, lineupScore(p, slot, tactics)]))]));
  }
  function autoLineup(s, club = 0, formation = s.clubs[club].tactics.formation, squad = roster(s, club), scores = null) {
    let pool = squad.filter(available);
    if (pool.length < 11) pool = squad.slice();
    const loanBonus = p => p.loan && club !== 0 && loanStat(s,p,'minutes') < (p.loan.minutes || 0) ? 20 : 0;
    // ponytail: O(slots × squad²) selection scan; use a partial heap only if squads exceed 25.
    return SLOTS[formation].map(pos => {
      let best = 0, bestScore = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i], score = (scores?.get(p.id)?.[pos] ?? lineupScore(p, pos, club ? s.clubs[club].tactics : null)) + loanBonus(p);
        if (score > bestScore) { best = i; bestScore = score; }
      }
      return pool.splice(best, 1)[0].id;
    });
  }
  const NAME_POOLS = {
    KR: {
      last: ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '전', '홍', '고', '문', '양', '손', '배', '백', '허', '유', '남', '심', '노', '하', '곽', '성', '차', '주', '우', '구', '라', '민'],
      first: ['도윤', '시우', '지훈', '민재', '서준', '현우', '준혁', '태양', '건우', '우진', '승호', '정우', '유찬', '민혁', '성민', '태준', '진우', '승현', '하준', '도현', '지안', '이준', '태오', '민규', '동현', '예준', '준서', '시환', '로운', '서진', '시원', '준석', '재원', '윤우', '은우', '수호', '준영', '태민', '지환', '승우', '민준', '민호', '민찬', '도겸', '도하', '도영', '성준', '성우', '성훈', '승민', '승준', '시윤', '시후', '연우', '예성', '예찬', '유건', '유민', '윤재', '윤호', '재민', '재현', '정민', '정현', '정훈', '준우', '준호', '지민', '지성', '지우', '지후', '찬우', '태경', '태현', '하율', '현서', '현수', '현준', '현진', '형준', '호준', '희찬', '세준', '서우', '세현', '세훈', '규민', '규현', '은찬', '하민', '하성', '해준', '원준', '윤성', '준형', '이안', '도빈', '시온', '민', '준', '진', '찬', '훈', '호', '혁', '율', '빈', '범', '건', '솔']
    },
    JP: {
      last: ['사토', '스즈키', '다나카', '다카하시', '와타나베', '이토', '나카무라', '고바야시', '야마모토', '가토', '요시다', '야마다', '사사키', '야마구치', '사이토', '마츠모토', '이노우에', '기무라', '하야시', '시미즈', '야마자키', '모리', '아베', '이케다', '하시모토', '야마시타', '이시카와', '나카지마', '마에다', '오가와'],
      first: ['렌', '하루토', '미나토', '유토', '아오이', '리쿠', '소타', '유키', '하야토', '히로토', '다쿠미', '켄타', '쇼타', '다이키', '료', '켄토', '소마', '카즈키', '신지', '타케히로', '코타로', '유마', '케이타', '다이치', '소라', '슌', '카이토', '츠바사', '하야테', '류세이']
    },
    CN: {
      last: ['왕', '리', '장', '류', '천', '양', '황', '자오', '우', '저우', '쉬', '쑨', '마', '주', '후', '궈', '허', '가오', '린', '뤄'],
      first: ['하오', '레이', '웨이', '밍', '쥔', '펑', '양', '보', '타오', '신', '롱', '첸', '린', '진', '카이', '차오', '빈', '저', '위안', '샹']
    },
    ARAB: {
      last: ['알도사리', '알셰흐리', '알파라지', '알힐랄리', '알오와이스', '알불라이히', '알간남', '알하이바리', '알탐바크티', '알말키', '알감디', '알하르비', '알오타이비', '알카타니', '알콰르니', '알모와샤르', '알하산', '알주바이디', '알나스르', '알아리피'],
      first: ['살렘', '살만', '모하메드', '압둘라', '사우드', '파하드', '술탄', '야세르', '압둘라흐만', '하산', '나와프', '알리', '파이살', '칼리드', '아흐메드', '오마르', '지아드', '바데르', '타리크', '마지드']
    },
    IR: {
      last: ['타레미', '아즈문', '자한바크시', '베이란반드', '호세이니', '에자톨라히', '하지사피', '모하마디', '토라비', '모헤비', '레자이안', '고도스', '골리자데', '아미리', '안사리파르드'],
      first: ['메흐디', '사르다르', '알리레자', '알리', '사데그', '사만', '사에드', '에흐산', '밀라드', '오미드', '페즈만', '바히드', '카림', '모하마드', '레자']
    },
    TH: {
      last: ['송크라신', '당다', '차이디드', '헴비분', '분마탄', '유옌', '사라찻', '차이뎃', '참랏사미', '통송'],
      first: ['차나팁', '테라실', '수파차이', '판사', '티라톤', '사라치', '수파촉', '피라돈', '쑤파낫', '위라텝']
    },
    MY: {
      last: ['라시드', '샤룰', '코빈', '쿨스', '파자일', '하킴', '나짐', '다비드', '사파위', '아리프'],
      first: ['사파위', '아리프', '샤룰', '라시드', '파자일', '하킴', '루크만', '브렌던', '모하마두', '아크햐르']
    },
    UZ: {
      last: ['쇼무로도프', '마샤리포프', '슈쿠로프', '아슈르마토프', '우루노프', '나스룰라예프', '유수포프', '에쉬무로도프', '사이피예프', '함로베코프'],
      first: ['엘도르', '잘롤리딘', '오타베크', '루스탐', '오스톤', '셰르조드', '우트키르', '우마르', '파루흐', '오딜']
    },
    WEST: {
      first: ['루카', '마테오', '다니엘', '레오', '마르코', '니코', '알렉스', '오스카', '에릭', '가브리엘', '빅토르', '토마스', '율리안', '파블로', '루이스', '엔조', '노아', '엘리엇', '카이', '펠릭스', '하비', '안드레', '다비드', '세바스티안', '올리버', '펠리페', '테오', '아담', '에밀', '리암'],
      last: ['실바', '마르틴', '로시', '베르너', '산토스', '코스타', '뮐러', '스미스', '모레노', '클라크', '슈미트', '로페스', '페레이라', '워커', '콘티', '슈나이더', '페레즈', '브라운', '디아스', '베커', '에반스', '로메로', '벨', '카터', '라르센', '레예스', '베르디', '얀센', '폰테', '모랄레스']
    }
  };
  const regionalPool = (first, last) => ({
    first: [...new Set([...NAME_POOLS.WEST.first, ...first.split(' ')])],
    last: [...new Set([...NAME_POOLS.WEST.last, ...last.split(' ')])]
  });
  Object.assign(NAME_POOLS, {
    EN: regionalPool(
      '조슈아 제임스 벤 해리 잭 찰리 조지 윌리엄 조셉 샘 토비 루크 메이슨 에이든 코너 라이언 리스 캘럼 조던 네이선 앨피 아치 애런 맥스 테일러 딜런 브래들리 프레디 오웬 로건 타일러 제이콥 제이미 로버트 케빈 패트릭 데클런 코디 조엘 앤서니 카메론 마이클 벤자민 크리스 앨런 에드워드 제이든 이선 루벤',
      '존슨 윌슨 테일러 데이비스 로빈슨 라이트 톰슨 화이트 해리스 잭슨 루이스 리 홀 앨런 영 킹 스콧 그린 베이커 애덤스 넬슨 힐 미첼 로버츠 필립스 캠벨 파커 에드워즈 콜린스 모리스 로저스 쿡 베일리 리처드슨 콕스 하워드 워드 왓슨 브룩스 그레이 켈리 우드 터너 쿠퍼 리드 머피 러셀 모건 프라이스 휴스 밀러'
    ),
    ES: regionalPool(
      '알바로 미겔 세르히오 카를로스 이반 이스마엘 라울 알베르토 호세 후안 페드로 헤수스 하이메 마누엘 마리오 아드리안 루벤 페란 예라이 이냐키 보르하 사울 로드리고 안토니오 기예르모 프란시스코 페르난도 산티아고 곤살로 이케르 아시에르 다니 파우 알레한드로 후안미 하코보 이시드로 에밀리오 로베르토 엑토르 에두아르도 라파엘 니콜라스 사비에르 다비드',
      '가르시아 페르난데스 곤살레스 로드리게스 마르티네스 산체스 라미레스 토레스 플로레스 리베라 고메스 디아스 바스케스 히메네스 모랄레스 루이스 에르난데스 로메로 알바레스 나바로 도밍게스 모레노 무뇨스 루비오 몰리나 오르테가 델가도 카스트로 오티스 로하스 메디나 산티아고 이글레시아스 카브레라 베가 레온 마르케스 에스피노사 카르모나 벨라스케스 누녜스 게레로 블랑코 칼보 살라사르 쿠에바스 솔레르 알론소 레예스 세라노'
    ),
    DE: regionalPool(
      '요나스 레온 팀 파울 필리프 루카스 니클라스 막시밀리안 모리츠 플로리안 마츠 요하네스 요한 콘라트 파비안 토비아스 안드레아스 슈테판 크리스토프 마르셀 빈센트 펠릭스 베네딕트 엘리아스 라파엘 마티아스 카를 프리츠 헨드릭 하네스 다비트 닐스 레나르트 얀 티모 에밀 루카 노엘 마누엘 지몬 로빈 율리우스 토르벤 미카',
      '슈나이더 피셔 베버 마이어 바그너 베커 호프만 슐츠 바우어 리히터 클라인 볼프 슈뢰더 노이만 슈바르츠 짐머만 브라운 크뤼거 하르트만 랑에 슈미트 베르너 슈미츠 크라우제 레만 프리드리히 푹스 루트비히 디트리히 자우어 포겔 부슈만 야코프 자이델 루카스 쾨니히 슈테판 하인리히 켈러 귄터 베른하르트 바움가르트너 크라머 부르크하르트 노이하우스 로렌츠 로트 그로스 브란트 카이저'
    ),
    IT: regionalPool(
      '안드레아 마테오 로렌초 알레산드로 프란체스코 리카르도 페데리코 다비데 시모네 마누엘레 니콜로 자코모 토마소 에도아르도 필리포 조르조 파올로 피에트로 마르첼로 루이지 안토니오 마르티노 조반니 크리스티안 알베르토 스테파노 로베르토 도메니코 가브리엘레 사무엘레 레오나르도 미켈레 엔리코 줄리오 비토리오 다니엘레 살바토레 루카 토비아 엘리아 니콜라 파비오 마티아 마르코 체사레 발렌티노 알도 피에트로 로렌초',
      '루소 페라리 에스포지토 비안키 로마노 콜롬보 리치 마리노 그레코 브루노 갈로 콘티 데루카 만치니 코스타 조르다노 리날디 롬바르디 모레티 바르비에리 폰타나 산토로 마르티니 베네데티 메시나 리바 데안젤리스 비탈레 코폴라 파리지 베네치아 페레티 만델리 마르키 란차 베르나르디 바사니 오르시 코르시 그라시 사바티니 팔라디노 네그리 카루소 마차 베르톨리 페리 로시 소렌티노 피오리 몬티 타바레시 벤투라 지아니니 도나티 루카렐리 판첼리'
    ),
    FR: regionalPool(
      '앙투안 위고 킬리앙 테오 클레망 마티스 바스티앵 줄리앙 라파엘 아드리앵 악셀 플로리앙 장 피에르 루이 아르튀르 노에 막심 마엘 발랑탱 레미 로맹 토마 알렉시스 파비앵 로익 티보 가브리엘 뱅자맹 알렉상드르 얀 바티스트 니콜라 시몽 빅토르 에티엔 모르간 에메리크 루도비크 케빈 쥘 에두아르 마르탱',
      '마르탱 베르나르 뒤부아 토마 로베르 리샤르 프티 뒤랑 르페브르 모로 로랑 시몽 미셸 가르시아 루소 퐁텐 르그랑 고티에 슈발리에 프랑수아 르루 보네 지라르 베르트랑 모랭 르클레르 가르니에 포르 생클레르 부셰 롤랑 펠티에 베르니에 오베르 라콩브 르브룅 메르시에 콜랭 브뤼네 르메트르 바르비에 라로슈 클레르몽 데샹 바셰'
    ),
    PT: regionalPool(
      '주앙 디오구 티아구 페드루 곤살루 루벤 누누 미겔 브루누 안드레 루이스 주제 하파엘 마누엘 아폰수 토마스 프란시스쿠 바스쿠 마르쿠 리카르두 다비드 베르나르두 마르셀루 히카르두 가브리엘 시망 파비우 알렉샨드르 비토르 주엘 마테우스 사무엘 엔히크 아르투르 하울 다니엘 헤나투',
      '올리베이라 페레이라 로드리게스 페르난데스 곤살베스 마르틴스 로페스 알메이다 테이셰이라 코스타 수자 피게이레두 핀투 카르발류 모레이라 코엘류 네베스 코헤이아 바르보자 아라우주 페레이라스 마차두 실베이라 리베이루 몬테이루 피레스 카스트루 노게이라 다쿠냐 타바레스 아모링 모라이스 프레이타스 아브레우 알베스 바티스타 브랑쿠 페이쇼투 카르도주 세케이라 레알 로샤 멘데스 산투스'
    ),
    BR: regionalPool(
      '가브리에우 비니시우스 루카스 마테우스 구스타부 펠리피 브루누 이고르 카이키 엔히키 헤난 호드리구 주앙 페드루 히샤를리송 에두아르두 마르세우 하파에우 레안드루 안데르송 베르나르두 카이우 아르투르 지에구 헤니에르 우에베르통 다니에우 에메르송 히카르두 마르쿠스 알랑 파블루 제호니무 사무에우 히카르두 마우리시우 지우베르투 아드리아누 호베르투 안토니우 하몬 웨슬리 에스테방 루이스 펠리페',
      '시우바 산투스 소자 올리베이라 페레이라 리마 카르발류 알메이다 코스타 고메스 호샤 리베이루 알베스 몬테이루 마르틴스 바르보사 코헤이아 모라이스 아라우주 프레이타스 카드주 멘데스 카스트루 페르난데스 고메즈 라모스 나시멘투 모우라 피게이레두 로페스 테이셰이라 바티스타 마샤두 아모링 쿠냐 피레스 세자르 마르케스 파울루 누니스 아시스 미란다 아기아르 벤투라 바렐라 다폰세카 타바레스'
    ),
    NL: regionalPool(
      '다안 셈 뤼크 브람 티스 라르스 핀 토머스 루카스 밀란 스벤 리크 요리스 닐스 야스퍼 레비 팀 바스 스테인 마츠 헤이스 요엘 딘 레온 테인 바우터 데이브 플로리스 로빈 티모 유리 퀸 마르텐 요스트 아르노 산더 유프 코엔 렌스 리코',
      '더프리스 얀센 더용 더브리스 판데이크 바커 비서르 스미트 뮐더르 더흐라프 보스 베르흐만 판덴베르흐 베르메이르 판레이우언 덱커르 브라우어르 포스 코크 코닌크 판데르메이 호프만 스하우턴 프린스 판베이크 스틴버르헨 판더베이크 판라위크 더보어 크라머 플라트 판호프 헨드릭스 노르트 더흐로트 반담 판아르트 클라센 테르호르스트 더비트 판오스트 비르츠',
    ),
    TR: regionalPool(
      '메흐메트 아흐메트 무스타파 알리 엠레 아르다 케렘 하칸 유수프 무라트 오잔 오누르 우무트 부라크 에렌 에미르 세르칸 카안 데니즈 톨가 이브라힘 엔긴 살리흐 볼칸 젬 야신 푸르칸 하룬 바란 오메르 알페르 알칸 투나 탄주 오구잔 이스마일 일케르 베르크 에게',
      '일마즈 카야 데미르 첼리크 셰힌 이을드즈 일디림 외즈튀르크 아이든 외즈데미르 아르슬란 도안 킬리치 아슬란 차키르 에르도안 외즈칸 쿠르트 코치 아크소이 차타이 악타쉬 카라 귈레르 테킨 아브즈 주네이트 투란 귄도안 카플란 불루트 셴 아르다 귈뤼 바이라크타르 아타칸 에크메크치 타슈탄 에르긴 사르프 토팔 보즈쿠르'
    )
  });
  const extendPool = (pool, first, last) => ({
    first: [...new Set([...pool.first, ...first.split(' ')])],
    last: [...new Set([...pool.last, ...last.split(' ')])]
  });
  // Italy's large lower leagues share this pool with coaches and directors.
  NAME_POOLS.IT = extendPool(NAME_POOLS.IT,
    '루치아노 지안루카 지안니 클라우디오 카를로 세르조 레나토 움베르토',
    '로세티 벨리니 파올리니 발렌티니 모리니 파브리 치폴라 마리넬리'
  );
  const arabNames = extendPool(NAME_POOLS.ARAB,
    '이브라힘 유세프 하마드 하미드 나세르 나시르 야히야 마흐무드 마흐메드 무사 이드리스 압둘라지즈 압둘라티프 압둘마지드 파이즈 파리스 라시드 마지드 무니르 자베르 자말 압둘카림 파우지 타메르 왈리드 아델 바삼 사미 나빌 하템 압둘말리크 하이탐',
    '알무타이리 알수바이 알샴마리 알안지 알사드 알만수리 알마즈루이 알카비 알나이미 알하제리 알마리 알쿠와리 알타니 알오바이들리 알칼디 알무바라크 알자비리 알하마다니 알주부리 알오바이디 알카르키 알라시드 알하미드 알살렘 알무하이리 알누아이미 알자이디 알자흐라니 알하즈리 알사에드 알사바흐 알마무리 알마흐디'
  );
  for (const flag of ['SA','QA','AE','IQ']) NAME_POOLS[flag] = arabNames;
  NAME_POOLS.JP = extendPool(NAME_POOLS.JP,
    '아키토 쇼고 유이토 카즈마 나오키 료타 유스케 마사키 타쿠야 켄지 세이지 타카시 다이스케 슈헤이 유타 히로키 타이가 사쿠토 유이치 코헤이 코지 케이세이 레오 시온 케이스케 토모야 카즈토 다이토 신타로 타츠야 노부키 타이치 하루키 마사토 요시토',
    '이시다 시마다 오카다 마쓰다 우에다 오노 이와사키 미우라 아오키 후지타 후지모토 후쿠다 나가이 오카모토 다케다 우치다 미야자키 미야모토 다나베 하라다 히라노 오타 고토 하세가와 엔도 곤도 오쿠보 히가시 하라 나카노 쿠도 미나미 후루하시 아사노 나카타 고지마 하타케야마 스기모토 다케우치 구로다'
  );
  NAME_POOLS.CN = extendPool(NAME_POOLS.CN,
    '지에 지아 치앙 융쥔 위안하오 치밍 즈하오 징하오 루이보 청위 하이양 타이하오 준위안 보웬 샤오펑 즈위안 하오란 쉬안런 지아첸 즈신 쯔롱 타이웨이 원보 웨이둥 궈량 지아룽 펑청 지안하오 윈펑 청하오',
    '정 추이 펑 뤼 덩 차이 판 쑹 탕 웨이 쩡 홍 바이 허우 멍 공 샤오 탄 루 쉬에 쩡 룽 자오 페이 가오 쑤 차오 우이 지아 젠 쿵'
  );
  NAME_POOLS.IR = extendPool(NAME_POOLS.IR,
    '아미르 파르하드 호세인 알리 모하마드 자바드 베흐남 나비드 아라시 아미르호세인 아프신 마수드 메흐란 사자드 페이만 야신 푸야 파르사 카베 네마 다니알 아민 아볼파즐 모르테자 바흐람 나데르 마흐디아르 모스타파 하미드 에산 아르만 카스라',
    '라히미 카리미 아흐마디 모하마디 하셰미 라자비 사데기 나데리 타헤리 바헤디 로스타미 자바디 하비비 샤리피 파라하니 메흐라비 하다디 아크바리 미르자이 모슬레미 아마디 파르시 바흐티아리 사파리 샤헤디 말레키 에브라히미 자파리 바기리 누리 골라미 데흐가니 파루키 나자피'
  );
  NAME_POOLS.TH = extendPool(NAME_POOLS.TH,
    '아누차 아디삭 아피왓 아피차이 차나논 차야왓 차이야팟 다나팟 나루바딘 나타폰 니룻 파라돈 판야 파타나 프라윳 피차야 폰차이 사라윳 수파낫 수파난 수라차이 타나팟 타나삭 티라팟 티라차이 와차라 위차이 위라차이 욧사콘 유타삭 카나윳 피티왓 폰타나 수차오 차이왓',
    '분마 차이야왓 촘차이 담롱수크 카엠위차이 깨우프롬 키아우 남펫 나콘통 누안찬 판위차이 펫프라차 파이분 피차이 피라롬 사에탕 사엔수크 사릿차이 시리팟 수완나 수파콘 수파시리 수리야 타나분 타나차이 통차이 통디 위차이 위라난 용유트 윗타야 나콘와트 차이프라콘 사와스디 프라세르트'
  );
  NAME_POOLS.MY = extendPool(NAME_POOLS.MY,
    '아흐마드 아미르 아피크 아크말 아딥 아자드 아즈리 아즈완 하피즈 하즈릭 이크말 이스칸다르 이즈완 카이릴 카이룰 카말 루크만 마흐디 무하마드 나임 나즈미 누르딘 오마르 라피크 라힘 리즈완 샤피크 샤리프 샤흐릴 시아미크 수피안 탄친 파이즈 하키미',
    '압둘라 아부바카르 아흐마드 아즐리 바카르 바스리 체마트 다우드 하미드 하산 하심 후신 이드리스 이스마일 자밀 카마루딘 카심 카림 루크만 마흐무드 만소르 무스타파 나임 나시르 오스만 라흐만 라자크 사드 살레 삼수딘 샤하르 수라이만 야콥 유소프 줄키플리'
  );
  NAME_POOLS.UZ = extendPool(NAME_POOLS.UZ,
    '아지즈 아크말 안바르 아슬벡 압둘라 아브두라흐몬 베크조드 보비르 딜쇼드 도스톤 엘요르 파르호드 히크마트 일홈 이슬롬 자보히르 자수르 캄론 무로드 나짐 누르벡 오딜벡 오이벡 라브샨 사르도르 셰르벡 테무르 울루그벡 우미드 유수프 조히르',
    '아크바로프 아흐메도프 압둘라예프 아브두라흐모노프 알리예프 아슬라노프 베크무로도프 보조로프 다브라토프 에르가셰프 파이지예프 가니예프 하키모프 이브라히모프 이스마일로프 잘릴로프 카리모프 카시모프 마흐무도프 미르자예프 무로도프 나자로프 니요조프 라흐모노프 사디코프 샤리포프 투르수노프 우마로프 유수포프 조키로프 주마예프'
  );
  const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  const nameKey = flag => ['SC','AU'].includes(flag) ? 'EN' : flag === 'BE' ? 'NL' : (NAME_POOLS[flag] ? flag : 'WEST');
  const repairKoreanName = name => /^[가-힣]{4,5}$/.test(name) && NAME_POOLS.KR.last.includes(name[0]) && NAME_POOLS.KR.first.includes(name.slice(1,3)) && (NAME_POOLS.KR.first.includes(name.slice(3)) || NAME_POOLS.KR.last.includes(name.slice(3))) ? name.slice(0,3) : name;
  function randomName(s, flag) {
    const key = nameKey(flag), pool = NAME_POOLS[key];
    const randomStart = Math.floor(rng(s) * 0x100000000) >>> 0;
    const randomStep = Math.floor(rng(s) * 0x100000000) >>> 0;
    const total = pool.last.length * pool.first.length;
    s.nameState ||= {};
    let state = s.nameState[key];
    if (!state || !Number.isInteger(state.next) || state.total !== total) {
      let step = randomStep % Math.max(1, total - 1) + 1;
      while (gcd(step, total) !== 1) step = step === total - 1 ? 1 : step + 1;
      state = s.nameState[key] = { next: Number.isInteger(state?.next) ? state.next : 0, start: randomStart % total, step, total };
    }
    const ordinal = state.next++, index = (state.start + (ordinal % total) * state.step) % total;
    const last = pool.last[Math.floor(index / pool.first.length)], first = pool.first[index % pool.first.length];
    if (['KR', 'CN'].includes(flag)) return last + first;
    if (flag === 'JP') return last + ' ' + first;
    return first + ' ' + last;
  }
  function newGame(seed = Date.now(), chosen = 0) {
    if (!Number.isInteger(chosen) || !CLUBS[chosen]) chosen = 0;
    const chosenLeague = CLUBS[chosen][4], leagueOrder = [chosenLeague, ...LEAGUES.map((_,i)=>i).filter(i => i !== chosenLeague)];
    const orderedClubs = leagueOrder.flatMap(li => [CLUBS[chosen], ...CLUBS.filter((c, i) => c[4] === li && i !== chosen)].filter(c => c[4] === li));
    const chosenPosition = LEAGUES[CLUBS[chosen][4]].teams.indexOf(CLUBS[chosen][0]);
    const s = { version: 3, calendarVersion: CURRENT_CALENDAR, coachPolicyVersion: 2, seed: seed >>> 0, season: 2026, week: 0, totalWeeks: 0, budget: CLUBS[chosen][5], players: [], clubs: [], leagues: leagueOrder.map(i => ({ ...LEAGUES[i], source: i })), fixtures: [], results: [], news: [], incoming: [], watch: [], transfers: [], loanDecisions: [], coachChanges: [], coachSeasons: [], reserveSeasons: [], transferList: [], lastMatch: null, pending: null, careerSelected: false, training: 'balanced', intensity: 1, staff: { coach: 2, scout: 2, medic: 2 }, facilities: { training: 1, youth: 1 }, confidence: 70, target: chosenPosition < 5 ? 4 : chosenPosition < 13 ? 6 : 9, scouting: [], academy: [], aiAcademy: [], ovrVersion: 2, ledger: [], roles: Array(11).fill('balanced'), captain: null, competitions: [], cupResults: [], honors: [], promotionNews: [], promotionHistory: [], promotionPlayoffs: [], nameState: {} };
    s.clubs = orderedClubs.map(([name, short, color, stadium, origin], i) => ({ id: i, name, short, color, stadium, origin, league: leagueOrder.indexOf(origin), pts: 0, gf: 0, ga: 0, played: 0, wins: 0, draws: 0, losses: 0, form: [], tactics: { formation: i % 2 ? '4-4-2' : '4-3-3', mentality: 0, press: i % 3, tempo: 1, width: 1, line: 0, passing: 1, focus: 0 }, lineup: [] }));
    s.clubs.forEach(c => applyAIStyle(c, true));
    s.fixtures = schedule(s.clubs, s.leagues, s.calendarVersion); s.totalWeeks = s.fixtures.length;
    const positions = ['GK', 'GK', 'GK', ...Array(7).fill('DF'), ...Array(7).fill('MF'), ...Array(5).fill('FW')];
    for (let c = 0; c < CLUBS.length; c++) positions.forEach((pos, i) => {
      const originLeague = LEAGUES[s.clubs[c].origin], originPosition = originLeague.teams.indexOf(s.clubs[c].name);
      const base = 62 + Math.floor(rng(s) * 16) + (originPosition < Math.min(4, originLeague.teams.length) ? 4 : 0) - (s.leagues[s.clubs[c].league].tier - 1) * 8 + (START_OVR_BONUS[originLeague.flag]||0);
      const stat = bonus => clamp(base + Math.floor(rng(s) * 12) - 5 + bonus - Math.max(0,19-age)*2, 40, 92);
      const seedPlayer = ROSTERS[s.clubs[c].name]?.[i];
      if (seedPlayer) pos = positionGroup(seedPlayer[1]);
      const generatedName = randomName(s, originLeague.flag);
      const age = under23Side(s.clubs[c]) ? 16 + Math.floor(rng(s) * 8) : 16 + Math.floor(rng(s) * 18);
      // Growth room shrinks with age: established players are close to their ceiling, teenagers are not.
      const room = age <= 21 ? [6, 13] : age <= 24 ? [3, 10] : age <= 27 ? [1, 6] : [0, 4];
      const p = { id: c * 22 + i + 1, name: seedPlayer?.[0] || generatedName, club: c, pos, age, atk: stat(pos === 'FW' ? 5 : -5), def: stat(pos === 'DF' || pos === 'GK' ? 6 : -6), tech: stat(pos === 'MF' ? 6 : 0), pace: stat(2), fitness: 93 + Math.floor(rng(s) * 8), morale: 75, injury: 0, banned: 0, yellows: 0, goals: 0, appearances: 0, potential: Math.min(MAX_OVR, base + room[0] + Math.floor(rng(s) * room[1])), contract: 2027 + Math.floor(rng(s) * 3), promised: 'rotation', loan: null };
      if (seedPlayer) p.position = seedPlayer[1];
      p.potential = Math.max(p.potential, ovr(p));
      p.signedTier=s.leagues[s.clubs[c].league].tier; p.salary = marketWage(p); s.players.push(p);
    });
    fixLineups(s);
    s.captain = s.clubs[0].lineup[1];
    s.news.push({ title: '당신의 철학으로, 새로운 시즌을.', text: `${s.clubs[0].name}의 감독으로 부임했습니다. ${s.leagues.length}개 리그, ${s.clubs.length}개 구단이 기다립니다. 이사회 목표는 ${s.target}위 이내입니다.`, type: 'club', week: 0 });
    youthIntake(s); initCompetitions(s);
    const openingSquads=clubRosters(s), names=userPlayerNames(s);
    let nextId=nextPlayerId(s);
    for (const club of s.clubs.slice(1)) nextId=addAcademyIntake(s,club,openingSquads[club.id],[],nextId,names);
    upgradeSave(s,true); makeOffer(s);
    return s;
  }
  function standings(s, league = 0) { return s.clubs.filter(c => c.league === Number(league)).sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.id - b.id); }
  function leagueGroups(s, league) {
    const clubs = s.clubs.filter(c => c.league === Number(league));
    const sizes = s.leagues[league].groupSizes;
    if (!Array.isArray(sizes) || sizes.reduce((n, size) => n + size, 0) !== clubs.length) return [standings(s, league)];
    const ranked = standings(s, league);
    let offset = 0;
    return sizes.map(size => {
      const ids = new Set(clubs.slice(offset, offset += size).map(c => c.id));
      return ranked.filter(c => ids.has(c.id));
    });
  }
  function seasonRecord(s, c, rank, group) {
    const { played, wins, draws, losses, gf, ga, pts } = c;
    return { season:s.season, league:s.leagues[c.league].name, group, rank, played, wins, draws, losses, gf, ga, pts };
  }

  function addClubStats(club, p, season, apps, goals, assists, sheets) {
    const book = club.recordPlayers ||= {};
    const row = book[p.id] ||= { name:p.name, pos:p.pos, first:season, last:season, seasons:0, apps:0, goals:0, assists:0, sheets:0 };
    if (!row.seasons || season > row.last) row.seasons++;
    row.last = season;
    row.apps += apps;
    row.goals += goals;
    row.assists += assists;
    row.sheets += sheets;
  }

  function recordClubAppearance(s, match, p, stats) {
    const conceded = p.club === match.h ? match.ag : match.hg;
    const sheet = p.pos === 'GK' && stats.minutes >= 60 && conceded === 0;
    addClubStats(s.clubs[p.club], p, s.season, 1, stats.goals || 0, stats.assists || 0, Number(sheet));
  }

  function restoreClubSeasons(s) {
    const years = new Map();
    function year(season) {
      if (!years.has(season)) years.set(season, { staff:new Map(), moves:[] });
      return years.get(season);
    }
    for (const r of s.directorSeasons || []) year(r.season).staff.set(r.club, r);
    for (const r of s.coachSeasons || []) year(r.season).staff.set(r.club, r);
    for (const r of s.promotionHistory || []) year(r.season).moves.push(r);
    for (const c of s.clubs) if (c.lastSeason) year(c.lastSeason.season);
    const leagues = new Map(s.leagues.map(l => [l.name, l]));
    const membership = s.clubs.map(c => s.leagues[c.league].name);
    for (const season of [...years.keys()].filter(y => y < s.season).sort((a,b) => b-a)) {
      const { staff, moves } = years.get(season);
      for (const move of moves) membership[move.club] = move.from;
      const mine = membership[0], peers = s.clubs.filter(c => membership[c.id] === mine);
      const league = leagues.get(mine);
      // Only fill the manager's missing rank if every other place in a single table is accounted for.
      if (!s.clubs[0].lastSeason || s.clubs[0].lastSeason.season !== season) {
        const others = peers.slice(1).map(c => staff.get(c.id));
        if (league && !league.groupSizes?.length && others.length && others.every(r => r?.leagueSize === peers.length && r.rank >= 1 && r.rank <= peers.length)) {
          const ranks = new Set(others.map(r => r.rank));
          if (ranks.size === others.length) staff.set(0, { rank:peers.findIndex((_, i) => !ranks.has(i+1)) + 1, inferred:true });
        }
      }
      for (const c of s.clubs) {
        const last = c.lastSeason?.season === season ? c.lastSeason : null;
        const r = last || staff.get(c.id);
        if (!r) continue;
        const name = membership[c.id], historicLeague = leagues.get(name);
        const row = { season, league:name, rank:r.rank };
        if (historicLeague?.groupSizes?.length > 1) row.grouped = true;
        if (r.inferred) row.inferred = true;
        for (const k of ['played','pts','ga']) if (Number.isInteger(r[k])) row[k] = r[k];
        (c.recordSeasons ||= []).push(row);
      }
    }
  }

  function initializeClubRecords(s) {
    if (s.clubRecordsStart) return;
    restoreClubSeasons(s);
    // A legacy player-season has only one club field, even if the player had several spells.
    const moved = new Map();
    for (const t of s.transfers || []) {
      if (!moved.has(t.season)) moved.set(t.season, new Set());
      moved.get(t.season).add(t.player);
      if (t.swapPlayer != null) moved.get(t.season).add(t.swapPlayer);
    }
    function restore(p, season, cid, apps, goals, assists, sheets) {
      if (!s.clubs[cid] || moved.get(season)?.has(p.id)) return;
      if (apps || goals || assists || sheets) addClubStats(s.clubs[cid], p, season, apps, goals, assists, p.pos === 'GK' ? sheets : 0);
    }
    for (const pool of [s.players, s.academy, s.aiAcademy, s.retiredPlayers]) {
      for (const p of pool || []) {
        for (const h of (p.history || []).slice().sort((a,b) => a.season-b.season)) {
          if (h.season < s.season) restore(p, h.season, h.club, h.appearances || 0, (h.goals || 0) + (h.cupGoals || 0), h.assists || 0, h.cleanSheets || 0);
        }
        if (!p.retired) restore(p, s.season, p.currentSeasonClub ?? p.club, p.appearances || 0, (p.goals || 0) + (p.cupGoals || 0), p.leagueStats?.assists || 0, p.leagueStats?.cleanSheets || 0);
      }
    }
    s.clubRecordsStart = { season:s.season, week:s.week, legacy:s.season > 2026 || s.week > 0 || !!s.results?.length || !!s.cupResults?.length };
  }

  const CLUB_LEGEND_RULE = { seasons:6, minApps:150, milestones:{apps:250, goals:120, assists:90, sheets:90} };
  function clubRecords(s, cid) {
    const c = s.clubs[cid];
    const honors = (s.honors || []).filter(h => h.winner === cid);
    const moves = (s.promotionHistory || []).filter(m => m.club === cid);
    const seasons = new Map((c.recordSeasons || []).map(r => [r.season, { ...r }]));
    const position = leaguePosition(s, cid);
    seasons.set(s.season, { ...seasonRecord(s, c, c.played ? position.rank : null, position.group), current:true });
    for (const r of [...moves, ...honors]) if (!seasons.has(r.season)) seasons.set(r.season, {season:r.season});
    for (const m of moves) {
      const row = seasons.get(m.season);
      row.league ??= m.from;
      row.move = m;
    }
    for (const h of honors) (seasons.get(h.season).cups ||= []).push(h.competition);
    const players = Object.entries(c.recordPlayers || {}).map(([id, r]) => ({ id:Number(id), ...r }));
    const rule = CLUB_LEGEND_RULE;
    const legends = players.filter(r => r.seasons >= rule.seasons && r.apps >= rule.minApps)
      .map(r => ({...r, milestones:Object.keys(rule.milestones).filter(k => (k !== 'sheets' || r.pos === 'GK') && r[k] >= rule.milestones[k])}))
      .filter(r => r.milestones.length)
      .sort((a,b) => b.apps-a.apps || b.seasons-a.seasons || a.id-b.id);
    return { seasons:[...seasons.values()].sort((a,b) => b.season-a.season), players, legends };
  }

  function validClubRecords(s) {
    const start = s.clubRecordsStart;
    if (start === undefined) return s.clubs.every(c => c.recordPlayers === undefined && c.recordSeasons === undefined);
    const year = n => Number.isSafeInteger(n) && n >= 2026 && n <= s.season;
    const count = n => Number.isSafeInteger(n) && n >= 0;
    if (!start || !year(start.season) || !count(start.week) || typeof start.legacy !== 'boolean') return false;
    return s.clubs.every(c => {
      const seasons = c.recordSeasons ?? [];
      if (!Array.isArray(seasons) || new Set(seasons.map(r => r.season)).size !== seasons.length) return false;
      if (seasons.some(r => !year(r.season) || r.season >= s.season || typeof r.league !== 'string' || !count(r.rank) || r.rank < 1 ||
        (r.group != null && (!count(r.group) || r.group < 1)) || ['played','wins','draws','losses','gf','ga','pts'].some(k => r[k] !== undefined && !count(r[k])))) return false;
      const book = c.recordPlayers ?? {};
      return typeof book === 'object' && !Array.isArray(book) && Object.entries(book).every(([id,r]) =>
        /^[1-9]\d*$/.test(id) && typeof r.name === 'string' && ['GK','DF','MF','FW'].includes(r.pos) &&
        year(r.first) && year(r.last) && r.first <= r.last && count(r.seasons) && r.seasons >= 1 && r.seasons <= r.last-r.first+1 &&
        ['apps','goals','assists','sheets'].every(k => count(r[k])));
    });
  }

  // A club's place is counted inside its regional group; single-table leagues have one group.
  function leaguePosition(s, cid) {
    const groups = leagueGroups(s, s.clubs[cid].league), gi = groups.findIndex(g => g.some(c => c.id === cid));
    return { rank: groups[gi].findIndex(c => c.id === cid) + 1, size: groups[gi].length, group: groups.length > 1 ? gi + 1 : null };
  }
  // Group winners first, then runners-up, ...; equals standings() for single-table leagues.
  function groupOrder(s, league) {
    return leagueGroups(s, league).flatMap(group => group.map((club, i) => ({ club, i })))
      .sort((a, b) => a.i - b.i || b.club.pts - a.club.pts || (b.club.gf - b.club.ga) - (a.club.gf - a.club.ga) || b.club.gf - a.club.gf || a.club.id - b.club.id).map(x => x.club);
  }
  function nextFixture(s) { return fixtureSlots(s.fixtures[s.week])[s.weekSlot||0]?.find(m => m.includes(0)); }
  function remainingLeagueGames(s) { return s.fixtures.slice(s.week).reduce((n,round)=>n+round.filter(pair=>pair.includes(0)).length,0)-fixtureSlots(s.fixtures[s.week]).slice(0,s.weekSlot||0).reduce((n,round)=>n+round.filter(pair=>pair.includes(0)).length,0); }
  function releaseBlock(s, p, squad) {
    if (!p) return '선수 정보를 찾을 수 없습니다.';
    if (p.retired) return '은퇴한 선수입니다.';
    if (p.loan) return '임대 중인 선수입니다.';
    if (p.club === -1) return '';
    if (!s.clubs[p.club]) return '1군 미등록 선수입니다.';
    squad ||= roster(s, p.club);
    if (squad.length <= 16) return `매각 후 선수단 ${squad.length-1}명 · 최소 16명 필요`;
    const groupMinimum=p.pos==='GK'?1:3;
    const groupLeft=squad.filter(q=>q.id!==p.id && q.pos===p.pos && available(q)).length;
    if (groupLeft<groupMinimum) return `매각 후 가용 ${p.pos} ${groupLeft}명 · 최소 ${groupMinimum}명 필요`;
    const club = s.clubs[p.club];
    if (!club.id || reserveName(club.name)) return '';
    const position = detail(p).position, slots = SLOTS[club.tactics.formation].filter(slot => slot === position).length;
    if (!slots) return '';
    const remaining = squad.filter(q => q.id !== p.id && detail(q).position === position);
    const ready=remaining.filter(available).length;
    if (ready<slots) return `매각 후 ${POSITIONS[position]} 선발 ${ready}/${slots}명`;
    if (position==='CB') return '';
    const owned=remaining.filter(q=>!q.loan).length, required=slots+Number(position==='GK');
    if (owned<required) return `매각 후 비임대 ${POSITIONS[position]} ${owned}/${required}명`;
    return '';
  }
  function canRelease(s, id, squad = null) {
    return !releaseBlock(s, player(s,id), squad);
  }
  function fixLineups(s, changedClub = null) {
    const squads = changedClub ? null : clubRosters(s);
    (changedClub ? [changedClub] : s.clubs).forEach(c => {
      const squad = squads ? squads[c.id] : roster(s,c.id);
      const scores = lineupScores(squad, c.id ? c.tactics : null);
      if (c.id !== 0) {
        let best = -Infinity;
        for (const formation of [c.tactics.formation, ...Object.keys(SLOTS).filter(f => f !== c.tactics.formation)]) {
          const lineup = autoLineup(s, c.id, formation, squad, scores);
          const score = lineup.reduce((sum,id,i) => sum + scores.get(id)[SLOTS[formation][i]], 0);
          const preferred = (formation === AI_STYLES[c.coachStyle]?.formation ? 2 : 0) + (formation === AI_STYLES[c.style]?.formation ? 1 : 0);
          if (score + preferred > best) { best = score + preferred; c.tactics.formation = formation; c.lineup = lineup; }
        }
      } else if (c.lineup.length !== 11 || c.lineup.some(id => player(s, id)?.club !== c.id || !available(player(s, id)))) c.lineup = autoLineup(s, c.id, c.tactics.formation, squad, scores);
    });
  }
  function setTactics(s, field, v) {
    const t = s.clubs[0].tactics;
    if (field === 'formation' && FORMATIONS[v] && !s.pending) { t.formation = v; delete t.preset; s.clubs[0].lineup = autoLineup(s); s.roles = Array(11).fill('balanced'); }
    else if (Object.hasOwn(TACTICAL_PHASES,field) && typeof v==='string' && Object.hasOwn(TACTICAL_PHASES[field].options,v)) t[field]=v;
    else if (['mentality', 'press', 'tempo', 'width', 'line', 'passing', 'focus'].includes(field) && Number.isInteger(Number(v)) && Number(v) >= (['mentality', 'line'].includes(field) ? -1 : 0) && Number(v) <= (['mentality', 'line'].includes(field) ? 1 : 2)) { t[field] = Number(v); delete t.preset; }
  }
  function applyTacticPreset(s, key) {
    if(s.pending)return false;
    const names={possession:'점유',counter:'역습',press:'압박',tiki:'티키타카',gegen:'게겐프레싱',total:'토탈 풋볼',positional:'포지셔널 플레이',low:'로우 블록',manpress:'맨투맨 하이프레스',direct:'다이렉트 플레이',wing:'윙 플레이',vertical:'수직적 점유 축구',relation:'관계주의 축구',hybrid:'유연한 하이브리드'};
    const style=names[key]; if(!style)return false;
    const extra={possession:{formation:'4-2-3-1',mentality:0,width:1},counter:{formation:'5-3-2',mentality:-1,width:2},press:{formation:'4-3-3',mentality:1,width:1}};
    Object.assign(s.clubs[0].tactics,AI_STYLES[style],{mentality:style==='게겐프레싱'||style==='토탈 풋볼'?1:0,width:1,focus:0},extra[key]||{},{preset:style});
    s.clubs[0].lineup=autoLineup(s); s.roles=Array(11).fill('balanced');
    return true;
  }
  function setTarget(s, slot, phase, x, y) {
    if (!Number.isInteger(slot) || slot<0 || slot>10 || !['attack','defend'].includes(phase)) return false;
    if (!((x===null && y===null) || [x,y].every(n=>Number.isFinite(n)&&n>=5&&n<=95))) return false;
    if (!s.instructions) upgradeSave(s);
    s.instructions[slot][phase+'X']=x; s.instructions[slot][phase+'Y']=y; return true;
  }
  function tacticPlan(s, index, action, name='') {
    if (!Number.isInteger(index)||index<0||index>2||!['save','load'].includes(action)||s.pending) return false;
    s.tacticPlans ||= [null,null,null];
    if(action==='save') s.tacticPlans[index]=JSON.parse(JSON.stringify({name:String(name).trim().slice(0,40)||`전술 ${index+1}`,tactics:s.clubs[0].tactics,instructions:s.instructions,roles:s.roles}));
    else {
      const plan=s.tacticPlans[index]; if(!plan)return false;
      s.clubs[0].tactics={...plan.tactics}; s.instructions=plan.instructions.map(i=>({...defaultInstruction(),...i})); s.roles=plan.roles.slice(); s.clubs[0].lineup=autoLineup(s);
    }
    return true;
  }
  function setLineup(s, slot, id) {
    id = Number(id); slot = Number(slot);
    if (!Number.isInteger(slot) || slot < 0 || slot > 10 || player(s, id)?.club !== 0 || !available(player(s, id))) return false;
    const ids = s.clubs[0].lineup, other = ids.indexOf(id);
    if (other >= 0) [ids[slot], ids[other]] = [ids[other], ids[slot]];
    else ids[slot] = id;
    return true;
  }
  function askingPrice(s, id, cores = null) {
    const p = player(s, id);
    if (p.club === -1) return 0;
    if (p.age <= 20 && reserveParent(s,s.clubs[0])?.id === p.club) return Math.max(1,Math.ceil(value(p)*.6));
    return Math.ceil(value(p) * (1.1 + (p.id % 5) * .045) * retentionMultiplier(s,p,cores));
  }
  function wageDemand(s, p, buyer = 0) {
    const level=leagueMarketLevel(s,s.clubs[buyer].league);
    const originLevel = p.club>=0 ? leagueMarketLevel(s,s.clubs[p.club].league) : level;
    const gap = Math.max(0,(originLevel-level)/8);
    const premium = gap * detail(p).ambition / 100 * .8;
    const discount = Math.min(.12, Math.max(0,level-originLevel) / 8 * p.ambition / 100 * .08);
    const base = p.club === -1 ? Math.max(marketWage(p) * .7, wage(p) * (1 - clamp((marketTick(s) - (p.freeSince ?? marketTick(s))) * .025, 0, .5))) : Math.max(wage(p), marketWage(p));
    return { gap, premium, discount, salary: round(base * (1 + premium - discount)) };
  }
  function deal(s, id, cash, swapId = null, loan = false, salary = null, optionPrice = null, academy = false) {
    if (s.pending) return { ok: false, message: '진행 중인 경기를 먼저 마쳐 주세요.' };
    const p = player(s, id), swap = swapId ? player(s, swapId) : null;
    if (!windowOpen(s) && p?.club !== -1) return { ok: false, message: transferWindowLabel(s) };
    if (!p || p.retired || p.club === 0 || p.loan || !Number.isFinite(cash) || cash < 0 || (swapId && (!swap || swap.club !== 0 || swap.loan))) return { ok: false, message: '제안 조건을 확인해 주세요. 임대 중이거나 은퇴한 선수인지 확인하세요.' };
    if(!loan&&(transferLocked(s,id)||swap&&transferLocked(s,swap.id)))return {ok:false,message:transferLockedMessage};
    if(swap&&p.club>0&&directorRecruitment(s,swap,s.clubs[p.club])===null)return {ok:false,message:'상대 단장이 트레이드 선수의 나이를 투자 철학에 맞지 않는다고 판단했습니다.'};
    if((under23Side(s.clubs[0])&&p.age>23)||(swap&&p.club>=0&&under23Side(s.clubs[p.club])&&swap.age>23))return {ok:false,message:'U23 구단은 23세 이하 선수만 등록할 수 있습니다.'};
    if (optionPrice !== null && (!loan || !Number.isFinite(optionPrice) || optionPrice <= 0)) return {ok:false,message:'임대 완전이적 옵션 금액을 확인하세요.'};
    const training = trainingCompensation(s,p);
    if (round(cash + (training?.fee || 0)) > auctionAvailable(s,0,id)) return { ok: false, message: '이적 예산이 부족합니다. 다른 입찰 예약금과 FA 보상금을 확인하세요.' };
    if ((loan && (swap || p.club === -1)) || (swap && p.club === -1)) return { ok: false, message: '임대 및 자유 계약에는 선수 교환을 사용할 수 없습니다.' };
    if (academy && (loan || swap || p.age > 23 || reserveName(s.clubs[0].name))) return {ok:false,message:'23세 이하 선수의 완전 이적만 유스로 바로 등록할 수 있습니다. 2군 구단은 자체 아카데미를 운영하지 않습니다.'};
    const releaseReason=releaseBlock(s,p);
    if (releaseReason) return {ok:false,message:releaseReason};
    if (swap && !canRelease(s, swap.id)) return { ok: false, message: '우리 팀의 최소 인원(17명)과 포지션별 선수 수를 유지해야 합니다.' };
    if (!swap && !academy && roster(s).length >= 25) return { ok: false, message: '최대 등록 인원은 25명입니다. 먼저 선수를 매각하세요.' };
    const credit = swap ? Math.floor(value(swap) * .85) : 0, required = loan ? Math.ceil(askingPrice(s, id) * .2) : p.club>0 ? auctionReserve(s,p) : 0;
    if (cash + credit < required) return { ok: false, counter: Math.max(0, required - credit), message: `${s.clubs[p.club]?.name || '선수 에이전트'}의 역제안: 현금 ${Math.max(0, required - credit)}억 원${swap ? ' + 교환 선수' : ''}.` };
    if (optionPrice !== null && optionPrice < askingPrice(s,id)) return {ok:false,purchaseCounter:askingPrice(s,id),message:`${s.clubs[p.club].name}의 역제안: 완전이적 옵션 ${askingPrice(s,id)}억 원을 원합니다. 임대료와 별도로 지급하는 금액입니다.`};
    const demand = wageDemand(s,p), offered = salary === null ? wage(p) : Number(salary);
    if (!Number.isFinite(offered) || offered < demand.salary) return { ok:false, salaryCounter:demand.salary, message:`${demand.gap ? '더 높은 리그에서 뛰고 싶어 하는 선수입니다. 하부리그 이적 보상으로 ' : ''}최소 주급 ${demand.salary.toFixed(2)}억을 원합니다.` };
    if (swap) { const swapDemand = wageDemand(s,swap,p.club); if (wage(swap) < swapDemand.salary) return {ok:false,message:'교환 대상 선수가 하부리그 이적을 거절했습니다. 현금 영입으로 협상하세요.'}; }
    if(!loan&&p.club>0)return submitAuctionBid(s,p,cash,offered,swap,academy);
    if(loan)discardAuction(s,p.id,'cancelled');
    const from = p.club;
    if (swap) movePlayer(s, swap, from);
    p.salary = round(offered); p.contract = Math.max(p.contract, s.season + 2); p.morale = 85;
    if (loan) { p.club = 0; p.loan = { owner: from, until: loanEnd(s), purchasePrice:optionPrice, startOvr:ovr(p), startPotential:p.potential, startMinutes:s.week===s.totalWeeks?0:p.leagueStats?.minutes||0, contractSeason:s.season, startSeason:s.week===s.totalWeeks?s.season+1:s.season, startClubPlayed:s.week===s.totalWeeks?0:s.clubs[0].played }; }
    else movePlayer(s, p, 0);
    if(academy){p.club=-2;s.players=s.players.filter(q=>q!==p);s.academy.push(p);s.scouting=s.scouting.filter(r=>r.player!==p.id);s.watch=s.watch.filter(id=>id!==p.id);indexes.get(s)?.delete(p.id);}
    if(academy)recordYouthGrowth(s,p);
    transact(s, -cash, loan ? '임대 영입' : '선수 영입');
    receiveTransferIncome(s, from, cash, !loan);
    if (training) { transact(s,-training.fee,training.label); receiveTransferIncome(s,training.club,training.fee); }
    const text = `${p.name} ${loan ? '시즌 임대' : '영입'} · ${cash}억 원${training ? ` · ${training.label} ${training.fee}억 → ${s.clubs[training.club].name}` : ''}${swap ? ` + ${swap.name} 교환` : ''}`;
    recordTransfer(s,p,{ text, week: s.week, season: s.season, from, to:0, fee:cash, ...(training?{cost:round(cash+training.fee),compensation:training}:{}), player:p.id });
    s.news.unshift({ title: '영입 오피셜', text, type: 'transfer', week: s.week });
    s.incoming = s.incoming.filter(o => o.player !== swap?.id);
    if (!(academy && from===-1)) fixLineups(s);
    return { ok: true, message: `${p.name} 선수가 ${academy?'유소년 아카데미':s.clubs[0].name}에 합류했습니다.` };
  }
  const auctionOf=(s,id)=>(s.transferAuctions||[]).find(a=>a.player===Number(id));
  const auctionSquad=(s,cid)=>marketMemo?(marketMemo.auctionSquads ||= clubRosters(s))[cid]:roster(s,cid);
  const auctionOffer=b=>round(b.cash+(b.credit||0));
  const auctionAvailable=(s,cid,except=null)=>round(Math.max(0,(cid===0?s.budget:clubMarketFinances(s,s.clubs[cid]).budget)-(s.transferAuctions||[]).filter(a=>a.player!==except).reduce((n,a)=>n+a.bids.filter(b=>b.club===cid&&!b.withdrawn).reduce((v,b)=>v+b.cash,0),0)));
  function auctionReserve(s,p){
    const existing=auctionOf(s,p.id);if(existing)return existing.reserve;
    const club=s.clubs[p.club],capacity=p.club?clubMarketFinances(s,club):{budget:s.budget,standardGrant:clubMarketFinances(s,club).standardGrant};
    const liquidity=clamp(capacity.budget/Math.max(1,capacity.standardGrant),0,3);
    const form=clamp(((p.goals||0)+(p.leagueStats?.assists||0))/Math.max(10,p.appearances||0),0,1);
    return round(Math.max(.1,value(p)*contractPriceFactor(s,p)*retentionMultiplier(s,p)*(p.club?goal(club).sell:1)*(.92+liquidity*.025+form*.04)));
  }
  function marketOutgoing(s,club,squad,p) {
    if (squad.length < 25) return null;
    const position=detail(p).position, withArrival=[...squad,p], needs=lineupNeeds(club,squad);
    const surplus=q=>!needs[q.position] || squad.filter(v=>v.position===q.position).length>needs[q.position].slots+1;
    return squad.filter(q => !q.loan && canRelease(s,q.id,withArrival) &&
      (q.pos===p.pos && clubFit(club,q)+2<clubFit(club,p) || needs[position]?.short && surplus(q)))
      .sort((a,b)=>clubFit(club,a)-clubFit(club,b))[0] || null;
  }
  let marketObserver = null;
  function observeMarket(s, event, buyer, playerId, window) {
    if (buyer > 0 && marketObserver) marketObserver(s.season, window || transferWindow(s,s.week), buyer, playerId, event);
  }
  function auctionPlan(s,p,club,squad=auctionSquad(s,club.id),except=null){
    const outgoing=marketOutgoing(s,club,squad,p);
    const terms=transferTerms(s,p,club,0,squad.filter(q=>q!==outgoing),except,outgoing);if(!terms.ok)return null;
    const appraisal=auctionValuation(s,p,club,squad.filter(q=>q!==outgoing),terms.salary),assessed=appraisal.base,investment=directorOf(s,club)?.investment||'balanced';
    const urgency=clamp(terms.score/12,0,1),comfort=clamp(auctionAvailable(s,club.id,except)/Math.max(1,clubMarketFinances(s,club).standardGrant)/5,0,1);
    const aggression={balanced:.04,winNow:.19,rebuild:-.03,youth:.07,value:-.12}[investment];
    const premium=1.02+urgency*.25+comfort*.12+(ovr(p)>=85?.28:0)+(ovr(p)>=90?.35:0)+aggression;
    let limit=round(Math.min(terms.room,appraisal.amount*premium*directorBidFactor(s,club)));
    if(investment==='value')limit=Math.min(limit,Math.floor(assessed*1.15*100)/100);
    const parent=reserveParent(s,club);if(parent)limit=Math.min(limit,reserveSigningLimit(s,club,parent));
    if(directorRecruitment(s,p,club,limit)===null||limit<=0)return null;
    return {limit,assessed,investment,salary:terms.salary,score:terms.score,outgoing:outgoing?.id||null,reason:terms.reason};
  }
  function auctionValuation(s,p,club,squad=auctionSquad(s,club.id),salary=wageDemand(s,p,club.id).salary){
    const rating=ovr(p),position=detail(p).position,fit=clubFit(club,p),capacity=clubMarketFinances(s,club);
    const peers=squad.filter(q=>q!==p&&detail(q).position===position).sort((a,b)=>clubFit(club,b)-clubFit(club,a));
    const slots=SLOTS[club.tactics.formation].filter(pos=>pos===position).length,rank=peers.filter(q=>clubFit(club,q)>fit).length;
    const target=peers.length?clubFit(club,peers[Math.min(Math.max(0,slots-1),peers.length-1)]):45;
    const investment=directorOf(s,club)?.investment||'balanced',potential=knownPotential(p,club);
    const need=clamp((fit-target)/200,-.12,.25),tactics=clamp((fit-rating)/160,-.12,.15);
    const role=slots===0?-.1:rank<slots?.06:rank===slots?0:-.04;
    const development=p.age<=23?Math.min(.12,Math.max(0,potential-rating)*.004*clubFacilities(s,club.id).training/6*({balanced:.6,winNow:.2,rebuild:1,youth:1.2,value:.8}[investment])):-Math.min(.12,Math.max(0,p.age-28)*.015)*(investment==='winNow'?.5:1);
    const wages=-Math.min(.15,salary*104/Math.max(1,capacity.standardGrant)*.3);
    // A smooth bound preserves differences between eager buyers instead of clipping them to one price.
    const adjustment=need+tactics+role+development+wages,factor=1+adjustment/(1+Math.abs(adjustment)/.35),base=value(p,potential,knowsPotential(p,club));
    return {base,amount:round(base*factor),factor,need,tactics,role,development,wages};
  }
  const auctionOpeningBid=(reserve,plan)=>round(Math.min(plan.limit,reserve+Math.max(0,plan.limit-reserve)*(.1+.12*clamp(plan.score/20,0,1))));
  function negotiatedOpeningBid(reserve,plan) {
    if(plan.limit>=reserve)return auctionOpeningBid(reserve,plan);
    return Math.min(plan.limit,round(Math.max(reserve*.8,plan.limit*.9)));
  }
  function startTransferAuction(s,id,primary=null,squads=null){
    const held=player(s,id)?.retainedWindow;
    if(held && held.season===s.season && held.window===transferWindow(s,s.week))return {ok:false,message:'소속 구단이 이번 이적시장에는 선수를 지키기로 했습니다.'};
    if(transferLocked(s,id))return {ok:false,message:transferLockedMessage};
    const old=auctionOf(s,id);
    if(old) {
      if(primary>0 && primary!==old.seller && old.seller>0 && old.round<3 && !old.bids.some(b=>b.club===primary) && old.bids.filter(b=>b.club>0).length<6) {
        const target=player(s,id), club=s.clubs[primary];
        observeMarket(s,1,primary,id,old.marketWindow);
        const plan=auctionPlan(s,target,club,squads?.[primary]||auctionSquad(s,primary),id);
        if(plan && plan.limit>=old.reserve*.8) {
          old.bids.push({club:primary,...plan,cash:negotiatedOpeningBid(old.reserve,plan),credit:0,withdrawn:false,raises:0});
          observeMarket(s,2,primary,id,old.marketWindow);
          if(domesticLowerSeller(s,club,s.clubs[old.seller]))countDomesticSearch(directorActivity(s,club),'bids');
        }
      }
      return {ok:true,auction:old,message:'진행 중인 입찰입니다.'};
    }
    const p=player(s,id);
    if(s.pending)return {ok:false,message:'진행 중인 경기를 먼저 마쳐 주세요.'};
    if(!windowOpen(s))return {ok:false,message:transferWindowLabel(s)};
    if(p?.club===-1 && !p.retired)return {ok:false,message:'자유 계약 선수는 FA 협상으로 영입할 수 있습니다.'};
    const blocked=releaseBlock(s,p,p?.club>=0?auctionSquad(s,p.club):null);
    if(blocked)return {ok:false,message:blocked};
    s.transferAuctions ||= [];s.auctionHistory ||= [];s.auctionTick ??=0;
    const a={player:p.id,seller:p.club,season:s.season,marketWindow:transferWindow(s,s.week),created:s.auctionTick,round:1,reserve:auctionReserve(s,p),bids:[]};
    const source=s.leagues[s.clubs[p.club].league],candidates=new Set(primary?[primary]:[]);
    // A bounded, distinct shortlist keeps a world with 2,047 clubs responsive; every participant submits a funded bid.
    const pool=s.clubs.slice(1).filter(c=>c.id!==p.club&&(p.club===0||s.leagues[c.league].flag===source.flag||s.leagues[c.league].tier===1&&ovr(p)>=80));
    if(p.club===0)pool.forEach(c=>candidates.add(c.id));
    else for(let n=0;n<32&&pool.length;n++){const at=Math.floor(rng(s)*pool.length);candidates.add(pool[at].id);pool.splice(at,1);}
    if(p.club>0) for (const cid of candidates) if(cid!==p.club) observeMarket(s,1,cid,p.id);
    const plans=[...candidates].filter(cid=>cid!==p.club).map(cid=>({club:cid,plan:auctionPlan(s,p,s.clubs[cid],squads?.[cid]||auctionSquad(s,cid),p.id)})).filter(x=>x.plan&&x.plan.limit>=a.reserve*(a.seller>0?.8:1)).sort((x,y)=>Number(y.plan.limit>=a.reserve)-Number(x.plan.limit>=a.reserve)||y.plan.score-x.plan.score||y.plan.limit-x.plan.limit).slice(0,6);
    for(const {club,plan} of plans){
      const cash=negotiatedOpeningBid(a.reserve,plan);
      a.bids.push({club,...plan,cash,credit:0,withdrawn:false,raises:0});
      if(p.club>0) observeMarket(s,2,club,p.id,a.marketWindow);
      if (domesticLowerSeller(s,s.clubs[club],s.clubs[p.club])) countDomesticSearch(directorActivity(s,s.clubs[club]),'bids');
    }
    s.transferAuctions.push(a);
    return {ok:true,auction:a,message:`${p.name} 다자 입찰 개시 · ${a.bids.length}개 구단 참여`};
  }
  function submitAuctionBid(s,p,cash,salary,swap,academy){
    const result=startTransferAuction(s,p.id);if(!result.ok)return result;
    const a=result.auction,credit=swap?Math.floor(value(swap)*.85):0,old=a.bids.find(b=>b.club===0);
    if(a.round>=3)return {ok:false,message:'최종 입찰이 끝났습니다. 결과를 확정하거나 철수하세요.'};
    if(old&&!old.withdrawn&&cash+credit<=auctionOffer(old))return {ok:false,message:'기존 제안보다 높은 금액을 입찰하세요.'};
    if(swap&&(s.transferAuctions||[]).some(x=>x!==a&&x.bids.some(b=>!b.withdrawn&&b.swap===swap.id)))return {ok:false,message:'교환 선수가 다른 입찰에 포함되어 있습니다.'};
    const bid={club:0,cash:round(cash),credit,swap:swap?.id||null,salary:round(salary),academy:!!academy,investment:'user',assessed:assessedMarketValue(p,s.clubs[0]),score:0,limit:round(cash+credit),outgoing:null,reason:'사용자 제안',withdrawn:false,raises:old?(old.raises||0)+1:0};
    if(old)a.bids[a.bids.indexOf(old)]=bid;else a.bids.push(bid);
    advanceAuctionRound(s,a);
    return {ok:true,pending:true,message:`${p.name} 입찰 접수 · ${a.round}/3라운드 · 다음 시장 진행 또는 결과 확정 시 낙찰 결정`};
  }
  function activeAuctionBids(s,a,floor=a.reserve){
    const p=player(s,a.player);if(!p||p.club!==a.seller||p.loan||p.retired||transferLocked(s,a.player))return [];
    return a.bids.filter(b=>{
      if(b.withdrawn)return false;
      let valid=b.cash<=auctionAvailable(s,b.club,a.player)+.001&&b.salary>=wageDemand(s,p,b.club).salary;
      if(b.club===0){
        const swap=b.swap?player(s,b.swap):null;
        valid&&=(!b.swap||swap?.club===0&&!transferLocked(s,swap.id)&&b.credit===Math.floor(value(swap)*.85)&&!swap.loan&&canRelease(s,swap.id)&&directorRecruitment(s,swap,s.clubs[a.seller])!==null&&wage(swap)>=wageDemand(s,swap,a.seller).salary)&&(!b.academy?roster(s).length-(swap?1:0)<25:p.age<=23&&!reserveName(s.clubs[0].name))&&(!under23Side(s.clubs[0])||p.age<=23);
      }else{
        const squad=auctionSquad(s,b.club),out=b.outgoing?player(s,b.outgoing):null;
        valid&&=(!out||out.club===b.club&&!out.loan&&canRelease(s,out.id,[...squad,p]))&&transferTerms(s,p,s.clubs[b.club],b.cash,squad.filter(q=>q!==out),a.player,out).ok;
      }
      if(!valid){b.withdrawn=true;b.withdrawReason='conditions';}
      return valid&&auctionOffer(b)>=floor;
    }).sort((x,y)=>auctionOffer(y)-auctionOffer(x)||leagueMarketLevel(s,s.clubs[y.club].league)-leagueMarketLevel(s,s.clubs[x.club].league)||y.salary-x.salary||y.score-x.score||x.club-y.club);
  }
  function advanceAuctionRound(s,a){
    if(a.round>=3)return;
    let live=activeAuctionBids(s,a);
    for(const b of [...live].reverse()){
      if(b.club===0||b===live[0])continue;
      const plan=auctionPlan(s,player(s,a.player),s.clubs[b.club],auctionSquad(s,b.club),a.player);
      const top=auctionOffer(live[0]),step=round(Math.max(.1,top*.02)),next=round(top+step);
      b.limit=Math.max(b.cash,Math.min(b.limit,plan?.limit||0));
      if(next>b.limit){b.withdrawn=true;b.withdrawReason='price';}
      else{b.cash=next;b.raises++;}
      live=activeAuctionBids(s,a);if(!live.length)break;
    }
    a.round++;
  }
  function discardAuction(s,id,status,winner=null){
    const a=auctionOf(s,id);if(!a)return;
    s.transferAuctions=s.transferAuctions.filter(x=>x!==a);
    s.auctionHistory ||= [];
    s.auctionHistory.push({player:a.player,seller:a.seller,season:a.season,week:s.week,rounds:a.round,reserve:a.reserve,...(a.countered?{countered:true,openingReserve:a.openingReserve??a.reserve}:{}),status,winner:winner?.club??null,fee:winner?.cash||0,funds:winner?auctionAvailable(s,winner.club,a.player):0,bids:a.bids.map(b=>({club:b.club,investment:b.investment,cash:b.cash,credit:b.credit||0,assessed:b.assessed,limit:b.limit,raises:b.raises,withdrawn:b.withdrawn,reason:b.withdrawReason||null}))});
  }
  function settleAuction(s,a,chosen=null){
    const p=player(s,a.player),bids=activeAuctionBids(s,a);
    let bid=chosen===null?bids[0]:bids.find(b=>b.club===chosen);
    if(!bid && a.seller>0 && chosen===null && !a.countered && p?.club===a.seller && canRelease(s,p.id,auctionSquad(s,a.seller))) {
      const near=activeAuctionBids(s,a,a.reserve*.8).find(b=>b.club>0 && !b.credit && b.cash<a.reserve);
      if(near) {
        a.countered=true;
        const club=s.clubs[near.club], squad=auctionSquad(s,near.club);
        const offer=round((near.cash+a.reserve)/2), plan=auctionPlan(s,p,club,squad,p.id);
        observeMarket(s,8,near.club,p.id,a.marketWindow);
        if(plan && offer<=Math.min(near.limit,plan.limit,auctionAvailable(s,near.club,p.id)) &&
           transferTerms(s,p,club,offer,squad.filter(q=>q.id!==plan.outgoing),p.id,plan.outgoing?player(s,plan.outgoing):null).ok) {
          near.cash=offer;near.salary=plan.salary;near.outgoing=plan.outgoing;
          bid=near;
        }
      }
    }
    if(!p||p.club!==a.seller||p.loan||!canRelease(s,p.id,auctionSquad(s,a.seller))||!bid){discardAuction(s,a.player,'unsold');return {ok:false,message:'유효한 제안이 없어 입찰이 종료되었습니다.'};}
    if(a.seller===0&&chosen===null)return {ok:false,message:'우리 선수의 매각 제안을 직접 선택해 주세요.'};
    const from=a.seller,to=bid.club,cash=bid.cash,swap=bid.swap?player(s,bid.swap):null;
    const seller=s.clubs[from];
    if(from>0 && protectsCore(seller) && corePlayers(s,from).includes(p)){
      const remaining=auctionSquad(s,from).filter(q=>q!==p);
      if(swap)remaining.push(swap);
      const gap=lineupNeeds(seller,remaining)[detail(p).position]?.short||0;
      if(cash+(bid.credit||0)<a.reserve*1.5 || gap){
        p.retainedWindow={season:s.season,window:transferWindow(s,s.week)};
        discardAuction(s,p.id,'retained');
        const account=seller.marketSpending;
        if(account?.season===s.season)account.retained=(account.retained||0)+1;
        return {ok:false,message:'구단이 우승·승격 경쟁에 필요한 핵심 선수를 지켰습니다.'};
      }
    }
    if(a.countered && cash<a.reserve) {
      observeMarket(s,16,to,p.id,a.marketWindow);
      a.openingReserve=a.reserve;
      a.reserve=cash;
    }
    if(from>0) observeMarket(s,4,to,p.id,a.marketWindow);
    discardAuction(s,a.player,'sold',bid);
    if(bid.outgoing)movePlayer(s,player(s,bid.outgoing),-1);
    if(swap)movePlayer(s,swap,from);
    if(to===0)transact(s,-cash,'경쟁 입찰 영입');else spendTransferBudget(s,to,cash);
    if(from===0)transact(s,cash,'경쟁 입찰 매각');else receiveTransferIncome(s,from,cash,true);
    p.salary=bid.salary;p.contract=Math.max(p.contract,s.season+2);p.morale=85;movePlayer(s,p,to);
    if(bid.academy){p.club=-2;s.players=s.players.filter(q=>q!==p);s.academy.push(p);s.scouting=s.scouting.filter(r=>r.player!==p.id);s.watch=s.watch.filter(id=>id!==p.id);indexes.delete(s);}
    if(bid.academy)recordYouthGrowth(s,p);
    const text=`${from>0&&to>0?'[세계 이적] ':''}${p.name}: ${s.clubs[from].name} → ${s.clubs[to].name} · ${cash}억${swap?' + '+swap.name+' 교환':''}`;
    recordTransfer(s,p,{text,season:s.season,week:s.week,from,to,fee:cash,player:p.id,...(swap?{swapPlayer:swap.id}:{}),recruitmentReason:bid.reason,auctionBidders:a.bids.length,auctionRounds:a.round});
    if(from===0||to===0||a.bids.some(b=>b.club===0))s.news.unshift({title:'경쟁 입찰 결과',text,type:'transfer',week:s.week});
    return {ok:true,message:`${p.name} → ${s.clubs[to].name} · ${cash}억 낙찰`};
  }
  function advanceTransferAuction(s,id){
    const a=auctionOf(s,id);
    if(s.pending||!windowOpen(s)||!a)return {ok:false,message:'진행 가능한 입찰이 없습니다.'};
    if(transferLocked(s,id)){discardAuction(s,id,'cancelled');return {ok:false,message:transferLockedMessage};}
    if(a.round<3){advanceAuctionRound(s,a);if(a.seller===0)s.incoming=s.incoming.filter(o=>o.player!==a.player).concat(getTransferOffers(s,a.player));return {ok:true,message:`${a.round}/3라운드 입찰 갱신`};}
    if(a.seller===0)return {ok:false,message:'매각할 구단의 최종 제안을 선택하세요.'};
    const result=settleAuction(s,a);fixLineups(s);return result;
  }
  function withdrawTransferBid(s,id){
    const a=auctionOf(s,id),b=a?.bids.find(b=>b.club===0&&!b.withdrawn);
    if(s.pending||!b)return {ok:false,message:'철수할 사용자 입찰이 없습니다.'};
    b.withdrawn=true;b.withdrawReason='user';return {ok:true,message:'입찰을 철회했습니다. 예약금이 해제되었습니다.'};
  }
  function processTransferAuctions(s,all=false){
    for(const a of [...(s.transferAuctions||[])]){
      if(a.seller===0){if(all||!windowOpen(s))discardAuction(s,a.player,'expired');continue;}
      // All bids for this player see the same squads until settlement moves the winner.
      withMarketMemo(()=>{
        while(a.round<3)advanceAuctionRound(s,a);
        settleAuction(s,a);
      });
    }
  }
  function makeOffer(s) {
    if (!windowOpen(s)) { s.incoming = []; return; }
    withMarketMemo(()=>{
      const squad=roster(s),available=squad.filter(p=>!p.loan&&!transferLocked(s,p.id)&&canRelease(s,p.id,squad));
      const listed=available.filter(p=>p.transferListed),pool=listed.length&&rng(s)<.75?listed:available;
      if(pool.length&&(s.transferAuctions||[]).filter(a=>a.seller===0).length<6)startTransferAuction(s,pool[Math.floor(rng(s)*pool.length)].id);
      s.incoming=(s.transferAuctions||[]).filter(a=>a.seller===0).flatMap(a=>getTransferOffers(s,a.player));
    });
  }
  function acceptOffer(s, id) {
    if (s.pending) return { ok: false, message: '진행 중인 경기를 먼저 마쳐 주세요.' };
    const o = s.incoming.find(x => x.id === id);
    if (!o || !windowOpen(s) || player(s, o.player)?.club !== 0 || !canRelease(s, o.player)) return { ok: false, message: '이 제안을 수락할 수 없습니다. 최소 스쿼드 인원을 확인하세요.' };
    return sellPlayer(s,o.player,o.club,o.cash);
  }
  function toggleTransferList(s, id) {
    s.transferList ||= [];
    const p = player(s, id);
    if (!p || p.club !== 0) return { ok: false, message: '우리 팀 소속 선수만 이적 명단에 등록할 수 있습니다.' };
    if (p.loan) return { ok: false, message: '임대 선수는 이적 명단에 등록할 수 없습니다.' };
    p.transferListed = !p.transferListed;
    if (p.transferListed) {
      if (!s.transferList.includes(p.id)) s.transferList.push(p.id);
      return { ok: true, listed: true, message: `${p.name} 선수를 이적 명단에 등록했습니다. 타 구단의 영입 제안을 받습니다.` };
    } else {
      s.transferList = s.transferList.filter(x => x !== p.id);
      return { ok: true, listed: false, message: `${p.name} 선수를 이적 명단에서 제외했습니다.` };
    }
  }
  function getTransferOffers(s, id) {
    return withMarketMemo(()=>transferOffers(s,id));
  }
  function transferOffers(s,id){
    const p=player(s,id);if(!p||p.club!==0||p.loan||transferLocked(s,id))return [];
    const a=auctionOf(s,id),reserve=a?.reserve??auctionReserve(s,p),squads=clubRosters(s);
    const bids=a?activeAuctionBids(s,a):s.clubs.slice(1).map(c=>({club:c.id,...auctionPlan(s,p,c,squads[c.id],p.id)})).filter(b=>b.limit>=reserve).map(b=>({...b,cash:auctionOpeningBid(reserve,b)})).sort((x,y)=>y.score-x.score||y.cash-x.cash).slice(0,3);
    return bids.map(b=>({id:`offer-${id}-${b.club}`,player:p.id,club:b.club,cash:b.cash,salary:b.salary,score:b.score,reason:b.reason,clubName:s.clubs[b.club].name,clubColor:s.clubs[b.club].color,leagueName:s.leagues[s.clubs[b.club].league].name}));
  }
  function sellPlayer(s, id, buyerClubId, cash) {
    if (s.pending) return { ok: false, message: '진행 중인 경기를 먼저 마쳐 주세요.' };
    if (!windowOpen(s)) return { ok: false, message: transferWindowLabel(s) };
    const p = player(s, id);
    if (!p || p.club !== 0) return { ok: false, message: '우리 팀 소속 선수만 매각할 수 있습니다.' };
    if (p.loan) return { ok: false, message: '임대 선수는 판매할 수 없습니다.' };
    if(transferLocked(s,id))return {ok:false,message:transferLockedMessage};
    if (!canRelease(s, id)) return { ok: false, message: '최소 스쿼드 인원(17명 및 포지션별 필수 인원)을 유지해야 합니다.' };
    buyerClubId = Number(buyerClubId); cash = Number(cash);
    if (!s.clubs[buyerClubId] || buyerClubId === 0) return { ok: false, message: '매각 대상 구단이 올바르지 않습니다.' };
    if (!Number.isFinite(cash) || cash <= 0) return { ok: false, message: '이적료 금액을 확인해 주세요.' };
    const terms=transferTerms(s,p,s.clubs[buyerClubId],cash,roster(s,buyerClubId),p.id);if(!terms.ok)return terms;
    const a=auctionOf(s,id)||startTransferAuction(s,id,buyerClubId).auction;
    const bid=a?.bids.find(b=>b.club===buyerClubId&&!b.withdrawn);
    if(!bid||Math.abs(bid.cash-cash)>.001)return {ok:false,message:'현재 제출된 입찰 금액을 선택하세요.'};
    const result=settleAuction(s,a,buyerClubId);fixLineups(s);return result;
  }
  function negotiateSale(s,id,buyerClubId,asking){
    const p=player(s,id),club=s.clubs[buyerClubId];
    if(s.pending||!windowOpen(s)||!p||p.club!==0||p.loan||!club?.id||!Number.isFinite(asking)||asking<=0||!canRelease(s,id))return {ok:false,message:'매각 조건을 확인하세요.'};
    if(transferLocked(s,id))return {ok:false,message:transferLockedMessage};
    const plan=auctionPlan(s,p,club,roster(s,club.id),id);
    if(!plan||asking>plan.limit)return {ok:false,counter:plan?.limit,message:'단장이 입찰 상한을 초과한 요구를 거절했습니다.'};
    const a=auctionOf(s,id)||startTransferAuction(s,id,buyerClubId).auction,bid=a?.bids.find(b=>b.club===buyerClubId&&!b.withdrawn);
    if(!bid)return {ok:false,message:'해당 구단은 입찰에 참여하지 않았거나 철수했습니다.'};
    if(a.round>=3)return {ok:false,message:'최종 입찰 금액에서 매각 여부를 결정하세요.'};
    bid.cash=round(Math.max(bid.cash,asking));bid.raises++;advanceAuctionRound(s,a);
    return {ok:true,pending:true,message:'희망 가격을 반영했습니다. 경쟁 제안을 확인하고 매각을 결정하세요.'};
  }
  function contractTerminationPenalty(s, id) {
    const p = player(s, id);
    if (!p || p.club !== 0 || p.loan) return 0;
    const remainingYears = Math.max(1, p.contract - s.season);
    const w = wage(p);
    const discount = p.morale < 50 ? 0.5 : 1.0;
    const penalty = Math.round(remainingYears * w * 12 * discount * 10) / 10;
    return Math.max(0.1, penalty);
  }
  function terminateContract(s, id) {
    if (s.pending) return { ok: false, message: '진행 중인 경기를 먼저 마쳐 주세요.' };
    const p = player(s, id);
    if (!p || p.club !== 0) return { ok: false, message: '우리 팀 소속 선수만 계약을 해지할 수 있습니다.' };
    if (p.loan) return { ok: false, message: '임대 선수는 계약을 해지할 수 없습니다. 원 소속 구단으로 복귀해야 합니다.' };
    if (!canRelease(s, id)) return { ok: false, message: '최소 스쿼드 인원(17명 및 포지션별 필수 인원)을 유지해야 하므로 계약을 해지할 수 없습니다.' };
    const penalty = contractTerminationPenalty(s, id);
    if (s.budget < penalty) return { ok: false, message: `계약 해지 위약금(${penalty.toFixed(1)}억 원)을 지급할 구단 예산이 부족합니다. (현재 예산: ${s.budget.toFixed(1)}억 원)` };

    transact(s, -penalty, '계약 해지 위약금');
    recordPlayerCost(p,0,'otherPaid',penalty);
    movePlayer(s, p, -1);
    p.transferListed = false;
    p.contract = s.season + 1;
    const text = `${p.name} 계약 해지 (위약금 ${penalty.toFixed(1)}억 원 정산 후 FA 방출)`;
    recordTransfer(s,p,{ text, season: s.season, week: s.week, player:p.id });
    s.news.unshift({ title: '계약 해지 발표', text: `${p.name} 선수와 상호 합의 하에 계약을 해지했습니다.`, type: 'club', week: s.week });
    s.incoming = (s.incoming || []).filter(o => o.player !== id);
    s.transferList = (s.transferList || []).filter(x => x !== id);
    fixLineups(s);
    return { ok: true, penalty, message: `${p.name} 선수와의 계약을 해지했습니다. (위약금 ${penalty.toFixed(1)}억 원 정산 완료)` };
  }
  function strength(s, cid) {
    const c = s.clubs[cid], t = c.tactics, slots = FORMATIONS[t.formation];
    const ps = c.lineup.map(id => player(s, id));
    let attack = 0, defense = 0, control = 0;
    ps.forEach((p, i) => {
      const d = detail(p).attributes, instruction = slotInstruction(s,cid,i);
      const personalEffort = instruction?.pressing === 'intense' ? 1.25 : instruction?.pressing === 'contain' ? .9 : 1;
      const fatigue = s.pending && [s.pending.half.h,s.pending.half.a].includes(cid) ? Math.max(0,(s.pending.minute || 0)-(s.pending.enteredAt?.[p.id]||0)) * (t.press + 1) * .055 * personalEffort * (1.5 - d.stamina / 100) : 0;
      const fit = (.65 + Math.max(30,p.fitness-fatigue) * .0035) * (.9 + p.morale * .0013), match = suitability(p, SLOTS[t.formation][i]);
      const role = cid === 0 ? s.roles[i] : 'balanced';
      const forward = instruction?.runs === 'forward', inverted = instruction?.movement === 'invert', direct = instruction?.passing === 'direct';
      const baseX=({GK:7,CB:25,LB:29,RB:29,DM:40,CM:50,AM:64,LW:70,RW:70,ST:80})[SLOTS[t.formation][i]];
      const advance=((instruction?.attackX ?? baseX)-baseX)/100, highLine=((instruction?.defendX ?? baseX)-baseX)/100;
      const takeOn=instruction?.dribbling==='takeOn', safe=instruction?.dribbling==='safe';
      const attackIntent=1+advance*.28+(takeOn?(d.dribbling-50)/450:0);
      const defenseIntent=1-advance*.12-highLine*.22+(instruction?.marking==='cover'?.06:instruction?.marking==='tight'?(d.marking-60)/500:0);
      const controlIntent=1+highLine*.12+(safe?.04:takeOn?-.05:0);
      const slot = SLOTS[t.formation][i];
      if (slot === 'AM') attack += (d.vision + d.passing) * .1 * fit * match;
      if (slot === 'DM') defense += (d.tackling + d.positioning) * .1 * fit * match;
      attack += attackIntent * (p.atk*.25 + d.finishing*.25 + d.dribbling*.15 + d.acceleration*.2 + d.heading*.15) * fit * match * (slots[i] === 'FW' ? 1.6 : slots[i] === 'GK' ? .1 : .8) * (role === 'attack' ? 1.17 : role === 'defend' ? .88 : 1) * (forward ? 1.12 : instruction?.runs === 'hold' ? .92 : 1) * (direct ? 1.04 : 1) * (instruction?.movement === 'overlap' ? 1+d.crossing/1200 : instruction?.movement === 'channel' ? 1+d.positioning/1200 : 1);
      defense += defenseIntent * (p.def*.3 + (slots[i] === 'GK' ? d.reflexes*.4+d.handling*.3 : d.tackling*.25+d.marking*.2+d.positioning*.15+d.strength*.1)) * fit * match * (slots[i] === 'GK' ? 1.8 : slots[i] === 'DF' ? 1.3 : .6) * (role === 'defend' ? 1.15 : role === 'attack' ? .85 : 1) * (forward ? .9 : 1) * (inverted ? 1.04 : ['channel','roam'].includes(instruction?.movement) ? .96 : 1);
      control += controlIntent * (p.tech*.25+d.passing*.4+d.vision*.35) * fit * match * (slots[i] === 'MF' ? 1.5 : .65) * (inverted ? 1.15 : instruction?.movement === 'roam' ? 1+d.vision/1400 : 1) * (direct ? .93 : instruction?.passing === 'short' ? 1.06 : 1) * (instruction?.pressing === 'intense' ? 1.06 : instruction?.pressing === 'contain' ? .97 : 1);
    });
    const coach = cid === 0 ? 1 + (s.staff.coach - 2) * .012 : 1 + ((s.coaches?.[c.coachId-1]?.ability || 65)-65)*.001;
    const captain = cid === 0 && c.lineup.includes(s.captain) ? 1.015 : 1;
    const edge=STYLE_WEIGHTS[t.preset]?clamp((ps.reduce((n,p)=>n+styleRating(p,t.preset),0)/11-70)/400,-.05,.1):0;
    const impact=({'티키타카':[.3,0,1],'게겐프레싱':[.7,0,.5],'토탈 풋볼':[.5,.3,.6],'포지셔널 플레이':[.3,.2,.8],'로우 블록':[0,1,.1],'맨투맨 하이프레스':[.5,.5,.3],'다이렉트 플레이':[1,0,-.2],'윙 플레이':[.8,0,.2],'수직적 점유 축구':[.7,0,.7],'관계주의 축구':[.4,.1,.8],'유연한 하이브리드':[.4,.4,.4]})[t.preset]||[0,0,0];
    return { attack: attack / 10 * (1 + t.mentality * .13 + (t.tempo - 1) * .05 + (t.width - 1) * .025 + t.focus * .012) * coach * captain * (1+edge*impact[0]), defense: defense / 10 * (1 - t.mentality * .1 - (t.press === 2 ? .025 : 0) - t.line * .03 - (t.width - 1) * .025) * coach * captain * (1+edge*impact[1]), control: control / 10 * (1 + t.press * .045 - (t.tempo - 1) * .06 - (t.passing - 1) * .055 + t.line * .035) * coach * (1+edge*impact[2]), fitness: Math.round(ps.reduce((a, p) => a + p.fitness, 0) / 11) };
  }
  // ponytail: tactical 2D positions and minute-level probability; no collision/ball physics solver.
  function poisson(s, mean) {
    let p = 1, n = 0;
    do { n++; p *= rng(s); } while (p > Math.exp(-mean) && n < 100);
    return n - 1;
  }
  function weightedPlayer(s, ps, weight) {
    const weights=ps.map(p=>Math.max(.1,weight(p))), total=weights.reduce((a,b)=>a+b,0);
    let choice=rng(s)*total;
    return ps.find((_,i)=>(choice-=weights[i])<=0)||ps[ps.length-1];
  }
  function patternPass(pattern, from, to) {
    const lane = Math.abs(to.y-50), advance = to.x-from.x;
    switch (pattern) {
      case 'halfSpace': return to.x>=64 && lane>=12 && lane<=26 && advance>4;
      case 'underlap': return Math.abs(from.y-50)>26 && (from.y-50)*(to.y-50)>0 && lane>=12 && lane<=26 && to.x>=62 && advance>3;
      case 'switchPlay': return Math.abs(from.y-50)>25 && lane>26 && Math.abs(from.y-to.y)>52;
      case 'cutback': return from.x>=77 && Math.abs(from.y-50)>25 && lane<24 && to.x>=62 && advance < -2;
      case 'falseNine': return to.linkStriker && advance>0 || from.linkStriker && advance>10;
      case 'deepPivot': return to.pivot && from.x<to.x || from.pivot && advance>10;
      default: return false;
    }
  }
  function finalTarget(delivery, to) {
    const central=Math.abs(to.y-50)<25;
    switch (delivery) {
      case 'cutback': return central && to.x>=67 && to.x<86;
      case 'earlyCross': return central && to.x>=78;
      case 'throughBall': return central && to.x>=82;
      case 'lateRun': return (to.role==='CM' || to.role==='AM') && central && to.x>=69;
      default: return false;
    }
  }
  function deliveryPass(delivery, from, to) {
    if (!finalTarget(delivery,to)) return false;
    switch (delivery) {
      case 'cutback': return patternPass('cutback',from,to);
      case 'earlyCross': return Math.abs(from.y-50)>25 && from.x>=45 && from.x<76 && to.x-from.x>8;
      case 'throughBall': return Math.abs(from.y-50)<30 && to.x-from.x>13;
      case 'lateRun': return from.x>=60 && (from.x>to.x || Math.abs(from.y-to.y)>18);
    }
  }
  function simulate(s, h, a, period = 1, offset = 0, neutral = false, score = [0, 0]) {
    const hs=strength(s,h), as=strength(s,a), ht=s.clubs[h].tactics, at=s.clubs[a].tactics;
    const opportunity = (team, opponent, tactic, opposingTactic, response, home) => {
      const territory = clamp((team.control-opponent.control)*.008,-.34,.34);
      const transition = opposingTactic.line===1 && tactic.passing===2 ? .12 : 0;
      const outlet = tactic.passing-1; // Short buildup meets pressure; direct play can bypass it.
      const space = response==='counterpress' ? .12*outlet : response==='regroup' ? -.12*outlet : 0;
      return clamp(1.42+(team.attack-opponent.defense)*.033+territory+transition+space+(home&&!neutral?.2:0),.3,3.8);
    };
    const expectations=[opportunity(hs,as,ht,at,teamPlan(s,a).transition,true),opportunity(as,hs,at,ht,teamPlan(s,h).transition,false)];
    const late = clamp((offset + period * 45 - 55) / 35, 0, 1);
    for (let side = 0; side < 2; side++) {
      const gap = score[1-side] - score[side];
      expectations[side] *= gap > 0 ? 1 + Math.min(2,gap) * .15 * late : gap < 0 ? 1 - Math.min(2,-gap) * .08 * late : 1;
    }
    const events=[], shots=[0,0], onTarget=[0,0], goals=[0,0], xg=[0,0], playerStats={};
    const orders = new Map(), positions = new Map(), finishingPositions = new Map();
    for (const cid of [h,a]) {
      const club=s.clubs[cid], slots=SLOTS[club.tactics.formation], strikerSlot=slots.indexOf('ST'), pivot=pivotSlot(slots);
      const finalBall=teamPlan(s,cid).finalBall ?? 'balanced';
      for (const [slot,id] of club.lineup.entries()) {
        orders.set(id,slotInstruction(s,cid,slot));
        const position=tacticalPosition(s,cid,slot,'attack');
        position.linkStriker = slot===strikerSlot;
        position.pivot = slot===pivot;
        positions.set(id,position);
        const finish=finalBall==='balanced' ? position : tacticalPosition(s,cid,slot,'finish');
        finish.role=slots[slot];
        finishingPositions.set(id,finish);
        playerStats[id]={minutes:Math.round(90*period),starts:offset===0?1:0,goals:0,assists:0,shots:0,onTarget:0};
      }
    }
    const instruction = p => orders.get(p.id);
    const location = p => finishingPositions.get(p.id);
    let lastAction;
    [h,a].forEach((cid,side)=>{
      const pool=s.clubs[cid].lineup.map(id=>player(s,id)).filter(p=>p.pos!=='GK');
      const plan=teamPlan(s,cid), pattern=plan.attackPattern, finalBall=plan.finalBall ?? 'balanced';
      const defenders=s.clubs[cid===h?a:h].lineup.slice(1).map((id,i)=>({p:player(s,id),pos:tacticalPosition(s,cid===h?a:h,i+1,'defend')}));
      const keeper = detail(player(s,s.clubs[cid===h?a:h].lineup[0])).attributes;
      const volume=pool.reduce((n,p)=>n+(instruction(p)?.shooting==='often'?1.25:instruction(p)?.shooting==='patient'?.8:1),0)/pool.length;
      shots[side]=poisson(s,expectations[side]/.16*period*volume);
      for(let i=0;i<shots[side];i++){
        // About one shot in eight is a set piece struck by the side's best kicker; shots from outside the box lean on kicking.
        const setPiece=rng(s)<.12, kicker=pool.reduce((best,p)=>detail(p).attributes.kicking>detail(best).attributes.kicking?p:best,pool[0]);
        const scorer=setPiece?kicker:weightedPlayer(s,pool,p=>{
          const at=location(p), skills=detail(p).attributes, target=finalTarget(finalBall,at);
          const focus=s.clubs[cid].tactics.focus, lane=Math.abs(at.y-50), shooting=instruction(p)?.shooting;
          const skill=finalBall==='earlyCross' && target ? skills.heading : skills.finishing;
          const preferredLane=focus===1 && lane>25 || focus===2 && lane<25;
          return (p.pos==='FW'?5:p.pos==='MF'?2:1)*(skill/60)*(.5+at.x/100)*(preferredLane?1.3:1)
            *(shooting==='often'?1.5:shooting==='patient'?.7:1)*(target?1.6:1);
        });
        const ins=instruction(scorer), shotPosition=location(scorer), skills=detail(scorer).attributes;
        const longRange=!setPiece&&shotPosition.x<82;
        const pressure=defenders.reduce((n,d)=>n+Math.max(0,1-Math.hypot(shotPosition.x-(100-d.pos.x),shotPosition.y-(100-d.pos.y))/22)*detail(d.p).attributes.marking/100,0);
        const passer=weightedPlayer(s,pool.filter(p=>p!==scorer),p=>{
          const origin=location(p);
          const distance=Math.hypot(origin.x-shotPosition.x,origin.y-shotPosition.y);
          const passing=detail(p).attributes.passing+detail(p).attributes.vision+(instruction(p)?.dribbling==='safe'?20:0);
          const route=finalBall==='balanced' ? patternPass(pattern,origin,shotPosition) : deliveryPass(finalBall,origin,shotPosition);
          return passing*(1-Math.min(.6,distance/180))*(!setPiece && route?2:1);
        });
        const delivered=!setPiece && deliveryPass(finalBall,location(passer),shotPosition);
        const header=delivered && finalBall==='earlyCross';
        const fin=header?skills.heading:setPiece?skills.kicking:longRange?Math.round(skills.finishing*.4+skills.kicking*.6):skills.finishing;
        const cross=header?'high':Math.abs(location(passer).y-50)>22?instruction(passer)?.crossing:null;
        const chance=clamp(.19+clamp((.6-pressure)*.035,-.04,.03)+(fin-70)/600+(shotPosition.x-75)*.0012-Math.abs(shotPosition.y-50)*.0004+(70-(keeper.reflexes+keeper.handling)/2)/800+(ins?.shooting==='patient'?.035:ins?.shooting==='often'?-.03:0)+(cross==='high'?(scorer.attributes.heading-65)/800:cross==='low'?(fin-65)/900:0),.05,.38);
        const target=rng(s)<.38+(fin-65)/400, goal=target&&rng(s)<chance/(.38+(fin-65)/400);
        const minute=offset+1+Math.floor(rng(s)*90*period);
        playerStats[scorer.id].shots++;playerStats[scorer.id].onTarget+=+target;onTarget[side]+=+target;xg[side]+=chance;
        const assisted=goal&&!setPiece&&rng(s)<.78;
        if(goal){goals[side]++;playerStats[scorer.id].goals++;if(assisted)playerStats[passer.id].assists++;
          const finish=assisted && (delivered ? FINAL_BALLS[finalBall].finish : finalBall==='balanced' && patternPass(pattern,location(passer),shotPosition) && ATTACK_PATTERNS[pattern].finish);
          events.push({minute,club:cid,player:scorer.id,kind:'goal',name:scorer.name,assist:assisted?passer.id:null,assistName:assisted?passer.name:'',text:finish || (setPiece?'프리킥 직접 슈팅':longRange?'중거리 감아차기':ins?.dribbling==='takeOn'?'돌파 후 마무리':cross==='high'?'높은 크로스에 이은 마무리':cross==='low'?'낮은 크로스를 받아 슈팅':ins?.shooting==='patient'?'박스 안 기회를 기다린 마무리':'패스 연결 후 슈팅')});
        }
        lastAction={club:cid,player:scorer.id,receiver:null,type:goal?'goal':'shot'};
      }
    });
    const possession=Math.round(clamp(50+(hs.control-as.control)*.7,28,72));
    if(!lastAction){const cid=rng(s)<possession/100?h:a, pool=s.clubs[cid].lineup.map(id=>player(s,id));
      const p=weightedPlayer(s,pool,p=>p.pos==='GK'?5:detail(p).attributes.passing);
      const pattern=teamPlan(s,cid).attackPattern;
      const receiver=weightedPlayer(s,pool.filter(q=>q!==p),q=>(q.pos==='GK'?5:detail(q).attributes.positioning)*(patternPass(pattern,positions.get(p.id),positions.get(q.id))?2:1));
      lastAction={club:cid,player:p.id,receiver:receiver.id,type:instruction(p)?.dribbling==='takeOn'?'carry':'pass'};
    }
    events.sort((x,y)=>x.minute-y.minute);
    return {h,a,hg:goals[0],ag:goals[1],events,homeXg:round(xg[0]),awayXg:round(xg[1]),possession,shots,onTarget,playerStats,lastAction,week:s.week,season:s.season};
  }
  function applyMatch(s, m, squads) {
    for(const [id,record] of Object.entries(m.playerStats||{})) {
      const p=player(s,id); if(!p||!record.minutes)continue;
      recordClubAppearance(s, m, p, record);
      const stats=p.leagueStats ||= emptyLeagueStats(); stats.matches++;
      const minutesBefore=stats.minutes;
      for(const key of ['starts','minutes','goals','assists','shots','onTarget'])stats[key]+=record[key]||0;
      const club=s.clubs[p.club], callUp=p.reserveCallUp;
      if (p.academyOrigin?.club===p.club) p.academyOrigin.minutes+=record.minutes;
      const signing=p.fourthRecruitments?.at(-1);
      if (signing?.club===p.club && signing.end===undefined) signing.minutes+=record.minutes;
      if (p.age<=23 && club?.development) club.development.under23Minutes+=record.minutes;
      if (callUp && p.club===callUp.parent && s.season<=callUp.season+1) {
        const source=s.clubs[callUp.reserve]?.development;
        if (source) {
          if (!callUp.minutes && !callUp.legacy && !p.reserveDebuts?.includes(p.club)) {
            (p.reserveDebuts ||= []).push(p.club);
            source.debuts++;
          }
          source.firstTeamMinutes+=record.minutes;
        }
        callUp.minutes+=record.minutes;
      }
      if (p.age<=23 && Math.floor(stats.minutes/360)>Math.floor(minutesBefore/360)) {
        const before=ovr(p);
        if (before<p.potential) {
          develop(p,p.pos==='GK'||p.pos==='DF'?'def':p.pos==='MF'?'tech':'atk',1);
          if (club?.development) club.development.growth+=Math.max(0,ovr(p)-before);
        }
      }
      if(p.pos==='GK'&&(p.club===m.h?m.ag:m.hg)===0&&record.minutes>=60)stats.cleanSheets++;
    }
    m.events.filter(e => e.kind === 'goal').forEach(e => { player(s, e.player).goals++; });
    [[m.h, m.hg, m.ag], [m.a, m.ag, m.hg]].forEach(([cid, gf, ga]) => {
      const c = s.clubs[cid], won = gf > ga, draw = gf === ga;
      c.played++; c.gf += gf; c.ga += ga; c.pts += won ? 3 : draw ? 1 : 0;
      c.wins += +won; c.draws += +draw; c.losses += +(!won && !draw);
      c.form.push(won ? 'W' : draw ? 'D' : 'L'); c.form = c.form.slice(-5);
      const participants = m.playerStats ? Object.keys(m.playerStats).filter(id=>m.playerStats[id].minutes>0).map(Number) : cid === 0 && s.pending ? [...new Set([...s.pending.startLineup, ...c.lineup])] : c.lineup;
      const matchLoad = 17 + (2 * c.tactics.press + c.tactics.tempo) / 3;
      squads[cid].forEach(p => {
        const played = participants.includes(p.id);
        p.banned = Math.max(0, p.banned - 1);
        if (played) {
          p.injury = Math.max(0, p.injury - 1);
          const minutes = m.playerStats?.[p.id]?.minutes ?? 90;
          p.fitness = clamp(p.fitness + 10 - (matchLoad + Math.floor(rng(s) * 4)) * minutes / 90 - ageWear(p), 35, 100);
        } else recoverPlayer(p);
        p.morale = clamp(p.morale + (won ? 3 : draw ? 0 : -3) + (p.promised === 'key' && !played ? -5 : played ? 1 : 0), 20, 100);
        if (played) {
          p.appearances++;
          if (rng(s) < .09) { p.yellows++; if (p.yellows % 3 === 0) p.banned = 1; }
          if (rng(s) < (.012 + (p.fitness < 65 ? .035 : 0)) * (1 + ageWear(p) * .35)) {
            p.injury = injuryDuration(s, p, 2 + Math.floor(rng(s) * 4));
            p.fitness = Math.min(p.fitness,65);
            if (cid === 0) s.news.unshift({ title: '의무팀 보고', text: `${p.name} 부상 · ${p.injury}주 결장 예상`, type: 'club', week: s.week });
          }
        }
      });
    });
  }
  function startMatch(s) {
    captureMarketOpening(s);
    if (s.pending) return s.pending.half;
    if (s.week >= s.totalWeeks) return null;
    fixLineups(s);
    const fixture = nextFixture(s);
    if (!fixture) return null;
    const [h, a] = fixture;
    s.pending = { minute:0, enteredAt:{}, half: { h,a,hg:0,ag:0,events:[],homeXg:0,awayXg:0,possession:50,shots:[0,0],onTarget:[0,0],playerStats:{},week:s.week,season:s.season }, startLineup: s.clubs[0].lineup.slice(), removed: [], substitutions: 0 };
    return s.pending.half;
  }
  function advanceMinute(s) {
    if (!s.pending || s.pending.minute >= 90) return null;
    s.pending.minute ??= 45;
    const m = s.pending.half, elapsed = s.pending.minute;
    if (elapsed === 60 || elapsed === 75) for (const cid of [m.h, m.a]) {
      if (cid !== 0 || s.pending.auto) {
        const used = cid === 0 ? s.pending.removed : (s.pending.aiRemoved ||= []);
        autoSubstitutions(s, cid, elapsed, cid === m.h ? m.hg - m.ag : m.ag - m.hg, used, elapsed === 60 ? 3 : 5);
      }
    }
    const part = simulate(s,m.h,m.a,1/90,elapsed,false,[m.hg,m.ag]);
    m.hg += part.hg; m.ag += part.ag; m.events.push(...part.events);
    m.homeXg += part.homeXg; m.awayXg += part.awayXg;
    m.onTarget ||= [0,0]; m.playerStats ||= {};
    for(let i=0;i<2;i++){m.shots[i]+=part.shots[i];m.onTarget[i]+=part.onTarget[i];}
    for(const [id,stats] of Object.entries(part.playerStats)) {
      m.playerStats[id] ||= {minutes:0,starts:0,goals:0,assists:0,shots:0,onTarget:0};
      for(const key of Object.keys(stats))m.playerStats[id][key]+=stats[key];
    }
    m.lastAction=part.lastAction;
    m.possession = Math.round((m.possession*elapsed+part.possession)/(elapsed+1));
    s.pending.minute++;
    if (s.pending.minute===90) { m.homeXg=round(m.homeXg); m.awayXg=round(m.awayXg); }
    return m;
  }
  function setInstruction(s, slot, field, value) {
    if (!Number.isInteger(Number(slot)) || slot < 0 || slot > 10 || !Object.hasOwn(INSTRUCTIONS,field) || !Object.hasOwn(INSTRUCTIONS[field],value)) return false;
    if (!s.instructions) upgradeSave(s);
    s.instructions[slot][field] = value; return true;
  }
  const pivotSlot = slots => slots.includes('DM') ? slots.indexOf('DM') : slots.indexOf('CM');
  function patternAnchor(pattern, slots, slot) {
    const role = slots[slot], winger = role==='LW' || role==='RW', fullback = role==='LB' || role==='RB';
    const hasWingers = slots.includes('LW'), widePlayer = hasWingers ? winger : fullback;
    const insideRunner = hasWingers ? fullback : role==='CM' || role==='AM';
    const left = role==='LW' || role==='LB' || role==='CM' && slot===slots.indexOf('CM');
    const inside = left ? 30 : 70, outside = left ? 10 : 90;
    switch (pattern) {
      case 'halfSpace':
        if (hasWingers ? winger : insideRunner) return [77,inside];
        break;
      case 'underlap':
        if (widePlayer) return [62,outside];
        if (insideRunner) return [77,inside];
        break;
      case 'switchPlay':
        if (widePlayer) return [hasWingers ? 70 : 59,outside];
        break;
      case 'cutback':
        if (widePlayer) return [92,outside];
        if (role==='CM' || role==='AM') return [70,left ? 41 : 59];
        break;
      case 'falseNine':
        if (slot===slots.indexOf('ST')) return [59,50];
        if (winger || role==='ST') return [88,role==='ST' ? 54 : inside];
        break;
      case 'deepPivot':
        if (slot===pivotSlot(slots)) return [34,50];
        if (role==='CB' && (slot===slots.indexOf('CB') || slot===slots.lastIndexOf('CB'))) return [23,slot===slots.indexOf('CB') ? 28 : 72];
        break;
    }
  }
  function finishingAnchor(delivery, pattern, slots, slot) {
    const role=slots[slot], winger=role==='LW' || role==='RW', fullback=role==='LB' || role==='RB';
    const left=role==='LW' || role==='LB' || role==='CM' && slot===slots.indexOf('CM');
    const wide=left ? 10 : 90, inside=left ? 36 : 64;
    const firstStriker=slots.indexOf('ST'), paired=firstStriker!==slots.lastIndexOf('ST');
    const runner=pattern==='falseNine' ? winger || role==='ST' && slot!==firstStriker : role==='ST';
    const runLane=winger ? inside : !paired ? 50 : slot===firstStriker ? 41 : 59;
    switch (delivery) {
      case 'cutback':
        if ((pattern==='halfSpace' || !slots.includes('LW')) ? fullback : winger) return [93,wide];
        if (role==='CM' || role==='AM') return [72,left ? 42 : 58];
        break;
      case 'earlyCross':
        if (fullback) return [62,wide];
        if (runner) return [86,runLane];
        break;
      case 'throughBall':
        if (runner) return [90,runLane];
        break;
      case 'lateRun':
        if ((role==='CM' || role==='AM') && !(pattern==='deepPivot' && slot===pivotSlot(slots) && slots.includes('AM'))) return [80,left ? 40 : 60];
        break;
    }
  }
  function tacticalPosition(s, cid, slot, phase='attack') {
    const slots=SLOTS[s.clubs[cid].tactics.formation], pos=slots[slot];
    const n=slots.slice(0,slot).filter(x=>x===pos).length, count=slots.filter(x=>x===pos).length;
    let x=({GK:7,CB:25,LB:29,RB:29,DM:40,CM:50,AM:64,LW:70,RW:70,ST:80})[pos];
    let y=['LB','LW'].includes(pos)?15:['RB','RW'].includes(pos)?85:50+(n-(count-1)/2)*20;
    const ins=slotInstruction(s,cid,slot);
    const plan=teamPlan(s,cid);
    if(phase!=='defend') {
      if(ins?.movement==='invert'){y=50+(y-50)*.3;x+=9;}
      if(ins?.movement==='overlap'){y=y<50?7:93;x+=12;}
      if(ins?.movement==='channel'){y=y<50?32:68;x+=10;}
      x+=ins?.runs==='forward'?12:ins?.runs==='hold'?-6:0;
      const pattern=plan.attackPattern ?? 'balanced';
      const anchor=pattern!=='balanced' && patternAnchor(pattern,slots,slot);
      if (anchor) {
        // The team run shapes the lane; individual movement and explicit targets still matter.
        x += (anchor[0]-x)*.85;
        y += (anchor[1]-y)*.85;
      }
      if (phase==='finish' && plan.finalBall && plan.finalBall!=='balanced') {
        const target=finishingAnchor(plan.finalBall,pattern,slots,slot);
        if (target) {x+=(target[0]-x)*.9; y+=(target[1]-y)*.9;}
      }
    } else {
      x-=pos==='GK'?0:10;
      if(ins?.marking==='cover')x-=6;
      if(pos!=='GK' && plan.transition==='counterpress') x+=5;
      if(pos!=='GK' && plan.transition==='regroup') {x-=5; y=50+(y-50)*.9;}
    }
    y=50+(y-50)*(1+(s.clubs[cid].tactics.width-1)*.2);
    x+=s.clubs[cid].tactics.line*3;
    const targetPhase=phase==='finish'?'attack':phase;
    return {x:clamp(ins?.[targetPhase+'X']??x,5,95),y:clamp(ins?.[targetPhase+'Y']??y,5,95)};
  }
  function matchPositions(s, clock = s.pending?.minute || 0) {
    if (!s.pending) return [];
    const home=s.pending.half.h, possession=s.pending.half.lastAction?.club??home;
    return [home,s.pending.half.a].flatMap(cid => s.clubs[cid].lineup.map((id,i)=>{
      const phase=cid===possession?'attack':'defend', position=tacticalPosition(s,cid,i,phase);
      const activity=i===0?1:3, x=clamp(position.x+Math.sin(clock*.7+i)*activity,4,96),y=clamp(position.y+Math.sin(clock*1.2+i)*activity,5,95);
      return {id,cid,slot:i,x:cid===home?x:100-x,y:cid===home?y:100-y};
    }));
  }
  function substitute(s, out, incoming) {
    if (!s.pending || s.pending.substitutions >= 5) return { ok: false, message: '교체는 최대 5명까지 가능합니다.' };
    const p = player(s, incoming), slot = s.clubs[0].lineup.indexOf(Number(out));
    if (slot < 0 || !p || p.club !== 0 || !available(p) || s.clubs[0].lineup.includes(p.id) || s.pending.removed.includes(p.id)) return { ok: false, message: '교체 선수를 확인하세요. 교체된 선수는 재투입할 수 없습니다.' };
    s.pending.enteredAt ||= {}; s.pending.enteredAt[p.id]=s.pending.minute??45;
    s.clubs[0].lineup[slot] = p.id; s.pending.removed.push(Number(out)); s.pending.substitutions++;
    return { ok: true, message: `${player(s, out).name} OUT → ${p.name} IN` };
  }
  function autoSubstitutions(s, cid, minute, lead, used, limit, squad = roster(s, cid)) {
    const club = s.clubs[cid], slots = SLOTS[club.tactics.formation], bench = squad.filter(available), newcomers = new Set();
    while (used.length < limit) {
      let best = null;
      for (let i = 1; i < club.lineup.length; i++) {
        const out = player(s, club.lineup[i]);
        if (used.includes(out.id) || newcomers.has(out.id) || s.pending?.enteredAt?.[out.id]) continue;
        for (const incoming of bench) {
          if (club.lineup.includes(incoming.id) || used.includes(incoming.id) || suitability(incoming, slots[i]) < .85) continue;
          const tactical = lead < 0 && ['ST','LW','RW','AM','CM'].includes(slots[i]) ? (incoming.atk - out.atk) * .25 + 1.5 : lead > 0 && ['CB','LB','RB','DM','CM'].includes(slots[i]) ? (incoming.def - out.def) * .25 + 1 : 0;
          const tired = out.fitness - minute * (club.tactics.press + 1) * .055 * (1.5 - detail(out).attributes.stamina / 100);
          const gain = lineupScore(incoming, slots[i]) - lineupScore(out, slots[i]) + Math.max(0, 80 - tired) * .3 + tactical;
          if (gain > 1 && (!best || gain > best.gain)) best = { i, out, incoming, gain };
        }
      }
      if (!best) break;
      club.lineup[best.i] = best.incoming.id; used.push(best.out.id); newcomers.add(best.incoming.id);
      if (s.pending && [s.pending.half.h, s.pending.half.a].includes(cid)) {
        s.pending.enteredAt ||= {}; s.pending.enteredAt[best.incoming.id] = minute;
        if (cid === 0) s.pending.substitutions++;
      }
    }
  }
  function simulateManaged(s, h, a, squads, neutral = false) {
    const m = simulate(s, h, a, 2 / 3, 0, neutral), used = [[], []];
    autoSubstitutions(s, h, 60, m.hg - m.ag, used[0], 3, squads[h]);
    autoSubstitutions(s, a, 60, m.ag - m.hg, used[1], 3, squads[a]);
    const end = simulate(s, h, a, 1 / 3, 60, neutral, [m.hg,m.ag]);
    m.hg += end.hg; m.ag += end.ag; m.events.push(...end.events);
    m.homeXg = round(m.homeXg + end.homeXg); m.awayXg = round(m.awayXg + end.awayXg);
    m.possession = Math.round((m.possession * 2 + end.possession) / 3);
    for (let i = 0; i < 2; i++) { m.shots[i] += end.shots[i]; m.onTarget[i] += end.onTarget[i]; }
    for (const [id, stats] of Object.entries(end.playerStats)) {
      m.playerStats[id] ||= { minutes:0, starts:0, goals:0, assists:0, shots:0, onTarget:0 };
      for (const key of Object.keys(stats)) m.playerStats[id][key] += stats[key];
    }
    m.lastAction = end.lastAction;
    return m;
  }
  function transact(s, amount, label) {
    s.budget = round(s.budget + amount);
    s.ledger.unshift({ amount: round(amount), label, season: s.season, week: s.week });
    s.ledger = s.ledger.slice(0, 150);
  }
  function train(s) {
    const focus = { attacking: 'atk', defending: 'def', technique: 'tech', fitness: 'pace' }[s.training];
    s.players.forEach(p => {
      if (p.club < 0 || p.injury) return;
      const own = p.club === 0;
      const facilities = clubFacilities(s, p.club), level = facilities.training, intensity = own ? s.intensity : 1;
      const coach = own ? s.staff.coach : clamp(Math.round(((s.coaches?.[s.clubs[p.club].coachId - 1]?.ability ?? 65) - 50) / 6), 1, 5);
      p.fitness = clamp(p.fitness + (facilities.recovery || 0), 35, 100);
      if (own) {
        if (s.training === 'rest') { p.fitness = clamp(p.fitness + 10-ageWear(p), 0, 100); p.morale = clamp(p.morale + 2, 0, 100); return; }
      }
      p.fitness = clamp(p.fitness - intensity * 2 + (own && s.training === 'fitness' ? 4 : 0), 35, 100);
      // Growth slows near the ceiling and at elite levels, so high potential is not a guaranteed outcome.
      const rating = ovr(p), headroom = Math.min(1, (p.potential - rating) / 8);
      const ageFactor = p.age <= 21 ? 1.25 : p.age <= 23 ? 1 : p.age <= 29 ? .7 : p.age <= 31 ? .2 : p.age <= 34 ? .08 : 0;
      const eliteFactor = rating >= 90 ? .15 : rating >= 85 ? .3 : rating >= 80 ? .6 : 1;
      const ratingFactor = p.age <= 23 ? (1 + eliteFactor) / 2 : eliteFactor;
      const chance = (.04 + coach * .012 + level * .015 + intensity * .025) * ageFactor * ratingFactor * headroom;
      if (rating < p.potential && rng(s) < chance) {
        const stat = own && focus || ['atk', 'def', 'tech', 'pace'][Math.floor(rng(s) * 4)];
        develop(p, stat, 1);
        const development=s.clubs[p.club].development;
        if (development && p.age<=23) development.growth+=Math.max(0,ovr(p)-rating);
      }
      if (own && s.intensity === 2 && rng(s) < .012 * (1 - (s.facilities.recovery || 0) * .1) * (1 + ageWear(p)*.35)) {
        p.injury = injuryDuration(s,p,2); p.fitness = Math.min(p.fitness,65);
      }
    });
  }
  function develop(p, stat, amount) {
    const before = p[stat], attributes = { ...detail(p).attributes };
    p[stat] = clamp(before + amount, 40, MAX_OVR);
    const keys = DETAIL_GROUPS[stat], gain = p[stat] - before;
    if (!gain) return;
    developAttributes(p, keys, gain);
    // OVR comes from the attributes, so the potential cap is checked after they move; growth past it is undone.
    if (amount > 0 && ovr(p) > p.potential) { p[stat] = before; p.attributes = attributes; }
  }
  function developAttributes(p, keys, gain) {
    const changes = Object.fromEntries(keys.map(k => [k,gain]));
    if (gain > 0) {
      const profile = playerProfile(p), mean = keys.reduce((sum,k) => sum + p.attributes[k],0) / keys.length;
      const ranked = [...keys].sort((a,b) => ((profile[b] || 0) - (p.attributes[b]-mean)*.5) - ((profile[a] || 0) - (p.attributes[a]-mean)*.5));
      const high = ranked.find(k => p.attributes[k] - mean < 18 && p.attributes[k] + gain < MAX_OVR);
      const low = [...ranked].reverse().find(k => k !== high && p.attributes[k] - mean > -18 && p.attributes[k] + gain > 1);
      if (high && low) { changes[high]++; changes[low]--; }
    }
    keys.forEach(k => { p.attributes[k] = clamp(p.attributes[k] + changes[k], 1, MAX_OVR); });
  }
  function expandWorld(s) {
    if(s.clubs.length>=CLUBS.length&&s.leagues.length===LEAGUES.length)return;
    const chosen=CLUBS.findIndex(c=>c[0]===s.clubs[0].name),fresh=newGame(s.seed,chosen);
    const sources=new Set(s.leagues.map(l=>l.source));
    for(const league of fresh.leagues)if(!sources.has(league.source)){s.leagues.push({...league});sources.add(league.source);}
    const leagueBySource=new Map(s.leagues.map((l,i)=>[l.source,i]));
    for(const [source,li] of leagueBySource) {
      const target=LEAGUES[source],league=s.leagues[li];
      if(!target||target.teams.length<s.clubs.filter(c=>c.league===li).length)continue;
  league.name=target.name;league.teams=target.teams.slice();league.groupSizes=target.groupSizes;league.rounds=target.rounds;league.calendarSpan=target.calendarSpan;league.calendarStart=target.calendarStart;
    }
    const known=new Set(s.clubs.map(c=>`${c.origin}:${c.name}`));
    const squads=clubRosters(fresh);
    let nextId=nextPlayerId(s);
    for(const club of fresh.clubs) {
      if(known.has(`${club.origin}:${club.name}`))continue;
      const originalId=club.id,ids=new Map();
      club.id=s.clubs.length;club.league=leagueBySource.get(club.origin);
      // Personnel IDs belong to the temporary game's registries, never the destination save.
      for(const key of ['directorId','directorActivity','directorPoorSeasons','directorMidtableSeasons','directorGoldenGeneration'])delete club[key];
      delete club.reserveParentId;
      if(s.coachCareerVersion===1){const coach={...fresh.coaches[club.coachId-1],id:s.coaches.length+1,career:[{club:club.id,from:s.season,played:0,points:0,bestRank:null}]};s.coaches.push(coach);club.coachId=coach.id;club.coachSince=s.season;}
      for(const p of squads[originalId]){ids.set(p.id,nextId);p.id=nextId++;p.club=club.id;p.signedTier=s.leagues[club.league].tier;p.joinedClub=club.id;p.joinedAt=marketTick(s);p.contract=s.season+2;s.players.push(p);}
      club.lineup=club.lineup.map(id=>ids.get(id));s.clubs.push(club);
    }
    // Older careers can retain promoted clubs that differ from the current league roster.
    s.leagues.forEach((league, i) => {
      const names = s.clubs.filter(c => c.league === i).map(c => c.name);
      if (league.teams.length !== names.length || league.teams.some(name => !names.includes(name))) league.teams = names;
    });
    indexes.delete(s);
    restoreReserveLinks(s);
    if(s.directorVersion===1)initializeDirectors(s);
  }
  function capPotential(p) {
    if (ovr(p) <= p.potential) return;
    const main = p.pos === 'GK' || p.pos === 'DF' ? 'def' : p.pos === 'MF' ? 'tech' : 'atk';
    for (const stat of [main, 'atk', 'def', 'tech', 'pace']) {
      while (ovr(p) > p.potential && p[stat] > 40) develop(p,stat,-1);
    }
  }
  // Age is the age at the start of the new season. More runway gives young players a faster early curve.
  function youthSeasonGain(p) {
    const room = p.potential - ovr(p);
    if (p.age <= 21 && room >= 18) return 3;
    if (p.age <= 23 && room >= 10) return 2;
    return room >= 3 ? 1 : 0;
  }
  function advanceAcademyPlayer(s, p) {
    const gain = youthSeasonGain(p);
    for (const stat of ['atk','def','tech','pace']) {
      if (ovr(p) < p.potential) develop(p,stat,gain || 1);
    }
    p.contract = Math.max(p.contract,s.season+1);
  }
  function agePlayer(p) {
    const loss = agingLoss(p), physical = detail(p).attributes;
    const before = Object.fromEntries(['acceleration','stamina','strength','reflexes'].map(k => [k,physical[k]]));
    // The season bonus stops a few points short of the ceiling; weekly training covers the last steps.
    const growth = p.age <= 24 ? youthSeasonGain(p) : 0;
    for (const stat of ['atk','def','tech','pace']) develop(p,stat,growth-loss[stat]);
    if (loss.physical) for (const key of Object.keys(before)) physical[key] = clamp(before[key]-loss.physical,1,MAX_OVR);
  }
  function aiTransfers(s) { withMarketMemo(() => aiTransferPass(s)); }
  function refreshSaleLists(s,squads) {
    const window = s.season+'-'+transferWindow(s,s.week);
    if(s.saleListWindow===window)return;
    s.saleListWindow=window;
    for(const club of s.clubs.slice(1)) {
      const squad=squads[club.id], starters=new Set(club.lineup);
      if(!squad.length)continue;
      const salaries=squad.map(wage).sort((a,b)=>b-a);
      const expensive=salaries[Math.ceil(salaries.length*.4)-1];
      const medianWage=salaries[Math.ceil(salaries.length*.5)-1];
      const surplus=new Set(), peersByPosition=new Map();
      for(const p of squad) {
        if(p.loan)continue;
        const pos=detail(p).position;
        if(!peersByPosition.has(pos))peersByPosition.set(pos,[]);
        peersByPosition.get(pos).push(p);
      }
      for(const [pos,peers] of peersByPosition) {
        const slots=SLOTS[club.tactics.formation].filter(v=>v===pos).length;
        if(!slots || peers.length<Math.max(3,slots+1))continue;
        peers.sort((a,b)=>ovr(b)-ovr(a)||a.id-b.id);
        const starterLevel=ovr(peers[slots-1]);
        const ready=peers.filter(q=>ovr(q)>=starterLevel-3);
        if(ready.length>=Math.max(3,slots+1))surplus.add(ready.at(-1).id);
      }
      for(const p of squad) {
        if(p.loan)continue;
        const last=p.lastMarketMinutes?.season===s.season-1?p.lastMarketMinutes:p.history?.find(h=>h.season===s.season-1);
        const lowMinutes=Number.isFinite(last?.minutes)&&last.minutes<900&&wage(p)>=expensive;
        const expiring=p.contract<=s.season+1&&!starters.has(p.id)&&(p.age>=30||wage(p)>=medianWage);
        if((lowMinutes||expiring||surplus.has(p.id)) && canRelease(s,p.id,squad))p.transferListed=true;
      }
    }
  }
  function demandBoard(s,squads,weights,slots) {
    const requests=[], supply=new Map(), foreign=new Map(), minimumPrice=new Map();
    function add(index,key,entry) {
      if(!index.has(key))index.set(key,new Map());
      const bands=index.get(key), band=Math.floor(entry.rating/5);
      if(!bands.has(band))bands.set(band,[]);
      bands.get(band).push(entry);
    }
    for(const club of s.clubs.slice(1)) {
      const league=s.leagues[club.league], squad=squads[club.id];
      const capacity=clubMarketCapacity(s,club), needs=lineupNeeds(club,squad);
      const funds=auctionAvailable(s,club.id);
      const policy=directorPolicy(s,club);
      for(const [pos,need] of Object.entries(needs)) {
        const older=squad.some(p=>club.lineup.includes(p.id)&&detail(p).position===pos&&p.age>=32);
        const urgency=need.short?3:older?2:need.floor<=capacity.level-5?1:0;
        if(!urgency||funds<=0)continue;
        requests.push({club,pos,urgency,maxFee:funds,maxWage:capacity.wage,maxOvr:capacity.rating,
          minOvr:Math.max(1,need.short?capacity.level-18:need.floor-(older?4:0)),maxAge:Math.min(policy.maxAge,older&&!need.short?29:34),
          priority:urgency*(1+Math.log2(1+Math.max(0,weights[club.id]))),last:club.lastMarketReview||0});
      }
      for(const p of squad) {
        if(p.loan||p.retired||transferLocked(s,p.id))continue;
        const rating=ovr(p),domestic=p.transferListed||(league.tier>1&&p.age<=30),elite=rating>=85;
        if(!domestic&&!elite)continue;
        if(!canRelease(s,p.id,squad))continue;
        const pos=detail(p).position,entry={p,rating,flag:league.flag,salary:wage(p),level:capacity.level};
        add(supply,league.flag+':'+pos,entry);
        if(elite)add(foreign,pos,entry);
      }
    }
    // Rotate equally urgent queues so an unfunded shortlist cannot take every market pass.
    requests.sort((a,b)=>b.urgency-a.urgency||a.last-b.last||b.priority-a.priority||a.club.id-b.club.id);
    const queue=[],picked=new Set();
    for(const request of requests) {
      if(picked.has(request.club.id))continue;
      picked.add(request.club.id);queue.push(request);
      if(queue.length>=Math.ceil(slots*.75))break;
    }
    function search(request) {
      const {club,pos,minOvr,maxOvr,maxAge,maxFee,maxWage}=request, flag=s.leagues[club.league].flag;
      const cap=clubMarketCapacity(s,club), team=squads[club.id], shortlist=[];
      const bands=[supply.get(flag+':'+pos),foreign.get(pos)];
      for(let source=0;source<bands.length;source++) {
        if(!bands[source])continue;
        for(let band=Math.floor(maxOvr/5);band>=Math.floor(minOvr/5);band--) {
          for(const entry of bands[source].get(band)||[]) {
            const {p,rating}=entry;
            if((source===1&&(entry.flag===flag||entry.level>=cap.level+cap.financialAppeal))||
               p.club===club.id||rating>maxOvr||rating<minOvr||p.age>maxAge||entry.salary>maxWage)continue;
            const existing=auctionOf(s,p.id);
            if(existing&&(existing.bids.some(b=>b.club===club.id)||existing.bids.filter(b=>b.club>0).length>=6))continue;
            if(!minimumPrice.has(p.id))minimumPrice.set(p.id,auctionReserve(s,p));
            const fee=minimumPrice.get(p.id);
            if(fee*.8>maxFee)continue;
            const rank=clubFit(club,p)+(p.transferListed?3:0)-fee/Math.max(1,maxFee)*4;
            if(shortlist.length===3 && rank<=shortlist[2].rank)continue;
            const out=marketOutgoing(s,club,team,p), after=out?team.filter(q=>q!==out):team;
            observeMarket(s,1,club.id,p.id);
            if(!transferTerms(s,p,club,Math.min(fee,maxFee),after,p.id,out).ok)continue;
            shortlist.push({p,rank});
            shortlist.sort((a,b)=>b.rank-a.rank||a.p.id-b.p.id);
            if(shortlist.length>3)shortlist.pop();
          }
        }
      }
      for(const {p} of shortlist) {
        const result=startTransferAuction(s,p.id,club.id,squads);
        if(result.ok&&result.auction.bids.some(b=>b.club===club.id&&!b.withdrawn))break;
      }
      club.lastMarketReview=s.auctionTick;
    }
    return {queue,search};
  }
  function aiTransferPass(s) {
    if(marketMemo)marketMemo.countBlocks=true;
    processTransferAuctions(s);
    const buyers = new Set();
    s.auctionTick=(s.auctionTick||0)+1;
    const squads = windowOpen(s)&&!(s.week===s.totalWeeks&&(s.summerWeek||0)>=3) ? clubRosters(s) : null;
    // Squads keep s.players order (as roster() does); this pass moves players between clubs but never reorders s.players.
    if(squads)refreshSaleLists(s,squads);
    const order = squads ? new Map(s.players.map((p, i) => [p, i])) : null;
    // Buyers are drawn by spare cash, so clubs sitting on several seasons' budget shop more often. Sellers are mostly
    // same-country clubs at the buyer's level or below, plus two from anywhere.
    const weights = squads ? s.clubs.map(c => {
      if (!c.id) return 0;
      const cap=clubMarketFinances(s,c), cashWeight=Math.min(4,cap.budget/(cap.standardGrant+50));
      const weight=SURPLUS_WEIGHT[s.leagues[c.league].tier]||0;
      const reinvest=Math.min(3,cap.saleBalance/Math.max(100,cap.standardGrant*5));
      return (1+cashWeight+Math.min(4,cap.marketSurplus/500)*weight+reinvest)*goal(c).buy*directorPolicy(s,c).buy;
    }) : [];
    const totalWeight = weights.reduce((n, w) => n + w, 0), byFlag = new Map();
    if (squads) for (const c of s.clubs.slice(1)) { const flag = s.leagues[c.league].flag; if (!byFlag.has(flag)) byFlag.set(flag, []); byFlag.get(flag).push(c.id); }
    const eliteSources = squads ? [...new Set(s.players.filter(p => p.club > 0 && !p.loan && ovr(p) >= 85).map(p => p.club))] : [];
    const saleList=squads?s.players.filter(p=>p.club>0&&p.transferListed&&!p.loan)
      .sort((a,b)=>ovr(b)-ovr(a)||a.id-b.id):[];
    const domesticListings=new Map();
    for(const p of saleList) {
      const flag=s.leagues[s.clubs[p.club].league].flag;
      if(!domesticListings.has(flag))domesticListings.set(flag,[]);
      domesticListings.get(flag).push(p);
    }
    const listedElite=saleList.filter(p=>ovr(p)>=leagueMarketLevel(s,s.clubs[p.club].league));
    const domesticProspects = new Map();
    if (squads) for (const p of s.players) {
      if (p.club<=0 || p.loan || p.age>30) continue;
      const league=s.leagues[s.clubs[p.club].league];
      if (league.tier===1) continue;
      const key=league.flag+':'+detail(p).position;
      if (!domesticProspects.has(key)) domesticProspects.set(key,[]);
      domesticProspects.get(key).push({player:p,rating:ovr(p)});
    }
    for (const pool of domesticProspects.values()) pool.sort((a,b)=>b.rating-a.rating||a.player.age-b.player.age);
    const pickBuyer = () => { let r = rng(s) * totalWeight; for (let id = 1; id < weights.length; id++) { r -= weights[id]; if (r < 0) return id; } return weights.length - 1; };
    const marketSlots=Math.ceil(s.clubs.length/8);
    const board=squads?demandBoard(s,squads,weights,marketSlots):null;
    if (squads) for (let i = 0; i < marketSlots; i++) {
      if(i<board.queue.length) {
        const need=board.queue[i];buyers.add(need.club.id);board.search(need);continue;
      }
      const buyer = pickBuyer(), squad = squads[buyer];
      if(directorOf(s,s.clubs[buyer]))directorActivity(s,s.clubs[buyer]).attempts++;
      if (buyers.has(buyer)) continue;
      let deal = null;
      const club = s.clubs[buyer], tier = s.leagues[club.league].tier;
      const needs=lineupNeeds(club,squad), capacity=clubMarketCapacity(s,club);
      const searchLevel=capacity.level+capacity.financialAppeal;
      const elite=eliteSources.filter(id=>leagueMarketLevel(s,s.clubs[id].league)<searchLevel);
      const local = byFlag.get(s.leagues[club.league].flag).filter(id => id !== buyer && leagueMarketLevel(s,s.clubs[id].league)<=searchLevel);
      const priorities=Object.entries(needs).sort(([,a],[,b])=>b.short-a.short || Number(b.successor)-Number(a.successor) || a.floor-b.floor);
      const domesticSellers=[];
      if (tier<4) for (const [position,need] of priorities.slice(0,2)) {
        const pool=domesticProspects.get(s.leagues[club.league].flag+':'+position)||[];
        const target=pool.find(({player:q,rating})=>s.leagues[s.clubs[q.club].league].tier>tier && rating<=capacity.rating &&
          (!need.successor || need.short || q.age<=25) && wage(q)<=capacity.wage && value(q)<=capacity.budget &&
          !transferLocked(s,q.id) && canRelease(s,q.id,squads[q.club]));
        if (target) {
          domesticSellers.push(target.player.club);
          countDomesticSearch(directorActivity(s,club),'shortlisted');
        }
      }
      const withinBudget=p=>p.club!==buyer&&ovr(p)<=capacity.rating&&wage(p)<=capacity.wage&&value(p)<=capacity.budget;
      const homeFlag=s.leagues[club.league].flag;
      const firstListed=(pool,foreign)=>{
        const picks=[];
        for(const p of pool) {
          if(foreign && (s.leagues[s.clubs[p.club].league].flag===homeFlag||leagueMarketLevel(s,s.clubs[p.club].league)>=searchLevel))continue;
          if(withinBudget(p))picks.push(p);
          if(picks.length===3)break;
        }
        return picks;
      };
      const domesticListed=firstListed(domesticListings.get(homeFlag)||[],false);
      const foreignListed=firstListed(listedElite,true);
      const listedSources=[...domesticListed,...foreignListed].map(p=>p.club);
      const sellers = [...new Set([...listedSources,...domesticSellers,...club.scouting.filter(r => r.remaining === 0).map(r => player(s,r.player)?.club).filter(id => id > 0), ...Array.from({length:capacity.rating>=90&&elite.length ? (directorOf(s,club)?.investment==='winNow'?12:8) : 0}, () => elite[Math.floor(rng(s) * elite.length)]), ...Array.from({length:local.length ? 4 : 0}, () => local[Math.floor(rng(s) * local.length)]), ...Array.from({length:2}, () => 1 + Math.floor(rng(s) * (s.clubs.length - 1)))])];
      // Nothing moves until this buyer's best deal is chosen, so peer floors and core players hold for the whole scan.
      const fit = q => clubFit(club,q);
      const floors = new Map(), cores = new Map();
      const floor = pos => {
        if (!floors.has(pos)) { const peers = squad.filter(q => q.pos === pos); floors.set(pos, peers.length ? Math.min(...peers.map(fit)) : 45); }
        return floors.get(pos);
      };
      for (const seller of sellers) {
        if (buyer === seller) continue;
        const sellerSquad = squads[seller];
        for (const p of sellerSquad) {
          const need=needs[detail(p).position];
          if (transferLocked(s,p.id) || auctionOf(s,p.id) || p.age > (ovr(p) >= 85 ? 34 : 32) || !canRelease(s,p.id,sellerSquad) || (!need?.short && !(need?.successor && p.age<=25) && fit(p) <= floor(p.pos) + 2)) continue;
          const outgoing = marketOutgoing(s,club,squad,p);
          observeMarket(s,1,buyer,p.id);
          const fee = auctionReserve(s,p);
          const terms = transferTerms(s,p,s.clubs[buyer],round(fee*.8),squad.filter(q => q !== outgoing),null,outgoing);
          if (!terms.ok) continue;
          const score = terms.score + (p.age <= 27 ? 3 : 0) - fee / Math.max(1,terms.budget) * 4;
          if (!deal || score > deal.score) deal = {p,seller,outgoing,fee,terms,score};
        }
      }
      if (!deal) continue;
      const {p,seller,outgoing,terms} = deal;
      if (s.week < s.totalWeeks && p.age <= 23 && deal.fee >= 100 && !club.scouting.some(r => r.player === p.id) && terms.budget >= deal.fee + .5) {
        spendTransferBudget(s,buyer,.5);
        if (club.scouting.length >= 4) club.scouting.shift();
        club.scouting.push({player:p.id,remaining:2});
        continue;
      }
      startTransferAuction(s,p.id,buyer,squads);buyers.add(buyer);
    }
    if (windowOpen(s)) { aiPromoteReservePlayers(s); aiReserveRecruitment(s); aiReserveLoans(s); aiLoans(s); aiUpwardLoans(s); }
    aiContractMarket(s);
  }
  function aiPromoteReservePlayers(s) {
    const squads = clubRosters(s);
    const promoted = new Map();
    for (const t of s.transfers.filter(t => t.season === s.season && t.text.startsWith('[1군 승격]'))) promoted.set(t.from,(promoted.get(t.from)||0)+1);
    for (const reserve of s.clubs.slice(1)) {
      const parent = reserveParent(s,reserve);
      if (!parent || parent.id === 0 || (promoted.get(reserve.id)||0) >= directorPolicy(s,parent).academy) continue;
      const squad = squads[reserve.id], first = squads[parent.id];
      const investment=directorOf(s,parent)?.investment,weight=investment==='youth'?.65:investment==='winNow'?.25:.5,capacity=clubMarketCapacity(s,parent);
      const outlook=p=>clubFit(parent,p)+(p.age<=23?Math.max(0,p.potential-ovr(p))*weight:0);
      for (const p of squad.filter(p => p.age <= 23 && !p.loan && canRelease(s,p.id,squad)).sort((a,b) => outlook(b)-outlook(a))) {
        const weakest = first.filter(q => q.pos === p.pos && canRelease(s,q.id,first)).sort((a,b) => ovr(a)-ovr(b))[0];
        const peers=first.filter(q=>detail(q).position===detail(p).position).sort((a,b)=>clubFit(parent,b)-clubFit(parent,a)),slots=SLOTS[parent.tactics.formation].filter(pos=>pos===detail(p).position).length;
        const target=peers[Math.min(slots,peers.length-1)],floor=Math.max(40,Math.round(capacity.level-18));
        if (wage(p)>capacity.wage || first.reduce((n,q)=>n+wage(q),0)+wage(p)-(first.length>=25&&weakest?wage(weakest):0)>capacity.squadWage) continue;
        if (first.length >= 25 && (!weakest || ovr(p)<ovr(weakest)-4 || outlook(p)<=outlook(weakest)+1)) continue;
        if (first.length < 25 && (ovr(p)<floor || target&&(clubFit(parent,p)<clubFit(parent,target)-4||outlook(p)<=clubFit(parent,target)))) continue;
        const retained=first.length>=25?first.filter(q=>q!==weakest):first;
        if (signingRoom(s,parent,retained,wage(p))<0 && (retained===first || wage(p)>=wage(weakest))) continue;
        if (first.length >= 25) { movePlayer(s,weakest,-1); first.splice(first.indexOf(weakest),1); }
        movePlayer(s,p,parent.id); squad.splice(squad.indexOf(p),1); first.push(p);
        recordTransfer(s,p,{text:`[1군 승격] ${p.name}: ${reserve.name} → ${parent.name} · 내부 이동`,season:s.season,week:s.week,from:reserve.id,to:parent.id,fee:0,player:p.id});
        break;
      }
    }
  }
  function aiReserveRecruitment(s) {
    const squads = clubRosters(s), byFlag = new Map();
    for (const p of s.players) {
      if (p.age > 21 || p.loan || p.club === 0 || p.club < -1 || p.club > 0 && reserveName(s.clubs[p.club].name) || transferLocked(s,p.id)) continue;
      const source = s.clubs[p.club >= 0 ? p.club : p.joinedClub];
      const flag = source && s.leagues[source.league].flag;
      if (flag) { if (!byFlag.has(flag)) byFlag.set(flag,[]); byFlag.get(flag).push(p); }
    }
    for (const reserve of shuffle(s,s.clubs.slice(1).filter(c => reserveParent(s,c)))) {
      const parent = reserveParent(s,reserve);
      const squad = squads[reserve.id], pool = byFlag.get(s.leagues[reserve.league].flag) || [];
      if (squad.length >= 25 || squad.filter(p => p.age <= 21).length >= 12 || !pool.length || rng(s) >= .5) continue;
      const spendCap = reserveSigningLimit(s,reserve,parent);
      let best;
      for (let i = 0; i < 48; i++) {
        const p = pool[Math.floor(rng(s)*pool.length)], seller = p.club;
        if (seller > 0 && (auctionOf(s,p.id) || !canRelease(s,p.id,squads[seller]) || parent.id === seller)) continue;
        const fee = seller === -1 ? Math.max(1,Math.round(value(p)*.2)) : Math.max(1,Math.round(value(p)*contractPriceFactor(s,p)*retentionMultiplier(s,p)*directorBidFactor(s,reserve)));
        if (fee > spendCap) continue;
        const compensation = seller === -1 ? trainingCompensation(s,p,reserve.id) : null;
        const terms = transferTerms(s,p,reserve,fee+(compensation?.fee||0),squad);
        if (!terms.ok) continue;
        const score = terms.score - fee/Math.max(1,terms.budget)*5;
        if (!best || score > best.score) best = {p,seller,fee,compensation,terms,score};
      }
      if (!best) continue;
      const {p,seller,fee,compensation,terms} = best;
      if(seller>0){if(!(s.week===s.totalWeeks&&(s.summerWeek||0)>=3))startTransferAuction(s,p.id,reserve.id,squads);continue;}
      spendTransferBudget(s,reserve.id,fee+(compensation?.fee||0));
      if (seller > 0) { receiveTransferIncome(s,seller,fee,true); squads[seller].splice(squads[seller].indexOf(p),1); }
      if (compensation) { if (compensation.club) receiveTransferIncome(s,compensation.club,compensation.fee); else transact(s,compensation.fee,compensation.label+' 수입'); }
      movePlayer(s,p,reserve.id); p.salary=terms.salary; p.contract=Math.max(p.contract,s.season+2); squad.push(p);
      recordTransfer(s,p,{text:`[2군 영입] ${p.name}: ${seller < 0 ? '자유 계약' : s.clubs[seller].name} → ${reserve.name} · ${fee}억${compensation ? ` · ${compensation.label} ${compensation.fee}억 → ${s.clubs[compensation.club].name}` : ''}`,season:s.season,week:s.week,from:seller,to:reserve.id,fee,cost:round(fee+(compensation?.fee||0)),...(compensation?{compensation}:{}),player:p.id});
    }
  }
  function aiReserveLoans(s) {
    const squads = clubRosters(s);
    const reserves = s.clubs.slice(1).filter(c => reserveParent(s,c));
    for (const c of shuffle(s,reserves)) {
      const parent = reserveParent(s,c), squad = squads[c.id];
      if (parent.id === 0) continue;
      if (squad.length >= 25 || squad.filter(p => p.loan?.owner === parent.id).length >= 2 || rng(s) >= .45) continue;
      for (const p of squads[parent.id].filter(p => p.age <= 20 && p.youthProduct && !p.loan && !(p.reserveCallUp?.season===s.season && p.reserveCallUp.week===s.week) && !parent.lineup.includes(p.id) && !auctionOf(s,p.id) && canRelease(s,p.id,squads[parent.id])).sort((a,b)=>ovr(b)-ovr(a)||a.id-b.id)) {
        if (wage(p) > clubMarketFinances(s,c).wage) continue;
        const fee = Math.max(1,Math.ceil(value(p)*.1));
        if (fee > signingRoom(s,c,squad,wage(p))) continue;
        spendTransferBudget(s,c.id,fee); receiveTransferIncome(s,parent.id,fee);
        p.loan = {owner:parent.id,until:loanEnd(s)}; p.club=c.id; squad.push(p);
        squads[parent.id].splice(squads[parent.id].indexOf(p),1);
        recordTransfer(s,p,{text:`[2군 임대] ${p.name}: ${parent.name} → ${c.name} · ${fee}억`,season:s.season,week:s.week,from:parent.id,to:c.id,fee,player:p.id});
        break;
      }
    }
  }
  function canStartUpwardLoan(s,club,squad,p) {
    const formation=club.tactics.formation, slots=SLOTS[formation], position=detail(p).position;
    if(!slots.includes(position))return false;
    // Compare a fit squad before offering this player a minutes guarantee.
    const fitSquad=[...squad,p].map(q=>({...q,injury:0,banned:0,fitness:100}));
    const starters=autoLineup(s,club.id,formation,fitSquad);
    return starters.some((id,i)=>id===p.id && slots[i]===position);
  }
  function aiLoans(s) {
    const squads = clubRosters(s), clubs = s.clubs.slice(1).filter(c => !reserveName(c.name));
    const byFlag = new Map();
    for (const c of clubs) {
      const flag = s.leagues[c.league].flag;
      if (!byFlag.has(flag)) byFlag.set(flag,[]);
      byFlag.get(flag).push(c);
    }
    for (const lender of shuffle(s,clubs)) {
      if (rng(s) >= .012*(directorOf(s,lender)?.investment==='youth'?1.6:1)) continue;
      const squad = squads[lender.id];
      const p = squad.filter(p => p.age <= 23 && !p.loan && !auctionOf(s,p.id) && p.contract > loanEnd(s) && !lender.lineup.includes(p.id) && canRelease(s,p.id,squad)).sort((a,b) => ovr(b)-ovr(a))[0];
      if (!p) continue;
      const fee = Math.max(1,Math.ceil(value(p)*.2)), tier = s.leagues[lender.league].tier;
      const candidates=shuffle(s,byFlag.get(s.leagues[lender.league].flag))
        .sort((a,b)=>Number(directorOf(s,b)?.investment==='youth')-Number(directorOf(s,a)?.investment==='youth'));
      const borrower=candidates.find(c=>{
        const nextTier=s.leagues[c.league].tier, team=squads[c.id];
        if(nextTier<tier || c.id===lender.id || team.filter(q=>q.loan).length>=2 || fee>auctionAvailable(s,c.id))return false;
        const capacity=clubMarketCapacity(s,c), salary=wage(p);
        if(nextTier>tier+1 && !(nextTier===4 && capacity.financialAppeal>=(nextTier-tier-1)*8))return false;
        return recruitmentScore(s,p,c,team,salary,true,capacity)!==null && fee<=signingRoom(s,c,team,salary);
      });
      if (!borrower) continue;
      const minutes = p.age <= 20 ? 900 : 450, purchasePrice = Math.max(1,Math.round(value(p)*1.05));
      const option = rng(s)<.5 && auctionAvailable(s,borrower.id) >= fee+purchasePrice ? purchasePrice : null;
      spendTransferBudget(s,borrower.id,fee); receiveTransferIncome(s,lender.id,fee);
      p.loan = {owner:lender.id,until:loanEnd(s),purchasePrice:option,minutes,fee,penaltyPercent:25,startMinutes:s.week===s.totalWeeks?0:p.leagueStats?.minutes||0,startOvr:ovr(p),startPotential:p.potential,contractSeason:s.season,startSeason:s.week===s.totalWeeks?s.season+1:s.season,startClubPlayed:s.week===s.totalWeeks?0:borrower.played}; p.club = borrower.id; p.transferListed = false;
      squad.splice(squad.indexOf(p),1); squads[borrower.id].push(p);
      recordTransfer(s,p,{text:`[AI 임대] ${p.name}: ${lender.name} → ${borrower.name} · ${p.loan.until}년 복귀 · 임대료 ${fee}억 · 리그 ${minutes}분 출전 약속 · 미달 시 임대료 25% 위약금${option!==null?` · 완전이적 옵션 ${option}억`:''}`,season:s.season,week:s.week,from:lender.id,to:borrower.id,fee,player:p.id});
    }
  }
  const protectsCore=club=>club.objective==='title'||club.objective==='promotion';
  function aiUpwardLoans(s) {
    const squads=clubRosters(s),clubs=s.clubs.slice(1).filter(c=>!reserveName(c.name)),groups=new Map();
    for(const c of clubs){
      const {country,tier}=s.leagues[c.league];
      if(!groups.has(country))groups.set(country,[[],[],[],[],[]]);
      groups.get(country)[tier].push(c);
    }
    for(const buyer of clubs){
      const {country,tier}=s.leagues[buyer.league],team=squads[buyer.id];
      if(tier>=4||team.filter(p=>p.loan).length>=2||rng(s)>=.008)continue;
      const funds=auctionAvailable(s,buyer.id);
      if(funds<=0)continue;
      const needs=lineupNeeds(buyer,team),leagues=groups.get(country);
      const candidates=shuffle(s,[...leagues[tier+1],...(leagues[tier+2]||[])]);
      let best=null;
      for(const lender of candidates){
        const squad=squads[lender.id],core=protectsCore(lender)?corePlayers(s,lender.id):[];
        for(const p of squad){
          if(p.loan||p.contract<=loanEnd(s)||p.injury>8||core.includes(p)||auctionOf(s,p.id))continue;
          const asking=value(p),fee=round(asking*.15);
          if(fee>funds||(!needs[detail(p).position]?.short&&funds>=asking))continue;
          const cap=clubMarketCapacity(s,buyer,funds-fee);
          const score=recruitmentScore(s,p,buyer,team,wage(p),true,cap);
          if(score===null||best&&score<=best.score||!canRelease(s,p.id,squad))continue;
          if(fee>signingRoom(s,buyer,team,wage(p)))continue;
          if(!needs[detail(p).position]?.short && !canStartUpwardLoan(s,buyer,team,p))continue;
          best={p,lender,score,fee,asking};
        }
        if(best)break;
      }
      if(!best)continue;
      const {p,lender,fee,asking}=best,option=rng(s)<.5?round(asking*1.05):null;
      spendTransferBudget(s,buyer.id,fee);receiveTransferIncome(s,lender.id,fee);
      buyer.marketSpending.upwardLoans=(buyer.marketSpending.upwardLoans||0)+1;
      buyer.marketSpending.upwardLoanFees=round((buyer.marketSpending.upwardLoanFees||0)+fee);
      p.loan={owner:lender.id,until:loanEnd(s),purchasePrice:option,minutes:450,fee,wageShare:0,penaltyPercent:25,
        startMinutes:s.week===s.totalWeeks?0:p.leagueStats?.minutes||0,startOvr:ovr(p),startPotential:p.potential,contractSeason:s.season,
        startSeason:s.week===s.totalWeeks?s.season+1:s.season,startClubPlayed:s.week===s.totalWeeks?0:buyer.played};
      p.club=buyer.id;p.transferListed=false;
      const source=squads[lender.id];source.splice(source.indexOf(p),1);team.push(p);
      if(marketMemo)delete marketMemo.auctionSquads;
      recordTransfer(s,p,{text:'[AI 상향 임대] '+p.name+' · '+lender.name+' → '+buyer.name+' · 임대료 '+fee+
        '억 · 주급 임차 구단 전액 부담 · 리그 450분 약속 · 미달 시 임대료 25% 위약금'+(option===null?'':' · 완전이적 옵션 '+option+'억'),
        season:s.season,week:s.week,from:lender.id,to:buyer.id,fee,player:p.id,
        loanTerms:{minutes:450,penaltyPercent:25,ownerWageShare:0,purchasePrice:option}});
    }
  }
  function reserveSigningLimit(s,club,parent) {
    return Math.max(5,Math.round(clubMarketFinances(s,parent).standardGrant*.08),round(clubMarketFinances(s,club).fourthSurplus*.2));
  }
  const startingFinanceScale = flag => ['EN','ES','DE','IT','FR','SA'].includes(flag) ? 1 :
    ['PT','NL','BR'].includes(flag) ? .65 : ['KR','JP','CN','AE','QA'].includes(flag) ? .35 : .15;
  const countryFinanceScale = (s, flag) => s.countryFinances?.[flag]?.scale ?? startingFinanceScale(flag);
  function recordCountryIncome(s) {
    const first = s.leagues.filter(l=>l.tier===1);
    if (first.every(l=>s.countryFinances?.[l.flag]?.history.at(-1)?.season===s.season)) return;
    const squads=clubRosters(s), incomes=new Map(first.map(l=>[l.flag,[]]));
    for (const c of s.clubs) {
      const l=s.leagues[c.league];
      if(l.tier===1) incomes.get(l.flag).push(weeklyIncome(s,false,c.id,squads[c.id]));
    }
    s.countryFinances ||= {};
    for (const l of first) {
      const entry=s.countryFinances[l.flag] ||= {scale:startingFinanceScale(l.flag),history:[]};
      if (entry.history.at(-1)?.season===s.season) continue;
      const sorted=incomes.get(l.flag).sort((a,b)=>a-b), n=sorted.length;
      const income=(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2;
      entry.history.push({season:s.season,income});
      entry.history=entry.history.slice(-3);
    }
  }
  function updateCountryFinances(s) {
    const ranked=s.leagues.filter(l=>l.tier===1).map(league=>{
      const entry=s.countryFinances[league.flag];
      return {league,entry,income:entry.history.reduce((n,h)=>n+h.income,0)/entry.history.length};
    }).sort((a,b)=>b.income-a.income);
    const band=rank=>rank<=6?1:rank<=9?.65:rank<=14?.35:.15;
    for (let start=0;start<ranked.length;) {
      let end=start+1;
      while(end<ranked.length && Math.abs(ranked[end].income-ranked[start].income)<1e-9) end++;
      let total=0;
      for(let i=start;i<end;i++) total+=band(i+1);
      for(const {entry,league} of ranked.slice(start,end)) {
        const target=clamp(total/(end-start)+clamp((league.prestige||0)*.01,-.05,.05),.15,1);
        entry.scale+=clamp((target-entry.scale)*.20,-entry.scale*.15,entry.scale*.15);
      }
      start=end;
    }
  }
  function annualMarketGrant(s,club) {
    const league=s.leagues[club.league], tier=league.tier;
    // Annual game-balance grant plus actual transfer receipts, less recruitment and facility spending.
    const scale=countryFinanceScale(s,league.flag);
    const origin=LEAGUES[club.origin], rank=Math.max(0,origin.teams.indexOf(club.name));
    const size=(1-.5*rank/Math.max(1,origin.teams.length-1))*.8**Math.max(0,origin.tier-tier);
    const total=Math.round(1800*scale*size/tier**3);
    return {total,scale,size,tier};
  }
  const wageFloorCache=new WeakMap();
  function leagueWageFloor(s,li) {
    const key=s.season+':'+s.week+':'+(s.summerWeek||0);
    let cache=wageFloorCache.get(s);
    if (cache?.key!==key) {cache={key,levels:new Map()};wageFloorCache.set(s,cache);}
    if (!cache.levels.has(li)) cache.levels.set(li,wageForOvr(leagueMarketLevel(s,li)-5));
    return cache.levels.get(li);
  }
  function clubMarketFinances(s,club,availableFunds) {
    const {total,scale,size,tier}=annualMarketGrant(s,club);
    const account = club.marketSpending?.season === s.season ? club.marketSpending : null;
    const carryover = account?.carryover || 0, income = account?.income || 0, spent = account?.amount || 0;
    const baseBudget = round(total-(account?.grantReduction||0));
    const rawCash = round(baseBudget+carryover+income-spent);
    const budget = Math.max(0,rawCash);
    const baseWage=Math.max(.18,2.2*Math.sqrt(scale)*size/tier**1.4,tier===4?0:leagueWageFloor(s,club.league));
    const funds=tier>=2 ? Math.max(0,Math.min(budget,availableFunds??budget)) : budget;
    const usualWage=round(baseWage+Math.min(baseWage*1.5,funds/(WAGE_FUNDS_DIVISOR[tier]||1500)));
    // Two years of extra payroll, with at most one eighth available to a single player.
    const marketSurplus=tier>=2 ? Math.max(0,funds-Math.max(75,total*2)) : 0;
    const fourthSurplus=tier===4?marketSurplus:0;
    const extraPayroll=marketSurplus/104;
    const saleBalance=round(Math.min(budget,account?.saleBalance??account?.sales??0));
    return {budget,rawCash,baseBudget,standardGrant:total,carryover,income,spent,wages:account?.wages||0,saleBalance,fourthSurplus,marketSurplus,
      wage:round(usualWage+extraPayroll/8),squadWage:Math.min(round(usualWage*25+extraPayroll),club.crisisPayroll?.season===s.season?club.crisisPayroll.cap:Infinity)};
  }
  // Home receipts settle at the end of the week, including games in earlier fixture slots.
  const forecastCalendars = new WeakMap();
  function forecastCalendar(s) {
    let calendar = forecastCalendars.get(s.fixtures);
    if (!calendar) {
      const homes = new Array(s.fixtures.length + 1);
      homes[s.fixtures.length] = new Uint16Array(s.clubs.length);
      for (let i = s.fixtures.length - 1; i >= 0; i--) {
        homes[i] = homes[i+1].slice();
        for (const [home] of s.fixtures[i]) homes[i][home]++;
      }
      calendar = {homes};
      forecastCalendars.set(s.fixtures, calendar);
    }
    return calendar;
  }
  function seasonCashForecast(s, club, weeklyPayroll, weeklyReceipts, bonuses = 0, finances = clubMarketFinances(s,club)) {
    const weeks = s.totalWeeks - s.week, wageWeeks = weeks + 4 - (s.summerWeek || 0);
    const gates = forecastCalendar(s).homes[s.week][club.id] * homeGate(s,club.id);
    return round(finances.rawCash + weeklyReceipts * weeks + gates - weeklyPayroll * wageWeeks - bonuses);
  }
  function marketPayroll(s,club,squad) {
    const calendar = forecastCalendar(s), tick = marketTick(s);
    if (calendar.tick !== tick) {
      calendar.retained = new Map();
      for (const p of s.players) if (p.loan?.owner > 0 && p.loan.wageShare > 0) {
        if (!calendar.retained.has(p.loan.owner)) calendar.retained.set(p.loan.owner,[]);
        calendar.retained.get(p.loan.owner).push(p);
      }
      calendar.tick = tick;
    }
    const retained = (calendar.retained.get(club.id)||[]).reduce((n,p)=>n+(p.loan?.owner===club.id?wage(p)*p.loan.wageShare/100:0),0);
    return retained + squad.reduce((n,p)=>n+wage(p)*(1-(p.loan?.wageShare||0)/100),0);
  }
  function signingRoom(s,club,squad,salary,except=null,replacedWage=0) {
    const cap=clubMarketFinances(s,club), income=weeklyIncome(s,false,club.id,squad);
    const payroll=marketPayroll(s,club,squad)+salary;
    const committed=cap.budget-auctionAvailable(s,club.id,except);
    let closing=seasonCashForecast(s,club,payroll,income,committed,cap);
    // Summer contracts commit next season's wages after the last league receipt.
    if (s.week===s.totalWeeks) {
      const nextFlow=cap.baseBudget+s.totalWeeks*income+forecastCalendar(s).homes[0][club.id]*homeGate(s,club.id)-(s.totalWeeks+4)*payroll;
      closing=Math.min(closing, closing+nextFlow);
    }
    // A cash-funded replacement can reduce losses even while the inherited balance is negative.
    if(replacedWage>salary)closing=Math.max(closing,(replacedWage-salary)*(s.totalWeeks-s.week+4-(s.summerWeek||0)));
    return Math.min(cap.budget-committed,closing);
  }
  function clubMarketCapacity(s, club, availableFunds) {
    const finances=clubMarketFinances(s,club,availableFunds),level=leagueMarketLevel(s,club.league);
    const financialAppeal=Math.min(30,6*Math.log2(1+finances.marketSurplus/150))*(SURPLUS_WEIGHT[s.leagues[club.league].tier]||0);
    const rating=Math.min(MAX_OVR,Math.round(level+20+Math.max(0,level-74)+(club.objective==='promotion'?4:0)+financialAppeal));
    return {...finances,level,rating,financialAppeal};
  }
  function spendTransferBudget(s, cid, amount) {
    const club=s.clubs[cid];
    const account = club.marketSpending?.season === s.season ? club.marketSpending : {};
    club.marketSpending={...account,season:s.season,amount:round((account.amount || 0)+amount),income:account.income || 0,carryover:account.carryover || 0};
    if (account.saleBalance || account.sales) club.marketSpending.saleBalance=clubMarketFinances(s,club).saleBalance;
  }
  // `sale` marks player-sale receipts, which stay out of the idle-cash charge so a club can reinvest them.
  function receiveTransferIncome(s, cid, amount, sale = false) {
    if (cid <= 0 || amount === 0) return; // User-club receipts already use transact; FA fees have no selling club.
    const club = s.clubs[cid], account = club.marketSpending?.season === s.season ? club.marketSpending : {};
    const previous=(sale || account.sales || account.saleBalance) ? clubMarketFinances(s,club).saleBalance : 0;
    club.marketSpending = {...account,season:s.season,amount:account.amount || 0,income:round((account.income || 0)+amount),carryover:account.carryover || 0};
    if (sale) club.marketSpending.sales = round((account.sales || 0) + amount);
    if (sale || account.sales || account.saleBalance) {
      club.marketSpending.saleBalance=round(previous+(sale?amount:0));
      club.marketSpending.saleBalance=clubMarketFinances(s,club).saleBalance;
    }
  }
  function settleAIWeeklyFinances(s,homeGames=null) {
    const due=clubPayrolls(s,true);
    const squads=homeGames?clubRosters(s):null;
    for(const club of s.clubs.slice(1)){
      const wageBill=due[club.id];
      let operating=0;
      if(homeGames){
        const homes=homeGames[club.id]||0;
        const receipts=round(weeklyIncome(s,false,club.id,squads[club.id])+homes*homeGate(s,club.id));
        const before=clubMarketFinances(s,club);
        const spare=before.rawCash-Math.max(before.standardGrant,wageBill*12);
        operating=round(.4*Math.max(0,Math.min(receipts-wageBill,spare)));
        receiveTransferIncome(s,club.id,receipts);
        const account=club.marketSpending;
        account.weeklyReceipts=round((account.weeklyReceipts||0)+receipts);
        account.parachutePaid=round((account.parachutePaid||0)+parachutePayment(club));
        account.incomeWeeks=(account.incomeWeeks||0)+1;
        account.weeklyOperating=round((account.weeklyOperating||0)+operating);
      }
      if(wageBill+operating>0){
        spendTransferBudget(s,club.id,round(wageBill+operating));
        club.marketSpending.wages=round((club.marketSpending.wages||0)+wageBill);
      }
    }
  }
  function clubRenewalBonuses(s,season) {
    const renewals=new Float64Array(s.clubs.length);
    for(const p of s.players){
      const owner=p.loan?.owner??p.club;
      if(owner<=0||p.contract>season||p.loan&&p.loan.until>season)continue;
      renewals[owner]+=contractDemand(s,owner===p.club?p:{...p,club:owner},2,p.promised||'rotation').bonus;
    }
    return renewals;
  }
  function carryAIMarketBudgets(s,contexts) {
    const payrolls=clubPayrolls(s),renewals=clubRenewalBonuses(s,s.season+1);
    for (const context of contexts) {
      const club=s.clubs[context.club],account=club.marketSpending;
      const repaid=round(Math.min(club.debt||0,(account?.weeklyReceipts||0)*.1));
      if(repaid){spendTransferBudget(s,club.id,repaid);club.debt=round(club.debt-repaid);}
      const capacity=clubMarketFinances(s,club);
      // Reserve renewal bonuses and four weeks of payroll after allowing for the next annual grant.
      const carried=capacity.rawCash;
      const operatingReserve=Math.max(capacity.standardGrant*(club.objective==='promotion'?.75:.5),round(payrolls[club.id]*4+renewals[club.id]-capacity.standardGrant));
      const protectedCash=operatingReserve+capacity.saleBalance;
      const operating=round(Math.max(0,carried-protectedCash)*.9);
      if(operating>0 || capacity.saleBalance>0){s.economyLog ||= [];s.economyLog.push({club:club.id,season:s.season,baseBudget:capacity.baseBudget,carryover:carried,operating,saleBalance:capacity.saleBalance,squadCost:0,reason:'idle_cash'});}
      club.marketSpending={season:s.season+1,amount:0,income:0,carryover:round(carried-operating),saleBalance:capacity.saleBalance,wages:0};
      const current=account?.season===s.season ? account : {};
      context.row.accounts={standardGrant:capacity.standardGrant,grant:capacity.baseBudget,openingCarry:capacity.carryover,
        income:capacity.income,spent:capacity.spent,wages:capacity.wages,weeklyReceipts:current.weeklyReceipts||0,
        incomeWeeks:current.incomeWeeks||0,weeklyOperating:current.weeklyOperating||0,closingCash:carried,
        idleCost:operating,nextCarry:club.marketSpending.carryover,saleBalance:capacity.saleBalance,supportTopup:current.supportTopup||0,
        parachutePaid:current.parachutePaid||0,rankPrize:current.rankPrize||0,debtRepaid:repaid,debt:club.debt||0,debtIssued:0};
    }
  }
  function openAISeasonFinances(s) {
    const payrolls=clubPayrolls(s),renewals=clubRenewalBonuses(s,s.season),squads=clubRosters(s);
    for(const club of s.clubs.slice(1)){
      const capacity=clubMarketFinances(s,club),salary=payrolls[club.id];
      const recurring=weeklyIncome(s,false,club.id,squads[club.id]);
      // Retain renewal money, twelve weeks of wages, and enough to cover projected operating losses.
      const reserve=Math.max(capacity.standardGrant,renewals[club.id]+Math.max(12*salary,(salary-recurring)*s.totalWeeks+4*salary));
      const excess=Math.max(0,capacity.carryover-reserve);
      club.marketSpending.grantReduction=round(Math.min(capacity.standardGrant*.75,excess*.5));
    }
    grantSchedules.delete(s);
    chargeAIOperatingCosts(s,squads);
    fundReserves(s,payrolls,renewals);
  }
  function chargeAIOperatingCosts(s,squads) {
    maintainFacilities(s);
    const size=squads.map(squad=>squad.length);
    for(const reserve of s.clubs.slice(1)) { const parent=reserveParent(s,reserve); if(parent?.id>0)size[parent.id]+=squads[reserve.id].length; }
    s.economyLog ||= [];
    for(const club of s.clubs.slice(1)) {
      if(s.leagues[club.league].tier!==1)continue;
      const capacity=clubMarketFinances(s,club), f=clubFacilities(s,club.id);
      const squadCost=round(Math.max(0,Math.min(size[club.id],65)-50)+Math.max(0,size[club.id]-65)*3);
      const operating=round(capacity.standardGrant*.04+f.training+f.youth+f.recovery+f.stadium+squadCost);
      const charged=round(Math.min(operating,capacity.budget));
      if(charged)spendTransferBudget(s,club.id,charged);
      s.economyLog.push({club:club.id,season:s.season,baseBudget:capacity.baseBudget,carryover:capacity.carryover,operating:charged,squadCost});
    }
    if(s.leagues[s.clubs[0].league].tier===1){
      const capacity=clubMarketFinances(s,s.clubs[0]),f=s.facilities,total=size[0]+s.academy.length;
      const squadCost=round(Math.max(0,Math.min(total,65)-50)+Math.max(0,total-65)*3);
      const operating=round(capacity.baseBudget*.04+f.training+f.youth+(f.recovery||0)+(f.stadium||0)+squadCost);
      transact(s,-operating,'1부 구단 운영비');
      s.economyLog.push({club:0,season:s.season,baseBudget:capacity.baseBudget,carryover:0,operating,squadCost});
    }
  }
  function fundReserves(s,payrolls,renewals) {
    for (const reserve of s.clubs) {
      const parent = reserveParent(s,reserve);
      if (!parent) continue;
      const parentCapacity = parent.id ? clubMarketFinances(s,parent) : null;
      const available = parent.id ? parentCapacity.budget : s.budget;
      const protectedBudget = parent.id ? Math.max(parentCapacity.standardGrant*.5,payrolls[parent.id]*4+renewals[parent.id]) : weeklyWages(s)*8;
      const capacity=clubMarketFinances(s,reserve),raw=reserve.id?capacity.rawCash:s.budget;
      const shortfall=Math.max(0,payrolls[reserve.id]*4+renewals[reserve.id]-raw),spare=Math.max(0,available-protectedBudget);
      // Parent-funded essentials cover renewals and payroll; the annual supplement is capped at four base budgets.
      const allocation = round(Math.min(Math.floor(spare/1.2*100)/100,Math.max(Math.min(spare*.03,capacity.standardGrant*.5),Math.min(shortfall,capacity.standardGrant*4))));
      if (allocation < 1) continue;
      const operating = round(allocation*.2);
      if (parent.id) spendTransferBudget(s,parent.id,allocation+operating);
      else transact(s,-allocation-operating,'리저브 육성 지원 및 운영비');
      if (reserve.id) receiveTransferIncome(s,reserve.id,allocation);
      else transact(s,allocation,`${parent.name} 리저브 육성 지원금`);
    }
  }
  function transferTerms(s,p,club,cash,squad=roster(s,club.id),auctionPlayer=null,outgoing=null) {
    const availableCash=auctionAvailable(s,club.id,auctionPlayer);
    const capacity=clubMarketCapacity(s,club,availableCash-cash),salary=wageDemand(s,p,club.id).salary;
    if(directorRecruitment(s,p,club,cash)===null){
      countRecruitmentBlock(s,club,p.age>directorPolicy(s,club).maxAge?'directorAge':'directorValue');
      return {ok:false,message:'단장의 투자 철학에 맞지 않는 나이 또는 가격입니다.'};
    }
    if(cash>availableCash)return {ok:false,message:`${club.name}의 남은 시즌 영입 예산(${capacity.budget}억)을 초과합니다.`};
    const from=p.loan?.owner??p.club,drop=from>=0?Math.max(0,(leagueMarketLevel(s,s.clubs[from].league)-capacity.level-capacity.financialAppeal)/8):0;
    const productive=(p.history||[]).filter(h=>h.season>=s.season-3&&h.season<s.season&&(h.goals||0)+(h.assists||0)>=10).length>=2;
    if(ovr(p)>capacity.rating || (p.age<=30&&productive&&ovr(p)>=80&&drop>=.75)){
      countRecruitmentBlock(s,club,ovr(p)>capacity.rating?'rating':'ambition');
      return {ok:false,message:'선수가 현재 기량·최근 시즌 활약에 비해 리그 수준이 낮아 이적을 거절했습니다.'};
    }
    if(drop>=.5&&ovr(p)>=72+(100-detail(p).ambition)/5+(p.age>=31?6:0)+(club.objective==='promotion'?4:0)-Math.max(0,drop-1)*3){
      countRecruitmentBlock(s,club,'ambition');
      return {ok:false,message:'선수가 야망에 비해 리그 수준이 낮다며 하위 리그 이적을 거절했습니다.'};
    }
    const score=recruitmentScore(s,p,club,squad.filter(q=>q!==p),salary,false,capacity);
    if(score===null)return {ok:false,message:`${club.name}이 주급 한도·포지션 수요·등록 인원을 검토한 뒤 영입을 거절했습니다.`};
    const room=signingRoom(s,club,squad,salary,auctionPlayer,outgoing?wage(outgoing):0);
    if(cash>room)return {ok:false,message:'계약 후 시즌 예상 잔액으로 이적료와 주급을 감당할 수 없습니다.'};
    const position=detail(p).position, peers=squad.filter(q=>q!==p&&detail(q).position===position).sort((a,b)=>ovr(b)-ovr(a));
    const slots=SLOTS[club.tactics.formation].filter(slot=>slot===position).length;
    const need=roleNeed(peers,slots);
    if (cash>0 && !need.short && peers.length>=Math.max(1,slots) && cash>capacity.budget*.5) {
      const needs=lineupNeeds(club,squad);
      if (Object.values(needs).some(role=>role.short) && auctionAvailable(s,club.id,auctionPlayer)-cash<Math.min(capacity.standardGrant*.35,capacity.budget*.3))
        return {ok:false,message:'선발 공백을 보강할 자금을 남겨야 합니다.'};
    }
    const reason=need.short?`${position} 가용 선발 부족`:need.successor && p.age<=25?`${position} 장기 후계자`:peers.length?`${position} 보강 · 현 선수 최고 OVR ${ovr(peers[0])}`:`${position} 전문 선수 부족`;
    return {ok:true,salary,score:score+(productive?3:0),budget:capacity.budget,room,reason};
  }
  // A player's fit at his own position for a club's tactics; attributes and tactics stay fixed during a market pass.
  function clubFit(club, p) {
    if (!marketMemo) return tacticalValue(p,detail(p).position,club.tactics);
    let fits = marketMemo.fits.get(club.id);
    if (!fits) marketMemo.fits.set(club.id, fits = new Map());
    if (!fits.has(p)) fits.set(p, tacticalValue(p,detail(p).position,club.tactics));
    return fits.get(p);
  }
  function roleNeed(peers,slots) {
    const owned=peers.filter(q=>!q.loan);
    const starters=owned.slice().sort((a,b)=>ovr(b)-ovr(a)).slice(0,slots);
    const floor=starters.length ? ovr(starters[starters.length-1]) : 40;
    const successor=starters.some(q=>q.age>=30) && !owned.some(q=>q.age<=25 && q.potential>=floor-4 && ovr(q)>=floor-12);
    return {slots,floor,short:Math.max(0,slots-peers.filter(available).length,slots-owned.length),successor};
  }
  function lineupNeeds(club,squad) {
    const slots=SLOTS[club.tactics.formation], needs={};
    for (const pos of new Set(slots)) needs[pos]=roleNeed(squad.filter(q=>detail(q).position===pos),slots.filter(slot=>slot===pos).length);
    return needs;
  }
  function recruitmentPosition(club, squad, position, floor) {
    const fit = q => clubFit(club,q);
    const peers = squad.filter(q => detail(q).position === position).sort((a,b) => fit(b)-fit(a));
    const slots = SLOTS[club.tactics.formation].filter(slot => slot === position).length;
    const starters = slots || 1, ready = peers.filter(available);
    return { peers, slots, starters, need:roleNeed(peers,slots),
      target:ready.length >= starters ? fit(ready[starters-1]) : Math.max(45,floor) };
  }
  function recruitmentScore(s, p, club, squad, salary, loan = false, capacity=clubMarketCapacity(s,club), team=null, investmentScore=directorRecruitment(s,p,club)) {
    const maxWage=capacity.wage;
    if(investmentScore===null)return countRecruitmentBlock(s,club,p.age>directorPolicy(s,club).maxAge?'directorAge':'directorValue');
    if(under23Side(club)&&p.age>23)return countRecruitmentBlock(s,club,'reserveAge');
    const reserve=!!reserveName(club.name);
    if(reserve&&p.age>23&&(squad.filter(q=>q.age>23&&!q.loan).length>=4||squad.length>=20))return countRecruitmentBlock(s,club,'reserveSlots');
    if(reserve&&p.age<=21&&squad.filter(q=>q.age<=21&&!q.loan).length>=12)return countRecruitmentBlock(s,club,'reserveSlots');
    if(squad.length >= (loan && s.leagues[club.league].tier >= 3 && squad.filter(q=>q.loan).length < 2 ? 27 : 25))return countRecruitmentBlock(s,club,'rosterSize');
    if(salary>maxWage)return countRecruitmentBlock(s,club,'wage');
    if((team?.payroll ?? squad.reduce((n,q)=>n+wage(q),0))+salary>capacity.squadWage)return countRecruitmentBlock(s,club,'payroll');
    const rating = ovr(p), floor=Math.max(40,Math.round(capacity.level-18));
    if (rating < floor || rating > capacity.rating)return countRecruitmentBlock(s,club,'rating');
    if(p.injury>8)return countRecruitmentBlock(s,club,'injury');
    const position=detail(p).position;
    // p and every peer share `position`, so their own-position fit is the fit at `position`.
    const fit = q => clubFit(club,q);
    let group = team?.positions.get(position);
    if (!group) {
      group = recruitmentPosition(club,squad,position,floor);
      team?.positions.set(position,group);
    }
    const { peers, slots, starters, need, target } = group;
    // AM/DM signings may justify a formation change; reject weak speculative purchases.
    if (!slots && (!['AM','DM'].includes(position) || rating < Math.max(floor, ...squad.filter(q => q.pos === 'MF').map(ovr)))) return countRecruitmentBlock(s,club,'formation');
    const candidate = fit(p);
    const potential = knownPotential(p, club);
    const projected = reserve&&p.age<=21 ? candidate+Math.max(0,potential-rating)/2 : candidate;
    const successor=need.successor && !loan && p.age<=25 && potential>=need.floor-4 && rating>=need.floor-12;
    if (!need.short && !successor && !loan && peers.length >= starters + 1 && projected < fit(peers[0]) + 2) return countRecruitmentBlock(s,club,'positionDepth');
    if (!successor && projected < target - 1 && !(p.age <= 23 && potential > target + 4 && candidate >= target - 6)) return countRecruitmentBlock(s,club,'positionFit');
    return projected - target + Math.min(2,need.short)*9 + (successor?8:0) + (p.age <= 23 ? Math.max(0,potential-rating)*.1 : 0) + (capacity.level+capacity.financialAppeal-66)*.375 + investmentScore;
  }
  function loanOffers(s, id, wageShare = 0, minutes = 0) {
    return withMarketMemo(()=>marketLoanOffers(s,id,wageShare,minutes));
  }
  function remainingLoanWeeks(s) {
    const weeks=new Uint16Array(s.clubs.length);
    for(const week of s.fixtures.slice(s.week===s.totalWeeks?0:s.week))
      for(const cid of new Set(week.flat()))weeks[cid]++;
    return weeks;
  }
  function marketLoanOffers(s,id,wageShare,minutes,weeksLeft=null){
    const p = player(s,id) || s.academy.find(p=>p.id===Number(id));
    if (!p || ![0,-2].includes(p.club) || p.loan || !Number.isInteger(wageShare) || wageShare < 0 || wageShare > 100 || !Number.isInteger(minutes) || minutes < 0 || minutes > 1800) return [];
    const squads=clubRosters(s), feeBase=value(p), salary=round(wage(p)*(100-wageShare)/100);
    if(minutes>0)weeksLeft??=remainingLoanWeeks(s);
    const offers=[];
    for(const c of s.clubs.slice(1)) {
      if(weeksLeft && minutes>weeksLeft[c.id]*90) continue;
      const affiliate=reserveParent(s,c)?.id===0, fee=Math.max(1,Math.ceil(feeBase*(affiliate?.1:.2)));
      const capacity=clubMarketCapacity(s,c);
      if(fee>capacity.budget) continue;
      const squad=squads[c.id], extra=s.leagues[c.league].tier>=3 && squad.filter(q=>q.loan).length<2;
      const maxSize=extra?27:25;
      const outgoing=squad.length>=maxSize ? squad.filter(q=>detail(q).position===detail(p).position && !q.retired && !q.loan &&
        squad.filter(x=>x.pos===q.pos && available(x)).length>(q.pos==='GK'?1:3) && ovr(q)<ovr(p)).sort((a,b)=>ovr(a)-ovr(b))[0] : null;
      const availableSquad=outgoing?squad.filter(q=>q!==outgoing):squad;
      const reserve=reserveName(c.name) && p.age<=20;
      const score=reserve && availableSquad.length<maxSize && salary<=capacity.wage ? (affiliate?100:25) : recruitmentScore(s,p,c,availableSquad,salary,true,capacity);
      if(score!==null && fee<=signingRoom(s,c,availableSquad,salary,null,outgoing?wage(outgoing):0)) offers.push({club:c.id,score:score+wageShare/25,fee,purchasePrice:Math.max(1,Math.round(feeBase*1.05)),affiliate,outgoing:outgoing?.id});
    }
    offers.sort((a,b)=>Number(b.affiliate)-Number(a.affiliate)||b.score-a.score||a.club-b.club);
    const flag=s.leagues[s.clubs[0].league].flag;
    const fourth=p.age<=23?offers.filter(o=>s.leagues[s.clubs[o.club].league].tier===4).sort((a,b)=>Number(s.leagues[s.clubs[b.club].league].flag===flag)-Number(s.leagues[s.clubs[a.club].league].flag===flag)||b.score-a.score).slice(0,2):[];
    const shortlist=[...offers.filter(o=>!fourth.includes(o)).slice(0,8-fourth.length),...fourth];
    for (const offer of shortlist) {
      const tier=s.leagues[s.clubs[offer.club].league].tier;
      if (tier<2) continue;
      const weeks=s.week===s.totalWeeks ? s.totalWeeks : s.totalWeeks-s.week;
      const otherOptions=squads[offer.club].reduce((sum,q)=>sum+(q.loan?.purchasePrice||0),0);
      const funds=auctionAvailable(s,offer.club)-offer.fee-otherOptions+weeks*lowerWeeklyGrant(tier,s,offer.club)*.5;
      offer.optionLimit=Math.max(0,Math.floor(funds));
      offer.purchasePrice=Math.min(offer.purchasePrice,offer.optionLimit) || null;
    }
    return shortlist;
  }
  function loanOut(s, id, buyer, optionPrice = null, wageShare = 0, minutes = 0, penaltyPercent = 0) {
    const p=player(s,id)||s.academy.find(p=>p.id===Number(id)), academy=p?.club===-2;
    if(s.pending||!windowOpen(s)||!p||![0,-2].includes(p.club)||p.loan)return {ok:false,message:'이적시장에 우리 1군·유스 선수만 임대할 수 있습니다.'};
    if(!academy&&!canRelease(s,p.id))return {ok:false,message:'임대 후에도 최소 스쿼드와 포지션 인원을 유지해야 합니다.'};
    if(!academy&&p.contract<=loanEnd(s))return {ok:false,message:'임대 복귀 전에 계약이 끝납니다. 먼저 재계약해 주세요.'};
    if(!Number.isInteger(wageShare)||wageShare<0||wageShare>100||!Number.isInteger(minutes)||minutes<0||minutes>1800||!Number.isInteger(penaltyPercent)||penaltyPercent<0||penaltyPercent>100)return {ok:false,message:'주급 분담률, 약속 출전 시간과 위약금 비율을 확인하세요.'};
    const offer=loanOffers(s,id,wageShare,minutes).find(o=>o.club===Number(buyer));
    if(!offer)return {ok:false,message:'상대 구단이 포지션 수요·주급·등록 인원을 검토한 뒤 임대를 거절했습니다.'};
    if(optionPrice!==null&&(!Number.isFinite(optionPrice)||optionPrice<=0))return {ok:false,message:'완전이적 옵션 금액을 확인하세요.'};
    if(optionPrice!==null&&offer.optionLimit===0)return {ok:false,message:'이 구단은 영입 자금이 부족해 완전이적 옵션 없이 임대를 원합니다.'};
    if(optionPrice!==null&&(optionPrice>Math.ceil(value(p)*1.25)||optionPrice>(offer.optionLimit??Infinity)))return {ok:false,purchaseCounter:offer.purchasePrice,message:`${s.clubs[offer.club].name}의 역제안: 완전이적 옵션 ${offer.purchasePrice}억 원에 합의할 수 있습니다.`};
    return signLoanOffer(s,p,offer,optionPrice,wageShare,minutes,penaltyPercent);
  }
  function signLoanOffer(s,p,offer,optionPrice,wageShare,minutes,penaltyPercent) {
    const academy=p.club===-2;
    if(academy)recordYouthGrowth(s,p);
    if(offer.outgoing)movePlayer(s,player(s,offer.outgoing),-1);
    spendTransferBudget(s,offer.club,offer.fee);
    discardAuction(s,p.id,'cancelled');
    p.loan={owner:0,until:loanEnd(s),academy,purchasePrice:optionPrice,wageShare,minutes,fee:offer.fee,penaltyPercent:minutes?penaltyPercent:0,startMinutes:s.week===s.totalWeeks?0:p.leagueStats?.minutes||0,startMatches:s.week===s.totalWeeks?0:p.leagueStats?.matches||0,startStarts:s.week===s.totalWeeks?0:p.leagueStats?.starts||0,startGoals:s.week===s.totalWeeks?0:p.leagueStats?.goals||0,startAssists:s.week===s.totalWeeks?0:p.leagueStats?.assists||0,startCleanSheets:s.week===s.totalWeeks?0:p.leagueStats?.cleanSheets||0,startOvr:ovr(p),startPotential:p.potential,contractSeason:s.season,startSeason:s.week===s.totalWeeks?s.season+1:s.season,startClubPlayed:s.week===s.totalWeeks?0:s.clubs[offer.club].played}; p.club=offer.club; p.transferListed=false; delete p.contractOffer; delete p.retirementRequestSeason;
    p.loan.contractWeek=s.week;
    p.loan.contractSummer=s.summerWeek||0;
    if(academy){p.contract=Math.max(p.contract,loanEnd(s)+1);s.academy=s.academy.filter(q=>q.id!==p.id);s.players.push(p);indexes.get(s)?.set(p.id,p);}
    s.incoming=s.incoming.filter(o=>o.player!==p.id&&transferTerms(s,player(s,o.player),s.clubs[o.club],o.cash).ok);s.transferList=s.transferList.filter(id=>id!==p.id);
    transact(s,offer.fee,'선수 임대 수입');
    const text=`${p.name} → ${s.clubs[offer.club].name} · ${p.loan.until}년 복귀 · 임대료 ${offer.fee}억 · 원 소속팀 주급 ${wageShare}% 부담 · 리그 ${minutes}분 출전 약속${p.loan.penaltyPercent?` · 미달 시 임대료 ${p.loan.penaltyPercent}% 위약금`:''}${optionPrice!==null?` · 완전이적 옵션 ${optionPrice}억`:''}`;
    recordTransfer(s,p,{text,season:s.season,week:s.week,from:0,to:offer.club,fee:offer.fee,player:p.id});s.news.unshift({title:'임대 계약 체결',text,type:'transfer',week:s.week});fixLineups(s,academy?s.clubs[offer.club]:null);
    return {ok:true,message:text};
  }
  const defaultYouthRules=Object.freeze({
    faEnabled:true,faMaxAge:23,faMinOvr:80,faMinPotential:1,
    loanEnabled:true,loanMode:'either',loanMaxPotential:90,loanAge:23,
    loanMinutes:1350,loanWageShare:0,requireOption:true
  });
  function validYouthRules(r) {
    if(!r || typeof r!=='object' || Array.isArray(r) || Object.keys(r).length!==Object.keys(defaultYouthRules).length ||
      !Object.keys(defaultYouthRules).every(k=>Object.hasOwn(r,k)))return false;
    const within=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
    return ['faEnabled','loanEnabled','requireOption'].every(k=>typeof r[k]==='boolean')
      && within(r.faMaxAge,15,23) && within(r.faMinOvr,1,MAX_OVR) && within(r.faMinPotential,1,MAX_OVR)
      && ['either','both','potential','age'].includes(r.loanMode) && within(r.loanAge,15,23)
      && within(r.loanMaxPotential,1,MAX_OVR) && within(r.loanMinutes,0,1800) && within(r.loanWageShare,0,100);
  }
  function matchesYouthFA(p,r) {
    return r.faEnabled && p.club===-1 && !p.retired && p.age<=r.faMaxAge && p.potential>=r.faMinPotential && ovr(p)>=r.faMinOvr;
  }
  function matchesYouthLoan(p,r) {
    if(!r.loanEnabled || p.club!==-2 || p.loan)return false;
    const potential=p.potential<=r.loanMaxPotential,age=p.age===r.loanAge;
    switch(r.loanMode) {
      case 'age':return age;
      case 'potential':return potential;
      case 'both':return potential&&age;
      default:return potential||age;
    }
  }
  function youthMacroTargets(s) {
    const r=s.youthMacroRules||defaultYouthRules;
    return {free:s.players.filter(p=>matchesYouthFA(p,r)),eligible:s.academy.filter(p=>matchesYouthLoan(p,r))};
  }
  function runYouthMacro(s) {
    if(s.pending || reserveName(s.clubs[0].name)) return {ok:false,message:'경기 종료 후 자체 유스가 있는 구단에서 실행할 수 있습니다.'};
    const rules=s.youthMacroRules||defaultYouthRules;
    const summary={season:s.season,week:s.week,summerWeek:s.summerWeek||0,signed:0,loaned:0,loanedWithOption:0,loanMinutes:rules.loanMinutes,skipped:0,waiting:0,recent:[]};
    const remember=text=>{summary.recent.unshift(text);summary.recent.length=Math.min(summary.recent.length,6);};
    const {free,eligible}=youthMacroTargets(s);
    free.sort((a,b)=>b.potential-a.potential || ovr(b)-ovr(a) || a.id-b.id);
    function signFreeAgent(p) {
      const result=deal(s,p.id,0,null,false,wageDemand(s,p).salary,null,true);
      if(!result.ok){summary.skipped++;return;}
      summary.signed++;remember(s.transfers[0].text);
      if(matchesYouthLoan(p,rules))eligible.push(p);
    }
    withMarketMemo(()=>free.forEach(signFreeAgent));
    const open=windowOpen(s);
    const weeks=open&&eligible.length?remainingLoanWeeks(s):null;
    summary.waitingReasons={closed:0,noOffer:0,noOption:0};
    // A borrower may release a player to make room. Handle that new FA in this run too.
    for(const p of eligible) {
      if(!open){summary.waiting++;summary.waitingReasons.closed++;continue;}
      const offers=withMarketMemo(()=>marketLoanOffers(s,p.id,rules.loanWageShare,rules.loanMinutes,weeks));
      const offer=rules.requireOption?offers.find(o=>o.purchasePrice>0):offers[0];
      if(!offer){
        summary.waiting++;
        if(offers.length)summary.waitingReasons.noOption++;
        else summary.waitingReasons.noOffer++;
        continue;
      }
      signLoanOffer(s,p,offer,offer.purchasePrice??null,rules.loanWageShare,rules.loanMinutes,0);
      if(offer.purchasePrice>0)summary.loanedWithOption++;
      summary.loaned++;remember(s.transfers[0].text);
      const released=offer.outgoing==null?null:player(s,offer.outgoing);
      if(released&&matchesYouthFA(released,rules))withMarketMemo(()=>signFreeAgent(released));
    }
    s.youthMacroLast=summary;
    s.news=s.news.slice(0,30);
    return {ok:true,message:`FA 영입 ${summary.signed}명 · 임대 ${summary.loaned}명 (옵션 포함 ${summary.loanedWithOption}명) · 임대 대기 ${summary.waiting}명`,...summary};
  }
  function loanStat(s,p,key) {
    const loan=p.loan;
    if (!loan) return 0;
    // Older contracts without a start season still identify summer loans by their return year.
    const start=loan.startSeason ?? (loan.until>s.season+1 ? s.season+1 : undefined);
    if (start>s.season) return 0;
    const baseline='start'+key[0].toUpperCase()+key.slice(1);
    const reset=start<s.season || start===s.season && loan.contractSeason<start;
    return Math.max(0,(p.leagueStats?.[key]||0)-(reset?0:loan[baseline]||0));
  }
  function buyoutAssessment(s,p) {
    const loan=p.loan, buyer=p.club;
    if(buyer===0)return {reason:null}; // A human may exercise a contractual option without an appearance.
    if((loan.startSeason ?? loan.until-1)>s.season)return {reason:'insufficient_minutes'};
    const club=s.clubs[buyer], played=loanStat(s,p,'minutes');
    const games=Math.max(0,club.played-(loan.startSeason===s.season?(loan.startClubPlayed||0):0));
    const required=loan.minutes ? loan.minutes/2 : loan.owner===0 ? Math.max(90,games*18) : 0;
    if(played<required)return {reason:'insufficient_minutes'};
    if(loan.purchasePrice>value(p)*1.25||directorOf(s,club)?.investment==='value'&&loan.purchasePrice>assessedMarketValue(p,club)*1.15)return {reason:'overpriced'};
    const squad=roster(s,buyer);
    const outgoing=squad.length>25?squad.filter(q=>q!==p&&!q.loan&&detail(q).position===detail(p).position&&canRelease(s,q.id)&&ovr(q)<ovr(p)).sort((a,b)=>ovr(a)-ovr(b))[0]:null;
    if(squad.length>26||squad.length>25&&!outgoing)return {reason:'no_squad_need'};
    const penalty=s.week===s.totalWeeks ? loanPromisePenalty(s,p) : 0;
    const funds=round(auctionAvailable(s,buyer)-loan.purchasePrice-penalty);
    if(funds<0)return {reason:'insufficient_budget'};
    const capacity=clubMarketCapacity(s,club,funds), salary=wageDemand(s,p,buyer).salary;
    const others=squad.filter(q=>q!==p&&q!==outgoing);
    if(salary>capacity.wage||others.reduce((n,q)=>n+wage(q),0)+salary>capacity.squadWage)return {reason:'wage_too_high'};
    const replacedWage=wage(p)*(1-(loan.wageShare||0)/100)+(outgoing?wage(outgoing):0);
    if(loan.purchasePrice+penalty>signingRoom(s,club,others,salary,null,replacedWage))return {reason:'insufficient_budget'};
    if(ovr(p)>capacity.rating||recruitmentScore(s,p,club,others,salary,true,capacity)===null)return {reason:'no_squad_need'};
    return {reason:null,outgoing,salary};
  }
  function recordLoanDecision(s,p,decision,reason) {
    const loan=p.loan;
    s.loanDecisions ||= [];
    const entry={player:p.id,from:loan.owner,to:p.club,loanSeason:loan.contractSeason??loan.startSeason??null,season:s.season,week:s.week,startOvr:loan.startOvr??null,endOvr:ovr(p),ovrGrowth:loan.startOvr==null?null:ovr(p)-loan.startOvr,startPotential:loan.startPotential??null,loanMinutes:loanStat(s,p,'minutes'),option:loan.purchasePrice,marketValue:value(p),decision,reason,checks:loan.buyoutChecks||{}};
    if(loan.owner===0&&decision==='accepted'){
      entry.summerWeek=s.summerWeek||0;
      entry.loanRecord={name:p.name,pos:p.pos,endPotential:p.potential,promised:loan.minutes??null,contractWeek:loan.contractWeek??null,contractSummer:loan.contractSummer??null,stats:loanLeagueRecord(s,p)};
      entry.loanRecord.seasonAtSale=seasonLeagueRecord(p);
    }
    s.loanDecisions.push(entry);
  }
  function loanLeagueRecord(s,p) {
    return Object.fromEntries(['matches','starts','minutes','goals','assists','cleanSheets'].map(key=>[key,loanStat(s,p,key)]));
  }
  function seasonLeagueRecord(p) {
    const stats=p.leagueStats||{},matches=stats.matches??p.appearances??0;
    const record={matches};
    for(const key of ['starts','minutes','goals','assists','cleanSheets'])
      record[key]=stats[key]??(key==='goals'?p.goals:null)??(matches===0?0:null);
    return record;
  }
  function buyLoanPlayer(s, id, expiry = false) {
    const p=player(s,id), loan=p?.loan;
    if(s.pending||(!expiry&&!windowOpen(s))||!loan||loan.purchasePrice==null)return {ok:false,message:'이적시장에 합의된 완전이적 옵션을 행사할 수 있습니다.'};
    if(transferLocked(s,id))return {ok:false,message:transferLockedMessage};
    if(p.club===0&&auctionAvailable(s,0)<loan.purchasePrice)return {ok:false,message:'완전이적 옵션을 행사할 예산이 부족합니다.'};
    const buyer=p.club,price=loan.purchasePrice,owner=loan.owner,assessment=buyoutAssessment(s,p),outgoing=assessment.outgoing;
    if(assessment.reason)return {ok:false,message:'완전 영입 전에 출전 시간·가격·선수단·예산 조건을 충족해야 합니다.'};
    if(buyer!==0){
      const salary=assessment.salary;
      if(outgoing)movePlayer(s,outgoing,-1);
      spendTransferBudget(s,buyer,price);p.salary=salary;
    }
    if(buyer===0)transact(s,-price,'임대 선수 완전 영입');
    else if(owner===0)transact(s,price,'임대 완전이적 옵션 수입');
    receiveTransferIncome(s,owner,price,true);
    if(s.week===s.totalWeeks)settleLoanPromise(s,p);
    recordLoanDecision(s,p,'accepted',buyer===0?'player_choice':'conditions_met');
    p.loan=null;movePlayer(s,p,buyer);p.contract=Math.max(p.contract,s.season+2);
    s.incoming=s.incoming.filter(o=>transferTerms(s,player(s,o.player),s.clubs[o.club],o.cash).ok);
    const text=`${p.name}: ${s.clubs[owner].name} → ${s.clubs[buyer].name} · 합의된 옵션 ${price}억으로 완전이적`;
    recordTransfer(s,p,{text,season:s.season,week:s.week,from:owner,to:buyer,fee:price,player:p.id});s.news.unshift({title:'완전이적 옵션 행사',text,type:'transfer',week:s.week});
    return {ok:true,message:text};
  }
  function exerciseLoanOption(s,id) {
    if(player(s,id)?.club!==0)return {ok:false,message:'완전이적 옵션은 임차 구단이 결정합니다.'};
    return buyLoanPlayer(s,id);
  }
  function aiContractMarket(s) {
    return withMarketMemo(()=>aiContractPass(s));
  }
  function signFreeAgent(s,p,club,squad,salary,years,bonus,reason) {
    const training=trainingCompensation(s,p,club.id), cost=round(bonus+(training?.fee||0));
    spendTransferBudget(s,club.id,cost);
    if(training) { if(training.club===0)transact(s,training.fee,training.label+' 수입'); else receiveTransferIncome(s,training.club,training.fee); }
    movePlayer(s,p,club.id); p.salary=salary; p.contract=s.season+years; p.promised='rotation'; p.morale=75;
    squad.push(p);
    const text=`${p.name} → ${club.name} · FA 영입 · 계약 보너스 ${bonus}억${training ? ` · ${training.label} ${training.fee}억 → ${s.clubs[training.club].name}` : ''} · 주급 ${salary.toFixed(2)}억${reason?' · '+reason:''}`;
    recordTransfer(s,p,{text,season:s.season,week:s.week,from:-1,to:club.id,fee:bonus,cost,...(reason?{recruitmentReason:reason}:{}),...(training?{compensation:training}:{}),player:p.id});
    s.news.unshift({title:'자유계약 선수의 새 출발',text,type:'transfer',week:s.week});
  }
  function coverVacancies(s,squads,signed) {
    if (!windowOpen(s)) return;
    const byPosition=new Map(), tick=marketTick(s);
    for (const p of s.players) {
      if (p.club!==-1 || !available(p) || p.contractOffer?.expires>=tick || transferLocked(s,p.id)) continue;
      const pos=detail(p).position;
      if (!byPosition.has(pos)) byPosition.set(pos,[]);
      byPosition.get(pos).push({p,rating:ovr(p),bonus:Math.max(1,Math.round(value(p)*.2))});
    }
    for (const candidates of byPosition.values()) candidates.sort((a,b)=>(b.rating-Math.max(0,b.p.age-29))-(a.rating-Math.max(0,a.p.age-29)) || a.p.age-b.p.age);
    for (const club of s.clubs.slice(1)) {
      if ((club.id+tick)%4 || signed.has(club.id) || club.coverSearchTick===tick || reserveName(club.name)) continue;
      const squad=squads[club.id], needs=lineupNeeds(club,squad);
      const noKeeper=!squad.some(p=>p.pos==='GK' && available(p));
      const gap=noKeeper ? ['GK',needs.GK] : Object.entries(needs).filter(([pos,need])=>need.short && (pos==='CB' || pos==='GK' || !squad.some(p=>p.position===pos)))
        .sort(([,a],[,b])=>b.short-a.short)[0];
      if (!gap) continue;
      const [position]=gap, capacity=clubMarketCapacity(s,club), budget=auctionAvailable(s,club.id);
      function findCover(ageException) {
        for (const {p,rating,bonus} of byPosition.get(position)||[]) {
          if (p.club!==-1 || rating>capacity.rating || rating<capacity.level-18) continue;
          const policyScore=directorRecruitment(s,p,club);
          if (ageException ? policyScore!==null || p.age>34 : policyScore===null) continue;
          const salary=wageDemand(s,p,club.id).salary;
          if (salary>capacity.wage || bonus+(trainingCompensation(s,p,club.id)?.fee||0)>budget) continue;
          const out=marketOutgoing(s,club,squad,p);
          const remaining=out?squad.filter(q=>q!==out):squad;
          if (recruitmentScore(s,p,club,remaining,salary,false,capacity,null,policyScore??0)!==null &&
              bonus+(trainingCompensation(s,p,club.id)?.fee||0)<=signingRoom(s,club,remaining,salary,null,out?wage(out):0))
            return {p,salary,bonus,out,ageException};
        }
      }
      let cover=findCover(false);
      if (!cover && noKeeper && !under23Side(club) && ['youth','rebuild'].includes(directorOf(s,club)?.investment))
        cover=findCover(true);
      if (!cover) continue;
      const {p,salary,bonus,out,ageException}=cover;
      if (out) { movePlayer(s,out,-1); squad.splice(squad.indexOf(out),1); }
      const reason=ageException?'GK 선발 공백 · 연령 기준 내 영입 가능한 FA가 없어 1년 긴급 계약':position+' 선발 공백';
      signFreeAgent(s,p,club,squad,salary,ageException||p.age>=31?1:2,bonus,reason);
      club.coverSearchTick=tick;
    }
  }
  function aiContractPass(s){
    if(marketMemo)marketMemo.countBlocks=true;
    if(windowOpen(s)) for(const p of s.players.filter(p=>p.loan?.purchasePrice!=null&&p.club>0&&!transferLocked(s,p.id))) {
      const loan=p.loan, reason=buyoutAssessment(s,p).reason || 'accepted';
      loan.buyoutChecks ||= {}; loan.buyoutChecks[reason]=(loan.buyoutChecks[reason]||0)+1;
      if(reason==='accepted')buyLoanPlayer(s,p.id);
    }
    const squads = clubRosters(s);
    const assessments = new Map();
    function suitors(p, salary) {
      const found = [];
      for (const club of s.clubs.slice(1)) {
        const squad = squads[club.id];
        if (squad.length >= 25) continue;
        let team = assessments.get(club.id);
        // A signing changes the squad. Training compensation also replaces the payee's spending account.
        if (!team || team.count !== squad.length || team.account !== club.marketSpending) {
          team = { count:squad.length, account:club.marketSpending, capacity:clubMarketCapacity(s,club),
            payroll:squad.reduce((sum,q)=>sum+wage(q),0), positions:new Map() };
          assessments.set(club.id,team);
        }
        const score = recruitmentScore(s,p,club,squad,salary,false,team.capacity,team);
        if (score !== null) found.push({club:club.id,score});
      }
      return found.sort((a,b)=>b.score-a.score || a.club-b.club);
    }
    const signedClubs = new Set();
    for (const p of shuffle(s, s.players.filter(p => p.club === -1&&!transferLocked(s,p.id))).sort((a,b) => Number(!!b.contractOffer)-Number(!!a.contractOffer))) {
      if (rng(s) >= .035) continue;
      const salary = wageDemand(s,p).salary, bonus = Math.max(1,Math.round(value(p)*.2));
      const cost = club => bonus + (trainingCompensation(s,p,club)?.fee || 0);
      // A free agent past 29 offers fewer good seasons than a bought player, so each year past 29 costs 1.5 fit points.
      const shortTerm = Math.max(0, p.age - 29) * 1.5;
      const affordable=(id,weekly)=>cost(id)<=signingRoom(s,s.clubs[id],squads[id],weekly);
      const choices = suitors(p,salary).filter(c => c.score > shortTerm * goal(s.clubs[c.club]).faAge * directorPolicy(s,s.clubs[c.club]).faAge && !signedClubs.has(c.club) && affordable(c.club,salary));
      const promised = p.contractOffer?.expires >= marketTick(s) && !signedClubs.has(p.contractOffer.club) && affordable(p.contractOffer.club,p.contractOffer.salary) && recruitmentScore(s,p,s.clubs[p.contractOffer.club],squads[p.contractOffer.club],p.contractOffer.salary) !== null && {club:p.contractOffer.club};
      if ((!choices.length && !promised) || rng(s) >= .35) continue;
      const choice = promised || choices[Math.floor(rng(s) * Math.min(6,choices.length))];
      const agreed = promised ? p.contractOffer.salary : salary, years=promised?p.contractOffer.years:(p.age>=31?1:2);
      signFreeAgent(s,p,s.clubs[choice.club],squads[choice.club],agreed,years,bonus);
      signedClubs.add(choice.club);
    }
    coverVacancies(s,squads,signedClubs);
    assessments.clear(); // A vacancy signing can swap two players without changing the squad size.
    let offers = 0;
    for (const p of squads[0]) {
      if (p.contractOffer && (!outsideOffer(s,p))) delete p.contractOffer;
      if (p.loan || p.contract > s.season+1 || marketTick(s)-(p.renewedAt??0)<12 || outsideOffer(s,p) || offers >= 2 || rng(s) >= .2) continue;
      const salary = round(Math.max(wage(p)*1.1,marketWage(p)*(1.15+rng(s)*.35))), choices = suitors(p,salary);
      if (!choices.length) continue;
      const buyer = choices[Math.floor(rng(s)*Math.min(6,choices.length))].club;
      p.contractOffer = {club:buyer,salary,years:p.age>=31?2:3,expires:marketTick(s)+6}; offers++;
      s.news.unshift({title:'계약 만료 예정 선수에게 외부 제안',text:`${s.clubs[buyer].name}: ${p.name}에게 만료 후 ${p.contractOffer.years}년 계약·주급 ${salary.toFixed(2)}억 제안. 재계약 요구액에 반영됩니다.`,type:'transfer',week:s.week});
    }
    s.incoming=s.incoming.filter(o=>{const p=player(s,o.player),club=s.clubs[o.club];return p?.club===0&&club&&transferTerms(s,p,club,o.cash,roster(s,club.id),p.id).ok;});
  }
  function advanceSummerWeek(s) {
    if (s.pending || !summerOpen(s)) return {ok:false,message:'시즌 종료 후 최대 4주 동안 여름 시장을 진행할 수 있습니다.'};
    recordCountryIncome(s);
    aiTransfers(s); settleAIWeeklyFinances(s); s.summerWeek = (s.summerWeek || 0) + 1;
    s.players.forEach(p => recoverPlayer(p));
    const salary=weeklyWages(s), upkeep=facilityUpkeep(s), cost=round(salary+upkeep);
    transact(s,-salary,`여름 시장 ${s.summerWeek}주차 주급`);
    if(upkeep)transact(s,-upkeep,'시설 유지비');
    if(s.youthMacroEnabled===true) runYouthMacro(s);
    fixLineups(s); makeOffer(s); s.news=s.news.slice(0,30);
    return {ok:true,message:`여름 시장 ${s.summerWeek}/4주 진행 · 운영비 ${cost.toFixed(2)}억 · 이적 소식과 계약 제안을 확인하세요.`};
  }
  function playWeek(s) {
    captureMarketOpening(s);
    if (s.week >= s.totalWeeks) return null;
    if (s.pending) { s.pending.minute ??= 45; s.pending.auto = true; while (s.pending.minute < 90) advanceMinute(s); }
    if (!s.pending) fixLineups(s);
    // Reuse this week's squads only until transfers; no persistent cache to invalidate.
    const squads = clubRosters(s);
    const slots=fixtureSlots(s.fixtures[s.week]),slot=s.weekSlot||0;
    const results = slots[slot].map(([h, a]) => {
      if (s.pending && (h === 0 || a === 0)) {
        return s.pending.half;
      }
      return simulateManaged(s, h, a, squads);
    });
    results.forEach(m => applyMatch(s, m, squads));
    s.pending = null;
    const mine = results.find(m => m.h === 0 || m.a === 0);
    const previous=s.lastMatch?.week===s.week&&!s.lastMatch.rest?s.lastMatch:null;
    const featured = mine || previous || { h: 0, a: 0, hg: 0, ag: 0, homeXg: 0, awayXg: 0, possession: 50, shots: [0, 0], events: [], week: s.week, season: s.season, rest: true };
    s.weekHomeGames=(s.weekHomeGames||0)+Number(mine?.h===0);
    results.forEach(m => { if (m.h !== 0 && m.a !== 0) { m.events = []; delete m.playerStats; delete m.lastAction; } });
    s.results.push(...results); s.lastMatch = featured;
    if(slot+1<slots.length){s.weekSlot=slot+1;return nextFixture(s)?featured:playWeek(s);}
    const playedClubs = new Set(slots.flatMap(round=>round.flatMap(([h,a])=>[h,a])));
    s.players.filter(p => p.club >= 0 && !playedClubs.has(p.club)).forEach(p => recoverPlayer(p));
    const revenue=round(weeklyIncome(s)+homeGate(s)*s.weekHomeGames), salary=weeklyWages(s), upkeep=facilityUpkeep(s), net=round(revenue-salary-upkeep);
    transact(s,revenue,s.weekHomeGames?'홈 경기 수입 + 방송권·스폰서':'방송권 + 스폰서');transact(s,-salary,'선수 및 스태프 주급');
    if(upkeep)transact(s,-upkeep,'시설 유지비');
    s.weekSlot=0;delete s.weekHomeGames;s.week++;
    processCups(s);
    const aiHomeGames=new Uint8Array(s.clubs.length);
    for(const round of slots)for(const [home] of round)aiHomeGames[home]++;
    settleAIWeeklyFinances(s,aiHomeGames);
    s.cupResults.filter(m => m.season === s.season && m.week === s.week).forEach(m => { playedClubs.add(m.h); playedClubs.add(m.a); });
    train(s);
    s.academy.forEach(recoverPlayer);
    s.aiAcademy?.forEach(recoverPlayer);
    playYouthLeague(s);
    if (playedClubs.has(0)) s.scouting.forEach(r => { r.remaining = Math.max(0, r.remaining - 1); });
    s.clubs.slice(1).filter(c => playedClubs.has(c.id)).forEach(c => c.scouting?.forEach(r => { r.remaining = Math.max(0, r.remaining - 1); }));
    const { rank, size } = leaguePosition(s, 0);
    s.confidence = clamp(s.confidence + (rank <= s.target ? 2 : -2) - (s.budget < 0 ? 4 : 0), 0, 100);
    s.news.unshift(!featured.rest ? { title: `${s.week}주차 경기 종료`, text: `${s.clubs[featured.h].name} ${featured.hg} : ${featured.ag} ${s.clubs[featured.a].name} · 주간 수지 ${net >= 0 ? '+' : ''}${net}억`, type: 'match', week: s.week } : { title: `${s.week}주차 휴식`, text: `${s.clubs[0].name}은 이번 주 리그 경기가 없습니다. 회복과 컵 준비에 집중했습니다 · 주간 수지 ${net >= 0 ? '+' : ''}${net}억`, type: 'club', week: s.week });
    if (s.week === s.totalWeeks) {
      const prizeFactor={1:1,2:.5,3:.3,4:.2};
      const rankPrize=(tier,field,place)=>round((15+Math.max(0,field-place)*5)*prizeFactor[tier]);
      const prize=rankPrize(s.leagues[s.clubs[0].league].tier,size,rank);
      settleLowerSupport(s);
      for(const [li,league] of s.leagues.entries())for(const group of leagueGroups(s,li)) {
        group.forEach((club,i)=>{
          if(!club.id)return;
          const amount=rankPrize(league.tier,group.length,i+1);
          receiveTransferIncome(s,club.id,amount);club.marketSpending.rankPrize=amount;
        });
      }
      transact(s, prize, '리그 순위 상금');
      s.news.unshift({ title: `${s.season} 시즌 ${rank}위로 마무리`, text: `시즌 상금 ${prize}억 원이 지급되었습니다. 새 시즌에 다시 도전하세요.`, type: 'club', week: s.week });
    }
    aiTransfers(s);
    if(s.youthMacroEnabled===true) runYouthMacro(s);
    fixLineups(s); makeOffer(s); s.news = s.news.slice(0, 30);
    if(s.week===s.totalWeeks) recordCountryIncome(s);
    if(s.week%4===0)captureYouthGrowth(s);
    return featured;
  }
  function loanPromisePenalty(s,p) {
    const loan = p.loan;
    if (!loan || loan.until > s.season + 1 || !loan.minutes || !loan.penaltyPercent || !loan.fee) return 0;
    const played = loanStat(s,p,'minutes');
    return played >= loan.minutes ? 0 : round(loan.fee * loan.penaltyPercent / 100);
  }
  function settleLoanPromise(s,p) {
    const loan=p.loan, penalty=loanPromisePenalty(s,p);
    if (!penalty) return;
    const played=loanStat(s,p,'minutes');
    recordPlayerCost(p,p.club,'otherPaid',penalty);
    recordPlayerCost(p,loan.owner,'otherReceived',penalty);
    spendTransferBudget(s,p.club,penalty);
    if(loan.owner===0)transact(s,penalty,`${p.name} 임대 출전 약속 위약금`);
    else receiveTransferIncome(s,loan.owner,penalty);
    s.news.unshift({title:'임대 출전 약속 미달',text:`${s.clubs[p.club].name}: ${p.name} 리그 ${played}/${loan.minutes}분 · 임대료 ${loan.penaltyPercent}% 위약금 ${penalty}억 지급`,type:'transfer',week:s.week});
  }
  function settleLoanPromises(s) {
    for (const p of s.players) settleLoanPromise(s,p);
  }
  function expectedLeagueRanks(s, squads) {
    const expected=new Map();
    s.leagues.forEach((league,li)=>leagueGroups(s,li).forEach(clubs=>{
      const size=clubs.length;
      clubs.map(club=>{
        const squad=squads[club.id], top=squad.slice().sort((a,b)=>ovr(b)-ovr(a)).slice(0,18);
        const quality=top.reduce((n,p)=>n+ovr(p),0)/Math.max(1,top.length);
        const payroll=squad.reduce((n,p)=>n+wage(p),0);
        const previous=club.lastSeason?.league===li ? (size+1-club.lastSeason.rank)/size*2 : 0;
        return {club,score:quality+Math.log1p(payroll)*1.5+previous};
      }).sort((a,b)=>b.score-a.score||a.club.id-b.club.id).forEach((entry,i)=>expected.set(entry.club.id,i+1));
    }));
    return expected;
  }
  const INVESTMENT_STYLES = {
    balanced:{label:'균형',buy:1,bid:0,maxAge:34,faAge:1,academy:3},
    winNow:{label:'윈나우',buy:1.3,bid:.025,maxAge:34,faAge:.6,academy:2},
    rebuild:{label:'리빌딩',buy:.7,bid:-.01,maxAge:25,faAge:1.3,academy:3},
    youth:{label:'유스 중심',buy:.85,bid:0,maxAge:21,faAge:1.7,academy:4},
    value:{label:'가치 투자',buy:1.05,bid:-.025,maxAge:34,faAge:1,academy:3},
  };
  const DIRECTOR_REASONS={initial:'최초 선임',relegation:'1부 강등',promotion:'승격',financial_crisis:'재정 위기',golden_generation:'황금세대',midtable_stagnation:'상위권 구단의 장기 중위권',missed_targets:'2시즌 연속 목표 미달'};
  const DIRECTOR_METRICS=['attempts','signings','ageTotal','u23','u21','paid','fees','paidFees','paidValue','fa','loans','sales','salesFees','olderSales','academyPromotions'];
  const directorOf=(s,club)=>club?.id>0?s.directors?.[club.directorId-1]||null:null;
  const directorPolicy=(s,club)=>INVESTMENT_STYLES[directorOf(s,club)?.investment]||INVESTMENT_STYLES.balanced;
  const directorBidFactor=(s,club)=>1+directorPolicy(s,club).bid+(65-(directorOf(s,club)?.ability||65))*.0004;
  function directorActivity(s,club){
    if(club.directorActivity?.season!==s.season||club.directorActivity.directorId!==club.directorId)club.directorActivity={season:s.season,directorId:club.directorId,...Object.fromEntries(DIRECTOR_METRICS.map(k=>[k,0]))};
    return club.directorActivity;
  }
  function domesticLowerSeller(s,buyer,seller) {
    if (!buyer || !seller) return false;
    const from=s.leagues[seller.league],to=s.leagues[buyer.league];
    return from.flag===to.flag && from.tier>to.tier;
  }
  function countDomesticSearch(activity,key) {
    const counts=activity.domesticSearch ||= {shortlisted:0,bids:0,signed:0};
    counts[key]++;
  }
  function goldenGeneration(s,club,squad){
    const standard=Math.max(80,squad.reduce((n,p)=>n+ovr(p),0)/Math.max(1,squad.length)+8);
    return [...squad,...(s.aiAcademy||[]).filter(p=>p.academyClub===club.id)].filter(p=>!p.loan&&p.age<=21&&p.potential>=standard&&p.potential-ovr(p)>=5).length>=3;
  }
  function directorSituation(s,club,context){
    if(context.oldTier===1&&context.newTier>1)return {reason:'relegation',preferred:['rebuild','value']};
    const squad=context.squad||[];
    if(context.crisis){
      const veterans=squad.filter(p=>!p.loan && p.age>=29);
      const ages=squad.map(p=>p.age).sort((a,b)=>a-b);
      const medianAge=(ages[(ages.length-1)>>1]+ages[ages.length>>1])/2;
      if(medianAge>=29 && veterans.length>=3 && veterans.reduce((sum,p)=>sum+wage(p),0)>squad.reduce((sum,p)=>sum+wage(p),0)*.5)
        return {reason:'financial_crisis',preferred:['rebuild','balanced'],detail:'선수단 나이 중앙값이 29세 이상이고 베테랑 주급이 절반을 넘었습니다.'};
      return {reason:'financial_crisis',preferred:['value']};
    }
    // A promotion earns continuity. Insolvency is assessed separately, including the new tier's grant.
    if(context.newTier<context.oldTier)return null;
    if(context.golden&&!club.directorGoldenGeneration){
      const young=squad.filter(p=>!p.loan && p.age<=23);
      if(young.length>=11 && Object.values(lineupNeeds(club,squad)).some(need=>need.short))
        return {reason:'golden_generation',preferred:['balanced'],detail:'이미 23세 이하 선수가 11명 이상이고 선발 공백이 있어 현 전력 보강을 병행합니다.'};
      return {reason:'golden_generation',preferred:['youth']};
    }
    if(club.directorMidtableSeasons>=3){
      const starters=new Set(club.lineup);
      if(squad.filter(p=>starters.has(p.id)&&p.age>=30).length>=5)
        return {reason:'midtable_stagnation',preferred:['rebuild'],detail:'선발 중 30세 이상이 5명 이상이어서 세대교체를 선택했습니다.'};
      return {reason:'midtable_stagnation',preferred:['winNow']};
    }
    if(club.directorPoorSeasons>=2)return {reason:'missed_targets',preferred:context.golden?['youth']:['balanced','rebuild','value']};
    return null;
  }
  function appointDirector(s,club,situation,season){
    const previous=directorOf(s,club),keys=Object.keys(INVESTMENT_STYLES);
    const choices=[...keys.map(investment=>({investment,ability:55+Math.floor(rng(s)*31)})),...s.directors.filter(d=>d.career.at(-1)?.to!==undefined).slice(-20).map(person=>({investment:person.investment,ability:person.ability,person}))].map(c=>({...c,score:(situation.preferred.includes(c.investment)?8:0)+c.ability*.04+(c.person?.football===club.style?1:0)+rng(s)*3})).sort((a,b)=>b.score-a.score);
    const chosen=choices[0];
    let football=chosen.person?.football||previous?.football||club.style;
    const opposition=previous&&((previous.investment==='winNow'&&['rebuild','youth'].includes(chosen.investment))||(chosen.investment==='winNow'&&['rebuild','youth'].includes(previous.investment)));
    if(!chosen.person&&opposition&&rng(s)<.65){const alternatives=['점유','압박','역습','수비'].filter(x=>x!==football);football=alternatives[Math.floor(rng(s)*alternatives.length)];}
    if(previous)previous.career.at(-1).to=season-1;
    const director=chosen.person||{id:s.directors.length+1,name:randomName(s,s.leagues[club.league].flag),football,investment:chosen.investment,ability:chosen.ability,career:[]};
    if(!chosen.person)s.directors.push(director);
    director.career.push({club:club.id,from:season,played:0,points:0,bestRank:null,seasons:0,targetsMet:0,spent:0,sales:0,promotions:0,relegations:0});
    club.directorId=director.id;club.style=football;club.directorPoorSeasons=0;club.directorMidtableSeasons=0;
    const fee=previous?round(Math.min(clubMarketFinances(s,club).budget,clubMarketFinances(s,club).standardGrant*.002*director.ability/65)):0;
    if(fee)spendTransferBudget(s,club.id,fee);
    if(previous){
      s.directorChanges.push({club:club.id,season,previousDirector:previous.id,newDirector:director.id,reason:situation.reason,...(situation.detail?{decisionDetail:situation.detail}:{}),previousInvestment:previous.investment,newInvestment:director.investment,previousFootball:previous.football,newFootball:football,fee});
      s.news.unshift({title:'단장 교체',text:`${club.name}: ${director.name} 단장 선임 · ${DIRECTOR_REASONS[situation.reason]} · ${INVESTMENT_STYLES[previous.investment].label} → ${INVESTMENT_STYLES[director.investment].label} · 축구 철학 ${football}${football!==previous.football?' (변경)':''}`,type:'club',week:0});
    }
    return director;
  }
  function initializeDirectors(s){
    if(s.directorVersion===1&&s.clubs.slice(1).every(c=>c.directorId!==undefined))return;
    s.directors ||= [];s.directorChanges ||= [];s.directorSeasons ||= [];
    // Loading an old save creates personnel once without changing its next match's random state.
    const seed=s.seed,squads=clubRosters(s);
    for(const club of s.clubs.slice(1).filter(c=>c.directorId===undefined)){
      const golden=goldenGeneration(s,club,squads[club.id]);
      const preferred=reserveName(club.name)||golden?['youth']:club.objective==='rebuild'?['rebuild','value']:['title','promotion'].includes(club.objective)?['winNow','value']:[Object.keys(INVESTMENT_STYLES)[club.id%5]];
      appointDirector(s,club,{reason:'initial',preferred},s.season);
      club.directorGoldenGeneration=golden;
      directorActivity(s,club);
    }
    s.seed=seed;s.directorVersion=1;
  }
  function recordDirectorSeasons(s,squads,expected,size){
    const contexts=[], payrolls=clubPayrolls(s), renewals=clubRenewalBonuses(s,s.season+1);
    const lastYear=new Map(s.directorSeasons.filter(r=>r.season===s.season-1).map(r=>[r.club,r]));
    for(const club of s.clubs.slice(1)){
      const d=directorOf(s,club),a=directorActivity(s,club),cap=clubMarketFinances(s,club),rank=club.lastSeason.rank,n=size.get(club.id),band=Math.max(2,Math.round(n*.15));
      const target=club.objective==='title'?3:club.objective==='promotion'?band:club.objective==='stable'?Math.max(Math.ceil(n*.65),expected.get(club.id)+2):n-band;
      const dev=club.development, tracked=club.openingSeason===s.season && !!dev;
      // Require a season of youth playing time plus development or sustained use at the parent.
      const developmentMet=tracked && dev.under23Minutes>=club.played*90*3 &&
        (dev.growth>=3 || (dev.debuts>0 && dev.firstTeamMinutes>=90) || dev.firstTeamMinutes>=450) && club.played>0;
      const assessed=club.objective!=='develop' || tracked;
      const previousReview=lastYear.get(club.id)?.financeReview;
      const underPlan=previousReview?.responsibleDirector===d.id && previousReview.crisis;
      const cashFlow=round(cap.baseBudget+cap.income-cap.spent);
      const improved=cashFlow>=0 || (underPlan && cashFlow>previousReview.cashFlow);
      const met=club.objective==='develop'?!!developmentMet:club.objective==='rebuild'?(underPlan?improved:cap.budget>=cap.standardGrant*.5):rank<=Math.min(n,target);
      if(assessed)club.directorPoorSeasons=met?0:club.directorPoorSeasons+1;
      const origin=LEAGUES[club.origin],established=origin.tier===1&&origin.teams.indexOf(club.name)<4;
      club.directorMidtableSeasons=established&&s.leagues[club.league].tier===1&&rank>Math.ceil(n*.35)&&rank<=n-band?club.directorMidtableSeasons+1:0;
      const row={club:club.id,season:s.season,directorId:d.id,investment:d.investment,football:d.football,objective:club.objective,rank,expectedRank:expected.get(club.id),leagueSize:n,targetMet:met,tier:s.leagues[club.league].tier,cash:cap.budget,baseBudget:cap.baseBudget,...Object.fromEntries(DIRECTOR_METRICS.map(k=>[k,round(a[k])])),...(a.domesticSearch?{domesticSearch:{...a.domesticSearch}}:{})};
      row.assessed=assessed;
      row.lowBudget=cap.budget<cap.standardGrant*.5;
      row.marketOpening=club.marketOpening?.season===s.season?club.marketOpening:null;
      row.marketBlocks=club.marketBlocks?.season===s.season?{...club.marketBlocks.counts}:{};
      row.facilities={...clubFacilities(s,club.id)};
      row.facilityUpkeep=club.marketSpending?.facilityUpkeep||0;
      row.retained=club.marketSpending?.retained||0;
      row.upwardLoans=club.marketSpending?.upwardLoans||0;
      row.upwardLoanFees=club.marketSpending?.upwardLoanFees||0;
      if (club.objective==='develop' && tracked) row.development={...dev};
      s.directorSeasons.push(row);
      const job=d.career.at(-1);job.played+=club.played;job.points+=club.pts;job.bestRank=Math.min(job.bestRank??Infinity,rank);job.seasons++;if(!assessed)job.unassessed=(job.unassessed||0)+1;job.targetsMet+=Number(met);job.spent=round(job.spent+a.fees);job.sales=round(job.sales+a.salesFees);
      contexts.push({club:club.id,oldTier:row.tier,row,payroll:payrolls[club.id],renewals:renewals[club.id],
        underPlan,improved,
        golden:goldenGeneration(s,club,squads[club.id])});
    }
    return contexts;
  }
  function renewalCoverMarket(s) {
    const byPosition=new Map(), locked=lockedTransfers(s);
    for(const p of s.players) if(p.club===-1 && !p.retired && available(p) && !locked.has(p.id) && !(p.contractOffer?.expires>=marketTick(s))) {
      const position=detail(p).position, salary=wageDemand(s,p).salary, bonus=Math.max(1,Math.round(value(p)*.2));
      if(!byPosition.has(position))byPosition.set(position,[]);
      byPosition.get(position).push({p,salary,bonus,rating:ovr(p),cost:bonus+(s.totalWeeks+4)*salary});
    }
    for(const pool of byPosition.values())pool.sort((a,b)=>a.cost-b.cost || b.rating-a.rating || a.p.id-b.p.id);
    return byPosition;
  }
  function settleAIContracts(s,contexts) {
    const squads=clubRosters(s), payrolls=clubPayrolls(s), academies=new Map(), promoted=[];
    for (const p of s.aiAcademy||[]) if (p.age>=17 && p.age<=23 && available(p)) {
      if (!academies.has(p.academyClub)) academies.set(p.academyClub,[]);
      academies.get(p.academyClub).push(p);
    }
    const freeAgents=renewalCoverMarket(s);
    // Freeze the revenue assumptions before any club signs or releases a player.
    const receipts=squads.map((squad,id)=>weeklyIncome(s,false,id,squad));
    for (const context of contexts) {
      const club=s.clubs[context.club], squad=squads[club.id], review=context.row.financeReview;
      const options=squad.filter(p=>!p.loan && p.contract<=s.season).map(p=>({p,terms:contractDemand(s,p,2,p.promised||'rotation')}));
      const wageWeeks=s.totalWeeks+4, salary=payrolls[club.id];
      let projected=seasonCashForecast(s,club,salary,receipts[club.id]);
      for (const {p,terms} of options) projected-=terms.bonus+wageWeeks*(terms.salary-wage(p));
      review.contractForecast=round(projected);
      if(review.contractForecast<0)review.crisis=true;
      review.renewed=0; review.expired=0; review.academyCover=0; review.freeCover=0;
      const investment=directorOf(s,club).investment, average=salary/Math.max(1,squad.length);
      if(projected<0 && options.length) {
        const starters=new Set(club.lineup), academy=academies.get(club.id)||[];
        const youthWeight=investment==='youth'?.85:investment==='rebuild'?.65:investment==='winNow'?.15:.4;
        for (const option of options) {
          const {p,terms}=option, rating=ovr(p);
          const upside=p.age<=23?Math.max(0,knownPotential(p,club)-rating):0;
          option.priority=rating+upside*youthWeight+Number(starters.has(p.id))*(investment==='winNow'?9:5)
            - Math.min(5,terms.salary/Math.max(.04,average))*(investment==='value'?3:1);
        }
        options.sort((a,b)=>a.priority-b.priority||b.terms.salary-a.terms.salary||a.p.id-b.p.id);
        const capacity=clubMarketCapacity(s,club);
        const minimumSize=reserveName(club.name)?Math.min(22,squad.length):16;
        for(const {p,terms} of options) {
          if(projected>=0)break;
          const releasable=team=>team.length>minimumSize && !releaseBlock(s,p,team) &&
            (p.pos!=='GK'||team.filter(q=>q!==p&&q.pos==='GK'&&!q.loan&&available(q)).length>=2);
          const renewalCost=terms.bonus+wageWeeks*terms.salary;
          let coverCost=0;
          if (!releasable(squad)) {
            const floor=ovr(p)-8;
            const youth=review.academyCover<directorPolicy(s,club).academy && academy.filter(q=>q.club===-2 &&
              q.position===p.position && ovr(q)>=floor && wage(q)*wageWeeks<renewalCost).sort((a,b)=>ovr(b)-ovr(a)||a.id-b.id)[0];
            let bestCost=youth?wage(youth)*wageWeeks:renewalCost, free=null;
            for(const offer of freeAgents.get(p.position)||[]) {
              if(offer.cost>=bestCost)break;
              if(offer.p.club!==-1 || offer.rating<Math.max(floor,capacity.level-18) || offer.rating>capacity.rating ||
                 offer.salary>capacity.wage || directorRecruitment(s,offer.p,club)===null || under23Side(club)&&offer.p.age>23)continue;
              const upfront=offer.bonus+(trainingCompensation(s,offer.p,club.id)?.fee||0);
              const cost=upfront+offer.salary*wageWeeks;
              if(cost<bestCost && upfront<=auctionAvailable(s,club.id) && releasable([...squad,offer.p])){free=offer;bestCost=cost;}
            }
            if(free) {
              signFreeAgent(s,free.p,club,squad,free.salary,1,free.bonus,'만기 선수 대체 · 포지션 유지 및 시즌 지출 절감');
              review.freeCover++; coverCost=bestCost;
            } else if(youth && releasable([...squad,youth])) {
              youth.club=club.id; youth.signedTier=s.leagues[club.league].tier; delete youth.academyClub; youth.contract=Math.max(youth.contract,s.season+3);
              youth.history||=[]; youth.transferListed=false; squad.push(youth); promoted.push(youth);
              directorActivity(s,club).academyPromotions++; review.academyCover++; coverCost=bestCost;
            } else continue;
          }
          movePlayer(s,p,-1); squad.splice(squad.indexOf(p),1);
          projected+=renewalCost-coverCost; review.expired++;
        }
      }
      for (const {p,terms} of options) if(p.club===club.id) {
        applyContractRenewal(s,p,terms.salary,terms.endYear,p.promised||'rotation'); review.renewed++;
      }
      review.afterContracts=round(projected);
    }
    leaveAIAcademy(s,promoted,[]);
    payrollNorms.delete(s);
    return promoted;
  }
  function reviewDirectors(s,contexts,squads){
    const totals=s.leagues.map(()=>({wages:0,players:0}));
    for(const club of s.clubs)for(const p of squads[club.id]) {
      totals[club.league].wages+=wage(p);totals[club.league].players++;
    }
    for(const context of contexts){
      const club=s.clubs[context.club],d=directorOf(s,club),newTier=s.leagues[club.league].tier;
      const job=d.career.at(-1);job.promotions+=Number(newTier<context.oldTier);job.relegations+=Number(newTier>context.oldTier);
      const opening=clubMarketFinances(s,club),grant=opening.baseBudget;
      const recurring=weeklyIncome(s,false,club.id,squads[club.id]);
      const projectedClosing=seasonCashForecast(s,club,context.payroll,recurring,context.renewals,opening);
      const funds=round(opening.rawCash-context.renewals);
      const weeklyGap=round(context.payroll-recurring);
      const liquidityCrisis=context.row.lowBudget && (funds<4*Math.max(0,weeklyGap) ||
        context.declining && weeklyGap>0 && funds<weeklyGap*s.totalWeeks);
      const crisis=projectedClosing<0 || liquidityCrisis;
      const accounts=context.row.accounts, cashFlow=round(accounts.closingCash-accounts.openingCarry);
      const review=context.row.financeReview={nextGrant:grant,weeklyPayroll:context.payroll,weeklyIncome:recurring,renewals:round(context.renewals),closingCash:accounts.closingCash,cashFlow,projectedClosing,crisis};
      if(crisis){
        club.crisisPayroll={season:s.season,cap:recurring};
        const stats=totals[club.league],average=stats.wages/Math.max(1,stats.players);
        const listed=squads[club.id].filter(p=>!p.loan&&wage(p)>average).sort((a,b)=>wage(b)-wage(a)||a.id-b.id).slice(0,2);
        for(const p of listed)p.transferListed=true;
        context.row.financeReview.listed=listed.map(p=>p.id);
      } else delete club.crisisPayroll;
      const situation=directorSituation(s,club,{...context,crisis:crisis&&context.underPlan&&!context.improved,newTier,squad:squads[club.id]});
      if(situation&&(s.season-job.from>=2||['relegation','golden_generation'].includes(situation.reason))&&!(situation.reason==='golden_generation'&&situation.preferred.includes(d.investment)))appointDirector(s,club,situation,s.season);
      review.responsibleDirector=club.directorId;
      club.directorGoldenGeneration=context.golden;
      directorActivity(s,club);
      if(directorOf(s,club).investment==='rebuild')for(const p of squads[club.id])if(p.age>=29&&!p.loan&&canRelease(s,p.id,squads[club.id]))p.transferListed=true;
    }
  }
  function directorSaleFactor(s,p){
    const type=directorOf(s,s.clubs[p.club])?.investment;
    return type==='rebuild'&&p.age>=29?.8:type==='winNow'&&p.age<=23?.9:['youth','rebuild'].includes(type)&&p.age<=21?1.12:type==='value'?1.03:1;
  }
  function directorRecruitment(s,p,club,cash=0){
    const d=directorOf(s,club),policy=directorPolicy(s,club);
    if(p.age>policy.maxAge)return null;
    if(d?.investment==='value'&&cash>assessedMarketValue(p,club)*1.15)return null;
    return d?.investment==='winNow'?(p.age>=24&&p.age<=30?2:0):['rebuild','youth'].includes(d?.investment)?2:d?.investment==='value'?(p.contract<=s.season+1||p.transferListed?2:0):0;
  }
  // Season goals steer how an AI club trades: how often it shops, how much it pays, how readily it sells and how it
  // weighs ageing free agents (faAge scales the per-year penalty past 29).
  const OBJECTIVES = {
    title:     { buy:1.5, haggle:.05,  sell:1,  faAge:.5 },
    promotion: { buy:1.5, haggle:.05,  sell:1,  faAge:.5 },
    stable:    { buy:1,   haggle:0,    sell:1,  faAge:1 },
    survival:  { buy:1,   haggle:0,    sell:1,  faAge:1 },
    rebuild:   { buy:.5,  haggle:-.03, sell:.8, faAge:1 },
    develop:   { buy:.8,  haggle:0,    sell:1,  faAge:1.5 },
  };
  const goal = club => OBJECTIVES[club.objective] || OBJECTIVES.stable;
  function assignClubObjectives(s, snapshotOnly=false) {
    const expected = expectedLeagueRanks(s, clubRosters(s)), size = new Map();
    s.leagues.forEach((l, li) => leagueGroups(s, li).forEach(group => group.forEach(c => size.set(c.id, group.length))));
    for (const club of s.clubs.slice(1)) {
      const tier = s.leagues[club.league].tier, rank = expected.get(club.id), n = size.get(club.id), band = Math.max(2, Math.round(n * .15));
      const cap = clubMarketFinances(s, club);
      if (club.openingSeason!==s.season && !club.played && s.week===0) {
        club.openingSeason=s.season;
        club.openingExpectedRank=rank;
        if (reserveName(club.name)) club.development={under23Minutes:0,growth:0,debuts:0,firstTeamMinutes:0};
      }
      if (snapshotOnly) continue;
      club.objective = reserveName(club.name) ? 'develop' : cap.budget < cap.standardGrant * .5 ? 'rebuild'
        : tier === 1 ? (rank <= 3 ? 'title' : rank > n - band ? 'survival' : 'stable')
        : rank <= band ? 'promotion' : rank > n - band ? 'survival' : 'stable';
    }
  }
  function coachMarket(s) {
    const recent=new Map(), free=new Map();
    for (const row of s.coachSeasons) {
      if (row.expectationSource!=='opening' || row.played<8) continue;
      const results=recent.get(row.coachId) || [];
      results.push((row.expectedRank-row.rank)/row.leagueSize);
      if (results.length>3) results.shift();
      recent.set(row.coachId,results);
    }
    function release(coach) {
      const job=coach.career.at(-1);
      const prior=recent.get(coach.id);
      let games=0, points=0, experience=0;
      for (const j of coach.career) {
        games+=j.played; points+=j.points; experience+=j.to-j.from+1;
      }
      const performance=prior ? clamp(10*prior.reduce((a,b)=>a+b,0)/prior.length,-3,3)
        : games>=8 ? clamp((points/games-1.3)*2,-2,2) : 0;
      free.set(coach.id,{...coach,preferences:coachPreferences(coach),previousClub:job.club,experience,performance});
    }
    for (const coach of s.coaches) if (coach.career.at(-1)?.to!==undefined) release(coach);
    return {free,release};
  }
  function coachCandidates(s,club,squad,market) {
    const capacity=clubMarketFinances(s,club), philosophy=AI_STYLES[club.style];
    const distance=preferences=>COACH_AXES.reduce((sum,key)=>sum+Math.abs(philosophy[key]-preferences[key]),0)/8;
    const feeFor=ability=>round(Math.max(.1,capacity.standardGrant*.008*ability/65));
    const available=[];
    for (const coach of market.free.values()) {
      if (feeFor(coach.ability)>capacity.budget) continue;
      const domestic=s.leagues[s.clubs[coach.previousClub].league].flag===s.leagues[club.league].flag;
      const score=(1-distance(coach.preferences))*3+Number(coach.style===club.style)+coach.performance+
        (coach.ability-65)*.08+Math.min(3,coach.experience)*.25+Number(domestic)*.75;
      // Equal qualifications rotate by vacancy instead of favouring registration order.
      const tie=Math.imul(coach.id ^ Math.imul(club.id+s.season,2654435761),2246822519)>>>0;
      const place=available.findIndex(x=>score>x.score || score===x.score && tie>x.tie);
      if (place>=0) available.splice(place,0,{coach,score,tie});
      else if (available.length<4) available.push({coach,score,tie});
      if (available.length>4) available.pop();
    }
    const styles=Object.keys(AI_STYLES), offset=(club.id+s.season)%styles.length;
    const fresh=[club.style,...styles.slice(offset),...styles.slice(0,offset)].filter((style,i,a)=>a.indexOf(style)===i).slice(0,3).map((style,i)=>({id:null,name:randomName(s,s.leagues[club.league].flag),style,ability:55+(club.id*7+s.season*3+i*11)%31,career:[]}));
    return [...available.map(x=>x.coach),...fresh].map(coach=>{
      const style=coach.style;
      const preferences=coach.preferences || coachPreferences({...coach,id:s.coaches.length+1});
      const tactics={...club.tactics,...AI_STYLES[style],...preferences,preset:style}, pool=squad.slice(), slots=SLOTS[tactics.formation];
      let fit=0, outOfPosition=0;
      for(const slot of slots){
        let best=-1,score=-Infinity;
        for(let i=0;i<pool.length;i++){
          const availability=pool[i].injury>3?.85:1;
          const current=tacticalValue(pool[i],slot,tactics)*suitability(pool[i],slot)*availability;
          if(current>score){best=i;score=current;}
        }
        if(best<0)break;
        outOfPosition+=Number(detail(pool[best]).position!==slot);
        fit+=score;pool.splice(best,1);
      }
      const fee=feeFor(coach.ability), experience=coach.experience||0, performance=coach.performance||0;
      const squadFit=round(fit/11), coverage=round(-outOfPosition*.65);
      return {...coach,preferences,fee,squadFit,coverage,performance:round(performance),score:round(squadFit+coverage+(1-distance(preferences))*3+(style===club.style?1:0)+(coach.ability-65)*.08+Math.min(3,experience)*.25+performance-fee/Math.max(1,capacity.standardGrant)*10)};
    }).filter(c=>c.fee<=capacity.budget).sort((a,b)=>b.score-a.score||a.style.localeCompare(b.style,'ko'));
  }
  function nextSeason(s, report) {
    const steps = seasonSteps(s);
    let step = steps.next();
    while (!step.done) { report?.(step.value); step = steps.next(); }
    return step.value;
  }
  function* seasonSteps(s) {
    if (s.week !== s.totalWeeks || s.pending) return false;
    captureYouthGrowth(s);
    recordCountryIncome(s);
    yield '이적시장 입찰을 정산하고 있습니다.';
    processTransferAuctions(s,true);
    yield '최종 순위와 승격·강등을 확정하고 있습니다.';
    for(const p of s.players) {
      if(p.club>=0 && !p.retired) {
        p.lastMarketMinutes = {season:s.season,minutes:p.leagueStats?.minutes||0};
      }
    }
    const qualification = europeanOrder(s), lowerQualification=lowerQualifiers(s);
    const squads=clubRosters(s);
    const hasOpening=club=>club.openingSeason===s.season && Number.isInteger(club.openingExpectedRank);
    const expected=s.clubs.slice(1).every(hasOpening)?new Map():expectedLeagueRanks(s,squads);
    for (const club of s.clubs.slice(1)) if (hasOpening(club)) expected.set(club.id,club.openingExpectedRank);
    // Ranks and sizes are per regional group, matching how grouped leagues promote and relegate.
    const groupSize = new Map();
    s.leagues.forEach((league, li) => {
      const groups = leagueGroups(s, li);
      groups.forEach((group, gi) => group.forEach((c, i) => {
        groupSize.set(c.id, group.length);
        c.lastSeason = { season: s.season, league: li, rank: i + 1, played: c.played, pts: c.pts, ga: c.ga };
        (c.recordSeasons ||= []).push(seasonRecord(s, c, i + 1, groups.length > 1 ? gi + 1 : null));
      }));
    });
    s.reserveSeasons ||= [];
    // Older, partly played saves have only season-end totals and are marked separately.
    for(const club of s.clubs.filter(c=>reserveName(c.name))){
      const squad=squads[club.id];
      s.reserveSeasons.push({club:club.id,season:s.season,players:squad.length,under23:squad.filter(p=>p.age<=23).length,over30:squad.filter(p=>p.age>=31).length,under23Minutes:club.development?.under23Minutes ?? squad.filter(p=>p.age<=23).reduce((n,p)=>n+(p.leagueStats?.minutes||0),0),developmentTracked:!!club.development,debuts:club.development?.debuts??0,firstTeamMinutes:club.development?.firstTeamMinutes??0,growth:club.development?.growth??0,promoted:s.transfers.filter(t=>t.season===s.season&&t.from===club.id&&t.text.startsWith('[1군 승격]')).length});
    }
    s.coachSeasons ||= [];
    for(const club of s.clubs.slice(1)){
      const coach=s.coaches[club.coachId-1], job=coach?.career.at(-1);
      if(job){job.played+=club.played;job.points+=club.pts;job.bestRank=Math.min(job.bestRank??Infinity,club.lastSeason.rank);}
      s.coachSeasons.push({club:club.id,coachId:club.coachId,season:s.season,leagueSize:groupSize.get(club.id),rank:club.lastSeason.rank,expectedRank:expected.get(club.id),expectationSource:hasOpening(club)?'opening':'legacy_estimate',objective:club.objective,coachStyle:club.coachStyle,coachSince:club.coachSince,formation:club.tactics.formation,tactics:Object.fromEntries(COACH_AXES.map(key=>[key,club.tactics[key]])),pts:club.pts,played:club.played});
    }
    withMarketMemo(()=>{
      for(const p of s.players.filter(p=>p.loan?.purchasePrice!=null&&(p.loan.until<=s.season+1||p.loan.academy&&p.age>=23))){
        const reason=p.club===0?'player_declined':buyoutAssessment(s,p).reason;
        if(!reason && buyLoanPlayer(s,p.id,true).ok)continue;
        recordLoanDecision(s,p,'rejected',reason||'not_evaluated');
      }
    });
    settleLoanPromises(s);
    const directorContexts=recordDirectorSeasons(s,clubRosters(s),expected,groupSize);
    carryAIMarketBudgets(s,directorContexts);
    updateLeaguePrestige(s);
    updateCountryFinances(s);
    migrateContractTiers(s);
    const topCommercial=new Map(s.clubs.filter(c=>s.leagues[c.league].tier===1).map(c=>[c.id,commercialBonus(s,c.id,squads[c.id])]));
    resolvePromotions(s);
    const closingByClub=new Map(directorContexts.map(c=>[c.club,c]));
    const relegated=new Set();
    for(const club of s.clubs) {
      const tier=s.leagues[club.league].tier,context=closingByClub.get(club.id),account=context?.row.accounts;
      if (tier===1 || club.parachute && --club.parachute.left<=0)delete club.parachute;
      if(topCommercial.has(club.id)&&tier===2){
        club.parachute={left:2,amount:topCommercial.get(club.id)};relegated.add(club.id);
      }
      if(account && tier<context.oldTier){
        const threshold=-2*annualMarketGrant(s,club).total;
        const issued=round(Math.max(0,threshold-club.marketSpending.carryover));
        if(issued){
          club.debt=round((club.debt||0)+issued);
          club.marketSpending.carryover=round(club.marketSpending.carryover+issued);
          Object.assign(account,{debtIssued:issued,debt:club.debt,nextCarry:club.marketSpending.carryover});
        }
      }
    }
    for(const p of s.players)if(relegated.has(p.loan?.owner??p.club)&&p.signedTier===1){
      p.salary=round(Math.min(wage(p),Math.max(wage(p)*.75,marketWage(p)*.7)));
      p.morale=clamp(p.morale-5,0,100);
    }
    const grant = boardGrant(s);
    const finishedSeason = s.season;
    const offseasonWeeks = 52 - s.totalWeeks - (s.summerWeek || 0);
    s.season++; s.week = 0; s.weekSlot = 0; s.calendarVersion = CURRENT_CALENDAR; s.summerWeek = 0; transact(s, grant, '새 시즌 구단 지원금'); openAISeasonFinances(s); s.results = []; s.lastMatch = null;
    // The review must use the home fixtures of the new division after promotion or relegation.
    const scheduledClubCount=s.clubs.length;
    s.fixtures=schedule(s.clubs,s.leagues,s.calendarVersion); s.totalWeeks=s.fixtures.length;
    reviewDirectors(s,directorContexts,clubRosters(s));
    const finishedTiers=new Map(directorContexts.map(c=>[c.club,c.oldTier]));
    yield '감독 인사와 선수 계약·임대 복귀를 처리하고 있습니다.';
    const market=coachMarket(s);
    for (const club of s.clubs.slice(1)) {
      const size=groupSize.get(club.id), rank=club.lastSeason.rank, expectedRank=expected.get(club.id), gap=rank-expectedRank;
      const relegated=s.leagues[club.league].tier>finishedTiers.get(club.id);
      const stayedUp=club.objective==='survival' && !relegated;
      const comparable=club.openingSeason===finishedSeason;
      const missedExpectation=comparable && gap>0 && (rank>Math.ceil(size*.75) || gap>=Math.max(3,Math.ceil(size*.2)));
      const poor=club.lastSeason.played>=8 && !stayedUp && (relegated || missedExpectation);
      club.coachPoorSeasons = poor ? (club.coachPoorSeasons || 0) + 1 : 0;
      const severe=comparable&&!stayedUp&&club.lastSeason.played>=8&&gap>=Math.max(7,Math.ceil(size*.4));
      if (club.coachPoorSeasons < 2 && !severe || finishedSeason - (club.coachSince ?? finishedSeason) + 1 < 2) continue;
      const candidates=coachCandidates(s,club,squads[club.id],market);if(!candidates.length)continue;
      const chosen=candidates[0], previousStyle=club.coachStyle, previousCoach=s.coaches[club.coachId-1], top=squads[club.id].slice().sort((a,b)=>ovr(b)-ovr(a)).slice(0,18);
      const squadStats=Object.fromEntries(['passing','vision','stamina','acceleration'].map(key=>[key,round(top.reduce((n,p)=>n+detail(p).attributes[key],0)/Math.max(1,top.length))]));
      s.coachChanges ||= [];
      previousCoach.career.at(-1).to=finishedSeason;
      market.release(previousCoach);
      if(!chosen.id){
        chosen.id=s.coaches.length+1;
        s.coaches.push({id:chosen.id,name:chosen.name,style:chosen.style,ability:chosen.ability,matchPlan:createCoachPlan(chosen),career:[]});
      }
      const nextCoach=s.coaches[chosen.id-1];
      market.free.delete(chosen.id);
      nextCoach.preferences=chosen.preferences;
      nextCoach.career.push({club:club.id,from:s.season,played:0,points:0,bestRank:null});
      spendTransferBudget(s,club.id,chosen.fee);
      s.coachChanges.push({club:club.id,season:s.season,leagueSize:size,rank,expectedRank,previousCoach:previousCoach.id,newCoach:nextCoach.id,fee:chosen.fee,previousStyle,newStyle:chosen.style,clubStyle:club.style,directorId:club.directorId,reason:severe?'severe_underperformance':'consecutive_underperformance',squadOvr:round(top.reduce((n,p)=>n+ovr(p),0)/Math.max(1,top.length)),squadStats,candidates:candidates.map(({id,previousClub,name,style,preferences,ability,fee,score,squadFit,coverage,performance})=>({coachId:id,previousClub:previousClub??null,name,style,preferences,ability,fee,score,squadFit,coverage,performance}))});
      club.coachId=nextCoach.id;club.coachStyle=chosen.style;
      club.coachSince = s.season;
      club.coachPoorSeasons = 0;
      Object.assign(club.tactics, AI_STYLES[club.coachStyle], nextCoach.preferences, {preset:club.coachStyle});
      if (club.league === 0) s.news.unshift({title:'감독 교체',text:`${club.name}: ${nextCoach.name} 감독 선임 (${club.coachStyle}, 선임비 ${chosen.fee}억).`,type:'club',week:0});
    }
    const returnedYouth = [], releasedYouth = [];
    const releaseYouth=p=>{movePlayer(s,p,-1);p.trainingCompensation={club:0,season:s.season};releasedYouth.push(p);};
    s.academy.forEach(p => {
      p.age++;
      if(p.age>23)releaseYouth(p);
      else advanceAcademyPlayer(s,p);
    });
    s.academy=s.academy.filter(p=>p.club===-2);
    s.clubs.forEach(c => { Object.assign(c, { pts: 0, gf: 0, ga: 0, played: 0, wins: 0, draws: 0, losses: 0, form: [] }); });
    s.players.forEach(p => {
      p.history ||= [];
      if (p.appearances > 0 || (p.leagueStats && p.leagueStats.matches > 0) || p.goals > 0) {
        p.history.push({
          season: finishedSeason,
          club: p.currentSeasonClub ?? p.club,
          clubName: s.clubs[p.currentSeasonClub ?? p.club]?.name || '자유 계약',
          clubGames: s.clubs[p.club]?.lastSeason?.played || 0,
          appearances: p.appearances,
          starts: p.leagueStats?.starts || 0,
          subIn: Math.max(0, p.appearances - (p.leagueStats?.starts || 0)),
          goals: p.goals,
          cupGoals: p.cupGoals || 0,
          assists: p.leagueStats?.assists || 0,
          minutes: p.leagueStats?.minutes || 0,
          shots: p.leagueStats?.shots || 0,
          onTarget: p.leagueStats?.onTarget || 0,
          cleanSheets: p.leagueStats?.cleanSheets || 0
        });
      }
      delete p.currentSeasonClub;
      p.leagueStats=emptyLeagueStats(); p.cupGoals=0;
      if(p.reserveCallUp && s.season>p.reserveCallUp.season+1)delete p.reserveCallUp;
      p.age++; p.goals = 0; p.appearances = 0; p.banned = 0; p.yellows = 0;
      recoverPlayer(p,offseasonWeeks);
      agePlayer(p);
      if(p.loan && (p.loan.until<=s.season || p.loan.academy && p.age>23)) {
        const loan=p.loan; p.loan=null;
        if(loan.academy && loan.owner===0) {
          if(p.age>23)releaseYouth(p);
          else {p.club=-2;p.contract=Math.max(p.contract,s.season+1);returnedYouth.push(p);}
        } else p.club=loan.owner;
      }
      if (!p.loan && p.contract <= s.season) {
        if (p.club === 0) { movePlayer(s,p,-1); s.news.unshift({ title: '계약 만료', text: `${p.name} 선수가 자유 계약으로 떠났습니다. 유소년 보충 선수가 합류합니다.`, type: 'transfer', week: 0 }); }
        // AI clubs review their expiring contracts together after all loans have returned.
      }
    });
    s.players=s.players.filter(p=>p.club!==-2);
    for(const p of releasedYouth){
      if(!s.players.includes(p))s.players.push(p);
      s.news.unshift({title:'유스 계약 종료',text:`${p.name}: 24세가 되어 FA로 전환되었습니다.`,type:'transfer',week:0});
    }
    s.academy.push(...returnedYouth); indexes.delete(s);
    // AI academies age and grow like the user's; at 24 the prospect leaves as a free agent with youth compensation.
    const graduates = [];
    for (const p of s.aiAcademy || []) {
      p.age++;
      if (p.age > 23) graduates.push(p);
      else advanceAcademyPlayer(s,p);
    }
    leaveAIAcademy(s, [], graduates);
    const contractPromotions=settleAIContracts(s,directorContexts);
    expandWorld(s);
    enforceU23Age(s,true);
    s.scouting=s.scouting.filter(r=>player(s,r.player));
    for (const pos of ['GK', 'DF', 'MF', 'FW']) {
      const min = pos === 'GK' ? 2 : pos === 'DF' || pos === 'MF' ? 6 : 4;
      while (roster(s).filter(p => p.pos === pos).length < min) { const p = youngPlayer(s, pos); movePlayer(s,p,0); s.players.push(p); }
    }
    s.news.unshift({ title: `${s.season} 시즌 개막`, text: `이적시장 재개장 · 지원금 ${grant}억 원 · 성장, 노화, 계약 만료, 임대 복귀 반영`, type: 'club', week: 0 });
    yield '새 시즌의 리그와 컵 일정을 편성하고 있습니다.';
    youthIntake(s);
    if(s.clubs.length!==scheduledClubCount){s.fixtures=schedule(s.clubs,s.leagues,s.calendarVersion);s.totalWeeks=s.fixtures.length;}
    initCompetitions(s, qualification, lowerQualification);
    yield '유소년을 선발하고 구단별 선수단을 구성하고 있습니다.';
    manageAIFacilities(s); worldYouthIntake(s,contractPromotions); refreshReserveSquads(s);
    yield '개막전 라인업과 시즌 목표를 정하고 있습니다.';
    fixLineups(s); assignClubObjectives(s); makeOffer(s); requestRetirements(s);
    if(s.youthMacroEnabled===true) runYouthMacro(s);
    captureYouthGrowth(s);
    return true;
  }
  function shuffle(s, xs) {
    const a = xs.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function autoWeek(s) {
    captureMarketOpening(s);
    if (s.pending || s.week >= s.totalWeeks) return null;
    s.clubs[0].lineup = autoLineup(s);
    const rotation = s.cupPlan.rotation;
    s.cupPlan.rotation = true;
    try { startMatch(s); if (s.pending) s.pending.auto = true; return playWeek(s); } finally { s.cupPlan.rotation = rotation; }
  }
  // Take one snapshot of squads and market locks per list, including when filtering the entire world.
  function marketAvailability(s) {
    const squads=clubRosters(s), locked=lockedTransfers(s), auctions=new Set((s.transferAuctions||[]).map(a=>a.player));
    return p=>{
      if(p.retired)return {reason:'은퇴 선수'};
      if(s.pending)return {reason:'경기 진행 중'};
      if(p.loan)return {reason:'임대 중'};
      if(p.club===-1)return locked.has(p.id)?{reason:'다음 시장부터 영입 가능'}:{label:'FA 협상'};
      if(!windowOpen(s))return {reason:transferWindowLabel(s)};
      if(p.club>0 && reserveParent(s,s.clubs[p.club])?.id===0)return {label:'리저브 선수 보기',internal:true};
      if(p.club<=0)return {reason:'영입 대상 아님'};
      if(auctions.has(p.id) && !locked.has(p.id))return {label:'입찰 보기'};
      const reason=releaseBlock(s,p,squads[p.club]);
      return reason?{reason}:{label:locked.has(p.id)?'임대 협상':'협상하기'};
    };
  }
  function filterPlayers(s, filters = {}) {
    const {position='ALL',foot='ALL',sort='ovr',stat='passing',minStat=0,maxPrice=Infinity,minOvr=0,minAge=0,maxAge=99,maxWage=Infinity,maxContract=99,minFitness=0,status='ALL',stat2='vision',minStat2=0}=filters;
    const prices = sort.startsWith('price') ? new Map() : null;
    const availability = status==='transferable' ? marketAvailability(s) : null;
    const negotiable = p => {const action=availability(p);return !action.reason && !action.internal;};
    const asking = p => { const price = askingPrice(s,p.id); if (prices) prices.set(p.id,price); return price; };
    const score=p=>prices?prices.get(p.id):sort==='stat'?detail(p).attributes[stat]||0:sort==='age'?p.age:sort==='wage'?wage(p):sort==='goals'?p.goals:sort==='assists'?p.leagueStats?.assists||0:sort==='fitness'?p.fitness:ovr(p);
    return s.players.filter(p=>p.club!==0&&(position==='ALL'||detail(p).position===position||p.pos===position)&&(foot==='ALL'||detail(p).foot===foot)&&asking(p)<=maxPrice&&ovr(p)>=minOvr&&(detail(p).attributes[stat]||0)>=minStat&&(detail(p).attributes[stat2]||0)>=minStat2&&p.age>=minAge&&p.age<=maxAge&&wage(p)<=maxWage&&p.contract-s.season<=maxContract&&p.fitness>=minFitness&&(status==='ALL'||status==='fit'&&available(p)||status==='free'&&p.club===-1||status==='transferable'&&negotiable(p)))
      .sort((a,b)=>(score(a)-score(b))*(['priceAsc','age','wage'].includes(sort)?1:-1)||a.id-b.id);
  }
  function cupPairs(s, ids) {
    const entries = shuffle(s, ids), size = 2 ** Math.ceil(Math.log2(ids.length));
    while (entries.length < size) entries.push(null);
    return Array.from({ length: size / 2 }, (_, i) => [entries[i], entries[size - 1 - i]]);
  }
  function cupGroups(participants, count) {
    const groups = Array.from({ length: count }, () => []);
    participants.forEach((id, index) => {
      groups[index % count].push({ id, pts: 0, gf: 0, ga: 0, played: 0 });
    });
    return groups;
  }
  function lowerQualifiers(s, historical = false) {
    return s.leagues.flatMap((league, li) => {
      if (league.tier < 3) return [];
      const previous = historical ? s.clubs.filter(c => c.lastSeason?.league === li).sort((a,b) => a.lastSeason.rank-b.lastSeason.rank || b.lastSeason.pts-a.lastSeason.pts) : [];
      return (previous.length >= 2 ? previous : groupOrder(s,li)).slice(0,2).map(c => ({club:c.id,flag:league.flag,tier:league.tier}));
    });
  }
  function lowerGroupRounds(groups) {
    const rounds=Array.from({length:6},()=>[]);
    for(const group of groups){
      const first=singleRoundRobin(group.map(row=>row.id));
      const second=first.map(matches=>matches.map(([h,a])=>[a,h]));
      const legs=group.length===2?[first[0],second[0],first[0],second[0]]:[...first,...second];
      legs.forEach((matches,i)=>rounds[i].push(...matches));
    }
    return rounds;
  }
  function payLowerCup(s,cup,id,amount,label) {
    if(!amount)return;
    if(id===0)transact(s,amount,`${cup.name} ${label}`);
    else receiveTransferIncome(s,id,amount);
  }
  function addLowerCups(s, qualified) {
    const weeks=Array.from({length:13},(_,i)=>2+i*3);
    for (const [li,league] of s.leagues.entries()) {
      if (league.tier < 3) continue;
      const participants=shuffle(s,s.clubs.filter(c=>c.league===li).map(c=>c.id));
      const count=2**Math.max(1,Math.ceil(Math.log2(Math.ceil(participants.length/4))));
      const groups=cupGroups(participants,count);
      const groupRounds=lowerGroupRounds(groups), qualifierSlots=groups.map(()=>2);
      const cup={id:`lower-cup-${li}`,name:`${league.name} 컵`,kind:'lower-cup',formatVersion:2,tier:league.tier,phase:'groups',country:league.country,participants,groups,groupRounds,qualifierSlots,weeks:weeks.slice(0,6+Math.log2(count*2)),round:0,nextWeek:weeks[0],next:groupRounds[0],results:[],winner:null};
      s.competitions.push(cup);
      participants.forEach(id=>payLowerCup(s,cup,id,league.tier===3?2:1.5,'참가 기본금'));
    }
    const regions=[['europe','유럽',[['EN','FR','SC'],['ES','PT'],['DE','NL','BE'],['IT','TR']]],['asia','아시아',[['KR','JP','CN'],['TH','MY','AU'],['SA','AE','QA'],['UZ','IR','IQ']]],['south-america','남미',[['BR']]]];
    for (const [region,label,zones] of regions) {
      const entries=qualified.filter(q=>zones.flat().includes(q.flag)),participants=entries.map(q=>q.club),groups=[],qualifierSlots=[];
      for(const flags of zones)for(const tier of [3,4]){
        const ids=shuffle(s,entries.filter(q=>flags.includes(q.flag)&&q.tier===tier).map(q=>q.club));
        const count=ids.length>4?2:1;
        for(const group of cupGroups(ids,count)){
          groups.push(group);
          qualifierSlots.push(count===1?2:1);
        }
      }
      const groupRounds=lowerGroupRounds(groups),finalists=qualifierSlots.reduce((n,x)=>n+x,0);
      const cup={id:`lower-continent-${region}`,name:`${label} 하부리그 컵`,kind:'lower-continental',formatVersion:2,phase:'groups',country:region,participants,groups,groupRounds,qualifierSlots,weeks:weeks.slice(0,6+Math.ceil(Math.log2(finalists))),round:0,nextWeek:weeks[0],next:groupRounds[0],results:[],winner:null};
      cup.qualifyingTiers=entries.map(q=>q.tier);
      s.competitions.push(cup);
      participants.forEach(id=>payLowerCup(s,cup,id,4,'지역 예선 참가금'));
    }
  }
  function europeanOrder(s) {
    return s.leagues.flatMap((l, li) => l.european && l.tier === 1 ? standings(s, li).map((c, i) => ({ id: c.id, score: (i + 1) * 10 - (l.pyramid >= 3 ? 18 : 0) })) : []).sort((a, b) => a.score - b.score || a.id - b.id).map(x => x.id);
  }
  function asianOrder(s) {
    return s.leagues.flatMap((l, li) => l.asian && l.tier === 1 ? standings(s, li).map((c, i) => ({ id: c.id, score: (i + 1) * 10 - (['KR', 'JP', 'SA'].includes(l.flag) ? 14 : ['CN', 'AE', 'QA', 'IR'].includes(l.flag) ? 7 : 0) })) : []).sort((a, b) => a.score - b.score || a.id - b.id).map(x => x.id);
  }
  function worldClubOrder(s) {
    const euro = europeanOrder(s).slice(0, 14);
    const brLeague = s.leagues.findIndex(l => l.flag === 'BR' && l.tier === 1);
    const southAmerica = brLeague >= 0 ? standings(s, brLeague).slice(0, 6).map(c => c.id) : [];
    const asia = asianOrder(s).slice(0, 12);
    return [...euro, ...southAmerica, ...asia];
  }
  function domesticKnockoutCup(s, { id, name, kind, country }, participants, firstWeek) {
    const rounds = Math.ceil(Math.log2(Math.max(2, participants.length)));
    const lastWeek = Math.max(firstWeek, s.totalWeeks - 1);
    const weeks = Array.from({ length: rounds }, (_, round) => Math.min(firstWeek + round * 4, lastWeek));
    return {
      id, name, kind, phase: 'knockout', country, participants, weeks, round: 0,
      nextWeek: weeks[0], next: cupPairs(s, participants), results: [], winner: null, groups: []
    };
  }
  function internationalGroupCup({ id, name, kind, country }, participants, weeks = [1, 3, 5, 7, 9, 11, 13, 16, 19, 22]) {
    const groups = cupGroups(participants, 8);
    const firstLeg = [[[0, 3], [1, 2]], [[0, 2], [3, 1]], [[0, 1], [2, 3]]];
    const returnLeg = firstLeg.map(round => round.map(([home, away]) => [away, home]));
    const groupRounds = [...firstLeg, ...returnLeg].map(round =>
      groups.flatMap(group => round.map(([home, away]) => [group[home].id, group[away].id]))
    );
    return {
      id, name, kind, phase: 'groups', country, participants, groups, groupRounds, weeks, round: 0,
      nextWeek: weeks[0], next: groupRounds[0], results: [], winner: null
    };
  }
  function initCompetitions(s, qualified = europeanOrder(s), lowerQualified = lowerQualifiers(s)) {
    s.cupPlan ||= { rotation: false, approach: 'same' };
    s.cupResults = [];
    const prevHonors = s.honors || [];

    s.competitions = [...new Set(s.leagues.map(l => l.country))].map((country, i) => {
      const league = s.leagues.find(l => l.country === country);
      const participants = s.clubs.filter(c => s.leagues[c.league].country === country).map(c => c.id);
      return domesticKnockoutCup(s, { id: `cup-${i}`, name: `${league.nation} FA 컵`, kind: 'domestic', country }, participants, 3);
    });

    const tier1Leagues = s.leagues.filter(l => l.tier === 1);
    tier1Leagues.forEach((l, i) => {
      const li = s.leagues.indexOf(l);
      const participants = s.clubs.filter(c => c.league === li).map(c => c.id);
      s.competitions.push(domesticKnockoutCup(s, { id: `league-cup-${i}`, name: `${l.name} 리그 컵`, kind: 'league-cup', country: l.country }, participants, 2));
    });

    s.competitions.unshift(
      internationalGroupCup({ id: 'champions', name: '유럽 챔피언스 컵', kind: 'europe', country: 'EUROPE' }, qualified.slice(0, 32)),
      internationalGroupCup({ id: 'afc-champions', name: 'AFC 챔피언스 리그', kind: 'asia', country: 'ASIA' }, asianOrder(s).slice(0, 32)),
      internationalGroupCup({ id: 'europa', name: '유로파 컵', kind: 'europe', country: 'EUROPE' }, qualified.slice(32, 64))
    );

    const isWorldCupYear = (s.season - 2026) % 4 === 0;
    if (isWorldCupYear) {
      s.competitions.unshift(internationalGroupCup(
        { id: 'club-world-cup', name: 'FIFA 클럽 월드컵', kind: 'world', country: 'WORLD' },
        worldClubOrder(s).slice(0, 32), [2, 4, 6, 8, 10, 12, 15, 17, 20, 23]
      ));
    } else {
      const lastWorldWinner = prevHonors.find(h => h.competition === 'FIFA 클럽 월드컵')?.winner ?? null;
      s.competitions.unshift({ id: 'club-world-cup', name: 'FIFA 클럽 월드컵', kind: 'world', phase: 'inactive', country: 'WORLD', participants: [], groups: [], groupRounds: [], weeks: [], round: 0, nextWeek: null, next: [], results: [], winner: lastWorldWinner });
    }

    addLowerCups(s,lowerQualified);
  }
  const groupTable = group => group.slice().sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.id - b.id);
  // In-game venue rule: the Club World Cup and single-match cup finals use neutral grounds.
  const cupNeutral = cup => cup.kind === 'world' || cup.phase === 'knockout' && cup.next.length === 1;
  function cupMatchIncome(s, cup, h, a, cid = 0) {
    const lower=['lower-cup','lower-continental'].includes(cup.kind);
    if(h===null||a===null||h!==cid&&a!==cid||cid>0&&!lower)return {broadcast:0,gate:0};
    if(cup.formatVersion===2&&lower)return {broadcast:cup.kind==='lower-continental' ? .5 : cup.tier===3 ? .25 : .2,gate:h===cid&&!cupNeutral(cup)?round((cup.kind==='lower-continental' ? .3 : .25)+(clubFacilities(s,cid).stadium||0)*.1):0};
    const continental=['europe','asia','lower-continental'].includes(cup.kind), tier=s.leagues[s.clubs[cid].league].tier;
    const broadcast=cup.kind==='lower-continental'?(tier===4?7.5:5):continental||cup.kind==='world'?4:2;
    const home=homeGate(s,cid);
    return {broadcast,gate:h===cid&&!cupNeutral(cup)?round(home*(continental?1.25:1)):0};
  }
  function cupMatchPrize(cup, roundLabel, won, draw) {
    if (!won && !draw) return 0;
    if(cup.formatVersion===2&&['lower-cup','lower-continental'].includes(cup.kind)){
      if(cup.phase==='groups')return cup.kind==='lower-continental' ? (won ? .5 : 0) : cup.tier===3 ? (won ? .3 : .1) : (won ? .25 : .08);
      return won&&roundLabel==='16강'?(cup.kind==='lower-continental'?4:cup.tier===3?1:.8):won&&roundLabel==='8강'?(cup.kind==='lower-continental'?7:cup.tier===3?1.5:1.2):0;
    }
    if(cup.kind==='lower-continental')return cup.phase==='groups'?(won?2:draw?1:0):won&&roundLabel!=='결승'?(roundLabel==='준결승'?8:roundLabel==='8강'?5:3):0;
    if(cup.kind==='lower-cup')return won&&roundLabel!=='결승'?(roundLabel==='준결승'?6:roundLabel==='8강'?4:2):0;
    const isCWC = cup.id === 'club-world-cup';
    const isUCL = cup.id === 'champions';
    const isUEL = cup.id === 'europa';
    const isACL = cup.id === 'afc-champions';
    const isLeagueCup = cup.kind === 'league-cup';
    if (cup.phase === 'groups') {
      if (draw) return isCWC ? 15 : isUCL ? 10 : isUEL ? 3.5 : isACL ? 1 : 0;
      return isCWC ? 40 : isUCL ? 30 : isUEL ? 10 : isACL ? 3 : 0;
    }
    if (!won || roundLabel === '결승') return 0;
    if (roundLabel === '준결승') return isCWC ? 250 : isUCL ? 200 : isUEL ? 80 : isACL ? 15 : isLeagueCup ? 15 : 12;
    if (roundLabel === '8강') return isCWC ? 200 : isUCL ? 160 : isUEL ? 60 : isACL ? 10 : isLeagueCup ? 8 : 6;
    if (roundLabel === '16강') return isCWC ? 150 : isUCL ? 120 : isUEL ? 40 : isACL ? 6 : isLeagueCup ? 4 : 3;
    return isLeagueCup ? 2 : 1.5;
  }
  const cupWinnerPrize = cup => cup.formatVersion===2&&cup.kind==='lower-continental'?18:cup.formatVersion===2&&cup.kind==='lower-cup'?(cup.tier===3?4:3):cup.kind==='lower-continental'?20:cup.kind==='lower-cup'?12:cup.id === 'club-world-cup' ? 500 : cup.id === 'champions' ? 300 : cup.id === 'afc-champions' ? 140 : cup.id === 'europa' ? 150 : cup.kind === 'league-cup' ? 40 : 30;
  function processCups(s) {
    const squads = clubRosters(s);
    for (const cup of s.competitions.filter(c => c.nextWeek === s.week && c.winner === null)) {
      const winners = [], roundLabel = cup.phase === 'groups' ? `조별리그 ${cup.round + 1}차전` : cup.next.length === 1 ? '결승' : cup.next.length === 2 ? '준결승' : `${cup.next.length * 2}강`;
      for (const [h, a] of cup.next) {
        if (h === null || a === null) { winners.push(h ?? a); continue; }
        const ownGame = h === 0 || a === 0, savedLineup = s.clubs[0].lineup.slice(), savedTactics = { ...s.clubs[0].tactics };
        for (const cid of [h, a]) {
          const club = s.clubs[cid];
          if (cid !== 0 || club.lineup.some(id => !available(player(s, id)))) club.lineup = autoLineup(s, cid, club.tactics.formation, squads[cid]);
        }
        if (ownGame) {
          const presets = { defensive: { mentality: -1, press: 0, tempo: 2, line: -1, passing: 2 }, attacking: { mentality: 1, press: 2, tempo: 2, line: 1 }, balanced: { mentality: 0, press: 1, tempo: 1 } };
          Object.assign(s.clubs[0].tactics, presets[s.cupPlan.approach] || {});
          if (s.cupPlan.rotation) {
            const pool = squads[0].filter(available);
            if (pool.length >= 11) s.clubs[0].lineup = FORMATIONS[s.clubs[0].tactics.formation].map(pos => {
              pool.sort((a, b) => (ovr(b) + b.fitness * .6 + (savedLineup.includes(b.id) ? 0 : 9) - (b.pos === pos ? 0 : 30)) - (ovr(a) + a.fitness * .6 + (savedLineup.includes(a.id) ? 0 : 9) - (a.pos === pos ? 0 : 30)));
              return pool.shift().id;
            });
          }
        }
        const neutral = cupNeutral(cup), m = simulateManaged(s, h, a, squads, neutral);
        m.neutral=neutral; m.week = s.week - 1; m.competition = cup.id; m.label = roundLabel;
        if (cup.phase === 'groups') {
          const table = cup.groups.find(g => g.some(row => row.id === h));
          [[h, m.hg, m.ag], [a, m.ag, m.hg]].forEach(([id, gf, ga]) => { const row = table.find(x => x.id === id); row.played++; row.gf += gf; row.ga += ga; row.pts += gf > ga ? 3 : gf === ga ? 1 : 0; });
        } else {
          let winner = m.hg > m.ag ? h : a;
          if (m.hg === m.ag) { winner = rng(s) > .5 ? h : a; m.penalties = winner === h ? [5, 4] : [4, 5]; }
          winners.push(winner); m.winner = winner;
        }
        m.events.forEach(e => { const p = player(s, e.player); p.cupGoals = (p.cupGoals || 0) + 1; });
        Object.entries(m.playerStats || {}).forEach(([id, stats]) => {
          const p = player(s, id);
          p.cupMinutes = (p.cupMinutes || 0) + stats.minutes;
          if (stats.minutes > 0) recordClubAppearance(s, m, p, stats);
        });
        for (const cid of [h, a]) Object.keys(m.playerStats).forEach(id => { const p = player(s, id); if (p.club === cid) p.fitness = clamp(p.fitness - (4 + s.clubs[cid].tactics.press) * m.playerStats[id].minutes / 90, 35, 100); });
        if (h === 0 || a === 0) {
          const myGoals = h === 0 ? m.hg : m.ag, oppGoals = h === 0 ? m.ag : m.hg;
          const isGroup = cup.phase === 'groups';
          const won = isGroup ? (myGoals > oppGoals) : (m.winner === 0);
          const draw = isGroup && (myGoals === oppGoals);
          const matchPrize = cupMatchPrize(cup, roundLabel, won, draw);
          const income = cupMatchIncome(s,cup,h,a);
          m.income={...income,prize:matchPrize};
          transact(s, income.broadcast, `${cup.name} ${cup.formatVersion===2?'경기 출전 수당':'방송권·참가 수입'}`);
          if(income.gate>0)transact(s,income.gate,`${cup.name} 홈구장 수입`);
          let prizeNote = '';
          if (matchPrize > 0) {
            transact(s, matchPrize, `${cup.name} ${roundLabel} ${won ? '승리 상금' : '무승부 상금'}`);
            s.confidence = clamp(s.confidence + (won ? 2 : 1), 0, 100);
            prizeNote = ` · ${won ? '승리' : '무승부'} 상금 ${matchPrize}억 원 획득!`;
          }
          s.news.unshift({ title: `${cup.name} · ${roundLabel}${won ? ' 승리!' : draw ? ' 무승부' : ''}`, text: `${s.clubs[h].name} ${m.hg} : ${m.ag} ${s.clubs[a].name}${m.penalties ? ` (승부차기 ${m.penalties.join(':')})` : ''} · ${neutral?'중립구장':s.clubs[h].stadium} · ${cup.formatVersion===2?'경기 출전 수당':'방송권·참가 수입'} ${income.broadcast}억${income.gate>0?` · 홈구장 수입 ${income.gate}억`:''}${prizeNote}`, type: 'match', week: s.week });
        } else m.events = [];
        if(['lower-cup','lower-continental'].includes(cup.kind))for(const cid of [h,a].filter(id=>id>0)){
          const won=cup.phase==='groups'?(cid===h?m.hg>m.ag:m.ag>m.hg):m.winner===cid;
          const draw=cup.phase==='groups'&&m.hg===m.ag, income=cupMatchIncome(s,cup,h,a,cid);
          receiveTransferIncome(s,cid,round(income.broadcast+income.gate+cupMatchPrize(cup,roundLabel,won,draw)));
        }
        if(cup.formatVersion===2&&cup.phase==='knockout'&&cup.next.length===1){
          const runnerUp=m.winner===h?a:h, prize=cup.kind==='lower-continental'?10:cup.tier===3?2:1.5;
          payLowerCup(s,cup,runnerUp,prize,'준우승 상금');
          if(runnerUp===0)m.income.prize=round(m.income.prize+prize);
        }
        delete m.playerStats; delete m.lastAction;
        cup.results.push(m); s.cupResults.push(m);
        if (ownGame) { s.clubs[0].lineup = savedLineup; s.clubs[0].tactics = savedTactics; }
      }
      cup.round++;
      if (cup.phase === 'groups') {
        if (cup.round < cup.groupRounds.length) cup.next = cup.groupRounds[cup.round];
        else {
          cup.phase = 'knockout';
          const tops = cup.groups.map(groupTable);
          if(cup.formatVersion===2){
            const finalists=tops.flatMap((g,i)=>g.slice(0,cup.qualifierSlots[i]).map(row=>row.id));
            const bonus=cup.kind==='lower-continental'?6:finalists.length<=8?(cup.tier===3?1:.8):0;
            finalists.forEach(id=>payLowerCup(s,cup,id,bonus,cup.kind==='lower-continental'?'본선 진출 상금':'8강 진출 상금'));
            cup.next=cupPairs(s,finalists);
          } else cup.next = tops.map((g, i) => [g[0].id, tops[(i + 1) % tops.length][1].id]);
        }
      } else if (winners.length === 1) {
        cup.winner = winners[0]; cup.phase = 'complete'; cup.next = []; cup.nextWeek = null;
        s.honors.unshift({ season: s.season, competition: cup.name, winner: cup.winner });
        if (cup.winner>0&&['lower-cup','lower-continental'].includes(cup.kind))receiveTransferIncome(s,cup.winner,cupWinnerPrize(cup));
        if (cup.winner === 0) {
          const prize = cupWinnerPrize(cup);
          transact(s, prize, `${cup.name} 우승 상금`);
          s.confidence = clamp(s.confidence + 15, 0, 100);
        }
      } else cup.next = cupPairs(s, winners);
      if (cup.phase !== 'complete') cup.nextWeek = cup.weeks[cup.round];
    }
  }
  // Promotion out of leagues split into regional groups, after each competition's 2025-26 format. The game keeps
  // league sizes fixed, so the tier above relegates as many clubs as come up. Playoffs are two-legged ties;
  // `extra` fills a bracket with the best clubs from the next place. `relegate` is how many each group sends down.
  const GROUP_PROMOTION = {
    'SPAIN:3': { direct:1, playoff:{ from:2, to:5, winners:2 }, relegate:5, rule:'1위 직행 · 2~5위 플레이오프 2팀 승격 · 하위 5팀 강등' },
    'SPAIN:4': { spanishFourth:true, rule:'1위 직행 · 2~5위 플레이오프 5팀 승격' },
    'ITALY:3': { direct:1, playoff:{ from:2, to:2, extra:1, winners:1 }, relegate:3, rule:'1위 직행 · 2위와 최상위 3위 플레이오프 1팀 승격 · 하위 3팀 강등' },
    'ITALY:4': { direct:1, rule:'1위 승격' },
    'PORTUGAL:3': { direct:1, relegate:2, rule:'1위 승격 · 하위 2팀 강등' },
    'PORTUGAL:4': { direct:1, rule:'1위 승격' },
    'TURKEY:3': { direct:1, playoff:{ from:2, to:5, winners:1, perGroup:true }, relegate:2, rule:'1위 직행 · 조별 2~5위 플레이오프 1팀 승격 · 하위 2팀 강등' },
    'TURKEY:4': { direct:1, playoff:{ from:2, to:2, extra:1, winners:1 }, rule:'1위 직행 · 2위와 최상위 3위 플레이오프 1팀 승격' },
    'GERMANY:4': { direct:1, championPlayoff:2, rule:'1위 승격 · 시즌마다 두 조의 1위는 승격 결정전' },
    'FRANCE:4': { direct:1, noReserves:true, rule:'1위 승격 · 2군 팀 승격 불가' },
    'NETHERLANDS:4': { direct:1, rule:'1위 승격' },
    'BRAZIL:4': { direct:0, playoff:{ from:1, to:4, winners:4 }, rule:'조 1~4위 토너먼트 · 8강 승자 4팀 승격' },
  };
  const groupRule = (s, league) => { const l = s.leagues[league]; return leagueGroups(s, league).length > 1 ? GROUP_PROMOTION[`${l.country}:${l.tier}`] || null : null; };
  const promotionSlots = (rule, groups) => rule.spanishFourth ? 10 : groups * rule.direct + (rule.playoff ? rule.playoff.winners * (rule.playoff.perGroup ? groups : 1) : 0) - (rule.championPlayoff ? rule.championPlayoff - 1 : 0);
  const projectedTier = (s, club, movements) => { const move = movements.find(m => m.id === club.id); return s.leagues[move ? move.to : club.league].tier; };
  // A reserve side must stay below its first team.
  const promotable = (s, club, tier, movements) => { const parent = reserveParent(s, club); return reserveMinTier(s, club) <= tier && (!parent || projectedTier(s, parent, movements) < tier); };
  const mustDrop = (s, club, tier, movements) => { const parent = reserveParent(s, club); return reserveMinTier(s, club) > tier || !!parent && projectedTier(s, parent, movements) >= tier; };
  const PLAYOFF_ROUNDS = ['final', 'semifinal', 'quarterfinal', 'round16', 'round32'];
  function recordPlayoffLeg(s, match, overtime) {
    if (overtime) {
      match = { ...match, hg:match.hg+overtime.hg, ag:match.ag+overtime.ag, playerStats:{...match.playerStats} };
      for (const [id, more] of Object.entries(overtime.playerStats)) {
        const before = match.playerStats[id];
        match.playerStats[id] = { minutes:(before?.minutes || 0)+more.minutes, goals:(before?.goals || 0)+more.goals, assists:(before?.assists || 0)+more.assists };
      }
    }
    for (const [id, stats] of Object.entries(match.playerStats)) {
      if (stats.minutes > 0) recordClubAppearance(s, match, player(s,id), stats);
    }
  }
  function promotionTie(s, squads, high, low, round, league) {
    // Season-end auctions and loan buyouts can move starters after the last league lineup was set.
    for (const club of [high.club, low.club]) {
      if (club.lineup.some(id => player(s, id)?.club !== club.id)) {
        club.lineup = autoLineup(s, club.id, club.tactics.formation, squads[club.id]);
      }
    }
    const first = simulateManaged(s, low.club.id, high.club.id, squads);
    const second = simulateManaged(s, high.club.id, low.club.id, squads);
    const aggregateHigh = first.ag + second.hg, aggregateLow = first.hg + second.ag;
    let extra = [0, 0], decider = 'aggregate', overtime;
    if (aggregateHigh === aggregateLow) {
      overtime = simulate(s, high.club.id, low.club.id, 1 / 3, 90);
      extra = [overtime.hg, overtime.ag];
      decider = extra[0] === extra[1] ? high.rank === low.rank ? 'penalties' : 'higher_rank' : 'extra_time';
    }
    recordPlayoffLeg(s, first);
    recordPlayoffLeg(s, second, overtime);
    const winner = aggregateHigh + extra[0] > aggregateLow + extra[1] ? high : aggregateHigh + extra[0] < aggregateLow + extra[1] ? low : decider === 'penalties' && rng(s) < .5 ? low : high;
    s.promotionPlayoffs.push({season:s.season, round, high:high.club.id, low:low.club.id, first:[first.hg,first.ag], second:[second.hg,second.ag], extra, winner:winner.club.id, decider, league:s.leagues[league].name});
    return winner;
  }
  // Knockout until `winners` remain: top seeds take byes when the field is uneven, and the best seed meets the
  // lowest seed from another group where possible.
  function promotionBracket(s, squads, entrants, winners, league) {
    const seed = (a, b) => a.rank - b.rank || b.club.pts - a.club.pts || (b.club.gf - b.club.ga) - (a.club.gf - a.club.ga) || a.group - b.group;
    let field = entrants.slice().sort(seed);
    while (field.length > winners) {
      const ties = Math.min(Math.floor(field.length / 2), field.length - winners);
      const round = PLAYOFF_ROUNDS[Math.min(PLAYOFF_ROUNDS.length - 1, Math.ceil(Math.log2(field.length / winners)) - 1)];
      const byes = field.slice(0, field.length - ties * 2), pool = field.slice(field.length - ties * 2), next = [];
      while (pool.length) {
        const high = pool.shift(), others = pool.filter(t => t.group !== high.group), low = (others.length ? others : pool).at(-1);
        pool.splice(pool.indexOf(low), 1);
        next.push(promotionTie(s, squads, high, low, round, league));
      }
      field = [...byes, ...next].sort(seed);
    }
    return field.map(t => t.club);
  }
  function groupPromotion(s, league, rule, movements) {
    const groups = leagueGroups(s, league), tier = s.leagues[league].tier - 1;
    const eligible = groups.map((group, g) => group.filter(club => promotable(s, club, tier, movements) && !(rule.noReserves && reserveName(club.name))).map((club, i) => ({ club, group:g, rank:i + 1 })));
    const squads = clubRosters(s), up = [];
    const playoffGroups = rule.championPlayoff ? Array.from({ length:rule.championPlayoff }, (_, i) => (s.season + i) % groups.length) : [];
    eligible.forEach((group, g) => { if (!playoffGroups.includes(g)) up.push(...group.slice(0, rule.direct).map(t => t.club)); });
    if (playoffGroups.length) up.push(...promotionBracket(s, squads, playoffGroups.map(g => eligible[g][0]).filter(Boolean), 1, league));
    const p = rule.playoff;
    if (p) {
      const entrants = group => group.filter(t => t.rank >= p.from && t.rank <= p.to);
      const extras = () => eligible.map(group => group.find(t => t.rank === p.to + 1)).filter(Boolean)
        .sort((a, b) => b.club.pts - a.club.pts || (b.club.gf - b.club.ga) - (a.club.gf - a.club.ga) || a.club.id - b.club.id).slice(0, p.extra || 0);
      if (p.perGroup) eligible.forEach(group => up.push(...promotionBracket(s, squads, entrants(group), p.winners, league)));
      else up.push(...promotionBracket(s, squads, [...eligible.flatMap(entrants), ...extras()], p.winners, league));
    }
    return up;
  }
  function spanishFourthPromotion(s, league, movements) {
    const groups = leagueGroups(s, league);
    if (groups.length !== 5 || groups.some(g => g.length !== 18)) return null;
    const squads = clubRosters(s);
    const qualifiers = groups.map((group, groupIndex) => group.filter(club => promotable(s, club, 3, movements)).slice(0, 5).map((club, index) => ({club, group:groupIndex, rank:index+1})));
    if (qualifiers.some(group => group.length < 5)) return null;
    const playTie = (high, low, round) => promotionTie(s, squads, high, low, round, league);
    const semis = [];
    for (const rank of [2, 3]) {
      const offset = 1 + Math.floor(rng(s) * 4);
      for (let group = 0; group < 5; group++) {
        const opponent = qualifiers[(group + offset) % 5][rank === 2 ? 4 : 3];
        semis.push(playTie(qualifiers[group][rank - 1], opponent, 'semifinal'));
      }
    }
    const finalists = semis.sort((a,b) => a.rank-b.rank || a.group-b.group);
    const winners = [];
    while (finalists.length) {
      const high = finalists.shift();
      const candidates = finalists.filter(team => team.group !== high.group);
      const weakestRank = Math.max(...(candidates.length ? candidates : finalists).map(team => team.rank));
      const opponents = (candidates.length ? candidates : finalists).filter(team => team.rank === weakestRank);
      const low = opponents[Math.floor(rng(s) * opponents.length)];
      finalists.splice(finalists.indexOf(low), 1);
      winners.push(playTie(high, low, 'final').club);
    }
    return [...qualifiers.map(group => group[0].club), ...winners];
  }
  function resolvePromotions(s) {
    const movements = [];
    for (const country of [...new Set(s.leagues.map(l => l.country))]) {
      const maxTier=Math.max(...s.leagues.filter(l=>l.country===country).map(l=>l.tier));
      for (let tier = 1; tier < maxTier; tier++) {
        const upper = s.leagues.findIndex(l => l.country === country && l.tier === tier), lower = s.leagues.findIndex(l => l.country === country && l.tier === tier + 1);
        if(upper<0||lower<0)continue;
        const upperRule = groupRule(s, upper), lowerRule = groupRule(s, lower);
        const slots = lowerRule ? promotionSlots(lowerRule, leagueGroups(s, lower).length) : 2;
        const relegation = group => {
          const forced = group.filter(c => mustDrop(s, c, tier, movements));
          return [...forced, ...group.slice().reverse().filter(c => !forced.includes(c))];
        };
        const down = upperRule?.relegate ? leagueGroups(s, upper).flatMap(group => relegation(group).slice(0, upperRule.relegate))
          : (ranked => relegation(ranked).slice(0, Math.max(slots, ranked.filter(c => mustDrop(s, c, tier, movements)).length)))(standings(s, upper));
        // Clubs about to drop count for the reserve check: a B side cannot pass its relegated first team.
        const pending = [...movements, ...down.map(c => ({ id:c.id, from:upper, to:lower }))];
        let up = lowerRule?.spanishFourth ? spanishFourthPromotion(s, lower, pending) : lowerRule ? groupPromotion(s, lower, lowerRule, pending) : null;
        up = (up || standings(s, lower).filter(c => promotable(s, c, tier, pending))).slice(0, down.length);
        movements.push(...down.slice(0,up.length).map(c=>({id:c.id,from:upper,to:lower,promoted:false})),...up.map(c=>({id:c.id,from:lower,to:upper,promoted:true})));
      }
    }
    s.promotionNews = movements.map(m => ({ club: m.id, from: s.leagues[m.from].name, to: s.leagues[m.to].name, promoted: m.promoted, season: s.season }));
    s.promotionHistory ||= [];
    s.promotionHistory.push(...s.promotionNews);
    movements.forEach(m => {
      s.clubs[m.id].league = m.to;
      if (m.id === 0) { transact(s, m.promoted ? 20 : -5, m.promoted ? '승격 특별 지원금' : '강등 후원금 감소'); s.target = m.promoted ? 10 : 3; s.news.unshift({ title: m.promoted ? '새로운 무대로, 승격 확정!' : '다음 시즌 강등 확정', text: `${s.leagues[m.from].name} → ${s.leagues[m.to].name}`, type: 'club', week: s.totalWeeks }); }
    });
    const myLeague = s.clubs[0].league;
    if (myLeague !== 0) {
      [s.leagues[0], s.leagues[myLeague]] = [s.leagues[myLeague], s.leagues[0]];
      s.clubs.forEach(c => { if (c.league === 0) c.league = myLeague; else if (c.league === myLeague) c.league = 0; });
    }
  }
  // A prospect's ceiling is never below the OVR he already shows.
  const withHeadroom = p => { p.potential = Math.max(p.potential, ovr(p)); return p; };
  const GOLDEN_PROSPECT = .05;
  const userPlayerNames = s => new Set([...roster(s), ...s.academy].map(p=>p.name));
  function youngPlayer(s, pos, index = 0, existingNames = [], club = 0, nextId = null, position = null, userNames = userPlayerNames(s)) {
    const youthLevel = clubFacilities(s, club).youth;
    const flag = LEAGUES[s.clubs[club].origin].flag;
    const base = 40 + youthLevel * 2 + Math.floor(rng(s) * 9) + Math.round((START_OVR_BONUS[flag]||0) / 2);
    const id = nextId ?? nextPlayerId(s) + index;
    let name = randomName(s, flag);
    let attempts = 0;
    while (attempts < 25 && (existingNames.includes(name) || userNames.has(name))) {
      name = randomName(s, flag);
      attempts++;
    }
    position ||= POSITION_GROUPS[pos][id % POSITION_GROUPS[pos].length];
    const age = 16 + Math.floor(rng(s) * 3);
    let ceiling = base + 14 + Math.floor(rng(s) * 12) + Math.round(Math.max(0, youthLevel - 5) * 7 * rng(s) ** 2);
    if (rng(s) < GOLDEN_PROSPECT) {
      const talent = rng(s);
      ceiling = Math.max(ceiling + 12 + Math.floor(talent * 9), 92 + Math.floor(talent * 16));
    }
    const potential = clamp(ceiling,56,MAX_OVR);
    // Players with the same ceiling can arrive raw or already close to first-team level.
    const readiness = potential >= 80 ? Math.round((potential - base - 8) * .7 * rng(s) ** 3) : 0;
    const ability = base + readiness;
    return withHeadroom(detail({ id, name, club: club === 0 ? -2 : club, signedTier:s.leagues[s.clubs[club].league].tier, joinedClub:club, joinedAt:marketTick(s), youthProduct:true, pos, position, age, atk: ability + (pos === 'FW' ? 10 : 0), def: ability + (pos === 'GK' || pos === 'DF' ? 10 : 0), tech: ability + (pos === 'MF' ? 10 : 0), pace: ability + 5, fitness: 100, morale: 85, injury: 0, banned: 0, yellows: 0, goals: 0, appearances: 0, potential, contract: s.season + 3, salary: .08, promised: 'prospect', loan: null, transferListed: false, history: [] }));
  }
  function requestRetirements(s) {
    for (const p of roster(s)) {
      if (p.loan || p.age < 35 || p.retirementRequestSeason !== undefined || p.retirementDeferredSeason === s.season) continue;
      p.retirementRequestSeason = s.season;
      s.news.unshift({title:'은퇴 승인 요청',text:`${p.name} (${p.age}세) 선수가 은퇴를 요청했습니다. 감독의 인박스에서 승인하거나 다음 시즌까지 유예할 수 있습니다.`,type:'club',week:s.week});
    }
  }
  function retirePlayers(s, ids) {
    // Preserve identities and all records, including the current season, for match references.
    s.retiredPlayers ||= [];
    for (const p of s.players.filter(p => ids.has(p.id))) {
      movePlayer(s, p, -1); delete p.contractOffer; delete p.freeSince; delete p.trainingCompensation;
      p.retired = true; s.retiredPlayers.push(p);
    }
    s.players = s.players.filter(p => !ids.has(p.id)); indexes.delete(s);
    s.watch = s.watch.filter(id => !ids.has(id));
    s.scouting = s.scouting.filter(r => !ids.has(r.player));
    if (ids.has(s.captain)) s.captain = null;
  }
  function resolveRetirement(s, id, approve) {
    const p = player(s, id);
    if (s.pending || typeof approve !== 'boolean' || !p || p.retired || p.club !== 0 || p.loan || p.retirementRequestSeason === undefined)
      return {ok:false,message:'경기 종료 후 우리 팀의 은퇴 승인 대기 선수만 처리할 수 있습니다.'};
    if (approve && !canRelease(s, p.id)) return {ok:false,message:'최소 스쿼드와 포지션 인원이 부족합니다. 대체 선수를 확보한 뒤 승인해 주세요.'};
    if (approve) {
      retirePlayers(s, new Set([p.id])); fixLineups(s);
    } else {
      delete p.retirementRequestSeason; p.retirementDeferredSeason = s.season;
    }
    const text = approve ? `${p.name} 선수의 은퇴를 구단이 승인했습니다. 선수 기록은 보존됩니다.` : `${p.name} 선수의 은퇴를 다음 시즌까지 유예했습니다. 현재 계약은 유지됩니다.`;
    s.news.unshift({title:approve?'은퇴 승인':'은퇴 유예',text,type:'club',week:s.week});
    return {ok:true,message:text};
  }
  function addAcademyIntake(s,club,squad,academy,nextId,userNames) {
    if (reserveName(club.name)) return nextId;
    const count = s.leagues[club.league].tier === 4 ? 1 : AI_ACADEMY_INTAKE;
    const rotation = (s.season-2026)*count;
    for (let i=0;i<count;i++) {
      const position=Object.keys(POSITIONS)[(club.id*2+rotation+i)%10];
      const p=youngPlayer(s,positionGroup(position),0,[...squad,...academy].map(q=>q.name),club.id,nextId++,position,userNames);
      p.club=-2; p.academyClub=club.id; p.academyOrigin={club:club.id,season:s.season,tier:s.leagues[club.league].tier,minutes:0};
      s.aiAcademy.push(p); academy.push(p);
    }
    return nextId;
  }
  function worldYouthIntake(s, contractPromotions = []) {
    if (s.worldYouthSeason === s.season || s.pending) return;
    const squads = clubRosters(s), retired = new Set(), intake = new Set(contractPromotions), promoted = [], released = [];
    const userNames = userPlayerNames(s);
    let id = nextPlayerId(s) - 1;
    // Over 22 players: release whoever offers least next season (prospects count half their headroom), not the oldest.
    const outlook = (p,weight=.5) => p.age <= 23 ? ovr(p)+(p.potential-ovr(p))*weight : ovr(p) - Math.max(0, p.age - 30) * 2;
    s.aiAcademy ||= [];
    const academies = new Map();
    for (const p of s.aiAcademy) { if (!academies.has(p.academyClub)) academies.set(p.academyClub, []); academies.get(p.academyClub).push(p); }
    for (const c of s.clubs.slice(1)) {
      const squad = squads[c.id], academy = academies.get(c.id) || [];
      const investment=directorOf(s,c)?.investment,weight=investment==='youth'?.65:investment==='winNow'?.25:.5;
      id=addAcademyIntake(s,c,squad,academy,id+1,userNames)-1;
      // Up to three prospects step up each season when there is room or they beat the weakest senior at their position.
      const promotionSlots=Math.max(0,directorPolicy(s,c).academy-squad.filter(p=>intake.has(p)).length);
      for (const p of academy.filter(p => p.age >= 17).sort((a,b) => outlook(b,weight)-outlook(a,weight) || a.id-b.id).slice(0, promotionSlots)) {
        const weakest = squad.filter(q => !q.loan && q.pos === p.pos).sort((a,b) => outlook(a,weight)-outlook(b,weight))[0];
        const short=SLOTS[c.tactics.formation].filter(slot=>slot===p.position).length>squad.filter(q=>q.position===p.position && !q.loan).length;
        if (squad.length >= 22 && (!weakest || outlook(p,weight)+(short?6:0) <= outlook(weakest,weight))) continue;
        p.club = c.id; p.signedTier=s.leagues[c.league].tier; delete p.academyClub; p.contract = Math.max(p.contract, s.season + 3); p.history ||= []; p.transferListed = false;
        promoted.push(p); squad.push(p); intake.add(p);
        if(directorOf(s,c))directorActivity(s,c).academyPromotions++;
      }
      const waiting = academy.filter(p => p.club === -2);
      released.push(...waiting.sort((a,b) => outlook(a)-outlook(b) || b.id-a.id).slice(0, Math.max(0, waiting.length - AI_ACADEMY_LIMIT)));
      for (const p of squad.filter(p => p.age >= 35 && !p.loan).sort((a,b) => b.age-a.age)) {
        if (squad.length <= 22 || !canRelease(s,p.id,squad) || squad.filter(q => q.pos === p.pos).length <= (p.pos === 'GK' ? 2 : 4)) continue;
        retired.add(p.id); squad.splice(squad.indexOf(p), 1);
      }
      while (squad.length > 22) {
        const candidates=squad.filter(p => !p.loan && !intake.has(p) && squad.filter(q => q.pos === p.pos).length > (p.pos === 'GK' ? 2 : 4)).sort((a,b) => outlook(a)-outlook(b) || b.age-a.age);
        const p=candidates.find(q=>canRelease(s,q.id,squad));
        if (!p) break;
        movePlayer(s, p, -1); squad.splice(squad.indexOf(p), 1);
      }
    }
    leaveAIAcademy(s, promoted, released);
    // Unplaced players leave the professional pool after a year; younger proven players retain a second transfer season.
    s.players.forEach(p => { if (p.club === -1 && !p.loan && (p.age >= 35 || marketTick(s) - (p.freeSince ?? marketTick(s)) >= (p.age < 31 && ovr(p) >= 75 ? 104 : 52))) retired.add(p.id); });
    retirePlayers(s, retired);
    s.worldYouthSeason = s.season;
    fixLineups(s);
  }
  const AI_ACADEMY_INTAKE = 2, AI_ACADEMY_LIMIT = 10;
  // Moves AI academy players out: promoted ones already carry their club; released ones become free agents and,
  // like the user's graduates, earn their academy the youth compensation for that season.
  function leaveAIAcademy(s, promoted, released) {
    if (!promoted.length && !released.length) return;
    const gone = new Set([...promoted, ...released]);
    s.aiAcademy = s.aiAcademy.filter(p => !gone.has(p));
    for (const p of released) {
      const club = p.academyClub;
      delete p.academyClub; p.club = club; movePlayer(s, p, -1);
      p.trainingCompensation = { club, season:s.season }; p.history ||= []; p.transferListed = false;
    }
    s.players.push(...promoted, ...released); indexes.delete(s);
  }
  function refreshReserveSquads(s) {
    const squads=clubRosters(s),userNames=userPlayerNames(s);
    let nextId=nextPlayerId(s);
    for (const club of s.clubs.slice(1)) {
      if (!reserveName(club.name) || under23Side(club)) continue;
      const squad=squads[club.id];
      const seniors=squad.filter(p=>p.age>23&&!p.loan).sort((a,b)=>ovr(b)-ovr(a)||a.age-b.age);
      for(const p of seniors.slice(4))p.transferListed=true;
      let replaced=0;
      for (const p of squad.filter(p=>p.age>=31&&!p.loan).sort((a,b)=>b.age-a.age||ovr(a)-ovr(b))) {
        if (replaced>=3) break;
        const youth=youngPlayer(s,p.pos,0,squad.map(q=>q.name),club.id,nextId++,detail(p).position,userNames);
        movePlayer(s,p,-1); squad.splice(squad.indexOf(p),1);
        s.players.push(youth); squad.push(youth); replaced++;
      }
      const targets={GK:3,DF:7,MF:7,FW:5};
      while(squad.length<22&&replaced<3){
        const pos=Object.keys(targets).find(pos=>squad.filter(p=>p.pos===pos).length<targets[pos])||'MF';
        const youth=youngPlayer(s,pos,0,squad.map(p=>p.name),club.id,nextId++,null,userNames);
        s.players.push(youth);squad.push(youth);replaced++;
      }
    }
  }
  function youthIntake(s, alreadyReceived = 0) {
    const club = s.clubs[0];
    if (reserveName(club.name) || s.userYouthIntakeSeason===s.season) return;
    const fresh = [];
    const positions = ['GK', 'DF', 'MF', 'FW', 'MF'];
    for (let i = 0; i < positions.length-alreadyReceived; i++) {
      fresh.push(youngPlayer(s, positions[i], i, fresh.map(p => p.name)));
    }
    for (const p of fresh) p.academyOrigin={club:0,season:s.season,tier:s.leagues[club.league].tier,minutes:0};
    s.academy.push(...fresh);
    s.userYouthIntakeSeason=s.season;
  }
  function promote(s, id) {
    const p = s.academy.find(x => x.id === Number(id));
    if (s.pending || !p || roster(s).length >= 25) return { ok: false, message: '경기 종료 후, 1군 등록 인원 25명 이내에서 승격할 수 있습니다.' };
    p.club=0; p.signedTier=s.leagues[s.clubs[0].league].tier; p.joinedClub=0; p.joinedAt??=marketTick(s); p.contract=Math.max(p.contract,s.season+3); p.transferListed ??= false; p.history ||= []; s.players.push(p); s.academy = s.academy.filter(x => x.id !== p.id);
    return { ok: true, message: `${p.name} 선수가 1군에 합류했습니다.` };
  }
  function promoteReserve(s, id) {
    const p=player(s,id), club=s.clubs[p?.club], parent=club&&reserveParent(s,club);
    if (s.pending || !p || p.retired || p.loan || p.age>23 || parent?.id!==0 || !canRelease(s,p.id) || roster(s).length>=25) return {ok:false,message:'경기 종료 후 23세 이하 리저브 소속 선수를 1군 빈자리에 승격할 수 있습니다. 리저브 최소 인원도 유지해야 합니다.'};
    movePlayer(s,p,0); fixLineups(s);
    recordTransfer(s,p,{text:`[1군 승격] ${p.name}: ${club.name} → ${parent.name} · 내부 이동`,season:s.season,week:s.week,from:club.id,to:0,fee:0,player:p.id});
    return {ok:true,message:`${p.name} 선수가 이적료 없이 1군에 합류했습니다.`};
  }
  function enforceU23Age(s,fill=false) {
    let nextId=nextPlayerId(s),changed=false;
    for(const club of s.clubs.filter(under23Side)) {
      const parent=reserveParent(s,club),squad=roster(s,club.id);let removed=0;
      for(const p of squad.filter(p=>p.age>23)) {
        if(p.appearances>0)p.currentSeasonClub??=club.id;
        const owner=p.loan?.owner,destination=owner!==undefined&&!under23Side(s.clubs[owner])?owner:parent&&!under23Side(parent)&&roster(s,parent.id).length<25?parent.id:-1;
        p.loan=null;movePlayer(s,p,destination);if(destination===-1&&p.youthProduct)p.trainingCompensation={club:parent?.id??club.id,season:s.season};squad.splice(squad.indexOf(p),1);changed=true;removed++;
        if(club.id===0)s.news.unshift({title:'U23 연령 제한',text:`${p.name} 선수가 24세 이상이 되어 ${destination<0?'자유 계약으로 전환':'성인팀으로 이동'}했습니다.`,type:'transfer',week:s.week});
      }
      const targets={GK:3,DF:7,MF:7,FW:5};
      while(squad.length<(removed?22:fill?11:0)) {
        const pos=Object.keys(targets).find(group=>squad.filter(p=>p.pos===group).length<targets[group])||'MF';
        const p=youngPlayer(s,pos,0,squad.map(p=>p.name),club.id,nextId++);
        p.age=18+Math.floor(rng(s)*6);p.contract=Math.max(p.contract,s.season+2);
        s.players.push(p);squad.push(p);changed=true;
      }
    }
    if(changed)indexes.delete(s);
    return changed;
  }
  function demote(s, id) {
    const p=player(s,id);
    if(s.pending||!p||p.club!==0||p.loan||p.age>23||reserveName(s.clubs[0].name)||!canRelease(s,p.id))return {ok:false,message:'경기 종료 후 23세 이하 소유 선수만, 1군 최소 인원을 유지하며 유스로 보낼 수 있습니다.'};
    discardAuction(s,p.id,'cancelled');s.incoming=s.incoming.filter(o=>o.player!==p.id);s.transferList=s.transferList.filter(id=>id!==p.id);
    p.club=-2; p.transferListed=false; s.players=s.players.filter(q=>q!==p); s.academy.push(p); s.scouting=s.scouting.filter(r=>r.player!==p.id); s.watch=s.watch.filter(id=>id!==p.id); indexes.delete(s); fixLineups(s);
    recordYouthGrowth(s,p);
    return {ok:true,message:`${p.name} 선수를 유소년 아카데미에 등록했습니다.`};
  }
  function joinYouthLeague(s) {
    if(s.pending)return {ok:false,message:'진행 중인 경기를 먼저 마쳐 주세요.'};
    if(reserveName(s.clubs[0].name)||s.youthLeague?.season===s.season)return {ok:false,message:'이번 시즌에는 유스리그에 새로 참가할 수 없습니다.'};
    if(s.week>s.totalWeeks-14)return {ok:false,message:'시즌 종료까지 14주 이상 남아야 유스리그에 참가할 수 있습니다. 다음 시즌 초에 신청해 주세요.'};
    if(s.academy.filter(available).length<11)return {ok:false,message:`출전 가능한 유스 선수가 ${s.academy.filter(available).length}명입니다. 11명이 필요합니다.`};
    const flag=s.leagues[0].flag;
    const clubs=[0,...s.clubs.filter(c=>c.id&&s.leagues[c.league].flag===flag&&!reserveName(c.name)).slice(0,7).map(c=>c.id)];
    if(clubs.length<8)return {ok:false,message:'같은 국가에 유스리그 참가 구단이 부족합니다.'};
    s.youthLeague={season:s.season,startWeek:s.week,round:0,clubs,table:clubs.map(club=>({club,played:0,wins:0,draws:0,losses:0,gf:0,ga:0,pts:0})),results:[]};
    return {ok:true,message:`${s.season} 유스리그 참가 확정 · 8팀 홈·원정 14경기`};
  }
  function playYouthLeague(s) {
    const league=s.youthLeague;
    if(!league||league.season!==s.season||league.round>=14||s.week<league.startWeek+Math.floor((league.round+1)*(s.totalWeeks-league.startWeek)/14))return;
    const order=league.clubs.slice(), second=league.round>=7;
    for(let i=0;i<league.round%7;i++)order.splice(1,0,order.pop());
    const youths=club=>club===0?s.academy.filter(available):[...(s.aiAcademy||[]).filter(p=>p.academyClub===club),...roster(s,club).filter(p=>p.age<=23&&!p.loan)].filter(available);
    const starters=s.academy.filter(available).sort((a,b)=>ovr(b)-ovr(a)).slice(0,11);
    const power=club=>{
      if(club===0)return starters.reduce((n,p)=>n+ovr(p),0)/Math.max(1,starters.length);
      const players=youths(club).slice(0,11), base=48+clubFacilities(s,club).youth*3+Math.round((START_OVR_BONUS[s.leagues[s.clubs[club].league].flag]||0)/2);
      return players.length?(base+players.reduce((n,p)=>n+ovr(p),0)/players.length)/2:base;
    };
    const experience=(p,minutes)=>{const before=p.youthMinutes||0;p.youthMinutes=before+minutes;if(p.club===-2){p.youthStats||=[];let stats=p.youthStats.find(x=>x.season===s.season);if(!stats){stats={season:s.season,matches:0,starts:0,minutes:0,goals:0,assists:0,cleanSheets:0};p.youthStats.push(stats);}stats.matches++;stats.starts+=Number(minutes===90);stats.minutes+=minutes;}if(Math.floor(p.youthMinutes/360)>Math.floor(before/360)&&ovr(p)<p.potential)develop(p,p.pos==='GK'||p.pos==='DF'?'def':p.pos==='MF'?'tech':'atk',1);};
    for(let i=0;i<4;i++){
      const h=second?order[7-i]:order[i],a=second?order[i]:order[7-i];
      const hg=starters.length<11&&h===0?0:starters.length<11&&a===0?3:clamp(Math.floor(rng(s)*3+(power(h)-power(a))/15),0,5);
      const ag=starters.length<11&&a===0?0:starters.length<11&&h===0?3:clamp(Math.floor(rng(s)*3+(power(a)-power(h))/15),0,5);
      const home=league.table.find(t=>t.club===h),away=league.table.find(t=>t.club===a);
      for(const [team,gf,ga] of [[home,hg,ag],[away,ag,hg]]){team.played++;team.gf+=gf;team.ga+=ga;team.pts+=gf>ga?3:gf===ga?1:0;team.wins+=Number(gf>ga);team.draws+=Number(gf===ga);team.losses+=Number(gf<ga);}
      league.results.push({week:s.week,h,a,hg,ag});
      if(h===0||a===0)s.news.unshift({title:`유스리그 ${league.round+1}라운드`,text:`${s.clubs[h].name} U23 ${hg} : ${ag} ${s.clubs[a].name} U23`,type:'match',week:s.week});
      for(const club of [h,a])if(club!==0||starters.length===11)for(const p of club===0?starters:youths(club).slice(0,11))experience(p,90);
      if((h===0||a===0)&&starters.length===11){
        const keeper=starters.find(p=>p.pos==='GK');
        if(keeper){
          const stats=keeper.youthStats.find(x=>x.season===s.season);
          if(stats.cleanSheets===undefined){
            const previous=league.results.filter(m=>m.h===0||m.a===0).slice(0,-1);
            stats.cleanSheets=stats.starts===previous.length+1&&stats.minutes===(previous.length+1)*90
              ? previous.filter(m=>m.h===0?m.ag===0:m.hg===0).length : 0;
          }
          if((h===0?ag:hg)===0)stats.cleanSheets++;
        }
        const outfield=starters.filter(p=>p.pos!=='GK');
        for(let goal=0;goal<(h===0?hg:ag)&&outfield.length;goal++){
          const scorer=outfield[Math.floor(rng(s)*outfield.length)],assistPool=outfield.filter(p=>p!==scorer);
          scorer.youthStats.find(x=>x.season===s.season).goals++;
          if(assistPool.length&&rng(s)<.7)assistPool[Math.floor(rng(s)*assistPool.length)].youthStats.find(x=>x.season===s.season).assists++;
        }
      }
    }
    if(starters.length===11)for(const p of youths(0).filter(p=>!starters.includes(p)))experience(p,30);
    league.round++;
  }
  function contractDemand(s, p, years = 1, promised = 'rotation') {
    const club = s.clubs[p.club], previous = (p.history || []).findLast(h => h.season === s.season - 1);
    const current = club.played >= 5, record = current ? p.leagueStats : previous;
    const team = current ? club : club.lastSeason;
    const games = current ? club.played : previous ? previous.clubGames || team?.played || Math.max(20, previous.appearances || 0) : 0;
    const appearances = current ? p.appearances : previous?.appearances || 0;
    const minutes = record?.minutes ?? appearances * 60;
    const usage = games ? clamp((minutes / (games * 90) - .6) * .3, -.18, .12) : 0;
    const goals = record?.goals ?? (current ? p.goals : 0), assists = record?.assists || 0;
    let form = 0;
    if (minutes >= 450) {
      if (p.pos === 'GK') form = clamp(((record?.cleanSheets || 0) / Math.max(1, record?.matches || appearances) - .25) * .4, -.1, .18);
      else if (p.pos === 'DF') form = clamp((team?.played ? (1.25 - team.ga / team.played) * .08 : 0) + (goals + assists) * 90 / minutes * .08, -.1, .18);
      else form = clamp(((goals + assists) * 90 / minutes - (p.pos === 'FW' ? .65 : .35)) * .22, -.1, .18);
    }
    const teamRate = team?.played >= 5 ? clamp((team.pts / team.played - 1.35) * .08, -.1, .1) : 0;
    const endYear = Math.max(p.contract, s.season + years), duration = endYear - s.season;
    const term = (duration - 1) * (p.age <= 23 ? .04 : p.age >= 30 ? -.04 : -.015);
    const role = promised === 'key' ? -.04 : promised === 'prospect' && p.age > 23 ? .08 : 0;
    const loyaltyRate = -loyalty(s,p)*.0025, offer = outsideOffer(s,p);
    const base = Math.max(.04, round(marketWage(p) * (1 + usage + form + teamRate + term + role + loyaltyRate)));
    const salary = Math.max(base, offer ? round(offer.salary*(1+loyaltyRate)) : 0);
    return { salary, bonus: round(salary * (6 + duration * 2)), endYear, duration, minutes, games, goals, assists, loyalty:loyalty(s,p), offer,
      source: current ? '이번 시즌' : previous ? '지난 시즌' : '성적 자료 없음',
      factors: [{ label: '출전 비중', rate: usage }, { label: '개인 활약', rate: form }, { label: '팀 성적', rate: teamRate }, { label: '계약 기간', rate: term }, { label: '약속 역할', rate: role }, {label:'구단 충성도',rate:loyaltyRate}, {label:'외부 제안',rate:(salary-base)/marketWage(p)}] };
  }
  function applyContractRenewal(s,p,salary,endYear,promised) {
    p.signedTier=s.leagues[s.clubs[p.club].league].tier;
    const bonus = round(salary * (6 + (endYear - s.season) * 2));
    recordPlayerCost(p,p.club,'otherPaid',bonus);
    p.salary = round(salary); p.contract = endYear; p.promised = promised; p.morale = clamp(p.morale + 12, 0, 100);
    delete p.contractOffer; p.renewedAt = marketTick(s);
    if (p.club === 0) transact(s,-bonus,`${p.name} 재계약 보너스`);
    else spendTransferBudget(s,p.club,bonus);
    return bonus;
  }
  function renew(s, id, years, salary, promised) {
    const p = player(s, id);
    if (s.pending || !p || p.club !== 0 || p.loan || ![1, 2, 3, 4].includes(years) || !Number.isFinite(salary) || salary < 0 || !['key', 'rotation', 'prospect'].includes(promised)) return { ok: false, message: '계약 조건을 확인하세요. 임대 선수는 재계약할 수 없습니다.' };
    if(marketTick(s)-(p.renewedAt??0)<12)return {ok:false,message:'최근 합의한 계약입니다. 재계약 후 12주가 지나면 다시 협상할 수 있습니다.'};
    const demand = contractDemand(s, p, years, promised);
    if (salary < demand.salary) return { ok: false, message: `성적·역할·${demand.duration}년 계약을 반영한 요구 주급은 ${demand.salary.toFixed(2)}억 원입니다.`, counter: demand.salary };
    const bonus = round(salary * (6 + demand.duration * 2));
    if (s.budget < bonus) return { ok: false, message: `계약 보너스 ${bonus}억 원을 지급할 예산이 부족합니다.` };
    applyContractRenewal(s,p,salary,demand.endYear,promised);
    return { ok: true, message: `${p.name} · ${p.contract}년까지 재계약 · 주급 ${p.salary}억` };
  }
  function scout(s, id) {
    const p = player(s, id);
    if (s.pending || !p || p.retired || p.club === 0 || s.scouting.some(r => r.player === p.id) || s.budget < .5) return { ok: false, message: '이미 조사 중이거나, 은퇴했거나, 예산이 부족합니다. 진행 중인 경기도 확인하세요.' };
    transact(s, -.5, `${p.name} 스카우팅`);
    s.scouting.push({ player: p.id, remaining: s.staff.scout >= 4 ? 1 : 2 });
    return { ok: true, message: '스카우팅을 지시했습니다. 1~2경기 후 잠재력과 추천도를 확인하세요.' };
  }
  const facilityUnit={training:6,youth:6,recovery:12,stadium:35};
  const upgradeCost = (s, group, key) => (s[group][key] + 1) ** 2 * (group === 'staff' ? 2 : facilityUnit[key]);
  function facilityUpkeep(level,key) {
    if(typeof level==='object')return round(annualUpkeep(level.facilities)/(level.totalWeeks+4));
    return round(level**2*facilityUnit[key]*.1);
  }
  const annualUpkeep=f=>round(Object.keys(facilityUnit).reduce((sum,key)=>sum+facilityUpkeep(f[key]||0,key),0));
  function maintainFacilities(s) {
    if(s.facilityMaintenanceSeason===s.season)return;
    for(const club of s.clubs){
      const facilities=clubFacilities(s,club.id),budget=club.id?clubMarketFinances(s,club).budget:s.budget;
      const priorities=facilityPriorities(s,club).slice().reverse();
      if(!priorities.includes('youth'))priorities.unshift('youth');
      let cost=annualUpkeep(facilities);
      for(const key of priorities){
        const min=['training','youth'].includes(key)?1:0;
        while(cost>budget&&facilities[key]>min){facilities[key]--;cost=annualUpkeep(facilities);}
      }
      if(club.id){
        spendTransferBudget(s,club.id,cost);
        club.marketSpending.facilityUpkeep=cost;
      }
    }
    s.facilityMaintenanceSeason=s.season;
  }
  function captureMarketOpening(s){
    if(s.week!==0||s.marketOpeningSeason===s.season)return;
    maintainFacilities(s);
    const payroll=clubPayrolls(s);
    withMarketMemo(()=>{for(const club of s.clubs){
      const cap=clubMarketCapacity(s,club);
      club.marketOpening={season:s.season,wage:cap.wage,squadWage:cap.squadWage,payroll:payroll[club.id],facilities:{...clubFacilities(s,club.id)}};
    }});
    s.marketOpeningSeason=s.season;
  }
  function countRecruitmentBlock(s,club,reason){
    if(marketMemo?.countBlocks && club.id){
      if(club.marketBlocks?.season!==s.season)club.marketBlocks={season:s.season,counts:{}};
      const counts=club.marketBlocks.counts;counts[reason]=(counts[reason]||0)+1;
    }
    return null;
  }
  function facilityPriorities(s,club) {
    const tier=s.leagues[club.league].tier, investment=directorOf(s,club)?.investment;
    if (tier===4 && reserveName(club.name)) return ['stadium','training','recovery'];
    if (investment==='winNow') return ['training','recovery','stadium','youth'];
    if (investment==='youth' || tier<3) return ['youth','training','recovery','stadium'];
    return tier===4 ? ['stadium','training','recovery','youth'] : ['stadium','youth','training','recovery'];
  }
  function manageAIFacilities(s) {
    const squads=clubRosters(s);
    for (const club of s.clubs.slice(1)) {
      if (club.facilitySeason === s.season) continue;
      const facilities = clubFacilities(s, club.id), account = { facilities };
      const capacity=clubMarketFinances(s,club), tier=s.leagues[club.league].tier;
      for (const key of facilityPriorities(s,club)) {
        if (facilities[key] >= upgradeLimit('facilities', key)) continue;
        const cost = upgradeCost(account, 'facilities', key);
        if (cost > capacity.budget*(key==='stadium'&&tier>=3?.5:.25) || cost>signingRoom(s,club,squads[club.id],0)) continue;
        spendTransferBudget(s,club.id,cost);
        facilities[key]++; break;
      }
      club.facilitySeason = s.season;
    }
  }
  function upgrade(s, group, key) {
    if(group==='facilities'&&key==='youth'&&s.leagues[0].tier===4&&reserveName(s.clubs[0].name))return {ok:false,message:'4부 2군 구단은 자체 아카데미를 운영하지 않습니다.'};
    if (!['staff', 'facilities'].includes(group) || !Object.hasOwn(s[group], key) || s[group][key] >= upgradeLimit(group, key) || s.pending) return { ok: false, message: '현재는 업그레이드할 수 없습니다.' };
    const cost = upgradeCost(s, group, key);
    if (s.budget < cost) return { ok: false, message: '구단 예산이 부족합니다.' };
    transact(s, -cost, group === 'staff' ? '스태프 영입' : '시설 확충'); s[group][key]++;
    return { ok: true, message: `${cost}억 원 투자 완료. 레벨 ${s[group][key]}로 개선되었습니다.` };
  }
  function talk(s, id, kind) {
    const p = player(s, id);
    if (!p || p.club !== 0 || s.pending || p.talked === `${s.season}-${s.week}` || !['encourage', 'praise', 'challenge'].includes(kind)) return { ok: false, message: '면담은 선수당 매주 한 번, 경기 종료 후 진행할 수 있습니다.' };
    p.talked = `${s.season}-${s.week}`;
    const effect = kind === 'encourage' ? 3 : kind === 'praise' ? (p.morale >= 60 ? 7 : -3) : (p.morale >= 55 ? 4 : -6);
    p.morale = clamp(p.morale + effect, 20, 100);
    return { ok: true, message: `${p.name} 면담 완료 · 사기 ${effect > 0 ? '+' : ''}${effect}` };
  }
  function validDirectors(s){
    if(s.directorVersion===undefined&&s.directors===undefined&&s.directorChanges===undefined&&s.directorSeasons===undefined)return s.clubs.every(c=>c.directorId===undefined&&c.directorActivity===undefined);
    if(s.directorVersion!==1||!Array.isArray(s.directors)||!Array.isArray(s.directorChanges)||!Array.isArray(s.directorSeasons)||s.clubs[0].directorId!==undefined||s.clubs[0].directorActivity!==undefined)return false;
    const integer=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isInteger(n)&&n>=min&&n<=max;
    const money=n=>Number.isFinite(n)&&n>=0;
    const football=x=>Object.hasOwn(AI_STYLES,x),investment=x=>Object.hasOwn(INVESTMENT_STYLES,x);
    const employed=new Set(s.clubs.slice(1).map(c=>c.directorId));
    if(employed.size!==s.clubs.length-1)return false;
    for(const [i,d] of s.directors.entries()){
      if(!d||d.id!==i+1||typeof d.name!=='string'||!d.name.length||d.name.length>100||!football(d.football)||!investment(d.investment)||!integer(d.ability,40,100)||!Array.isArray(d.career)||!d.career.length)return false;
      let previous=2025;
      for(const j of d.career){
        if(!integer(j.club,1,s.clubs.length-1)||!integer(j.from,previous+1,s.season)||j.to!==undefined&&!integer(j.to,j.from,s.season-1)||!integer(j.played)||!integer(j.points)||j.bestRank!==null&&!integer(j.bestRank,1,s.clubs.length)||!['seasons','targetsMet','promotions','relegations'].every(k=>integer(j[k]))||j.targetsMet>j.seasons||j.unassessed!==undefined&&!integer(j.unassessed,0,j.seasons-j.targetsMet)||!money(j.spent)||!money(j.sales))return false;
        previous=j.to??s.season;
      }
      const job=d.career.at(-1);
      if(employed.has(d.id)?job.to!==undefined||s.clubs[job.club].directorId!==d.id:job.to===undefined)return false;
    }
    for(const c of s.clubs.slice(1)){
      const d=directorOf(s,c),a=c.directorActivity;
      if(!d||d.football!==c.style||!integer(c.directorPoorSeasons)||!integer(c.directorMidtableSeasons)||typeof c.directorGoldenGeneration!=='boolean'||!a||a.season!==s.season||a.directorId!==d.id||!DIRECTOR_METRICS.every(k=>money(a[k])))return false;
    }
    for(const x of s.directorChanges){
      const before=s.directors[x?.previousDirector-1],after=s.directors[x?.newDirector-1];
      if(!x||!integer(x.club,1,s.clubs.length-1)||!integer(x.season,2027,s.season)||!before||!after||before===after||!Object.hasOwn(DIRECTOR_REASONS,x.reason)||x.reason==='initial'||x.previousInvestment!==before.investment||x.newInvestment!==after.investment||x.previousFootball!==before.football||x.newFootball!==after.football||!money(x.fee)||!before.career.some(j=>j.club===x.club&&j.to===x.season-1)||!after.career.some(j=>j.club===x.club&&j.from===x.season))return false;
    }
    const seasons=new Set();
    for(const x of s.coachChanges||[])if(x.directorId!==undefined){const d=s.directors[x.directorId-1];if(!d||d.football!==x.clubStyle||!d.career.some(j=>j.club===x.club&&j.from<=x.season&&(j.to??s.season)>=x.season))return false;}
    for(const x of s.directorSeasons){
      const d=s.directors[x?.directorId-1],key=`${x?.club}:${x?.season}`;
      if(!x||!integer(x.club,1,s.clubs.length-1)||!integer(x.season,2026,s.season-1)||seasons.has(key)||!d||x.investment!==d.investment||x.football!==d.football||!Object.hasOwn(OBJECTIVES,x.objective)||!integer(x.leagueSize,2,s.clubs.length)||!integer(x.rank,1,x.leagueSize)||!integer(x.expectedRank,1,x.leagueSize)||!integer(x.tier,1,4)||typeof x.targetMet!=='boolean'||!money(x.cash)||!money(x.baseBudget)||!DIRECTOR_METRICS.every(k=>money(x[k]))||!d.career.some(j=>j.club===x.club&&j.from<=x.season&&(j.to??s.season)>=x.season))return false;
      if(x.accounts!==undefined){
        const a=x.accounts;
        if(!a || !['standardGrant','grant','income','spent','wages','weeklyReceipts','weeklyOperating','idleCost','saleBalance'].every(k=>money(a[k])) ||
          ![a.openingCarry,a.closingCash,a.nextCarry].every(Number.isFinite) || !integer(a.incomeWeeks,0,52) ||
          a.grant!==x.baseBudget || a.grant>a.standardGrant || a.closingCash!==round(a.grant+a.openingCarry+a.income-a.spent) ||
          !['debt','debtIssued','debtRepaid'].every(k=>a[k]===undefined||money(a[k])) ||
          (a.debtIssued??0)>(a.debt??0) || a.nextCarry!==round(a.closingCash-a.idleCost+(a.debtIssued??0)))return false;
      }
      seasons.add(key);
    }
    for(const t of s.transfers){
      if(t.kind!==undefined&&!['release','internal','loan','free','transfer'].includes(t.kind))return false;
      if(t.swapPlayer!==undefined&&(t.kind!=='transfer'||!Number.isSafeInteger(t.swapPlayer)||t.swapPlayer<=0||t.swapPlayer===t.player))return false;
      for(const [idKey,modeKey,cid] of [['directorId','investment',t.to],['sellerDirectorId','sellerInvestment',t.from]])if(t[idKey]!==undefined){
        const d=s.directors[t[idKey]-1];
        if(!integer(t[idKey],1,s.directors.length)||!d||t[modeKey]!==d.investment||idKey==='directorId'&&t.football!==d.football||!d.career.some(j=>j.club===cid&&j.from<=t.season&&(j.to??s.season)>=t.season))return false;
      }
      if(t.directorId!==undefined&&(!money(t.assessedValue)||t.assessedValue<1||t.fee!==undefined&&!money(t.fee)||t.cost!==undefined&&!money(t.cost)))return false;
    }
    return true;
  }
  function validTransferAuctions(s){
    if(s.transferAuctions===undefined&&s.auctionHistory===undefined&&s.auctionTick===undefined)return true;
    if(!Array.isArray(s.transferAuctions)||!Array.isArray(s.auctionHistory)||!Number.isInteger(s.auctionTick)||s.auctionTick<0)return false;
    const money=n=>Number.isFinite(n)&&n>=0&&n<=1e12,club=n=>Number.isInteger(n)&&n>=0&&n<s.clubs.length;
    const players=new Map(s.players.map(p=>[p.id,p])),people=new Set([...s.players,...s.academy,...(s.aiAcademy||[]),...(s.retiredPlayers||[])].map(p=>p.id)),seen=new Set();
    for(const a of s.transferAuctions){
      const p=players.get(a.player);
      if(!p||p.club!==a.seller||p.loan||p.retired||seen.has(a.player)||!club(a.seller)||a.season!==s.season||!Number.isInteger(a.created)||a.created<0||a.created>s.auctionTick||!Number.isInteger(a.round)||a.round<1||a.round>3||!money(a.reserve)||a.reserve<=0||!Array.isArray(a.bids)||a.bids.length>7)return false;
      seen.add(a.player);const bidders=new Set();
      for(const b of a.bids){
        if(!club(b.club)||b.club===a.seller||bidders.has(b.club)||!money(b.cash)||!money(b.credit)||!money(b.salary)||!money(b.assessed)||!money(b.limit)||typeof b.withdrawn!=='boolean'||!Number.isInteger(b.raises)||b.raises<0||!Number.isFinite(b.score)||!['user',...Object.keys(INVESTMENT_STYLES)].includes(b.investment))return false;
        if(b.club===0){if(b.investment!=='user'||typeof b.academy!=='boolean'||b.swap!==null&&(!Number.isInteger(b.swap)||!people.has(b.swap))||b.swap===null&&b.credit!==0)return false;}
        else if(b.investment==='user'||b.credit!==0||b.outgoing!==null&&(!Number.isInteger(b.outgoing)||!people.has(b.outgoing)))return false;
        bidders.add(b.club);
      }
    }
    for(const a of s.auctionHistory){
      if(!Number.isInteger(a.player)||a.player<1||!club(a.seller)||!Number.isInteger(a.season)||a.season<2026||a.season>s.season||!Number.isInteger(a.week)||a.week<0||!Number.isInteger(a.rounds)||a.rounds<1||a.rounds>3||!money(a.reserve)||!money(a.fee)||!money(a.funds)||!['sold','unsold','expired','cancelled','retained'].includes(a.status)||a.winner!==null&&!club(a.winner)||!Array.isArray(a.bids)||a.bids.length>7)return false;
      const bidders=new Set();for(const b of a.bids){if(!club(b.club)||b.club===a.seller||bidders.has(b.club)||!money(b.cash)||!money(b.credit)||!money(b.assessed)||!money(b.limit)||!Number.isInteger(b.raises)||b.raises<0||typeof b.withdrawn!=='boolean'||!['user',...Object.keys(INVESTMENT_STYLES)].includes(b.investment))return false;bidders.add(b.club);}
      if(a.status==='sold'&&(!a.bids.some(b=>b.club===a.winner&&!b.withdrawn&&b.cash===a.fee&&b.cash+b.credit>=a.reserve)||a.winner===a.seller)||a.status!=='sold'&&(a.winner!==null||a.fee!==0))return false;
    }
    return true;
  }
  function validSave(s) {
    try {
      const validTier=n=>Number.isInteger(n)&&n>=1&&n<=4;
      const money=n=>Number.isFinite(n)&&n>=0;
      if(s.clubs.some(c=>c.debt!=null&&!money(c.debt)||c.parachute!=null&&(![1,2].includes(c.parachute.left)||!money(c.parachute.amount))))return false;
      if(s.clubs.some(c=>c.crisisPayroll!=null&&(!Number.isInteger(c.crisisPayroll.season)||!money(c.crisisPayroll.cap))))return false;
      if([...(s.players||[]),...(s.academy||[]),...(s.aiAcademy||[])].some(p=>p.signedTier!=null&&!validTier(p.signedTier)))return false;
      if(s.youthMacroEnabled!==undefined && typeof s.youthMacroEnabled!=='boolean')return false;
      if(s.youthMacroRules!==undefined && !validYouthRules(s.youthMacroRules))return false;
      if(s.youthMacroLast!==undefined) {
        const r=s.youthMacroLast;
        if(!r || !['season','week','summerWeek','signed','loaned','skipped','waiting'].every(k=>Number.isInteger(r[k])&&r[k]>=0) ||
          !Array.isArray(r.recent) || r.recent.length>6 || !r.recent.every(text=>typeof text==='string'))return false;
      }
      const invalidSaleBalance = a => a?.saleBalance !== undefined && (!Number.isFinite(a.saleBalance) || a.saleBalance < 0);
      if (s.clubs.some(c => invalidSaleBalance(c.marketSpending)) || s.economyLog?.some(invalidSaleBalance)) return false;
      for(const club of s.clubs){
        const account=club.marketSpending;
        if(!account)continue;
        if(['grantReduction','weeklyOperating','weeklyReceipts'].some(k=>account[k]!==undefined&&(!Number.isFinite(account[k])||account[k]<0)))return false;
        if(account.grantReduction && (club.id===0 || account.grantReduction>clubMarketFinances(s,club).standardGrant*.75))return false;
        if(account.incomeWeeks!==undefined && (!Number.isInteger(account.incomeWeeks)||account.incomeWeeks<0||account.incomeWeeks>52))return false;
      }
      if(s.countryFinances!==undefined) {
        const flags=s.leagues.filter(l=>l.tier===1).map(l=>l.flag);
        if(!s.countryFinances || Object.keys(s.countryFinances).length!==flags.length || !flags.every(flag=>{
          const v=s.countryFinances[flag];
          return v && Number.isFinite(v.scale) && v.scale>=.15 && v.scale<=1 &&
            Array.isArray(v.history) && v.history.length>=1 && v.history.length<=3 &&
            v.history.every((h,i)=>h && Number.isInteger(h.season) && h.season>=2026 && h.season<=s.season &&
              (i===0 || h.season>v.history[i-1].season) && Number.isFinite(h.income) && h.income>=0);
        }))return false;
      }
      if (!validClubRecords(s)) return false;
      if(s.leagues.some(l=>l.prestige!==undefined && (!Number.isFinite(l.prestige)||Math.abs(l.prestige)>8)))return false;
      if(s.competitions.some(c=>c.qualifyingTiers!==undefined && (c.kind!=='lower-continental'||!Array.isArray(c.qualifyingTiers)||c.qualifyingTiers.length!==c.participants.length||c.qualifyingTiers.some(t=>t!==3&&t!==4))))return false;
      if(!validDirectors(s)||!validTransferAuctions(s))return false;
      const tracking=s.costTrackingStart;
      if(tracking!==undefined && (!tracking || !Number.isInteger(tracking.season) || tracking.season<2026 || tracking.season>s.season || !Number.isInteger(tracking.week) || tracking.week<0 || !Number.isInteger(tracking.summerWeek) || tracking.summerWeek<0))return false;
      if(s.clubs.some(c=>c.openingSeason!==undefined && (!Number.isInteger(c.openingSeason)||c.openingSeason>s.season||!Number.isInteger(c.openingExpectedRank)||c.openingExpectedRank<1||c.openingExpectedRank>s.clubs.length)))return false;
      if(s.clubs.some(c=>c.development!==undefined && (!c.development||['under23Minutes','growth','debuts','firstTeamMinutes'].some(k=>!Number.isSafeInteger(c.development[k])||c.development[k]<0))))return false;
      if(s?.coachPolicyVersion!==undefined&&![1,2].includes(s.coachPolicyVersion))return false;
      if(s?.coachCareerVersion!==undefined&&s.coachCareerVersion!==1||s?.economyPolicyVersion!==undefined&&s.economyPolicyVersion!==1)return false;
      if(s?.userReserveFunds!==undefined&&(!Number.isFinite(s.userReserveFunds)||s.userReserveFunds<0))return false;
      if(s?.coaches!==undefined){
        if(!Array.isArray(s.coaches))return false;
        for(const [i,c] of s.coaches.entries()){
          if(!c||c.id!==i+1||typeof c.name!=='string'||c.name.length<1||c.name.length>100||!Object.hasOwn(AI_STYLES,c.style)||!Number.isInteger(c.ability)||c.ability<40||c.ability>100||!Array.isArray(c.career))return false;
          if(c.matchPlan!==undefined && (!c.matchPlan || !Object.entries(COACH_ORDERS).every(([field,orders]) => typeof c.matchPlan[field]==='string' && Object.hasOwn(orders,c.matchPlan[field]))))return false;
          if(!validPhases(c.matchPlan))return false;
          if(!validCoachPreferences(c.preferences))return false;
          for(const j of c.career)if(!Number.isInteger(j.club)||j.club<=0||j.club>=s.clubs.length||!Number.isInteger(j.from)||j.from<2026||j.from>s.season||j.to!==undefined&&(!Number.isInteger(j.to)||j.to<j.from||j.to>s.season)||!Number.isInteger(j.played)||j.played<0||!Number.isInteger(j.points)||j.points<0||j.bestRank!==null&&(!Number.isInteger(j.bestRank)||j.bestRank<1||j.bestRank>s.clubs.length))return false;
        }
      }
      if(s?.coaches!==undefined&&s.clubs.slice(1).some(c=>!Number.isInteger(c.coachId)||c.coachId<1||c.coachId>s.coaches.length||s.coaches[c.coachId-1].style!==c.coachStyle||s.coaches[c.coachId-1].career.at(-1)?.club!==c.id||s.coaches[c.coachId-1].career.at(-1)?.to!==undefined))return false;
      if(s?.economyLog!==undefined&&(!Array.isArray(s.economyLog)||s.economyLog.some(x=>!Number.isInteger(x.club)||x.club<0||x.club>=s.clubs.length||!Number.isInteger(x.season)||x.season<2026||x.season>s.season||['baseBudget','operating','squadCost'].some(k=>!Number.isFinite(x[k])||x[k]<0)||!Number.isFinite(x.carryover)||x.reserveFunds!==undefined&&(!Number.isFinite(x.reserveFunds)||x.reserveFunds<0))))return false;
      if(s?.summerWeek!==undefined&&(!Number.isInteger(s.summerWeek)||s.summerWeek<0||s.summerWeek>4||s.summerWeek>0&&s.week!==s.totalWeeks))return false;
      if(s?.weekSlot!==undefined&&(!Number.isInteger(s.weekSlot)||s.weekSlot<0||s.weekSlot>=fixtureSlots(s.fixtures[s.week]).length))return false;
      if(s?.weekHomeGames!==undefined&&(!Number.isInteger(s.weekHomeGames)||s.weekHomeGames<0||s.weekHomeGames>2))return false;
      for(const p of [...(s?.players||[]),...(s?.academy||[]),...(s?.aiAcademy||[])]) {
        if(['joinedAt','freeSince','renewedAt'].some(k=>p[k]!==undefined&&(!Number.isInteger(p[k])||p[k]<0)))return false;
        if(p.joinedClub!==undefined&&(!Number.isInteger(p.joinedClub)||p.joinedClub< -1||p.joinedClub>=s.clubs.length))return false;
        const o=p.contractOffer;
        if(o&&(!Number.isInteger(o.club)||o.club<=0||o.club>=s.clubs.length||!Number.isFinite(o.salary)||o.salary<=0||![1,2,3,4].includes(o.years)||!Number.isInteger(o.expires)))return false;
        if(p.reserveDebuts!==undefined && (!Array.isArray(p.reserveDebuts)||p.reserveDebuts.length>s.clubs.length||p.reserveDebuts.some(id=>!Number.isInteger(id)||!s.clubs[id])))return false;
        const callUp=p.reserveCallUp;
        if(callUp && (!Number.isInteger(callUp.reserve)||!s.clubs[callUp.reserve]||!Number.isInteger(callUp.parent)||!s.clubs[callUp.parent]||callUp.reserve===callUp.parent||!Number.isInteger(callUp.season)||callUp.season>s.season||!Number.isInteger(callUp.week)||callUp.week<0||!Number.isSafeInteger(callUp.minutes)||callUp.minutes<0))return false;
        const tc=p.trainingCompensation;
        if(tc&&(p.club!==-1||!Number.isInteger(tc.club)||tc.club<0||tc.club>=s.clubs.length||!Number.isInteger(tc.season)||tc.season<0||tc.season>s.season||tc.rate!==undefined&&(!Number.isFinite(tc.rate)||tc.rate<0||tc.rate>1)))return false;
        if(p.loan&&(['startOvr','startPotential'].some(k=>p.loan[k]!==undefined&&(!Number.isInteger(p.loan[k])||p.loan[k]<0||p.loan[k]>MAX_OVR))||['contractSeason','startSeason','startClubPlayed'].some(k=>p.loan[k]!==undefined&&(!Number.isInteger(p.loan[k])||p.loan[k]<0))||p.loan.buyoutChecks!==undefined&&(!p.loan.buyoutChecks||Object.entries(p.loan.buyoutChecks).some(([k,v])=>!['accepted','insufficient_minutes','overpriced','no_squad_need','insufficient_budget','wage_too_high','random_rejection'].includes(k)||!Number.isInteger(v)||v<0))))return false;
        if(p.loan&&(!Number.isInteger(p.loan.until)||p.loan.until<0||p.loan.owner===p.club||p.club<0||p.loan.academy!==undefined&&typeof p.loan.academy!=='boolean'||p.loan.purchasePrice!=null&&(!Number.isFinite(p.loan.purchasePrice)||p.loan.purchasePrice<=0)||p.loan.wageShare!==undefined&&(!Number.isInteger(p.loan.wageShare)||p.loan.wageShare<0||p.loan.wageShare>100)||p.loan.minutes!==undefined&&(!Number.isInteger(p.loan.minutes)||p.loan.minutes<0||p.loan.minutes>1800)||p.loan.fee!==undefined&&(!Number.isFinite(p.loan.fee)||p.loan.fee<=0)||p.loan.penaltyPercent!==undefined&&(!Number.isInteger(p.loan.penaltyPercent)||p.loan.penaltyPercent<0||p.loan.penaltyPercent>100||p.loan.penaltyPercent>0&&(!p.loan.fee||!p.loan.minutes))||p.loan.startMinutes!==undefined&&(!Number.isInteger(p.loan.startMinutes)||p.loan.startMinutes<0)))return false;
      }
      if(s.loanDecisions!==undefined){
        if(!Array.isArray(s.loanDecisions))return false;
        for(const x of s.loanDecisions){
          if(x?.loanRecord!==undefined) {
            const r=x.loanRecord,whole=v=>Number.isInteger(v)&&v>=0;
            if(r?.seasonAtSale!==undefined&&(!r.seasonAtSale||!['matches','starts','minutes','goals','assists','cleanSheets'].every(k=>r.seasonAtSale[k]===null||whole(r.seasonAtSale[k]))))return false;
            if(!r||typeof r.name!=='string'||!['GK','DF','MF','FW'].includes(r.pos)||
              ![r.contractWeek,r.contractSummer,r.promised].every(v=>v===null||whole(v))||
              !['matches','starts','minutes','goals','assists','cleanSheets'].every(k=>whole(r.stats?.[k])))return false;
          }
          if(x?.ovrGrowth!==null&&x?.ovrGrowth!==x?.endOvr-x?.startOvr||x?.startOvr===null&&x?.ovrGrowth!==null)return false;
          if(!x||!Number.isInteger(x.player)||!Number.isInteger(x.from)||x.from<0||x.from>=s.clubs.length||!Number.isInteger(x.to)||x.to<0||x.to>=s.clubs.length||x.loanSeason!==null&&(!Number.isInteger(x.loanSeason)||x.loanSeason<0)||!Number.isInteger(x.season)||x.season<0||!Number.isInteger(x.week)||x.week<0||x.startOvr!==null&&(!Number.isInteger(x.startOvr)||x.startOvr<0||x.startOvr>MAX_OVR)||!Number.isInteger(x.endOvr)||x.endOvr<0||x.endOvr>MAX_OVR||x.startPotential!==null&&(!Number.isInteger(x.startPotential)||x.startPotential<0||x.startPotential>MAX_OVR)||!Number.isInteger(x.loanMinutes)||x.loanMinutes<0||!Number.isFinite(x.option)||x.option<=0||!Number.isFinite(x.marketValue)||x.marketValue<=0||!['accepted','rejected'].includes(x.decision)||!['player_choice','player_declined','conditions_met','insufficient_minutes','overpriced','no_squad_need','insufficient_budget','wage_too_high','random_rejection','not_evaluated'].includes(x.reason)||!x.checks||Object.entries(x.checks).some(([k,v])=>!['accepted','insufficient_minutes','overpriced','no_squad_need','insufficient_budget','wage_too_high','random_rejection'].includes(k)||!Number.isInteger(v)||v<0))return false;
        }
      }
      if(s.coachChanges!==undefined&&(!Array.isArray(s.coachChanges)||s.coachChanges.some(x=>!x||!Number.isInteger(x.club)||x.club<=0||x.club>=s.clubs.length||!Number.isInteger(x.season)||x.season<2026||x.season>s.season||!Number.isInteger(x.leagueSize)||x.leagueSize<2||x.leagueSize>s.clubs.length||!Number.isInteger(x.rank)||x.rank<1||x.rank>x.leagueSize||!Number.isInteger(x.expectedRank)||x.expectedRank<1||x.expectedRank>x.leagueSize||![x.previousStyle,x.newStyle,x.clubStyle].every(style=>Object.hasOwn(AI_STYLES,style))||!['consecutive_underperformance','severe_underperformance'].includes(x.reason)||!Number.isFinite(x.squadOvr)||x.squadOvr<0||x.squadOvr>MAX_OVR||!x.squadStats||!['passing','vision','stamina','acceleration'].every(key=>Number.isFinite(x.squadStats[key])&&x.squadStats[key]>=0&&x.squadStats[key]<=MAX_OVR)||!Array.isArray(x.candidates)||x.candidates.length<1||x.candidates.length>7||x.candidates.some(candidate=>!Object.hasOwn(AI_STYLES,candidate?.style)||!Number.isFinite(candidate.score)||!validCoachPreferences(candidate.preferences)||candidate.previousClub!=null&&(!Number.isInteger(candidate.previousClub)||candidate.previousClub<=0||!s.clubs[candidate.previousClub])||candidate.coachId!=null&&(!Number.isInteger(candidate.coachId)||!s.coaches?.[candidate.coachId-1])))))return false;
      if(s.coachSeasons!==undefined&&(!Array.isArray(s.coachSeasons)||s.coachSeasons.some(x=>!x||!Number.isInteger(x.club)||x.club<=0||x.club>=s.clubs.length||!Number.isInteger(x.season)||x.season<2026||x.season>=s.season||!Number.isInteger(x.leagueSize)||x.leagueSize<2||x.leagueSize>s.clubs.length||!Number.isInteger(x.rank)||x.rank<1||x.rank>x.leagueSize||!Number.isInteger(x.expectedRank)||x.expectedRank<1||x.expectedRank>x.leagueSize||!Object.hasOwn(AI_STYLES,x.coachStyle)||!Number.isInteger(x.coachSince)||x.coachSince<2026||x.coachSince>x.season||!Object.hasOwn(FORMATIONS,x.formation)||!Number.isInteger(x.pts)||x.pts<0||!Number.isInteger(x.played)||x.played<0)))return false;
      if(s.reserveSeasons!==undefined&&(!Array.isArray(s.reserveSeasons)||s.reserveSeasons.some(x=>!x||!Number.isInteger(x.club)||x.club<0||x.club>=s.clubs.length||!reserveName(s.clubs[x.club].name)||!Number.isInteger(x.season)||x.season<2026||x.season>=s.season||['players','under23','over30','under23Minutes','promoted'].some(k=>!Number.isInteger(x[k])||x[k]<0)||x.under23>x.players||x.over30>x.players||x.under23+x.over30>x.players)))return false;
      if(s.promotionHistory!==undefined&&(!Array.isArray(s.promotionHistory)||s.promotionHistory.some(x=>!x||!Number.isInteger(x.club)||x.club<0||x.club>=s.clubs.length||!Number.isInteger(x.season)||x.season<2026||x.season>=s.season||typeof x.from!=='string'||typeof x.to!=='string'||typeof x.promoted!=='boolean')))return false;
      if(s.promotionPlayoffs!==undefined&&(!Array.isArray(s.promotionPlayoffs)||s.promotionPlayoffs.some(x=>!x||!Number.isInteger(x.season)||x.season<2026||x.season>=s.season||!PLAYOFF_ROUNDS.includes(x.round)||x.league!==undefined&&typeof x.league!=='string'||[x.high,x.low,x.winner].some(id=>!Number.isInteger(id)||id<0||id>=s.clubs.length)||x.high===x.low||![x.high,x.low].includes(x.winner)||[x.first,x.second,x.extra].some(score=>!Array.isArray(score)||score.length!==2||score.some(goal=>!Number.isInteger(goal)||goal<0))||!['aggregate','extra_time','higher_rank','penalties'].includes(x.decider))))return false;
      const validInstructions=xs=>Array.isArray(xs)&&xs.length===11&&xs.every(ins=>ins&&Object.entries(INSTRUCTIONS).every(([k,values])=>ins[k]===undefined||Object.hasOwn(values,ins[k]))&&['attack','defend'].every(phase=>[ins[phase+'X'],ins[phase+'Y']].every(v=>v==null||Number.isFinite(v)&&v>=5&&v<=95)));
      if(s?.instructions!==undefined&&!validInstructions(s.instructions))return false;
      if(s?.tacticPlans!==undefined&&(!Array.isArray(s.tacticPlans)||s.tacticPlans.length!==3||!s.tacticPlans.every(p=>p===null||p&&typeof p.name==='string'&&p.name.length<=40&&FORMATIONS[p.tactics?.formation]&&['mentality','line'].every(k=>[-1,0,1].includes(p.tactics[k]))&&['press','tempo','width','passing','focus'].every(k=>[0,1,2].includes(p.tactics[k]))&&validInstructions(p.instructions)&&Array.isArray(p.roles)&&p.roles.length===11&&p.roles.every(r=>['attack','balanced','defend'].includes(r)))))return false;
      if(s?.players?.some(p=>p.leagueStats!==undefined&&(!p.leagueStats||!Object.keys(emptyLeagueStats()).every(k=>Number.isInteger(p.leagueStats[k])&&p.leagueStats[k]>=0))))return false;
      if (s?.pending?.minute !== undefined && (!Number.isInteger(s.pending.minute) || s.pending.minute<0 || s.pending.minute>90 || s.pending.half.events.some(e=>e.minute>s.pending.minute))) return false;
      if (s?.players?.some(p => (p.position !== undefined && !Object.hasOwn(POSITIONS,p.position)) || (p.foot !== undefined && !['left','right','both'].includes(p.foot)) || (p.ambition !== undefined && (!Number.isFinite(p.ambition)||p.ambition<0||p.ambition>100)) || (p.attributes !== undefined && !Object.keys(DETAILS).every(k=>k==='kicking'&&p.attributes?.[k]===undefined||Number.isFinite(p.attributes?.[k])&&p.attributes[k]>=1&&p.attributes[k]<=MAX_OVR)))) return false;
      let expectedFixtures;
      const fixturePlan = () => expectedFixtures ||= schedule(s.clubs, s.leagues, s.calendarVersion);
      if (!s || s.version !== 3 || s.calendarVersion!==undefined&&![2,3,4].includes(s.calendarVersion) || s.ovrVersion!==undefined&&s.ovrVersion!==2 || !Number.isFinite(s.budget) || !Number.isInteger(s.seed) || !Number.isInteger(s.season) || !Number.isInteger(s.week) || s.week < 0 || !Number.isInteger(s.totalWeeks) || s.week > s.totalWeeks || s.totalWeeks !== fixturePlan().length || !((s.clubs?.length>=BASE_CLUBS&&s.clubs.length<=CLUBS.length+4&&s.leagues?.length===LEAGUES.length)||(s.clubs?.length===LEGACY_CLUBS&&s.leagues?.length===LEGACY_LEAGUES)) || !Number.isFinite(s.confidence) || !Number.isFinite(s.target)) return false;
      if (!s.cupPlan || typeof s.cupPlan.rotation !== 'boolean' || !['same', 'balanced', 'defensive', 'attacking'].includes(s.cupPlan.approach)) return false;
      if (!['players', 'news', 'incoming', 'watch', 'results', 'transfers', 'fixtures', 'scouting', 'academy', 'ledger', 'roles', 'competitions', 'cupResults', 'honors', 'promotionNews'].every(k => Array.isArray(s[k])) || (s.transferList !== undefined && !Array.isArray(s.transferList)) || JSON.stringify(s.fixtures) !== JSON.stringify(fixturePlan()) || s.roles.length !== 11 || !s.roles.every(r => ['attack', 'balanced', 'defend'].includes(r)) || !['attacking', 'balanced', 'defending', 'technique', 'fitness', 'rest'].includes(s.training) || ![0, 1, 2].includes(s.intensity)) return false;
      if (!['coach', 'scout', 'medic'].every(k => Number.isInteger(s.staff?.[k]) && s.staff[k] >= 1 && s.staff[k] <= 5) || !['training', 'youth'].every(k => Number.isInteger(s.facilities?.[k]) && s.facilities[k] >= 1 && s.facilities[k] <= upgradeLimit('facilities', k))) return false;
      if (['recovery', 'stadium'].some(k => s.facilities[k] !== undefined && (!Number.isInteger(s.facilities[k]) || s.facilities[k] < 0 || s.facilities[k] > 5)) || [...s.players, ...s.academy].some(p => p.cupMinutes !== undefined && (!Number.isInteger(p.cupMinutes) || p.cupMinutes < 0))) return false;
      if([...s.players,...s.academy].some(p=>p.youthMinutes!==undefined&&(!Number.isInteger(p.youthMinutes)||p.youthMinutes<0)))return false;
      if([...s.players,...s.academy].some(p=>p.youthStats!==undefined&&(!Array.isArray(p.youthStats)||p.youthStats.some(x=>!Number.isInteger(x.season)||['matches','starts','minutes','goals','assists'].some(k=>!Number.isInteger(x[k])||x[k]<0)||x.cleanSheets!==undefined&&(!Number.isInteger(x.cleanSheets)||x.cleanSheets<0)))))return false;
      const yl=s.youthLeague;
      if(yl!==undefined&&(!yl||!Number.isInteger(yl.season)||yl.season>s.season||!Number.isInteger(yl.startWeek)||yl.startWeek<0||yl.startWeek>100||!Number.isInteger(yl.round)||yl.round<0||yl.round>14||!Array.isArray(yl.clubs)||yl.clubs.length!==8||yl.clubs[0]!==0||new Set(yl.clubs).size!==8||!yl.clubs.every(id=>Number.isInteger(id)&&id>=0&&id<s.clubs.length)||!Array.isArray(yl.table)||yl.table.length!==8||!yl.table.every(t=>yl.clubs.includes(t.club)&&['played','wins','draws','losses','gf','ga','pts'].every(k=>Number.isInteger(t[k])&&t[k]>=0))||!Array.isArray(yl.results)||yl.results.length!==yl.round*4||!yl.results.every(m=>Number.isInteger(m.week)&&yl.clubs.includes(m.h)&&yl.clubs.includes(m.a)&&Number.isInteger(m.hg)&&m.hg>=0&&Number.isInteger(m.ag)&&m.ag>=0)))return false;
      if (s.clubs.some(c => c.lastSeason !== undefined && (!c.lastSeason || !['season', 'rank', 'played', 'pts', 'ga'].every(k => Number.isInteger(c.lastSeason[k]) && c.lastSeason[k] >= 0)||c.lastSeason.league!==undefined&&(!Number.isInteger(c.lastSeason.league)||c.lastSeason.league<0||c.lastSeason.league>=s.leagues.length)))) return false;
      if (s.clubs.some(c=>c.marketSpending!==undefined&&(!c.marketSpending||!Number.isInteger(c.marketSpending.season)||c.marketSpending.season<0||!Number.isFinite(c.marketSpending.amount)||c.marketSpending.amount<0||c.marketSpending.income!==undefined&&(!Number.isFinite(c.marketSpending.income)||c.marketSpending.income<0)||c.marketSpending.carryover!==undefined&&!Number.isFinite(c.marketSpending.carryover)||c.marketSpending.wages!==undefined&&(!Number.isFinite(c.marketSpending.wages)||c.marketSpending.wages<0)||c.marketSpending.sales!==undefined&&(!Number.isFinite(c.marketSpending.sales)||c.marketSpending.sales<0))))return false;
      if(s.clubs.some(c=>c.reserveFunds!==undefined&&(!Number.isFinite(c.reserveFunds)||c.reserveFunds<0)))return false;
      if(s.clubs.some(c=>c.reserveParentId!==undefined&&(!reserveName(c.name)||c.reserveParentId!==null&&(!Number.isInteger(c.reserveParentId)||!s.clubs[c.reserveParentId]||c.reserveParentId===c.id||reserveName(s.clubs[c.reserveParentId].name)||s.leagues[s.clubs[c.reserveParentId].league].flag!==s.leagues[c.league].flag))))return false;
      if (s.clubs.some(c => c.scouting !== undefined && (!Array.isArray(c.scouting) || c.scouting.length > 4 || c.scouting.some(r => !Number.isInteger(r.player) || !Number.isInteger(r.remaining) || r.remaining < 0 || r.remaining > 2)))) return false;
      if (s.clubs.some(c => c.style !== undefined && !Object.hasOwn(AI_STYLES,c.style))) return false;
      if (s.clubs.some(c=>c.tactics?.preset!==undefined&&!Object.hasOwn(AI_STYLES,c.tactics.preset))||s.tacticPlans?.some(p=>p?.tactics?.preset!==undefined&&!Object.hasOwn(AI_STYLES,p.tactics.preset)))return false;
      if(s.clubs.some(c=>!validPhases(c.tactics)) || s.tacticPlans?.some(p=>!validPhases(p?.tactics)))return false;
      if (s.clubs.some(c => c.coachStyle !== undefined && !Object.hasOwn(AI_STYLES,c.coachStyle) || c.coachSince !== undefined && (!Number.isInteger(c.coachSince) || c.coachSince < 2026 || c.coachSince > s.season) || c.coachPoorSeasons !== undefined && (!Number.isInteger(c.coachPoorSeasons) || c.coachPoorSeasons < 0))) return false;
      if (s.players.some(p => p.history !== undefined && (!Array.isArray(p.history) || p.history.some(h => !h || ['season', 'clubGames', 'appearances', 'minutes', 'goals', 'assists', 'cleanSheets'].some(k => h[k] !== undefined && (!Number.isFinite(h[k]) || h[k] < 0)))))) return false;
      const knownClub = id => Number.isInteger(id) && id>=0 && id<s.clubs.length;
      const nonnegativeInteger = n => Number.isSafeInteger(n) && n>=0;
      const validPlayerRecords = p => {
        if(p.youthGrowth!==undefined&&(!Array.isArray(p.youthGrowth)||p.youthGrowth.some(m=>
          !Array.isArray(m)||m.length!==5||!m.slice(0,4).every(Number.isInteger)||m[0]<2026||m[0]>s.season||
          m[1]<0||m[2]<0||m[2]>4||m[3]<1||m[3]>MAX_OVR||m[4]!==null&&(!Number.isInteger(m[4])||m[4]<0||m[4]>MAX_OVR))))return false;
        const origin=p.academyOrigin, spells=p.fourthRecruitments, costs=p.clubCosts;
        if (origin!==undefined && (!origin || !knownClub(origin.club) || !Number.isInteger(origin.season) ||
            origin.season<2026 || origin.season>s.season || ![1,2,3,4].includes(origin.tier) || !nonnegativeInteger(origin.minutes))) return false;
        if (spells!==undefined && (!Array.isArray(spells) || !spells.every(r=>r && knownClub(r.club) &&
            nonnegativeInteger(r.start) && nonnegativeInteger(r.minutes) && (r.end===undefined || nonnegativeInteger(r.end) && r.end>=r.start)))) return false;
        if (costs===undefined) return true;
        return costs && typeof costs==='object' && !Array.isArray(costs) && Object.entries(costs).every(([id,account])=>
          String(Number(id))===id && knownClub(Number(id)) && account && typeof account==='object' && !Array.isArray(account) &&
          Object.entries(account).every(([key,n])=>['wages','otherPaid','otherReceived'].includes(key) && Number.isFinite(n) && n>=0));
      };
      const validPlayer = (p, academy = false) => validPlayerRecords(p) && Number.isInteger(p.id) && typeof p.name === 'string' && p.name.length < 100 && Number.isInteger(p.club) && p.club >= (academy ? -2 : -1) && p.club < s.clubs.length && ['GK', 'DF', 'MF', 'FW'].includes(p.pos) && ['age', 'atk', 'def', 'tech', 'pace', 'fitness', 'morale', 'injury', 'banned', 'yellows', 'goals', 'appearances', 'potential', 'contract', 'salary'].every(k => Number.isFinite(p[k]) && p[k] >= 0) && (!p.loan || (Number.isInteger(p.loan.owner) && p.loan.owner >= 0 && p.loan.owner < s.clubs.length));
      if ([...s.players, ...s.academy, ...(s.retiredPlayers || [])].some(p => ['atk','def','tech','pace','potential'].some(k => p[k] > MAX_OVR) || p.attributes && !Object.keys(DETAILS).every(k => k === 'kicking' && p.attributes[k] === undefined || Number.isFinite(p.attributes[k]) && p.attributes[k] >= 1 && p.attributes[k] <= MAX_OVR))) return false;
      if (s.clubs.some(c => c.facilities !== undefined && (!c.facilities || !['training','youth','recovery','stadium'].every(k => Number.isInteger(c.facilities[k]) && c.facilities[k] >= (['training','youth'].includes(k) ? 1 : 0) && c.facilities[k] <= upgradeLimit('facilities', k))) || c.facilitySeason !== undefined && (!Number.isInteger(c.facilitySeason) || c.facilitySeason > s.season))) return false;
      if (s.retiredPlayers !== undefined && (!Array.isArray(s.retiredPlayers) || !s.retiredPlayers.every(p => validPlayer(p) && p.retired === true && p.club === -1 && !p.loan))) return false;
      if (s.worldYouthSeason !== undefined && (!Number.isInteger(s.worldYouthSeason) || s.worldYouthSeason > s.season)) return false;
      if (s.userYouthIntakeSeason !== undefined && (!Number.isInteger(s.userYouthIntakeSeason) || s.userYouthIntakeSeason > s.season)) return false;
      if (s.aiAcademy !== undefined && (!Array.isArray(s.aiAcademy) || !s.aiAcademy.every(p => validPlayer(p, true) && p.club === -2 && !p.loan && Number.isInteger(p.academyClub) && p.academyClub > 0 && p.academyClub < s.clubs.length && ['atk','def','tech','pace','potential'].every(k => p[k] <= MAX_OVR)))) return false;
      const allPlayers = [...s.players, ...s.academy, ...(s.aiAcademy || []), ...(s.retiredPlayers || [])];
      if (allPlayers.some(p => ['retirementRequestSeason','retirementDeferredSeason'].some(k => p[k] !== undefined && (!Number.isInteger(p[k]) || p[k] < 0 || p[k] > s.season)) || p.retirementRequestSeason !== undefined && (p.club !== 0 || p.loan || p.retired || p.age < 35 || p.retirementDeferredSeason === s.season))) return false;
      if (s.players.length < s.clubs.length * 11 || s.players.length > 100000 || s.players.some(p => p.retired) || !s.players.every(p => validPlayer(p)) || !s.academy.every(p => validPlayer(p, true)) || new Set(allPlayers.map(p => p.id)).size !== allPlayers.length) return false;
      if (!s.leagues.every(l => typeof l.name === 'string' && typeof l.country === 'string' && typeof l.flag === 'string') || !s.news.every(n => typeof n.title === 'string' && typeof n.text === 'string') || !s.transfers.every(t => typeof t.text === 'string' && (t.age === undefined || Number.isInteger(t.age) && t.age >= 0) && (t.ovr === undefined || Number.isInteger(t.ovr) && t.ovr >= 0 && t.ovr <= MAX_OVR) && (t.coachStyle===undefined||Object.hasOwn(AI_STYLES,t.coachStyle)) && (t.skills===undefined||t.skills&&['passing','vision','dribbling','stamina','acceleration','tackling'].every(key=>Number.isFinite(t.skills[key])&&t.skills[key]>=1&&t.skills[key]<=MAX_OVR))) || !s.ledger.every(l => Number.isFinite(l.amount) && typeof l.label === 'string') || !s.scouting.every(r => player(s, r.player) && Number.isFinite(r.remaining))) return false;
      if (!s.incoming.every(o => player(s, o.player)?.club === 0 && Number.isInteger(o.club) && o.club > 0 && o.club < s.clubs.length && Number.isFinite(o.cash) && o.cash >= 0 && /^(?:\d+-\d+|offer-\d+-\d+)$/.test(o.id))) return false;
      const matchPeople=new Set([...s.players,...s.academy,...(s.retiredPlayers||[])].map(p=>p.id));
      const validMatchStats=m=>m.playerStats===undefined||m.playerStats&&Object.entries(m.playerStats).every(([id,stats])=>matchPeople.has(Number(id))&&stats&&['minutes','starts','goals','assists','shots','onTarget'].every(k=>Number.isInteger(stats[k])&&stats[k]>=0)&&stats.minutes<=90&&stats.starts<=1&&stats.goals<=stats.onTarget&&stats.onTarget<=stats.shots);
      if(s?.pending?.enteredAt!==undefined&&(!s.pending.enteredAt||!Object.entries(s.pending.enteredAt).every(([id,n])=>player(s,id)&&Number.isInteger(n)&&n>=0&&n<=90)))return false;
      const validMatch = m => m && (m.neutral===undefined||typeof m.neutral==='boolean') && (m.income===undefined||m.income&&['broadcast','gate','prize'].every(k=>Number.isFinite(m.income[k])&&m.income[k]>=0)&&(!(m.neutral||m.h!==0)||m.income.gate===0)) && validMatchStats(m) && [m.h, m.a].every(id => Number.isInteger(id) && id >= 0 && id < s.clubs.length) && ['hg', 'ag', 'homeXg', 'awayXg', 'possession', 'week', 'season'].every(k => Number.isFinite(m[k])) && Array.isArray(m.shots) && m.shots.length === 2 && m.shots.every(Number.isFinite) && Array.isArray(m.events) && m.events.every(e => matchPeople.has(Number(e.player)) && Number.isFinite(e.minute) && Number.isInteger(e.club) && e.club >= 0 && e.club < s.clubs.length && typeof e.name === 'string' && typeof e.text === 'string');
      if (!s.results.every(validMatch) || (s.lastMatch && !validMatch(s.lastMatch)) || (s.pending && (!validMatch(s.pending.half) || s.pending.half.week !== s.week || !Array.isArray(s.pending.startLineup) || !s.pending.startLineup.every(id => player(s, id)?.club === 0) || !Array.isArray(s.pending.removed) || !Number.isInteger(s.pending.substitutions) || s.pending.substitutions < 0 || s.pending.substitutions > 5))) return false;
      if (s.pending?.auto !== undefined && typeof s.pending.auto !== 'boolean') return false;
      if (s.pending?.aiRemoved !== undefined && (!Array.isArray(s.pending.aiRemoved) || s.pending.aiRemoved.length > 5 || !s.pending.aiRemoved.every(id => player(s, id)?.club === (s.pending.half.h === 0 ? s.pending.half.a : s.pending.half.h)))) return false;
      const validClubId = id => Number.isInteger(id) && id >= 0 && id < s.clubs.length;
      if (s.clubs[0].league !== 0 || !s.leagues.every((l, li) => [1, 2, 3, 4].includes(l.tier) && typeof l.nation === 'string' && s.clubs.filter(c => c.league === li).length === l.teams.length) || !s.cupResults.every(validMatch)) return false;
      if(s.competitions.some(c=>c.formatVersion!==undefined&&c.formatVersion!==2||c.formatVersion===2&&(!['lower-cup','lower-continental'].includes(c.kind)||!Array.isArray(c.groupRounds)||c.groupRounds.length!==6||c.groupRounds.some(round=>!Array.isArray(round)||round.some(pair=>!Array.isArray(pair)||pair.length!==2||!pair.every(validClubId)))||!Array.isArray(c.qualifierSlots)||c.qualifierSlots.length!==c.groups.length||c.qualifierSlots.some((n,i)=>!Number.isInteger(n)||n<1||n>c.groups[i].length)||!Number.isInteger(Math.log2(c.qualifierSlots.reduce((n,x)=>n+x,0)))||c.weeks.length!==6+Math.log2(c.qualifierSlots.reduce((n,x)=>n+x,0)))))return false;
      if (![50,99].includes(s.competitions.length) || !s.competitions.every(c => /^[a-z0-9-]+$/.test(c.id) && typeof c.name === 'string' && ['europe', 'domestic', 'asia', 'world', 'league-cup', 'lower-cup', 'lower-continental'].includes(c.kind) && ['groups', 'knockout', 'complete', 'inactive'].includes(c.phase) && Array.isArray(c.participants) && c.participants.every(validClubId) && Array.isArray(c.next) && c.next.every(p => Array.isArray(p) && p.length === 2 && p.every(id => id === null || validClubId(id))) && Array.isArray(c.weeks) && c.weeks.every(Number.isInteger) && Number.isInteger(c.round) && c.round >= 0 && (c.winner === null || validClubId(c.winner)) && Array.isArray(c.results) && c.results.every(validMatch) && Array.isArray(c.groups) && c.groups.every(g => Array.isArray(g) && g.every(r => validClubId(r.id) && ['pts', 'gf', 'ga', 'played'].every(k => Number.isFinite(r[k])))) && (!['europe', 'asia', 'world', 'lower-continental'].includes(c.kind) || c.phase === 'inactive' || (Array.isArray(c.groupRounds) && c.groupRounds.length === 6 && c.groupRounds.every(r => Array.isArray(r) && r.every(pair => pair.length === 2 && pair.every(validClubId))))))) return false;
      if (!s.honors.every(h => validClubId(h.winner) && typeof h.competition === 'string' && Number.isInteger(h.season)) || !s.promotionNews.every(n => validClubId(n.club) && typeof n.from === 'string' && typeof n.to === 'string')) return false;
      // One pass over players instead of a roster scan per club.
      const rosterSizes = new Uint32Array(s.clubs.length);
      for (const p of s.players) if (Number.isInteger(p.club) && p.club >= 0 && p.club < rosterSizes.length) rosterSizes[p.club]++;
      return s.clubs.every((c, i) => c.id === i && Number.isInteger(c.league) && c.league >= 0 && c.league < LEAGUES.length && typeof c.name === 'string' && typeof c.short === 'string' && /^#[a-f0-9]{6}$/i.test(c.color) && typeof c.stadium === 'string' && FORMATIONS[c.tactics?.formation] && ['mentality', 'line'].every(k => [-1, 0, 1].includes(c.tactics[k])) && ['press', 'tempo', 'width', 'passing', 'focus'].every(k => [0, 1, 2].includes(c.tactics[k])) && Array.isArray(c.lineup) && c.lineup.length === 11 && new Set(c.lineup).size === 11 && c.lineup.every(id => player(s, id)?.club === c.id) && Array.isArray(c.form) && c.form.every(x => ['W', 'D', 'L'].includes(x)) && ['pts', 'gf', 'ga', 'played', 'wins', 'draws', 'losses'].every(k => Number.isFinite(c[k])) && rosterSizes[i] >= 11);
    } catch { return false; }
  }
  function importSave(s) {
    if (validSave(s)) {
      const upgraded = upgradeSave(s);
      if (upgraded.calendarVersion >= 2 && upgraded.calendarVersion < CURRENT_CALENDAR && upgraded.week < upgraded.totalWeeks) {
        const balanced = schedule(upgraded.clubs, upgraded.leagues, CURRENT_CALENDAR);
        const lockedWeeks = upgraded.week + (upgraded.pending || upgraded.weekSlot ? 1 : 0);
        // A match in progress, its results and its gate receipts must keep the original venue.
        if (JSON.stringify(balanced.slice(0, lockedWeeks)) === JSON.stringify(upgraded.fixtures.slice(0, lockedWeeks))) {
          upgraded.fixtures = balanced;
          upgraded.calendarVersion = CURRENT_CALENDAR;
        }
      }
      return validSave(upgraded) ? upgraded : null;
    }
    // shortcut: only migrate the unplayed 46-week/123-cup fork; later-season calendars need match-history migration.
    if (s?.version !== 3 || s.calendarVersion !== 2 || s.season !== 2026 || s.week !== 0 || s.totalWeeks !== 46 || s.fixtures?.length !== 46 || s.results?.length !== 0 || s.cupResults?.length !== 0 || s.competitions?.length !== 123 || s.clubs?.length !== CLUBS.length || s.leagues?.length !== LEAGUES.length || !Array.isArray(s.players) || s.players.length < s.clubs.length * 11 || s.players.length > 100000 || !Array.isArray(s.coaches) || s.coaches.length !== s.clubs.length - 1 || !s.clubs.every((c,i) => c?.id === i && Number.isInteger(c.league) && c.league >= 0 && c.league < s.leagues.length && c.tactics && Array.isArray(c.lineup)) || !s.leagues.every(l => l && typeof l.country === 'string' && Array.isArray(l.teams))) return null;
    try {
      const aliases = { '점유율':'점유', '토탈풋볼':'토탈 풋볼', '관계주의':'관계주의 축구', '다이렉트':'다이렉트 플레이', '수직적':'수직적 점유 축구', '윙플레이':'윙 플레이' };
      for (const coach of s.coaches) coach.style = aliases[coach.style] || coach.style;
      for (const club of s.clubs) {
        club.style = aliases[club.style] || club.style;
        club.coachStyle = aliases[club.coachStyle] || club.coachStyle;
        if (club.tactics.preset) club.tactics.preset = aliases[club.tactics.preset] || club.tactics.preset;
      }
      if (s.youthLeague === null || Array.isArray(s.youthLeague) && s.youthLeague.length === 0) delete s.youthLeague;
      s.calendarVersion = CURRENT_CALENDAR;
      s.fixtures = schedule(s.clubs,s.leagues,s.calendarVersion);
      s.totalWeeks = s.fixtures.length;
      initCompetitions(s);
      if (!validSave(s)) return null;
      const upgraded = upgradeSave(s);
      return validSave(upgraded) ? upgraded : null;
    } catch { return null; }
  }
  const api = { loanStat, MAX_OVR, FOURTH_WEEKLY_GRANT, upgradeLimit, clubFacilities, manageAIFacilities, clubMarketCapacity, commercialBonus, homeGate, cupNeutral, cupMatchIncome, weeklyIncome, weeklyWages, boardGrant, summerOpen, advanceSummerWeek, transferWindowLabel, loyalty, outsideOffer, loanOffers, loanOut, exerciseLoanOption, aiContractMarket, trainingCompensation, marketWage, contractDemand, seniorMinutes, prospectFactor, upgradeCost, facilityUpkeep, cupMatchPrize, cupWinnerPrize, defaultInstruction, tacticalPosition, setTarget, tacticPlan, DETAILS, POSITIONS, POSITION_GROUPS, SLOTS, INSTRUCTIONS, newGame, roster, ovr, value, wage, payroll, windowOpen, player, available, autoLineup, standings, leagueGroups, nextFixture, remainingLeagueGames, canRelease, setTactics, applyTacticPreset, setLineup, askingPrice, reserveName, reserveParent, deal, acceptOffer, toggleTransferList, getTransferOffers, sellPlayer, negotiateSale, contractTerminationPenalty, terminateContract, strength, startMatch, substitute, playWeek, nextSeason, validSave, importSave, promote, promoteReserve, demote, joinYouthLeague, renew, scout, upgrade, talk, groupTable, asianOrder, worldClubOrder, detail, upgradeSave, suitability, lineupScore, wageDemand, advanceMinute, setInstruction, matchPositions, autoWeek, filterPlayers, CLUBS, LEAGUES, FORMATIONS };
  api.resolveRetirement = resolveRetirement;
  api.ATTACK_PATTERNS = ATTACK_PATTERNS;
  api.TACTICAL_PHASES = TACTICAL_PHASES;
  api.teamPlan = teamPlan;
  api.playerFinances = playerFinances;
  Object.assign(api,{leagueMarketLevel,auctionValuation,auctionOf,auctionAvailable,auctionPlan,startTransferAuction,advanceTransferAuction,withdrawTransferBid,transferLocked,INVESTMENT_STYLES,DIRECTOR_REASONS,directorOf,directorPolicy,directorSituation,directorRecruitment});
  api.corePlayers = corePlayers;
  api.agingLoss = agingLoss;
  api.injuryDuration = injuryDuration;
  api.leaguePosition = leaguePosition;
  api.marketAvailability = marketAvailability;
  api.clubRecords = clubRecords;
  api.CLUB_LEGEND_RULE = CLUB_LEGEND_RULE;
  api.rawOvr = rawOvr;
  api.runYouthMacro = runYouthMacro;
  api.loanLeagueRecord = loanLeagueRecord;
  api.seasonLeagueRecord = seasonLeagueRecord;
  api.youthMacroFreeAgent = p=>matchesYouthFA(p,defaultYouthRules);
  api.youthMacroTargets = youthMacroTargets;
  api.defaultYouthRules = defaultYouthRules;
  api.validYouthRules = validYouthRules;
  api.countryFinanceScale = countryFinanceScale;
  api.seasonSteps = seasonSteps;
  api.lowerWeeklyGrant=lowerWeeklyGrant;
  api.captureMarketOpening=captureMarketOpening;
  api.setMarketObserver = fn => { marketObserver = fn; };
  api.legacyOvr = legacyOvr;
  api.promotionRule = (s, league) => groupRule(s, league)?.rule || null;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FM = api;
})(globalThis);
