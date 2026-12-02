"""Build eur-statement-template.pdf from the real EUR statement
'prova capitais proprios.pdf' (João's January 2026 EUR account statement).

Redacts every dynamic field (holder, address, IBAN/BIC values, generated date,
balance summary values, period line, all transaction rows + row rules) and
redraws the transaction rules for a 3-row layout at the original 24pt pitch.
The footer is untouched (the source is already a 1-page "Page 1 of 1").
"""
import pymupdf

SRC = r"C:\Users\JoãoAlves\Downloads\prova capitais proprios.pdf"
OUT = r"c:\Users\JoãoAlves\automation\Crédito\fe\eur-statement-template.pdf"

INK = (25 / 255, 28 / 255, 31 / 255)

doc = pymupdf.open(SRC)
page = doc[0]

# --- pass 1: plain-text fields (ASCII-safe search) ------------------------
for text in ["Generated on the 29 Jan 2026",
             "JOAO MIGUEL DE OLIVEIRA ALVES",
             "11 Edward Court", "Eden Road", "TN14 5GN", "Sevenoaks",
             "GB40REVO00997047169874", "REVOGB21",
             "Account transactions from 1 January 2026 to 31 January 2026"]:
    found = page.search_for(text)
    assert len(found) == 1, (text, found)
    page.add_redact_annot(found[0] + (-0.6, -0.6, 0.6, 0.6), fill=False)

# balance summary values (EUR glyph doesn't survive text extraction, so use
# rects): account row then total row, all four amount columns
for rect in [(250.0, 303.0, 557.0, 315.5), (250.0, 327.5, 557.0, 340.5)]:
    page.add_redact_annot(pymupdf.Rect(*rect), fill=False)
page.apply_redactions(graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)

# --- pass 2: transaction region: text AND row rules -----------------------
# Rules are NOT redrawn here: the generator draws one under each row to fit
# the row count (3 or 6 months). The header rule at 433.8 is above the
# redacted strip and survives.
page.add_redact_annot(pymupdf.Rect(42.0, 440.0, 557.0, 672.0), fill=False)
page.apply_redactions(text=pymupdf.PDF_REDACT_TEXT_REMOVE,
                      graphics=pymupdf.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED)

# --- verify ----------------------------------------------------------------
remaining = page.get_text()
for gone in ["JOAO", "Edward", "Sevenoaks", "29 Jan", "GB40REVO", "REVOGB21",
             "NASSETTE", "MÉDIA", "January", "174,", "16,0", "999.00",
             "Mortgage"]:
    assert gone not in remaining, f"still present: {gone}"
for kept in ["EUR Statement", "Revolut Ltd", "IBAN", "BIC", "Balance summary",
             "Account (E-Money)", "Total", "Date", "Description", "Money out",
             "Money in", "Balance", "Page"]:
    assert kept in remaining, f"lost: {kept}"

# match the source document's metadata fingerprint (JS sets ModDate at
# generation time, like a freshly downloaded statement)
doc.set_metadata({
    "producer": "3.0.31 (5.1.17) ",
    "modDate": "D:20260129151926+01'00'",
    "creationDate": "", "creator": "", "title": "", "author": "",
    "subject": "", "keywords": "", "trapped": "",
})
doc.save(OUT, garbage=3, deflate=True)

import os
print("saved", os.path.getsize(OUT), "bytes,", len(doc), "page")
