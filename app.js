"use strict";
const $ = id => document.getElementById(id);
const DB_KEY = "usBulkDncChecker.clients.v2";
const AUDIT_KEY = "usBulkDncChecker.auditHistory.v1";
let leadData = null;
let listData = [];
let database = loadDatabase();
let auditHistory = loadAuditHistory();

function loadAuditHistory() {
  try {
    const value = JSON.parse(localStorage.getItem(AUDIT_KEY) || "[]");
    const checked = DNCCore.validateAuditHistory(value, 100);
    if (!checked.valid) {
      console.warn("Stored audit history rejected:", checked.errors);
      return [];
    }
    if (checked.rejected)
      console.warn(`Discarded ${checked.rejected} invalid audit record(s).`);
    return checked.history;
  } catch {
    return [];
  }
}

function saveAuditHistory(candidate) {
  try {
    const checked = DNCCore.validateAuditHistory(candidate, 100);
    if (!checked.valid) return false;
    localStorage.setItem(AUDIT_KEY, JSON.stringify(checked.history));
    auditHistory = checked.history;
    refreshAuditHistoryInfo();
    return true;
  } catch {
    return false;
  }
}

function refreshAuditHistoryInfo() {
  const node = $("auditHistoryInfo");
  if (node) {
    node.textContent =
      `${auditHistory.length} local audit record(s) saved. Maximum: 100.`;
  }
}


function loadDatabase() {
  try {
    const value = JSON.parse(localStorage.getItem(DB_KEY) || "{}");
    const checked = DNCCore.validateDatabase(value);
    if (!checked.valid) {
      console.warn("Stored DNC database rejected:", checked.errors);
      return {};
    }
    return checked.database;
  } catch {
    return {};
  }
}

function saveDatabase() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(database));
    $("dbInfo").textContent = "Local database saved in this browser.";
    return true;
  } catch {
    $("dbInfo").textContent =
      "Browser storage limit reached. Export your suppression CSV files for backup.";
    return false;
  }
}

function clientName() {
  const raw = $("clientName").value.trim() || "Default";
  const checked = DNCCore.validateClientName(raw);
  if (!checked.valid) {
    $("listInfo").textContent = checked.error + ". Dataset import cancelled.";
    return null;
  }
  return checked.name;
}

function refreshClients() {
  const select = $("clientFilter");
  const current = select.value;
  const names = [...new Set(["Default", ...Object.keys(database)])].sort();
  select.innerHTML = "";
  names.forEach(name => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  });
  if (names.includes(current)) select.value = current;
  refreshDatabaseInfo();
}

function refreshScreeningPreflight() {
  const node = $("preflightInfo");
  if (!node) return;

  const client = $("clientFilter").value || "Default";
  const lists = database[client] || [];
  const result = DNCCore.evaluateScreeningPreflight(lists);

  if (!result.valid) {
    node.textContent = "Preflight unavailable: selected datasets are invalid.";
    return;
  }

  const lines = [
    `Preflight for ${client}: ${result.datasetCount} local dataset(s), ` +
      `${result.uniqueNumbers.toLocaleString()} unique valid number(s).`,
    ...result.warnings.map(message => `WARNING: ${message}`)
  ];
  node.textContent = lines.join("\n");
}

function refreshDatasetOptions() {
  const select = $("datasetToDelete");
  const selectedClient = $("clientFilter").value;
  const datasets = database[selectedClient] || [];
  const previous = select.value;
  select.innerHTML = "";

  if (!datasets.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No saved datasets";
    select.appendChild(option);
  } else {
    datasets.forEach(item => {
      const option = document.createElement("option");
      option.value = item.name;
      option.textContent = item.name;
      select.appendChild(option);
    });
    if (datasets.some(item => item.name === previous))
      select.value = previous;
  }

  $("deleteDataset").disabled = !datasets.length;
  refreshScreeningPreflight();
}

