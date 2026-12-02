import pymupdf

doc = pymupdf.open(r'C:\Users\JoãoAlves\Downloads\experian.pdf')

# same band anchors as _exp_redact.py
def spans(pno):
    out = []
    for b in doc[pno].get_text('dict')['blocks']:
        for l in b.get('lines', []):
            for s in l['spans']:
                if s['text'].strip():
                    out.append(s)
    return out


def find(pno, text):
    for s in spans(pno):
        if text in s['text']:
            return s
    raise RuntimeError(text)


e2 = find(0, 'Other Address/es')
al = find(0, 'Aliases')
oa = find(0, 'Other Addresses')
l1 = find(1, 'L1')
pr = find(1, 'Public Record Information')
j1 = find(1, 'J1')
b1 = find(4, 'B1')
ft5 = find(4, 'Report Generated On')
b6 = find(5, 'B6')
ci = find(5, 'CIFAS')
lc = find(5, 'Linked Addresses (continued)')

BANDS = [
    (0, e2['bbox'][1] - 2, al['bbox'][1] - 2, 'electoralOther'),
    (1, l1['bbox'][1] - 2, pr['bbox'][1] - 2, 'associations'),
    (1, j1['bbox'][1] - 2, 790, 'judgment'),
    (4, b1['bbox'][1] - 2, ft5['bbox'][1] - 4, 'linked'),
    (5, b6['bbox'][1] - 2, ci['bbox'][1] - 2, 'linked'),
    (5, lc['bbox'][1] - 2, lc['bbox'][3] + 2, 'linked'),
    (0, oa['bbox'][1] - 2, oa['bbox'][3] + 2, 'otherAddr'),
]

for bp, y0, y1, sec in BANDS:
    print('=== band %s page %d y %.1f-%.1f ===' % (sec, bp + 1, y0, y1))
    for d in doc[bp].get_drawings():
        r = d['rect']
        if r.y0 >= y0 - 3 and r.y1 <= y1 + 3:
            print('  rect x %.1f-%.1f y %.1f-%.1f  w=%.1f h=%.1f fill=%s type=%s' % (
                r.x0, r.x1, r.y0, r.y1, r.width, r.height, d.get('fill'), d['type']))
