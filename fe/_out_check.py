import pymupdf

for f in ['_out_payslips.pdf', '_out_p60.pdf', '_out_statement.pdf', '_out_contract.pdf', '_out_report.pdf']:
    doc = pymupdf.open(f)
    md = doc.metadata
    with open(f, 'rb') as fh:
        head = fh.read(8)
    fonts = set()
    for page in doc:
        for fo in page.get_fonts():
            fonts.add(fo[3])
    print('=== %s === header %r' % (f, head))
    for k in ('title', 'author', 'creator', 'producer', 'creationDate', 'modDate'):
        v = md.get(k)
        if v:
            print('  %s: %r' % (k, v))
    print('  xmp:', 'yes' if doc.xref_xml_metadata() else 'none')
    tr = doc.pdf_trailer()
    print('  trailer ID:', '/ID' in tr)
    print('  fonts:', sorted(fonts))
    print()
