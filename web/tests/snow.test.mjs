// Plain Node test for the weather -> snow rules (web/src/snow.js) and the fact line's special cases
// (web/src/facts.js), on real rows of data/fmi-dec24.json where the data has them.
//   node web/tests/snow.test.mjs   (npm run check:web runs it first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { snowCoverage, isFallingSnow, isRawZeroSnow, weatherFor, SNOW_COLOUR } from "../src/snow.js";
import { snowPixels } from "../src/poster-snow.js";
import { factFor, verdictFor } from "../src/facts.js";
import { STRINGS } from "../src/i18n.js";
import { createBlend } from "../src/blend.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log("ok    " + name); } catch (e) { failed++; console.log("FAIL  " + name + ": " + e.message); }
};

test("no snow, no measurement and junk leave the scene untouched", () => {
  for (const v of [0, -1, null, undefined, NaN, "11"]) assert.deepEqual(snowCoverage(v), { cover: 0, deep: 0 }, String(v));
});
test("thin snow is patchy", () => {
  assert.equal(snowCoverage(1).cover, 0.15);
  assert.equal(snowCoverage(5).cover, 0.45);
  assert.ok(snowCoverage(3).cover > 0.15 && snowCoverage(3).cover < 0.45);
});
test("from 15 cm the up-facing surfaces are covered", () => {
  assert.equal(snowCoverage(10).cover, 0.75);
  assert.equal(snowCoverage(15).cover, 1);
  assert.equal(snowCoverage(63).cover, 1);
});
test("deep snow starts at 30 cm and is full at 50 cm", () => {
  assert.equal(snowCoverage(29).deep, 0);
  assert.equal(snowCoverage(40).deep, 0.5);
  assert.equal(snowCoverage(63).deep, 1);
});
test("coverage never decreases with depth", () => {
  let last = -1;
  for (let cm = 0; cm <= 80; cm += 0.5) { const c = snowCoverage(cm).cover + snowCoverage(cm).deep; assert.ok(c >= last, `at ${cm} cm`); last = c; }
});
test("falling snow needs precipitation above 0 mm and a mean at or below 0 °C", () => {
  assert.equal(isFallingSnow({ precip_mm: 0.2, tmean_c: -3.1 }), true);
  assert.equal(isFallingSnow({ precip_mm: 0.2, tmean_c: 0 }), true);
  assert.equal(isFallingSnow({ precip_mm: 0.2, tmean_c: 0.1 }), false);
  assert.equal(isFallingSnow({ precip_mm: 0, tmean_c: -10 }), false);
  assert.equal(isFallingSnow({ precip_mm: null, tmean_c: -10 }), false);
  assert.equal(isFallingSnow({ precip_mm: 3, tmean_c: null }), false);
  assert.equal(isFallingSnow(null), false);
});
test("raw snow '0.0' is told apart from '-1.0' and from no value", () => {
  assert.equal(isRawZeroSnow({ raw: { snow: "0.0" } }), true);
  assert.equal(isRawZeroSnow({ raw: { snow: "-1.0" } }), false);
  assert.equal(isRawZeroSnow({ raw: { snow: "NaN" } }), false);
  assert.equal(isRawZeroSnow({ raw: {} }), false);
  assert.equal(isRawZeroSnow({}), false);
});

