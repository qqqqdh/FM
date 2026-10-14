const FM=require('./engine.js'); const fs=require('fs'); const s=JSON.parse(fs.readFileSync('../touchline-2026-R0-codex.json')); console.log(FM.validSave(s));
