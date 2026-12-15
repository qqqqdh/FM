'use strict';
const assert=require('node:assert/strict');
const G=require('../engine.js');
const s=G.newGame(42), club=s.clubs[0], coach=G.teamPlan(s,1);
const set=(field,value)=>G.setTactics(s,field,value);
const phaseKeys=Object.keys(G.TACTICAL_PHASES);
const values=field=>Object.keys(G.TACTICAL_PHASES[field].options);
const pressing=s.coaches.filter(c=>c.style==='압박'), defensive=s.coaches.filter(c=>c.style==='수비');
const pressRate=coaches=>coaches.filter(c=>c.matchPlan.transition==='counterpress').length/coaches.length;
assert(pressRate(pressing)>pressRate(defensive));
assert(new Set(pressing.map(c=>c.matchPlan.transition)).size===3);

// Import a coach and a saved player preset from the single-pattern version.
set('attackPattern','cutback');
assert(G.tacticPlan(s,0,'save','기존 컷백'));
coach.attackPattern='cutback';
delete coach.finalBall;
delete coach.transition;
const oldSeed=s.seed, oldOrder=coach.passing;
assert(G.importSave(s));
assert.equal(coach.attackPattern,'cutback');
assert.equal(coach.finalBall,'balanced');
assert.equal(coach.passing,oldOrder);
assert.equal(s.seed,oldSeed);
set('finalBall','lateRun');
assert(G.tacticPlan(s,0,'load'));
assert.equal(club.tactics.finalBall,undefined);
assert.equal(club.tactics.attackPattern,'cutback');
for (const plan of [club.tactics,s.tacticPlans[0].tactics,coach]) {
  const old=plan.transition;
  plan.transition='unknown';
  assert(!G.validSave(s));
  if(old===undefined) delete plan.transition;
  else plan.transition=old;
}

let tested=0;
for(const [formation,slots] of Object.entries(G.SLOTS)) {
  set('formation',formation);
  for(const build of values('attackPattern')) for(const finish of values('finalBall')) for(const response of values('transition')) {
    set('attackPattern',build); set('finalBall',finish); set('transition',response);
    assert.deepEqual(phaseKeys.map(k=>club.tactics[k]),[build,finish,response]);
    for(const phase of ['attack','finish','defend']) for(const [slot] of slots.entries()) {
      const {x,y}=G.tacticalPosition(s,0,slot,phase);
      assert(x>=5 && x<=95 && y>=5 && y<=95);
    }
    tested++;
  }
}
assert.equal(tested,840);
set('formation','4-3-3'); set('attackPattern','halfSpace'); set('finalBall','cutback'); set('transition','regroup');
assert(G.tacticPlan(s,1,'save','안쪽 침투와 컷백'));
set('attackPattern','deepPivot'); set('finalBall','earlyCross'); set('transition','counterpress');
assert(G.tacticPlan(s,1,'load'));
assert.deepEqual(phaseKeys.map(k=>club.tactics[k]),['halfSpace','cutback','regroup']);
const roles=G.SLOTS[club.tactics.formation];
const point=(role,phase)=>G.tacticalPosition(s,0,roles.indexOf(role),phase);
assert(point('LW','attack').y>23 && point('LB','finish').x>80 && point('LB','finish').y<20);
const block=point('CM','defend');
set('transition','counterpress');
assert(point('CM','defend').x>block.x);
G.setTarget(s,roles.indexOf('LB'),'attack',52,21);
assert.deepEqual(point('LB','finish'),{x:52,y:21});
G.setTarget(s,roles.indexOf('LB'),'attack',null,null);
set('attackPattern','deepPivot');
assert(point('DM','attack').x<37);

set('attackPattern','halfSpace');
const m=G.startMatch(s), side=m.h===0?0:1, rival=G.teamPlan(s,side===0?m.a:m.h);
const midfield=club.lineup.filter((id,i)=>['CM','AM'].includes(roles[i]));
function halves(finish,response,passing) {
  set('finalBall',finish); set('passing',passing); rival.transition=response;
  let shots=0, midfieldShots=0, routeGoals=0;
  for(let seed=1;seed<=160;seed++){
    s.seed=Math.imul(seed,2654435761)>>>0;
    s.pending.minute=0;
    s.pending.half={...m,hg:0,ag:0,events:[],homeXg:0,awayXg:0,shots:[0,0],onTarget:[0,0],playerStats:{}};
    while(s.pending.minute<45) G.advanceMinute(s);
    const result=s.pending.half;
    shots+=result.shots[side];
    for(const id of midfield) midfieldShots+=result.playerStats[id].shots;
    routeGoals+=result.events.filter(e=>e.club===0 && e.assist && e.text===G.TACTICAL_PHASES.finalBall.options[finish].finish).length;
  }
  return {shots,midfieldShots,routeGoals};
}
const reference=halves('balanced','balanced',1);
for(const finish of values('finalBall').filter(k=>k!=='balanced')){
  const result=halves(finish,'balanced',1);
  assert(result.routeGoals>0,finish+' must create its own assisted finishes');
  if(finish==='lateRun'){
    assert(result.midfieldShots>reference.midfieldShots);
    console.log('Central midfield shots in paired first halves:',reference.midfieldShots,'->',result.midfieldShots);
  }
}
for(const passing of [0,2]){
  const press=halves('balanced','counterpress',passing).shots, retreat=halves('balanced','regroup',passing).shots;
  assert(passing===0 ? press<retreat : press>retreat);
  console.log('Shots against counterpress / regroup with passing',passing,press,retreat);
}
console.log('PASS:',tested,'formation and strategy combinations, save migration and matched gameplay.');
