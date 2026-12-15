'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const s = G.newGame(1289);
assert.equal(s.clubRecordsStart.legacy, false);
assert.deepEqual(G.clubRecords(s, 0).players, []);
assert.equal(G.clubRecords(s, 0).seasons[0].rank, null);

function checkGoals(id) {
  const matches = [...s.results, ...s.cupResults].filter(m => m.h === id || m.a === id);
  const goals = matches.reduce((n,m) => n+(m.h === id ? m.hg : m.ag), 0);
  assert.equal(G.clubRecords(s,id).players.reduce((n,p) => n+p.goals,0), goals);
}
G.playWeek(s);
const club = s.clubs[0], rival = s.clubs[1];
const keeper = G.player(s,club.lineup[0]), other = G.player(s,rival.lineup[0]);
assert.ok(club.recordPlayers[keeper.id].apps);
const oldApps = club.recordPlayers[keeper.id].apps;
// Mimic a mid-season loan across two active squads. Each match must stay with the fielding club.
keeper.club = rival.id;
other.club = club.id;
[club.lineup[0], rival.lineup[0]] = [other.id, keeper.id];
for (let i=0; i<4 && !rival.recordPlayers?.[keeper.id]; i++) G.playWeek(s);
assert.equal(club.recordPlayers[keeper.id].apps, oldApps);
assert.ok(rival.recordPlayers[keeper.id].apps > 0);
assert.equal(rival.recordPlayers[keeper.id].seasons, 1);
checkGoals(0);
checkGoals(1);
const before = JSON.stringify(G.clubRecords(s,0));
G.upgradeSave(s);
assert.equal(JSON.stringify(G.clubRecords(s,0)), before);
assert.ok(G.validSave(s));

// Migrate a legacy career with a retired defender, a mid-season transfer and current totals.
for (const c of s.clubs) { delete c.recordPlayers; delete c.recordSeasons; }
delete s.clubRecordsStart;
s.season = 2030;
const veteran = s.players.find(p => p.club === 0 && p.pos === 'DF');
veteran.history = [2026,2027,2028,2029].map(season => ({
  season, club:0, appearances:35, goals:1, cupGoals:2, assists:1, cleanSheets:0
}));
s.transfers.push({season:2028, week:12, player:veteran.id, from:1, to:0});
veteran.retired = true;
veteran.club = -1;
s.players = s.players.filter(p => p.id !== veteran.id);
(s.retiredPlayers ||= []).push(veteran);
G.upgradeSave(s);
const record = G.clubRecords(s,0);
const retired = record.players.find(p => p.id === veteran.id);
assert.deepEqual([retired.seasons,retired.apps,retired.goals,retired.assists], [3,105,9,3]);
assert.ok(!record.legends.some(p => p.id === veteran.id));
assert.equal(s.clubRecordsStart.legacy, true);
assert.equal(G.player(s,retired.id).retired, true);

// Test both mandatory thresholds, the four alternative milestones, and retirement eligibility.
const base = {...club.recordPlayers[veteran.id], seasons:6, apps:150, goals:0, assists:0, sheets:0};
for (const [changes,milestones] of [
  [{seasons:5,apps:250,goals:120},[]], [{apps:149,assists:90},[]],
  [{apps:249,goals:119,assists:89,pos:'GK',sheets:89},[]],
  [{apps:250},['apps']], [{goals:120},['goals']], [{assists:90},['assists']],
  [{pos:'GK',sheets:90},['sheets']], [{pos:'DF',sheets:90},[]],
  [{apps:250,goals:120,assists:90},['apps','goals','assists']]
]) {
  club.recordPlayers[veteran.id] = {...base,...changes};
  const result=G.clubRecords(s,0);
  assert.deepEqual(result.legends.find(p=>p.id===veteran.id)?.milestones || [], milestones);
  assert.equal(result.players.find(p=>p.id===veteran.id).apps,club.recordPlayers[veteran.id].apps);
}
console.log('Club records passed for league/cup totals, transfers, legacy migration, retirement and legend selection.');
