// Plain Node test for the colours of a year (web/src/year-tone.js, data/photo-tones.json): node web/tests/year-tone.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NO_TONE, toneOf, toneEase } from "../src/year-tone.js";
import { photoOfYear } from "../src/museum-photo.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, "data", f), "utf8"));
const [tones, photos] = [read("photo-tones.json"), read("museum-photos.json")];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const through = (m, c) => [0, 4, 8].map((r) => m[r] * c[0] + m[r + 1] * c[1] + m[r + 2] * c[2] + m[r + 3]);
const spread = (c) => Math.max(...c) - Math.min(...c);
const kindOf = (id) => tones.photos[id].kind;

test("every photo has its row, every year of the table its colours", () => {
  assert.deepEqual(Object.keys(tones.photos).sort(), photos.photos.map((p) => p.id).sort());
  for (const y of Object.keys(photos.years)) assert.ok(toneOf(tones, photoOfYear(photos, y)), y);
});
test("a black-and-white photo makes the square 85 to 95 % grey", () => {
  const grey = photos.photos.filter((p) => kindOf(p.id) === "grey");
  assert.ok(grey.length > 5);
  for (const p of grey) {
    assert.equal(tones.photos[p.id].measured.colour, false);
    for (const c of [[0.8, 0.3, 0.2], [0.2, 0.4, 0.7], [0.9, 0.7, 0.2]]) assert.ok(spread(through(toneOf(tones, p), c)) < 0.19 * spread(c), p.id);
  }
});
test("every photo brings the square nearer to its own brightness and its own warm or cool colour", () => {
  const scan = tones.scan.mean;
  const light = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const warm = (c) => Math.log(c[0] / c[2]);
  for (const p of photos.photos) {
    const year = (Number(p.date.from.slice(0, 4)) + Number(p.date.to.slice(0, 4))) / 2;
    if (kindOf(p.id) !== "grey") assert.equal(kindOf(p.id), year < 2000 ? "film" : "today", p.id);
    const goal = tones.photos[p.id].measured.mean;
    const now = through(toneOf(tones, p), scan);
    const off = (f, c) => Math.abs(f(c) - f(goal));
    // A photo lighter than the scan: the square gets no darker, and stops short of it, or the snow would be a blank white.
    assert.ok(light(goal) > light(scan) ? light(now) >= light(scan) - 0.01 : off(light, now) <= Math.max(0.1, 0.62 * off(light, scan)), `${p.id} light ${light(now)} for ${light(goal)}`);
    assert.ok(off(warm, now) <= Math.max(0.06, 0.62 * off(warm, scan)), `${p.id} warmth ${warm(now)} for ${warm(goal)}`);
  }
});
test("snow stays the brightest thing by far, also in the evening, and no colour runs away", () => {
  for (const [id, { matrix, measured }] of Object.entries(tones.photos)) {
    const snow = through(matrix, [0.88, 0.9, 0.93]);
    const paving = through(matrix, [0.38, 0.36, 0.36]);
    const evening = measured.mean[1] < 0.45;
    assert.ok(snow.every((v) => v > (evening ? 0.4 : 0.6) && v < 1.15), `${id} ${snow}`);
    assert.ok(snow[1] - paving[1] > 0.3, `${id} snow ${snow[1]}, paving ${paving[1]}`);
    assert.ok(through(matrix, [0, 0, 0]).every((v) => v > -0.13 && v < 0.15), id);
  }
});
test("a table that is missing, of another shape or broken gives no tone", () => {
  const p = photos.photos[0];
  for (const t of [null, {}, { ...tones, schema: "x" }, { ...tones, photos: {} }, { ...tones, photos: { [p.id]: { matrix: [1, 2] } } }, { ...tones, photos: { [p.id]: { matrix: Array(12).fill("1") } } }]) assert.equal(toneOf(t, p), null);
  assert.equal(toneOf(tones, null), null);
});
test("one tone goes into the next with no jump, also when a new one comes on the way", () => {
  const [a, b] = Object.values(tones.photos).map((r) => r.matrix);
  const e = toneEase();
  e.set(a);
  assert.deepEqual([e.now, e.moving], [a, false]);
  e.set(b, 1000);
  let last = e.now;
  let most = 0;
  for (let i = 0; i < 95; i++) {
    if (i === 30) e.set(null, 1000);
    e.step(1000 / 60);
    most = Math.max(most, ...e.now.map((v, k) => Math.abs(v - last[k])));
    last = e.now;
  }
  assert.ok(most < 0.04, String(most));
  assert.deepEqual([e.now, e.moving, e.step(16)], [NO_TONE, false, false]);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log("ok    " + name); } catch (e) { failed += 1; console.log("FAIL  " + name + ": " + e.message); }
}
process.exit(failed ? 1 : 0);
