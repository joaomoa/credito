/* Transak employment agreement generator: rebuilds the real Transak agreement
 * (the DocuSign "Template Consultancy Agreement" letter) as a full-time
 * employment contract — same US Letter layout, Arial 9.5pt body, DocuSign
 * envelope-id strip on every page, monospace DocuSign field fills, signature
 * page and Appendix — with the consultancy terms converted to employment
 * terms (salary instead of daily fees, PAYE, employment status, notice).
 *
 * Two brandings (brand: "transak" default, "light" for the pre-rename entity):
 * Transak Limited, 11539646, 7 Pancras Square, from 1 Feb 2024; or Light
 * Technology Limited, 11407635, 35 Shearing Street, from 1 Feb 2023 (Light
 * Technology was renamed Transak Limited on 13 Oct 2023).
 *
 * Isomorphic: browser (window.TransakContractGen) and Node.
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
      loadBytes
    );
  } else {
    const loadBytes = async (name) => {
      const res = await fetch(`${name}?v=17`);
      if (!res.ok) throw new Error(`failed to load ${name}`);
      return res.arrayBuffer();
    };
    root.TransakContractGen = factory(root.PDFLib, root.fontkit, root.PayslipGen, loadBytes);
  }
})(typeof self !== "undefined" ? self : globalThis, function (PDFLib, fontkit, PayslipGen, loadBytes) {
  "use strict";

  // Template geometry (measured from the original PDF)
  const PAGE_W = 612;
  const PAGE_H = 792;
  const M = 59.6;            // left margin
  const RIGHT = 552.4;       // right edge of body text
  const BODY = 9.5;
  const PITCH = 12.6;        // line pitch
  const PARA_GAP = 14.1;     // space after a paragraph
  const SEC_X = 85.1;        // section content left edge
  const SUB_LABEL_X = 88.8;  // "a." labels
  const SUB_X = 106.8;       // "a." content
  const ROM_LABEL_X = 124.9; // "i." labels
  const ROM_X = 143.0;       // "i." content
  const MONO = 9.1;          // DocuSign field font size (Lucida Console in the original)
  const BLACK = PDFLib.rgb(0, 0, 0);

  // Two brandings of the same agreement (same legal entity): Transak, the
  // current name (employment from 1 Feb 2024), and Light Technology, the
  // pre-rename name — Light Technology Limited was renamed Transak Limited on
  // 13 Oct 2023, so the Light contract predates the rename (1 Feb 2023) and
  // carries the old letterhead (11407635, 35 Shearing Street).
  const BRANDS = {
    transak: {
      short: "Transak",
      company: "Transak Limited",
      letterhead: ["Transak", "Limited"],
      number: "11539646",
      address: "7 Pancras Square, London, England, N1C 4AG",
      startLong: "1st February 2024",
      signedDate: "28/01/2024", // DocuSign date stamp, UK format
      issued: "D:20240128101500-07'00'", // PDFKit/DocuSign server offset in the original
    },
    light: {
      short: "Light Technology",
      company: "Light Technology Limited",
      letterhead: ["Light Technology", "Limited"],
      number: "11407635",
      address: "35 Shearing Street, Bury St. Edmunds, England, IP32 6FE",
      startLong: "1st February 2023",
      signedDate: "28/01/2023",
      issued: "D:20230128101500-07'00'",
    },
  };

  const PEOPLE = {
    joao: {
      first: "João",
      short: "João Alves",
      full: "JOAO MIGUEL DE OLIVEIRA ALVES",
      address: "11 Edward Court, Eden Road, Dunton Green, TN14 5GN",
      role: "Software Engineer",
      duties: "Writing code, designing system architecture, liquidity operations, and system maintenance.",
      sig: "sig-joao.png",
    },
    francisco: {
      first: "Francisco",
      short: "Francisco Macedo",
      full: "FRANCISCO QUARTIN DE MACEDO",
      address: "301 Bainbrigge Court, 15 Rennie St, Greater London, SE10 0XT",
      role: "General Partner",
      duties: "Strategy, partnerships, business development, and general management of the company.",
      sig: "sig-francisco.png",
    },
  };

  // Truly random UUID v4 (crypto CSPRNG), uppercase like DocuSign's.
  function uuid4() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  // **bold** markup -> [{t, bold}]
  function parseMarkup(text) {
    const spans = [];
    let bold = false;
    for (const part of text.split("**")) {
      if (part) spans.push({ t: part, bold });
      bold = !bold;
    }
    return spans;
  }

  function spansToWords(spans) {
    const words = [];
    for (const span of spans) {
      for (const w of span.t.split(/\s+/)) {
        if (w) words.push({ w, bold: span.bold });
      }
    }
    return words;
  }

  class Writer {
    constructor(doc, roman, bold) {
      this.doc = doc;
      this.roman = roman;
      this.bold = bold;
      this.pages = [];
      this.newPage();
    }

    newPage() {
      this.page = this.doc.addPage([PAGE_W, PAGE_H]);
      this.pages.push(this.page);
      this.yTop = M;
    }

    width(word, size) {
      return (word.bold ? this.bold : this.roman).widthOfTextAtSize(word.w, size);
    }

    ensureSpace(height) {
      if (this.yTop + height > PAGE_H - 60) this.newPage();
    }

    // Wrapped, left-aligned paragraph (the original is ragged-right).
    // x is the text block left edge; label (e.g. "a.") sits at labelX.
    paragraph(text, { x = SEC_X, label = null, labelX = null, size = BODY, spaceAfter = PARA_GAP } = {}) {
      const words = spansToWords(parseMarkup(text));
      const maxW = RIGHT - x;
      const spaceW = this.roman.widthOfTextAtSize(" ", size);

      const lines = [];
      let line = [];
      let lineW = 0;
      for (const word of words) {
        const ww = this.width(word, size);
        const extra = line.length ? spaceW : 0;
        if (line.length && lineW + extra + ww > maxW) {
          lines.push({ words: line });
          line = [word];
          lineW = ww;
        } else {
          line.push(word);
          lineW += extra + ww;
        }
      }
      if (line.length) lines.push({ words: line });

      let i = 0;
      let first = true;
      while (i < lines.length) {
        const remaining = lines.length - i;
        const avail = Math.floor((PAGE_H - 60 - this.yTop) / PITCH);
        let take = Math.min(avail, remaining);
        if (take < remaining) {
          if (remaining - take === 1) take -= 1; // no single widow line
          if (take < 2) {
            this.newPage();
            continue;
          }
        }
        const chunk = lines.slice(i, i + take);
        chunk.forEach((ln, j) => {
          const baseline = PAGE_H - (this.yTop + size);
          if (first && j === 0 && label) {
            this.page.drawText(label, { x: labelX ?? M, y: baseline, font: this.roman, size, color: BLACK });
          }
          let cx = x;
          for (const word of ln.words) {
            this.page.drawText(word.w, {
              x: cx, y: baseline,
              font: word.bold ? this.bold : this.roman, size, color: BLACK,
            });
            cx += this.width(word, size) + spaceW;
          }
          this.yTop += PITCH;
        });
        i += take;
        first = false;
        if (i < lines.length) this.newPage();
      }
      this.yTop += spaceAfter;
    }

    // Numbered section heading: "4" at the margin, "SALARY AND EXPENSES" bold.
    // Blocks follow a uniform rhythm: each starts PITCH + PARA_GAP below the
    // previous block's last baseline.
    heading(num, title) {
      this.ensureSpace(PITCH * 3);
      const baseline = PAGE_H - (this.yTop + BODY);
      this.page.drawText(num, { x: 56.6, y: baseline, font: this.roman, size: BODY, color: BLACK });
      this.page.drawText(title, { x: SEC_X, y: baseline, font: this.bold, size: BODY, color: BLACK });
      this.yTop += PITCH + PARA_GAP;
    }
  }

  // ------------------------------------------------------------- generation

  async function generateTransakContract({ personId, salaryK, brand: brandId = "transak" }) {
    const person = PEOPLE[personId];
    if (!person) throw new Error(`unknown person: ${personId}`);
    const b = BRANDS[brandId] || BRANDS.transak;
    const salaryText = String(Math.round(salaryK * 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    // The body text below is written with "Transak" literals; for the Light
    // branding every "Transak" becomes "Light Technology" centrally (so
    // "Transak Limited" -> "Light Technology Limited", "Transak's" ->
    // "Light Technology's"). Identity for the Transak branding.
    const tx = (s) => (b.short === "Transak" ? s : s.split("Transak").join(b.short));

    const [romanBytes, boldBytes, samiSigBytes, empSigBytes] = await Promise.all([
      loadBytes("Arimo-Regular.ttf"),
      loadBytes("Arimo-Bold.ttf"),
      loadBytes("transak-contract-sami.png"),
      loadBytes(person.sig),
    ]);
    const doc = await PDFLib.PDFDocument.create({ updateMetadata: false });
    doc.registerFontkit(fontkit);
    const roman = await doc.embedFont(romanBytes, { subset: true });
    const bold = await doc.embedFont(boldBytes, { subset: true });
    const mono = await doc.embedFont(PDFLib.StandardFonts.Courier);
    const samiSig = await doc.embedPng(samiSigBytes);
    const empSig = await doc.embedPng(empSigBytes);

    const w = new Writer(doc, roman, bold);
    const origParagraph = w.paragraph.bind(w);
    w.paragraph = (text, opts) => origParagraph(tx(text), opts);
    const origHeading = w.heading.bind(w);
    w.heading = (num, title) => origHeading(num, tx(title));
    const envelopeId = uuid4();

    const drawMono = (text, x, baselineFromTop, page = w.page) =>
      page.drawText(tx(text), { x, y: PAGE_H - baselineFromTop, font: mono, size: MONO, color: BLACK });
    const drawAt = (text, x, baselineFromTop, font = roman, size = BODY, page = w.page) =>
      page.drawText(tx(text), { x, y: PAGE_H - baselineFromTop, font, size, color: BLACK });

    // ---- page 1: letterhead (right-aligned), To/Address, title, salutation
    const drawRight = (text, baselineFromTop, font) => {
      const fw = font.widthOfTextAtSize(text, BODY);
      drawAt(text, 552.0 - fw, baselineFromTop, font);
    };
    drawRight(b.letterhead[0], 80.8, bold);
    drawRight(b.letterhead[1], 93.4, bold);
    drawRight(`Company Number: ${b.number}`, 120.1, roman);
    drawRight(b.address, 146.5, roman);

    w.yTop = 190;
    drawAt("To:", M, 209.6, bold);
    drawMono(person.short, 80.5, 209.6);
    drawAt("Address:", M, 236.3, roman);
    drawMono(person.address, 103.4, 236.3);

    const title = "Employment Agreement";
    drawAt(title, (PAGE_W - bold.widthOfTextAtSize(title, 13.5)) / 2, 297.0, bold, 13.5);

    drawAt("Dear ", M, 328.6, roman);
    drawMono(`${person.first},`, 82.7, 328.6);

    w.yTop = 346.8;
    w.paragraph(
      `This letter records our agreement with you in relation to your full-time employment with ` +
      `Transak Limited (“**Transak**”, “**the Company**”).`,
      { x: M, spaceAfter: PARA_GAP }
    );
    w.paragraph("**Please counter-sign at the end of this letter.**", { x: M });

    // ---- 1 DEFINITIONS
    w.heading("1", "DEFINITIONS");
    w.paragraph("In this agreement unless the context requires otherwise:");
    w.paragraph(
      "“**Business Property**” means:",
      { x: SEC_X }
    );
    w.paragraph(
      "all Materials (whatever format and wherever located), including copies, relating to the " +
      "business, customers, products, finances or affairs of Transak provided to or produced, maintained or " +
      "stored by the Employee in connection with the Role and/or performance of the Duties (excluding " +
      "Employee's own records necessary for legal and accounting compliance); and",
      { x: SUB_X, label: "a.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "all Equipment provided to the Employee by or on behalf of Transak, and any Equipment produced by " +
      "the Employee, including prototypes, in connection with the Role and/or performance of the Duties.",
      { x: SUB_X, label: "b.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "“**Confidential Information**” means all information of a confidential nature (in whatever format and wherever " +
      "located), including copies, whether created before or after the date of this agreement and whether marked " +
      "\"confidential\" or not, including the Business Property and any Invention."
    );
    w.paragraph(
      "“**Created Works**” means any and all works created by or on behalf of the Employee in the course of " +
      "their employment, including any created Business Property (in all cases including source code)."
    );
    w.paragraph(
      "“**Data Protection Laws**” means the General Data Protection Regulation (EU) 2016/679 (\"GDPR\") and all " +
      "other mandatory laws and regulations of the European Union, the EEA and their member states and the " +
      "United Kingdom, which are applicable to the parties' Processing of Personal Data under this Agreement."
    );
    w.paragraph("“**Duties**” means the duties of the Employee described in the Appendix to this letter.");
    w.paragraph(`“**Employee**” means ${person.full}.`);
    w.paragraph(
      "“**Equipment**” means any equipment including access passes, consumables, devices, hardware, keys, " +
      "machinery, software and tools."
    );
    w.paragraph(
      "“**European Economic Area**” means the area in which the Agreement on the European Economic Area " +
      "provides for the free movement of persons, goods, services and capital within the European Single Market " +
      "including all countries that have ratified the EEA Agreement."
    );
    w.paragraph(
      "“**Intellectual Property Rights**” means rights to Inventions, copyright and related rights, moral rights, patent " +
      "rights, trade marks, design rights, rights in or to databases, rights in or relating to confidential information, " +
      "rights in relation to domain names and trade names, and all other industrial, commercial or intellectual " +
      "property rights (whether registered or unregistered) throughout the world and all similar or equivalent rights or " +
      "forms of protection which exist now or may exist in the future."
    );
    w.paragraph(
      "“**Invention**” means any invention, idea, discovery and improvements, whether or not patentable, and whether " +
      "or not recorded in any medium made by the Employee in the course of their employment."
    );
    w.paragraph(
      "“**Materials**” means any materials including artwork, books, correspondence, databases, designs, " +
      "diagrams, documents, information, manuals, papers, pitches, plans, records, reports, research, " +
      "software and specifications."
    );
    w.paragraph(
      "“**Moral Rights**” means any moral rights including the right to be identified, the right of integrity and the right " +
      "against false attribution."
    );
    w.paragraph("“**Role**” means the role described in the Appendix to this letter.");
    w.paragraph("“**Salary**” means the salary described in the Appendix to this letter.");
    w.paragraph(
      "The terms \"holding company\", \"subsidiary\", \"parent undertaking\", \"subsidiary undertaking\" and \"wholly-owned " +
      "subsidiary\" shall be interpreted in accordance with the Companies Act 2006, and the term \"associated " +
      "company\" shall be interpreted in accordance with section 449 of the Corporation Tax Act 2010."
    );
    w.paragraph(
      "The interpretation of general words shall not be restricted by words indicating a particular class or " +
      "particular examples."
    );

    // ---- 2 EMPLOYMENT TERM
    w.heading("2", "EMPLOYMENT TERM");
    w.paragraph(
      "The Employee's full-time employment with Transak under this agreement began on the Start Date and " +
      "shall continue for the duration outlined in the Appendix, unless terminated earlier in accordance with the " +
      "terms of this agreement."
    );
    w.paragraph(
      "The first three (3) months of the employment were a probationary period, during which either party could " +
      "terminate the employment by giving one (1) week's written notice."
    );

    // ---- 3 DUTIES
    w.heading("3", "DUTIES");
    w.paragraph("The Employee shall perform the Duties in accordance with this agreement and shall:");
    w.paragraph(
      "devote their full working time, attention, resources and skill as may be necessary for the due and proper " +
      "performance of the Duties to the standard to be expected of a professional performing duties similar to " +
      "the Duties;",
      { x: SUB_X, label: "a.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "ensure that, when performing the Duties, the Employee does not interfere with the activities of " +
      "Transak, its employees, agents, suppliers or customers except as reasonably necessary to carry out the Duties;",
      { x: SUB_X, label: "b.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "ensure that all written Materials given by the Employee to Transak are or were accurate when given, " +
      "and remain accurate and comprehensive in all material respects;",
      { x: SUB_X, label: "c.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "act in Transak's best interests and avoid conflicts of interest and promptly notify Transak of any " +
      "conflict of interest which arises; and",
      { x: SUB_X, label: "d.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "comply with all applicable laws and Transak policies and procedures from time to time insofar as " +
      "they are relevant to the Duties, including all relevant security and code of conduct policies.",
      { x: SUB_X, label: "e.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "Unless they have been specifically authorised to do so by a director of Transak in writing, the Employee shall " +
      "not have any authority to incur any expenditure in the name of or for the account of Transak nor hold " +
      "themselves out as having authority to bind Transak."
    );
    w.paragraph(
      "The Employee's normal place of work is their home address as set out in this letter. The Employee's " +
      "normal working hours are 40 hours per week, Monday to Friday, with such additional hours as may be " +
      "necessary for the proper performance of the Duties."
    );
    w.paragraph(
      "If the Employee is unable to perform the Duties due to illness or injury, the Employee must advise Transak " +
      "as soon as reasonably practicable."
    );

    // ---- 4 SALARY AND EXPENSES
    w.heading("4", "SALARY AND EXPENSES");
    w.paragraph(
      "Provided the Duties are performed in accordance with this agreement, Transak shall pay the Employee " +
      "the Salary."
    );
    w.paragraph(
      "The Salary accrues from day to day and is payable in equal monthly instalments in arrears, on or around " +
      "the last day of each calendar month, subject to deduction of income tax and National Insurance " +
      "contributions and any other deductions required by law."
    );
    w.paragraph(
      "Transak shall reimburse the Employee for all reasonable and properly documented expenses incurred by " +
      "the Employee in the performance of the Duties, in accordance with Transak's expenses policy from time " +
      "to time."
    );
    w.paragraph(
      "Payment in full or in part of the Salary (or any other sums) claimed under section 4 shall be without prejudice " +
      "to any claims or rights of Transak against the Employee in respect of the performance of the Duties."
    );

    // ---- 5 OTHER ACTIVITIES
    w.heading("5", "OTHER ACTIVITIES");
    w.paragraph(
      "During the employment the Employee shall not be engaged, concerned or have any financial interest in " +
      "any capacity in any other business, trade, profession or occupation without the prior written consent of a " +
      "director of Transak, save for passive investments in companies listed on a recognised stock exchange in " +
      "which the Employee holds no more than 3% of any class of shares."
    );

    // ---- 6 ASSIGNMENT AND INVENTIONS
    w.heading("6", "ASSIGNMENT AND INVENTIONS");
    w.paragraph(
      "The Employee hereby absolutely and with full title guarantee assigns to Transak, by way of present " +
      "assignment of present and future rights, title and interest, all Intellectual Property Rights in any and all " +
      "Created Works (“**Assigned Rights**”)."
    );
    w.paragraph(
      "This assignment includes the right to bring and defend any claim or cause of action arising from " +
      "ownership of any of the Assigned Rights whether occurring before, on, or after the date of this " +
      "agreement."
    );
    w.paragraph(
      "To the extent that any future Assigned Rights can be assigned under this section they are so assigned. To the " +
      "extent that they cannot by operation of law be so assigned, the Employee agrees to assign them to Transak on " +
      "their coming into existence."
    );
    w.paragraph("The Employee shall notify Transak in writing of all Inventions promptly on their creation.");
    w.paragraph(
      "The Employee shall whenever requested to do so by Transak and in any event on the termination of this " +
      "agreement, promptly deliver to Transak all Equipment and Materials recording or relating to any part of the " +
      "Created Works and the process of their creation which are in their possession, custody or power (excluding " +
      "Equipment and Materials used by the Employee in the ordinary course of their business)."
    );
    w.paragraph(
      "The Employee shall not register or attempt to register any of the Intellectual Property Rights in the Created " +
      "Works, nor any of the Inventions, unless requested to do so in writing by a director of Transak."
    );
    w.paragraph(
      "The Employee agrees at Transak's cost to do all things which are necessary or desirable for Transak to obtain for " +
      "itself or its nominees the full benefit of this assignment."
    );

    // ---- 7 NON-INFRINGEMENT
    w.heading("7", "NON-INFRINGEMENT");
    w.paragraph("The Employee represents, warrants and undertakes that:");
    w.paragraph(
      "only the Employee shall undertake the work to create any Created Works (and if anyone else does, " +
      "the Employee shall obtain equivalent assignment(s) to this agreement);",
      { x: SUB_X, label: "a.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "none of the Created Works shall copy wholly or substantially from any other work or material and the " +
      "use or exploitation of the Created Works will not in any way violate or infringe any rights of any third " +
      "party;",
      { x: SUB_X, label: "b.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "where any Created Works contain licensed Equipment or Materials, such licences shall be either (i) on " +
      "an open-source basis or (ii) on a world-wide, perpetual, irrevocable and royalty-free basis, and in each " +
      "case shall allow Transak to use and commercialise any Created Works on an uninhibited and " +
      "world-wide commercial basis;",
      { x: SUB_X, label: "c.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "there are no claims (actual or threatened) that the Created Works or any part of them infringe the " +
      "Intellectual Property Rights of any third party; and",
      { x: SUB_X, label: "d.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "the Employee is entitled to enter into this agreement and has not previously assigned any of the Assigned " +
      "Rights or granted any licence to any of the Assigned Rights to any third party or given any permission " +
      "to any third party to use any of the Assigned Rights and the Employee is unaware of any use by any third " +
      "party of the Created Works.",
      { x: SUB_X, label: "e.", labelX: SUB_LABEL_X }
    );

    // ---- 8 MORAL RIGHTS
    w.heading("8", "MORAL RIGHTS");
    w.paragraph("The Employee waives absolutely and irrevocably any Moral Rights in any of the Assigned Rights.");

    // ---- 9 CONFIDENTIAL INFORMATION AND BUSINESS PROPERTY
    w.heading("9", "CONFIDENTIAL INFORMATION AND BUSINESS PROPERTY");
    w.paragraph("All Business Property remains the property of Transak.");
    w.paragraph(
      "The Employee shall not (except in the proper course of their duties), either during term of this agreement or at any " +
      "time afterwards, use or disclose to any third party (and shall use their best endeavours to prevent the " +
      "publication and disclosure of) any Confidential Information. This restriction does not apply to:"
    );
    w.paragraph(
      "any use or disclosure authorised by Transak or as required by law; or",
      { x: SUB_X, label: "a.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "any information which is already in, or comes into, the public domain otherwise than " +
      "through the Employee's unauthorised disclosure.",
      { x: SUB_X, label: "b.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "The Employee will promptly on request return to Transak all and any Business Property in their possession " +
      "and/or control."
    );

    // ---- 10 DATA PROTECTION
    w.heading("10", "DATA PROTECTION");
    w.paragraph(
      "The Employee consents to Transak holding and processing data relating to the Employee for legal, personnel, " +
      "administrative and management purposes and in particular to the processing of any \"sensitive personal data\" " +
      "as defined in Data Protection Laws relating to the Employee including but not limited to:"
    );
    w.paragraph(
      "information on racial or ethnic origin or religious or similar beliefs in order to monitor " +
      "compliance with equal opportunities legislation;",
      { x: SUB_X, label: "a.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "information relating to any criminal proceedings in which the Employee has been involved for " +
      "insurance purposes and in order to comply with legal requirements and obligations to third " +
      "parties.",
      { x: SUB_X, label: "b.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "The Employee consents to Transak making such information available to Transak, regulatory authorities, " +
      "governmental or quasi-governmental organisations and potential purchasers of Transak or any part of its " +
      "business."
    );
    w.paragraph(
      "The Employee consents to the transfer of such information to Transak's business contacts outside the " +
      "European Economic Area in order to further its business interests."
    );
    w.paragraph(
      "The Employee shall comply with Transak's data protection policy when processing personal data relating to " +
      "any employee, worker, customer, client, supplier or agent of Transak."
    );

    // ---- 11 TERMINATION
    w.heading("11", "TERMINATION");
    w.paragraph(
      "Notwithstanding section 2, Transak may terminate this agreement with immediate effect without notice and " +
      "without any liability to make any further payment to the Employee (other than in respect of amounts accrued " +
      "before the termination date) if at any time:"
    );
    w.paragraph("the Employee commits any gross misconduct affecting the business of Transak;", { x: SUB_X, label: "a.", labelX: SUB_LABEL_X });
    w.paragraph(
      "the Employee commits any serious or repeated breach or non-observance of any of the provisions " +
      "of this agreement or refuses or neglects to comply with any reasonable and lawful directions of " +
      "Transak;",
      { x: SUB_X, label: "b.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "the Employee is convicted of any criminal offence (other than an offence under any road traffic " +
      "legislation in the United Kingdom or elsewhere for which a fine or non-custodial penalty is " +
      "imposed);",
      { x: SUB_X, label: "c.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "the Employee is, in the reasonable opinion of Transak, negligent or incompetent in the " +
      "performance of the Duties;",
      { x: SUB_X, label: "d.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "the Employee is declared bankrupt or makes any arrangement with or for the benefit of their " +
      "creditors or has a county court administration order made against them under the County Court " +
      "Act 1984;",
      { x: SUB_X, label: "e.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "the Employee commits any fraud or dishonesty or acts in any manner which in the reasonable " +
      "opinion of Transak brings or is likely to bring the Employee or Transak into disrepute or is " +
      "materially adverse to the interests of Transak; or",
      { x: SUB_X, label: "f.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "the Employee commits a serious breach of Transak's policies and procedures.",
      { x: SUB_X, label: "g.", labelX: SUB_LABEL_X }
    );
    w.paragraph("The rights of Transak under this section 11 are without prejudice to any other rights that it might have at law.");

    // ---- 12 OBLIGATIONS ON TERMINATION
    w.heading("12", "OBLIGATIONS ON TERMINATION");
    w.paragraph("The Employee shall immediately return any Business Property.");
    w.paragraph(
      "The Employee shall irretrievably delete any information relating to the business of Transak stored on any " +
      "magnetic or optical disk or memory, and all matter derived from such sources which is in the Employee's " +
      "possession or under the Employee's control outside the premises or computer systems of Transak."
    );
    w.paragraph(
      "Upon completion, the Employee shall provide a signed statement that they have complied fully with their " +
      "obligations under this section 12."
    );
    w.paragraph(
      "If reasonably requested by Transak for 30 days following the end of the employment for whatever " +
      "reason, the Employee shall at their cost"
    );
    w.paragraph(
      "provide all reasonable assistance to Transak to ensure an orderly handover of the Duties to a " +
      "successor employee; and",
      { x: SUB_X, label: "a.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "ensure that the handover is carried out with the minimum inconvenience and disruption to Transak " +
      "and its business.",
      { x: SUB_X, label: "b.", labelX: SUB_LABEL_X }
    );

    // ---- 13 STATUS
    w.heading("13", "STATUS");
    w.paragraph(
      "The Employee is an employee of Transak and nothing in this agreement shall render or be deemed to " +
      "render the Employee an independent contractor, agent or partner of Transak, and the Employee shall not " +
      "hold themselves out as such."
    );
    w.paragraph(
      "Transak shall deduct income tax and National Insurance contributions from the Salary as required by law " +
      "and shall account for them to HM Revenue and Customs under PAYE."
    );

    // ---- 14 NOTICES
    w.heading("14", "NOTICES");
    w.paragraph(
      "Any notice or other communication given to a party under or in connection with this agreement shall be in " +
      "writing and shall be delivered by hand or sent by email to the other party's email address as notified from " +
      "time to time.",
      { x: SUB_X, label: "a.", labelX: SUB_LABEL_X }
    );
    w.paragraph("Any notice or communication shall be deemed to have been received:", { x: SUB_X, label: "b.", labelX: SUB_LABEL_X });
    w.paragraph("if delivered personally, at the time of delivery;", { x: ROM_X, label: "i.", labelX: ROM_LABEL_X });
    w.paragraph(
      "if sent by email, 1 hour after the time sent unless the sender received an automated message " +
      "that the email has not been delivered.",
      { x: ROM_X, label: "ii.", labelX: ROM_LABEL_X }
    );
    w.paragraph(
      "This clause does not apply to the service of any proceedings or other documents in any legal action or, " +
      "where applicable, any arbitration or other method of dispute resolution.",
      { x: SUB_X, label: "c.", labelX: SUB_LABEL_X }
    );

    // ---- 15 ENTIRE AGREEMENT AND PRE-CONTRACTUAL STATEMENTS
    w.heading("15", "ENTIRE AGREEMENT AND PRE-CONTRACTUAL STATEMENTS");
    w.paragraph(
      "This letter and the Appendix (including any documents referred to in either) is the entire agreement between " +
      "the Employee and Transak relating to the Role and each agrees that:"
    );
    w.paragraph(
      "(unless specifically stated otherwise) they supersede any previous agreement or understanding relating " +
      "to them;",
      { x: SUB_X, label: "a.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "in entering into this agreement neither the Employee nor Transak has relied on any pre-contractual " +
      "statement; and",
      { x: SUB_X, label: "b.", labelX: SUB_LABEL_X }
    );
    w.paragraph(
      "the only remedy available to it/them or arising out of or in connection with any pre-contractual statement " +
      "shall be for breach of contract.",
      { x: SUB_X, label: "c.", labelX: SUB_LABEL_X }
    );
    w.paragraph("Nothing in this agreement shall, however, operate to limit or exclude any liability for fraud.");

    // ---- 16 THIRD PARTY RIGHTS
    w.heading("16", "THIRD PARTY RIGHTS");
    w.paragraph(
      "Except as expressly provided elsewhere in this agreement, a person who is not a party to this agreement " +
      "shall not have any rights under the Contracts (Rights of Third Parties) Act 1999 to enforce any term of this " +
      "agreement. This does not affect any right or remedy of a third party which exists, or is available, apart from " +
      "that Act."
    );
    w.paragraph(
      "The rights of the parties to terminate, rescind or agree any variation, waiver or settlement under this " +
      "agreement are not subject to the consent of any other person."
    );

    // ---- 17 GENERAL
    w.heading("17", "GENERAL");
    w.paragraph(
      "This agreement may only be varied by a document signed by both the Employee and Transak (or their " +
      "authorised representatives)."
    );
    w.paragraph(
      "No failure or delay by the Employee and Transak to exercise any right or remedy, or any partial exercise of " +
      "any right or remedy, under this agreement shall waive that or any other right or remedy."
    );
    w.paragraph(
      "The validity, construction and performance of this agreement shall be governed by and construed in " +
      "accordance with the laws of England and Wales and each of the Employee and Transak irrevocably agree to " +
      "submit to the exclusive jurisdiction of the courts of England and Wales over any claim, dispute or matter " +
      "arising under or in connection with this agreement."
    );

    // ---- 18 OTHER
    w.heading("18", "OTHER");
    w.paragraph("Either party can terminate the employment with 1 month's written notice.");

    // ---- signature page
    w.newPage();
    w.yTop = 72.3;
    w.paragraph("**Please sign below to confirm that this letter records our agreement in relation to the Role.**", { x: M });
    w.yTop = 135.7;
    drawAt("We agree to the above.", M, 144.2);
    w.page.drawImage(samiSig, { x: 59.0, y: PAGE_H - 197.3, width: 71.1, height: 35.9 });
    drawAt("_____________________", M, 196.4);
    drawAt("Signed by Sami Start for and on behalf of Transak Limited", M, 222.9);
    drawAt("I agree to the above.", M, 286.0);
    w.page.drawImage(empSig, { x: 64.3, y: PAGE_H - 355.7, width: 90.6, height: 35.9 });
    drawAt("______________________", M, 361.9);
    drawAt("Signed by", M, 388.4);
    drawMono(person.short, 108.3, 388.4);
    drawAt("Date:", M, 414.8);
    drawMono(b.signedDate, 87.2, 414.8);

    // ---- appendix page
    w.newPage();
    const appTitle = "Appendix";
    drawAt(appTitle, (PAGE_W - bold.widthOfTextAtSize(appTitle, BODY)) / 2, 80.8, bold);
    const rows = [
      ["Start Date", [b.startLong]],
      ["Term", ["Indefinitely, until terminated by either party, or", "superseded by another contracting or employment", "agreement."]],
      ["Role", [`${person.role}.`]],
      ["Duties", wrapMono(person.duties)],
      ["Salary", [`${salaryText} GBP per annum.`]],
      ["Working Hours", ["Full time, 40 hours per week, Monday to Friday."]],
    ];
    let rowY = 116.0;
    for (const [label, valueLines] of rows) {
      drawAt(label, 72.3, rowY + 8.1, bold);
      valueLines.forEach((ln, i) => drawMono(ln, 195.5, rowY + 8.1 + i * 10.5));
      rowY += Math.max(PITCH, valueLines.length * 10.5) + 27.4;
    }

    // ---- per-page DocuSign strip: envelope id top-left, page number bottom-center
    w.pages.forEach((p, i) => {
      p.drawText(`DocuSign Envelope ID: ${envelopeId}`, { x: 17.0, y: PAGE_H - 17.4, font: roman, size: 8, color: BLACK });
      const num = String(i + 1);
      p.drawText(num, { x: (PAGE_W - roman.widthOfTextAtSize(num, 9)) / 2, y: PAGE_H - 752.4, font: roman, size: 9, color: BLACK });
    });

    // ---- metadata: match the original PDFKit.NET / DocuSign fingerprint
    doc.setTitle("Employment Agreement");
    doc.setProducer("PDFKit.NET 21.1.103.20311");
    doc.getInfoDict().set(PDFLib.PDFName.of("CreationDate"), PDFLib.PDFString.of(b.issued));
    doc.getInfoDict().set(PDFLib.PDFName.of("ModDate"), PDFLib.PDFString.of(b.issued));
    PayslipGen.addTrailerId(doc);

    const bytes = await doc.save({ updateMetadata: false, useObjectStreams: false });
    PayslipGen.patchHeaderVersion(bytes, "4"); // the original is PDF 1.4
    return { bytes, filename: `employment agreement - ${person.short} - ${b.company}.pdf`, pages: w.pages.length, envelopeId };
  }

  // Wrap monospace DocuSign field text to the template's ~280pt measure.
  function wrapMono(text) {
    const CHAR_W = 5.46; // Courier/Lucida Console at 9.1pt
    const maxChars = Math.floor(280 / CHAR_W);
    const lines = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const cand = line ? `${line} ${word}` : word;
      if (line && cand.length > maxChars) {
        lines.push(line);
        line = word;
      } else {
        line = cand;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  return { PEOPLE, generateTransakContract };
});
