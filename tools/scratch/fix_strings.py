import json
with open(r'c:\Users\user\Documents\ChatGPT\장난감\touchline-2026-R0-codex.json', 'r', encoding='utf-8') as f:
    s = json.load(f)
style = '게겐프레싱'
c2 = s['clubs'][2]
c2['style'] = style
c2['coachStyle'] = style
c2['tactics']['preset'] = style
if 'coachId' in c2:
    s['coaches'][c2['coachId']-1]['style'] = style
with open(r'c:\Users\user\Documents\ChatGPT\장난감\touchline-2026-R0-codex.json', 'w', encoding='utf-8') as f:
    json.dump(s, f, ensure_ascii=False, separators=(',', ':'))
print('Fixed strings')
