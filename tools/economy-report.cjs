'use strict';
// Economy health report: plays whole seasons from a save and checks market indicators against target bands.
// Usage (from the project root):
//   node --max-old-space-size=12288 tools/economy-report.cjs <save.json | new:SEED> [seasons=5] [out.json] [engine.js]
// Prints one row per season start, then each indicator against its target. The JSON keeps the raw rows so two
// engine versions can be compared on the same save.
const fs = require('fs'), path = require('path');
const [file, seasonsArg = '5', out, engineArg] = process.argv.slice(2);
if (!file) { console.error('usage: node tools/economy-report.cjs <save.json> [seasons] [out.json] [engine.js]'); process.exit(2); }
const G = require(path.resolve(engineArg || path.join(__dirname, '..', 'engine.js')));
const s = file.startsWith('new:') ? G.newGame(Number(file.slice(4))) : G.importSave(JSON.parse(fs.readFileSync(file, 'utf8')));
if (!s) { console.error('save could not be imported'); process.exit(1); }

const median = xs => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
const tierOf = cid => s.leagues[s.clubs[cid].league].tier;
const lastSeason = t => t.season === s.season - 1;
const rows = [];
function snapshot() {
  const ovr = s.players.map(G.ovr), elite = s.players.filter(p => G.ovr(p) >= 85);
  const cash = {};
  for (const tier of [1, 2, 3, 4]) {
    const ratios = s.clubs.filter(c => c.id && tierOf(c.id) === tier).map(c => { const cap = G.clubMarketCapacity(s, c); return cap.budget / Math.max(1, cap.standardGrant ?? cap.baseBudget); });
    cash[tier] = +median(ratios).toFixed(2);
  }
  const moves = s.transfers.filter(lastSeason), fa = moves.filter(t => t.text.includes('FA 영입'));
  const aiDeals = moves.filter(t => t.text.startsWith('[세계 이적]') && t.ovr >= 75 && t.ovr <= 79);
  const row = {
    season: s.season, players: s.players.length, avgOvr: +(ovr.reduce((n, x) => n + x, 0) / ovr.length).toFixed(2),
    ovr90: ovr.filter(x => x >= 90).length, elite85InT1: +(elite.filter(p => p.club >= 0 && tierOf(p.club) === 1).length / Math.max(1, elite.length) * 100).toFixed(1),
    cashToBase: cash, moves: moves.length, faShare: moves.length ? +(fa.length / moves.length * 100).toFixed(1) : null,
    fee75to79: median(aiDeals.map(t => t.fee)), freeAgents: s.players.filter(p => p.club === -1).length,
    youthStarters: (lineups => +(lineups.filter(p => p?.youthProduct).length / Math.max(1, lineups.length) * 100).toFixed(1))(s.clubs.slice(1).flatMap(c => c.lineup.map(id => G.player(s, id)))),
    tiers: s.clubs.map(c => tierOf(c.id)),
    leagueMarket: require('./league-market-report.cjs')(s,G),
  };
  rows.push(row);
  const { tiers, leagueMarket, ...shown } = row;
  console.log(JSON.stringify(shown));
  if (out) fs.writeFileSync(out, JSON.stringify(rows));
}

snapshot();
for (let i = 0; i < Number(seasonsArg); i++) {
  const started = Date.now();
  while (s.week < s.totalWeeks) G.playWeek(s);
  G.nextSeason(s);
  console.log(`season ${s.season - 1} simulated in ${Math.round((Date.now() - started) / 1000)}s`);
  snapshot();
}

// Promoted clubs that still play at their new level (or higher) three seasons later.
const survival = [];
for (const n of (s.promotionHistory || []).filter(n => n.promoted)) {
  const start = rows.findIndex(r => r.season === n.season + 1), check = rows.findIndex(r => r.season === n.season + 4);
  if (start < 0 || check < 0) continue;
  survival.push(rows[check].tiers[n.club] <= rows[start].tiers[n.club]);
}

const first = rows[0], last = rows.at(-1);
const risers = last.tiers.filter((tier, id) => id > 0 && tier <= first.tiers[id] - 2).length;
const feeSteps = rows.slice(2).map((r, i) => r.fee75to79 && rows[i + 1].fee75to79 ? Math.abs(r.fee75to79 / rows[i + 1].fee75to79 - 1) * 100 : null).filter(x => x !== null);
const checks = [
  ['tier cash / base budget (median)', [1, 2, 3, 4].map(t => `T${t} ${last.cashToBase[t]}`).join(' '), [1, 2, 3, 4].every(t => last.cashToBase[t] >= 1 && last.cashToBase[t] <= 2), '1.0~2.0 every tier'],
  ['OVR 75-79 AI fee, season-to-season change', feeSteps.length ? `max ${Math.max(...feeSteps).toFixed(1)}%` : 'n/a', feeSteps.length ? Math.max(...feeSteps) <= 10 : null, '<= 10%'],
  ['OVR 90+ players vs start', `${first.ovr90} -> ${last.ovr90} (${(last.ovr90 / Math.max(1, first.ovr90)).toFixed(2)}x)`, last.ovr90 <= first.ovr90 * 1.5, '<= 1.5x'],
  ['free-agent share of moves', `${last.faShare}%`, last.faShare >= 20 && last.faShare <= 30, '20~30%'],
  ['OVR 85+ playing in tier 1', `${last.elite85InT1}%`, null, 'info: country strength and finances differ'],
  ['player population change', `${first.players} -> ${last.players} (${((last.players / first.players - 1) * 100).toFixed(1)}%)`, Math.abs(last.players / first.players - 1) <= .03, '+-3%'],
  ['clubs up two or more tiers since start', `${risers}`, null, 'info (comebacks)'],
  ['youth products in AI starting XIs', `${first.youthStarters}% -> ${last.youthStarters}%`, null, 'info'],
  ['promoted clubs still up 3 seasons later', survival.length ? `${(survival.filter(Boolean).length / survival.length * 100).toFixed(2)}% of ${survival.length}` : 'n/a (needs 4+ seasons)', survival.length ? (r => r >= .4 && r <= .6)(survival.filter(Boolean).length / survival.length) : null, '40~60%'],
];
console.log('\nindicator'.padEnd(46), 'value'.padEnd(36), 'target'.padEnd(18), 'status');
for (const [name, value, ok, target] of checks) console.log(name.padEnd(45), String(value).padEnd(36), target.padEnd(18), ok === null ? '-' : ok ? 'OK' : 'OFF');
if (out) fs.writeFileSync(out, JSON.stringify({ rows, checks: checks.map(([name, value, ok, target]) => ({ name, value, ok, target })) }, null, 1));
