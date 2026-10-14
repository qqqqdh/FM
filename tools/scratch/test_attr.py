import json
with open(r'c:\Users\user\Documents\ChatGPT\장난감\touchline-2026-R0-codex.json', 'r', encoding='utf-8') as f:
    s = json.load(f)
keys = ['finishing','passing','vision','dribbling','crossing','tackling','marking','positioning','acceleration','stamina','strength','heading','reflexes','handling']
for p in s['players']:
    for k in keys:
        val = p['attributes'].get(k)
        if type(val) is not int or val < 1 or val > 99:
            print(p['id'], k, val)
