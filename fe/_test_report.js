const fs = require("fs");
const PDFLib = require("./pdf-lib.min.js");
const fontkit = require("./fontkit.umd.min.js");
globalThis.PDFLib = PDFLib;
globalThis.fontkit = fontkit;
const slots = require("./experian_slots.js");
globalThis.EXPERIAN_SLOTS = slots.EXPERIAN_SLOTS;
globalThis.EXPERIAN_ART = slots.EXPERIAN_ART;
const ReportGen = require("./report.js");

(async () => {
  for (const id of ["joao", "francisco"]) {
    const bytes = await ReportGen.generateReport(id);
    fs.writeFileSync(`_report_${id}.pdf`, bytes);
    console.log(id, bytes.length, "bytes");
  }
})().catch((e) => { console.error(e); process.exit(1); });
