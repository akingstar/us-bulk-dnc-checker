(function (root) {
  "use strict";

  function normalizePhone(value) {
    let digits = String(value ?? "").replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) {
      digits = digits.slice(1);
    }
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
        } else if (c === '"') {
          quoted = false;
        } else {
          field += c;
        }
      } else if (c === '"') {
        quoted = true;
      } else if (c === ",") {
        row.push(field); field = "";
      } else if (c === "\n") {
        row.push(field); rows.push(row);
        row = []; field = "";
      } else if (c !== "\r") {
        field += c;
      }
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

  function findPhoneColumn(headers) {
    const preferred = ["phone", "phone_number", "phonenumber",
      "mobile", "telephone", "number", "cell"];
    const normalized = headers.map(h => h.toLowerCase().replace(/[\s-]+/g, "_"));
    for (const name of preferred) {
      const index = normalized.indexOf(name);
      if (index >= 0) return headers[index];
    }
    return null;
  }

  function scrub(leads, leadColumn, lists, listColumns) {
    const seen = new Set();
    const output = { match: [], noMatch: [], review: [], duplicates: [] };

    const sets = Object.entries(lists).map(([name, data]) => ({
      name,
      numbers: data.rows.map(r => normalizePhone(r[data.column])).filter(Boolean)
    }));

    for (const record of leads) {
      const phone = normalizePhone(record[leadColumn]);
      if (!phone) {
        output.review.push({ ...record, CHECK_STATUS: "INVALID_PHONE" });
        continue;
      }

      if (seen.has(phone)) {
        output.duplicates.push({ ...record, NORMALIZED_PHONE: phone });
        continue;
      }
      seen.add(phone);

      const matches = sets.filter(s => s.numbers.includes(phone)).map(s => s.name);

      if (!sets.length) {
        output.review.push({
          ...record, NORMALIZED_PHONE: phone,
          CHECK_STATUS: "NOT_CHECKED_NO_DATASET"
        });
      } else if (matches.length) {
        output.match.push({
          ...record, NORMALIZED_PHONE: phone,
          CHECK_STATUS: "MATCH", MATCHED_LISTS: matches.join(";")
        });
      } else {
        output.noMatch.push({
          ...record, NORMALIZED_PHONE: phone,
          CHECK_STATUS: "NO_MATCH_IN_LOADED_LISTS"
        });
      }
    }
    return output;
  }

  const api = { normalizePhone, parseCSV, findPhoneColumn, scrub };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DNCCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
