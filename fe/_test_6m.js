/* Test 6-month lookback for payslips + both statements. */
const fs = require("fs");
const PDFLib = require("./pdf-lib.min.js");
const fontkit = require("./fontkit.umd.min.js");
globalThis.PDFLib = PDFLib;
globalThis.fontkit = fontkit;
const PayslipGen = require("./generator.js");
const StatementGen = require("./statement.js");
const EurStatementGen = require("./eur-statement.js");

(async () => {
  const params = { personId: "francisco", salaryK: 135, companyId: "nhd", months: 6 };

  const p = await PayslipGen.generatePayslips(params);
  console.log("payslips:", p.zipName, p.files.length, "files");
  if (p.files.length !== 6) throw new Error("payslip file count");

  const gbp = await StatementGen.generateStatement(params);
  console.log("gbp:", gbp.filename, gbp.rows.length, "rows");
  fs.writeFileSync("_6m_gbp.pdf", gbp.bytes);

  const eur = await EurStatementGen.generateEurStatement(params);
  console.log("eur:", eur.filename, eur.rows.length, "rows");
  fs.writeFileSync("_6m_eur.pdf", eur.bytes);

  // cross-checks
  if (gbp.rows.length !== 6 || eur.rows.length !== 6) throw new Error("row count");
  for (let i = 0; i < 6; i++) {
    if (gbp.rows[i].eur !== eur.rows[i].eur) throw new Error("eur mismatch " + i);
  }
  console.log("first month:", gbp.rows[0].dateStr, "last:", gbp.rows[5].dateStr);
  console.log("6m tests OK");
})().catch((e) => { console.error(e); process.exit(1); });
