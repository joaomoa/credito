"""Validate generated PDFs against the manifest: extracted text must contain
every `must` string and none of the `mustNot` strings."""
import json
import sys

import pymupdf

manifest = json.load(open('_fp_manifest.json', encoding='utf-8'))
failures = 0

for entry in manifest:
    doc = pymupdf.open(entry['file'])
    text = ''.join(page.get_text() for page in doc)
    flat = ' '.join(text.split())
    for s in entry['must']:
        if s not in text and s not in flat:
            print('FAIL %s: missing %r' % (entry['file'], s))
            failures += 1
    for s in entry['mustNot']:
        if s in text or s in flat:
            print('FAIL %s: leaks %r' % (entry['file'], s))
            failures += 1
    print('%s: %d pages, checked %d must / %d mustNot' % (
        entry['file'], len(doc), len(entry['must']), len(entry['mustNot'])))

print('ALL PDF TEXT ASSERTIONS PASSED' if failures == 0 else '%d FAILURES' % failures)
sys.exit(1 if failures else 0)
