'use strict';
const fs=require('node:fs'),{load}=require('./reference.cjs');
const {s,hash,G}=load(process.argv[3]==='--contracts'?undefined:process.argv[3]);
const career=require('../../desktop/project.cjs')(s,G,hash,require('../lineup/baseline.cjs').engineHash,process.argv.includes('--contracts'));
fs.writeFileSync(process.argv[2],JSON.stringify(career));console.log('opening',hash,career.clubs.length,career.players.length,career.plans.length);

