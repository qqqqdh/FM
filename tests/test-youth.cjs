'use strict';
// node tests/test-youth.cjs [save.json]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const G = require('../engine.js');
const s = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : G.newGame(42, G.CLUBS.findIndex(c => c[0] === '대전 코레일'));
if (!process.argv[2]) {
  const average = (flag, tier) => {
    const clubs = new Set(s.clubs.filter(c => s.leagues[c.league].flag === flag && s.leagues[c.league].tier === tier).map(c => c.id));
    const ratings = s.players.filter(p => clubs.has(p.club)).map(G.ovr);
    return ratings.reduce((sum, n) => sum + n, 0) / ratings.length;
  };
  for (const tier of [1, 3]) assert(average('EN', tier) > average('KR', tier) && average('EN', tier) > average('JP', tier) && Math.min(average('KR', tier), average('JP', tier)) > average('SA', tier) && average('SA', tier) > average('TH', tier));
  const starters = G.autoLineup(s).map(id => G.ovr(G.player(s, id)));
  assert(s.academy.every(p => G.ovr(p) < starters.reduce((sum, n) => sum + n, 0) / starters.length));
  assert(s.academy.every(p => p.potential > G.ovr(p)));
  s.season = 2035; s.players.forEach(p => { p.age += 9; });
  // This artificial time jump must advance seasonal staff records and discard pending 2026 auctions.
  for(const c of s.clubs)if(c.directorActivity)c.directorActivity.season=s.season;
  s.transferAuctions=[];
}
const squadSnapshot = () => JSON.stringify(G.roster(s).map(({retirementRequestSeason, ...p}) => p));
const own = squadSnapshot(), budget = s.budget;
const ids = new Set([...s.players,...(s.aiAcademy||[])].map(p => p.id));
const u23 = c => / U-?23$/.test(c.name) || c.name.startsWith('용 ');
const overageU23=s.players.filter(p=>p.club>0&&u23(s.clubs[p.club])&&p.age>23).length;
G.upgradeSave(s);
assert.equal(squadSnapshot(), own, 'preserve our squad apart from retirement requests');
assert.equal(s.budget, budget);
// The AI intake joins club academies; prospects good enough step straight into the senior squad.
const fresh = [...s.players, ...s.aiAcademy].filter(p => !ids.has(p.id));
const reserves = s.clubs.slice(1).filter(c => G.reserveName(c.name));
const regularFresh=fresh.filter(p=>!u23(s.clubs[p.joinedClub]));
assert.equal(regularFresh.length, s.clubs.slice(1).filter(c => !G.reserveName(c.name) && s.leagues[c.league].tier !== 4).length * 2 + s.clubs.slice(1).filter(c=>s.leagues[c.league].tier===4 && !G.reserveName(c.name)).length);
assert.equal(fresh.length-regularFresh.length,overageU23,'overage U23 players get young replacements');
assert(regularFresh.every(p => !reserves.some(c => c.id === p.joinedClub)), 'reserve teams do not generate academy intakes');
for (const position of Object.keys(G.POSITIONS)) assert(fresh.filter(p => p.position === position).length > 100, position);
assert(regularFresh.every(p => p.age >= 16 && p.age <= 18) && fresh.every(p => p.age <= 23 && G.POSITION_GROUPS[p.pos].includes(p.position)));
const snapshot = JSON.stringify(s);
G.upgradeSave(s);
assert.equal(JSON.stringify(s), snapshot, 'loading twice must not create more players');
assert(G.validSave(JSON.parse(snapshot)), 'repaired save round-trip');
for (const p of s.retiredPlayers) { assert.equal(G.player(s, p.id), p); assert(!G.canRelease(s, p.id)); }
const retired = s.retiredPlayers[0];
assert(!G.deal(s, retired.id, 0).ok);
assert(!G.scout(s, retired.id).ok);
const broken = JSON.parse(snapshot); broken.retiredPlayers[0].id = broken.players[0].id;
assert(!G.validSave(broken), 'retired IDs cannot collide');
const previousMax = Math.max(...s.players.map(p => p.id), ...s.academy.map(p => p.id), ...s.aiAcademy.map(p => p.id), ...s.retiredPlayers.map(p => p.id));
s.week = s.totalWeeks;
assert(G.nextSeason(s));
assert([...s.players.filter(p => p.club > 0), ...s.aiAcademy].filter(p => p.id > previousMax).length >= s.clubs.slice(1).filter(c => !G.reserveName(c.name) && s.leagues[c.league].tier !== 4).length * 2, 'annual AI intake');
assert(s.clubs.filter(u23).every(c=>G.roster(s,c.id).every(p=>p.age<=23)),'U23 clubs cannot keep overage players');
assert(G.validSave(JSON.parse(JSON.stringify(s))), 'next season save remains valid');
const parentGame=G.newGame(42,G.CLUBS.findIndex(c=>c[0]==='전북 현대'));
const reserve=parentGame.clubs.find(c=>c.name==='전북 현대 B');
assert.equal(G.reserveParent(parentGame,reserve)?.id,0);
assert.equal(G.loanOffers(parentGame,parentGame.academy[0].id)[0].club,reserve.id,'parent youth gets affiliate priority');
assert(G.loanOut(parentGame,parentGame.academy[0].id,reserve.id).ok,'affiliate can loan parent youth');
const reserveGame=G.newGame(42,G.CLUBS.findIndex(c=>c[0]==='전북 현대 B'));
assert.equal(reserveGame.academy.length,0);
const parent=G.reserveParent(reserveGame,reserveGame.clubs[0]);
const prospect=G.roster(reserveGame,parent.id).find(p=>p.age<=20);
assert(prospect && G.askingPrice(reserveGame,prospect.id)===Math.max(1,Math.ceil(G.value(prospect)*.6)));
console.log('Youth intake, positions, migration, retirement and next season: OK');
