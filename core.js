(function (root) {
  "use strict";

  function normalizePhone(value) {
    let digits = String(value ?? "").replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    if (digits.length !== 10) return null;
    if ("01".includes(digits[0]) || "01".includes(digits[3])) return null;
    return digits;
  }

  function parseCSV(input) {
    const rows = [];
    let row = [], field = "", quoted = false;
    const s = String(input ?? "").replace(/^\uFEFF/, "");

    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c === '"' && s[i + 1] === '"') {
          field += '"'; i++;
        } else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else if (c !== "\r") field += c;
    }

    row.push(field);
    if (row.some(v => v !== "")) rows.push(row);
    if (!rows.length) return { headers: [], records: [] };

    const headers = rows.shift().map(v => v.trim());
    const records = rows.filter(r => r.some(v => v !== "")).map(r => {
      const obj = {};
      headers.forEach((h, i) => obj[h] = r[i] ?? "");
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

  const api = {
    normalizePhone, parseCSV, findPhoneColumn,
    scrub, scrubAsync, makeIndexes, safeCSVValue, datasetFreshness
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DNCCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
