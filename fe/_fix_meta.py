"""Restore the original Info-dict metadata on the redacted templates
(PyMuPDF's redaction save dropped producer/modDate on two of them)."""
import pymupdf

JOBS = [
    ('p60-template.pdf', '3.0.32 (5.1.20) ', "D:20260420162424+02'00'"),
    ('statement-template.pdf', '3.0.32 (5.1.20) ', "D:20260420162421+02'00'"),
]

for path, producer, moddate in JOBS:
    doc = pymupdf.open(path)
    doc.set_metadata({
        'producer': producer,
        'modDate': moddate,
        'creationDate': '',
        'creator': '',
        'title': '',
        'author': '',
        'subject': '',
        'keywords': '',
        'trapped': '',
    })
    doc.save(path.replace('.pdf', '.tmp.pdf'), deflate=True)
    doc.close()
    import os
    os.replace(path.replace('.pdf', '.tmp.pdf'), path)
    check = pymupdf.open(path)
    print(path, '->', check.metadata['producer'], check.metadata['modDate'])
    check.close()
