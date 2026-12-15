'use strict';
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const commit = '371906f52ffc13eed6ecd8d02714cb792cd0546c';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Git normalizes CRLF in world.js. A checkout without the baseline ref can
// still run the comparison if both source files match the pinned content.
function source(file, hash) {
  let data = fs.readFileSync(path.join(root,file),'utf8').replaceAll('\r\n','\n');
  if (sha256(data) !== hash) data = execFileSync('git',['show',commit+':'+file],{cwd:root,encoding:'utf8'});
  assert.equal(sha256(data),hash,file);
  return data;
}
const world = {exports:{}}, engine = {exports:{}};
const engineHash = '1e74e945a2d7d2680c96f4be85e6fd583a8700fbb11ecefc8b73528cd96c85c3';
const code = source('engine.js',engineHash);
new Function('module',source('world.js','1abcb560c0ccbd8b1bc0c483b55d1786e2acc18c23f85f81329d8477d73442ba'))(world);
// Expose the exact production week-end routine and its private tables, in memory only.
const anchor = '  api.legacyOvr = legacyOvr;';
assert.equal(code.split(anchor).length,2);
new Function('module','require',code.replace(anchor,
  '  Object.assign(api,{fixLineups, OVR_WEIGHTS, OVR_SCALE, STYLE_WEIGHTS, AI_STYLES});\n'+anchor))(engine, name => {
    assert.equal(name,'./world.js');
    return world.exports;
  });
const G = engine.exports;
const terms = weights => Object.entries(weights).map(([attribute,weight])=>({attribute,weight}));
const rules = {
  positions:Object.keys(G.OVR_WEIGHTS).map(name=>({name,scale:G.OVR_SCALE[name],weights:terms(G.OVR_WEIGHTS[name])})),
  formations:Object.entries(G.SLOTS).map(([name,slots])=>({name,slots})),
  styles:Object.fromEntries(Object.entries(G.STYLE_WEIGHTS).map(([name,weights])=>[name,terms(weights)])),
  preferred:Object.fromEntries(Object.entries(G.AI_STYLES).map(([name,style])=>[name,style.formation]))
};
module.exports = {G,rules,commit,engineHash,sha256,root,code,world:world.exports};
