/* Test EUR statement generation for both people + cross-check vs GBP rows. */
const fs = require("fs");
const PDFLib = require("./pdf-lib.min.js");
const fontkit = require("./fontkit.umd.min.js");
globalThis.PDFLib = PDFLib;
globalThis.fontkit = fontkit;
const PayslipGen = require("./generator.js");
const StatementGen = require("./statement.js");
const EurStatementGen = require("./eur-statement.js");

(async () => {
  for (const personId of ["joao", "francisco"]) {
    const eur = await EurStatementGen.generateEurStatement({ personId, salaryK: 135, companyId: "nhd" });
    const gbp = await StatementGen.generateStatement({ personId, salaryK: 135, companyId: "nhd" });
    // cross-document consistency: EUR money-in == GBP exchanged amounts
    for (let i = 0; i < 3; i++) {
      if (eur.rows[i].eur !== gbp.rows[i].eur)
        throw new Error(`mismatch month ${i}: EUR stmt ${eur.rows[i].eur} vs GBP stmt ${gbp.rows[i].eur}`);
      if (eur.rows[i].dateStr !== gbp.rows[i].dateStr)
        throw new Error(`date mismatch month ${i}`);
    }
    fs.writeFileSync(`_eur_${personId}.pdf`, eur.bytes);
    console.log(personId, eur.filename, eur.bytes.length, "bytes; rows:",
      eur.rows.map((r) => `${r.dateStr} €${r.eur} @${r.rate}`).join(" | "));
  }
  console.log("EUR statement tests OK");
})().catch((e) => { console.error(e); process.exit(1); });
