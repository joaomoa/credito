"""Build letter-template.pdf from the reference DocuSign employment letter.

Removes everything that varies per generation:
  - DocuSign envelope ID text (top strip)
  - Company Number line
  - body text (name / national ID / company / salary)
  - signer name line
  - both images (Transak logo, Sami Start signature) - physically removed;
    letter.js re-stamps the right logo + signature per company

Keeps: page geometry, the "_____________" signature rule, the (invisible)
DocuSign signature widget - letter.js renames its field to the fresh envelope
id - and the reference Info-dict metadata.
"""
import pymupdf

SRC = r'C:\Users\JoãoAlves\Downloads\letter employer (1).pdf'
OUT = 'letter-template.pdf'

doc = pymupdf.open(SRC)
page = doc[0]

# extract the images before they are removed
logo = pymupdf.Pixmap(doc, 44)                      # Transak logo (has SMask 49)
mask = pymupdf.Pixmap(doc, 49)
logo = pymupdf.Pixmap(logo, mask)                   # apply alpha
logo.save('transak-logo.png')
sig = pymupdf.Pixmap(doc, 66)                       # Sami Start signature
if sig.n > 3:
    sig = pymupdf.Pixmap(pymupdf.csRGB, sig)
sig.save('sami-signature.png')

for r in [
    pymupdf.Rect(15, 9, 290, 21),      # envelope ID text
    pymupdf.Rect(70, 144, 300, 160),   # Company Number line
    pymupdf.Rect(70, 202, 525, 232),   # body text
    pymupdf.Rect(81, 284, 153, 320.6), # signature image (stops above the ___ rule)
    pymupdf.Rect(70, 333, 250, 349),   # signer name
    pymupdf.Rect(72, 72, 215, 129),    # logo image
]:
    page.add_redact_annot(r, fill=False)
page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_REMOVE,
                      graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)

# restore the reference Info dict (redaction save rewrites it)
doc.set_metadata({
    'title': 'Documento sem nome',
    'producer': '3.0.31 (5.1.15) ',
    'creationDate': "D:20210520015509-07'00'",
    'modDate': "D:20260115204746+01'00'",
    'creator': '', 'author': '', 'subject': '', 'keywords': '', 'trapped': '',
})
doc.save(OUT, deflate=True)
doc.close()

check = pymupdf.open(OUT)
page = check[0]
print('text left:', repr(page.get_text('text')))
print('images left:', page.get_images(full=True))
print('meta:', check.metadata)
# the DocuSign signature widget must survive
for x in range(1, check.xref_length()):
    s = check.xref_object(x, compressed=True)
    if s and '/Sig' in s:
        print('sig field:', s)
print('saved', OUT)
