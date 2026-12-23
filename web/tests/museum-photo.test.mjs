// Plain Node test for the museum photos shown before the 3D square (web/src/museum-photo.js, data/museum-photos.json):
// every year the box accepts has a photo from its own decade, with the date, credit and licence of its Finna record.
//   node web/tests/museum-photo.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { photoOfYear, snowDisagrees, objectPosition, creditText, sourcePhoto } from "../src/museum-photo.js";
import { photoCredit, photoImage, photoRecord } from "../src/eras.js";
import { STRINGS, recordDate } from "../src/i18n.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => JSON.parse(fs.readFileSync(path.join(root, ...p), "utf8"));
const table = read("data", "museum-photos.json");
const fmi = read("data", "fmi-dec24.json");
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const decade = (y) => Math.floor(y / 10);
const accepted = [];
for (let y = fmi.accepted_years[0]; y <= fmi.accepted_years[1]; y++) accepted.push(y);

test("every accepted year has a photo dated wholly inside the year's own decade", () => {
  for (const y of accepted) {
    const p = photoOfYear(table, y);
    assert.ok(p, `${y} has no photo`);
    for (const d of [p.date.from, p.date.to]) assert.equal(decade(Number(d.slice(0, 4))), decade(y), `${y}: photo dated ${p.date_raw}`);
  }
});
test("a year with no photo, an unknown table or no table gives none", () => {
  assert.equal(photoOfYear(table, 1910), null);
  assert.equal(photoOfYear({ ...table, schema: "other" }, 1962), null);
  assert.equal(photoOfYear({ ...table, photos: [] }, 1962), null);
  assert.equal(photoOfYear(null, 1962), null);
});
test("where a decade has photos with and without snow, the year's answer decides", () => {
  const kinds = {};
  for (const y of accepted) (kinds[decade(y)] ||= new Set()).add(photoOfYear(table, y).snow);
  for (const y of accepted) {
    if (kinds[decade(y)].size < 2 || table.exceptions[y]) continue;
    assert.equal(photoOfYear(table, y).snow, fmi.years[y].snow_cm >= 1 ? "yes" : "no", String(y));
  }
  assert.deepEqual(Object.keys(table.exceptions), ["2000"]);
});
test("every photo has its record's link and date; only PDM and CC BY 4.0", () => {
  for (const p of table.photos) {
    assert.equal(p.record_url, "https://www.finna.fi/Record/" + p.id);
    assert.ok(["PDM", "CC BY 4.0"].includes(p.licence));
    const days = p.date_raw.match(/\d{4}-\d{2}-\d{2}/g);
    if (days) assert.deepEqual([p.date.from, p.date.to], [days[0], days.at(-1)], p.id);
    else assert.deepEqual([p.date.from, p.date.to], [`${p.date_raw}-01-01`, `${p.date_raw}-12-31`], p.id);
  }
});
test("both files of every photo are on the site, in the stated size, at most 200 kB for a phone", () => {
  for (const p of table.photos) {
    for (const s of [p.tall, p.wide]) {
      const b = fs.readFileSync(path.join(root, "web", "public", s.url));
      assert.equal(b.length, s.bytes, s.url);
      assert.equal(b.toString("latin1", 8, 16), "WEBPVP8 ", `${s.url}: a plain WebP, so no metadata`);
      assert.deepEqual([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff], [s.width, s.height], s.url);
      assert.ok(s.focus.every((f) => f >= 0 && f <= 1), s.url);
    }
    assert.ok(p.tall.bytes <= 200_000, `${p.tall.url} ${p.tall.bytes}`);
  }
});
test("the record's date in words, never narrower than the record", () => {
  const d = (from, to) => ["en", "fi", "sv"].map((l) => STRINGS[l].museumPhoto({ from, to }));
  assert.deepEqual(d("1937-01-01", "1939-12-31"), ["Photo 1937–39", "Valokuva vuosilta 1937–39", "Fotografi från 1937–39"]);
  assert.deepEqual(d("1915-01-01", "1915-12-31"), ["Photo 1915", "Valokuva vuodelta 1915", "Fotografi från 1915"]);
  assert.deepEqual(d("1962-02-01", "1962-02-28"), ["Photo February 1962", "Valokuva helmikuulta 1962", "Fotografi från februari 1962"]);
  assert.deepEqual(d("1971-01-05", "1971-01-05"), ["Photo 5 January 1971", "Valokuva 5.1.1971", "Fotografi från 5 januari 1971"]);
  assert.equal(recordDate({ from: "1928-05-15", to: "1928-05-17" }, "en").text, "15 May 1928 – 17 May 1928");
  assert.equal(recordDate({ from: "1899-01-01", to: "1901-12-31" }, "en").text, "1899–1901");
});
test("a photo whose snow disagrees with the year's answer says it is from another day", () => {
  const [bare, snowy] = [{ snow: "no" }, { snow: "yes" }];
  assert.deepEqual(["yes", "no", "around", null].map((v) => [snowDisagrees(bare, v), snowDisagrees(snowy, v)]), [[true, false], [false, true], [false, true], [false, false]]);
  const date = { from: "1915-01-01", to: "1915-12-31" };
  assert.deepEqual(["en", "fi", "sv"].map((l) => STRINGS[l].photoOtherDay), ["Taken on another day", "Otettu toisena päivänä", "Taget en annan dag"]);
});
test("credit on the picture and in Sources, with and without a photographer", () => {
  const t = STRINGS.en;
  assert.equal(creditText({ photographers: ["von Bonin, Volker"], licence: "PDM" }, t), "Volker von Bonin, Helsinki City Museum, PDM");
  assert.equal(creditText({ photographers: [], licence: "PDM" }, t), "Helsinki City Museum, PDM");
  for (const p of table.photos) {
    const s = sourcePhoto(p);
    assert.equal(photoImage(s)?.url, p.wide.url);
    assert.equal(photoRecord(s), p.record_url);
    assert.ok(photoCredit(s, t).endsWith(p.licence));
  }
});
test("the focus point stays as near the middle as the picture allows", () => {
  assert.equal(objectPosition([0.5, 0.5], 1000, 1000, 390, 844), "50.00% 50.00%");
  assert.equal(objectPosition([0, 0.5], 1000, 1000, 390, 844), "0.00% 50.00%");
  // 844 px high, 844 wide: the focus at 30 % sits at 253.2, wanted at 195, so 58.2 of the 454 spare pixels go left.
  assert.equal(objectPosition([0.3, 0.5], 1000, 1000, 390, 844), "12.82% 50.00%");
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log("ok    " + name); } catch (e) { failed += 1; console.log("FAIL  " + name + ": " + e.message); }
}
process.exit(failed ? 1 : 0);
