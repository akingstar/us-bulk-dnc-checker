"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const C = require("../core.js");

async function main() {
  assert.equal(C.normalizePhone("2025550100"), "2025550100");
  assert.equal(C.normalizePhone("+1 (202) 555-0100"), "2025550100");
  assert.equal(C.normalizePhone("123"), null);
  assert.equal(C.normalizePhone("0005550100"), null);
  assert.equal(C.validateClientName("Client A").valid, true);
  assert.equal(C.validateClientName("  Client A  ").name, "Client A");
  assert.equal(C.validateClientName("__proto__").valid, false);
  assert.equal(C.validateClientName("constructor").valid, false);
  assert.equal(C.validateClientName("prototype").valid, false);
  assert.equal(C.validateClientName("").valid, false);
  assert.equal(C.validateClientName("x".repeat(101)).valid, false);
  assert.equal(C.validateClientName("Client\nA").valid, false);

  const originalDb = {
    "Client A": [{
      name: "Old list", client: "Client A", column: "phone",
      rows: [{ phone: "2025550100" }]
    }]
  };
  const upserted = C.upsertClientDatasets(originalDb, "Client A", [{
    name: "New list", client: "Client B", column: "phone",
    rows: [{ phone: "2025550101" }]
  }]);
  assert.equal(upserted.valid, true);
  assert.equal(upserted.database["Client A"].length, 2);
  assert.equal(upserted.database["Client A"][1].client, "Client A");
  assert.equal(originalDb["Client A"].length, 1);

  const replaced = C.upsertClientDatasets(upserted.database, "Client A", [{
    name: "Old list", column: "phone",
    rows: [{ phone: "2025550199" }]
  }]);
  assert.equal(replaced.valid, true);
  assert.equal(replaced.database["Client A"].length, 2);
  assert.equal(
    replaced.database["Client A"][0].rows[0].phone,
    "2025550199"
  );

  const rejectedUpsert = C.upsertClientDatasets(
    originalDb, "__proto__", [{ name: "Bad", column: "phone", rows: [] }]
  );
  assert.equal(rejectedUpsert.valid, false);
  assert.equal(originalDb["Client A"].length, 1);

  const rejectedRows = C.upsertClientDatasets(
    originalDb, "Client A", [{
      name: "Bad rows", column: "phone", rows: "not-an-array"
    }]
  );
  assert.equal(rejectedRows.valid, false);
  assert.equal(originalDb["Client A"].length, 1);

  const deleteDb = {
    "Client A": [
      { name: "List 1", column: "phone", rows: [{ phone: "2025550100" }] },
      { name: "List 2", column: "phone", rows: [{ phone: "2025550101" }] }
    ],
    "Client B": [
      { name: "List 1", column: "phone", rows: [{ phone: "2025550102" }] }
    ]
  };
  const wholeClientDb = {
    "Client A": [
      { name: "A1", column: "phone", rows: [{ phone: "2025550100" }] },
      { name: "A2", column: "phone", rows: [{ phone: "2025550101" }] }
    ],
    "Client B": [
      { name: "B1", column: "phone", rows: [{ phone: "2025550102" }] }
    ]
  };
  const wholeClientRemoved = C.removeClient(wholeClientDb, "Client A");
  assert.equal(wholeClientRemoved.valid, true);
  assert.equal(wholeClientRemoved.removed, true);
  assert.equal(wholeClientRemoved.removedDatasets, 2);
  assert.equal(Object.hasOwn(wholeClientRemoved.database, "Client A"), false);
  assert.equal(wholeClientRemoved.database["Client B"][0].name, "B1");
  assert.equal(wholeClientDb["Client A"].length, 2);
  assert.equal(C.removeClient(wholeClientDb, "Missing").removed, false);
  assert.equal(C.removeClient(wholeClientDb, "Default").valid, false);
  assert.equal(C.removeClient(wholeClientDb, "__proto__").valid, false);

  const deleted = C.removeClientDataset(deleteDb, "Client A", "List 1");
  assert.equal(deleted.valid, true);
  assert.equal(deleted.removed, true);
  assert.deepEqual(deleted.database["Client A"].map(x => x.name), ["List 2"]);
  assert.equal(deleted.database["Client B"][0].name, "List 1");
  assert.equal(deleteDb["Client A"].length, 2);
  const deletedLast = C.removeClientDataset(deleted.database, "Client A", "List 2");
  assert.equal(deletedLast.removed, true);
  assert.equal(Object.hasOwn(deletedLast.database, "Client A"), false);
  assert.equal(C.removeClientDataset(deleteDb, "Client A", "Missing").removed, false);
  assert.equal(C.removeClientDataset(deleteDb, "__proto__", "List 1").valid, false);

  const clientBackup = C.exportClientDatabase(
    deleteDb, "Client A", "2026-12-16T00:00:00.000Z"
  );
  assert.equal(clientBackup.valid, true);
  assert.deepEqual(Object.keys(clientBackup.backup.database), ["Client A"]);
  assert.equal(clientBackup.backup.database["Client A"].length, 2);
  assert.equal(clientBackup.backup.database["Client A"][0].client, "Client A");
  assert.equal(
    C.validateDatabase(clientBackup.backup).valid,
    true
  );
  assert.equal(
    C.exportClientDatabase(deleteDb, "Missing Client").valid,
    false
  );
  assert.equal(
    C.exportClientDatabase(deleteDb, "__proto__").valid,
    false
  );
  assert.equal(
    C.exportClientDatabase(deleteDb, "Client A", "").valid,
    false
  );
  assert.equal(Object.keys(deleteDb).length, 2);

  const restoreTarget = {
    "Client A": [
      { name: "Old A", column: "phone", rows: [{ phone: "2025550111" }] }
    ],
    "Client B": [
      { name: "Keep B", column: "phone", rows: [{ phone: "2025550222" }] }
    ]
  };
  const restoreBackup = C.exportClientDatabase(
    deleteDb, "Client A", "2026-12-16T00:00:00.000Z"
  );
  const restoredClient = C.restoreClientDatabase(
    restoreTarget, restoreBackup.backup, "Client A"
  );
  assert.equal(restoredClient.valid, true);
  assert.equal(restoredClient.datasetCount, 2);
  assert.deepEqual(
    restoredClient.database["Client A"].map(x => x.name),
    ["List 1", "List 2"]
  );
  assert.equal(restoredClient.database["Client A"][0].client, "Client A");
  assert.equal(restoredClient.database["Client B"][0].name, "Keep B");
  assert.equal(restoreTarget["Client A"][0].name, "Old A");

  const restoredToDifferentClient = C.restoreClientDatabase(
    restoreTarget, restoreBackup.backup, "Client C"
  );
  assert.equal(restoredToDifferentClient.valid, true);
  assert.equal(restoredToDifferentClient.database["Client C"][0].client, "Client C");
  assert.equal(restoredToDifferentClient.database["Client B"][0].name, "Keep B");

  assert.equal(
    C.restoreClientDatabase(restoreTarget, restoreBackup.backup, "__proto__").valid,
    false
  );
  assert.equal(
    C.restoreClientDatabase(restoreTarget, { format: "bad", version: 1 }, "Client A").valid,
    false
  );
  const multiClientBackup = {
    format: "us-bulk-dnc-checker",
    version: 1,
    database: deleteDb
  };
  assert.equal(
    C.restoreClientDatabase(restoreTarget, multiClientBackup, "Client A").valid,
    false
  );
  assert.equal(
    C.restoreClientDatabase(restoreTarget, restoreBackup.backup, "Client A").database["Client B"][0].name,
    "Keep B"
  );

  assert.equal(C.safeCSVValue("normal text"), "normal text");
  assert.equal(C.safeCSVValue("=1+1"), "'=1+1");
  assert.equal(C.safeCSVValue("  @SUM(A1:A2)"), "'  @SUM(A1:A2)");
  assert.equal(C.safeCSVValue("+12025550100"), "'+12025550100");
  assert.equal(C.safeCSVValue("-10"), "'-10");


  const parsed = C.parseCSV(
    'phone,name\r\n2025550100,"Smith, John"\r\n2025550101,Alice\r\n'
  );
  assert.equal(parsed.records.length, 2);
  assert.equal(parsed.records[0].name, "Smith, John");
  assert.equal(Object.getPrototypeOf(parsed.records[0]), null);
  assert.throws(() => C.parseCSV('phone\n20"2'),
    /quote must begin at the start of a field/i);
  assert.throws(() => C.parseCSV('phone\n"202"x'),
    /unexpected characters after a closing quote/i);
  assert.throws(() => C.parseCSV("phone,name\n2025550100"),
    /expected 2/i);
  assert.throws(() => C.parseCSV("phone,name\n2025550100,Alice,Extra"),
    /expected 2/i);
  const multiline = C.parseCSV('phone,note\n2025550100,"first line\nsecond line"\n');
  assert.equal(multiline.records[0].note, "first line\nsecond line");
  const crlf = C.parseCSV("phone,name\r\n2025550100,Alice\r\n");
  assert.equal(crlf.records.length, 1);
  assert.throws(() => C.parseCSV('phone\n"unterminated'),
    /unterminated quoted field/i);
  assert.throws(() => C.parseCSV("__proto__\nvalue"),
    /unsafe column header/i);
  assert.throws(() => C.parseCSV("phone,PHONE\n1,2"),
    /duplicate column headers/i);
  assert.throws(() => C.parseCSV("phone\n1\n2", 1),
    /row limit exceeded/i);
  assert.equal(C.parseCSV("phone\n1\n2", 2).records.length, 2);
  assert.equal(C.findPhoneColumn(parsed.headers), "phone");

  const smart = C.findPhoneColumn(
    ["lead_id", "contact details"],
    [{ lead_id: "A1", "contact details": "2025550100" }]
  );
  assert.equal(smart, "contact details");

  const leads = [
    ...parsed.records,
    { phone: "2025550100", name: "Duplicate" },
    { phone: "bad-number", name: "Invalid" }
  ];
  const lists = {
    federal: {
      client: "Client A", name: "Federal",
      metadata: {
        sourceName: "Authorized test source",
        sourceType: "FEDERAL_DNC",
        jurisdiction: "US",
        effectiveDate: "2026-01-01",
        reviewBy: "2099-12-31"
      },
      column: "number",
      rows: [{ number: "2025550100" }, { number: "+1 202-555-0100" }]
    },
    internal: {
      client: "Client A", name: "Internal",
      metadata: {
        sourceName: "Client test source",
        sourceType: "INTERNAL_DNC",
        jurisdiction: "Client A",
        effectiveDate: "2026-01-01",
        reviewBy: "2099-12-31"
      },
      column: "phone", rows: [{ phone: "2025550199" }]
    }
  };

  const result = C.scrub(leads, "phone", lists);
  assert.equal(result.match.length, 1);
  assert.equal(result.noMatch.length, 1);
  assert.equal(result.duplicates.length, 1);
  assert.equal(result.review.length, 1);
  assert.equal(result.fullReport.length, 4);
  assert.equal(result.fullReport[0].CHECK_STATUS, "MATCH");
  assert.match(result.fullReport[0].MATCHED_LISTS, /Client A:Federal/);
  assert.equal(result.fullReport[1].CHECK_STATUS, "NO_MATCH_IN_LOADED_LISTS");
  assert.equal(result.fullReport[2].CHECK_STATUS, "DUPLICATE");
  assert.equal(result.fullReport[3].CHECK_STATUS, "INVALID_PHONE");

  assert.equal(
    C.datasetFreshness({
      sourceName: "Example", sourceType: "STATE_DNC",
      jurisdiction: "TX", effectiveDate: "2026-01-01",
      reviewBy: "2099-12-31"
    }),
    "CURRENT_REVIEW_DATE_SET"
  );
  assert.equal(C.datasetFreshness({}), "METADATA_INCOMPLETE");
  assert.equal(
    C.datasetFreshness({
      sourceName: "Example", sourceType: "STATE_DNC",
      jurisdiction: "TX", effectiveDate: "2026-01-01",
      reviewBy: "2000-01-01"
    }),
    "REVIEW_OVERDUE"
  );

  const incompleteDataset = {
    oldList: {
      name: "Old imported list", client: "Client A",
      column: "phone", rows: [{ phone: "2025550198" }]
    }
  };
  const freshnessResult = C.scrub(
    [{ phone: "2025550109" }], "phone", incompleteDataset
  );
  assert.equal(freshnessResult.noMatch.length, 0);
  assert.equal(freshnessResult.review.length, 1);
  assert.equal(
    freshnessResult.review[0].CHECK_STATUS,
    "REVIEW_REQUIRED_DATASET_FRESHNESS"
  );

  const unknown = C.scrub(parsed.records, "phone", {});
  assert.equal(unknown.review.length, 2);
  assert.ok(unknown.fullReport.every(r =>
    r.CHECK_STATUS === "NOT_CHECKED_NO_DATASET"
  ));

  let progressCalls = 0;
  const asyncResult = await C.scrubAsync(
    leads, "phone", lists, (done, total) => {
      progressCalls++;
      assert.ok(done <= total);
    }, 2
  );
  assert.deepEqual(asyncResult, result);
  assert.ok(progressCalls >= 2);

  const manyLeads = Array.from({ length: 50000 }, (_, i) => ({
    phone: `202555${String(i % 10000).padStart(4, "0")}`
  }));
  const manyLists = {
    test: {
      client: "Load Test", name: "50k list", column: "phone",
      rows: Array.from({ length: 10000 }, (_, i) => ({
        phone: `202555${String(i).padStart(4, "0")}`
      }))
    }
  };
  const start = performance.now();
  const large = await C.scrubAsync(manyLeads, "phone", manyLists, null, 2000);
  const elapsed = Math.round(performance.now() - start);
  assert.equal(large.fullReport.length, 50000);
  assert.equal(
    large.match.length + large.noMatch.length + large.duplicates.length,
    50000
  );

  // Dataset quality counts normalized unique numbers and bad rows.
  const quality = C.inspectDataset([
    { phone: "2025550100" },
    { phone: "+1 202-555-0100" },
    { phone: "2025550101" },
    { phone: "bad-number" },
    { phone: "" },
    { phone: "   " },
    { phone: "2025550102" }
  ], "phone");
  assert.deepEqual(quality, {
    totalRows: 7,
    validRows: 4,
    uniquePhones: 3,
    duplicateRows: 1,
    invalidRows: 1,
    blankRows: 2,
    validPercent: 57.14
  });
  assert.deepEqual(C.inspectDataset([], "phone"), {
    totalRows: 0,
    validRows: 0,
    uniquePhones: 0,
    duplicateRows: 0,
    invalidRows: 0,
    blankRows: 0,
    validPercent: 0
  });

  // Database backup validation and client isolation.
  const validDb = {
    "Client A": [{
      name: "A list", client: "Client B", column: "phone",
      rows: [{ phone: "2025550100" }],
      metadata: { sourceName: "Test source", sourceType: "INTERNAL_DNC" }
    }]
  };
  const validated = C.validateDatabase(validDb);
  assert.equal(validated.valid, true);
  assert.equal(validated.database["Client A"][0].client, "Client A");
  assert.equal(C.validateDatabase({ "": [] }).valid, false);
  assert.equal(C.validateDatabase({ "Client A": "not-an-array" }).valid, false);
  assert.equal(C.validateDatabase({
    "Client A": [{ name: "Bad", column: "phone", rows: "not-array" }]
  }).valid, false);
  assert.equal(C.validateDatabase({
    format: "us-bulk-dnc-checker", version: 99, database: {}
  }).valid, false);
  const wrapped = C.validateDatabase({
    format: "us-bulk-dnc-checker", version: 1, database: validDb
  });
  assert.equal(wrapped.valid, true);
  assert.equal(C.validateDatabase(JSON.parse('{"__proto__":[]}')).valid, false);


  const auditSample = {
    screeningTimeUTC: "2026-12-16T00:00:00.000Z",
    client: "Client A",
    input: { fileName: "leads.csv", rows: 10, phoneColumn: "phone" },
    datasets: [{
      fileName: "authorized.csv",
      phoneColumn: "number",
      rows: 500,
      freshnessStatus: "CURRENT_REVIEW_DATE_SET",
      metadata: { notes: "must not be retained" },
      phone: "2025550100"
    }],
    results: {
      total: 10, matches: 2, noMatchInLoadedLists: 5,
      reviewRequired: 2, duplicates: 1
    },
    elapsedMilliseconds: 25,
    leadPhone: "2025550100"
  };

  const auditSummary = C.summarizeAudit(auditSample);
  assert.equal(auditSummary.valid, true);
  assert.equal(auditSummary.entry.client, "Client A");
  assert.equal(auditSummary.entry.results.matches, 2);
  assert.equal(Object.hasOwn(auditSummary.entry, "leadPhone"), false);
  assert.equal(Object.hasOwn(auditSummary.entry.datasets[0], "metadata"), false);
  assert.equal(JSON.stringify(auditSummary.entry).includes("2025550100"), false);

  const auditHistory = C.appendAuditHistory([], auditSample, 2);
  assert.equal(auditHistory.valid, true);
  assert.equal(auditHistory.history.length, 1);
  const auditHistory2 = C.appendAuditHistory(auditHistory.history, auditSample, 2);
  const auditHistory3 = C.appendAuditHistory(auditHistory2.history, auditSample, 2);
  assert.equal(auditHistory3.history.length, 2);
  assert.equal(C.appendAuditHistory([], auditSample, 0).valid, false);
  assert.equal(C.appendAuditHistory({}, auditSample).valid, false);
  assert.equal(C.summarizeAudit({}).valid, false);


  const unsafeHistory = [
    auditSample,
    {
      ...auditSample,
      leadPhone: "2025550199",
      datasets: [{
        fileName: "private.csv",
        phoneColumn: "phone",
        rows: 2,
        freshnessStatus: "CURRENT_REVIEW_DATE_SET",
        phone: "2025550199",
        secret: "must not survive"
      }]
    },
    { invalid: true }
  ];

  const validatedHistory = C.validateAuditHistory(unsafeHistory, 100);
  assert.equal(validatedHistory.valid, true);
  assert.equal(validatedHistory.history.length, 2);
  assert.equal(validatedHistory.rejected, 1);
  assert.equal(
    JSON.stringify(validatedHistory.history).includes("2025550199"),
    false
  );
  assert.equal(
    JSON.stringify(validatedHistory.history).includes("must not survive"),
    false
  );
  assert.equal(C.validateAuditHistory("not-an-array").valid, false);
  assert.equal(C.validateAuditHistory([], 0).valid, false);
  assert.equal(C.validateAuditHistory([], 501).valid, false);

  const manyAudits = Array.from({ length: 120 }, (_, i) => ({
    ...auditSample,
    screeningTimeUTC: `2026-12-${String((i % 28) + 1).padStart(2, "0")}T00:00:00.000Z`,
    input: { ...auditSample.input, fileName: `file-${i}.csv` }
  }));
  const boundedHistory = C.validateAuditHistory(manyAudits, 100);
  assert.equal(boundedHistory.valid, true);
  assert.equal(boundedHistory.history.length, 100);
  assert.equal(boundedHistory.history[0].input.fileName, "file-20.csv");
  assert.equal(boundedHistory.history[99].input.fileName, "file-119.csv");


  const snapshotLeads = {
    headers: ["phone", "name"],
    records: [{ phone: "2025550100", name: "Test Lead" }]
  };
  const snapshotLists = [{
    name: "Suppression",
    column: "phone",
    rows: [{ phone: "2025550199" }]
  }];
  const capturedRun = C.createScreeningSnapshot(
    snapshotLeads, "phone", "Client A", snapshotLists, "leads.csv"
  );
  assert.equal(capturedRun.valid, true);
  assert.strictEqual(capturedRun.snapshot.records, snapshotLeads.records);
  assert.strictEqual(capturedRun.snapshot.headers, snapshotLeads.headers);
  assert.equal(capturedRun.snapshot.column, "phone");
  assert.equal(capturedRun.snapshot.client, "Client A");
  assert.equal(capturedRun.snapshot.fileName, "leads.csv");
  assert.notStrictEqual(capturedRun.snapshot.lists, snapshotLists);
  assert.strictEqual(capturedRun.snapshot.lists[0], snapshotLists[0]);
  assert.equal(Object.isFrozen(capturedRun.snapshot), true);
  assert.equal(Object.isFrozen(capturedRun.snapshot.lists), true);
  assert.equal(C.createScreeningSnapshot(null, "phone", "Client A", [], "x.csv").valid, false);
  assert.equal(C.createScreeningSnapshot(snapshotLeads, "", "Client A", [], "x.csv").valid, false);
  assert.equal(C.createScreeningSnapshot(snapshotLeads, "phone", "", [], "x.csv").valid, false);
  assert.equal(C.createScreeningSnapshot(snapshotLeads, "phone", "Client A", null, "x.csv").valid, false);


  const noListsPreflight = C.evaluateScreeningPreflight([]);
  assert.equal(noListsPreflight.valid, true);
  assert.equal(noListsPreflight.datasetCount, 0);
  assert(noListsPreflight.warnings.some(x => x.includes("No suppression datasets")));
  assert(noListsPreflight.warnings.some(x => x.includes("complete federal")));
  assert(noListsPreflight.warnings.some(x => x.includes("consent")));
  assert(noListsPreflight.warnings.some(x => x.includes("not legal clearance")));

  const preflightLists = [
    {
      name: "Missing metadata",
      column: "phone",
      rows: [{ phone: "2025550100" }],
      metadata: {}
    },
    {
      name: "Overdue metadata",
      column: "phone",
      rows: [{ phone: "2025550101" }],
      metadata: {
        sourceName: "Test source",
        sourceType: "Official",
        jurisdiction: "US",
        effectiveDate: "2025-01-01",
        reviewBy: "2025-01-02"
      }
    },
    {
      name: "Empty numbers",
      column: "phone",
      rows: [{ phone: "bad" }],
      metadata: {}
    }
  ];
  const preflight = C.evaluateScreeningPreflight(preflightLists);
  assert.equal(preflight.valid, true);
  assert.equal(preflight.datasetCount, 3);
  assert.equal(preflight.incompleteMetadata, 2);
  assert.equal(preflight.overdueMetadata, 1);
  assert.equal(preflight.emptyDatasets, 1);
  assert.equal(preflight.uniqueNumbers, 2);
  assert(preflight.warnings.some(x => x.includes("review-by date")));
  assert(preflight.warnings.some(x => x.includes("no valid unique")));
  assert.equal(C.evaluateScreeningPreflight(null).valid, false);


  const appSource = fs.readFileSync("app.js", "utf8");
  const styleSource = fs.readFileSync("style.css", "utf8");
  assert.match(appSource, /lines\.join\("\\n"\)/);
  assert.doesNotMatch(appSource, /lines\.join\("\\\\n"\)/);
  assert.match(styleSource, /#preflightInfo\s*\{[^}]*white-space:\s*pre-line/s);


  const permissionRows = C.scrub(
    [
      { phone: "2025550100" },
      { phone: "2025550199" },
      { phone: "bad" }
    ],
    "phone",
    [{
      name: "Internal",
      client: "Client A",
      column: "phone",
      rows: [{ phone: "2025550100" }],
      metadata: {
        sourceName: "Test source",
        sourceType: "Internal",
        jurisdiction: "US",
        effectiveDate: "2026-01-01",
        reviewBy: "2099-01-01"
      }
    }]
  );
  assert.equal(permissionRows.fullReport.length, 3);
  for (const row of permissionRows.fullReport) {
    assert.equal(
      row.CALL_PERMISSION_STATUS,
      "NOT_ESTABLISHED_BY_DNC_CHECKER"
    );
  }
  assert.equal(
    permissionRows.noMatch[0].CHECK_STATUS,
    "NO_MATCH_IN_LOADED_LISTS"
  );
  assert.equal(
    permissionRows.match[0].CALL_PERMISSION_STATUS,
    "NOT_ESTABLISHED_BY_DNC_CHECKER"
  );
  assert.equal(
    permissionRows.review[0].CALL_PERMISSION_STATUS,
    "NOT_ESTABLISHED_BY_DNC_CHECKER"
  );
  const appText = fs.readFileSync("app.js", "utf8");
  assert.match(appText, /"CALL_PERMISSION_STATUS"/);
  assert.match(appText, /"CHECK_STATUS"/);


  const html = fs.readFileSync("index.html", "utf8");
  const app = fs.readFileSync("app.js", "utf8");
  assert.match(html, /No match in loaded lists/);
  assert.match(html, /CALL_PERMISSION_STATUS=NOT_ESTABLISHED_BY_DNC_CHECKER/);
  assert.match(html, /does not determine consent, legal eligibility, or permission to call/);
  assert.match(app, /No-match means no match in loaded lists; it is not call clearance/);


  const deploymentHtml = fs.readFileSync("index.html", "utf8");
  const deploymentScripts = [...deploymentHtml.matchAll(/<script\s+src=["']([^"']+)["']/gi)]
    .map(match => match[1]);
  const deploymentStyles = [...deploymentHtml.matchAll(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi)]
    .map(match => match[1]);

  assert(deploymentScripts.length >= 2);
  assert(deploymentScripts.includes("core.js"));
  assert(deploymentScripts.includes("app.js"));
  assert(deploymentScripts.indexOf("core.js") < deploymentScripts.indexOf("app.js"));
  assert(deploymentStyles.includes("style.css"));

  for (const asset of [...deploymentScripts, ...deploymentStyles]) {
    assert(!/^(https?:)?\/\//i.test(asset), `Unexpected remote asset: ${asset}`);
    assert(!asset.startsWith("/"), `Asset must remain relative: ${asset}`);
    assert(fs.existsSync(asset), `Missing deployment asset: ${asset}`);
  }

  assert.match(deploymentHtml, /<meta name="viewport"/i);
  assert.match(deploymentHtml, /<html lang="en">/i);
  assert.match(deploymentHtml, /<title>US Bulk DNC Checker<\/title>/i);

  console.log("PASS: static deployment shell references valid local assets in safe order");
  console.log("PASS: results UI explicitly distinguishes no-match from call clearance");
  console.log("PASS: every exported screening classification explicitly denies call clearance");
  console.log("PASS: preflight panel renders actual line breaks");
  console.log("PASS: screening preflight flags missing and stale datasets without granting clearance");
  console.log("PASS: screening snapshot preserves the exact run inputs");
  console.log("PASS: validated audit history rejects unsafe fields and corrupt records");
  console.log("PASS: local audit history is bounded and excludes phone data");
  console.log("PASS: dataset quality counts and normalized duplicates");
  console.log("PASS: empty dataset quality handled safely");
  console.log("PASS: database backup schema and version validation");
  console.log("PASS: client ownership enforced during restore");
  console.log("PASS: malformed and unsafe database backups rejected");
  console.log("PASS: CSV spreadsheet formula-injection protection");
  console.log("PASS: dataset provenance freshness states");
  console.log("PASS: incomplete dataset freshness requires review");
  console.log("PASS: client-name validation and reserved-key rejection");
  console.log("PASS: atomic dataset upsert, rollback safety and client isolation");
  console.log("PASS: dataset deletion is client-scoped and non-mutating");
  console.log("PASS: whole-client deletion preserves other clients and protects Default");
  console.log("PASS: client-only backup excludes other clients and restores safely");
  console.log("PASS: client-only restore preserves unrelated clients and validates ownership");
  console.log("PASS: phone normalization");
  console.log("PASS: quoted CSV parsing");
  console.log("PASS: strict CSV quotes, multiline fields and row widths");
  console.log("PASS: malformed, unsafe and duplicate CSV headers rejected");
  console.log("PASS: CSV row limits and safe record objects");
  console.log("PASS: improved phone-column detection");
  console.log("PASS: client-tagged suppression matching");
  console.log("PASS: duplicates and invalid-phone classification");
  console.log("PASS: missing datasets remain NOT_CHECKED");
  console.log("PASS: chunked screening and progress callbacks");
  console.log(`PERFORMANCE: 50,000 rows screened in ${elapsed} ms`);
  console.log("ALL TESTS PASSED");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
