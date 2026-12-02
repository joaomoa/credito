/* Insurance document generators (browser). Edit-in-place: blanked templates
 * (insurance-multirriscos-blank.pdf, insurance-vida-blank.pdf) have every
 * dynamic value removed; this overprints fresh values in matching fonts.
 * All policy/client ids are re-randomized so outputs never carry the
 * original document numbers.
 *
 * Coordinates use the MuPDF convention (origin top-left, y down) captured
 * from the source PDFs; converted to pdf-lib's bottom-left origin on draw.
 */
(function (root) {
  "use strict";

  const PDFLib = root.PDFLib;
  const fontkit = root.fontkit;
  const PayslipGen = root.PayslipGen;

  const MR_PAGE_H = 842; // A4
  const VIDA_PAGE_H = 792; // letter

  const BANKS = [
    {
      id: "bcp",
      label: "Banco Comercial Português, S.A.",
      creditor: "BANCO COMERCIAL PORTUGUÊS, S.A.",
      creditorShort: "BANCO COMERCIAL PORTUGUÊS, S.A.",
      address: "Praça D. João I, 28",
      postcode: "4000-295 PORTO",
      nif: "500 706 745",
    },
    {
      id: "cgd",
      label: "Caixa Geral de Depósitos, S.A.",
      creditor: "CAIXA GERAL DE DEPÓSITOS, S.A.",
      creditorShort: "CAIXA GERAL DE DEPÓSITOS, S.A.",
      address: "Av. João XXI, 63",
      postcode: "1000-300 LISBOA",
      nif: "500 960 046",
    },
    {
      id: "santander",
      label: "Banco Santander Totta, S.A.",
      creditor: "BANCO SANTANDER TOTTA, S.A.",
      creditorShort: "BANCO SANTANDER TOTTA, S.A.",
      address: "Rua Áurea, 88",
      postcode: "1100-063 LISBOA",
      nif: "500 844 321",
    },
    {
      id: "novobanco",
      label: "Novo Banco, S.A.",
      creditor: "NOVO BANCO, S.A.",
      creditorShort: "NOVO BANCO, S.A.",
      address: "Av. da Liberdade, 195",
      postcode: "1250-142 LISBOA",
      nif: "513 204 016",
    },
    {
      id: "millennium",
      label: "Millennium bcp",
      creditor: "BANCO COMERCIAL PORTUGUÊS, S.A.",
      creditorShort: "MILLENNIUM BCP",
      address: "Praça D. João I, 28",
      postcode: "4000-295 PORTO",
      nif: "500 706 745",
    },
  ];

  const HOLDER = {
    name: "JOAO MIGUEL OLIVEIRA ALVES",
    insuredName: "JOÃO DE OLIVEIRA ALVES",
    nif: "206 520 034",
    birth: "1989-04-04",
    phone: "916 704 106",
  };

  const PROPERTY = {
    addressLower: "Travessa de Suas Vilas 76",
    postcode: "4405-789 VILA NOVA DE GAIA",
    type: "Moradia",
    housing: "Principal",
    buildYear: ">=2000",
    statistical: "HAB.PR.PRINCI. - MORADIA  ",
  };

  // ---- helpers -----------------------------------------------------------

  async function fetchBytes(name) {
    const res = await fetch(`${name}?v=40`);
    if (!res.ok) throw new Error(`failed to load ${name}`);
    return res.arrayBuffer();
  }

  function randDigits(n) {
    let out = "";
    const bytes = crypto.getRandomValues(new Uint8Array(n));
    for (let i = 0; i < n; i++) out += String(bytes[i] % 10);
    return out;
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function isoDate(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function defaultStartDate() {
    const d = new Date();
    let businessDays = 0;
    while (businessDays < 10) {
      d.setDate(d.getDate() + 1);
      if (d.getDay() !== 0 && d.getDay() !== 6) businessDays += 1;
    }
    return isoDate(d);
  }

  function compactDate(iso) {
    return iso.replace(/-/g, "");
  }

  function addYears(iso, years) {
    const d = new Date(iso + "T12:00:00Z");
    d.setUTCFullYear(d.getUTCFullYear() + years);
    return isoDate(d);
  }

  function ptMoney(value) {
    // 357400 -> "357 400,00 €"
    const fixed = Math.round(value * 100) / 100;
    const [intPart, decPart] = fixed.toFixed(2).split(".");
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return `${grouped},${decPart} €`;
  }

  function ptNumber(value, decimals = 2) {
    const fixed = Number(value).toFixed(decimals);
    const [intPart, decPart] = fixed.split(".");
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return `${grouped},${decPart}`;
  }

  function makeDraw(page, pageH) {
    return (text, x, baselineFromTop, size, font) => {
      page.drawText(text, { x, y: pageH - baselineFromTop, font, size });
    };
  }

  function makeDrawRight(page, pageH, draw) {
    return (text, rightEdge, baselineFromTop, size, font) => {
      const f = font;
      draw(text, rightEdge - f.widthOfTextAtSize(text, size), baselineFromTop, size, f);
    };
  }

  // ---- multirriscos ------------------------------------------------------

  async function generateMultirriscos(opts) {
    const bank = BANKS.find((b) => b.id === opts.bankId) || BANKS[0];
    const capital = Number(opts.capital) || 0;
    const premium = Number(opts.premium) || 0;
    const area = Number(opts.area) || 0;
    const baths = String(opts.baths ?? "");
    const startIso = opts.start || defaultStartDate();
    const address = String(opts.address || PROPERTY.addressLower).trim();
    const postcode = String(opts.postcode || PROPERTY.postcode).trim();
    const addressUpper = address.toUpperCase();
    const postcodeUpper = postcode.toUpperCase();
    const apolice = randDigits(10);
    const clientNo = randDigits(10);
    const asfNo = randDigits(10);
    const demolition = Math.round(capital * 0.1 * 100) / 100;
    const capitalTxt = ptMoney(capital);
    const demolitionTxt = ptMoney(demolition);
    const areaTxt = ptNumber(area);
    const premiumTxt = ptMoney(premium);
    const renewalTxt = renewalLabel(startIso);
    const todayIso = isoDate(new Date());
    const issueTxt = issueLabel(todayIso < startIso ? todayIso : startIso);

    const [templateBytes, tahomaBytes, tahomaBoldBytes, lucidaBytes, arialBytes] = await Promise.all([
      fetchBytes("insurance-multirriscos-blank.pdf"),
      fetchBytes("tahoma.ttf"),
      fetchBytes("tahomabd.ttf"),
      fetchBytes("cour.ttf"),
      fetchBytes("arial.ttf"),
    ]);
    const doc = await PDFLib.PDFDocument.load(templateBytes, { updateMetadata: false });
    doc.registerFontkit(fontkit);
    const tahoma = await doc.embedFont(tahomaBytes, { subset: true });
    const tahomaBold = await doc.embedFont(tahomaBoldBytes, { subset: true });
    const lucida = await doc.embedFont(lucidaBytes, { subset: true });
    const arial = await doc.embedFont(arialBytes, { subset: true });
    PayslipGen.setInfoDate(doc, "ModDate", PayslipGen.pdfDate(new Date()));

    const pages = doc.getPages();
    const page1 = pages[0];
    const page2 = pages[1];
    const draw1 = makeDraw(page1, MR_PAGE_H);
    const right1 = makeDrawRight(page1, MR_PAGE_H, draw1);
    const draw2 = makeDraw(page2, MR_PAGE_H);
    const draw3 = makeDraw(pages[2], MR_PAGE_H);
    const draw5 = makeDraw(pages[4], MR_PAGE_H);
    const draw7 = makeDraw(pages[6], MR_PAGE_H);
    const right2 = makeDrawRight(page2, MR_PAGE_H, draw2);

    // -- page 1: header address block (Lucida Console) --
    draw1(addressUpper, 304.8, 189.1, 9, lucida);
    draw1(postcodeUpper, 304.8, 199.9, 9, lucida);

    // -- page 1: client data (Tahoma 7) --
    draw1(HOLDER.nif, 135.1, 254.6, 7, tahoma);
    draw1(addressUpper, 99.1, 267.7, 7, tahoma);
    draw1(postcodeUpper, 121.4, 280.4, 7, tahoma);
    draw1(clientNo, 111.4, 318.6, 7, tahoma);
    draw1(HOLDER.phone, 108.0, 344.2, 7, tahoma);

    // -- page 1: policy header box (TahomaBold 13) + page 1 mini box (Tahoma 7) --
    const H13_RIGHT = 561.1;
    right1(apolice, H13_RIGHT, 67.52, 13, tahomaBold);
    right1(apolice, H13_RIGHT, 67.76, 13, tahomaBold);
    draw1(apolice, 111.8, 434.9, 7, tahoma);
    right1(issueTxt, 565.2, 269.12, 8, tahoma);
    draw7(issueTxt, 54.2, 275.36, 8, tahoma);
    for (const draw of [draw3, draw5, draw7]) {
      draw(apolice, 478.3, 70.45, 13, tahomaBold);
    }

    // -- page 1: contact email (Arial, like the source) --
    draw1("clientes@tranquilidade.pt", 77.76, 131.84, 7, arial);

    // -- page 1: premium (TahomaBold 11, right aligned) --
    right1(premiumTxt, 561.0, 601.28, 11, tahomaBold);

    // -- page 1: contract data (Tahoma 7); fixed time/payment text stays in the template --
    draw1(startIso, 112.32, 448.16, 7, tahoma);
    draw1(renewalTxt, 160.32, 473.84, 7, tahoma);

    // -- page 1: mediator block (insurer's own point of sale, NOT the bank) --
    draw1("GENERALI SEGUROS, S.A.", 151.7, 566.4, 7, tahoma);
    draw1("AV DA LIBERDADE 242", 99.1, 587.6, 7, tahoma);
    draw1("1250-149 LISBOA", 99.1, 597.2, 7, tahoma);
    draw1(asfNo, 102.0, 621.0, 7, tahoma);

    // -- page 2: risk location (Tahoma 7) --
    draw2(address, 349.7, 232.2, 7, tahoma);
    draw2(postcodeUpper, 349.7, 257.6, 7, tahoma);

    // -- page 2: dynamic property attributes; fixed values stay in the template --
    draw2(areaTxt, 169.7, 270.3, 7, tahoma);
    draw2(baths, 142.8, 283.04, 7, tahoma);
    draw2(PROPERTY.type, 349.7, 295.9, 7, tahoma);
    draw2(PROPERTY.statistical, 142.8, 321.4, 7, tahoma);
    draw2(capitalTxt, 394.8, 270.32, 7, tahoma); // Custo Reconstrução

    // -- page 2: creditor block --
    draw2(bank.creditor, 169.7, 350.4, 7, tahoma);
    draw2(bank.address, 106.8, 363.1, 7, tahoma);
    draw2(bank.postcode, 124.8, 375.8, 7, tahoma);

    // -- coverage capital overprint, pages 2-3 --
    overprintCoverages(doc, capitalTxt, demolitionTxt, tahoma);

    const bytes = await doc.save();
    return { bytes, filename: `Condicoes_Particulares_${apolice}_${compactDate(startIso)}.pdf` };
  }

  function renewalLabel(iso) {
    const months = [
      "janeiro", "fevereiro", "março", "abril", "maio", "junho",
      "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
    ];
    const d = new Date(iso + "T12:00:00Z");
    return `${d.getUTCDate()} de ${months[d.getUTCMonth()]}`;
  }

  function issueLabel(iso) {
    return "Porto, " + renewalLabel(iso) + " de " + iso.slice(0, 4);
  }

  function overprintCoverages(doc, capitalTxt, demolitionTxt, tahoma) {
    // Dynamic values were already removed by the text-only template prep.
    // Coordinates are the original right-aligned value slots.
    // kind "c" = full capital, "d" = demolition (10% capital), others = fixed amounts.
    const slots = [
      // page 2 (index 1) — IMÓVEL, right column
      [1, 422.2, 604.4, 463.1, 612.8, "c"],
      [1, 422.2, 612.5, 463.1, 621.0, "c"],
      [1, 422.2, 620.7, 463.1, 629.1, "c"],
      [1, 422.2, 628.8, 463.1, 637.3, "c"],
      [1, 422.2, 645.2, 463.1, 653.6, "c"],
      [1, 422.2, 653.3, 463.1, 661.8, "c"],
      [1, 422.2, 661.5, 463.1, 669.9, "c"],
      [1, 422.2, 669.6, 463.1, 678.1, "c"],
      [1, 422.2, 694.1, 463.1, 702.6, "c"],
      [1, 422.2, 702.3, 463.1, 710.7, "c"],
      [1, 422.2, 710.4, 463.1, 718.9, "c"],
      [1, 422.2, 718.6, 463.1, 727.0, "c"],
      [1, 422.2, 767.6, 463.1, 776.0, "c"],
      // page 3 (index 2)
      [2, 419.8, 140.0, 460.7, 148.4, "c"],
      [2, 419.8, 205.2, 460.7, 213.7, "c"],
      [2, 419.8, 221.6, 460.7, 230.0, "c"],
      [2, 419.8, 401.1, 460.7, 409.5, "c"],
      [2, 423.6, 180.8, 460.7, 189.2, "d"],
      [2, 427.4, 156.3, 460.7, 164.7, "6k"],
      [2, 427.4, 172.6, 460.7, 181.0, "6k"],
      [2, 427.4, 197.1, 460.7, 205.5, "6k"],
      [2, 427.4, 213.4, 460.7, 221.8, "6k"],
      [2, 427.4, 229.7, 460.7, 238.2, "6k"],
      [2, 427.4, 246.0, 460.7, 254.5, "6k"],
      [2, 427.4, 270.5, 460.7, 279.0, "6k"],
      [2, 427.4, 278.7, 460.7, 287.1, "6k"],
      [2, 427.4, 188.9, 460.7, 197.4, "1k"],
      [2, 423.6, 237.9, 460.7, 246.3, "20k"],
      [2, 433.4, 319.5, 460.7, 327.9, "300"],
    ];
    const pages = doc.getPages();
    for (const [pno, x0, y0, x1, y1, kind] of slots) {
      const page = pages[pno];
      const amounts = {
        c: capitalTxt,
        d: demolitionTxt,
        "6k": ptMoney(6000),
        "1k": ptMoney(1000),
        "20k": ptMoney(20000),
        "300": ptMoney(300),
      };
      const text = amounts[kind];
      const baseline = y1 - 1.44;
      const size = 7;
      const x = x1 - tahoma.widthOfTextAtSize(text, size);
      page.drawText(text, { x, y: MR_PAGE_H - baseline, font: tahoma, size });
    }
  }

  // ---- vida --------------------------------------------------------------

  async function generateVida(opts) {
    const bank = BANKS.find((b) => b.id === opts.bankId) || BANKS[0];
    const capital = Number(opts.capital) || 0;
    const premium = Number(opts.premium) || 0;
    const years = Number(opts.years) || 35;
    const startIso = opts.start || defaultStartDate();
    const address = String(opts.address || PROPERTY.addressLower).trim();
    const postcode = String(opts.postcode || PROPERTY.postcode).trim();
    const endIso = addYears(startIso, years);
    const apolice = `${randDigits(2)}.${randDigits(8)}`;
    const clientNo = randDigits(9);
    const agency = randDigits(5);
    const capitalRow = String(Math.round(capital)).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + ",00EUR";
    const premiumTxt = ptNumber(premium) + "EUR";
    const startCompact = compactDate(startIso);
    const endCompact = compactDate(endIso);
    const today = isoDate(new Date());

    const [templateBytes, courBytes, courBoldBytes, arialBytes, arialBoldBytes] = await Promise.all([
      fetchBytes("insurance-vida-blank.pdf"),
      fetchBytes("cour.ttf"),
      fetchBytes("courbd.ttf"),
      fetchBytes("arial.ttf"),
      fetchBytes("arialbd.ttf"),
    ]);
    const doc = await PDFLib.PDFDocument.load(templateBytes, { updateMetadata: false });
    doc.registerFontkit(fontkit);
    const cour = await doc.embedFont(courBytes, { subset: true });
    const courBold = await doc.embedFont(courBoldBytes, { subset: true });
    const arial = await doc.embedFont(arialBytes, { subset: true });
    const arialBold = await doc.embedFont(arialBoldBytes, { subset: true });
    PayslipGen.setInfoDate(doc, "ModDate", PayslipGen.pdfDate(new Date()));

    const page = doc.getPages()[0];
    const draw = makeDraw(page, VIDA_PAGE_H);

    const C = cour, CB = courBold, S = 9.4;

    // The blank template's dynamic text blocks were deleted directly from
    // the PDF content stream (redactions corrupt this file), so we only
    // overprint the new values on the original background and table rules.

    // -- header: tomador address block + agency --
    draw("   " + HOLDER.name, 262.3, 141.3, S, CB);
    draw("   " + address.toUpperCase(), 262.3, 151.9, S, CB);
    draw("   " + postcode.toUpperCase(), 262.3, 163.2, S, CB);
    draw("Agência nº  " + agency, 41.1, 141.3, S, CB);
    draw("ZURICH - COMPANHIA DE SEGUROS VIDA, S.A.", 41.1, 151.9, 8, CB);

    // -- modalidade / ids / premium / dates --
    draw("Proteção Créd.Habit.Casa CV2", 102.3, 234.6, S, CB);
    draw(clientNo, 102.3, 257.4, S, CB);
    draw(apolice, 102.3, 269.3, S, C);
    draw("         " + premiumTxt, 144.9, 281.3, S, C);
    draw("  0 Horas de " + startIso, 375.6, 257.4, S, C);
    draw(" 24 Horas de " + endIso, 375.6, 269.3, S, C);
    draw(" " + years + " Ano(s)", 375.6, 281.3, S, C);

    // -- data table: insured / beneficiaries / loan / guarantees --
    draw(HOLDER.insuredName, 157.1, 304.1, S, C);
    draw("                           Data Nascimento: " + HOLDER.birth + "     NIF: " + HOLDER.nif.replace(/ /g, ""), 10.4, 314.7, S, C);
    draw("              MORTE         " + bank.creditor, 10.4, 399.6, S, C);
    draw("              INVALIDEZ     " + bank.creditor, 10.4, 407.9, S, C);
    draw("         MORTE                                     " + capitalRow + "        " + startCompact + "  " + endCompact, 10.4, 475.7, S, C);
    draw("         INVALIDEZ TOTAL E PERMANENTE              " + capitalRow + "        " + startCompact + "  " + endCompact, 10.4, 492.6, S, C);

    // -- generation date --
    draw(today, 74.3, 694.6, 8.5, C);

    const bytes = await doc.save();
    return { bytes, filename: `Condicoes_Particulares_Vida_${apolice.replace(".", "_")}_${startCompact}.pdf` };
  }

  root.InsuranceGen = { generateMultirriscos, generateVida, defaultStartDate, BANKS };
})(typeof self !== "undefined" ? self : globalThis);
