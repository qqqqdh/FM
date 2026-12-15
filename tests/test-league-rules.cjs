'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const G = require('../engine.js');
const source = fs.readFileSync(`${__dirname}/../app.js`, 'utf8');
const render = source.slice(source.indexOf('function leagueTabs()'), source.indexOf('function cupStrip()'));
const state = {leagues:G.LEAGUES, clubs:G.CLUBS.map((c,id) => ({id,league:c[4],name:c[0],pts:0,gf:0,ga:0}))};
for (const [country,tier] of [['ITALY',3],['GERMANY',4],['FRANCE',4],['BRAZIL',4],['SPAIN',3],['SPAIN',4]]) {
  const viewedLeague = state.leagues.findIndex(l => l.country === country && l.tier === tier);
  const rule = G.promotionRule(state,viewedLeague); assert(rule);
  const html = vm.runInNewContext(`${render}; leagueTabs()`, {G,state,viewedLeague,esc:String});
  assert(html.includes(rule), `${country}:${tier} must show the engine's promotion rule`);
  assert(!html.includes('상위 2팀 자동 승격'), `${country}:${tier} must not show the generic rule`);
}
const viewedLeague = state.leagues.findIndex(l => l.country === 'ENGLAND' && l.tier === 2);
assert(vm.runInNewContext(`${render}; leagueTabs()`, {G,state,viewedLeague,esc:String}).includes('상위 2팀 자동 승격'));
console.log('PASS: grouped-league rules match the engine and ordinary league guidance remains available');
