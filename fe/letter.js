/* Letter of Employment generator: edit-in-place on letter-template.pdf
   (the reference DocuSign letter with the variable content stripped).
   Per generation a fresh random DocuSign envelope id (UUID v4) is drawn at
   the top and stamped into the invisible signature widget's field name, as
   DocuSign does. Per company: Transak (Light Technology) re-stamps the
   reference logo + Sami Start signature; NHD draws a vector wordmark and
   uses Dan Petrovic's signature image. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./generator.js"));
  } else {
    root.LetterGen = factory(root.PayslipGen);
  }
})(typeof self !== "undefined" ? self : this, function (PayslipGen) {
  "use strict";

  const PAGE_W = 596;
  const PAGE_H = 842;
  const INK = [0, 0, 0];

  const PEOPLE = {
    joao: { letterName: "João Miguel de Oliveira Alves", ptId: "13601088", role: "Senior Software Engineer" },
    francisco: { letterName: "Francisco Quartin de Macedo", ptId: "SZ414090C", role: "General Partner" },
  };

  const TRANSAK = {
    // Real Companies House record for Transak Limited (the reference letter's
    // "11407635" actually belongs to Juno Bio Limited — do not reuse it).
    companyNumber: "11539646",
    worksFor: "Transak",
    signer: "Sami Start, CEO",
    logo: { file: "transak-logo.png", x: 73.5, yTop: 73.5, w: 140.25, h: 54.0 },
    sig: { file: "sami-signature.png", x: 81.08, yTop: 284.72, w: 71.12, h: 35.94 },
  };

  const COMPANIES = {
    // Light Technology Limited was renamed to Transak at Companies House:
    // both ids produce the same Transak-branded letter (same legal entity).
    light: TRANSAK,
    transak: TRANSAK,
    nhd: {
      companyNumber: "13902784",
      worksFor: "New Horizon Digital",
      signer: "Dan Petrovic, Director",
      logo: { file: "nhd-logo.png", x: 73.5, yTop: 73.5, w: 121.9, h: 27.0 },
      sig: { file: "dp-signature.png", x: 80.0, yTop: 288.5, w: 54.0, h: 34.0 },
    },
  };

  async function loadBytes(name) {
    if (typeof window === "undefined") {
      const fs = require("fs");
      const path = require("path");
      return fs.readFileSync(path.join(__dirname, name));
    }
    const res = await fetch(`${name}?v=14`);
    if (!res.ok) throw new Error(`failed to fetch ${name}`);
    return res.arrayBuffer();
  }

  // Truly random UUID v4 (crypto CSPRNG), uppercase like DocuSign's.
  function uuid4() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  // Rename the invisible DocuSign signature widget to match the envelope id.
  function renameSigField(doc, envelopeId) {
    const name = `ENVELOPEID_${envelopeId.replace(/-/g, "")}`;
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (obj instanceof PDFLib.PDFDict) {
        const ft = obj.get(PDFLib.PDFName.of("FT"));
        if (ft && ft.toString() === "/Sig") {
          obj.set(PDFLib.PDFName.of("T"), PDFLib.PDFString.of(name));
        }
      }
    }
  }

  // The DSS (Document Security Store) holds a /VRI entry keyed by the
  // signature id: a 40-hex SHA-1-style fingerprint, independent of the
  // envelope id. Replace it with a fresh random one per generation.
  function randomizeSignatureId(doc) {
    const signatureId = [...crypto.getRandomValues(new Uint8Array(20))]
      .map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const { context } = doc;
    const catalog = context.lookup(context.trailerInfo.Root);
    const dss = catalog.get(PDFLib.PDFName.of("DSS"));
    const dssDict = dss instanceof PDFLib.PDFRef ? context.lookup(dss) : dss;
    if (!(dssDict instanceof PDFLib.PDFDict)) return signatureId;
    const vri = dssDict.get(PDFLib.PDFName.of("VRI"));
    const vriDict = vri instanceof PDFLib.PDFRef ? context.lookup(vri) : vri;
    if (vriDict instanceof PDFLib.PDFDict && vriDict.entries().length) {
      const [oldKey, value] = vriDict.entries()[0];
      vriDict.delete(oldKey);
      vriDict.set(PDFLib.PDFName.of(signatureId), value);
    }
    return signatureId;
  }

  async function generateLetter({ personId, salaryK, companyId }) {
    const person = PEOPLE[personId];
    if (!person) throw new Error(`unknown person: ${personId}`);
    const company = COMPANIES[companyId] || COMPANIES.nhd;

    const doc = await PDFLib.PDFDocument.load(await loadBytes("letter-template.pdf"), { updateMetadata: false });
    doc.registerFontkit(fontkit);
    const [romanBytes, boldBytes] = await Promise.all([
      loadBytes("Arimo-Regular.ttf"),
      loadBytes("Arimo-Bold.ttf"),
    ]);
    const roman = await doc.embedFont(romanBytes, { subset: true });
    const bold = await doc.embedFont(boldBytes, { subset: true });
    const rgb = PDFLib.rgb;
    const page = doc.getPages()[0];

    const draw = (text, x, yTop, size = 11, font = roman, color = INK) => {
      page.drawText(text, { x, y: PAGE_H - yTop, font, size, color: rgb(...color) });
    };

    // Fresh DocuSign ids: envelope id (visible strip + widget name) and an
    // independent signature id (DSS /VRI key) - both truly random.
    const envelopeId = uuid4();
    draw(`DocuSign Envelope ID: ${envelopeId}`, 17.0, 17.4, 8);
    renameSigField(doc, envelopeId);
    const signatureId = randomizeSignatureId(doc);

    // Letterhead logo
    const logoPng = await doc.embedPng(await loadBytes(company.logo.file));
    page.drawImage(logoPng, {
      x: company.logo.x, y: PAGE_H - (company.logo.yTop + company.logo.h),
      width: company.logo.w, height: company.logo.h,
    });

    draw(`Company Number: ${company.companyNumber}`, 72.0, 156.0);

    // Body: wrapped to the reference measure (72 -> 520), 14pt pitch.
    // Start date matches the employment contracts (1 February 2024).
    const salaryText = String(Math.round(salaryK * 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    const body = `${person.letterName}, with Portuguese National ID ${person.ptId}, has worked for ` +
      `${company.worksFor} as a ${person.role} since 1 February 2024, on a permanent indefinite ` +
      `term contract, and his remuneration is ${salaryText} GBP yearly.`;
    const words = body.split(" ");
    let line = "";
    let yTop = 214.0;
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (line && roman.widthOfTextAtSize(candidate, 11) > 448) {
        draw(line, 72.0, yTop);
        yTop += 14;
        line = w;
      } else {
        line = candidate;
      }
    }
    if (line) draw(line, 72.0, yTop);

    // Signature image above the (kept) rule, then signer caption
    const sigPng = await doc.embedPng(await loadBytes(company.sig.file));
    page.drawImage(sigPng, {
      x: company.sig.x, y: PAGE_H - (company.sig.yTop + company.sig.h),
      width: company.sig.w, height: company.sig.h,
    });
    draw(company.signer, 72.0, 345.0);

    // Info dict: template already carries the reference producer/title/
    // creationDate; signing time = now, fresh trailer id, 1.5 header.
    PayslipGen.setInfoDate(doc, "ModDate", PayslipGen.pdfDate(new Date()));
    PayslipGen.addTrailerId(doc);
    const bytes = await doc.save({ updateMetadata: false, useObjectStreams: false });
    PayslipGen.patchHeaderVersion(bytes, "5");

    return {
      bytes,
      envelopeId,
      signatureId,
      filename: `employment letter ${company.worksFor} - ${PayslipGen.PEOPLE.find((p) => p.id === personId).payslipName}.pdf`,
    };
  }

  return { generateLetter, PEOPLE, COMPANIES };
});
