const fs = require("fs");
const PDFLib = require("./pdf-lib.min.js");
const fontkit = require("./fontkit.umd.min.js");
globalThis.PDFLib = PDFLib;
globalThis.fontkit = fontkit;
const PayslipGen = require("./generator.js");
const P60Gen = require("./p60.js");
const StatementGen = require("./statement.js");
const ContractGen = require("./contract.js");
const slots = require("./experian_slots.js");
globalThis.EXPERIAN_SLOTS = slots.EXPERIAN_SLOTS;
globalThis.EXPERIAN_ART = slots.EXPERIAN_ART;
const ReportGen = require("./report.js");

(async () => {
  const params = { personId: "francisco", salaryK: 135, companyId: "nhd" };

  const payslips = await PayslipGen.generatePayslips({ ...params, months: 3 });
  for (const f of payslips.files) fs.writeFileSync("_out_" + f.filename, f.bytes);
  console.log("payslips", payslips.files.length, "files ->", payslips.zipName);

  const p60 = await P60Gen.generateP60(params);
  fs.writeFileSync("_out_p60.pdf", p60.bytes);
  console.log("p60", p60.bytes.length);

  const stmt = await StatementGen.generateStatement(params);
  fs.writeFileSync("_out_statement.pdf", stmt.bytes);
  console.log("statement", stmt.bytes.length);

  const contract = await ContractGen.generateContract(params);
  fs.writeFileSync("_out_contract.pdf", contract.bytes);
  console.log("contract", contract.bytes.length, contract.pages, "pages");

  const report = await ReportGen.generateReport("francisco");
  fs.writeFileSync("_out_report.pdf", report);
  console.log("report", report.length);
})().catch((e) => { console.error(e); process.exit(1); });
