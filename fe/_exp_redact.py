"""Redact identity fields from the Experian report -> experian-template.pdf + experian_slots.js"""
import pymupdf
import json
import re

SRC = r'C:\Users\JoãoAlves\Downloads\experian.pdf'
OUT_PDF = 'experian-template.pdf'
OUT_JS = 'experian_slots.js'

doc = pymupdf.open(SRC)

# --- gather spans per page (with baseline origin) ---
page_spans = []
for page in doc:
    spans = []
    for b in page.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            for s in l['spans']:
                if s['text'].strip():
                    spans.append(s)
    page_spans.append(spans)


def find_span(pno, text, start=0):
    for s in page_spans[pno]:
        if text in s['text'] and s['bbox'][1] > start:
            return s
    raise RuntimeError('anchor %r not found on page %d' % (text, pno + 1))


# --- block bands: (page, y0, y1, section) — content fully redacted, refilled only for people with that section ---
# anchors
e2_head = find_span(0, 'Other Address/es')
aliases_head = find_span(0, 'Aliases')
l1 = find_span(1, 'L1')
pubrec_head = find_span(1, 'Public Record Information')
j1 = find_span(1, 'J1')
b1 = find_span(4, 'B1')
footer5 = find_span(4, 'Report Generated On')
b6 = find_span(5, 'B6')
cifas_head = find_span(5, 'CIFAS')
linked_cont = find_span(5, 'Linked Addresses (continued)')

BANDS = [
    (0, e2_head['bbox'][1] - 2, aliases_head['bbox'][1] - 2, 'electoralOther'),
    (1, l1['bbox'][1] - 2, pubrec_head['bbox'][1] - 2, 'associations'),
    (1, j1['bbox'][1] - 2, 790, 'judgment'),
    (4, b1['bbox'][1] - 2, footer5['bbox'][1] - 4, 'linked'),
    (5, b6['bbox'][1] - 2, cifas_head['bbox'][1] - 2, 'linked'),
    (5, linked_cont['bbox'][1] - 2, linked_cont['bbox'][3] + 2, 'linked'),
]

# application-details "Other Addresses" line (Joao only) -> treat as 1-line band
other_addr = find_span(0, 'Other Addresses')
BANDS.append((0, other_addr['bbox'][1] - 2, other_addr['bbox'][3] + 2, 'otherAddr'))


def band_of(pno, y):
    for bp, y0, y1, sec in BANDS:
        if bp == pno and y0 <= y <= y1:
            return sec
    return None


IDENT_RE = re.compile(
    r'JOAO|04/04/1989|27/05/2026|EDWARD COURT|Edward Court|EDEN ROAD|Eden Road|'
    r'FARADAY|Faraday|SEVENOAKS|NASH HOUSE|TN14|SE10|RENAISSANCE|Renaissance|'
    r'^From \d{2}/\d{4}')

slots = []
for pno, spans in enumerate(page_spans):
    for s in spans:
        y = s['bbox'][1]
        sec = band_of(pno, y)
        if sec:
            kind = 'block:' + sec
        elif IDENT_RE.search(s['text']):
            kind = 'field'
        else:
            continue
        slots.append({
            'p': pno,
            'x': round(s['origin'][0], 2),
            'y': round(s['origin'][1], 2),
            'size': round(s['size'], 2),
            'font': s['font'].split('+')[-1].replace('Roboto-', '').lower(),
            'color': s['color'],
            'kind': kind,
            'text': s['text'],
            'rect': [round(v, 2) for v in s['bbox']],
        })

# --- no-data slots: where "No data is present..." goes when a section is empty ---
NODATA_TEXT = 'No data is present for this section of your report.'
for pno, anchor, sec in ((1, l1, 'associations'), (1, j1, 'judgment'), (4, b1, 'linked')):
    slots.append({
        'p': pno, 'x': 49.5, 'y': round(anchor['origin'][1] + 2, 2),
        'size': 7.5, 'font': 'bold', 'color': 0x575756,
        'kind': 'nodata:' + sec, 'text': NODATA_TEXT,
        'rect': [49.5, round(anchor['bbox'][1], 2), 545.0, round(anchor['bbox'][3], 2)],
    })

# --- band art: physically removed from the template (so empty sections hide
# nothing underneath) and re-drawn by the generator for people who have the
# section. otherAddr's only drawing is the app-details bottom rule -> stays.
# Page furniture (the bottom frame rule at y~792 on every page) -> stays.
band_art = []
for bp, y0, y1, sec in BANDS:
    if sec == 'otherAddr':
        continue
    page = doc[bp]
    for d in page.get_drawings():
        r = d['rect']
        if r.y0 >= y0 - 3 and r.y1 <= y1 + 3 and r.y1 <= 781:
            fill = d.get('fill')
            band_art.append({
                'p': bp, 'sec': sec,
                'rect': [round(r.x0, 2), round(r.y0, 2), round(r.x1, 2), round(r.y1, 2)],
                'fill': [round(c, 4) for c in fill] if fill else None,
            })

# pass A: physically remove band art (graphics only; text handled in pass B)
for art in band_art:
    doc[art['p']].add_redact_annot(pymupdf.Rect(art['rect']) + (-0.4, -0.4, 0.4, 0.4), fill=False)
for page in doc:
    if page.first_annot:
        page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE,
                              graphics=pymupdf.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED,
                              text=pymupdf.PDF_REDACT_TEXT_NONE)

# --- pass B: redact the text slots, keep remaining line art ---
for sl in slots:
    page = doc[sl['p']]
    page.add_redact_annot(pymupdf.Rect(sl['rect']) + (-1, -1, 1, 1))

for page in doc:
    page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE,
                          graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)

doc.save(OUT_PDF, garbage=3, deflate=True)

with open(OUT_JS, 'w', encoding='utf-8') as f:
    f.write('// Auto-generated by _exp_redact.py - redacted slots in the Experian template\n')
    f.write('const EXPERIAN_SLOTS = ')
    json.dump(slots, f, ensure_ascii=False)
    f.write(';\nconst EXPERIAN_ART = ')
    json.dump(band_art, f, ensure_ascii=False)
    f.write(';\n')
    f.write('if (typeof module !== "undefined") module.exports = { EXPERIAN_SLOTS, EXPERIAN_ART };\n')

print('slots:', len(slots), 'band art:', len(band_art))
from collections import Counter
print(Counter(s['kind'] for s in slots))
print()
print('--- distinct field texts ---')
for t in sorted(set(s['text'] for s in slots if s['kind'] == 'field')):
    print(repr(t))
