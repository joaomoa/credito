import pymupdf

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
    doc = pymupdf.open(path)
    fonts = set()
    for page in doc:
        for f in page.get_fonts():
            fonts.add('%s (%s, %s)' % (f[3], f[2], f[1]))
    print('=== %s ===' % label)
    for f in sorted(fonts):
        print('  ', f)
    print()
