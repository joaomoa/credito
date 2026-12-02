import pymupdf

SRC = r"C:\Users\JoãoAlves\Downloads\account-statement_apr26 (1).pdf"
OUT = r"c:\Users\JoãoAlves\automation\Crédito\fe\statement-template.pdf"

doc = pymupdf.open(SRC)
page = doc[0]

INK = (25 / 255, 28 / 255, 31 / 255)
FOOTER_FONT = r"c:\Users\JoãoAlves\automation\Crédito\fe\Roboto-Regular.ttf"

# Capture exact footer char origins before redaction. The whole footer strip is
# then wiped and re-stamped with the full Roboto-Regular TTF: reusing the
# original subset font renders as a notdef box in strict viewers (PDFium), and
# mixing fonts within the line is visible, so the entire line is redrawn.
footer = {}
for b in page.get_text("rawdict")["blocks"]:
    for l in b.get("lines", []):
        for s in l["spans"]:
            if s["bbox"][1] < 785:
                continue
            chars = s["chars"]
            text = "".join(c["c"] for c in chars)
            if "Revolut" in text:
                footer["copyright"] = chars[0]["origin"]
            elif "Page" in text:
                footer["page"] = chars[0]["origin"]
                footer["of"] = next(c["origin"] for c in chars if c["c"] == "o")
            elif text == "1":
                footer["cur"] = chars[0]["origin"]
            elif text == "2":
                footer["total"] = chars[0]["origin"]
assert len(footer) == 5, footer

TEXT_FIELDS = [
    (39.0, 789.0, 558.0, 799.0),     # whole footer strip (re-stamped below)
    (451.0, 90.2, 556.0, 99.9),      # Generated on the 1 Apr 2026
    (40.0, 140.4, 235.8, 154.9),     # holder name
    (40.0, 168.2, 119.0, 177.9),     # holder address lines
    (40.0, 180.2, 87.1, 189.9),
    (40.0, 193.2, 76.3, 202.9),
    (40.0, 205.2, 97.5, 214.9),
    (40.0, 407.4, 363.6, 421.9),     # "Account transactions from ... to ..."
    # balance summary values: account row then total row
    (254.0, 323.2, 290.4, 332.9),
    (335.0, 323.2, 376.0, 332.9),
    (417.0, 323.2, 462.7, 332.9),
    (511.0, 322.2, 556.7, 331.9),
    (253.0, 347.2, 289.4, 356.9),
    (335.0, 348.2, 376.0, 357.9),
    (417.0, 347.2, 462.7, 356.9),
    (510.0, 347.2, 555.7, 356.9),
]

for x0, y0, x1, y1 in TEXT_FIELDS:
    page.add_redact_annot(pymupdf.Rect(x0 - 0.6, y0 - 0.6, x1 + 0.6, y1 + 0.6), fill=False)
page.apply_redactions(graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)

# Transaction region: wipe text AND the original row separator lines. Rules
# are NOT redrawn here: the generator draws them to fit the row count (3 or 6
# months), so the template stays layout-agnostic.
page.add_redact_annot(pymupdf.Rect(42.0, 452.0, 557.0, 683.0), fill=False)
page.apply_redactions(graphics=pymupdf.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED)

# Re-stamp the footer: "© 2026 Revolut Ltd" and "Page 1 of 1" (single page now)
for text, origin in [("© 2026 Revolut Ltd", footer["copyright"]),
                     ("Page", footer["page"]),
                     ("1", footer["cur"]),
                     ("of", footer["of"]),
                     ("1", footer["total"])]:
    page.insert_text(origin, text, fontname="FRob", fontfile=FOOTER_FONT,
                     fontsize=8.25, color=INK)

remaining = page.get_text()
for gone in ["MACEDO", "Bainbrigge", "Rennie", "1 Apr", "1 January", "32,782",
             "1,817.97", "128,467.67", "138,374.39", "Exchanged", "Depositing",
             "Withdrawing", "NEW HORIZON", "476.14", "61.54"]:
    assert gone not in remaining, f"still present: {gone}"
for kept in ["Sort Code", "040075", "GB40REVO00997047169874", "Balance summary",
             "Date", "Description", "Money out", "Money in", "Balance",
             "GBP Statement", "Revolut Ltd", "Page", "Account (E-Money)", "Total"]:
    assert kept in remaining, f"lost: {kept}"

doc.delete_page(1)
doc.set_metadata({})
doc.save(OUT, garbage=3, deflate=True)
import os
print("saved", os.path.getsize(OUT), "bytes,", len(doc), "page")
