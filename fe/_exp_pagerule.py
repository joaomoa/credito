import pymupdf

doc = pymupdf.open(r'C:\Users\JoãoAlves\Downloads\experian.pdf')
for pno in range(6):
    bars = []
    for d in doc[pno].get_drawings():
        r = d['rect']
        if r.y0 > 780 and r.width > 400:
            bars.append('y %.1f-%.1f h=%.1f' % (r.y0, r.y1, r.height))
    print('page', pno + 1, bars)
