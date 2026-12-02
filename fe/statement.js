/* Bank statement generator: loads statement-template.pdf (the original Revolut
 * GBP statement, page 1 only, dynamic fields redacted out) and fills in the
 * holder, period, balance summary and transaction rows. Isomorphic: browser
 * (window.StatementGen) and Node.
 *
 * Per month: net salary lands on the last day ("Payment from <company>",
 * Reference: Salary), then the full amount is exchanged to EUR the same day
 * at that day's ECB rate (Frankfurter). Opening/closing balance: £0.00.
 *
 * Coordinates are MuPDF-style (origin top-left, y down), converted to pdf-lib's
 * bottom-left origin when drawing.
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
    root.StatementGen = factory(root.PDFLib, root.fontkit, root.PayslipGen, loadBytes);
  }
})(typeof self !== "undefined" ? self : globalThis, function (PDFLib, fontkit, PayslipGen, loadBytes) {
  "use strict";

  const PAGE_H = 841.88;
  const INK = PDFLib.rgb(25 / 255, 28 / 255, 31 / 255);

  const PEOPLE = [
    {
      id: "joao",
      label: "João Alves",
      statementName: "JOAO MIGUEL DE OLIVEIRA ALVES",
      address: ["11 Edward Court", "Eden Road", "TN14 5GN", "Dunton Green"],
    },
    {
      id: "francisco",
      label: "Francisco Macedo",
      statementName: "FRANCISCO QUARTIN DE MACEDO",
      address: ["301 Bainbrigge Court", "15 Rennie St", "SE10 0XT", "Greater London"],
    },
  ];

  const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  // GBP->EUR rate on the given date (ECB reference via Frankfurter). Weekend /
  // holiday dates fall back to the most recent prior business day.
  async function gbpToEur(isoDate) {
    const d = new Date(isoDate + "T12:00:00Z");
    for (let i = 0; i < 7; i++) {
      const iso = d.toISOString().slice(0, 10);
      try {
        const res = await fetch(`https://api.frankfurter.dev/v1/${iso}?base=GBP&symbols=EUR`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.rates && typeof data.rates.EUR === "number") return data.rates.EUR;
        }
      } catch (e) {
        // try the previous day
      }
      d.setUTCDate(d.getUTCDate() - 1);
    }
    throw new Error("could not fetch GBP/EUR rate around " + isoDate);
  }

  async function statementRows(salaryK, monthsList, payRise) {
    const monthlyGross = PayslipGen.round2((salaryK * 1000) / 12);
    const rows = [];
    for (const [y, m] of monthsList) {
      const lastDay = new Date(y, m, 0).getDate();
      const iso = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      const net = payRise
        ? PayslipGen.payslipMonthPay(y, m, salaryK, 0, payRise).netPay
        : PayslipGen.payslipMonth(y, m, monthlyGross, 0).netPay;
      const rate = await gbpToEur(iso);
      rows.push({
        dateStr: `${lastDay} ${MONTHS_SHORT[m - 1]} ${y}`,
        net,
        eur: PayslipGen.round2(net * rate),
        rate,
      });
    }
    return rows;
  }

  async function generateStatement({ personId, salaryK, companyId, months = 3, endYear, endMonth, payRise }) {
    const person = PEOPLE.find((p) => p.id === personId);
    if (!person) throw new Error(`unknown person: ${personId}`);
    const company = PayslipGen.COMPANIES.find((c) => c.id === companyId) || PayslipGen.COMPANIES[0];

    if (!endYear || !endMonth) [endYear, endMonth] = PayslipGen.lastFullMonth();
    const monthsList = PayslipGen.monthList(endYear, endMonth, months);
    const rows = await statementRows(salaryK, monthsList, payRise);

    const [firstYear, firstMonth] = monthsList[0];
    const endDate = new Date(endYear, endMonth, 1); // 1st of the month after the last full month
    const periodText =
      `Account transactions from 1 ${MONTHS_LONG[firstMonth - 1]} ${firstYear} ` +
      `to 1 ${MONTHS_LONG[endDate.getMonth()]} ${endDate.getFullYear()}`;
    const now = new Date();
    const generatedText = `Generated on the ${now.getDate()} ${MONTHS_SHORT[now.getMonth()]} ${now.getFullYear()}`;

    const [templateBytes, romanBytes, boldBytes] = await Promise.all([
      loadBytes("statement-template.pdf"),
      loadBytes("Roboto-Regular.ttf"),
      loadBytes("Roboto-Bold.ttf"),
    ]);
    // updateMetadata off: keep the original producer string; ModDate is set
    // to generation time below, matching a freshly downloaded statement.
    const doc = await PDFLib.PDFDocument.load(templateBytes, { updateMetadata: false });
    doc.registerFontkit(fontkit);
    const roman = await doc.embedFont(romanBytes, { subset: true });
    const bold = await doc.embedFont(boldBytes, { subset: true });
    PayslipGen.setInfoDate(doc, "ModDate", PayslipGen.pdfDate(new Date()));

    const page = doc.getPages()[0];
    const y = (baselineFromTop) => PAGE_H - baselineFromTop;
    const draw = (text, x, baseline, size, font) => {
      page.drawText(text, { x, y: y(baseline), font: font || roman, size, color: INK });
    };
    const drawRight = (text, rightEdge, baseline, size, font) => {
      const f = font || roman;
      draw(text, rightEdge - f.widthOfTextAtSize(text, size), baseline, size, f);
    };

    // Holder name + address, period, generation date, page count
    draw(person.statementName, 40.0, 151.9, 12.4, bold);
    const addrBaselines = [175.9, 187.9, 200.9, 212.9];
    person.address.forEach((line, i) => draw(line, 40.0, addrBaselines[i], 8.2, bold));
    draw(periodText, 40.0, 418.9, 12.4, bold);
    drawRight(generatedText, 555.6, 97.9, 8.2);

    // Balance summary: opening 0, in = out = total salary, closing 0
    const totalIn = PayslipGen.round2(rows.reduce((s, r) => s + r.net, 0));
    const money = (v) => "£" + PayslipGen.fmt(v);
    for (const baseline of [330.9, 354.9]) {
      draw(money(0), 253.0, baseline, 8.2);
      draw(money(totalIn), 335.0, baseline, 8.2);
      draw(money(totalIn), 417.0, baseline, 8.2);
      drawRight(money(0), 555.6, baseline, 8.2);
    }

    // Transaction rules: the template ships without any, so draw them to fit
    // the row count. Header rule, then one under each row.
    const drawRule = (yTop, height) => {
      page.drawRectangle({ x: 42.7, y: PAGE_H - (yTop + height), width: 555.6 - 42.7, height, color: INK });
    };
    drawRule(452.6, 0.75);

    // Transaction rows: salary in on the last day, exchanged to EUR same day.
    // 3 months keeps the original roomy pitch; 6 months uses a compact pitch
    // so all twelve rows fit above the footer.
    const compact = rows.length > 3;
    rows.forEach((r, i) => {
      const salaryY = compact ? 463.9 + i * 46.5 : 463.9 + i * 53;
      const fxY = compact ? salaryY + 26 : salaryY + 30;
      draw(r.dateStr, 43.0, salaryY, 8.2);
      draw(`Payment from ${company.payerName}`, 125.0, salaryY, 8.2);
      draw(money(r.net), 417.0, salaryY, 8.2);
      drawRight(money(r.net), 555.6, salaryY, 8.2);
      draw("Reference: Salary", 125.0, salaryY + 9.0, 4.5);
      draw(`From: ${company.payerName}, ${company.payerAccount}`, 125.0, salaryY + 14.0, 4.5);
      drawRule(salaryY + 18.5, 0.38);

      draw(r.dateStr, 43.0, fxY, 8.2);
      draw("Exchanged to EUR", 125.0, fxY, 8.2);
      draw(money(r.net), 335.0, fxY, 8.2);
      drawRight(money(0), 555.6, fxY, 8.2);
      draw("€" + PayslipGen.fmt(r.eur), 335.0, fxY + 8.5, 4.5);
      drawRule(fxY + 12.5, 0.38);
    });

    const bytes = await doc.save({ updateMetadata: false });
    PayslipGen.patchHeaderVersion(bytes, "5"); // original statement is PDF 1.5
    const label = `${MONTHS_SHORT[firstMonth - 1]} ${firstYear}-${MONTHS_SHORT[endMonth - 1]} ${endYear}`;
    return { bytes, rows, filename: `GBP statement ${label} - ${person.label}.pdf` };
  }

  return { PEOPLE, generateStatement, statementRows, gbpToEur };
});
