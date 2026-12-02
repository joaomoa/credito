import pymupdf

SRC = r"C:\Users\JoãoAlves\Downloads\P60 fqm (2).pdf"
OUT = r"c:\Users\JoãoAlves\automation\Crédito\fe\p60-template.pdf"

# Dynamic value bboxes from the original (x0, y0, x1, y1), top-left origin.
FIELDS = [
    (164.0, 50.0, 195.1, 64.0),      # tax year 2026
    (458.0, 48.9, 490.0, 57.9),      # surname
    (454.0, 65.9, 493.0, 74.9),      # forenames
    (322.0, 104.9, 370.0, 113.9),    # NI number
    (469.1, 106.6, 530.1, 115.6),    # works/payroll number
    (412.0, 226.9, 454.5, 235.9),    # pay, this employment
    (527.0, 226.9, 569.5, 235.9),    # tax, this employment
    (411.0, 259.9, 453.5, 268.9),    # pay, total
    (527.0, 258.9, 569.5, 267.9),    # tax, total
    (165.0, 418.9, 185.0, 427.9),    # LEL earnings
    (285.0, 418.9, 305.0, 427.9),    # LEL->PT earnings
    (412.0, 418.9, 437.0, 427.9),    # PT->UEL earnings
    (533.0, 417.9, 563.0, 426.9),    # employee contributions
    (389.0, 633.7, 472.0, 643.8),    # employer name
    (390.0, 645.9, 473.5, 654.9),    # employer address line 1
    (421.0, 658.9, 441.0, 667.9),    # line 2
    (415.0, 670.9, 448.0, 679.9),    # line 3
    (414.0, 680.9, 448.5, 689.9),    # line 4
    (467.0, 721.9, 522.0, 730.9),    # employer PAYE reference
    (110.0, 736.9, 195.0, 745.9),    # employee address line 1
    (124.0, 749.9, 176.0, 758.9),    # line 2
    (118.0, 760.9, 181.0, 769.9),    # line 3
    (129.0, 772.9, 170.0, 781.9),    # line 4
]

doc = pymupdf.open(SRC)
page = doc[0]
for x0, y0, x1, y1 in FIELDS:
    r = pymupdf.Rect(x0 - 0.8, y0 - 0.8, x1 + 0.8, y1 + 0.8)
    page.add_redact_annot(r, fill=False)
page.apply_redactions(graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)

remaining = page.get_text()
for gone in ["Macedo", "Francisco", "SZ414090C", "3408-9N7JBX7", "720000",
             "310200", "6396", "6174", "37700", "707430", "New Horizon Limited",
             "Bainbrigge", "Rennie", "2026", "Cranbrook", "Ilford", "IG1 4TG",
             "England", "120/HA77695"]:
    assert gone not in remaining, f"still present: {gone}"
for kept in ["Surname", "Forenames or initials", "National Insurance number",
             "Works/payroll number", "0T", "Total for year", "Final tax code",
             "Your employer's full name and address", "Employer PAYE reference",
             "To employee"]:
    assert kept in remaining, f"lost: {kept}"

doc.set_metadata({})
doc.save(OUT, garbage=3, deflate=True)
import os
print("saved", os.path.getsize(OUT), "bytes")