function refreshDatabaseInfo() {
  const count = Object.values(database).reduce((sum, lists) =>
    sum + (Array.isArray(lists) ? lists.length : 0), 0);
  $("dbInfo").textContent =
    `${count} saved suppression dataset(s) across ${Object.keys(database).length} client(s).`;
}

function readFile(file) {
  const maxBytes = 25 * 1024 * 1024;
  if (!file || file.size > maxBytes)
    return Promise.reject(new Error("CSV file exceeds the 25 MB limit"));

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try { resolve(DNCCore.parseCSV(reader.result)); }
      catch (error) { reject(error); }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

$("leads").addEventListener("change", async e => {
  leadData = null;
  const file = e.target.files[0];
  if (!file) return;
  $("status").textContent = "Reading lead CSV...";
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
    const detected = DNCCore.findPhoneColumn(leadData.headers, leadData.records);
    if (detected) select.value = detected;
    $("status").textContent =
      `${leadData.records.length.toLocaleString()} lead rows loaded.`;
  } catch (error) {
    $("status").textContent = error.message || "Could not read lead CSV.";
  }
});

$("lists").addEventListener("change", async e => {
  listData = [];
  const client = clientName();
  if (!client) return;
  $("listInfo").textContent = "Importing suppression datasets...";
  try {
    for (const file of e.target.files) {
      const data = await readFile(file);
      const column = DNCCore.findPhoneColumn(data.headers, data.records);
      if (column) listData.push({
        name: file.name,
        client,
        rows: data.records,
        column,
        metadata: {
          sourceName: $("sourceName").value.trim(),
          sourceType: $("sourceType").value,
          jurisdiction: $("jurisdiction").value.trim(),
          effectiveDate: $("effectiveDate").value,
          reviewBy: $("reviewBy").value,
          notes: $("sourceNotes").value.trim()
        },
        quality: DNCCore.inspectDataset(data.records, column)
      });
    }

    const previousDatabase = database;
    const updated = DNCCore.upsertClientDatasets(
      database, client, listData
    );
    if (!updated.valid)
      throw new Error(updated.errors.join("; "));

    database = updated.database;
    if (!saveDatabase()) {
      database = previousDatabase;
      throw new Error(
        "Browser storage could not save the imported datasets. Existing data was preserved."
      );
    }

    listData = database[client] || [];
    refreshClients();
    $("clientFilter").value = client;
    refreshDatasetOptions();
    const qualitySummary = listData.map(item => {
      const q = item.quality;
      return `${item.name}: ${q.uniquePhones.toLocaleString()} unique, ` +
        `${q.invalidRows.toLocaleString()} invalid, ` +
        `${q.blankRows.toLocaleString()} blank, ` +
        `${q.duplicateRows.toLocaleString()} duplicate`;
    });
    $("listInfo").textContent =
      `${listData.length} dataset(s) imported for client "${client}". ` +
      qualitySummary.join(" | ");
  } catch (error) {
    $("listInfo").textContent =
      error.message || "A suppression CSV could not be read.";
  }
});