const dataFile = path.join(root, "data", "fmi-dec24.json");
if (fs.existsSync(dataFile)) {
  const data = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  const [from, to] = data.accepted_years;
  const rows = Object.entries(data.years).map(([y, r]) => [Number(y), r]);
  const fmi = { data, from, to };
  test("the years whose raw snow is 0 come from the data and get their own words in en, fi and sv", () => {
    const zero = rows.filter(([y, r]) => y >= from && y <= to && isRawZeroSnow(r)).map(([y]) => y);
    assert.ok(zero.length > 0, "no raw-0 year in the accepted range");
    for (const y of zero) for (const lang of ["en", "fi", "sv"]) {
      const t = STRINGS[lang];
      const res = factFor(fmi, y, t);
      assert.ok(res.ok && res.parts.includes(t.snowAround), `${y} ${lang}: ${JSON.stringify(res.parts)}`);
      assert.ok(!res.parts.includes(t.noSnow), `${y} ${lang} says no snow`);
    }
    console.log("info  raw-0 years: " + zero.join(", "));
  });
  test("a year with raw -1 says no snow and draws no lying snow", () => {
    const y = rows.find(([yy, r]) => yy >= from && yy <= to && r.raw?.snow === "-1.0")?.[0];
    assert.ok(y, "no raw -1 year");
    const res = factFor(fmi, y, STRINGS.en);
    assert.ok(res.parts.includes(STRINGS.en.noSnow), JSON.stringify(res.parts));
    assert.equal(weatherFor(data.years[String(y)]).cover, 0);
  });
  test("a real row with no temperature shows the words for it, never a number", () => {
    // Every accepted year has a temperature; the rows before 1882 have none (and no snow depth either).
    // The accepted range is widened here only, to reach the latest such row.
    const y = rows.filter(([, r]) => r.tmean_c === null).map(([yy]) => yy).sort((a, b) => b - a)[0];
    assert.ok(y, "no row without a temperature");
    const res = factFor({ data, from: y, to }, y, STRINGS.en);
    assert.ok(res.ok && res.parts.includes(STRINGS.en.noTempMeasurement), JSON.stringify(res.parts));
    assert.ok(!res.parts.some((p) => /°C/.test(p)), JSON.stringify(res.parts));
    assert.deepEqual(weatherFor(data.years[String(y)]).cover, data.years[String(y)].snow_cm === null ? 0 : weatherFor(data.years[String(y)]).cover);
    console.log(`info  missing temperature: ${y} -> ${res.parts.join(" · ")}`);
  });
  test("the answer: yes from 1 cm, no for raw -1, neither for raw 0, none without a measurement", () => {
    assert.equal(verdictFor({ snow_cm: 1, raw: { snow: "1.0" } }), "yes");
    assert.equal(verdictFor({ snow_cm: 0, raw: { snow: "-1.0" } }), "no");
    assert.equal(verdictFor({ snow_cm: 0, raw: { snow: "0.0" } }), "around");
    assert.equal(verdictFor({ snow_cm: null, raw: { snow: null } }), null);
    for (const [y, r] of rows) {
      if (y < from || y > to) continue;
      const v = verdictFor(r);
      assert.equal(v, r.snow_cm === null ? null : r.snow_cm >= 1 ? "yes" : isRawZeroSnow(r) ? "around" : "no", String(y));
      for (const lang of ["en", "fi", "sv"]) {
        const res = factFor(fmi, y, STRINGS[lang]);
        assert.equal(res.answer, v ? STRINGS[lang].answer[v] : null, `${y} ${lang}`);
        assert.ok(res.parts[2].startsWith(STRINGS[lang].mean("").trim()), `${y} ${lang}: ${res.parts[2]}`);
      }
    }
    const longest = ["en", "fi", "sv"].map((lang) => rows.filter(([y]) => y >= from && y <= to).map(([y]) => factFor(fmi, y, STRINGS[lang]).parts.join(" · ")).sort((a, b) => b.length - a.length)[0]);
    console.log("info  longest fact lines: " + longest.map((x) => `"${x}" (${x.length})`).join("; "));
  });
  test("falling-snow years exist and every one has precipitation and frost", () => {
    const falling = rows.filter(([y, r]) => y >= from && y <= to && isFallingSnow(r));
    assert.ok(falling.length > 0);
    for (const [, r] of falling) assert.ok(r.precip_mm > 0 && r.tmean_c <= 0);
  });
} else console.log("info  data/fmi-dec24.json missing: data tests skipped");

// The flat picture's snow (web/src/poster-snow.js) applies the same rule to a snow map.
test("the shader and the flat picture use the same snow colour numbers", () => {
  const shader = fs.readFileSync(path.join(root, "web", "src", "snow-layer.js"), "utf8");
  const f = (x) => x.toFixed(2);
  assert.ok(shader.includes(`vec3(${SNOW_COLOUR.lit.map(f).join(", ")}) * (1.0 + ${f(SNOW_COLOUR.deepBoost)} * `), "lit and deep boost");
  assert.ok(shader.includes(`vec3(${SNOW_COLOUR.shade.map(f).join(", ")})`), "shade");
  assert.ok(shader.includes(`smoothstep(${f(SNOW_COLOUR.lumFrom)}, ${f(SNOW_COLOUR.lumTo)}, lum)`), "brightness ramp");
  assert.ok(shader.includes(`amount * ${f(SNOW_COLOUR.strength)})`), "strength");
});
test("flat picture: no snow for 0 cm (raw -1 and raw 0), none without a measurement", () => {
  const px = new Uint8ClampedArray([120, 120, 120, 255]);
  const map = new Uint8ClampedArray([255, 255, 255, 255]); // fully up-facing, noise at its top
  for (const row of [{ snow_cm: 0, raw: { snow: "-1.0" } }, { snow_cm: 0, raw: { snow: "0.0" } }, { snow_cm: null, raw: { snow: null } }, null]) {
    assert.equal(snowPixels(px, map, weatherFor(row)), null, JSON.stringify(row));
  }
});
test("flat picture: full cover on an up-facing pixel mixes the snow colour at the shader's strength; walls stay bare", () => {
  const px = new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255]);
  const map = new Uint8ClampedArray([255, 255, 128, 255, 0, 0, 200, 255]); // floor, then a wall (not up-facing)
  const out = snowPixels(px, map, snowCoverage(20));
  assert.equal(out[3], Math.round(255 * SNOW_COLOUR.strength));
  assert.equal(out[0], Math.round(255 * SNOW_COLOUR.lit[0]));
  assert.equal(out[7], 0);
});
test("flat picture: thin snow lies only where the noise is above the cover's threshold", () => {
  const px = new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255]);
  const map = new Uint8ClampedArray([255, 255, 250, 255, 255, 255, 60, 255]); // same floor, high and low noise
  const out = snowPixels(px, map, snowCoverage(1)); // cover 0.15
  assert.ok(out[3] > 200 && out[7] === 0, `${out[3]} ${out[7]}`);
});

