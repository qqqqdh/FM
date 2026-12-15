'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const copy = s => JSON.parse(JSON.stringify(s));
const key = flag => ['SC', 'AU'].includes(flag) ? 'EN' : flag === 'BE' ? 'NL' : flag;
const duplicateKeys = s => {
  const counts = new Map();
  for (const p of s.players.filter(p => p.club >= 0)) {
    const flag = s.leagues[s.clubs[p.club].origin].flag;
    const name = `${key(flag)}|${p.name}`;
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts.values()].filter(n => n > 1);
};

const s = G.newGame(42);
const duplicates = duplicateKeys(s);
assert(duplicates.length <= 4, `generated names repeated too often: ${duplicates.length}`);
assert(Math.max(...duplicates, 1) <= 2, 'a generated name should not repeat more than once');
assert(Object.values(s.nameState).every(state => state.next < state.total), 'initial name pools should not wrap');
assert(s.players.filter(p => s.leagues[s.clubs[p.club].league].flag === 'KR' && !/^[가-힣]{2,3}$/.test(p.name)).length <= 4, 'Korean generated names should have a surname and one or two given-name syllables');
assert(G.validSave(copy(s)));

const oldPool = copy(s); oldPool.nameState.IT.total = 6216;
const migrated = G.importSave(oldPool);
assert(migrated, 'old name-pool metadata remains loadable');
assert.deepEqual(migrated.players.map(p=>p.name),s.players.map(p=>p.name),'pool expansion never renames existing players');
assert.equal(migrated.seed,s.seed,'loading old pool metadata does not consume randomness');

const legacy = copy(s);
legacy.players[0].name = '차지안도윤';
legacy.players[1].name = '김민';
legacy.academy[0].name = '장지안도윤';
legacy.transfers.push({player:legacy.players[0].id,text:'차지안도윤 → 이적',season:legacy.season,week:0});
legacy.news.push({title:'차지안도윤 영입',text:'차지안도윤 계약',type:'transfer',week:0});
G.upgradeSave(legacy);
assert.equal(legacy.players[0].name, '차지안');
assert.equal(legacy.players[1].name, '김민');
assert.equal(legacy.academy[0].name, '장지안');
assert.equal(legacy.transfers.at(-1).text, '차지안 → 이적');
assert.equal(legacy.news.at(-1).text, '차지안 계약');
assert.equal(legacy.news.at(-1).title, '차지안 영입');
assert(G.validSave(legacy));
G.upgradeSave(legacy);
assert.equal(legacy.transfers.at(-1).text, '차지안 → 이적', 'name repair is idempotent');

const loaded = G.upgradeSave(copy(s));
loaded.week = loaded.totalWeeks;
assert(G.nextSeason(loaded));
assert(G.validSave(copy(loaded)));
assert(loaded.nameState.KR.next > s.nameState.KR.next, 'name sequence continues after a season');
assert(duplicateKeys(loaded).length <= 8);
assert(Math.max(...duplicateKeys(loaded), 1) <= 2);
console.log(`PASS: ${s.players.length} initial players, ${duplicates.length} duplicate name keys, persisted name sequences and youth intake.`);
