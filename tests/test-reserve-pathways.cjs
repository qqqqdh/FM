'use strict';
const assert=require('node:assert/strict'),G=require('../engine.js'),{setRating}=require('./rating-helper.cjs');
const initial=G.newGame(42);
function fixture(){
  const s=structuredClone(initial);
  for(const c of s.clubs.slice(1))c.marketSpending={season:s.season,amount:1e7,income:0,carryover:0,wages:0};
  const parent=s.clubs.find(c=>c.name==='사라고사'),reserve=s.clubs.find(c=>c.name==='레알 사라고사 B');
  for(const c of [parent,reserve])c.marketSpending={season:s.season,amount:0,income:0,carryover:5000,wages:0};
  s.week=s.totalWeeks;
  return {s,parent,reserve};
}
const {s,parent,reserve}=fixture();
G.directorOf(s,parent).investment='youth';
for(const q of [...G.roster(s,parent.id),...G.roster(s,reserve.id)]){setRating(G,q,70);q.potential=70;q.age=25;q.salary=.1;}
const p=G.roster(s,reserve.id).find(p=>p.pos==='FW'&&G.canRelease(s,p.id));
Object.assign(p,{age:19,position:'ST',potential:100,salary:.1,youthProduct:true});setRating(G,p,69);
let id=Math.max(...s.players.map(p=>p.id),...s.academy.map(p=>p.id),...s.aiAcademy.map(p=>p.id));
while(G.roster(s,parent.id).length<25)s.players.push({...structuredClone(G.roster(s,parent.id).find(p=>p.pos==='FW')),id:++id});
const expensive=structuredClone(s);G.player(expensive,p.id).salary=99;
assert(G.advanceSummerWeek(s).ok);assert.equal(p.club,parent.id,'a near-ready high-potential reserve can replace a weaker senior');
const move=s.transfers.find(t=>t.player===p.id&&t.text.startsWith('[1군 승격]'));
assert(move&&move.fee===0&&move.kind==='internal');
assert.equal(p.reserveCallUp?.reserve,reserve.id);
const reloaded=G.importSave(structuredClone(s));
assert(reloaded);
for(let i=0;i<3;i++)assert(G.advanceSummerWeek(reloaded).ok);
assert(!reloaded.transfers.some(t=>t.player===p.id && t.season===move.season && t.week===move.week && t.to===reserve.id && t.kind==='loan'),'no same-round return after reload or later summer market passes');
assert.equal(G.roster(s,parent.id).length,25);assert(G.roster(s,reserve.id).length>=16);
assert(G.advanceSummerWeek(expensive).ok);assert.equal(G.player(expensive,p.id).club,reserve.id,'promotion respects the parent wage ceiling');
assert(G.validSave(s)&&G.validSave(expensive));

for(const starter of [false,true]){
  const {s,parent,reserve}=fixture(),squad=G.roster(s,parent.id);
  for(const q of [...squad,...G.roster(s,reserve.id)])q.age=25;
  const p=squad.find(p=>p.pos==='MF'&&!parent.lineup.includes(p.id));
  Object.assign(p,{age:19,youthProduct:true,salary:.01,contract:s.season+4});setRating(G,p,starter?95:65);p.potential=100;
  if(starter)parent.lineup[5]=p.id;
  for(let n=0;n<4;n++)assert(G.advanceSummerWeek(s).ok);
  if(starter)assert(!p.loan,'parent starters are not sent to reserves');
  else assert(p.loan?.owner===parent.id&&G.reserveParent(s,s.clubs[p.club])?.id===parent.id,'non-starting prospects receive an affiliate loan');
  assert(G.validSave(s));
}

const aged=fixture();
for(const p of G.roster(aged.s,aged.reserve.id)){p.age=27;p.contract=aged.s.season+5;}
const original=G.roster(aged.s,aged.reserve.id).map(p=>p.id);
// Vacancies are filled gradually; existing mature players are offered for sale, not removed on load.
for(const p of G.roster(aged.s,aged.reserve.id).slice(-4)){p.club=-1;}
assert(G.nextSeason(aged.s));
const squad=G.roster(aged.s,aged.reserve.id),seniors=squad.filter(p=>p.age>23&&!p.loan);
assert.equal(squad.length,21,'at most three prospects fill four vacancies this year');
assert.equal(squad.filter(p=>p.age<=18).length,3);
assert.equal(seniors.filter(p=>!p.transferListed).length,4,'four experienced players are retained outside the sale list');
assert(original.filter(id=>G.player(aged.s,id).club===aged.reserve.id).length===18,'contracted mature players remain until a sale');
assert(G.validSave(aged.s));
const listed=seniors.find(p=>p.transferListed&&G.canRelease(aged.s,p.id));assert(listed);
aged.s.budget=10000;
const income=aged.reserve.marketSpending.income,fee=G.askingPrice(aged.s,listed.id)*3;
const sale=require('./auction-helper.cjs')(G,aged.s,listed.id,fee,null,false,G.wageDemand(aged.s,listed,0).salary);
assert(sale.ok,sale.message);assert.equal(listed.club,0,'a listed mature reserve completes a real external auction');
const receipt=aged.s.transfers.find(t=>t.player===listed.id&&t.from===aged.reserve.id&&t.to===0);
assert(receipt&&receipt.kind==='transfer'&&receipt.fee>0);
assert(Math.abs(aged.reserve.marketSpending.income-income-receipt.fee)<.01,'the reserve receives its sale proceeds');
assert(G.validSave(aged.s));
const user=G.newGame(42,G.CLUBS.findIndex(c=>c[0]==='사라고사')),side=user.clubs.find(c=>G.reserveParent(user,c)?.id===0);
const own=G.roster(user).find(p=>!user.clubs[0].lineup.includes(p.id)&&G.canRelease(user,p.id));
Object.assign(own,{age:19,youthProduct:true,salary:.01,contract:user.season+4});
side.marketSpending={season:user.season,income:5000,amount:0};
user.week=user.totalWeeks;
for(let i=0;i<4;i++)assert(G.advanceSummerWeek(user).ok);
assert.equal(own.club,0,'AI cannot automatically loan a user-owned prospect to the affiliate');assert(!own.loan);assert(G.validSave(user));
console.log('PASS: director-aware reserve promotion, payroll guard, bench-only affiliate loans, bounded youth replenishment and mature-player sale listing');
