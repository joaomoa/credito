/* P60 generator: loads p60-template.pdf (the original Workday eP60 with the
 * dynamic fields redacted out) and fills in per-person, per-tax-year values.
 * All original styling — colors, bold, fonts, layout — is preserved; only the
 * blanked fields are drawn, in embedded Arimo (Arial-metric) black 9pt.
 * Isomorphic: browser (window.P60Gen) and Node.
 *
 * Coordinates are MuPDF-style (origin top-left, y down), converted to pdf-lib's
 * bottom-left origin when drawing.
 *
 * Figures: full tax year at the entered salary (employment started 1 Feb 2024,
 * so every P60 year from 2024/25 is complete). Tax via cumulative PAYE at
 * period 12 (bands frozen 2025/26 = 2026/27); NI = 12 x monthly deduction,
 * matching the payslips. Tax code 0T (no personal allowance). NIC earnings
 * bands use the thresholds of the P60's own tax year.
 */
(function (root, factory) {
  const isNode = typeof module !== "undefined" && module.exports;
  if (isNode) {
    const fs = require("fs");
    const path = require("path");
    const loadBytes = async (name) => fs.readFileSync(path.join(__dirname, name));
    module.exports = factory(
      require("./pdf-lib.min.js"),
      require("./fontkit.umd.min.js"),
      require("./generator.js"),
      loadBytes
    );
  } else {
    const loadBytes = async (name) => {
      const res = await fetch(`${name}?v=4`);
      if (!res.ok) throw new Error(`failed to load ${name}`);
      return res.arrayBuffer();
    };
    root.P60Gen = factory(root.PDFLib, root.fontkit, root.PayslipGen, loadBytes);
  }
})(typeof self !== "undefined" ? self : globalThis, function (PDFLib, fontkit, PayslipGen, loadBytes) {
  "use strict";

  const PAGE_H = 841.89;
  const BLACK = PDFLib.rgb(0, 0, 0);

  // NI annual thresholds. PT/UEL are frozen; the LEL rose in 2025/26.
  // Employment started 1 Feb 2024 (see contract), so every P60 year from
  // 2024/25 onwards is a full 12 months at the entered salary.
  const NI_PT_YEAR = 12570;
  const NI_UEL_YEAR = 50270;
  const NI_LEL_YEAR_BY_TAX_YEAR_END = { 2025: 6396, 2026: 6500 };

  const PEOPLE = [
    {
      id: "joao",
      surname: "Alves",
      forenames: "João",
      ni: "SZ168699D",
      empNo: "11A",
      address: ["11 Edward Court", "Eden Road", "Dunton Green", "TN14 5GN"],
    },
    {
      id: "francisco",
      surname: "Macedo",
      forenames: "Francisco",
      ni: "SZ414090C",
      empNo: "11B",
      address: ["301 Bainbrigge Court", "15 Rennie St", "Greater London", "SE10 0XT"],
    },
  ];

  // Most recent completed tax year: the year ending 5 April. On/after 5 April
  // the year that ends that day counts as complete.
  function p60TaxYear(now) {
    now = now || new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    return m > 4 || (m === 4 && d >= 5) ? now.getFullYear() : now.getFullYear() - 1;
  }

  function p60Figures(salaryK, taxYearEnd) {
    if (!taxYearEnd) taxYearEnd = p60TaxYear();
    const lelYear = NI_LEL_YEAR_BY_TAX_YEAR_END[taxYearEnd] ?? 6500;
    const gross = PayslipGen.round2(salaryK * 1000);
    const tax = PayslipGen.round2(PayslipGen.cumulativeTax(gross, 12, 0));
    const ni = PayslipGen.round2(12 * PayslipGen.monthlyNI(gross / 12));
    const clamp0 = (v) => Math.max(0, v);
    return {
      gross,
      tax,
      ni,
      lel: Math.min(gross, lelYear),
      lelToPt: clamp0(Math.min(gross, NI_PT_YEAR) - lelYear),
      ptToUel: clamp0(Math.min(gross, NI_UEL_YEAR) - NI_PT_YEAR),
    };
  }

  // Template numbers have no thousands separators
  const fmt2 = (v) => v.toFixed(2);
  const fmt0 = (v) => String(Math.round(v));

  async function generateP60({ personId, salaryK, companyId, taxYearEnd }) {
    const person = PEOPLE.find((p) => p.id === personId);
    if (!person) throw new Error(`unknown person: ${personId}`);
    const company = PayslipGen.COMPANIES.find((c) => c.id === companyId) || PayslipGen.COMPANIES[0];
    const currentYearEnd = p60TaxYear();
    if (!taxYearEnd) taxYearEnd = currentYearEnd;
    const fig = p60Figures(salaryK, taxYearEnd);

    const [templateBytes, romanBytes, boldBytes] = await Promise.all([
      loadBytes("p60-template.pdf"),
      loadBytes("Arimo-Regular.ttf"),
      loadBytes("Arimo-Bold.ttf"),
    ]);
    // updateMetadata off: keep the template's original Info dict (producer
    // "3.0.32 (5.1.20)", April modDate) instead of a pdf-lib stamp.
    const doc = await PDFLib.PDFDocument.load(templateBytes, { updateMetadata: false });
    // A P60 for an earlier year was issued that April, not the template's
    // April 2026 — shift the Info ModDate year back, keeping day/time/offset.
    if (taxYearEnd < currentYearEnd) {
      const info = doc.getInfoDict();
      const mod = info.get(PDFLib.PDFName.of("ModDate"));
      if (mod) {
        const raw = String(mod).replace(/^\(|\)$/g, "");
        const shifted = raw.replace(/^D:(\d{4})/, (_, y) => `D:${Number(y) - (currentYearEnd - taxYearEnd)}`);
        PayslipGen.setInfoDate(doc, "ModDate", shifted);
      }
    }
    doc.registerFontkit(fontkit);
    const roman = await doc.embedFont(romanBytes, { subset: true });

    const page = doc.getPages()[0];
    const y = (baselineFromTop) => PAGE_H - baselineFromTop;
    const draw = (text, x, baseline, size) => {
      page.drawText(text, { x, y: y(baseline), font: roman, size, color: BLACK });
    };
    const drawCentered = (text, centerX, baseline, size) => {
      draw(text, centerX - roman.widthOfTextAtSize(text, size) / 2, baseline, size);
    };
    const drawRight = (text, rightEdge, baseline, size) => {
      draw(text, rightEdge - roman.widthOfTextAtSize(text, size), baseline, size);
    };

    // Tax year and employee details
    draw(String(taxYearEnd), 164.0, 60.9, 14.0);
    drawCentered(person.surname, 474, 55.9, 9.0);
    drawCentered(person.forenames, 474, 72.9, 9.0);
    draw(person.ni, 322.0, 111.9, 9.0);
    drawCentered(person.empNo, 499.6, 113.6, 9.0);

    // Pay and tax (in this employment = total for year)
    drawRight(fmt2(fig.gross), 454.5, 233.9, 9.0);
    drawRight(fmt2(fig.tax), 569.5, 233.9, 9.0);
    drawRight(fmt2(fig.gross), 454.5, 266.9, 9.0);
    drawRight(fmt2(fig.tax), 569.5, 265.9, 9.0);

    // NIC breakdown
    drawRight(fmt0(fig.lel), 185.0, 425.9, 9.0);
    drawRight(fmt0(fig.lelToPt), 305.0, 425.9, 9.0);
    drawRight(fmt0(fig.ptToUel), 437.0, 425.9, 9.0);
    drawRight(fmt2(fig.ni), 563.0, 424.9, 9.0);

    // Employer name, address and PAYE reference; employee address
    drawCentered(company.label, 431, 641.9, 9.0);
    const employerBaselines = [652.9, 665.9, 677.9, 687.9];
    company.p60Address.forEach((line, i) => drawCentered(line, 431, employerBaselines[i], 9.0));
    draw(company.payeRef, 467.0, 728.9, 9.0);
    person.address.forEach((line, i) => drawCentered(line, 150, 743.9 + i * 12, 9.0));

    // updateMetadata off here too: keep the template's (possibly back-dated)
    // Info dict instead of a pdf-lib "now" ModDate stamp.
    const bytes = await doc.save({ updateMetadata: false });
    return { bytes, figures: fig, taxYearEnd, filename: `P60 ${taxYearEnd} - ${person.surname}.pdf` };
  }

  return { PEOPLE, generateP60, p60Figures, p60TaxYear };
});
