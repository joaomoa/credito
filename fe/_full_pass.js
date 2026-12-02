/* Full cross-document consistency pass. Generates all 5 documents for both
 * people (plus a Light Technology set) and writes a manifest of strings the
 * PDFs must / must not contain; _full_pass.py validates the extracted text. */
const fs = require("fs");
const PDFLib = require("./pdf-lib.min.js");
const fontkit = require("./fontkit.umd.min.js");
globalThis.PDFLib = PDFLib;
globalThis.fontkit = fontkit;
const PayslipGen = require("./generator.js");
const P60Gen = require("./p60.js");
const StatementGen = require("./statement.js");
const EurStatementGen = require("./eur-statement.js");
const ContractGen = require("./contract.js");
const LetterGen = require("./letter.js");
const slots = require("./experian_slots.js");
globalThis.EXPERIAN_SLOTS = slots.EXPERIAN_SLOTS;
globalThis.EXPERIAN_ART = slots.EXPERIAN_ART;
const ReportGen = require("./report.js");

// Pin "now" to 31 Aug 2026 so the suite is reproducible regardless of the
// calendar (lastFullMonth() rolls over on the last day of each month).
const FIXED_NOW = new Date(2026, 7, 31);
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [FIXED_NOW])); }
  static now() { return FIXED_NOW.getTime(); }
};

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error("FAIL:", msg); }
  else console.log("ok:", msg);
}

