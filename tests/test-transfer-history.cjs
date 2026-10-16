'use strict';
const completeDeal=require('./auction-helper.cjs');
const assert = require('node:assert/strict');
const G = require('../engine.js');

const s = G.newGame(42);
const offer = s.incoming[0], sold = G.player(s,offer.player);
const age = sold.age, ovr = G.ovr(sold);
assert(G.acceptOffer(s,offer.id).ok);
const sale = s.transfers[0];
assert.equal(sale.age,age);
assert.equal(sale.ovr,ovr);

s.week = s.totalWeeks;
assert(G.nextSeason(s));
assert.equal(sale.age,age, 'past transaction retains the age at sale');
assert.equal(sale.ovr,ovr, 'past transaction retains the OVR at sale');
G.playWeek(s);
const fa = s.transfers.find(t => t.text.includes('FA 영입'));
assert(fa && Number.isInteger(fa.age) && Number.isInteger(fa.ovr));
assert.equal(fa.age,G.player(s,fa.player).age);
assert.equal(fa.ovr,G.ovr(G.player(s,fa.player)));
assert.equal(fa.from,-1);
assert.equal(fa.coachStyle,s.clubs[fa.to].coachStyle);
assert.equal(fa.skills.passing,G.detail(G.player(s,fa.player)).attributes.passing);
assert(s.transfers.every(t => Number.isInteger(t.age) && Number.isInteger(t.ovr)));
assert(G.validSave(JSON.parse(JSON.stringify(s))));

const legacy = JSON.parse(JSON.stringify(s));
for (const t of legacy.transfers) { delete t.age; delete t.ovr; }
assert(G.validSave(legacy), 'older transaction logs remain loadable');
G.upgradeSave(legacy);
assert.equal(legacy.transfers[0].ovr,undefined, 'unknown historical OVR is not guessed');
console.log('PASS: transaction age/OVR snapshots survive seasons and legacy logs remain valid');
