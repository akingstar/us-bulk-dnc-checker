"use strict";
const $ = id => document.getElementById(id);
let leadData = null;
let listData = [];

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(DNCCore.parseCSV(reader.result));
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

$("leads").addEventListener("change", async e => {
  leadData = null;
  const file = e.target.files[0];
  if (!file) return;
  try {
    leadData = await readFile(file);
    const select = $("phoneColumn");
    select.innerHTML = "";
    leadData.headers.forEach(h => {
      const option = document.createElement("option");
      option.value = h;
      option.textContent = h;
      select.appendChild(option);
    });
    const detected = DNCCore.findPhoneColumn(leadData.headers);
    if (detected) select.value = detected;
    $("status").textContent = `${leadData.records.length} lead rows loaded.`;
  } catch {
    $("status").textContent = "Could not read lead CSV.";
  }
});

$("lists").addEventListener("change", async e => {
  listData = [];
  try {
    for (const file of e.target.files) {
      const data = await readFile(file);
      const column = DNCCore.findPhoneColumn(data.headers);
      if (column) listData.push({ name: file.name, rows: data.records, column });
    }
    $("listInfo").textContent = `${listData.length} usable suppression datasets loaded.`;
  } catch {
    $("listInfo").textContent = "A suppression CSV could not be read.";
  }
});

function downloadCSV(name, rows, originalHeaders = []) {
  const extra = [
    "NORMALIZED_PHONE", "CHECK_STATUS", "MATCHED_LISTS"
  ];
  const headers = [...new Set([
    ...originalHeaders,
    ...rows.flatMap(r => Object.keys(r)),
    ...extra.filter(h => rows.some(r => Object.hasOwn(r, h)))
  ])];

  const quote = value =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;
  const content = [
    headers.map(quote).join(","),
    ...rows.map(row => headers.map(h => quote(row[h])).join(","))
  ].join("\r\n");

  const url = URL.createObjectURL(
    new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.className = "download";
  a.textContent = `Download ${name} (${rows.length})`;
  $("downloads").appendChild(a);
}

$("run").addEventListener("click", () => {
  $("downloads").innerHTML = "";
  if (!leadData || !leadData.records.length) {
    $("status").textContent = "Upload a valid lead CSV first.";
    return;
  }

  const column = $("phoneColumn").value;
  if (!column) {
    $("status").textContent = "Select the phone number column.";
    return;
  }

  const lists = {};
  listData.forEach((data, i) => {
    lists[`${data.name}_${i}`] = data;
  });

  $("status").textContent = "Screening...";
  const started = performance.now();
  const result = DNCCore.scrub(leadData.records, column, lists);
  const elapsed = Math.round(performance.now() - started);

  $("total").textContent = leadData.records.length;
  $("matched").textContent = result.match.length;
  $("nomatch").textContent = result.noMatch.length;
  $("review").textContent = result.review.length;

  const headers = leadData.headers;
  downloadCSV("DNC_MATCH.csv", result.match, headers);
  downloadCSV("NO_MATCH_IN_LOADED_LISTS.csv", result.noMatch, headers);
  downloadCSV("REVIEW_REQUIRED.csv", result.review, headers);
  downloadCSV("DUPLICATES.csv", result.duplicates, headers);
  downloadCSV("FULL_REPORT.csv", result.fullReport, headers);

  $("status").textContent =
    `Screening completed: ${result.fullReport.length} rows in ${elapsed} ms. ` +
    `${result.duplicates.length} duplicates. Review dataset coverage before calling.`;
});
