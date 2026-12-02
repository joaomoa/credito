/* Test the employment letter generator: all person x company combos,
   envelope-id randomness, widget rename. */
const fs = require("fs");
const PDFLib = require("./pdf-lib.min.js");
const fontkit = require("./fontkit.umd.min.js");
globalThis.PDFLib = PDFLib;
globalThis.fontkit = fontkit;
const LetterGen = require("./letter.js");

(async () => {
  const seen = new Set();
  for (const personId of ["joao", "francisco"]) {
    for (const companyId of ["nhd", "light"]) {
      const r = await LetterGen.generateLetter({ personId, salaryK: 135, companyId });
      fs.writeFileSync(`_letter_${personId}_${companyId}.pdf`, r.bytes);
      if (!/^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/.test(r.envelopeId))
        throw new Error("bad envelope id " + r.envelopeId);
      if (seen.has(r.envelopeId)) throw new Error("envelope id not random!");
      seen.add(r.envelopeId);
      if (!/^[0-9A-F]{40}$/.test(r.signatureId)) throw new Error("bad signature id " + r.signatureId);
      if (r.signatureId === r.envelopeId.replace(/-/g, "")) throw new Error("signature id must be independent");
      if (seen.has(r.signatureId)) throw new Error("signature id not random!");
      seen.add(r.signatureId);
      // widget renamed?
      const doc = await PDFLib.PDFDocument.load(r.bytes);
      let found = null;
      for (const [, obj] of doc.context.enumerateIndirectObjects()) {
        if (obj instanceof PDFLib.PDFDict) {
          const ft = obj.get(PDFLib.PDFName.of("FT"));
          if (ft && ft.toString() === "/Sig") found = obj.get(PDFLib.PDFName.of("T")).toString();
        }
      }
      const want = `(ENVELOPEID_${r.envelopeId.replace(/-/g, "")})`;
      if (found !== want) throw new Error(`widget T=${found} want ${want}`);
      // VRI key renamed to the fresh signature id?
      const catalog = doc.context.lookup(doc.context.trailerInfo.Root);
      const vriDict = doc.context.lookup(catalog.get(PDFLib.PDFName.of("DSS"))).get(PDFLib.PDFName.of("VRI"));
      const vri = doc.context.lookup(vriDict);
      const keys = vri.entries().map(([k]) => k.toString());
      if (keys.length !== 1 || keys[0] !== `/${r.signatureId}`)
        throw new Error(`VRI keys=${keys} want /${r.signatureId}`);
      console.log(personId, companyId, "->", r.filename, r.envelopeId, r.signatureId, "widget+VRI OK");
    }
  }
  console.log("letter tests OK");
})().catch((e) => { console.error(e); process.exit(1); });
