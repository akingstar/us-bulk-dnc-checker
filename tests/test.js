"use strict";
const assert = require("node:assert/strict");
const C = require("../core.js");

assert.equal(C.normalizePhone("2025550100"), "2025550100");
assert.equal(C.normalizePhone("+1 (202) 555-0100"), "2025550100");
assert.equal(C.normalizePhone("123"), null);
assert.equal(C.normalizePhone("0005550100"), null);

const parsed = C.parseCSV(
  'phone,name\r\n2025550100,"Smith, John"\r\n2025550101,Alice\r\n'
);
assert.equal(parsed.records.length, 2);
assert.equal(parsed.records[0].name, "Smith, John");
assert.equal(C.findPhoneColumn(parsed.headers), "phone");

const leads = [
  ...parsed.records,
  { phone: "2025550100", name: "Duplicate" },
  { phone: "bad-number", name: "Invalid" }
];

const lists = {
  federal: {
    column: "number",
    rows: [
      { number: "2025550100" },
      { number: "+1 202-555-0100" }
    ]
  },
  internal: {
    column: "phone",
    rows: [{ phone: "2025550199" }]
  }
};

const result = C.scrub(leads, "phone", lists);
assert.equal(result.match.length, 1);
assert.equal(result.noMatch.length, 1);
assert.equal(result.duplicates.length, 1);
assert.equal(result.review.length, 1);
assert.equal(result.fullReport.length, 4);
assert.equal(result.fullReport[0].CHECK_STATUS, "MATCH");
assert.equal(result.fullReport[1].CHECK_STATUS, "NO_MATCH_IN_LOADED_LISTS");
assert.equal(result.fullReport[2].CHECK_STATUS, "DUPLICATE");
assert.equal(result.fullReport[3].CHECK_STATUS, "INVALID_PHONE");

const unknown = C.scrub(parsed.records, "phone", {});
assert.equal(unknown.review.length, 2);
assert.equal(unknown.noMatch.length, 0);
assert.ok(unknown.fullReport.every(r =>
  r.CHECK_STATUS === "NOT_CHECKED_NO_DATASET"
));

const manyLeads = Array.from({ length: 50000 }, (_, i) => ({
  phone: `202555${String(i % 10000).padStart(4, "0")}`
}));
const manyLists = {
  test: {
    column: "phone",
    rows: Array.from({ length: 10000 }, (_, i) => ({
      phone: `202555${String(i).padStart(4, "0")}`
    }))
  }
};
const start = performance.now();
const large = C.scrub(manyLeads, "phone", manyLists);
const elapsed = Math.round(performance.now() - start);
assert.equal(large.fullReport.length, 50000);
assert.equal(
  large.match.length + large.noMatch.length + large.duplicates.length,
  50000
);

console.log("PASS: phone normalization");
console.log("PASS: quoted CSV parsing and phone-column detection");
console.log("PASS: indexed multi-list matching");
console.log("PASS: duplicate and invalid-phone classification");
console.log("PASS: full report contains every input row");
console.log("PASS: missing dataset never marked clean");
console.log(`PERFORMANCE: 50,000 rows screened in ${elapsed} ms`);
console.log("ALL TESTS PASSED");
