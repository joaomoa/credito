#!/usr/bin/env python3
"""Generate the last N months of payslips from an existing epayslips/Galaxy Payroll PDF.

Duplicates the source page, then per month replaces the date, period, salary,
tax, NI, totals and net pay. Tax uses cumulative PAYE with 2026/27 UK bands;
employee NI uses 2026/27 Class 1 category A rates. The original PDF is never
modified; the result is saved as a new file.

UK tax months: period 1 = April ... period 5 = August (verified against the
source payslip: dated 31/08, period 5).

Template notes: value spans are located by content pattern + row y-position +
column x-range, because rows are only ~9pt apart while span bboxes are ~12pt
tall, so neighbouring bboxes always overlap. Redaction uses a shrunk rect
(middle band of the glyphs, slight horizontal inset) for the same reason:
redaction removes every character whose bbox intersects the rect, and a full
bbox would eat adjacent labels and the rows above/below.
"""

import argparse
import calendar
import re
import sys
from datetime import date
from pathlib import Path

import pymupdf

# 2026/27 England/Wales/NI income tax bands (frozen until April 2031)
BASIC_LIMIT = 37_700.0        # 20% on taxable pay up to this
ADDITIONAL_LIMIT = 125_140.0  # 45% above this

# 2026/27 Class 1 category A employee NI (monthly thresholds)
NI_PT_MONTH = 1_048.0
NI_UEL_MONTH = 4_189.0
NI_MAIN_RATE = 0.08
NI_UPPER_RATE = 0.02

MONEY = r"^[\d,]+\.\d{2}$"
DATE = r"^\d{2}/\d{2}/\d{4}$"

# Template fields: (name, content pattern, row y-hint, column x-range, alignment)
FIELDS = [
    ("date",           DATE,   27.4, (420.0, 480.0), "left"),
    ("period",         r"^\d{1,2}$", 26.4, (555.0, 580.0), "right"),
    ("gross_month",    MONEY,  65.4, (400.0, 505.0), "right"),
    ("gross_year",     MONEY,  65.4, (508.0, 590.0), "right"),
    ("total_month",    MONEY, 176.4, (400.0, 505.0), "right"),
    ("tax_month",      MONEY, 199.4, (400.0, 505.0), "right"),
    ("tax_year",       MONEY, 198.4, (508.0, 590.0), "right"),
    ("ni_month",       MONEY, 208.4, (400.0, 505.0), "right"),
    ("ni_year",        MONEY, 207.4, (508.0, 590.0), "right"),
    ("taxable_todate", MONEY, 307.4, (100.0, 200.0), "right"),
    ("net_pay",        MONEY, 329.4, (400.0, 505.0), "right"),
]


def base14_font(span_font):
    """Map the span's font to the matching built-in base-14 alias."""
    return "tibo" if "Bold" in span_font else "tiro"


def span_text(span):
    return "".join(ch["c"] for ch in span["chars"]).replace("\xa0", " ").strip()


def iter_spans(page):
    for block in page.get_text("rawdict")["blocks"]:
        for line in block.get("lines", []):
            yield from line["spans"]


def find_span(page, needle):
    """Return the rawdict span whose text contains needle."""
    for span in iter_spans(page):
        if needle in span_text(span):
            return span
    return None


def find_value_span(page, pattern, y_hint, x_range, tol=5.0):
    """Return the span matching a content pattern at a template row/column."""
    rx = re.compile(pattern)
    for span in iter_spans(page):
        if not rx.match(span_text(span)):
            continue
        r = pymupdf.Rect(span["bbox"])
        if abs(r.y0 - y_hint) <= tol and x_range[0] <= (r.x0 + r.x1) / 2 <= x_range[1]:
            return span
    return None


