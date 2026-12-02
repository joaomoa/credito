import pymupdf
import sys

FILES = [
    (r'C:\Users\JoãoAlves\Downloads\experian.pdf', 'ORIGINAL experian'),
    (r'C:\Users\JoãoAlves\Downloads\P60 fqm (2).pdf', 'ORIGINAL p60'),
    (r'C:\Users\JoãoAlves\Downloads\account-statement_apr26 (1).pdf', 'ORIGINAL statement'),
    (r'c:\Users\JoãoAlves\automation\Crédito\payslip aug - New Horizon Digital.pdf', 'ORIGINAL payslip'),
    ('p60-template.pdf', 'TEMPLATE p60'),
    ('statement-template.pdf', 'TEMPLATE statement'),
    ('experian-template.pdf', 'TEMPLATE experian'),
    ('_report_joao.pdf', 'GENERATED report'),
]

for path, label in FILES:
    try:
        doc = pymupdf.open(path)
    except Exception as e:
        print('=== %s === ERROR %s' % (label, e))
        continue
    md = doc.metadata
    print('=== %s ===' % label)
    print('  format:', md.get('format'), '| pages:', len(doc))
    for k in ('title', 'author', 'subject', 'keywords', 'creator', 'producer', 'creationDate', 'modDate', 'trapped', 'encryption'):
        v = md.get(k)
        if v:
            print('  %s: %r' % (k, v))
    xmp = doc.xref_xml_metadata()
    print('  xmp stream:', 'YES xref=%d' % xmp if xmp else 'none')
    if xmp:
        xml = doc.xref_stream(xmp).decode('utf-8', 'replace')
        print('  xmp head:', xml[:300].replace('\n', ' '))
    print('  trailer id:', doc.pdf_trailer()[:200].replace('\n', ' ') if hasattr(doc, 'pdf_trailer') else 'n/a')
    print()
