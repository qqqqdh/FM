'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

const player = (id, position, pos) => ({id, position, pos, atk:70, def:70, tech:70, pace:70});
const strikers = Array.from({length:32},(_,i) => G.detail(player(i+1,'ST','FW')));
assert(strikers.some(p => p.attributes.finishing > p.attributes.heading + 10));
assert(strikers.some(p => p.attributes.heading > p.attributes.finishing + 10));
assert(strikers.every(p => G.ovr(p) === 70));
for (const p of strikers) assert(Math.abs((p.attributes.finishing + p.attributes.heading) / 2 - p.atk) <= 1);

const keepers = Array.from({length:32},(_,i) => G.detail(player(i+1,'GK','GK')));
const backs = Array.from({length:32},(_,i) => G.detail(player(i+1,'CB','DF')));
const average = (xs,key) => xs.reduce((sum,p) => sum + p.attributes[key],0) / xs.length;
assert(average(keepers,'reflexes') > average(backs,'reflexes') + 15);
assert(average(keepers,'handling') > average(backs,'handling') + 15);

const legacy = player(200,'CM','MF');
legacy.attributes = Object.fromEntries(Object.keys(G.DETAILS).map((k,i) => [k,45+i]));
const saved = JSON.stringify(legacy.attributes);
G.detail(legacy);
assert.equal(JSON.stringify(legacy.attributes),saved,'existing detailed attributes are preserved');

const s = G.newGame(42), squad = G.roster(s);
squad.forEach(p => {
  p.age = 18; p.potential = 110;
  p.atk = p.def = p.tech = p.pace = 60;
  Object.keys(p.attributes).forEach(k => { p.attributes[k] = 60; });
});
const before = new Map(squad.map(p => [p.id,{tech:p.tech,attributes:{...p.attributes}}]));
s.training = 'technique'; s.staff.coach = 5; s.facilities.training = 5;
for (let i=0;i<3;i++) G.autoWeek(s);
const grown = squad.filter(p => p.tech > before.get(p.id).tech);
assert(grown.length > 0,'training produces measurable growth');
assert(grown.some(p => {
  const gain = p.tech - before.get(p.id).tech;
  const changes = ['passing','vision','dribbling','crossing'].map(k => p.attributes[k] - before.get(p.id).attributes[k]);
  return new Set(changes).size > 1 && changes.reduce((sum,n) => sum+n,0) === gain*4;
}),'growth is distributed unevenly while keeping the group average aligned');
assert(G.validSave(s));
console.log('PASS: distinct new profiles, unchanged OVR, preserved legacy attributes and varied bounded growth.');
