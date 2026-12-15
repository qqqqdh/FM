'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),G=require('../engine.js');
const s=G.newGame(42);
s.careerSelected=true;
const template=structuredClone(s.players.find(p=>G.ovr(p)===80&&!p.injury));
let next=1+Math.max(...[...s.players,...s.academy,...s.aiAcademy].map(p=>p.id));
function addCandidate(pool,club,age,potential) {
  const p={...structuredClone(template),id:next++,name:'테스트 '+next,club,age,potential,salary:.10};
  pool.push(p);return p;
}
const high=addCandidate(s.players,-1,22,91),low=addCandidate(s.players,-1,21,90);
const last=addCandidate(s.players,-1,23,99),old=addCandidate(s.players,-1,24,90);
const existing=addCandidate(s.academy,-2,20,90);
const below={...structuredClone(s.players.find(p=>G.ovr(p)===79&&!p.injury)),id:next++,club:-1,age:19,potential:99};
s.players.push(below);
assert(G.ovr(high)===80&&G.ovr(below)===79&&G.youthMacroFreeAgent(high)&&!G.youthMacroFreeAgent(below));
const senior=G.roster(s)[0],pos=senior.pos;
const oldBudget=s.budget;
s.week=6;
let r=G.runYouthMacro(s);
assert(r.ok && !G.windowOpen(s));
for(const p of [high,low,last,existing])assert(s.academy.includes(p));
assert(s.players.includes(old) && old.club===-1 && senior.club===0);
assert.equal(below.club,-1);
assert.equal(s.budget,oldBudget);
assert(!G.runYouthMacro(s).signed);
s.week=11;
const eligible=s.academy.filter(p=>p.potential<=90||p.age===23);
const wanted=[low,last,existing];
for(const p of wanted)assert(G.loanOffers(s,p.id,0,1350).some(o=>o.purchasePrice>0));
const before=new Set(s.players.filter(p=>p.loan).map(p=>p.id));
r=G.runYouthMacro(s);
assert(r.ok && r.loaned>=3 && r.waiting===eligible.length-r.loaned);
for(const p of wanted) assert(p.club>0&&p.loan?.owner===0&&p.loan.academy&&p.loan.purchasePrice>0&&p.loan.minutes===1350);
assert(s.academy.includes(high) && !high.loan && senior.pos===pos && senior.club===0);
assert.equal(r.loaned,s.players.filter(p=>p.loan?.academy && !before.has(p.id)).length);
{
  const short=structuredClone(s),candidate={...structuredClone(below),age:23,id:next++,club:-2};
  short.academy.push(candidate);
  short.fixtures=short.fixtures.map((week,i)=>i>=short.week+14?[]:week);
  assert(G.loanOffers(short,candidate.id,0,0).some(o=>o.purchasePrice>0));
  const blocked=G.runYouthMacro(short);
  assert(blocked.waitingReasons.noOffer>0&&short.academy.includes(candidate)&&!candidate.loan);
}
s.youthMacroEnabled=true;
assert(G.validSave(s) && G.importSave(structuredClone(s)).youthMacroEnabled);
const round=s.week;while(s.week===round)G.autoWeek(s);
assert.equal(s.youthMacroLast.week,s.week);
console.log('PASS: U23 FA, both loan boundaries, existing youth, senior exclusion, option, window, retry, weekly automation and save round-trip');
{
  const defaults=G.defaultYouthRules,custom=G.newGame(42);
  custom.careerSelected=true;
  const youthA=addCandidate(custom.academy,-2,21,89),youthB=addCandidate(custom.academy,-2,20,88);
  const youthC=addCandidate(custom.academy,-2,21,95),youthD=addCandidate(custom.academy,-2,20,96);
  const fa=addCandidate(custom.players,-1,22,95),older=addCandidate(custom.players,-1,23,100);
  const lower=addCandidate(custom.players,-1,22,94);
  const rules={...defaults,faMaxAge:22,faMinPotential:95,loanAge:21,loanMaxPotential:89,loanMode:'both',loanMinutes:450,loanWageShare:35};
  assert(G.validYouthRules(rules));
  for(const invalid of [{faMaxAge:24},{loanMinutes:-1},{loanWageShare:101},{loanAge:18.5},{faEnabled:'on'},{loanMode:'invalid'},{extra:1}])
    assert(!G.validYouthRules({...rules,...invalid}));
  for(const [mode,expected] of [['both',[youthA]],['either',[youthA,youthB,youthC]],['age',[youthA,youthC]],['potential',[youthA,youthB]]]) {
    custom.youthMacroRules={...rules,loanMode:mode};
    const {eligible,free}=G.youthMacroTargets(custom);
    assert.deepEqual(eligible.filter(p=>[youthA,youthB,youthC,youthD].includes(p)),expected);
    assert(free.includes(fa)&&!free.includes(older)&&!free.includes(lower));
  }
  custom.youthMacroRules={...rules,loanEnabled:false};
  assert.equal(G.youthMacroTargets(custom).eligible.length,0);
  assert(G.runYouthMacro(custom).signed>0&&custom.academy.includes(fa));
  custom.youthMacroRules={...rules,faEnabled:false};
  assert.equal(G.youthMacroTargets(custom).free.length,0);
  G.runYouthMacro(custom);
  assert(youthA.loan?.minutes===450 && youthA.loan.wageShare===35 && youthA.loan.purchasePrice>0);
  assert(custom.academy.includes(youthB)&&custom.academy.includes(youthC));
  assert.deepEqual(G.importSave(structuredClone(custom)).youthMacroRules,custom.youthMacroRules);
  custom.youthMacroRules={...rules,loanMinutes:1801};assert(!G.validSave(custom));
  console.log('PASS: custom FA thresholds, four loan criteria modes, activity switches, exact contract terms and per-career save validation');
}
if(process.argv[2] && process.argv[3]) {
  const baseline=JSON.parse(fs.readFileSync(process.argv[2]));
  const expected=JSON.parse(fs.readFileSync(process.argv[3])).updates[0].nations;
  assert.equal(G.countryFinanceScale(baseline,'BE'),.15);
  while(G.summerOpen(baseline))assert(G.advanceSummerWeek(baseline).ok);
  assert(G.nextSeason(baseline) && G.validSave(baseline));
  for(const l of expected) {
    const entry=baseline.countryFinances[l.flag];
    assert.equal(entry.history.length,1);
    assert.equal(entry.history[0].income,l.income);
    assert.equal(G.countryFinanceScale(baseline,l.flag),l.next);
  }
  const copy=G.importSave(structuredClone(baseline));assert(copy);
  assert.deepEqual(copy.countryFinances,baseline.countryFinances);
  console.log('PASS: legacy checkpoint, 23 production coefficients exactly match the experiment, no duplicate summer observations and save round-trip');
}
