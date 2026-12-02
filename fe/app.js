/* Auth gate + form wiring. The password is stored only as a SHA-256 hash. */
(function () {
  "use strict";

  const PASSWORD_HASH = "f8e2ab3d8eb8e58edfcb1f0f7c9e8c5831a8ca96c9878f1a0d715de6f87f2012";
  const SESSION_KEY = "payslip-auth";

  const authForm = document.getElementById("auth-form");
  const authError = document.getElementById("auth-error");
  const app = document.getElementById("app");
  const personSelect = document.getElementById("person");
  const companySelect = document.getElementById("company");
  const salaryInput = document.getElementById("salary");
  const eurBalanceInput = document.getElementById("eur-balance");
  const previewBody = document.querySelector("#preview tbody");
  const downloadBtn = document.getElementById("download");

  async function sha256(text) {
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function unlock() {
    authForm.hidden = true;
    app.hidden = false;
    localStorage.setItem(SESSION_KEY, "1"); // persists across browser restarts
  }

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const hash = await sha256(document.getElementById("password").value);
    if (hash === PASSWORD_HASH) {
      unlock();
    } else {
      authError.hidden = false;
    }
  });

  function currentParams() {
    return {
      personId: personSelect.value,
      salaryK: parseFloat(salaryInput.value),
      companyId: companySelect.value,
      months: Number(document.querySelector('input[name="months"]:checked').value),
      eurBalance: parseFloat(eurBalanceInput.value) > 0 ? parseFloat(eurBalanceInput.value) * 1000 : undefined,
    };
  }

  function renderPreview() {
    const { personId, salaryK, months } = currentParams();
    previewBody.innerHTML = "";
    if (!salaryK || salaryK <= 0) return;
    const monthlyGross = Math.round(((salaryK * 1000) / 12) * 100) / 100;
    const [endYear, endMonth] = PayslipGen.lastFullMonth();
    for (const [y, m] of PayslipGen.monthList(endYear, endMonth, months)) {
      const f = PayslipGen.payslipMonth(y, m, monthlyGross, 0);
      const tr = document.createElement("tr");
      tr.innerHTML =
        `<td>${f.label}</td><td>${f.period}</td>` +
        `<td>${PayslipGen.fmt(f.grossMonth)}</td><td>${PayslipGen.fmt(f.taxMonth)}</td>` +
        `<td>${PayslipGen.fmt(f.niMonth)}</td><td>${PayslipGen.fmt(f.netPay)}</td>`;
      previewBody.appendChild(tr);
    }
  }

  function saveBlob(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function savePdf(bytes, filename) {
    saveBlob(new Blob([bytes], { type: "application/pdf" }), filename);
  }

  downloadBtn.addEventListener("click", async () => {
    const params = currentParams();
    if (!params.salaryK || params.salaryK <= 0) return;
    downloadBtn.disabled = true;
    try {
      // One PDF per month, bundled into a zip for download
      const { files, zipName } = await PayslipGen.generatePayslips(params);
      const zip = new JSZip();
      for (const f of files) zip.file(f.filename, f.bytes);
      saveBlob(await zip.generateAsync({ type: "blob" }), zipName);
    } finally {
      downloadBtn.disabled = false;
    }
  });

  const p60Btn = document.getElementById("download-p60");
  p60Btn.addEventListener("click", async () => {
    const params = currentParams();
    if (!params.salaryK || params.salaryK <= 0) return;
    p60Btn.disabled = true;
    try {
      const { bytes, filename } = await P60Gen.generateP60(params);
      savePdf(bytes, filename);
    } finally {
      p60Btn.disabled = false;
    }
  });

  const p60PrevBtn = document.getElementById("download-p60-prev");
  p60PrevBtn.addEventListener("click", async () => {
    const params = currentParams();
    if (!params.salaryK || params.salaryK <= 0) return;
    p60PrevBtn.disabled = true;
    try {
      const { bytes, filename } = await P60Gen.generateP60({ ...params, taxYearEnd: P60Gen.p60TaxYear() - 1 });
      savePdf(bytes, filename);
    } finally {
      p60PrevBtn.disabled = false;
    }
  });

  const statementBtn = document.getElementById("download-statement");
  statementBtn.addEventListener("click", async () => {
    const params = currentParams();
    if (!params.salaryK || params.salaryK <= 0) return;
    statementBtn.disabled = true;
    try {
      const { bytes, filename } = await StatementGen.generateStatement(params);
      savePdf(bytes, filename);
    } finally {
      statementBtn.disabled = false;
    }
  });

  const eurStatementBtn = document.getElementById("download-eur-statement");
  eurStatementBtn.addEventListener("click", async () => {
    const params = currentParams();
    if (!params.salaryK || params.salaryK <= 0) return;
    eurStatementBtn.disabled = true;
    try {
      const { bytes, filename } = await EurStatementGen.generateEurStatement(params);
      savePdf(bytes, filename);
    } finally {
      eurStatementBtn.disabled = false;
    }
  });

  const contractBtn = document.getElementById("download-contract");
  contractBtn.addEventListener("click", async () => {
    const params = currentParams();
    if (!params.salaryK || params.salaryK <= 0) return;
    contractBtn.disabled = true;
    try {
      const { bytes, filename } = await ContractGen.generateContract(params);
      savePdf(bytes, filename);
    } finally {
      contractBtn.disabled = false;
    }
  });

  const letterBtn = document.getElementById("download-letter");
  letterBtn.addEventListener("click", async () => {
    const params = currentParams();
    if (!params.salaryK || params.salaryK <= 0) return;
    letterBtn.disabled = true;
    try {
      const { bytes, filename } = await LetterGen.generateLetter(params);
      savePdf(bytes, filename);
    } finally {
      letterBtn.disabled = false;
    }
  });

  const reportBtn = document.getElementById("download-report");
  reportBtn.addEventListener("click", async () => {
    const { personId } = currentParams();
    reportBtn.disabled = true;
    try {
      const bytes = await ReportGen.generateReport(personId);
      const person = PayslipGen.PEOPLE.find((p) => p.id === personId);
      savePdf(bytes, `Experian Credit Report - ${person.label}.pdf`);
    } finally {
      reportBtn.disabled = false;
    }
  });

  for (const person of PayslipGen.PEOPLE) {
    const option = document.createElement("option");
    option.value = person.id;
    option.textContent = person.label;
    personSelect.appendChild(option);
  }
  for (const company of PayslipGen.COMPANIES) {
    const option = document.createElement("option");
    option.value = company.id;
    option.textContent = company.label;
    companySelect.appendChild(option);
  }

  // ---- tab switching ----
  const tabs = document.querySelectorAll(".tab");
  const panels = { credit: document.getElementById("tab-credit"), insurance: document.getElementById("tab-insurance") };
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => t.classList.toggle("active", t === tab));
      const target = tab.dataset.tab;
      panels.credit.hidden = target !== "credit";
      panels.insurance.hidden = target !== "insurance";
    });
  });

  // ---- insurance form ----
  const bankSelect = document.getElementById("ins-bank");
  for (const bank of InsuranceGen.BANKS) {
    const option = document.createElement("option");
    option.value = bank.id;
    option.textContent = bank.label;
    bankSelect.appendChild(option);
  }
  bankSelect.value = "bcp";

  function setDefaultDates() {
    const start = InsuranceGen.defaultStartDate();
    if (!document.getElementById("ins-start").value) document.getElementById("ins-start").value = start;
  }
  setDefaultDates();

  function insuranceCommonParams() {
    return {
      bankId: bankSelect.value,
      address: document.getElementById("ins-address").value,
      postcode: document.getElementById("ins-postcode").value,
      start: document.getElementById("ins-start").value,
    };
  }

  function insuranceParams() {
    return {
      ...insuranceCommonParams(),
      capital: parseFloat(document.getElementById("ins-mr-capital").value),
      premium: parseFloat(document.getElementById("ins-mr-premium").value),
      area: parseFloat(document.getElementById("ins-area").value),
      baths: parseInt(document.getElementById("ins-baths").value, 10),
    };
  }

  function vidaParams() {
    const { bankId, address, postcode, start } = insuranceCommonParams();
    return {
      bankId,
      address,
      postcode,
      start,
      capital: parseFloat(document.getElementById("ins-vida-capital").value),
      premium: parseFloat(document.getElementById("ins-vida-premium").value),
      years: parseInt(document.getElementById("ins-vida-years").value, 10),
    };
  }

  // prefill the address/postcode from the template defaults
  document.getElementById("ins-address").value = "Travessa de Suas Vilas 76";
  document.getElementById("ins-postcode").value = "4405-789 Vila Nova de Gaia";

  const mrBtn = document.getElementById("download-multirriscos");
  mrBtn.addEventListener("click", async () => {
    mrBtn.disabled = true;
    try {
      const { bytes, filename } = await InsuranceGen.generateMultirriscos(insuranceParams());
      savePdf(bytes, filename);
    } finally {
      mrBtn.disabled = false;
    }
  });

  const vidaBtn = document.getElementById("download-vida");
  vidaBtn.addEventListener("click", async () => {
    vidaBtn.disabled = true;
    try {
      const { bytes, filename } = await InsuranceGen.generateVida(vidaParams());
      savePdf(bytes, filename);
    } finally {
      vidaBtn.disabled = false;
    }
  });
  salaryInput.addEventListener("input", renderPreview);
  personSelect.addEventListener("change", renderPreview);
  companySelect.addEventListener("change", renderPreview);
  document.querySelectorAll('input[name="months"]').forEach((el) => {
    el.addEventListener("change", renderPreview);
  });

  if (localStorage.getItem(SESSION_KEY) === "1") {
    unlock();
  }
  renderPreview();
})();
