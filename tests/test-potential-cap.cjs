'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const { setRating } = require('./rating-helper.cjs');

const s = G.newGame(42);
const keeper = s.academy.find(p => p.pos === 'GK');
// Goalkeeper ratings move ~1.1 per attribute point, so aim just above the potential of 99.
const rating = setRating(G,keeper,101);
assert(rating > 99);
keeper.potential = 99;
const original = {age:keeper.age,potential:keeper.potential,def:keeper.def};
G.upgradeSave(s);
assert.equal(keeper.age,original.age);
assert.equal(keeper.potential,99);
assert(keeper.def < original.def, 'the repair lowers ability, not potential');
assert(G.ovr(keeper) <= 99 && G.ovr(keeper) >= 97);
const snapshot = JSON.stringify(keeper);
G.upgradeSave(s);
assert.equal(JSON.stringify(keeper),snapshot,'repair runs only once');
assert(G.validSave(JSON.parse(JSON.stringify(s))));
console.log('PASS: an existing youth goalkeeper above potential is repaired without changing age or potential');
