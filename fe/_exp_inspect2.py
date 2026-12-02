import json

spans = json.load(open('_exp_spans.json', encoding='utf-8'))

print('=== page 1, y 300-400 (electoral) ===')
for s in spans:
    if s['p'] == 0 and 300 < s['y'] < 400:
        print("y=%6.1f x=%6.1f %s #%06x %r" % (s['y'], s['x'], s['f'], s['c'], s['t']))

print()
print('=== page 1, y 490-530 (alias L4) ===')
for s in spans:
    if s['p'] == 0 and 490 < s['y'] < 530:
        print("y=%6.1f x=%6.1f %s #%06x %r" % (s['y'], s['x'], s['f'], s['c'], s['t']))

print()
print('=== page 1, y 200-230 (addresses) ===')
for s in spans:
    if s['p'] == 0 and 200 < s['y'] < 235:
        print("y=%6.1f x=%6.1f %s #%06x %r" % (s['y'], s['x'], s['f'], s['c'], s['t']))
