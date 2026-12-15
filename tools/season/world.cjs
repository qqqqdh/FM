// One-time data export from the frozen reference. Neither build nor runtime needs Node for the world.
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path');
const {referenceFor}=require('./reference.cjs');
const convert=require('../../desktop/convert.cjs');
const dir=path.resolve(__dirname,'../../core/internal/api');
const save=(name,x)=>fs.writeFileSync(path.join(dir,name+'.json.gz'),z.gzipSync(JSON.stringify(x),{level:7}));
const G=referenceFor(false,s=>s.replace('api.legacyOvr = legacyOvr;', 'Object.assign(api,{PLAYER_PROFILES, countryFinanceScale});api.legacyOvr = legacyOvr;'));
const data=G.newGame(42,0);
const catalog=G.CLUBS.map(([club,,,stadium,l,budget],id)=>({club,stadium,id,league:G.LEAGUES[l].name,budget,origin:l,rank:G.LEAGUES[l].teams.indexOf(club),size:G.LEAGUES[l].teams.length,scale:G.countryFinanceScale(data,G.LEAGUES[l].flag)}));
save('clubs',{catalog,profiles:G.PLAYER_PROFILES});
const tmp=path.resolve(__dirname,'../../dist/go/export-'+process.pid+'.json');
for(const [name,file] of [['world',''],['observer',path.resolve(__dirname,'../../../reports/noria-world24-20/2026-opening.json')]]){
 convert(tmp,file,0,42);
 const d=JSON.parse(fs.readFileSync(tmp));fs.unlinkSync(tmp);
 if(!file){
  d.personnel=data.clubs.map(c=>({coach:data.coaches[c.coachId-1],director:data.directors[c.directorId-1]}));
 }
 save(name,d);
}
