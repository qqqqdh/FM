'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

const player = (id, position, pos) => ({id, position, pos, atk:70, def:70, tech:70, pace:70});
const strikers = Array.from({length:32},(_,i) => G.detail(player(i+1,'ST','FW')));
assert(strikers.some(p => p.attributes.finishing > p.attributes.heading + 10));
assert(strikers.some(p => p.attributes.heading > p.attributes.finishing + 10));
// Same base stats: the old four-stat rating is identical, while the 0.2 attribute-based OVR varies a little by profile.
assert(strikers.every(p => G.legacyOvr(p) === 70 && Math.abs(G.ovr(p) - 70) <= 4));
assert(new Set(strikers.map(G.ovr)).size > 1, 'finisher and target-man profiles rate differently');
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
const ratings=s.players.map(G.ovr);
assert(Math.abs(ratings.filter(n=>n>=85).length-1153)<=25);
assert(Math.abs(ratings.filter(n=>n>=90).length-176)<=10);
const sample=s.players.find(p => {
  const shift=G.ovr(p)-G.legacyOvr(p);
  return shift !== 0 && p.potential+shift >= G.ovr(p) && p.potential+shift <= 110;
});
const oldSave=JSON.parse(JSON.stringify(s));
delete oldSave.ovrVersion;
for (const p of [...oldSave.players,...oldSave.academy,...oldSave.aiAcademy]) delete p.attributes.kicking;
const migrated=G.importSave(oldSave), migratedSample=migrated.players.find(p=>p.id===sample.id);
assert.equal(migrated.ovrVersion,2);
assert.equal(migratedSample.potential,sample.potential+G.ovr(sample)-G.legacyOvr(sample));
assert(migrated.players.every(p=>Number.isFinite(p.attributes.kicking)));
assert.equal(G.importSave(JSON.parse(JSON.stringify(migrated))).players.find(p=>p.id===sample.id).potential,migratedSample.potential);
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