// The ease between two years' snow (web/src/blend.js, used by web/src/scene.js with ms = 1000).
const frames = (b, dt, n) => { const out = []; for (let i = 0; i < n; i++) out.push(b.step(dt)); return out; };
test("a change of year eases from the old depth to the new one and reaches it within 1.2 s of drawn frames", () => {
  const b = createBlend({ ms: 1000 });
  b.set({ cover: 0.15, deep: 0, fall: 0 }, { instant: true });
  b.set({ cover: 1, deep: 0.5, fall: 1 });
  assert.deepEqual(b.now, { cover: 0.15, deep: 0, fall: 0 }, "nothing jumps when the target is set");
  const seen = frames(b, 1000 / 60, 72).filter(Boolean); // 1.2 s at 60 fps
  assert.deepEqual(b.now, { cover: 1, deep: 0.5, fall: 1 });
  assert.equal(b.moving, false);
  for (let i = 1; i < seen.length; i++) {
    assert.ok(seen[i].cover >= seen[i - 1].cover, "the snow only grows on the way up (no flash)");
    assert.ok(seen[i].cover - seen[i - 1].cover <= 0.04, `no frame moves more than 0.04 of the cover (${seen[i].cover - seen[i - 1].cover})`);
  }
  const atHalf = createBlend({ ms: 1000 });
  atHalf.set({ cover: 1, deep: 0, fall: 0 });
  frames(atHalf, 100, 5);
  assert.ok(Math.abs(atHalf.now.cover - 0.5) < 1e-9, "half way after 500 ms");
});
test("the blend runs on drawn frames only: a hold before the first frame does not shorten it", () => {
  const b = createBlend({ ms: 1000 });
  b.set({ cover: 1, deep: 0, fall: 0 });
  // The scene holds its frame for 480 ms (the glass changing shape): no step() is called, so nothing is spent.
  const first = b.step(16);
  assert.ok(first.cover < 0.01, `the first drawn frame after the hold is still near the old snow (${first.cover})`);
  frames(b, 16, 50); // 816 ms more
  assert.equal(b.moving, true);
  frames(b, 16, 20);
  assert.equal(b.moving, false);
});
test("a year changed again during the blend starts from wherever the snow is", () => {
  const b = createBlend({ ms: 1000 });
  b.set({ cover: 1, deep: 1, fall: 1 });
  frames(b, 100, 3);
  const mid = b.now;
  assert.ok(mid.cover > 0 && mid.cover < 1);
  b.set({ cover: 0, deep: 0, fall: 0 });
  assert.deepEqual(b.now, mid, "no jump at the new target");
  const next = b.step(16);
  assert.ok(next.cover <= mid.cover && mid.cover - next.cover < 0.01, "it melts from there, a little at a time");
  frames(b, 100, 10);
  assert.deepEqual(b.now, { cover: 0, deep: 0, fall: 0 });
});
test("reduced motion: the new snow at once, nothing left to ease", () => {
  const b = createBlend({ ms: 1000 });
  b.set({ cover: 1, deep: 0, fall: 0 });
  frames(b, 100, 3);
  const drawn = b.set({ cover: 0.45, deep: 0, fall: 0 }, { instant: true });
  assert.deepEqual(drawn, { cover: 0.45, deep: 0, fall: 0 });
  assert.equal(b.moving, false);
  assert.equal(b.step(16), null);
});
test("missing or junk values in a target count as no snow", () => {
  const b = createBlend({ ms: 1000 });
  assert.deepEqual(b.set({ cover: NaN, deep: undefined }, { instant: true }), { cover: 0, deep: 0, fall: 0 });
  assert.deepEqual(b.set(null, { instant: true }), { cover: 0, deep: 0, fall: 0 });
});

console.log(failed ? "FAIL" : "PASS");
process.exit(failed ? 1 : 0);
