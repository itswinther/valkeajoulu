// The extra line of a year with a record or a streak (web/src/year-note.js), against the real FMI file and against
// made-up rows.   node web/tests/year-note.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { noteFact, noteFor } from "../src/year-note.js";
import { verdictFor } from "../src/facts.js";
import { STRINGS } from "../src/i18n.js";

let failed = 0;
function test(name, fn) {
  try { fn(); console.log("ok    " + name); } catch (e) { failed += 1; console.log("FAIL  " + name + ": " + e.message); }
}

const data = JSON.parse(fs.readFileSync(new URL("../../data/fmi-dec24.json", import.meta.url), "utf8"));
const fmi = { data, from: data.accepted_years[0], to: data.accepted_years[1] };
const all = Array.from({ length: fmi.to - fmi.from + 1 }, (_, i) => fmi.from + i);

test("the records", () => {
  assert.equal(noteFact(fmi, 1915).kind, "deepest");
  for (const y of [1941, 1965]) assert.deepEqual(noteFact(fmi, y), { kind: "onlyMore", year: 1915 });
  assert.deepEqual(noteFact(fmi, 2010), { kind: "deepestSince", year: 1965 });
  assert.equal(noteFact(fmi, 2015).kind, "warmest");
});
test("the streaks: place, length and ends", () => {
  assert.deepEqual(noteFact(fmi, 1987), { kind: "run", place: 2, length: 5, first: 1986, last: 1990, white: true });
  assert.deepEqual(noteFact(fmi, 1937), { kind: "run", place: 1, length: 9, first: 1937, last: 1945, white: true });
  assert.deepEqual(noteFact(fmi, 2017), { kind: "run", place: 3, length: 3, first: 2015, last: 2017, white: false });
});
test("a bare morning with snowfall in the picture says that both are true", () => {
  const both = all.filter((y) => noteFact(fmi, y)?.kind === "fellLater");
  assert.deepEqual(both, [1929, 1930, 1949, 1950, 1953, 1991]);
  for (const y of both) assert.ok(data.years[y].raw.snow.startsWith("-1") && data.years[y].precip_mm > 0 && data.years[y].tmean_c <= 0, String(y));
});
test("an ordinary year, a year that is neither and a year without a row have none", () => {
  for (const y of [1920, 1982, 1985, 1994, 2000, 2024, 2025, 1900]) assert.equal(noteFact(fmi, y), null, String(y));
});
test("every streak told is one unbroken run in the data", () => {
  for (const y of all) {
    const f = noteFact(fmi, y);
    if (f?.kind !== "run") continue;
    const v = verdictFor(data.years[y]);
    for (let k = f.first; k <= f.last; k += 1) assert.equal(verdictFor(data.years[k]), v);
    for (const k of [f.first - 1, f.last + 1]) if (data.years[k] && k >= fmi.from) assert.notEqual(verdictFor(data.years[k]), v);
    assert.equal(f.first + f.place - 1, y);
  }
});
test("all three languages have words for every year, and none repeats the card's own numbers", () => {
  let n = 0;
  for (const y of all) for (const lang of ["fi", "sv", "en"]) {
    const s = noteFor(fmi, y, STRINGS[lang]);
    if (s === null) continue;
    n += 1;
    assert.ok(!/undefined|NaN|null/.test(s), `${y} ${lang}: ${s}`);
    assert.ok(s.length <= 60, `${y} ${lang} is long: ${s}`);
    assert.ok(!/ cm|°C/.test(s), `${y} ${lang}: ${s}`);
  }
  console.log(`info  ${n / 3} of ${all.length} years have an extra line`);
});
test("a missing measurement is never a record", () => {
  const years = Object.fromEntries([[2000, 5], [2001, null], [2002, 3]].map(([y, s]) => [y, { snow_cm: s, tmean_c: null, raw: { snow: String(s) } }]));
  assert.equal(noteFact({ data: { years }, from: 2000, to: 2002 }, 2001), null);
});

process.exit(failed ? 1 : 0);
