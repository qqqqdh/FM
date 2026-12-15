'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const report=vm.runInNewContext(fs.readFileSync(require.resolve('../youth-office-actions.js'),'utf8')+'\nofficeLoanDistribution');
const season=2047,clubs=['우리','A','B'].map(name=>({name}));
const loan=(player,to,year=season)=>({player,to,season:year,kind:'loan',from:0});
const s={season,clubs,transfers:[loan(1,1),loan(1,1),loan(2,1),loan(5,2),{...loan(7,1),from:2},loan(3,2,2046)],
  loanDecisions:[{season,from:0,decision:'rejected',option:15},{season:2046,from:0,decision:'rejected',option:3},
    {season,from:2,decision:'accepted',option:3}]};
const rows=[{id:1,to:1,signedSeason:season,boughtWeek:4,price:10},{id:2,to:1,signedSeason:season,boughtWeek:null,price:null},
  {id:3,to:2,signedSeason:2046,boughtWeek:null,price:20}];
const result=JSON.parse(JSON.stringify(report(s,rows)));
assert.deepEqual(result.options,{exercised:1,pending:1,expired:1});
assert.deepEqual(result.clubs,[{name:'A',sent:2,active:1,bought:1},{name:'B',sent:1,active:1,bought:0}]);
assert.deepEqual(JSON.parse(JSON.stringify(report({season:2048,clubs,transfers:s.transfers,loanDecisions:s.loanDecisions},[]))),{options:{exercised:0,pending:0,expired:0},clubs:[]});
console.log('PASS: distinct players per destination, outgoing-only cohort, carryover, no-option exclusions, ended decisions and empty season');
