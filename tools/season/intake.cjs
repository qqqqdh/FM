// Rebuild the Go intake tables from the 0.3.25 reference and the opening template.
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path');
const {referenceFor}=require('./reference.cjs');
const G=referenceFor(false,s=>s.replace('api.legacyOvr = legacyOvr;', 'Object.assign(api,{PLAYER_PROFILES,GENERATED_DETAILS,DETAIL_BIAS,NAME_POOLS,nameKey,START_OVR_BONUS});api.legacyOvr = legacyOvr;'));
const dir=path.resolve(__dirname,'../../core/internal');
const c=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(dir,'api/world.json.gz')))).career;
const opening={};
for(const p of c.players)if(p.registration.squad===1)(opening[c.clubs[p.club].name]??=[]).push(p.pos);
const data={opening,hash:c.saveSHA256,profiles:G.PLAYER_PROFILES,keys:G.GENERATED_DETAILS,bias:G.DETAIL_BIAS,bonus:G.START_OVR_BONUS,names:G.NAME_POOLS,aliases:Object.fromEntries(Object.keys(G.START_OVR_BONUS).map(f=>[f,G.nameKey(f)]))};
fs.writeFileSync(path.join(dir,'season/intake.json.gz'),z.gzipSync(JSON.stringify(data)));
