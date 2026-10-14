import json
with open(r'c:\Users\user\Documents\ChatGPT\장난감\touchline-2026-R0-codex.json', 'r', encoding='utf-8') as f:
    s = json.load(f)
keys = ['finishing','passing','vision','dribbling','crossing','tackling','marking','positioning','acceleration','stamina','strength','heading','reflexes','handling']
for p in s['players']:
    for k in keys:
        if k in p.get('attributes', {}):
            val = p['attributes'][k]
            if val < 1: p['attributes'][k] = 1
            elif val > 99: p['attributes'][k] = 99
with open(r'c:\Users\user\Documents\ChatGPT\장난감\touchline-2026-R0-codex.json', 'w', encoding='utf-8') as f:
    json.dump(s, f, ensure_ascii=False, separators=(',', ':'))
print('Clamped attributes')
