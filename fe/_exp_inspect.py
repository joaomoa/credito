import json

spans = json.load(open('_exp_spans.json', encoding='utf-8'))


def show(pred, label):
    print('===', label, '===')
    for s in spans:
        if pred(s):
            print("p%d y=%6.1f x=%6.1f %s/%s #%06x %r" % (
                s['p'] + 1, s['y'], s['x'], s['f'], s['s'], s['c'], s['t']))
    print()


show(lambda s: s['p'] == 0 and 95 < s['y'] < 130, 'application details lines')
show(lambda s: s['p'] == 0 and s['y'] > 770, 'footer page 1')
show(lambda s: s['c'] == 0xffffff, 'white spans')
show(lambda s: s['c'] == 0xee, 'blue spans')
show(lambda s: 'Application Details' in s['t'] or 'Electoral Roll' in s['t'] or 'Your Experian' in s['t'], 'headings')
show(lambda s: 'No data is present' in s['t'], 'no-data style')
show(lambda s: s['p'] == 0 and 130 < s['y'] < 200, 'electoral E1 block')
