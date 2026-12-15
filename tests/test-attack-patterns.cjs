'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const s = G.newGame(42), club = s.clubs[0];
const ai = s.coaches[s.clubs[1].coachId-1];
const originalPattern = ai.matchPlan.attackPattern, seed = s.seed;
delete ai.matchPlan.attackPattern;
ai.matchPlan.passing = 'direct';
assert(G.validSave(s));
G.upgradeSave(s);
assert.equal(ai.matchPlan.passing,'direct');
assert.equal(ai.matchPlan.attackPattern,originalPattern);
assert.equal(s.seed,seed);
ai.matchPlan.attackPattern='unknown';
assert(!G.validSave(s));
ai.matchPlan.attackPattern=originalPattern;

function pos(role, phase='attack') {
  return G.tacticalPosition(s,0,G.SLOTS[club.tactics.formation].indexOf(role),phase);
}
for (const formation of Object.keys(G.SLOTS)) {
  G.setTactics(s,'formation',formation);
  const hasWingers = G.SLOTS[formation].includes('LW');
  const wide = hasWingers ? 'LW' : 'LB', inner = hasWingers ? 'LB' : 'CM';
  G.setTactics(s,'attackPattern','balanced');
  const defense=pos(wide,'defend'), striker=pos('ST');
  G.setTactics(s,'attackPattern','halfSpace');
  const left=pos(hasWingers?'LW':'CM'), right=pos(hasWingers?'RW':'AM');
  assert(left.x>65 && left.y>23 && left.y<39 && right.x>65 && right.y>61 && right.y<77,formation);
  assert.deepEqual(pos(wide,'defend'),defense);
  G.setTactics(s,'attackPattern','underlap');
  assert(pos(wide).y<pos(inner).y && pos(wide).x<pos(inner).x,formation);
  G.setTactics(s,'attackPattern','switchPlay');
  assert(pos(wide).y<15 && pos(hasWingers?'RW':'RB').y>85);
  G.setTactics(s,'attackPattern','cutback');
  assert(pos(wide).x>pos('ST').x && pos(wide).y<20,formation);
  G.setTactics(s,'attackPattern','falseNine');
  assert(pos('ST').x<striker.x-12,formation);
}
G.setTactics(s,'formation','4-3-3');
G.setTactics(s,'attackPattern','halfSpace');
assert(G.tacticPlan(s,0,'save','하프스페이스'));
G.setTactics(s,'attackPattern','balanced');
assert(G.tacticPlan(s,0,'load'));
assert.equal(club.tactics.attackPattern,'halfSpace');
G.setTactics(s,'attackPattern','unknown');
assert.equal(club.tactics.attackPattern,'halfSpace');
const saved = s.tacticPlans[0].tactics;
saved.attackPattern='unknown';
assert(!G.validSave(s));
delete saved.attackPattern;
assert(G.validSave(s) && G.tacticPlan(s,0,'load'),'old plans load with balanced movement');
assert.equal(club.tactics.attackPattern,undefined);
const fixture=G.startMatch(s), roles=G.SLOTS[club.tactics.formation];
const roleOf=id=>roles[club.lineup.indexOf(id)];
const winger=role=>role==='LW'||role==='RW', fullback=role=>role==='LB'||role==='RB';
const routes = {
  halfSpace:(a,b,from,to)=>winger(b) && to.x>from.x+4,
  underlap:(a,b,from,to)=>winger(a) && fullback(b) && (from.y-50)*(to.y-50)>0,
  switchPlay:(a,b,from,to)=>Math.abs(from.y-50)>25 && Math.abs(from.y-to.y)>52 && Math.abs(to.y-50)>26,
  cutback:(a,b,from,to)=>winger(a) && to.x<from.x-2 && to.x>=62 && Math.abs(to.y-50)<24,
  falseNine:(a,b,from,to)=>b==='ST' && to.x>from.x || a==='ST' && to.x>from.x+10,
  deepPivot:(a,b,from,to)=>b==='DM' && to.x>from.x || a==='DM' && to.x>from.x+10
};
for (const [pattern,route] of Object.entries(routes)) {
  G.setTactics(s,'attackPattern',pattern);
  const positions=club.lineup.map((id,i)=>G.tacticalPosition(s,0,i));
  // Pin the same geometry in both arms so only pass selection can explain the difference.
  positions.forEach((p,i)=>G.setTarget(s,i,'attack',p.x,p.y));
  function passes(selection) {
    G.setTactics(s,'attackPattern',selection);
    let count=0;
    for (let seed=1; seed<=4000; seed++) {
      s.seed=Math.imul(seed,2654435761)>>>0;
      s.pending.minute=0;
      s.pending.half={...fixture,hg:0,ag:0,events:[],homeXg:0,awayXg:0,shots:[0,0],onTarget:[0,0],playerStats:{}};
      const action=G.advanceMinute(s).lastAction;
      if (action.club!==0 || action.type!=='pass') continue;
      const from=positions[club.lineup.indexOf(action.player)], to=positions[club.lineup.indexOf(action.receiver)];
      if (route(roleOf(action.player),roleOf(action.receiver),from,to)) count++;
    }
    return count;
  }
  const balanced=passes('balanced'), selected=passes(pattern);
  assert(selected>balanced,`${pattern}: ${selected} vs ${balanced}`);
  console.log(`${pattern}: ${balanced} -> ${selected} matching passes`);
  club.lineup.forEach((id,i)=>G.setTarget(s,i,'attack',null,null));
}
