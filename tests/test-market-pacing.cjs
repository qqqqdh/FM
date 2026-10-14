'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');

const s = G.newGame(42);
s.week = s.totalWeeks;
assert(G.nextSeason(s));
const season = s.season;
const deals = () => s.transfers.filter(t => t.season === season);
assert.equal(deals().length, 0, 'new season does not complete AI deals before the player acts');

const offer = s.incoming[0];
assert(offer, 'player has a sale offer at the start of the window');
const buyer = s.clubs[offer.club];
const budget = G.clubMarketCapacity(s,buyer).budget;
assert(G.acceptOffer(s,offer.id).ok, 'player can sell before AI recruitment begins');
assert(Math.abs(G.clubMarketCapacity(s,buyer).budget-(budget-offer.cash))<.01);

let totalFA = 0, totalPaid = 0, totalReserveLoans = 0;
for (let week = 1; week <= 3; week++) {
  G.playWeek(s);
  const newDeals = deals().filter(t => t.week === week);
  const fa = newDeals.filter(t => t.text.includes('FA 영입')).length;
  const paid = newDeals.filter(t => t.text.startsWith('[세계 이적]')).length;
  const paidPlayers = newDeals.filter(t => t.text.startsWith('[세계 이적]')).map(t => t.player);
  assert.equal(new Set(paidPlayers).size, paidPlayers.length, 'a player cannot be transferred twice in one market tick');
  const loans = newDeals.filter(t => t.text.startsWith('[2군 임대]')).length;
  assert(newDeals.filter(t => t.text.includes('FA 영입')).every(t => /계약 보너스 \d+억/.test(t.text)), 'AI FA signings pay a bonus');
  assert(newDeals.filter(t => t.text.startsWith('[2군 영입]')).every(t => G.player(s,t.player).age <= 21), 'reserve purchases focus on young players');
  totalFA += fa; totalPaid += paid; totalReserveLoans += loans;
}
assert(totalFA > 0 && totalReserveLoans > 0 && totalPaid > 0, 'AI activity continues across rounds');
assert(G.validSave(JSON.parse(JSON.stringify(s))));
console.log('PASS: player sells at season start; AI signings and reserve loans respond to club demand');
