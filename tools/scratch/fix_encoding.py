import json
with open(r'c:\Users\user\Documents\ChatGPT\장난감\touchline-2026-R0-codex.json', 'r', encoding='utf-8') as f:
    data = json.load(f)
data['clubs'][2]['style'] = '게겐프레싱'
data['clubs'][2]['coachStyle'] = '게겐프레싱'
data['clubs'][2]['tactics']['preset'] = '게겐프레싱'
with open(r'c:\Users\user\Documents\ChatGPT\장난감\touchline-2026-R0-codex.json', 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
print('Fixed encoding')
