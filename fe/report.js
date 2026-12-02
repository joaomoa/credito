/* Experian credit report generator — fills the redacted template (experian-template.pdf)
   using the slot map from experian_slots.js. Runs in browser and Node. */
const ReportGen = (() => {
  const NODATA = "No data is present for this section of your report.";

  // Replacement text keyed by the original slot text (NBSPs normalised to spaces).
  // João needs no replacements: the original text is redrawn as-is.
  const PEOPLE = {
    joao: {
      replace: {},
      sections: { associations: true, linked: true, electoralOther: true, otherAddr: true, judgment: false },
    },
    francisco: {
      replace: {
        "04/04/1989": "05/12/1990",
        "MR JOAO ALVES": "MR FRANCISCO MACEDO",
        "JOAO ALVES": "FRANCISCO MACEDO",
        "JOAO MIGUEL ALVES": "FRANCISCO QUARTIN MACEDO",
        "Edward Court,  11,  Eden Road,  SEVENOAKS,  TN14 5GN":
          "Bainbrigge Court,  301,  15 Rennie St,  LONDON,  SE10 0XT",
        "JOAO ALVES, 11, EDEN ROAD, DUNTON GREEN, SEVENOAKS, TN145GN":
          "FRANCISCO MACEDO, 301, BAINBRIGGE COURT, 15 RENNIE ST, LONDON, SE100XT",
        "JOAO ALVES, EDWARD COURT, 11, EDEN ROAD, DUNTON GREEN, SEVENOAKS, TN145GN":
          "FRANCISCO MACEDO, BAINBRIGGE COURT, 301, 15 RENNIE ST, LONDON, SE100XT",
        "MR JOAO ALVES, 11, EDWARD COURT, EDEN ROAD*DUNTON GREEN, SEVENOAKS, TN14 5GN":
          "MR FRANCISCO MACEDO, 301, BAINBRIGGE COURT, 15 RENNIE ST, LONDON, SE10 0XT",
        "MR JOAO ALVES, 303, FARADAY LODGE, RENAISSANCE W, LONDON, SE10 0QL":
          "MR FRANCISCO MACEDO, 301, BAINBRIGGE COURT, 15 RENNIE ST, LONDON, SE10 0XT",
        "MR JOAO ALVES, FLAT 11, EDWARD COURT, EDEN ROAD, DUNTON GREEN, SEVENOAKS, TN14 5GN":
          "MR FRANCISCO MACEDO, FLAT 301, BAINBRIGGE COURT, 15 RENNIE ST, LONDON, SE10 0XT",
        "MR JOAO MIGUEL ALVES, 11, EDWARD COURT, DUNTON GREEN, SEVENOAKS, TN14 5GN":
          "MR FRANCISCO QUARTIN MACEDO, 301, BAINBRIGGE COURT, 15 RENNIE ST, LONDON, SE10 0XT",
        "MX JOAO ALVES, EDWARD COURT, 11, EDEN ROAD, DUNTON GREEN, SEVENOAKS, TN14 5GN":
          "MX FRANCISCO MACEDO, BAINBRIGGE COURT, 301, 15 RENNIE ST, LONDON, SE10 0XT",
        "SEVENOAKS DISTRICT COUNCIL": "LONDON BOROUGH OF GREENWICH",
        "From 04/2018 to 09/2021": "From 03/2019 to 12/2025",
      },
      sections: { associations: false, linked: false, electoralOther: false, otherAddr: false, judgment: false },
    },
  };

  const norm = (s) => s.replace(/ /g, " ");

  function todayUK() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getFullYear()}`;
  }

  async function loadBytes(url) {
    if (typeof fetch === "function" && typeof window !== "undefined") {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`fetch ${url}: ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    }
    const fs = await import("fs");
    return new Uint8Array(fs.readFileSync(url.split("?")[0]));
  }

  async function generateReport(personId) {
    const person = PEOPLE[personId];
    if (!person) throw new Error(`unknown person: ${personId}`);
    const { PDFDocument, rgb } = PDFLib;

    const v = "?v=5";
    const [tpl, light, regular, medium, bold] = await Promise.all([
      loadBytes("experian-template.pdf" + v),
      loadBytes("Roboto-Light.ttf" + v),
      loadBytes("Roboto-Regular.ttf" + v),
      loadBytes("Roboto-Medium.ttf" + v),
      loadBytes("Roboto-Bold.ttf" + v),
    ]);

    // updateMetadata off: keep the template's Chromium/Skia fingerprint;
    // stamp CreationDate/ModDate as now in Chromium's UTC style, matching a
    // freshly printed report. Drop the trailer /ID (the original has none).
    const doc = await PDFDocument.load(tpl, { updateMetadata: false });
    doc.registerFontkit(fontkit);
    const pad2 = (n) => String(n).padStart(2, "0");
    const d = new Date();
    const pdfNow = `D:${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
      `${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}+00'00'`;
    const info = doc.getInfoDict();
    info.set(PDFLib.PDFName.of("CreationDate"), PDFLib.PDFString.of(pdfNow));
    info.set(PDFLib.PDFName.of("ModDate"), PDFLib.PDFString.of(pdfNow));
    doc.context.trailerInfo.ID = undefined;
    const fonts = {
      light: await doc.embedFont(light, { subset: true }),
      regular: await doc.embedFont(regular, { subset: true }),
      medium: await doc.embedFont(medium, { subset: true }),
      bold: await doc.embedFont(bold, { subset: true }),
    };

    const replace = {};
    for (const [k, val] of Object.entries(person.replace)) replace[norm(k)] = val;
    const reportDate = `Report Generated On: ${todayUK()}`;

    const pages = doc.getPages();
    const heights = pages.map((p) => p.getHeight());

    // re-draw the table grid + reference chips for sections this person has
    // (the template physically strips them; empty sections get nothing)
    for (const a of EXPERIAN_ART) {
      if (!person.sections[a.sec]) continue;
      const [x0, y0, x1, y1] = a.rect;
      pages[a.p].drawRectangle({
        x: x0, y: heights[a.p] - y1, width: x1 - x0, height: y1 - y0,
        color: a.fill ? rgb(a.fill[0], a.fill[1], a.fill[2]) : rgb(0, 0, 0),
      });
    }

    for (const s of EXPERIAN_SLOTS) {
      let text = null;
      if (s.kind === "field") {
        text = s.text.startsWith("Report Generated On:")
          ? reportDate
          : replace[norm(s.text)] ?? s.text;
      } else if (s.kind.startsWith("block:")) {
        if (person.sections[s.kind.slice(6)]) text = s.text;
      } else if (s.kind.startsWith("nodata:")) {
        if (!person.sections[s.kind.slice(7)]) text = NODATA;
      }
      if (text == null) continue;
      let x = s.x;
      if (s.kind === "field" && s.text.startsWith("From ")) {
        // electoral-roll dates share the row with the name; keep a gap after longer names
        const nameSlot = EXPERIAN_SLOTS.find(
          (n) => n.p === s.p && n.y === s.y && n.kind === "field" && norm(n.text) === "JOAO ALVES"
        );
        if (nameSlot) {
          const nameText = replace["JOAO ALVES"] ?? nameSlot.text;
          const nameW = fonts[nameSlot.font].widthOfTextAtSize(nameText, nameSlot.size);
          x = Math.max(x, nameSlot.x + nameW + 8);
        }
      }
      const c = s.color;
      pages[s.p].drawText(text, {
        x,
        y: heights[s.p] - s.y,
        size: s.size,
        font: fonts[s.font],
        color: rgb(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255),
      });
    }

    const bytes = await doc.save({ updateMetadata: false, useObjectStreams: false });
    bytes[7] = "4".charCodeAt(0); // original is %PDF-1.4
    return bytes;
  }

  return { generateReport, PEOPLE };
})();

if (typeof module !== "undefined") module.exports = ReportGen;
