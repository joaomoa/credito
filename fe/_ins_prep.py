#!/usr/bin/env python3
"""One-off: produce the insurance templates the browser generator fills.

The multirriscos accepts text-only redactions: line art and unrelated
images are left untouched, so table rules survive and old values are removed.
The header image is replaced by the Generali Tranquilidade header asset.
Stefano Flori's signature blocks are removed, retaining only João Barata.
The vida PDF corrupts under apply_redactions (broken shared resources), so
there we delete the dynamic BT..ET text blocks directly from its content
stream. No covering rectangles: old text is neither visible nor selectable.

Run once; insurance.js fetches the *-blank.pdf files this writes.
"""
import pymupdf
import re

BASE = "C:/Users/JoãoAlves/automation/Crédito/fe"


def clean_multirriscos():
    doc = pymupdf.open(f"{BASE}/insurance-multirriscos-template.pdf")
    HEADER_LOGO = (53.76, 27.2, 337.44, 83.6)
    for pno in (1, 7):
        page = doc[pno - 1]
        for xref in page.get_contents():
            stream = doc.xref_stream(xref).decode("latin-1")
            updated = "".join(
                line for line in stream.splitlines(keepends=True)
                if "/I2200003 Do" not in line
            )
            if updated != stream:
                doc.update_stream(xref, updated.encode("latin-1"))
    # Dynamic values -> text-only redaction regions. Rects from the source
    # span bboxes, padded slightly; images and table rules are preserved.
    WHITE_COVER = [
        # page 1 header + client + contract + mediator + premium
        (1, [(77.8, 124.5, 181.4, 134.3),          # clientesabanca email
             (300.0, 179.0, 475.0, 195.0),          # addr line 1
             (300.0, 190.0, 455.0, 205.0),          # addr line 2
             (130.0, 245.0, 175.0, 259.0),          # NIF
             (95.0, 258.0, 218.0, 272.0),           # morada
             (115.0, 270.0, 220.0, 284.0),          # postcode
             (105.0, 308.0, 155.0, 323.0),          # N cliente
             (100.0, 334.0, 152.0, 348.0),          # telefone
             (470.0, 50.0, 570.0, 74.0),            # apolice (header)
             (108.0, 424.0, 155.0, 440.0),          # apolice (mini)
             (510.0, 586.0, 572.0, 607.0),          # premio
             (108.0, 437.0, 152.0, 453.0),          # data efeito
             (155.0, 462.0, 215.0, 478.0),          # renovacao
             (148.0, 556.0, 258.0, 572.0),          # mediador nome
             (95.0, 576.0, 168.0, 592.0),           # mediador morada
             (95.0, 586.0, 158.0, 602.0),           # mediador cp
             (98.0, 610.0, 145.0, 626.0),           # mediador ASF
             (450.0, 258.0, 570.0, 273.0),          # issue date
             (435.0, 510.0, 475.0, 521.0),          # Stefano Flori
             (402.0, 516.0, 506.0, 528.0)]),        # Stefano Flori cargo
        # page 2: location, attributes, creditor, coverage capitals
        (2, [(345.0, 222.0, 478.0, 237.0),          # local risco addr
             (345.0, 247.0, 450.0, 262.0),          # local risco cp
             (165.0, 260.0, 196.0, 275.0),          # area
             (141.5, 274.0, 150.0, 288.0),          # casas de banho
             (390.0, 260.0, 440.0, 275.0),          # custo reconstrucao
             (345.0, 285.0, 395.0, 300.0),          # tipo imovel (Apartamento)
             (138.0, 311.0, 252.0, 326.0),          # cod estatistico
             (165.0, 340.0, 345.0, 355.0),          # credor nome
             (102.0, 352.0, 160.0, 368.0),          # credor morada
             (120.0, 365.0, 184.0, 380.0),          # credor cp
             # coverage capital column (229 000 / 22 900 values)
             (415.0, 600.0, 468.0, 780.0)]),
        # page 3: coverage capitals (incl. demolition)
        (3, [(415.0, 135.0, 465.0, 415.0)]),
        # pages 3, 5, 7: repeated policy header
        *[(p, [(470.0, 50.0, 570.0, 74.0)]) for p in (3, 5, 7)],
        # page 7: repeated issue date and former signatory
        (7, [(50.0, 264.0, 175.0, 280.0),
             (210.0, 332.0, 250.0, 343.0),          # Stefano Flori
             (178.0, 339.0, 282.0, 351.0)]),        # Stefano Flori cargo
    ]
    for pno, rects in WHITE_COVER:
        page = doc[pno - 1]
        words = page.get_text("words")
        for r in rects:
            region = pymupdf.Rect(*r)
            for word in words:
                box = pymupdf.Rect(word[:4])
                center = pymupdf.Point((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2)
                if region.contains(center):
                    page.add_redact_annot(box + (-0.15, -0.15, 0.15, 0.15),
                                          fill=None, cross_out=False)
        page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE,
                              graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
    logo_xref = 0
    for page in doc:
        logo_xref = page.insert_image(
            pymupdf.Rect(HEADER_LOGO),
            filename=f"{BASE}/insurance-generali-tranquilidade-header.png",
            keep_proportion=False,
            xref=logo_xref,
        )
    out = f"{BASE}/insurance-multirriscos-blank.pdf"
    doc.save(out, garbage=4, deflate=True)
    doc.close()
    print("wrote", out)


def clean_vida():
    doc = pymupdf.open(f"{BASE}/insurance-vida-template.pdf")
    page = doc[0]
    # Unscaled Td coordinates of every dynamic text block. This includes the
    # entire insured-2 row and the loan label/number, which stay empty.
    remove_at = {
        (278.88, 691.76), (278.88, 680.48), (278.88, 668.48),
        (108.72, 592.64), (108.72, 568.40), (108.72, 555.68),
        (154.08, 542.96), (399.36, 568.40), (399.36, 555.68),
        (399.36, 542.96), (167.04, 518.96), (11.04, 507.44),
        (11.04, 498.56), (167.04, 498.56), (11.04, 489.44),
        (11.04, 417.44), (11.04, 408.56), (11.04, 381.44),
        (11.04, 372.56), (11.04, 336.56), (11.04, 318.56),
        (78.96, 103.52), (43.68, 691.76), (43.68, 680.48),
    }
    for xref in page.get_contents():
        stream = doc.xref_stream(xref)
        if b"BT" not in stream:
            continue
        text = stream.decode("latin-1")
        removed = 0

        def strip_block(match):
            nonlocal removed
            block = match.group(0)
            pos = re.search(r"([0-9.]+)\s+([0-9.]+)\s+Td", block)
            if pos:
                key = (round(float(pos.group(1)), 2), round(float(pos.group(2)), 2))
                if key in remove_at:
                    removed += 1
                    return ""
            return block

        updated = re.sub(r"BT.*?ET", strip_block, text, flags=re.S)
        if removed:
            doc.update_stream(xref, updated.encode("latin-1"))
            print(f"vida xref {xref}: removed {removed} text blocks")
    out = f"{BASE}/insurance-vida-blank.pdf"
    doc.save(out, garbage=4, deflate=True)
    doc.close()
    print("wrote", out)


clean_multirriscos()
clean_vida()
