/* Payslip generator: rebuilds the epayslips/Galaxy Payroll template page with
 * pdf-lib and fills in per-month figures. Isomorphic: runs in the browser
 * (window.PayslipGen) and in Node (module.exports) for testing.
 *
 * Coordinates below use the MuPDF convention (origin top-left, y down) and are
 * converted to pdf-lib's bottom-left origin when drawing. Page: 595 x 842.
 *
 * Tax/NI: 2026/27 UK rates. Tax via cumulative PAYE (period 1 = April);
 * employee NI category A, non-cumulative monthly thresholds.
 */
(function (root, factory) {
  const isNode = typeof module !== "undefined" && module.exports;
  if (isNode) {
    const fs = require("fs");
    const path = require("path");
    const loadFontBytes = async (name) => fs.readFileSync(path.join(__dirname, name));
    module.exports = factory(
      require("./pdf-lib.min.js"), require("./fontkit.umd.min.js"), require("./template.js"), loadFontBytes
    );
  } else {
    const loadFontBytes = async (name) => {
      const res = await fetch(name);
      if (!res.ok) throw new Error(`failed to load ${name}`);
      return res.arrayBuffer();
    };
    root.PayslipGen = factory(root.PDFLib, root.fontkit, root.TEMPLATE_OPS, loadFontBytes);
  }
})(typeof self !== "undefined" ? self : globalThis, function (PDFLib, fontkit, TEMPLATE_OPS, loadFontBytes) {
  "use strict";

  const PAGE_W = 595;
  const PAGE_H = 842;

  // 2026/27 England/Wales/NI income tax bands (frozen until April 2031)
  const BASIC_LIMIT = 37700;
  const ADDITIONAL_LIMIT = 125140;
  // 2026/27 Class 1 category A employee NI (monthly thresholds)
  const NI_PT_MONTH = 1048;
  const NI_UEL_MONTH = 4189;
  const NI_MAIN_RATE = 0.08;
  const NI_UPPER_RATE = 0.02;

  const TAX_CODE = "0T"; // no personal allowance
  const SIZE = 9.14;

  const NAVY = [0, 0, 0.502];
  const BRIGHT_BLUE = [0, 0, 0.933];
  const BLACK = [0, 0, 0];

  const PEOPLE = [
    { id: "joao", label: "João Alves", payslipName: "Mr J.Alves", ni: "SZ168699D", empNo: "11A" },
    { id: "francisco", label: "Francisco Macedo", payslipName: "Mr F.Macedo", ni: "SZ414090C", empNo: "11B" },
  ];

  const COMPANIES = [
    {
      id: "nhd",
      label: "New Horizon Digital",
      payslipName: "New Horizon Digital",
      payeRef: "120/HA77695",
      p60Address: ["249 Cranbrook Road", "Ilford", "England", "IG1 4TG"],
      payerName: "NEW HORIZON LIMITED",
      payerAccount: "46448033",
    },
    {
      id: "light",
      label: "Light Technology Limited",
      payslipName: "Light Technology Limited",
      payeRef: "951/EA20313",
      p60Address: ["35 Shearing Street", "Bury St. Edmunds", "England", "IP32 6FE"],
      payerName: "LIGHT TECHNOLOGY LIMITED",
      payerAccount: "46448033",
    },
    {
      // Transak: the new Companies House name of Light Technology Limited.
      // Details match the public register (Transak Limited, 11539646,
      // 7 Pancras Square); PAYE ref and paying account carry over.
      id: "transak",
      label: "Transak Limited",
      payslipName: "Transak Limited",
      payeRef: "951/EA20313",
      p60Address: ["7 Pancras Square", "London", "England", "N1C 4AG"],
      payerName: "TRANSAK LIMITED",
      payerAccount: "46448033",
    },
  ];

  // Static template text: [text, bold, x, baselineY(from top), size, color]
  const STATIC_TEXTS = [
    ["NI Letter & No:", false, 20.42, 36.42, SIZE, NAVY],
    ["Tax Code:", false, 218.09, 36.42, SIZE, NAVY],
    ["Pay By:", false, 326.64, 36.42, SIZE, NAVY],
    ["Date:", false, 408.9, 36.42, SIZE, NAVY],
    ["Period:", false, 538.0, 36.0, SIZE, NAVY],
    ["DESCRIPTION", true, 19.28, 55.84, SIZE, NAVY],
    ["RATE", true, 155.82, 55.84, SIZE, NAVY],
    ["UNITS DUE", true, 268.36, 55.84, SIZE, NAVY],
    ["AMOUNT (£)", true, 426.6, 55.84, SIZE, NAVY],
    ["THIS YEAR (£)", true, 510.6, 55.84, SIZE, NAVY],
    ["Total taxable pay to date:", false, 19.85, 316.35, SIZE, NAVY],
    ["Tax District:", false, 19.85, 339.2, SIZE, NAVY],
    ["Tax Reference:", false, 106.69, 339.2, SIZE, NAVY],
    ["Produced by", false, 17.57, 356.34, 5.71, BLACK],
    ["epayslips.com", false, 47.85, 356.34, 5.71, BRIGHT_BLUE],
    ["Galaxy Payroll", false, 99.83, 356.34, 5.71, BRIGHT_BLUE],
    ["Bacs", false, 356.0, 37.0, SIZE, BLACK],
    [TAX_CODE, false, 256.0, 36.0, SIZE, BLACK],
    ["A", true, 80.0, 36.0, SIZE, BLACK],
    ["Tax", false, 20.0, 212.0, SIZE, BLACK],
    ["National", false, 20.0, 223.0, SIZE, BLACK],
    ["Insurance", false, 53.0, 223.0, SIZE, BLACK],
    ["Salary", false, 20.0, 78.0, SIZE, BLACK],
  ];

  const round2 = (v) => Math.round(v * 100) / 100;

  const fmt = (v) =>
    v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function cumulativeTax(grossToDate, period, allowance) {
    const basic = (BASIC_LIMIT * period) / 12;
    const additional = (ADDITIONAL_LIMIT * period) / 12;
    const taxable = Math.max(0, grossToDate - (allowance * period) / 12);
    let tax = 0.2 * Math.min(taxable, basic);
    tax += 0.4 * Math.min(Math.max(taxable - basic, 0), additional - basic);
    tax += 0.45 * Math.max(taxable - additional, 0);
    return tax;
  }

  function monthlyNI(gross) {
    const main = NI_MAIN_RATE * Math.min(Math.max(gross - NI_PT_MONTH, 0), NI_UEL_MONTH - NI_PT_MONTH);
    const upper = NI_UPPER_RATE * Math.max(gross - NI_UEL_MONTH, 0);
    return round2(main + upper);
  }

  // Last fully completed month: the current month counts only on its final
  // day (payslips are dated month-end), otherwise we end at the previous month.
  function lastFullMonth(now) {
    now = now || new Date();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    if (now.getDate() >= lastDay) return [now.getFullYear(), now.getMonth() + 1];
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return [prev.getFullYear(), prev.getMonth() + 1];
  }

  function monthList(endYear, endMonth, n) {
    const out = [];
    let y = endYear;
    let m = endMonth;
    for (let i = 0; i < n; i++) {
      out.push([y, m]);
      m -= 1;
      if (m === 0) {
        y -= 1;
        m = 12;
      }
    }
    return out.reverse();
  }

  const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function payslipMonth(year, month, monthlyGross, allowance, grossByPeriod) {
    const period = (((month - 4) % 12) + 12) % 12 + 1; // period 1 = April
    // Optional per-period gross history (index 0 = April) for mid-year pay
    // changes; without it the salary is uniform across the tax year.
    const grosses = grossByPeriod || Array(period).fill(monthlyGross);
    const grossMonth = grosses[period - 1];
    const cumGross = round2(grosses.reduce((s, g) => s + g, 0));
    const prevCumGross = round2(cumGross - grossMonth);
    const cumTax = round2(cumulativeTax(cumGross, period, allowance));
    const prevTax = period > 1 ? round2(cumulativeTax(prevCumGross, period - 1, allowance)) : 0;
    const tax = round2(cumTax - prevTax);
    const ni = monthlyNI(grossMonth);
    const lastDay = new Date(year, month, 0).getDate();
    const dd = String(lastDay).padStart(2, "0");
    const mm = String(month).padStart(2, "0");
    return {
      date: `${dd}/${mm}/${year}`,
      period: String(period),
      grossMonth,
      grossYear: cumGross,
      totalMonth: grossMonth,
      taxMonth: tax,
      taxYear: cumTax,
      niMonth: ni,
      niYear: round2(grosses.reduce((s, g) => s + monthlyNI(g), 0)),
      taxableToDate: cumGross,
      netPay: round2(grossMonth - tax - ni),
      label: `${MONTHS_SHORT[month - 1]} ${year}`,
    };
  }

  // Gross history for the tax year up to (year, month), index 0 = April, with
  // an optional mid-year pay rise: payRise = { year, month, salaryKBefore }
  // pays salaryKBefore before the rise month and salaryK from it onwards, so
  // payslip YTD/tax stay consistent across the salary change.
  function taxYearGrosses(year, month, salaryK, payRise) {
    const period = (((month - 4) % 12) + 12) % 12 + 1;
    const startY = month >= 4 ? year : year - 1;
    const grossAfter = round2((salaryK * 1000) / 12);
    const grossBefore = payRise ? round2((payRise.salaryKBefore * 1000) / 12) : grossAfter;
    const out = [];
    for (let p = 1; p <= period; p++) {
      const m = p <= 9 ? p + 3 : p - 9;
      const y = p <= 9 ? startY : startY + 1;
      const after = !payRise || y > payRise.year || (y === payRise.year && m >= payRise.month);
      out.push(after ? grossAfter : grossBefore);
    }
    return out;
  }

  function payslipMonthPay(year, month, salaryK, allowance, payRise) {
    const sched = taxYearGrosses(year, month, salaryK, payRise);
    return payslipMonth(year, month, sched[sched.length - 1], allowance, sched);
  }

  async function generatePayslips({ personId, salaryK, companyId, months, endYear, endMonth, payRise }) {
    const person = PEOPLE.find((p) => p.id === personId);
    if (!person) throw new Error(`unknown person: ${personId}`);
    const company = COMPANIES.find((c) => c.id === companyId) || COMPANIES[0];
    const n = months || 3;
    if (!endYear || !endMonth) {
      [endYear, endMonth] = lastFullMonth();
    }
    const monthlyGross = round2((salaryK * 1000) / 12);
    const allowance = 0; // tax code 0T
    const monthsList = monthList(endYear, endMonth, n);
    const rows = monthsList.map(([y, m]) =>
      payRise ? payslipMonthPay(y, m, salaryK, allowance, payRise) : payslipMonth(y, m, monthlyGross, allowance));

    // One PDF per month: Francisco submits them as separate documents.
    // Embed Times New Roman (Times-metric): unembedded base-14 fonts get
    // substituted by each viewer with different metrics, which breaks the
    // fixed x-positions and right-alignment and causes text-on-text overlaps.
    const [romanBytes, boldBytes] = await Promise.all([
      loadFontBytes("TimesNewRomanPSMT.ttf"),
      loadFontBytes("TimesNewRomanPS-BoldMT.ttf"),
    ]);
    const rgb = PDFLib.rgb;

    const drawRight = (page, text, rightEdge, yTop, font, size = SIZE, color = BLACK) => {
      const w = font.widthOfTextAtSize(text, size);
      page.drawText(text, { x: rightEdge - w, y: PAGE_H - yTop, font, size, color: rgb(...color) });
    };

    const files = [];
    for (let i = 0; i < rows.length; i++) {
      const figures = rows[i];
      const [figY, figM] = monthsList[i];
      const doc = await PDFLib.PDFDocument.create({ updateMetadata: false });
      doc.registerFontkit(fontkit);
      const roman = await doc.embedFont(romanBytes, { subset: true });
      const bold = await doc.embedFont(boldBytes, { subset: true });
      const page = doc.addPage([PAGE_W, PAGE_H]);
      for (const op of TEMPLATE_OPS) {
        if (op.op === "rect") {
          const [x0, y0, x1, y1] = op.rect;
          page.drawRectangle({
            x: x0,
            y: PAGE_H - y1,
            width: x1 - x0,
            height: y1 - y0,
            color: rgb(...op.color),
          });
        } else if (op.op === "line") {
          page.drawLine({
            start: { x: op.from[0], y: PAGE_H - op.from[1] },
            end: { x: op.to[0], y: PAGE_H - op.to[1] },
            thickness: op.width,
            color: rgb(...op.color),
          });
        }
      }
      for (const [text, isBold, x, yTop, size, color] of STATIC_TEXTS) {
        page.drawText(text, {
          x,
          y: PAGE_H - yTop,
          font: isBold ? bold : roman,
          size,
          color: rgb(...color),
        });
      }
      page.drawText(`©${new Date().getFullYear()}`, {
        x: 82.0, y: PAGE_H - 357.0, font: roman, size: 5.71, color: rgb(...BLACK),
      });
      // Right-aligned to their original right edge so they clear the column line at x=408.3
      drawRight(page, "TOTAL >>>", 407.2, 186.1, bold, 7.43, NAVY);
      drawRight(page, "NET PAY>>>", 407.2, 338.63, bold, 7.43, NAVY);
      page.drawText(`${person.empNo} ${person.payslipName}`, {
        x: 20.0, y: PAGE_H - 23.0, font: bold, size: SIZE, color: rgb(...BLACK),
      });
      drawRight(page, company.payslipName, 575.1, 25.0, bold);
      page.drawText(company.payeRef, { x: 164.6, y: PAGE_H - 339.0, font: roman, size: SIZE, color: rgb(...BLACK) });
      drawRight(page, figures.period, 570.6, 36.0, roman);
      page.drawText(figures.date, { x: 429.0, y: PAGE_H - 37.0, font: roman, size: SIZE, color: rgb(...BLACK) });
      page.drawText(` ${person.ni}`, { x: 86.0, y: PAGE_H - 36.0, font: roman, size: SIZE, color: rgb(...BLACK) });
      drawRight(page, fmt(figures.grossMonth), 483.6, 75.0, roman);
      drawRight(page, fmt(figures.grossYear), 572.6, 75.0, roman);
      drawRight(page, fmt(figures.totalMonth), 481.6, 186.0, roman);
      drawRight(page, fmt(figures.taxMonth), 483.0, 209.0, roman);
      drawRight(page, fmt(figures.taxYear), 573.6, 208.0, roman);
      drawRight(page, fmt(figures.niMonth), 482.1, 218.0, roman);
      drawRight(page, fmt(figures.niYear), 573.0, 217.0, roman);
      drawRight(page, fmt(figures.taxableToDate), 150.2, 317.0, roman);
      drawRight(page, fmt(figures.netPay), 482.0, 339.0, roman);

      // Match the original payslip's Info dict: producer string only, no
      // CreationDate, ModDate = this slip's pay date at midday local time.
      doc.setProducer("3.0.31 (5.1.17) ");
      doc.getInfoDict().delete(PDFLib.PDFName.of("CreationDate"));
      setInfoDate(doc, "ModDate", pdfDate(new Date(figY, figM, 0, 12, 0, 0)));
      addTrailerId(doc);
      const bytes = await doc.save({ updateMetadata: false, useObjectStreams: false });
      patchHeaderVersion(bytes, "5");
      files.push({ filename: `payslip ${figures.label} - ${person.payslipName}.pdf`, bytes });
    }

    const start = monthsList[0];
    const end = monthsList[monthsList.length - 1];
    const label = `${MONTHS_SHORT[start[1] - 1]} ${start[0]}-${MONTHS_SHORT[end[1] - 1]} ${end[0]}`;
    return { files, rows, zipName: `payslips ${label} - ${person.payslipName}.zip` };
  }

  // --- Info-dict helpers so outputs carry the original tools' fingerprints ---
  // pdf-lib would otherwise stamp Producer "pdf-lib (...)" and ModDate=now,
  // and writes a %PDF-1.7 header on every save.
  function setInfoDate(doc, key, pdfDateStr) {
    doc.getInfoDict().set(PDFLib.PDFName.of(key), PDFLib.PDFString.of(pdfDateStr));
  }

  // PDF date string like the original toolchains write: local time, "+01'00'" style.
  function pdfDate(d, utc) {
    const pad = (n) => String(n).padStart(2, "0");
    if (utc) {
      return `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
        `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}+00'00'`;
    }
    const off = -d.getTimezoneOffset();
    const sign = off < 0 ? "-" : "+";
    return `D:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
      `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}` +
      `${sign}${pad(Math.floor(Math.abs(off) / 60))}'${pad(Math.abs(off) % 60)}'`;
  }

  // In-place "%PDF-1.7" -> "%PDF-1.x" (same length). Only safe because the
  // saved body uses no post-1.4 features (object streams disabled by caller).
  function patchHeaderVersion(bytes, minor) {
    bytes[7] = minor.charCodeAt(0);
  }

  // Random /ID pair, as most real-world producers write one.
  function addTrailerId(doc) {
    const hex = () =>
      [...crypto.getRandomValues(new Uint8Array(16))]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
    const arr = PDFLib.PDFArray.withContext(doc.context);
    arr.push(PDFLib.PDFHexString.of(hex()));
    arr.push(PDFLib.PDFHexString.of(hex()));
    doc.context.trailerInfo.ID = arr;
  }

  return {
    PEOPLE, COMPANIES, generatePayslips, payslipMonth, payslipMonthPay, taxYearGrosses,
    monthList, lastFullMonth,
    fmt, cumulativeTax, monthlyNI, round2, setInfoDate, pdfDate, patchHeaderVersion, addTrailerId,
  };
});