function downloadAudit(name, audit) {
  const blob = new Blob([JSON.stringify(audit, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.className = "download";
  a.textContent = `Download ${name}`;
  $("downloads").appendChild(a);
}


function exportAuditHistory() {
  const checked = DNCCore.validateAuditHistory(auditHistory, 100);
  if (!checked.valid) {
    $("status").textContent = "Audit history validation failed; export cancelled.";
    return;
  }

  const records = checked.history;
  const blob = new Blob([JSON.stringify({
    application: "US Bulk DNC Checker",
    exportTimeUTC: new Date().toISOString(),
    recordCount: records.length,
    records,
    note: "Validated local screening summaries only. Lead phone numbers and unapproved fields are excluded. This is not legal clearance to call."
  }, null, 2)], { type: "application/json" });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "DNC_LOCAL_AUDIT_HISTORY.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("exportAuditHistory").addEventListener("click", () => {
  exportAuditHistory();
  $("status").textContent = "Local audit history export created.";
});

$("clearAuditHistory").addEventListener("click", () => {
  if (!auditHistory.length) {
    $("status").textContent = "There is no saved audit history to clear.";
    return;
  }

  if (!confirm(
    `Permanently clear all ${auditHistory.length} local audit record(s)? ` +
    "Export the history first if you may need it."
  )) return;

  try {
    localStorage.removeItem(AUDIT_KEY);
    auditHistory = [];
    refreshAuditHistoryInfo();
    $("status").textContent = "Local audit history cleared.";
  } catch {
    $("status").textContent = "Could not clear audit history from browser storage.";
  }
});

function downloadCSV(name, rows, originalHeaders = []) {
  const extra = ["NORMALIZED_PHONE", "CHECK_STATUS", "MATCHED_LISTS"];
  const headers = [...new Set([
    ...originalHeaders,
    ...rows.flatMap(r => Object.keys(r)),
    ...extra.filter(h => rows.some(r => Object.hasOwn(r, h)))
  ])];
  const quote = value =>
    `"${DNCCore.safeCSVValue(value).replace(/"/g, '""')}"`;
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
  a.textContent = `Download ${name} (${rows.length.toLocaleString()})`;
  $("downloads").appendChild(a);
}

$("deleteClient").addEventListener("click", () => {
  const client = $("clientFilter").value;

  if (client === "Default") {
    $("listInfo").textContent = "The Default client cannot be deleted.";
    return;
  }

  const count = (database[client] || []).length;
  if (!count) {
    $("listInfo").textContent = "This client has no saved datasets.";
    return;
  }

  if (!confirm(
    `Permanently delete client "${client}" and all ${count} saved dataset(s)? ` +
    "Export a client backup first if you may need this data later."
  )) return;

  const previous = database;
  const result = DNCCore.removeClient(database, client);

  if (!result.valid || !result.removed) {
    $("listInfo").textContent =
      result.errors?.join("; ") || "Client was not found; nothing was deleted.";
    return;
  }

  database = result.database;
  if (!saveDatabase()) {
    database = previous;
    $("listInfo").textContent =
      "Storage save failed. Client deletion was rolled back.";
    return;
  }

  refreshClients();
  $("clientFilter").value = "Default";
  listData = database.Default || [];
  refreshDatasetOptions();
  $("deleteClient").disabled = false;
  $("listInfo").textContent =
    `Deleted client "${client}" and ${result.removedDatasets} dataset(s). ` +
    "Other clients were preserved.";
});

$("clientFilter").addEventListener("change", () => {
  listData = database[$("clientFilter").value] || [];
  refreshDatasetOptions();
  $("listInfo").textContent =
    `${listData.length} saved dataset(s) selected for ${$("clientFilter").value}.`;
});

$("deleteDataset").addEventListener("click", () => {
  const client = $("clientFilter").value;
  const datasetName = $("datasetToDelete").value;
  if (!datasetName) {
    $("listInfo").textContent = "Select a saved dataset first.";
    return;
  }

  if (!confirm(`Delete dataset "${datasetName}" from client "${client}"?`))
    return;

  const previous = database;
  const result = DNCCore.removeClientDataset(database, client, datasetName);
  if (!result.valid || !result.removed) {
    $("listInfo").textContent =
      result.errors?.join("; ") || "Dataset was not found; nothing was deleted.";
    return;
  }

  database = result.database;
  if (!saveDatabase()) {
    database = previous;
    $("listInfo").textContent =
      "Storage save failed. The dataset deletion was rolled back.";
    return;
  }

  listData = database[client] || [];
  refreshClients();
  refreshDatasetOptions();
  $("listInfo").textContent =
    `Deleted "${datasetName}" from "${client}". Other clients were not changed.`;
});

$("exportDatabase").addEventListener("click", () => {
  const checked = DNCCore.validateDatabase(database);
  if (!checked.valid) {
    $("status").textContent = "Database validation failed. Export cancelled.";
    return;
  }
  const backup = {
    format: "us-bulk-dnc-checker",
    version: 1,
    exportedAt: new Date().toISOString(),
    database: checked.database
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "DNC_LOCAL_DATABASE_BACKUP.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$("exportClientDatabase").addEventListener("click", () => {
  const client = $("clientFilter").value;
  const result = DNCCore.exportClientDatabase(database, client);

  if (!result.valid) {
    $("status").textContent =
      `Client backup not created: ${result.errors.join("; ")}`;
    return;
  }

  const safeClient = client.replace(/[^a-z0-9_-]+/gi, "_");
  const blob = new Blob([JSON.stringify(result.backup, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeClient}_DNC_DATABASE_BACKUP.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  $("status").textContent =
    `Client-only backup created for "${client}" ` +
    `(${database[client].length} dataset(s)). Keep this file secure.`;
});

$("importClientDatabase").addEventListener("change", async e => {
  const file = e.target.files[0];
  if (!file) return;

  const targetClient = $("clientFilter").value;
  const previous = database;

  try {
    if (file.size > 50 * 1024 * 1024)
      throw new Error("Client backup exceeds 50 MB limit");

    const backup = JSON.parse(await file.text());
    const result = DNCCore.restoreClientDatabase(
      database, backup, targetClient
    );

    if (!result.valid)
      throw new Error(result.errors.join("; "));

    if (!confirm(
      `Replace all ${targetClient} datasets with ` +
      `${result.datasetCount} dataset(s) from this backup? ` +
      `Other clients will remain unchanged.`
    )) {
      $("status").textContent = "Client backup restore cancelled.";
      return;
    }

    database = result.database;
    if (!saveDatabase()) {
      database = previous;
      throw new Error(
        "Browser storage could not save the restore. Existing data was preserved."
      );
    }

    refreshClients();
    $("clientFilter").value = targetClient;
    listData = database[targetClient] || [];
    refreshDatasetOptions();

    $("status").textContent =
      `Restored ${result.datasetCount} dataset(s) into "${targetClient}". ` +
      "Other clients were not changed.";
  } catch (error) {
    database = previous;
    $("status").textContent =
      `Client backup rejected: ${error.message || "invalid backup"}. ` +
      "Existing data was preserved.";
  }

  e.target.value = "";
});

$("importDatabase").addEventListener("change", async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 50 * 1024 * 1024)
      throw new Error("Backup exceeds 50 MB limit");

    const imported = JSON.parse(await file.text());
    const checked = DNCCore.validateDatabase(imported);
    if (!checked.valid)
      throw new Error(checked.errors.join("; "));

    // All-or-nothing restore: do not merge a partially valid backup.
    const previous = database;
    database = checked.database;
    if (!saveDatabase()) {
      database = previous;
      throw new Error("Browser storage could not save the restored database");
    }

    refreshClients();
    listData = database[$("clientFilter").value] || [];
    $("status").textContent =
      `Backup restored: ${Object.keys(database).length} client(s).`;
  } catch (error) {
    $("status").textContent =
      `Backup rejected: ${error.message || "invalid backup file"}. Existing data was preserved.`;
  }
  e.target.value = "";
});

$("run").addEventListener("click", async () => {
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

  const client = $("clientFilter").value || clientName() || "Default";
  const lists = database[client] || [];
  const captured = DNCCore.createScreeningSnapshot(
    leadData,
    column,
    client,
    lists,
    $("leads").files[0]?.name || "unknown"
  );
  if (!captured.valid) {
    $("status").textContent = "Could not capture screening inputs. Please retry.";
    return;
  }
  const snapshot = captured.snapshot;
  const runRecords = snapshot.records;
  const runHeaders = snapshot.headers;
  const runFileName = snapshot.fileName;
  const progress = $("progress");
  const progressText = $("progressText");
  $("run").disabled = true;
  progress.value = 0;
  progress.max = runRecords.length;
  progressText.textContent = "0%";
  $("status").textContent = `Screening client "${client}"...`;

  const started = performance.now();
  try {
    const result = await DNCCore.scrubAsync(
      runRecords, column, lists,
      (done, total) => {
        progress.value = done;
        const percent = Math.round(done / total * 100);
        progressText.textContent =
          `${percent}% (${done.toLocaleString()} / ${total.toLocaleString()})`;
      }
    );
    const elapsed = Math.round(performance.now() - started);

    $("total").textContent = runRecords.length.toLocaleString();
    $("matched").textContent = result.match.length.toLocaleString();
    $("nomatch").textContent = result.noMatch.length.toLocaleString();
    $("review").textContent = result.review.length.toLocaleString();

    const prefix = client.replace(/[^a-z0-9_-]+/gi, "_");
    const headers = [...new Set([
      ...runHeaders,
      "NORMALIZED_PHONE",
      "CHECK_STATUS",
      "MATCHED_LISTS",
      "CALL_PERMISSION_STATUS"
    ])];
    downloadCSV(`${prefix}_DNC_MATCH.csv`, result.match, headers);
    downloadCSV(`${prefix}_NO_MATCH_IN_LOADED_LISTS.csv`, result.noMatch, headers);
    downloadCSV(`${prefix}_REVIEW_REQUIRED.csv`, result.review, headers);
    downloadCSV(`${prefix}_DUPLICATES.csv`, result.duplicates, headers);
    downloadCSV(`${prefix}_FULL_REPORT.csv`, result.fullReport, headers);

    const audit = {
      application: "US Bulk DNC Checker",
      reportVersion: 1,
      screeningTimeUTC: new Date().toISOString(),
      client,
      input: {
        fileName: runFileName,
        rows: runRecords.length,
        phoneColumn: column
      },
      datasets: lists.map(item => ({
        fileName: item.name,
        client: item.client || client,
        phoneColumn: item.column,
        rows: item.rows.length,
        metadata: item.metadata || {},
        quality: DNCCore.inspectDataset(item.rows, item.column),
        freshnessStatus: DNCCore.datasetFreshness(item.metadata)
      })),
      results: {
        total: result.fullReport.length,
        matches: result.match.length,
        noMatchInLoadedLists: result.noMatch.length,
        reviewRequired: result.review.length,
        duplicates: result.duplicates.length
      },
      elapsedMilliseconds: elapsed,
      interpretation:
        "This report documents matching against locally loaded datasets only. " +
        "It is not proof of access to or a successful check against the complete " +
        "FTC National Do Not Call Registry, state registries, or any other source. " +
        "NO_MATCH_IN_LOADED_LISTS is not legal clearance to call."
        + " Dataset review-by dates are user reminders, not official expiry dates."
    };
    downloadAudit(`${prefix}_SCREENING_AUDIT.json`, audit);
    const historyUpdate = DNCCore.appendAuditHistory(auditHistory, audit, 100);
    const historySaved = historyUpdate.valid &&
      saveAuditHistory(historyUpdate.history);


    $("status").textContent =
      `Completed ${result.fullReport.length.toLocaleString()} rows in ${elapsed} ms. ` +
      `${result.duplicates.length} duplicates. Client: ${client}. ` +
      "No-match means no match in loaded lists; it is not call clearance. " +
      (historySaved ? "Audit history saved locally." :
        "Audit history could not be saved; download the audit report.");
  } catch {
    $("status").textContent = "Screening failed. Check the CSV and try again.";
  } finally {
    $("run").disabled = false;
  }
});

refreshClients();
listData = database[$("clientFilter").value] || [];
refreshDatasetOptions();
refreshAuditHistoryInfo();
