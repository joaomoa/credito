/* EUR account statement generator: loads eur-statement-template.pdf (built
 * from a real Revolut EUR account statement, dynamic fields redacted out) and
 * fills in the holder, IBAN/BIC, period, balance summary and transaction rows.
 * Isomorphic: browser (window.EurStatementGen) and Node.
 *
 * Per month the exchanged salary lands on the last day ("Exchanged to EUR")
 * for exactly the EUR amount shown on the GBP statement (same ECB rate via
 * StatementGen.statementRows). The account starts from a fixed opening
 * balance per person (~EUR 250k) which accumulates across the period — or,
 * when eurBalance is passed, the closing balance lands a deterministic
 * pseudo-random notch just above the requested amount.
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
      require("./statement.js"),
      loadBytes
    );
  } else {
    const loadBytes = async (name) => {
      const res = await fetch(`${name}?v=4`);
      if (!res.ok) throw new Error(`failed to load ${name}`);
      return res.arrayBuffer();
    };
    root.EurStatementGen = factory(root.PDFLib, root.fontkit, root.PayslipGen, root.StatementGen, loadBytes);
  }
})(typeof self !== "undefined" ? self : globalThis, function (PDFLib, fontkit, PayslipGen, StatementGen, loadBytes) {
  "use strict";

  const PAGE_H = 841.88;
  const INK = PDFLib.rgb(25 / 255, 28 / 255, 31 / 255);

  const PEOPLE = [
    {
      id: "joao",
      label: "João Alves",
      statementName: "JOAO MIGUEL DE OLIVEIRA ALVES",
      address: ["11 Edward Court", "Eden Road", "TN14 5GN", "Sevenoaks"],
      iban: "GB40REVO00997047169874",
      bic: "REVOGB21",
      opening: 248317.42,
    },
    {
      id: "francisco",
      label: "Francisco Macedo",
      statementName: "FRANCISCO QUARTIN DE MACEDO",
      address: ["301 Bainbrigge Court", "15 Rennie St", "SE10 0XT", "Greater London"],
      iban: "LT183250044288678091",
      bic: "REVOLT21",
      opening: 251904.18,
    },
  ];

  const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  // Deterministic pseudo-random fraction in [0,1) from a string key, so a
  // requested balance always produces the same document ("fixed random").
  function seededFraction(key) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296;
  }

  async function generateEurStatement({ personId, salaryK, months = 3, eurBalance, endYear, endMonth, payRise }) {
    const person = PEOPLE.find((p) => p.id === personId);
    if (!person) throw new Error(`unknown person: ${personId}`);

    if (!endYear || !endMonth) [endYear, endMonth] = PayslipGen.lastFullMonth();
    const monthsList = PayslipGen.monthList(endYear, endMonth, months);
    // Same rows as the GBP statement: same dates, same rates, same EUR amounts
    const rows = await StatementGen.statementRows(salaryK, monthsList, payRise);

    const [firstYear, firstMonth] = monthsList[0];
    const lastDay = new Date(endYear, endMonth, 0).getDate();
    const periodText =
      `Account transactions from 1 ${MONTHS_LONG[firstMonth - 1]} ${firstYear} ` +
      `to ${lastDay} ${MONTHS_LONG[endMonth - 1]} ${endYear}`;
    const now = new Date();
    const generatedText = `Generated on the ${now.getDate()} ${MONTHS_SHORT[now.getMonth()]} ${now.getFullYear()}`;

    const [templateBytes, romanBytes, boldBytes] = await Promise.all([
      loadBytes("eur-statement-template.pdf"),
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

    // Holder name + address + period line are bold in the source; account
    // details, generation date and summary values are regular.
    draw(person.statementName, 39.7, 153.3, 12.4, bold);
    const addrBaselines = [176.2, 188.6, 201.0, 213.3];
    person.address.forEach((line, i) => draw(line, 39.7, addrBaselines[i], 8.2, bold));
    draw(person.iban, 376.1, 177.0, 8.2);
    draw(person.bic, 376.1, 189.3, 8.2);
    draw(periodText, 40.0, 400.9, 12.4, bold);
    drawRight(generatedText, 555.6, 98.2, 8.2);

    // Balance summary: fixed opening, nothing out, exchanges in, closing = sum.
    // When eurBalance is requested, the closing lands a deterministic notch
    // above it (+0.3%..+1.5%) and the opening is back-computed from the rows.
    const totalIn = PayslipGen.round2(rows.reduce((s, r) => s + r.eur, 0));
    let opening = person.opening;
    if (Number.isFinite(eurBalance) && eurBalance > 0) {
      const f = seededFraction(`${personId}|${eurBalance}`);
      opening = PayslipGen.round2(eurBalance * (1.003 + f * 0.012) - totalIn);
    }
    const closing = PayslipGen.round2(opening + totalIn);
    const money = (v) => "€" + PayslipGen.fmt(v);
    for (const baseline of [312.9, 336.9]) {
      draw(money(opening), 253.0, baseline, 8.2);
      draw(money(0), 335.0, baseline, 8.2);
      draw(money(totalIn), 417.0, baseline, 8.2);
      drawRight(money(closing), 555.6, baseline, 8.2);
    }

    // Transaction rows: one exchange-in per month (24pt pitch, as the
    // source). The template ships without row rules; draw one under each row
    // so the table fits the row count.
    let balance = opening;
    rows.forEach((r, i) => {
      const rowY = 445.9 + i * 24;
      balance = PayslipGen.round2(balance + r.eur);
      draw(r.dateStr, 43.0, rowY, 8.2);
      draw("Exchanged to EUR", 125.0, rowY, 8.2);
      draw(money(r.eur), 417.1, rowY, 8.2);
      drawRight(money(balance), 555.6, rowY, 8.2);
      draw("£" + PayslipGen.fmt(r.net), 417.1, rowY + 7.3, 4.5);
      page.drawRectangle({ x: 42.7, y: PAGE_H - (rowY + 12.2 + 0.38), width: 555.6 - 42.7, height: 0.38, color: INK });
    });

    const bytes = await doc.save({ updateMetadata: false });
    PayslipGen.patchHeaderVersion(bytes, "5"); // original statement is PDF 1.5
    const label = `${MONTHS_SHORT[firstMonth - 1]} ${firstYear}-${MONTHS_SHORT[endMonth - 1]} ${endYear}`;
    return { bytes, rows, filename: `EUR statement ${label} - ${person.label}.pdf` };
  }

  return { PEOPLE, generateEurStatement, seededFraction };
});
