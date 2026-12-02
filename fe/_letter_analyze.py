import pymupdf, json, sys

doc = pymupdf.open(r'C:\Users\JoãoAlves\Downloads\letter employer (1).pdf')
print('pages:', len(doc))
print('meta:', json.dumps(doc.metadata, indent=1))
print('xref length:', doc.xref_length())
for pno in range(len(doc)):
    page = doc[pno]
    print('--- page %d rect=%s ---' % (pno, page.rect))
    d = page.get_text('dict')
    for b in d['blocks']:
        if b['type'] != 0:
            print('  IMAGE block bbox=%s w=%s h=%s' % (b['bbox'], b.get('width'), b.get('height')))
            continue
        for l in b['lines']:
            for s in l['spans']:
                t = s['text']
                if t.strip():
                    print('  [%s %.2f] bbox=(%.1f,%.1f,%.1f,%.1f) color=#%06x flags=%d | %r' % (
                        s['font'], s['size'], s['bbox'][0], s['bbox'][1], s['bbox'][2], s['bbox'][3],
                        s['color'], s['flags'], t))
    print('  images:', page.get_images(full=True))
    dr = page.get_drawings()
    print('  drawings:', len(dr))
    for item in dr[:20]:
        print('    draw:', item['rect'], item.get('fill'), item.get('color'), len(item['items']))
