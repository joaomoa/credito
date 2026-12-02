import pymupdf

# band regions (page idx, y0, y1) approx
REGIONS = [
    (0, 360, 450, 'electoralOther'),
    (1, 90, 390, 'associations'),
    (1, 430, 500, 'judgment'),
    (4, 437, 710, 'linked p5'),
    (5, 55, 130, 'linked p6'),
]

for f in ['_report_joao.pdf', '_report_francisco.pdf']:
    doc = pymupdf.open(f)
    print('===', f, '===')
    md = doc.metadata
    print('  producer:', md['producer'], '| created:', md['creationDate'])
    for pno, y0, y1, label in REGIONS:
        n = 0
        for d in doc[pno].get_drawings():
            r = d['rect']
            if r.y0 >= y0 and r.y1 <= y1 and r.width < 400:
                n += 1
        print('  %s (p%d): %d small drawings' % (label, pno + 1, n))
    for p in range(6):
        pix = doc[p].get_pixmap(matrix=pymupdf.Matrix(2, 2))
        pix.save(f.replace('.pdf', f'_v{p+1}.png'))
    print()