(async () => {
  const K = 135;
  const grossM = PayslipGen.round2((K * 1000) / 12);

  // --- calendar logic ---
  const [ey, em] = PayslipGen.lastFullMonth();
  assert(ey === 2026 && em === 8, `lastFullMonth on 31 Aug 2026 -> 2026-08 (got ${ey}-${em})`);
  const months = PayslipGen.monthList(ey, em, 3);
  assert(JSON.stringify(months) === JSON.stringify([[2026, 6], [2026, 7], [2026, 8]]), "months Jun-Aug 2026");

  // --- payslip math (hard HMRC 2026/27 expectations at 135k) ---
  const rows = months.map(([y, m]) => PayslipGen.payslipMonth(y, m, grossM, 0));
  for (const r of rows) {
    assert(r.grossMonth === 11250, `gross 11250 (${r.grossMonth})`);
    assert(r.taxMonth === 3912.75, `tax 3912.75 (${r.taxMonth})`);
    assert(r.niMonth === 392.5, `ni 392.50 (${r.niMonth})`);
    assert(r.netPay === 6944.75, `net 6944.75 (${r.netPay})`);
  }
  const aug = rows[2];
  assert(aug.grossYear === 56250, `Aug gross YTD 56250 (${aug.grossYear})`);
  assert(aug.taxYear === 19563.75, `Aug tax YTD 19563.75 (${aug.taxYear})`);
  assert(aug.niYear === 1962.5, `Aug NI YTD 1962.50 (${aug.niYear})`);

  // --- P60 math equals 12 x payslip month ---
  const fig = P60Gen.p60Figures(K);
  assert(fig.gross === 135000, `P60 gross (${fig.gross})`);
  assert(fig.tax === PayslipGen.round2(12 * 3912.75), `P60 tax = 12x monthly (${fig.tax})`);
  assert(fig.ni === PayslipGen.round2(12 * 392.5), `P60 NI = 12x monthly (${fig.ni})`);
  assert(fig.lel === 6500 && fig.lelToPt === 6070 && fig.ptToUel === 37700, "P60 NIC earnings columns");

  // --- previous-year P60 (2024/25): full year too (started 1 Feb 2024),
  //     same pay/tax/NI, but the 2024/25 LEL of £6,396 in the NIC table ---
  const figPrev = P60Gen.p60Figures(K, 2025);
  assert(figPrev.gross === 135000 && figPrev.tax === fig.tax && figPrev.ni === fig.ni,
    `prev-year P60 full-year figures (${figPrev.gross}/${figPrev.tax}/${figPrev.ni})`);
  assert(figPrev.lel === 6396 && figPrev.lelToPt === 6174 && figPrev.ptToUel === 37700,
    `prev-year P60 NIC columns 6396/6174/37700 (${figPrev.lel}/${figPrev.lelToPt}/${figPrev.ptToUel})`);

  const manifest = [];
  async function emit(name, bytes, must, mustNot) {
    fs.writeFileSync(`_fp_${name}.pdf`, bytes);
    manifest.push({ file: `_fp_${name}.pdf`, must, mustNot });
  }

  for (const personId of ["joao", "francisco"]) {
    const params = { personId, salaryK: K, companyId: "nhd" };
    const F = personId === "francisco";
    const mine = F
      ? ["FRANCISCO", "MACEDO", "SZ414090C", "Bainbrigge", "SE10 0XT"]
      : ["JOAO", "ALVES", "SZ168699D", "Edward Court", "TN14 5GN"];
    const other = F
      ? ["JOAO", "ALVES", "SZ168699D", "Edward Court", "TN14 5GN", "04/04/1989", "SOFIA", "FARADAY"]
      : ["FRANCISCO", "MACEDO", "SZ414090C", "Bainbrigge", "SE10 0XT", "05/12/1990"];

    // payslips: one PDF per month
    const p = await PayslipGen.generatePayslips({ ...params, months: 3 });
    assert(p.files.length === 3, `3m payslips = 3 files (got ${p.files.length})`);
    for (let i = 0; i < 3; i++) {
      const r = rows[i];
      const mustPayslip = [...mine.slice(2, 3), "New Horizon Digital", "120/HA77695",
        PayslipGen.fmt(r.grossMonth), PayslipGen.fmt(r.netPay), r.date,
        PayslipGen.fmt(r.grossYear), PayslipGen.fmt(r.taxYear), PayslipGen.fmt(r.niYear)];
      const docI = await PDFLib.PDFDocument.load(p.files[i].bytes);
      assert(docI.getPageCount() === 1, `payslip ${r.label} = 1 page`);
      assert(p.files[i].filename.includes(r.label), `payslip filename has ${r.label}`);
      await emit(`payslip_${personId}_${r.label.replace(" ", "_")}`, p.files[i].bytes,
        mustPayslip, [...other, "Light Technology"]);
    }

    // p60
    const p60 = await P60Gen.generateP60(params);
    await emit(`p60_${personId}`, p60.bytes,
      [...mine.slice(2, 3), "135000.00", "46953.00", "4710.00", "6500", "6070", "37700",
        "New Horizon Digital", "120/HA77695", "249 Cranbrook Road", mine[3]],
      [...other, "Light Technology"]);

    // p60 previous year (2024/25): same pay/tax/NI, 2024/25 LEL, year 2025,
    // and an April 2025 issue date in the metadata
    const p60prev = await P60Gen.generateP60({ ...params, taxYearEnd: 2025 });
    assert(p60prev.taxYearEnd === 2025 && p60prev.filename.includes("2025"), "prev P60 year/filename");
    // updateMetadata:false — a plain load() stamps ModDate=now in memory
    const p60prevDoc = await PDFLib.PDFDocument.load(p60prev.bytes, { updateMetadata: false });
    const prevMod = String(p60prevDoc.getInfoDict().get(PDFLib.PDFName.of("ModDate")));
    assert(prevMod.includes("D:2025"), `prev P60 ModDate back-dated (${prevMod})`);
    await emit(`p60_prev_${personId}`, p60prev.bytes,
      [...mine.slice(2, 3), "2025", "135000.00", "46953.00", "4710.00", "6396", "6174", "37700",
        "New Horizon Digital", "120/HA77695", "249 Cranbrook Road", mine[3]],
      [...other, "Light Technology", "6500", "6070"]);

    // statement
    const st = await StatementGen.generateStatement(params);
    for (let i = 0; i < 3; i++) {
      assert(st.rows[i].net === rows[i].netPay, `statement net == payslip net month ${i}`);
      assert(st.rows[i].eur === PayslipGen.round2(st.rows[i].net * st.rows[i].rate), `EUR = net x rate month ${i}`);
      assert(st.rows[i].rate > 1.05 && st.rows[i].rate < 1.35, `sane ECB rate month ${i} (${st.rows[i].rate})`);
    }
    const totalIn = PayslipGen.round2(3 * 6944.75);
    await emit(`statement_${personId}`, st.bytes,
      [F ? "FRANCISCO QUARTIN DE MACEDO" : "JOAO MIGUEL DE OLIVEIRA ALVES", mine[3], "NEW HORIZON LIMITED",
        "£" + PayslipGen.fmt(6944.75), "£" + PayslipGen.fmt(totalIn), "30 Jun 2026", "31 Jul 2026", "31 Aug 2026"],
      [...other, "LIGHT TECHNOLOGY"]);

    // EUR statement: money in must equal the GBP statement's exchanged amounts
    const eur = await EurStatementGen.generateEurStatement(params);
    const eurPerson = EurStatementGen.PEOPLE.find((p) => p.id === personId);
    let bal = eurPerson.opening;
    for (let i = 0; i < 3; i++) {
      assert(eur.rows[i].eur === st.rows[i].eur, `EUR stmt in == GBP stmt exchanged month ${i}`);
      assert(eur.rows[i].dateStr === st.rows[i].dateStr, `EUR stmt date == GBP stmt date month ${i}`);
      bal = PayslipGen.round2(bal + eur.rows[i].eur);
    }
    await emit(`eur_statement_${personId}`, eur.bytes,
      ["EUR Statement", eurPerson.iban, eurPerson.bic, "Account (E-Money)",
        eurPerson.statementName, ...eurPerson.address,
        "Exchanged to EUR", "€" + PayslipGen.fmt(eurPerson.opening), "€" + PayslipGen.fmt(bal),
        "£" + PayslipGen.fmt(6944.75), "Account transactions from 1 June 2026 to 31 August 2026",
        "30 Jun 2026", "31 Jul 2026", "31 Aug 2026"],
      [...other, "GBP Statement", "Sort Code", "Account Number", "NASSETTE", "January",
        F ? "GB40REVO00997047169874" : "LT183250044288678091", F ? "REVOGB21" : "REVOLT21"]);

    // 6-month lookback variants (Mar-Aug 2026)
    const params6 = { ...params, months: 6 };
    const p6 = await PayslipGen.generatePayslips(params6);
    assert(p6.files.length === 6, `6m payslips = 6 files (got ${p6.files.length})`);
    assert(p6.zipName.includes("Mar 2026-Aug 2026"), "6m zip name has range");
    const mar = PayslipGen.payslipMonth(2026, 3, grossM, 0);
    await emit(`payslip6_${personId}_Mar_2026`, p6.files[0].bytes,
      [mar.date, PayslipGen.fmt(mar.netPay)], []);
    const st6 = await StatementGen.generateStatement(params6);
    const eur6 = await EurStatementGen.generateEurStatement(params6);
    assert(st6.rows.length === 6 && eur6.rows.length === 6, "6m row counts");
    let bal6 = eurPerson.opening;
    for (let i = 0; i < 6; i++) {
      assert(st6.rows[i].eur === eur6.rows[i].eur, `6m EUR stmt == GBP stmt month ${i}`);
      bal6 = PayslipGen.round2(bal6 + eur6.rows[i].eur);
    }
    await emit(`statement6_${personId}`, st6.bytes,
      ["£" + PayslipGen.fmt(41668.5), "31 Mar 2026", "1 March 2026 to 1 September 2026"], []);
    await emit(`eur_statement6_${personId}`, eur6.bytes,
      ["€" + PayslipGen.fmt(bal6), "31 Mar 2026", "1 March 2026 to 31 August 2026"], []);

    // contract
    const ct = await ContractGen.generateContract(params);
    await emit(`contract_${personId}`, ct.bytes,
      [F ? "FRANCISCO QUARTIN DE MACEDO" : "JOAO MIGUEL DE OLIVEIRA ALVES", "£135,000 per annum", "1 February 2024",
        F ? "General Partner" : "Software Engineer", "New Horizon Digital", mine[3]],
      [...other.map((s) => s === "04/04/1989" || s === "05/12/1990" ? "x-never-x" : s),
        F ? "Software Engineer" : "General Partner", "Light Technology"]);

    // employment letter: NHD (Dan Petrovic) and Transak (reference data)
    const letterN = await LetterGen.generateLetter({ ...params, companyId: "nhd" });
    const letterAgain = await LetterGen.generateLetter({ ...params, companyId: "nhd" });
    assert(letterAgain.envelopeId !== letterN.envelopeId, "envelope ids are truly random");
    assert(letterAgain.signatureId !== letterN.signatureId, "signature ids are truly random");
    assert(letterN.signatureId !== letterN.envelopeId.replace(/-/g, ""), "signature id independent of envelope id");
    await emit(`letter_${personId}_nhd`, letterN.bytes,
      [F ? "Francisco Quartin de Macedo" : "João Miguel de Oliveira Alves",
        F ? "SZ414090C" : "13601088", "New Horizon Digital", "13902784",
        F ? "as a General Partner" : "as a Senior Software Engineer", "since 1 February 2024",
        "Dan Petrovic, Director", "DocuSign Envelope ID:", "135 000 GBP yearly"],
      ["Sami Start", "11539646", "Transak",
        F ? "JOAO MIGUEL" : "FRANCISCO QUARTIN", F ? "13601088" : "SZ414090C"]);
    const letterL = await LetterGen.generateLetter({ ...params, companyId: "light" });
    await emit(`letter_${personId}_light`, letterL.bytes,
      [F ? "Francisco Quartin de Macedo" : "João Miguel de Oliveira Alves",
        F ? "as a General Partner" : "as a Senior Software Engineer", "since 1 February 2024",
        "Transak", "11539646", "Sami Start, CEO", "135 000 GBP yearly"],
      ["Dan Petrovic", "13902784", "New Horizon Digital",
        F ? "JOAO MIGUEL" : "FRANCISCO QUARTIN"]);

    // credit report
    const now = new Date();
    const today = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
    const rp = await ReportGen.generateReport(personId);
    await emit(`report_${personId}`, rp,
      F
        ? ["MR FRANCISCO MACEDO", "05/12/1990", "BAINBRIGGE COURT", "LONDON BOROUGH OF GREENWICH",
            "No data is present for this section of your report.", `Report Generated On: ${today}`]
        : ["MR JOAO ALVES", "04/04/1989", "SOFIA", "FARADAY LODGE", "SEVENOAKS DISTRICT COUNCIL",
            `Report Generated On: ${today}`],
      F
        ? ["JOAO", "ALVES", "SOFIA", "FARADAY", "EDWARD COURT", "SEVENOAKS", "NASH HOUSE", "04/04/1989", "27/05/2026"]
        : ["FRANCISCO", "MACEDO", "BAINBRIGGE", "05/12/1990", "RENNIE"]);
  }

  // --- second company drives every generator ---
  const light = { personId: "francisco", salaryK: K, companyId: "light" };
  const lp = await PayslipGen.generatePayslips({ ...light, months: 3 });
  await emit("payslip_light_Aug_2026", lp.files[2].bytes, ["Light Technology Limited", "951/EA20313"], ["New Horizon", "120/HA77695"]);
  const lp60 = await P60Gen.generateP60(light);
  await emit("p60_light", lp60.bytes, ["Light Technology Limited", "951/EA20313", "35 Shearing Street"], ["New Horizon", "120/HA77695", "Cranbrook"]);
  const lst = await StatementGen.generateStatement(light);
  await emit("statement_light", lst.bytes, ["LIGHT TECHNOLOGY LIMITED"], ["NEW HORIZON"]);
  // Light contract: same agreement as Transak but pre-rename branding
  // (Light Technology Limited, 11407635, 35 Shearing Street, from 1 Feb 2023)
  const lct = await ContractGen.generateContract(light);
  assert(lct.filename.includes("Light Technology Limited"), `light contract filename (${lct.filename})`);
  assert(Buffer.from(lct.bytes).toString("latin1").includes("D:20230128101500"),
    "light contract metadata back-dated to 2023");
  await emit("contract_light", lct.bytes,
    ["Employment Agreement", "Light Technology Limited", "11407635", "35 Shearing Street",
      "135,000 GBP per annum.", "Sami Start", "FRANCISCO QUARTIN DE MACEDO", "General Partner",
      "DocuSign Envelope ID:", "1st February 2023", "28/01/2023", "full-time employment", "SALARY AND EXPENSES"],
    ["Transak", "11539646", "Pancras", "1st February 2024", "1/28/", "such licenses",
      "Consultancy", "Consultant", "600 GBP", "New Horizon"]);

  // --- Transak: Light Technology Limited's new Companies House name.
  //     Name/number/address match the public register (Transak Limited,
  //     11539646, 7 Pancras Square); PAYE ref/account carry over. ---
  const tk = { personId: "francisco", salaryK: K, companyId: "transak" };
  const tp = await PayslipGen.generatePayslips({ ...tk, months: 3 });
  await emit("payslip_transak_Aug_2026", tp.files[2].bytes, ["Transak Limited", "951/EA20313"],
    ["Light Technology", "New Horizon", "120/HA77695"]);
  const tp60 = await P60Gen.generateP60(tk);
  await emit("p60_transak", tp60.bytes, ["Transak Limited", "951/EA20313", "7 Pancras Square"],
    ["Light Technology", "New Horizon", "120/HA77695", "Cranbrook", "Shearing"]);
  const tp60prev = await P60Gen.generateP60({ ...tk, taxYearEnd: 2025 });
  await emit("p60_prev_transak", tp60prev.bytes, ["Transak Limited", "951/EA20313", "6396"],
    ["Light Technology", "New Horizon", "6500", "Shearing"]);
  const tst = await StatementGen.generateStatement(tk);
  await emit("statement_transak", tst.bytes, ["TRANSAK LIMITED"], ["LIGHT TECHNOLOGY", "NEW HORIZON"]);
  // Transak contract: the real DocuSign agreement rebuilt as full-time employment
  const tct = await ContractGen.generateContract(tk);
  assert(/^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/.test(tct.envelopeId),
    `transak contract envelope id (${tct.envelopeId})`);
  await emit("contract_transak", tct.bytes,
    ["Employment Agreement", "Transak Limited", "11539646", "7 Pancras Square",
      "135,000 GBP per annum.", "Sami Start", "FRANCISCO QUARTIN DE MACEDO", "General Partner",
      "DocuSign Envelope ID:", "1st February 2024", "28/01/2024", "full-time employment", "SALARY AND EXPENSES"],
    ["Light Technology", "Consultancy", "Consultant", "600 GBP", "11407635", "Shearing", "1/28/",
      "such licenses", "New Horizon"]);
  const tlt = await LetterGen.generateLetter(tk);
  await emit("letter_transak", tlt.bytes, ["Transak", "11539646", "Sami Start"],
    ["Light Technology", "New Horizon", "Dan Petrovic", "11407635", "13902784"]);

  // EUR statement with a requested balance: the closing lands a deterministic
  // pseudo-random notch above it (+0.3%..+1.5%), opening back-computed.
  const eb = await EurStatementGen.generateEurStatement({ personId: "joao", salaryK: K, months: 3, eurBalance: 300000 });
  const ebIn = PayslipGen.round2(eb.rows.reduce((s, r) => s + r.eur, 0));
  const ebF = EurStatementGen.seededFraction("joao|300000");
  const ebClosing = PayslipGen.round2(300000 * (1.003 + ebF * 0.012));
  const ebOpening = PayslipGen.round2(ebClosing - ebIn);
  assert(ebClosing > 300000 && ebClosing <= PayslipGen.round2(300000 * 1.015),
    `EUR closing slightly above requested (${ebClosing})`);
  await emit("eur_statement_balance", eb.bytes,
    ["€" + PayslipGen.fmt(ebOpening), "€" + PayslipGen.fmt(ebClosing)],
    ["€248,317.42"]);

  // Mid-year pay rise (135k -> 200k in May 2026): the September YTD stays
  // consistent with the April payslip at the old salary (11,250 + 5x16,666.67),
  // and the GBP/EUR statement nets match the payslips.
  const rise = { year: 2026, month: 5, salaryKBefore: 135 };
  const sepPay = PayslipGen.payslipMonthPay(2026, 9, 200, 0, rise);
  assert(sepPay.grossMonth === 16666.67, `rise Sep gross month (${sepPay.grossMonth})`);
  assert(sepPay.grossYear === 94583.35, `rise Sep gross YTD = Apr@135k + 5x200k (${sepPay.grossYear})`);
  const aprPay = PayslipGen.payslipMonthPay(2026, 4, 200, 0, rise);
  assert(aprPay.grossMonth === 11250 && aprPay.grossYear === 11250, `rise Apr stays 135k (${aprPay.grossMonth})`);
  const riseP = await PayslipGen.generatePayslips({ personId: "joao", salaryK: 200, companyId: "nhd", months: 3, endYear: 2026, endMonth: 9, payRise: rise });
  const riseS = await StatementGen.generateStatement({ personId: "joao", salaryK: 200, companyId: "nhd", months: 3, endYear: 2026, endMonth: 9, payRise: rise });
  const riseE = await EurStatementGen.generateEurStatement({ personId: "joao", salaryK: 200, months: 3, endYear: 2026, endMonth: 9, payRise: rise, eurBalance: 300000 });
  for (let i = 0; i < 3; i++) {
    assert(riseS.rows[i].net === riseP.rows[i].netPay, `rise stmt net == payslip net month ${i}`);
    assert(riseE.rows[i].eur === riseS.rows[i].eur, `rise EUR stmt == GBP stmt month ${i}`);
  }
  await emit("payslip_rise_sep", riseP.files[2].bytes,
    [PayslipGen.fmt(16666.67), PayslipGen.fmt(94583.35), "New Horizon Digital", "30/09/2026"],
    [PayslipGen.fmt(11250)]);
  await emit("statement_rise", riseS.bytes,
    ["Account transactions from 1 July 2026 to 1 October 2026", "£" + PayslipGen.fmt(sepPay.netPay)], []);

  fs.writeFileSync("_fp_manifest.json", JSON.stringify(manifest, null, 1));
  console.log(failures === 0 ? "ALL JS ASSERTIONS PASSED" : `${failures} JS ASSERTIONS FAILED`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