def draw_over(page, rect, origin_y, size, font, new_text, align):
    """Redact the text under rect (no fill, line art kept) and draw new_text.

    The redaction rect is shrunk to the middle band of the glyph box with a
    slight horizontal inset: removal is intersection-based, and the full bbox
    would also remove overlapping neighbours (rows are ~9pt apart, bboxes are
    ~12pt tall) and labels that touch the value (e.g. "Date:").
    """
    rect = pymupdf.Rect(rect)
    redact = pymupdf.Rect(rect)
    redact.y0 += rect.height * 0.34
    redact.y1 -= rect.height * 0.34
    redact.x0 += 0.8
    redact.x1 -= 0.8
    page.add_redact_annot(redact, fill=False)
    page.apply_redactions(graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
    x = rect.x0
    if align == "right":
        x = rect.x1 - pymupdf.get_text_length(new_text, fontname=font, fontsize=size)
    page.insert_text((x, origin_y), new_text, fontname=font, fontsize=size, color=(0, 0, 0))


def replace_text(page, old_text, new_text, align="left"):
    """Replace old_text inside its span, keeping the span's style."""
    span = find_span(page, old_text)
    if span is None:
        return False
    text = span_text(span)
    start = text.index(old_text)
    chars = span["chars"][start : start + len(old_text)]
    rect = chars[0]["bbox"]
    for ch in chars[1:]:
        rect = pymupdf.Rect(rect) | pymupdf.Rect(ch["bbox"])
    draw_over(page, rect, span["origin"][1], span["size"], base14_font(span["font"]),
              new_text, align)
    return True


def replace_field(page, field, new_text):
    """Replace one template value located by pattern + row/column position."""
    name, pattern, y_hint, x_range, align = field
    span = find_value_span(page, pattern, y_hint, x_range)
    if span is None:
        return False
    draw_over(page, span["bbox"], span["origin"][1], span["size"],
              base14_font(span["font"]), new_text, align)
    return True


def allowance_for_code(code):
    """Annual tax-free allowance implied by the tax code (0T/BR/D0 -> 0)."""
    m = re.match(r"^(\d+)", code.strip())
    return float(m.group(1)) * 10 if m else 0.0


def cumulative_tax(gross_to_date, period, allowance):
    """Cumulative PAYE tax due to date (exact percentage method)."""
    basic = BASIC_LIMIT * period / 12
    additional = ADDITIONAL_LIMIT * period / 12
    taxable = max(0.0, gross_to_date - allowance * period / 12)
    tax = 0.20 * min(taxable, basic)
    tax += 0.40 * min(max(taxable - basic, 0.0), additional - basic)
    tax += 0.45 * max(taxable - additional, 0.0)
    return tax


def monthly_ni(gross):
    main = NI_MAIN_RATE * min(max(gross - NI_PT_MONTH, 0.0), NI_UEL_MONTH - NI_PT_MONTH)
    upper = NI_UPPER_RATE * max(gross - NI_UEL_MONTH, 0.0)
    return round(main + upper, 2)


def month_list(end_year, end_month, n):
    """The n months ending at (end_year, end_month), chronological order."""
    out = []
    y, m = end_year, end_month
    for _ in range(n):
        out.append((y, m))
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    return list(reversed(out))


def payslip_month(year, month, monthly_gross, allowance):
    """All figures for one payslip page. Period 1 = April (UK tax month)."""
    period = (month - 4) % 12 + 1
    cum_gross = round(monthly_gross * period, 2)
    cum_tax = round(cumulative_tax(cum_gross, period, allowance), 2)
    prev_tax = round(cumulative_tax(monthly_gross * (period - 1), period - 1, allowance), 2)
    tax = round(cum_tax - prev_tax, 2)
    ni = monthly_ni(monthly_gross)
    return {
        "date": date(year, month, calendar.monthrange(year, month)[1]).strftime("%d/%m/%Y"),
        "period": str(period),
        "gross_month": monthly_gross,
        "gross_year": cum_gross,
        "total_month": monthly_gross,
        "tax_month": tax,
        "tax_year": cum_tax,
        "ni_month": ni,
        "ni_year": round(ni * period, 2),
        "taxable_todate": cum_gross,
        "net_pay": round(monthly_gross - tax - ni, 2),
    }


def fmt(value):
    return f"{value:,.2f}"


def main():
    here = Path(__file__).resolve().parent
    today = date.today()
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--salary", type=float, required=True, help="yearly gross salary, e.g. 135000")
    ap.add_argument("--months", type=int, default=3, help="number of payslip pages (default 3)")
    ap.add_argument("--end", default=f"{today.year}-{today.month:02d}",
                    help="last payslip month, YYYY-MM (default: current month)")
    ap.add_argument("--tax-code", default="0T", help="tax code used for the calculation")
    ap.add_argument("--name", help='new employee name, e.g. "Mr J.Smith"')
    ap.add_argument("--old-name", default="Mr J.Alves", help="employee name to replace")
    ap.add_argument("--company", help='new company name, e.g. "New Horizon Digital"')
    ap.add_argument("--old-company", default="Light Technology Limited",
                    help="company name to replace")
    ap.add_argument("--ni", help='new NI number, e.g. "AB123456C"')
    ap.add_argument("--old-ni", default="SZ168699D", help="NI number to replace")
    ap.add_argument("--in", dest="src", default=str(here / "payslip aug.pdf"))
    ap.add_argument("--out", dest="dst", default=None)
    args = ap.parse_args()

    m = re.match(r"^(\d{4})-(\d{1,2})$", args.end)
    if not m or not 1 <= int(m.group(2)) <= 12:
        ap.error(f"--end must be YYYY-MM, got {args.end!r}")
    end_year, end_month = int(m.group(1)), int(m.group(2))

    src = Path(args.src)
    if not src.exists():
        sys.exit(f"input not found: {src}")

    monthly_gross = round(args.salary / 12, 2)
    allowance = allowance_for_code(args.tax_code)
    months = month_list(end_year, end_month, args.months)
    pages = [payslip_month(y, mo, monthly_gross, allowance) for y, mo in months]

    srcdoc = pymupdf.open(src)
    doc = pymupdf.open()
    for _ in pages:
        doc.insert_pdf(srcdoc, from_page=0, to_page=0)

    for page, figures in zip(doc, pages):
        if args.name and not replace_text(page, args.old_name, args.name):
            sys.exit(f"could not find employee {args.old_name!r}")
        if args.company and not replace_text(page, args.old_company, args.company, align="right"):
            sys.exit(f"could not find company {args.old_company!r}")
        if args.ni and not replace_text(page, args.old_ni, args.ni):
            sys.exit(f"could not find NI number {args.old_ni!r}")
        if args.tax_code != "0T" and not replace_text(page, "0T", args.tax_code):
            sys.exit("could not find tax code '0T'")
        for field in FIELDS:
            value = figures[field[0]]
            text = value if field[0] in ("date", "period") else fmt(value)
            if not replace_field(page, field, text):
                sys.exit(f"could not locate the {field[0]} value on the page")

    if args.dst:
        dst = Path(args.dst)
    else:
        start, end = months[0], months[-1]
        label = f"{calendar.month_abbr[start[1]]} {start[0]}-{calendar.month_abbr[end[1]]} {end[0]}"
        dst = src.with_name(f"payslips {label}.pdf")
    doc.save(dst, deflate=True)

    print(f"saved: {dst}")
    print(f"{'month':10}{'period':>7}{'gross':>12}{'tax':>10}{'NI':>9}{'net':>11}{'cum gross':>12}{'cum tax':>12}{'cum NI':>10}")
    for (y, mo), f in zip(months, pages):
        print(f"{calendar.month_abbr[mo]} {y:<6}{f['period']:>7}{fmt(f['gross_month']):>12}"
              f"{fmt(f['tax_month']):>10}{fmt(f['ni_month']):>9}{fmt(f['net_pay']):>11}"
              f"{fmt(f['gross_year']):>12}{fmt(f['tax_year']):>12}{fmt(f['ni_year']):>10}")


if __name__ == "__main__":
    main()
