'use strict';
// node tests/test-performance.cjs — stable lineup ties and one price lookup per recommendation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const G = require('../engine.js');

function originalLineup(s, club, formation, squad) {
  let pool = squad.filter(G.available);
  if (pool.length < 11) pool = squad.slice();
  const bonus = p => p.loan?.owner === 0 && club !== 0 &&
    (p.leagueStats?.minutes || 0) - (p.loan.startMinutes || 0) < (p.loan.minutes || 0) ? 20 : 0;
  return G.SLOTS[formation].map(pos => {
    pool.sort((a, b) => G.lineupScore(b, pos, club ? s.clubs[club].tactics : null) + bonus(b) - G.lineupScore(a, pos, club ? s.clubs[club].tactics : null) - bonus(a));
    return pool.shift().id;
  });
}

const s = G.newGame(42);
for (const club of [0, 1, 30]) {
  const squad = G.roster(s, club);
  for (const formation of Object.keys(G.SLOTS)) {
    assert.deepEqual(G.autoLineup(s, club, formation, squad), originalLineup(s, club, formation, squad));
  }
  // Equal ratings exercise stable ordering across different slots; only 10 fit players forces fallback.
  const tied = squad.map((p, i) => ({ ...p, age: 20, atk: 60, def: 60, tech: 60, pace: 60,
    fitness: 100, position: 'CM', attributes: { ...p.attributes, stamina: 60 }, injury: i >= 10 ? 1 : 0,
    loan: i === 0 ? { owner: 0, minutes: 900, startMinutes: 0 } : null }));
  for (const formation of Object.keys(G.SLOTS)) {
    assert.deepEqual(G.autoLineup(s, club, formation, tied), originalLineup(s, club, formation, tied));
  }
}

const sample = { ...s, players: s.players.slice(0, 250) };
for (const sort of ['priceAsc', 'priceDesc']) {
  const expected = sample.players.filter(p => p.club !== 0 && G.askingPrice(sample,p.id) <= 500)
    .sort((a,b) => (G.askingPrice(sample,a.id)-G.askingPrice(sample,b.id))*(sort === 'priceAsc' ? 1 : -1) || a.id-b.id);
  assert.deepEqual(G.filterPlayers(sample,{sort,maxPrice:500}).map(p=>p.id),expected.map(p=>p.id));
}

const source = fs.readFileSync(`${__dirname}/../app.js`, 'utf8');
const recommend = source.slice(source.indexOf('function recommendations()'), source.indexOf('function scoutCard('));
const players = Array.from({ length: 80 }, (_, i) => ({ id: i, club: i % 9 === 0 ? 0 : 1, rating: i % 5, price: i % 7 }));
let priceReads = 0;
const rules = { ovr: p => p.rating, askingPrice: (_, id) => { priceReads++; return players[id].price; },
  canRelease: (_, id) => id % 4 === 0 };
const context = vm.createContext({ state: { players }, G: rules });
vm.runInContext(recommend, context);
const expected = () => players.filter(p => p.club !== 0)
  .sort((a, b) => (b.rating - b.price * .17) - (a.rating - a.price * .17))
  .slice(0, 30).filter(p => rules.canRelease(null, p.id)).slice(0, 3).map(p => p.id);
assert.deepEqual(Array.from(vm.runInContext('recommendations()', context), p => p.id), expected());
assert.equal(priceReads, players.filter(p => p.club !== 0).length);
rules.canRelease = () => false;
assert.equal(vm.runInContext('recommendations()', context).length, 0);
console.log('PASS: lineup selection, stable ties, injury fallback, loan promises, recommendation order and linear price lookups.');
