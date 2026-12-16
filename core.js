(function (root) {
  "use strict";

  function normalizePhone(value) {
    let digits = String(value ?? "").replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    if (digits.length !== 10) return null;
    if ("01".includes(digits[0]) || "01".includes(digits[3])) return null;
    return digits;
  }

  function validateClientName(value) {
    const name = String(value ?? "").trim();
    const forbidden = new Set(["__proto__", "prototype", "constructor"]);

    if (!name)
      return { valid: false, name: "", error: "Client name is required" };
    if (name.length > 100)
      return { valid: false, name, error: "Client name must be 100 characters or fewer" };
    if (forbidden.has(name.toLowerCase()))
      return { valid: false, name, error: "This client name is reserved" };
    if (/[\u0000-\u001f\u007f]/.test(name))
      return { valid: false, name, error: "Client name contains control characters" };

    return { valid: true, name, error: "" };
  }

  function parseCSV(input, maxRows = 1000000) {
    const limit = Number.isSafeInteger(maxRows) && maxRows > 0
      ? maxRows : 1000000;
    const rows = [];
    let row = [], field = "", quoted = false, afterQuote = false;
    const s = String(input ?? "").replace(/^\uFEFF/, "");

    function finishRow() {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      afterQuote = false;
    }

    for (let i = 0; i < s.length; i++) {
      const c = s[i];

      if (quoted) {
        if (c === '"' && s[i + 1] === '"') {
          field += '"';
          i++;
        } else if (c === '"') {
          quoted = false;
          afterQuote = true;
        } else {
          field += c;
        }
        continue;
      }

      if (afterQuote) {
        if (c === ",") {
          row.push(field);
          field = "";
          afterQuote = false;
        } else if (c === "\n" || c === "\r") {
          if (c === "\r" && s[i + 1] === "\n") i++;
          finishRow();
        } else {
          throw new Error("CSV has unexpected characters after a closing quote");
        }
        continue;
      }

      if (c === '"') {
        if (field !== "")
          throw new Error("CSV quote must begin at the start of a field");
        quoted = true;
      } else if (c === ",") {
        row.push(field);
        field = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && s[i + 1] === "\n") i++;
        finishRow();
      } else {
        field += c;
      }
    }

    if (quoted) throw new Error("CSV has an unterminated quoted field");

    row.push(field);
    if (row.some(v => v !== "")) rows.push(row);
    if (!rows.length) return { headers: [], records: [] };

    const headers = rows.shift().map(v => v.trim());
    const dataRows = rows.filter(r => r.some(v => v !== ""));

    if (dataRows.length > limit)
      throw new Error("CSV row limit exceeded");

    const forbidden = new Set(["__proto__", "prototype", "constructor"]);
    const normalized = headers.map(h => h.toLowerCase());

    if (headers.some(h => !h || forbidden.has(h)))
      throw new Error("CSV contains a blank or unsafe column header");
    if (new Set(normalized).size !== normalized.length)
      throw new Error("CSV contains duplicate column headers");

    const records = dataRows.map((values, index) => {
      if (values.length !== headers.length) {
        throw new Error(
          `CSV row ${index + 2} has ${values.length} columns; expected ${headers.length}`
        );
      }
      const obj = Object.create(null);
      headers.forEach((h, i) => { obj[h] = values[i]; });
      return obj;
    });

    return { headers, records };
  }

  function findPhoneColumn(headers, sampleRows = []) {
    const aliases = [
      ["phone", 120], ["phone_number", 120], ["phonenumber", 120],
      ["mobile", 115], ["mobile_number", 115], ["telephone", 110],
      ["cell", 105], ["cell_phone", 110], ["contact_number", 100],
      ["primary_phone", 110], ["home_phone", 100], ["number", 70],
      ["phone1", 105], ["phone_1", 105], ["tel", 75]
    ];
    const norm = value => String(value).toLowerCase()
      .trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

    let best = null, bestScore = 0;
    headers.forEach((header, index) => {
      const key = norm(header);
      let score = (aliases.find(([name]) => name === key) || [null, 0])[1];

      if (!score && /(phone|mobile|telephone|cell|tel)/.test(key)) score = 65;
      if (!score && /(^|_)(number|num|contact)(_|$)/.test(key)) score = 35;

      if (sampleRows.length) {
        const values = sampleRows.slice(0, 30)
          .map(r => normalizePhone(r[header])).filter(Boolean).length;
        score += Math.round(values / Math.min(30, sampleRows.length) * 40);
      }

      if (score > bestScore) { bestScore = score; best = header; }
    });
    return bestScore >= 35 ? best : null;
  }


  // Neutralize spreadsheet formulas in exported CSV cells.
  function safeCSVValue(value) {
    const text = String(value ?? "");
    return /^[\s]*[=+\-@]/.test(text) ? "'" + text : text;
  }

  // Review dates are user-supplied reminders, not official registry expiry dates.
  function datasetFreshness(metadata, today = new Date().toISOString().slice(0, 10)) {
    const m = metadata || {};
    const required = [
      m.sourceName, m.sourceType, m.jurisdiction,
      m.effectiveDate, m.reviewBy
    ];
    if (required.some(value => !String(value || "").trim()))
      return "METADATA_INCOMPLETE";
    if (String(m.reviewBy) < today) return "REVIEW_OVERDUE";
    return "CURRENT_REVIEW_DATE_SET";
  }


  // Dataset quality is descriptive only; it does not establish registry coverage.
  function inspectDataset(rows, column) {
    const seen = new Set();
    let validRows = 0;
    let invalidRows = 0;
    let blankRows = 0;
    let duplicateRows = 0;

    for (const row of (Array.isArray(rows) ? rows : [])) {
      const raw = row && row[column];
      if (raw === undefined || raw === null || String(raw).trim() === "") {
        blankRows++;
        continue;
      }

      const phone = normalizePhone(raw);
      if (!phone) {
        invalidRows++;
        continue;
      }

      validRows++;
      if (seen.has(phone)) duplicateRows++;
      else seen.add(phone);
    }

    const totalRows = Array.isArray(rows) ? rows.length : 0;
    return {
      totalRows,
      validRows,
      uniquePhones: seen.size,
      duplicateRows,
      invalidRows,
      blankRows,
      validPercent: totalRows
        ? Math.round((validRows / totalRows) * 10000) / 100
        : 0
    };
  }

  function makeIndexes(lists) {
    return Object.entries(lists || {}).map(([key, data]) => {
      const numbers = new Set();
      for (const record of (data.rows || [])) {
        const phone = normalizePhone(record[data.column]);
        if (phone) numbers.add(phone);
      }
      return {
        name: data.name || key,
        client: data.client || "Default",
        metadata: data.metadata || {},
        numbers
      };
    });
  }

  // Build and validate a complete candidate database before replacing live state.
  function upsertClientDatasets(database, clientName, incoming) {
    const clientCheck = validateClientName(clientName);
    if (!clientCheck.valid)
      return { valid: false, errors: [clientCheck.error], database: {} };

    if (!Array.isArray(incoming))
      return { valid: false, errors: ["Incoming datasets must be an array"], database: {} };

    const existing = validateDatabase(database);
    if (!existing.valid)
      return { valid: false, errors: existing.errors, database: {} };

    const candidate = Object.create(null);
    for (const key of Object.keys(existing.database))
      candidate[key] = existing.database[key].slice();

    const client = clientCheck.name;
    const current = candidate[client] || [];
    const byName = new Map(current.map((item, index) => [item.name, index]));

    for (const item of incoming) {
      if (!item || typeof item !== "object" || Array.isArray(item))
        return { valid: false, errors: ["Invalid incoming dataset"], database: {} };

      const safeItem = {
        name: item.name,
        client,
        column: item.column,
        rows: item.rows,
        metadata: item.metadata || {}
      };

      if (typeof safeItem.name !== "string" ||
          !safeItem.name.trim() ||
          typeof safeItem.column !== "string" ||
          !safeItem.column.trim() ||
          !Array.isArray(safeItem.rows)) {
        return {
          valid: false,
          errors: ["Incoming dataset has invalid name, column or rows"],
          database: {}
        };
      }

      const index = byName.get(safeItem.name);
      if (index === undefined) {
        byName.set(safeItem.name, current.length);
        current.push(safeItem);
      } else {
        current[index] = safeItem;
      }
    }

    candidate[client] = current;
    const checked = validateDatabase(candidate);
    if (!checked.valid)
      return { valid: false, errors: checked.errors, database: {} };

    return { valid: true, errors: [], database: checked.database };
  }

  // Create a versioned backup containing exactly one selected client.
  function exportClientDatabase(database, clientName, exportedAt = new Date().toISOString()) {
    const clientCheck = validateClientName(clientName);
    if (!clientCheck.valid)
      return { valid: false, errors: [clientCheck.error], backup: null };

    if (typeof exportedAt !== "string" || !exportedAt.trim())
      return { valid: false, errors: ["Invalid export timestamp"], backup: null };

    const checked = validateDatabase(database);
    if (!checked.valid)
      return { valid: false, errors: checked.errors, backup: null };

    const client = clientCheck.name;
    if (!Object.hasOwn(checked.database, client) ||
        !checked.database[client].length) {
      return {
        valid: false,
        errors: ["Selected client has no saved datasets"],
        backup: null
      };
    }

    const scoped = Object.create(null);
    scoped[client] = checked.database[client].slice();

    return {
      valid: true,
      errors: [],
      backup: {
        format: "us-bulk-dnc-checker",
        version: 1,
        exportedAt,
        database: scoped
      }
    };
  }

  // Return a new database with one exact dataset removed from one client.
  function removeClientDataset(database, clientName, datasetName) {
    const clientCheck = validateClientName(clientName);
    if (!clientCheck.valid)
      return { valid: false, removed: false, errors: [clientCheck.error], database: {} };

    if (typeof datasetName !== "string" || !datasetName)
      return { valid: false, removed: false, errors: ["Dataset name is required"], database: {} };

    const checked = validateDatabase(database);
    if (!checked.valid)
      return { valid: false, removed: false, errors: checked.errors, database: {} };

    const candidate = Object.create(null);
    for (const key of Object.keys(checked.database))
      candidate[key] = checked.database[key].slice();

    const client = clientCheck.name;
    if (!candidate[client])
      return { valid: true, removed: false, errors: [], database: checked.database };

    const before = candidate[client].length;
    candidate[client] = candidate[client].filter(item => item.name !== datasetName);
    const removed = candidate[client].length !== before;

    if (!candidate[client].length) delete candidate[client];

    const result = validateDatabase(candidate);
    if (!result.valid)
      return { valid: false, removed: false, errors: result.errors, database: {} };

    return { valid: true, removed, errors: [], database: result.database };
  }

  // Restore exactly one client backup into a selected client.
  // Other clients remain untouched; the selected client's datasets are replaced.
  function restoreClientDatabase(database, backup, targetClient) {
    const target = validateClientName(targetClient);
    if (!target.valid)
      return { valid: false, errors: [target.error], database: {} };

    if (!backup || typeof backup !== "object" ||
        backup.format !== "us-bulk-dnc-checker" || backup.version !== 1) {
      return {
        valid: false,
        errors: ["A supported versioned client backup is required"],
        database: {}
      };
    }

    const incoming = validateDatabase(backup);
    if (!incoming.valid)
      return { valid: false, errors: incoming.errors, database: {} };

    const sourceClients = Object.keys(incoming.database);
    if (sourceClients.length !== 1 ||
        !incoming.database[sourceClients[0]] ||
        !incoming.database[sourceClients[0]].length) {
      return {
        valid: false,
        errors: ["Backup must contain exactly one client with saved datasets"],
        database: {}
      };
    }

    const current = validateDatabase(database);
    if (!current.valid)
      return { valid: false, errors: current.errors, database: {} };

    const candidate = Object.create(null);
    for (const key of Object.keys(current.database))
      candidate[key] = current.database[key].slice();

    const source = incoming.database[sourceClients[0]];
    candidate[target.name] = source.map(item => ({
      name: item.name,
      client: target.name,
      column: item.column,
      rows: item.rows,
      metadata: item.metadata || {}
    }));

    const checked = validateDatabase(candidate);
    if (!checked.valid)
      return { valid: false, errors: checked.errors, database: {} };

    return {
      valid: true,
      errors: [],
      sourceClient: sourceClients[0],
      targetClient: target.name,
      datasetCount: candidate[target.name].length,
      database: checked.database
    };
  }

  // Remove all datasets belonging to one client without mutating input.
  function removeClient(database, clientName) {
    const checkedName = validateClientName(clientName);
    if (!checkedName.valid)
      return { valid: false, removed: false, errors: [checkedName.error], database: {} };

    if (checkedName.name === "Default")
      return {
        valid: false, removed: false,
        errors: ["The Default client cannot be deleted"],
        database: {}
      };

    const checked = validateDatabase(database);
    if (!checked.valid)
      return { valid: false, removed: false, errors: checked.errors, database: {} };

    if (!Object.hasOwn(checked.database, checkedName.name))
      return { valid: true, removed: false, errors: [], database: checked.database };

    const candidate = Object.create(null);
    for (const key of Object.keys(checked.database)) {
      if (key !== checkedName.name)
        candidate[key] = checked.database[key].slice();
    }

    const result = validateDatabase(candidate);
    if (!result.valid)
      return { valid: false, removed: false, errors: result.errors, database: {} };

    return {
      valid: true,
      removed: true,
      errors: [],
      removedDatasets: checked.database[checkedName.name].length,
      database: result.database
    };
  }


  // Keep a minimal local audit summary; never retain lead phone numbers or
  // dataset rows, source notes, or other imported record contents.
  function summarizeAudit(audit) {
    if (!audit || typeof audit !== "object" || Array.isArray(audit))
      return { valid: false, errors: ["Invalid audit record"], entry: null };

    const nonNegative = value =>
      Number.isSafeInteger(value) && value >= 0;
    const input = audit.input || {};
    const results = audit.results || {};

    if (typeof audit.screeningTimeUTC !== "string" ||
        !audit.screeningTimeUTC.trim() ||
        !validateClientName(audit.client).valid ||
        !nonNegative(input.rows) ||
        typeof input.fileName !== "string" ||
        typeof input.phoneColumn !== "string" ||
        !nonNegative(results.total) ||
        !nonNegative(results.matches) ||
        !nonNegative(results.noMatchInLoadedLists) ||
        !nonNegative(results.reviewRequired) ||
        !nonNegative(results.duplicates) ||
        !nonNegative(audit.elapsedMilliseconds)) {
      return { valid: false, errors: ["Audit summary fields are invalid"], entry: null };
    }

    const datasets = Array.isArray(audit.datasets)
      ? audit.datasets.map(item => ({
          fileName: String(item.fileName || "").slice(0, 255),
          phoneColumn: String(item.phoneColumn || "").slice(0, 128),
          rows: nonNegative(item.rows) ? item.rows : 0,
          freshnessStatus: String(item.freshnessStatus || "").slice(0, 64)
        }))
      : [];

    return {
      valid: true,
      errors: [],
      entry: {
        screeningTimeUTC: audit.screeningTimeUTC.slice(0, 64),
        client: validateClientName(audit.client).name,
        input: {
          fileName: input.fileName.slice(0, 255),
          rows: input.rows,
          phoneColumn: input.phoneColumn.slice(0, 128)
        },
        datasets,
        results: {
          total: results.total,
          matches: results.matches,
          noMatchInLoadedLists: results.noMatchInLoadedLists,
          reviewRequired: results.reviewRequired,
          duplicates: results.duplicates
        },
        elapsedMilliseconds: audit.elapsedMilliseconds
      }
    };
  }

  function appendAuditHistory(history, audit, maxEntries = 100) {
    if (!Array.isArray(history))
      return { valid: false, errors: ["Audit history must be an array"], history: [] };

    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 500)
      return { valid: false, errors: ["Audit history limit must be 1 to 500"], history: [] };

    const summary = summarizeAudit(audit);
    if (!summary.valid)
      return { valid: false, errors: summary.errors, history: [] };

    return {
      valid: true,
      errors: [],
      entry: summary.entry,
      history: [...history, summary.entry].slice(-maxEntries)
    };
  }




  function evaluateScreeningPreflight(lists) {
    if (!Array.isArray(lists))
      return {
        valid: false,
        status: "INVALID",
        datasetCount: 0,
        warnings: ["Suppression dataset selection is invalid."]
      };

    const warnings = [];
    let incompleteMetadata = 0;
    let overdueMetadata = 0;
    let emptyDatasets = 0;
    let uniqueNumbers = 0;

    if (!lists.length)
      warnings.push("No suppression datasets are loaded for this client.");

    for (const item of lists) {
      if (!item || typeof item !== "object" ||
          !Array.isArray(item.rows) || typeof item.column !== "string") {
        warnings.push("A selected dataset has an invalid structure.");
        continue;
      }

      const freshness = datasetFreshness(item.metadata || {});
      if (freshness === "METADATA_INCOMPLETE") incompleteMetadata++;
      if (freshness === "REVIEW_OVERDUE") overdueMetadata++;

      const quality = inspectDataset(item.rows, item.column);
      uniqueNumbers += quality.uniquePhones;
      if (!quality.uniquePhones) emptyDatasets++;
    }

    if (incompleteMetadata)
      warnings.push(`${incompleteMetadata} dataset(s) have incomplete source or review metadata.`);
    if (overdueMetadata)
      warnings.push(`${overdueMetadata} dataset(s) have a review-by date that has passed.`);
    if (emptyDatasets)
      warnings.push(`${emptyDatasets} dataset(s) contain no valid unique phone numbers.`);

    warnings.push(
      "Loaded datasets do not prove complete federal, state, or other registry coverage."
    );
    warnings.push(
      "Verify documented consent, applicable calling restrictions, and required registry checks before dialing."
    );
    warnings.push(
      "NO_MATCH_IN_LOADED_LISTS is not legal clearance or permission to call."
    );

    return {
      valid: true,
      status: warnings.length > 3 ? "REVIEW_REQUIRED" : "WARNINGS",
      datasetCount: lists.length,
      incompleteMetadata,
      overdueMetadata,
      emptyDatasets,
      uniqueNumbers,
      warnings
    };
  }

  function createScreeningSnapshot(leadData, column, client, lists, fileName) {
    if (!leadData || typeof leadData !== "object" ||
        !Array.isArray(leadData.records) ||
        !Array.isArray(leadData.headers) ||
        !leadData.records.length ||
        typeof column !== "string" || !column.trim() ||
        typeof client !== "string" || !client.trim() ||
        !Array.isArray(lists) ||
        typeof fileName !== "string") {
      return {
        valid: false,
        errors: ["Screening inputs are incomplete or invalid"],
        snapshot: null
      };
    }

    return {
      valid: true,
      errors: [],
      snapshot: Object.freeze({
        records: leadData.records,
        headers: leadData.headers,
        column,
        client,
        lists: Object.freeze(lists.slice()),
        fileName: fileName.slice(0, 255)
      })
    };
  }

  function validateAuditHistory(history, maxEntries = 100) {
    if (!Array.isArray(history))
      return { valid: false, errors: ["Audit history must be an array"], history: [] };

    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 500)
      return { valid: false, errors: ["Audit history limit must be 1 to 500"], history: [] };

    if (history.length > 10000)
      return { valid: false, errors: ["Audit history exceeds the safety limit"], history: [] };

    const clean = [];
    let rejected = 0;

    for (const item of history) {
      const result = summarizeAudit(item);
      if (result.valid) clean.push(result.entry);
      else rejected++;
    }

    return {
      valid: true,
      errors: [],
      rejected,
      history: clean.slice(-maxEntries)
    };
  }

  function createOutput() {
    return { match: [], noMatch: [], review: [], duplicates: [], fullReport: [] };
  }

  function processRecord(record, leadColumn, indexes, seen, output) {
    const phone = normalizePhone(record[leadColumn]);
    let result;

    if (!phone) {
      result = { ...record, CHECK_STATUS: "INVALID_PHONE" };
      output.review.push(result);
    } else if (seen.has(phone)) {
      result = { ...record, NORMALIZED_PHONE: phone, CHECK_STATUS: "DUPLICATE" };
      output.duplicates.push(result);
    } else {
      seen.add(phone);
      const matches = indexes.filter(index => index.numbers.has(phone))
        .map(index => `${index.client}:${index.name}`);

      if (!indexes.length) {
        result = {
          ...record, NORMALIZED_PHONE: phone,
          CHECK_STATUS: "NOT_CHECKED_NO_DATASET"
        };
        output.review.push(result);
      } else if (matches.length) {
        result = {
          ...record, NORMALIZED_PHONE: phone,
          CHECK_STATUS: "MATCH", MATCHED_LISTS: matches.join(";")
        };
        output.match.push(result);
      } else if (indexes.some(index =>
        datasetFreshness(index.metadata) !== "CURRENT_REVIEW_DATE_SET"
      )) {
        result = {
          ...record, NORMALIZED_PHONE: phone,
          CHECK_STATUS: "REVIEW_REQUIRED_DATASET_FRESHNESS"
        };
        output.review.push(result);
      } else {
        result = {
          ...record, NORMALIZED_PHONE: phone,
          CHECK_STATUS: "NO_MATCH_IN_LOADED_LISTS"
        };
        output.noMatch.push(result);
      }
    }
    result.CALL_PERMISSION_STATUS = "NOT_ESTABLISHED_BY_DNC_CHECKER";
    output.fullReport.push(result);
  }

  function scrub(leads, leadColumn, lists) {
    const output = createOutput();
    const indexes = makeIndexes(lists);
    const seen = new Set();
    for (const record of (leads || [])) {
      processRecord(record, leadColumn, indexes, seen, output);
    }
    return output;
  }

  async function scrubAsync(leads, leadColumn, lists, onProgress, chunkSize = 2000) {
    const output = createOutput();
    const indexes = makeIndexes(lists);
    const seen = new Set();
    const total = (leads || []).length;

    for (let start = 0; start < total; start += chunkSize) {
      const end = Math.min(start + chunkSize, total);
      for (let i = start; i < end; i++) {
        processRecord(leads[i], leadColumn, indexes, seen, output);
      }
      if (onProgress) onProgress(end, total);
      if (end < total) await new Promise(resolve => setTimeout(resolve, 0));
    }
    return output;
  }


  // Strict validation for local database backups and client isolation.
  function validateDatabase(input) {
    const errors = [];
    const forbidden = new Set(["__proto__", "prototype", "constructor"]);
    const plain = value => value !== null &&
      typeof value === "object" && !Array.isArray(value) &&
      (Object.getPrototypeOf(value) === Object.prototype ||
       Object.getPrototypeOf(value) === null);

    let source = input;
    if (plain(input) && input.format === "us-bulk-dnc-checker") {
      if (input.version !== 1 || !plain(input.database))
        return { valid: false, errors: ["Unsupported backup format/version"], database: {} };
      source = input.database;
    }

    if (!plain(source))
      return { valid: false, errors: ["Database must be a plain object"], database: {} };

    const clients = Object.keys(source);
    if (clients.length > 500)
      errors.push("Database exceeds 500 clients");

    const clean = Object.create(null);
    for (const client of clients) {
      if (forbidden.has(client) || !client.trim() ||
          client.length > 100 || client !== client.trim()) {
        errors.push("Invalid client key");
        continue;
      }

      const datasets = source[client];
      if (!Array.isArray(datasets) || datasets.length > 500) {
        errors.push(`Invalid dataset collection for ${client}`);
        continue;
      }

      clean[client] = [];
      for (let i = 0; i < datasets.length; i++) {
        const item = datasets[i];
        if (!plain(item)) {
          errors.push(`${client}: dataset ${i + 1} is not an object`);
          continue;
        }

        if (typeof item.name !== "string" || !item.name.trim() ||
            item.name.length > 255 ||
            typeof item.column !== "string" || !item.column.trim() ||
            item.column.length > 128 || !Array.isArray(item.rows) ||
            item.rows.length > 1000000) {
          errors.push(`${client}: invalid dataset metadata at item ${i + 1}`);
          continue;
        }

        if (item.metadata !== undefined && !plain(item.metadata)) {
          errors.push(`${client}: invalid provenance metadata`);
          continue;
        }

        let badRows = false;
        for (const row of item.rows) {
          if (!plain(row)) { badRows = true; break; }
          const keys = Object.keys(row);
          if (keys.length > 500 || keys.some(k => forbidden.has(k)) ||
              keys.some(k => !["string", "number", "boolean"].includes(typeof row[k]))) {
            badRows = true;
            break;
          }
        }
        if (badRows) {
          errors.push(`${client}: invalid row data in ${item.name}`);
          continue;
        }

        const metadata = item.metadata || {};
        const safeMetadata = {};
        for (const key of ["sourceName", "sourceType", "jurisdiction",
                           "effectiveDate", "reviewBy", "notes"]) {
          const value = metadata[key];
          if (value !== undefined && typeof value !== "string") {
            badRows = true;
            break;
          }
          if (value !== undefined)
            safeMetadata[key] = value.slice(0, 1000);
        }
        if (badRows) {
          errors.push(`${client}: invalid provenance fields in ${item.name}`);
          continue;
        }

        // The owning client key is authoritative; never trust an imported
        // item's client field to select another client's screening data.
        clean[client].push({
          name: item.name,
          client,
          column: item.column,
          rows: item.rows,
          metadata: safeMetadata,
          quality: inspectDataset(item.rows, item.column)
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      database: errors.length === 0 ? clean : {}
    };
  }

  const api = {
    normalizePhone, validateClientName, upsertClientDatasets, removeClient, removeClientDataset, exportClientDatabase, restoreClientDatabase, parseCSV, findPhoneColumn,
    scrub, scrubAsync, makeIndexes, safeCSVValue, datasetFreshness,
    validateDatabase, inspectDataset, summarizeAudit, appendAuditHistory, validateAuditHistory, createScreeningSnapshot, evaluateScreeningPreflight
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DNCCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
