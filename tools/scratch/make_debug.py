import re
with open('engine.js', 'r', encoding='utf-8') as f:
    eng = f.read()

match = re.search(r'function validSave\(s\) \{(.*?)\s*const api = \{', eng, re.DOTALL)
func_body = match.group(1)

# replace return false with line tracing
lines = func_body.split('\n')
for i in range(len(lines)):
    lines[i] = lines[i].replace('return false', f'return {i}')

func_body = '\n'.join(lines)

script = '''
const FM=require("./engine.js");
const fs=require("fs");
const s=JSON.parse(fs.readFileSync("../touchline-2026-R0-codex.json"));
const {MAX_OVR,SLOTS,INSTRUCTIONS,CLUBS,FORMATIONS,LEAGUES,player,roster}=FM;
const AI_STYLES = {
      '점유율': {formation:'4-3-3',passing:0,press:1,tempo:0,line:1},
      '게겐프레싱': {formation:'4-2-3-1',passing:1,press:2,tempo:2,line:1},
      '역습': {formation:'4-4-2',passing:2,press:0,tempo:2,line:-1},
      '수비': {formation:'5-3-2',passing:1,press:0,tempo:0,line:-1},
      '티키타카': {formation:'4-3-3',passing:0,press:1,tempo:0,line:1},
      '다이렉트': {formation:'4-4-2',passing:2,press:1,tempo:2,line:0},
      '윙플레이': {formation:'4-4-2',passing:1,press:0,tempo:1,line:0},
      '수직적': {formation:'4-2-3-1',passing:1,press:2,tempo:2,line:1},
      '관계주의': {formation:'4-3-3',passing:0,press:1,tempo:1,line:1}
};
const allPlayers=s.players;
function test(s){
''' + func_body + '''
return "OK";
}
console.log("FAIL AT:", test(s));
'''

with open('debug_valid.js', 'w', encoding='utf-8') as f:
    f.write(script)
