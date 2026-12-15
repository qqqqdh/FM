'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const {setRating} = require('./rating-helper.cjs');
const s = G.newGame(42), owner = s.clubs.find(c => c.name === '브리스틀 시티');
const p = G.roster(s,owner.id).find(p => p.pos === 'MF' && G.canRelease(s,p.id));
for (const q of G.roster(s,owner.id)) { setRating(G,q,75); q.potential=75; q.age=25; }
setRating(G,p,40); p.potential=40; p.age=33; p.contract=s.season+4;
let id = [...s.players,...s.academy,...s.aiAcademy].reduce((n,p) => Math.max(n,p.id),0);
for (let i=0;i<3;i++) s.players.push({...structuredClone(G.roster(s,owner.id).find(q => q.pos==='MF' && q!==p)),id:++id});
assert(G.deal(s,p.id,Math.ceil(G.askingPrice(s,p.id)*.2),null,true).ok);
const returned = structuredClone(s);
// Disable only the subsequent annual academy/squad pass to observe the loan return itself.
returned.worldYouthSeason = returned.season+1;
s.week=returned.week=s.totalWeeks;
assert(G.nextSeason(returned));
assert.equal(G.player(returned,p.id).club,owner.id);
assert.equal(G.player(returned,p.id).loan,null);
assert(G.nextSeason(s));
assert.equal(p.loan,null);
assert.equal(p.club,-1,'normal AI squad cuts may release a weak senior after his loan has ended');
assert(G.validSave(s) && G.validSave(returned));
console.log('PASS: loan returns to its owner before independent annual AI squad cuts');
