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

const leads = parsed.records;
const lists = {
  federal: {
    column: "number",
    rows: [{ number: "2025550100" }]
  }
};
const result = C.scrub(leads, "phone", lists);

assert.equal(result.match.length, 1);
assert.equal(result.noMatch.length, 1);
assert.equal(result.review.length, 0);

const unknown = C.scrub(leads, "phone", {});
assert.equal(unknown.review.length, 2);
assert.equal(unknown.noMatch.length, 0);

console.log("PASS: phone normalization");
console.log("PASS: CSV quoted-field parsing");
console.log("PASS: phone column detection");
console.log("PASS: loaded-list matching");
console.log("PASS: missing dataset never marked clean");
console.log("ALL TESTS PASSED");
