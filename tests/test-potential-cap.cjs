'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

const s = G.newGame(42);
const keeper = s.academy.find(p => p.pos === 'GK');
Object.assign(keeper,{atk:73,def:109,tech:75,pace:82,potential:99});
const original = {age:keeper.age,potential:keeper.potential,def:keeper.def};
assert.equal(G.ovr(keeper),100);
G.upgradeSave(s);
assert.equal(keeper.age,original.age);
assert.equal(keeper.potential,99);
assert.equal(keeper.def,original.def-1);
assert.equal(G.ovr(keeper),99);
const snapshot = JSON.stringify(keeper);
G.upgradeSave(s);
assert.equal(JSON.stringify(keeper),snapshot,'repair runs only once');
assert(G.validSave(JSON.parse(JSON.stringify(s))));
console.log('PASS: an existing youth goalkeeper above potential is repaired without changing age or potential');
