/* UK employment contract generator. Builds the document from scratch with
 * pdf-lib (no source template exists): A4, Times New Roman body, justified
 * text, numbered clauses with hanging indents, page footers.
 * Isomorphic: browser (window.ContractGen) and Node.
 *
 * Consistency with the other generators: salary comes from the salary input
 * and is paid monthly in arrears on/around the last day of the month (matching
 * the payslips and statement); employment start date is 1 February 2024, i.e.
 * before the full 2024/25 and 2025/26 tax years shown on the P60s; work is remote from the
 * employee's home address (same address as P60/statement).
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
      const res = await fetch(`${name}?v=4`);
      if (!res.ok) throw new Error(`failed to load ${name}`);
      return res.arrayBuffer();
    };
    root.ContractGen = factory(root.PDFLib, root.fontkit, root.PayslipGen, loadBytes);
  }
})(typeof self !== "undefined" ? self : globalThis, function (PDFLib, fontkit, PayslipGen, loadBytes) {
  "use strict";

  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const MARGIN = 72;
  const BODY = 11;
  const LEADING = 17.5;
  const BLACK = PDFLib.rgb(0, 0, 0);
  const GRAY = PDFLib.rgb(0.35, 0.35, 0.35);

  const START_DATE = "1 February 2024";

  const PEOPLE = [
    {
      id: "joao",
      label: "João Alves",
      fullName: "JOAO MIGUEL DE OLIVEIRA ALVES",
      address: "11 Edward Court, Eden Road, Dunton Green, TN14 5GN",
      jobTitle: "Software Engineer",
      duties: [
        "designing, developing, testing and maintaining the Company's software products and internal systems;",
        "participating in code reviews, technical design discussions and project planning;",
        "providing technical support and documentation for the Company's systems; and",
        "keeping up to date with relevant technologies and industry practices.",
      ],
    },
    {
      id: "francisco",
      label: "Francisco Macedo",
      fullName: "FRANCISCO QUARTIN DE MACEDO",
      address: "301 Bainbrigge Court, 15 Rennie St, Greater London, SE10 0XT",
      jobTitle: "General Partner",
      duties: [
        "managing client relationships and acting as a primary point of contact for the Company's clients;",
        "overseeing the delivery of projects and the day-to-day operations of the Company;",
        "identifying and developing new business opportunities for the Company; and",
        "representing the Company at meetings, negotiations and industry events.",
      ],
    },
  ];

  // ---------------------------------------------------------------- content

  function buildContent(person, company, salaryText) {
    const companyAddr = company.p60Address.join(", ");
    return [
      { h: "1. DEFINITIONS AND INTERPRETATION" },
      { n: "1.1", t: "In this agreement, unless the context otherwise requires: **\"Employment\"** means the Employee's employment with the Company under this agreement; **\"Working Hours\"** means the hours set out in clause 5; **\"Confidential Information\"** means all information of a confidential nature relating to the business, affairs, clients, customers, suppliers, products, software, plans, finances or employees of the Company, in whatever form; and **\"Intellectual Property\"** means all patents, rights to inventions, copyright and related rights, trade marks, business and domain names, rights in designs, database rights and all other intellectual property rights, in each case whether registered or unregistered, anywhere in the world." },
      { n: "1.2", t: "The headings in this agreement are for convenience only and shall not affect its interpretation. References to any statute or statutory provision include any amendment, modification or re-enactment of it. Words importing the singular include the plural and vice versa." },

      { h: "2. COMMENCEMENT AND TERM" },
      { n: "2.1", t: `The Employment commenced on **${START_DATE}** (the \"Commencement Date\") and shall continue unless and until terminated by either party in accordance with clause 18.` },
      { n: "2.2", t: "The Employee's period of continuous employment with the Company began on the Commencement Date. No employment with any previous employer counts towards the Employee's period of continuous employment." },
      { n: "2.3", t: "The first three (3) months of the Employment were a probationary period, during which either party could terminate the Employment by giving one (1) week's written notice. The Company reserves the right to extend the probationary period if it considers this necessary." },

      { h: "3. POSITION AND DUTIES" },
      { n: "3.1", t: `The Employee is employed by the Company in the position of **${person.jobTitle}** and shall report to the Board of Directors of the Company or to such other person as the Company may from time to time direct.` },
      { n: "3.2", t: "The Employee's duties include, without limitation:" },
      ...person.duties.map((d, i) => ({ sub: `(${String.fromCharCode(97 + i)})`, t: d })),
      { n: "3.3", t: "The Employee shall perform such other duties consistent with the position as the Company may reasonably require, and shall comply with all reasonable and lawful instructions of the Company and with the Company's policies and procedures as in force from time to time." },
      { n: "3.4", t: "The Employee shall faithfully and diligently serve the Company and shall at all times act in the best interests of the Company." },

      { h: "4. PLACE OF WORK" },
      { n: "4.1", t: `The Employee's normal place of work is the Employee's home address at **${person.address}**, and the Employee shall work remotely from that address unless otherwise agreed with the Company.` },
      { n: "4.2", t: "The Employee may be required to travel to the Company's offices, client sites or other locations within the United Kingdom or elsewhere as reasonably necessary for the proper performance of the Employee's duties." },
      { n: "4.3", t: "The Employee is responsible for maintaining a suitable working environment at the Employee's home address, including a reliable internet connection. The Company may provide such equipment as it considers necessary for the performance of the Employee's duties, which shall remain the property of the Company." },

      { h: "5. WORKING HOURS" },
      { n: "5.1", t: "The Employee's normal working hours are forty (40) hours per week, Monday to Friday, from 9.00 am to 6.00 pm, with an unpaid lunch break of one (1) hour." },
      { n: "5.2", t: "The Employee may be required to work such additional hours as are reasonably necessary for the proper performance of the Employee's duties. The Employee's salary is deemed to compensate the Employee for any such additional hours and no separate overtime payment shall be made." },
      { n: "5.3", t: "The parties agree that the forty-eight (48) hour limit on average weekly working time under regulation 4(1) of the Working Time Regulations 1998 shall not apply to the Employment. The Employee may withdraw this agreement by giving the Company three (3) months' written notice." },

      { h: "6. SALARY" },
      { n: "6.1", t: `The Company shall pay the Employee a salary of **£${salaryText} per annum** (the \"Salary\"). The Salary accrues from day to day and is payable in twelve (12) equal monthly instalments in arrears, on or around the last day of each calendar month, by bank transfer to such bank account as the Employee shall notify to the Company.` },
      { n: "6.2", t: "The Salary is inclusive of any obligation on the Company to pay statutory sick pay, statutory holiday pay or any other statutory payment in respect of the Employment, save as required by law." },
      { n: "6.3", t: "All payments to the Employee are subject to deduction of income tax and employee National Insurance contributions under the PAYE system and any other deductions required or authorised by law or by this agreement." },
      { n: "6.4", t: "The Company shall review the Salary annually, although the Company is under no obligation to award any increase." },

      { h: "7. EXPENSES" },
      { n: "7.1", t: "The Company shall reimburse the Employee for all reasonable and properly documented expenses wholly, exclusively and necessarily incurred by the Employee in the performance of the Employee's duties, subject to the Employee providing such receipts or other evidence of expenditure as the Company may require and complying with any expenses policy of the Company in force from time to time." },

      { h: "8. HOLIDAY" },
      { n: "8.1", t: "The Employee is entitled to twenty-five (25) days' paid holiday in each holiday year, in addition to the usual public holidays in England and Wales. The Company's holiday year runs from 1 January to 31 December." },
      { n: "8.2", t: "Holiday must be taken at times convenient to the Company and is subject to the prior approval of the Company. The Company may require the Employee to take holiday on particular dates by giving reasonable notice." },
      { n: "8.3", t: "Except with the prior written consent of the Company, holiday may not be carried forward from one holiday year to another and no payment shall be made in lieu of untaken holiday except on termination of the Employment, when the Employee shall be entitled to payment in lieu of any accrued but untaken holiday entitlement for the holiday year in which the Employment terminates." },

      { h: "9. SICKNESS ABSENCE" },
      { n: "9.1", t: "If the Employee is unable to attend work due to sickness or injury, the Employee shall notify the Company as soon as possible and in any event before 9.30 am on the first day of absence, stating the reason for and expected duration of the absence." },
      { n: "9.2", t: "The Employee shall provide a self-certification form for absences of up to seven (7) calendar days and a fit note from a registered medical practitioner for absences of more than seven (7) calendar days." },
      { n: "9.3", t: "Subject to the Employee complying with the Company's notification and evidence requirements, the Employee shall be paid Statutory Sick Pay in accordance with the legislation in force from time to time. The Company may, at its absolute discretion, make payments in excess of Statutory Sick Pay; any such payment shall not create a precedent or entitlement." },

      { h: "10. PENSION" },
      { n: "10.1", t: "The Company shall comply with its obligations under Part 1 of the Pensions Act 2008 and shall, where the Employee is eligible, automatically enrol the Employee into a qualifying workplace pension scheme. Contributions shall be made by the Company and the Employee at the rates required by law from time to time." },

      { h: "11. RIGHT TO WORK" },
      { n: "11.1", t: "The Employee warrants that they are entitled to work in the United Kingdom and shall provide to the Company, on request, such evidence of that entitlement as the Company may require in order to comply with its obligations under the Immigration, Asylum and Nationality Act 2006." },
      { n: "11.2", t: "The Employee shall notify the Company immediately if they cease to be entitled to work in the United Kingdom. If the Employee ceases to be so entitled, the Company may terminate the Employment summarily." },

      { h: "12. HEALTH AND SAFETY" },
      { n: "12.1", t: "The Employee shall comply with the Company's health and safety policies and shall take reasonable care of their own health and safety and that of others who may be affected by their acts or omissions, including while working remotely." },
      { n: "12.2", t: "The Employee shall cooperate with the Company in carrying out any risk assessment of the Employee's home working environment and shall report to the Company any accident, hazard or defect in equipment provided by the Company without undue delay." },

      { h: "13. TRAINING" },
      { n: "13.1", t: "The Employee shall participate in such training and development activities as the Company may reasonably require in connection with the performance of the Employee's duties and the maintenance of any professional knowledge or skills relevant to the position." },

      { h: "14. CONFIDENTIALITY" },
      { n: "14.1", t: "The Employee shall not, either during the Employment or at any time after its termination, use or disclose to any person any Confidential Information, except in the proper performance of the Employee's duties or as required by law or by any regulatory authority." },
      { n: "14.2", t: "The restriction in clause 14.1 shall not apply to information which is or becomes public knowledge other than through a breach of this agreement, or which the Employee is required to disclose by law, or which is protected by the whistleblowing provisions of the Employment Rights Act 1996." },
      { n: "14.3", t: "All documents, records, equipment and other property belonging to the Company or containing Confidential Information which are in the Employee's possession or control shall be returned to the Company immediately on request and in any event on termination of the Employment, and the Employee shall not retain any copies." },

      { h: "15. INTELLECTUAL PROPERTY" },
      { n: "15.1", t: "All Intellectual Property created, made or devised by the Employee (whether alone or jointly with others) in the course of the Employment, or relating to the business of the Company and made using the Company's time, materials or information, shall belong absolutely to the Company to the fullest extent permitted by law, in accordance with sections 39 to 43 of the Patents Act 1977 and section 11 of the Copyright, Designs and Patents Act 1988." },
      { n: "15.2", t: "To the extent that any such Intellectual Property does not vest automatically in the Company, the Employee hereby assigns it to the Company by way of present and future assignment, and waives in favour of the Company all moral rights under Chapter IV of Part I of the Copyright, Designs and Patents Act 1988 in any works created by the Employee in the course of the Employment." },
      { n: "15.3", t: "The Employee shall, at the Company's request and expense, execute such documents and do such things as the Company may reasonably require to vest, perfect, maintain, defend or enforce any such Intellectual Property." },

      { h: "16. DATA PROTECTION" },
      { n: "16.1", t: "The Company shall process personal data relating to the Employee in accordance with the UK General Data Protection Regulation, the Data Protection Act 2018 and the Company's privacy notice as in force from time to time, for purposes connected with the Employment, including payroll, benefits administration, performance management and compliance with legal obligations." },
      { n: "16.2", t: "The Employee shall comply with the Company's data protection and information security policies when handling personal data belonging to or held by the Company, its clients or its suppliers." },

      { h: "17. OTHER EMPLOYMENT AND CONFLICTS OF INTEREST" },
      { n: "17.1", t: "During the Employment, the Employee shall not, without the prior written consent of the Company, be employed, engaged, concerned or interested in any other business, trade, profession or occupation, whether paid or unpaid, which is or may be in competition with the Company or which may interfere with the proper performance of the Employee's duties." },
      { n: "17.2", t: "The Employee shall promptly disclose to the Company any interest, direct or indirect, which conflicts or may conflict with the interests of the Company." },

      { h: "18. TERMINATION AND NOTICE" },
      { n: "18.1", t: "Following the expiry of the probationary period referred to in clause 2.3, either party may terminate the Employment by giving to the other not less than **one (1) month's** written notice." },
      { n: "18.2", t: "The Company may terminate the Employment immediately and without notice or payment in lieu of notice if the Employee is guilty of gross misconduct, commits a serious or persistent breach of this agreement, is convicted of a criminal offence relevant to the Employment, becomes bankrupt or is disqualified from acting as a director, or conducts themselves in a manner likely to bring the Company into serious disrepute." },
      { n: "18.3", t: "The Company may, at its discretion, terminate the Employment at any time with immediate effect by paying the Employee a sum in lieu of the notice to which the Employee would otherwise be entitled under clause 18.1, equal to the Salary which the Employee would have received during that notice period, less deductions for tax and National Insurance." },
      { n: "18.4", t: "During any period of notice, the Company may require the Employee not to attend work and not to perform any duties (garden leave), while the Employee remains bound by the terms of this agreement, including the duties of fidelity and confidentiality." },
      { n: "18.5", t: "On termination of the Employment, howsoever arising, the Employee shall immediately return to the Company all property, equipment, documents, records and Confidential Information belonging to the Company, and shall resign from any office held in the Company if so required." },

      { h: "19. DISCIPLINARY PROCEDURE" },
      { n: "19.1", t: "The Company's disciplinary procedure, as amended from time to time, applies to the Employment. It does not form part of this agreement and has no contractual effect. The Company shall have regard to the ACAS Code of Practice on Disciplinary and Grievance Procedures." },
      { n: "19.2", t: "Any disciplinary decision may be appealed in writing to a director of the Company within five (5) working days of the decision being communicated to the Employee." },

      { h: "20. GRIEVANCE PROCEDURE" },
      { n: "20.1", t: "If the Employee wishes to raise a grievance relating to the Employment, the Employee should do so in writing to a director of the Company. The Company shall consider the grievance and respond within a reasonable time, having regard to the ACAS Code of Practice on Disciplinary and Grievance Procedures." },

      { h: "21. COLLECTIVE AGREEMENTS" },
      { n: "21.1", t: "There is no collective agreement which directly affects the terms and conditions of the Employment." },

      { h: "22. ENTIRE AGREEMENT AND VARIATION" },
      { n: "22.1", t: "This agreement constitutes the entire agreement between the parties in relation to the Employment and supersedes all previous agreements, arrangements and understandings between them, whether written or oral. Each party acknowledges that it has not relied on any representation not expressly set out in this agreement." },
      { n: "22.2", t: "No variation of this agreement shall be effective unless it is in writing and signed by or on behalf of both parties." },

      { h: "23. SEVERABILITY" },
      { n: "23.1", t: "If any provision of this agreement is or becomes invalid, illegal or unenforceable, it shall be deemed modified to the minimum extent necessary to make it valid, legal and enforceable. If such modification is not possible, the relevant provision shall be deemed deleted, and the validity and enforceability of the remainder of this agreement shall not be affected." },

      { h: "24. THIRD PARTY RIGHTS" },
      { n: "24.1", t: "A person who is not a party to this agreement shall have no rights under the Contracts (Rights of Third Parties) Act 1999 to enforce any term of this agreement." },

      { h: "25. NOTICES" },
      { n: "25.1", t: "Any notice given under this agreement shall be in writing and shall be deemed duly given if delivered by hand, sent by prepaid first-class post or sent by email to, in the case of the Company, its registered office address or such address as it shall notify to the Employee and, in the case of the Employee, the Employee's address as set out in this agreement or such address as the Employee shall notify to the Company." },
      { n: "25.2", t: "A notice delivered by hand shall be deemed given when delivered; a notice sent by prepaid first-class post shall be deemed given on the second working day after posting; and a notice sent by email shall be deemed given at the time of transmission, provided no notification of non-delivery is received." },

      { h: "26. GOVERNING LAW AND JURISDICTION" },
      { n: "26.1", t: "This agreement and any dispute or claim arising out of or in connection with it or its subject matter shall be governed by and construed in accordance with the law of England and Wales." },
      { n: "26.2", t: "The parties irrevocably agree that the courts and employment tribunals of England and Wales shall have exclusive jurisdiction to settle any dispute or claim arising out of or in connection with this agreement." },
    ];
  }

  // ------------------------------------------------------------ typesetting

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
      this.yTop = MARGIN;
    }

    width(word, size) {
      return (word.bold ? this.bold : this.roman).widthOfTextAtSize(word.w, size);
    }

    ensureSpace(height) {
      if (this.yTop + height > PAGE_H - MARGIN) this.newPage();
    }

    // Draws a wrapped, justified paragraph. x is the text block left edge;
    // label (e.g. "6.1") is drawn at the margin for hanging indent.
    paragraph(text, { x = MARGIN + 30, label = null, size = BODY, spaceBefore = 0, spaceAfter = 7 } = {}) {
      const words = spansToWords(parseMarkup(text));
      const maxW = PAGE_W - MARGIN - x;
      const spaceW = this.roman.widthOfTextAtSize(" ", size);

      const lines = [];
      let line = [];
      let lineW = 0;
      for (const word of words) {
        const ww = this.width(word, size);
        const extra = line.length ? spaceW : 0;
        if (line.length && lineW + extra + ww > maxW) {
          lines.push({ words: line, w: lineW });
          line = [word];
          lineW = ww;
        } else {
          line.push(word);
          lineW += extra + ww;
        }
      }
      if (line.length) lines.push({ words: line, w: lineW, last: true });

      // split across pages with basic widow/orphan control
      let i = 0;
      let first = true;
      while (i < lines.length) {
        const remaining = lines.length - i;
        const avail = Math.floor((PAGE_H - MARGIN - this.yTop - (first ? spaceBefore : 0)) / LEADING);
        let take = Math.min(avail, remaining);
        if (take < remaining) {
          if (remaining - take === 1) take -= 1; // don't leave a single widow line
          if (take < 2) {
            this.newPage();
            continue;
          }
        }
        if (first && spaceBefore) this.yTop += spaceBefore;
        const chunk = lines.slice(i, i + take);
        chunk.forEach((ln, j) => {
          const isLastOfPara = i + j === lines.length - 1;
          this.drawLine(ln, x, maxW, size, !isLastOfPara, first && j === 0 ? label : null);
        });
        i += take;
        first = false;
        if (i < lines.length) this.newPage();
      }
      this.yTop += spaceAfter;
    }

    drawLine(ln, x, maxW, size, justify, label) {
      const baseline = PAGE_H - (this.yTop + size);
      if (label) {
        this.page.drawText(label, { x: MARGIN, y: baseline, font: this.roman, size, color: BLACK });
      }
      const gaps = ln.words.length - 1;
      // ln.w includes normal-width spaces (used for wrapping); justification
      // must distribute (maxW - words-only width) across the gaps
      const wordsW = ln.words.reduce((s, wd) => s + this.width(wd, size), 0);
      const spaceW = justify && gaps > 0
        ? (maxW - wordsW) / gaps
        : this.roman.widthOfTextAtSize(" ", size);
      let cx = x;
      for (const word of ln.words) {
        this.page.drawText(word.w, {
          x: cx, y: baseline,
          font: word.bold ? this.bold : this.roman, size, color: BLACK,
        });
        cx += this.width(word, size) + spaceW;
      }
      this.yTop += LEADING;
    }

    heading(text, { spaceBefore = 16, spaceAfter = 9 } = {}) {
      this.ensureSpace(spaceBefore + BODY + LEADING * 2);
      this.yTop += spaceBefore;
      const baseline = PAGE_H - (this.yTop + BODY);
      this.page.drawText(text, { x: MARGIN, y: baseline, font: this.bold, size: BODY + 0.5, color: BLACK });
      this.yTop += BODY + spaceAfter;
    }

    centered(text, size, useBold, spaceBefore, spaceAfter) {
      this.yTop += spaceBefore;
      const font = useBold ? this.bold : this.roman;
      const w = font.widthOfTextAtSize(text, size);
      const baseline = PAGE_H - (this.yTop + size);
      this.page.drawText(text, { x: (PAGE_W - w) / 2, y: baseline, font, size, color: BLACK });
      this.yTop += size + spaceAfter;
    }

    rule(spaceBefore, spaceAfter) {
      this.yTop += spaceBefore;
      this.page.drawLine({
        start: { x: MARGIN, y: PAGE_H - this.yTop },
        end: { x: PAGE_W - MARGIN, y: PAGE_H - this.yTop },
        thickness: 0.7, color: BLACK,
      });
      this.yTop += spaceAfter;
    }
  }

  // ------------------------------------------------------------- generation

  async function generateContract({ personId, salaryK, companyId }) {
    const person = PEOPLE.find((p) => p.id === personId);
    if (!person) throw new Error(`unknown person: ${personId}`);
    // Transak has its own agreement: the real DocuSign consultancy letter,
    // rebuilt as a full-time employment contract (see contract-transak.js).
    // "light" is the same legal entity under its pre-rename name (Light
    // Technology Limited -> Transak Limited, Oct 2023): same agreement with
    // the old letterhead and a pre-rename start date.
    if (companyId === "transak" || companyId === "light") {
      const gen =
        typeof module !== "undefined" && module.exports
          ? require("./contract-transak.js")
          : (typeof self !== "undefined" ? self : globalThis).TransakContractGen;
      return gen.generateTransakContract({ personId, salaryK, brand: companyId });
    }
    const company = PayslipGen.COMPANIES.find((c) => c.id === companyId) || PayslipGen.COMPANIES[0];
    const salaryText = Math.round(salaryK * 1000).toLocaleString("en-GB");
    const companyAddr = company.p60Address.join(", ");

    const [romanBytes, boldBytes] = await Promise.all([
      loadBytes("TimesNewRomanPSMT.ttf"),
      loadBytes("TimesNewRomanPS-BoldMT.ttf"),
    ]);
    const doc = await PDFLib.PDFDocument.create({ updateMetadata: false });
    doc.registerFontkit(fontkit);
    const roman = await doc.embedFont(romanBytes, { subset: true });
    const bold = await doc.embedFont(boldBytes, { subset: true });

    const w = new Writer(doc, roman, bold);

    // Title block
    w.centered("EMPLOYMENT CONTRACT", 20, true, 24, 10);
    w.rule(2, 14);
    w.centered("between", BODY, false, 0, 4);
    w.centered(company.label.toUpperCase(), 13, true, 2, 2);
    w.centered(`of ${companyAddr}`, BODY, false, 0, 2);
    w.centered("(the \"Company\")", BODY, false, 0, 6);
    w.centered("and", BODY, false, 0, 4);
    w.centered(person.fullName, 13, true, 2, 2);
    w.centered(`of ${person.address}`, BODY, false, 0, 2);
    w.centered("(the \"Employee\")", BODY, false, 0, 8);
    w.rule(2, 12);
    w.paragraph(
      `This employment contract (the \"agreement\") is dated **${START_DATE}** and sets out the terms and conditions of the Employee's employment with the Company. It constitutes the written statement of employment particulars required by section 1 of the Employment Rights Act 1996.`,
      { x: MARGIN, spaceAfter: 4 }
    );

    for (const block of buildContent(person, company, salaryText)) {
      if (block.h) {
        w.heading(block.h);
      } else if (block.sub) {
        w.paragraph(block.t, { x: MARGIN + 58, label: block.sub, spaceAfter: 4 });
      } else {
        w.paragraph(block.t, { label: block.n });
      }
    }

    // Signature block on its own page, as is conventional for execution
    w.newPage();
    w.heading("SIGNATURES");
    w.paragraph(
      "In witness whereof, the parties have executed this agreement on the date first written above, intending to be legally bound.",
      { label: null, x: MARGIN, spaceAfter: 14 }
    );
    const sigLine = (label, value) => {
      w.ensureSpace(LEADING * 2);
      const baseline = PAGE_H - (w.yTop + BODY);
      w.page.drawText(label, { x: MARGIN, y: baseline, font: roman, size: BODY, color: BLACK });
      const labelW = roman.widthOfTextAtSize(label, BODY);
      const lineX0 = MARGIN + labelW + 6;
      const lineX1 = PAGE_W - MARGIN - 160;
      if (value) {
        w.page.drawText(value, { x: lineX0 + 4, y: baseline, font: bold, size: BODY, color: BLACK });
      }
      w.page.drawLine({
        start: { x: lineX0, y: baseline - 2.5 },
        end: { x: lineX1, y: baseline - 2.5 },
        thickness: 0.6, color: BLACK,
      });
      w.yTop += LEADING + 4;
    };

    w.paragraph(`**SIGNED for and on behalf of ${company.label}:**`, { x: MARGIN, spaceAfter: 10 });
    sigLine("Signature:", null);
    sigLine("Name:", null);
    sigLine("Title:", null);
    sigLine("Date:", null);
    w.yTop += 12;
    w.paragraph("**SIGNED by the Employee:**", { x: MARGIN, spaceAfter: 10 });
    sigLine("Signature:", null);
    sigLine("Name:", person.fullName);
    sigLine("Date:", null);

    // Footers
    const n = w.pages.length;
    w.pages.forEach((p, i) => {
      const text = `Page ${i + 1} of ${n}`;
      const fw = roman.widthOfTextAtSize(text, 8.5);
      p.drawText(text, { x: (PAGE_W - fw) / 2, y: 36, font: roman, size: 8.5, color: GRAY });
    });

    // Look like a Word-exported PDF issued a few days before the start date
    doc.setTitle(`Employment Contract - ${person.label} - ${company.label}`);
    doc.setCreator("Microsoft® Word for Microsoft 365");
    doc.setProducer("Microsoft® Word for Microsoft 365");
    const issued = "D:20240128101500+00'00'";
    doc.getInfoDict().set(PDFLib.PDFName.of("CreationDate"), PDFLib.PDFString.of(issued));
    doc.getInfoDict().set(PDFLib.PDFName.of("ModDate"), PDFLib.PDFString.of(issued));
    PayslipGen.addTrailerId(doc);

    const bytes = await doc.save({ updateMetadata: false });
    return { bytes, filename: `employment contract - ${person.label} - ${company.label}.pdf`, pages: n };
  }

  return { PEOPLE, generateContract };
});
