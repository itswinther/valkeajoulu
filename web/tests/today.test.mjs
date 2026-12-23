// Plain Node test for today's scene (web/src/today.js) and the eras placed with its transform (web/src/eras.js):
// a point and a camera taken through both paths agree, the walk rehearsal's era camera lands at eye height looking
// level, and the page uses data/today.json only when it is usable.
//   node web/tests/today.test.mjs   (npm run check:web runs it first)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkToday, sceneFromToday, snowSurfacesOf, isRotation, groundFromColmap, groundFromPage, groundDirFromPage, meshPlacement, quatFromMatrix, eraCameraInGround } from "../src/today.js";
import { sceneFromEra, fromTodaysScan, usableRow } from "../src/eras.js";
import { STRINGS } from "../src/i18n.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const fx = JSON.parse(fs.readFileSync(path.join(root, "web", "tests", "today.walk.fixture.json"), "utf8"));
const T = { scale: fx.transform.scale, rotation: fx.transform.rotation, translation: fx.transform.translation };
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const near = (a, b, tol, what) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= tol, `${what}[${i}]: ${x} vs ${b[i]} (tolerance ${tol})`));

// What three.js does with the mesh's placement: p_world = position + scale * (q rotate p_local). Written out here
// independently of today.js (the quaternion rotation, not the matrix).
function placeLikeThree({ position, quaternion: [x, y, z, w], scale }, p) {
  const t = [2 * (y * p[2] - z * p[1]), 2 * (z * p[0] - x * p[2]), 2 * (x * p[1] - y * p[0])];
  const r = [p[0] + w * t[0] + (y * t[2] - z * t[1]), p[1] + w * t[1] + (z * t[0] - x * t[2]), p[2] + w * t[2] + (x * t[1] - y * t[0])];
  return r.map((v, i) => position[i] + scale * v);
}
const flip = (v) => [v[0], -v[1], -v[2]];

const good = () => ({
  schema: "today/1", id: "today-2026-12-21",
  splat: { url: "/splats/today/today-lod.rad", format: "rad-chunked", paged: true, splats: 2000000 },
  transform: JSON.parse(JSON.stringify(T)),
  camera: { position: [0, 1.5, 0], target: [0, 1.5, -10], fov: 55 },
  poster: {
    wide: { src: "/splats/today/today-poster-wide.jpg", width: 1280, height: 800, snowMap: "/splats/today/today-snowmap-wide.png" },
    tall: { src: "/splats/today/today-poster-tall.jpg", width: 640, height: 1280, snowMap: "/splats/today/today-snowmap-tall.png" },
  },
  credit: { kind: "own-scan", date: "2026-12-21" },
});

test("the walk's rotation is a rotation; the 4x4 in the file is scale * R and t", () => {
  assert.ok(isRotation(T.rotation));
  const M = fx.transform.matrix_4x4_row_major;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(M[i][j] - T.scale * T.rotation[i][j]) < 1e-9);
    assert.ok(Math.abs(M[i][3] - T.translation[i]) < 1e-12);
  }
});
test("a point: the mesh's placement (as three.js applies it) and the formula agree", () => {
  const at = meshPlacement(T);
  for (const p of [[0, 0, 0], [1, 2, 3], [-3.2, 0.5, 7.1], [0.4, -0.54, 0.2]]) {
    near(placeLikeThree(at, p), groundFromColmap(T, p), 1e-9, `colmap ${p}`);
    // A point given in the page frame (an era row's coordinates) goes back through the flip, then the same transform.
    near(groundFromPage(T, p), placeLikeThree(at, flip(p)), 1e-9, `page ${p}`);
  }
  // The 4x4 in the pipeline's file says the same.
  const M = fx.transform.matrix_4x4_row_major;
  const p = [1.5, -0.25, 2];
  near(groundFromColmap(T, p), [0, 1, 2].map((i) => M[i][0] * p[0] + M[i][1] * p[1] + M[i][2] * p[2] + M[i][3]), 1e-9, "4x4");
});
test("quaternion of a matrix: every branch round-trips", () => {
  const mats = [T.rotation, [[1, 0, 0], [0, -1, 0], [0, 0, -1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]];
  for (const m of mats) {
    const q = quatFromMatrix(m);
    assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-9);
    for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) near(placeLikeThree({ position: [0, 0, 0], quaternion: q, scale: 1 }, e), [m[0], m[1], m[2]].map((r) => r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), 1e-9, "axis");
  }
  near(quatFromMatrix([[1, 0, 0], [0, -1, 0], [0, 0, -1]]).map(Math.abs), [1, 0, 0, 0], 1e-12, "the flip is the stand-in's quaternion (1, 0, 0, 0)");
});
test("a camera: the walktest row's camera, through the page frame and through its own view matrix, lands in the same place", () => {
  const cam = fx.walktest.camera;
  const g = eraCameraInGround(cam, T);
  // The camera centre from the row's OpenCV world-to-camera matrix (COLMAP frame): C = -R^T t.
  const V = cam.scan.viewmat;
  const C = [0, 1, 2].map((i) => -(V[0][i] * V[0][3] + V[1][i] * V[1][3] + V[2][i] * V[2][3]));
  near(groundFromColmap(T, C), g.position, 2e-3, "centre"); // the row rounds its position to 0.1 mm in the page frame
  // Its viewing direction (R^T z) and up (-R^T y) the same way.
  const fwd = [0, 1, 2].map((i) => V[2][i]);
  const dir = (() => { const d = g.target.map((x, i) => x - g.position[i]); const l = Math.hypot(...d); return d.map((x) => x / l); })();
  near(groundDirFromPage(T, flip(fwd)), dir, 2e-3, "direction");
  near(groundDirFromPage(T, flip([0, 1, 2].map((i) => -V[1][i]))), g.up, 1e-4, "up");
});
test("the walktest camera stands at eye height above y = 0, looking level, upright", () => {
  const g = eraCameraInGround(fx.walktest.camera, T);
  const d = g.target.map((x, i) => x - g.position[i]);
  const pitch = (Math.asin(d[1] / Math.hypot(...d)) * 180) / Math.PI;
  console.log(`  walktest camera in the ground frame: eye ${g.position[1].toFixed(3)} m, pitch ${pitch.toFixed(2)} deg, up.y ${g.up[1].toFixed(4)}, fov ${g.fov}`);
  assert.ok(g.position[1] > 1.0 && g.position[1] < 2.0, `eye height ${g.position[1]} m (the scale assumes ${fx.transform.assumed_camera_height_m} m)`);
  assert.ok(Math.abs(pitch) < 10, `pitch ${pitch} deg`);
  assert.ok(g.up[1] > 0.98, `up ${g.up}`);
  assert.equal(g.fov, fx.walktest.camera.fov);
});
test("today's file: usable as given, and each broken part makes it unusable", () => {
  assert.equal(checkToday(good()).ok, true);
  const s = sceneFromToday(good());
  assert.equal(s.id, "today-2026-12-21");
  assert.equal(s.paged, true);
  assert.equal(s.today, true);
  assert.equal(s.standin, false);
  assert.equal(s.poster.wide.snowMap, "/splats/today/today-snowmap-wide.png");
  const breaks = [
    (j) => { j.schema = "today/2"; }, (j) => { j.id = "Today!"; }, (j) => { j.splat.url = "https://elsewhere.example/x.rad"; },
    (j) => { j.splat.format = "glb"; }, (j) => { j.transform.scale = 0; }, (j) => { j.transform.rotation[0][0] = 2; },
    (j) => { j.transform.rotation = [[1, 0, 0], [0, 1, 0], [0, 0, -1]]; }, (j) => { j.transform.translation = [0, 1]; },
    (j) => { j.camera.fov = 200; }, (j) => { delete j.camera.target; }, (j) => { delete j.poster.tall; },
    (j) => { j.poster.wide.src = "/elsewhere/x.png"; }, (j) => { j.credit.kind = "museum"; }, (j) => { j.credit.date = "21.12.2026"; },
  ];
  for (const b of breaks) { const j = good(); b(j); assert.equal(checkToday(j).ok, false, String(b)); assert.equal(sceneFromToday(j), null); }
  for (const j of [null, 1, "x", {}, []]) assert.equal(sceneFromToday(j), null);
});
test("the map of upward surfaces: passed on when usable, left out (snow on the ground only) when not", () => {
  const surfaces = { src: "/splats/today/today-snowsurf.png", origin_xz: [-16, -37.5], cell_m: 0.25, height_step_m: 0.25, band_m: [0.3, 0.15, 0.25, 0.4] };
  const j = { ...good(), snowSurfaces: surfaces };
  assert.equal(checkToday(j).ok, true);
  assert.deepEqual(sceneFromToday(j).snowSurfaces, surfaces);
  assert.equal(sceneFromToday(good()).snowSurfaces, undefined);
  const breaks = [
    (m) => { m.src = "https://elsewhere.example/x.png"; }, (m) => { m.src = "/splats/today/x.jpg"; }, (m) => { m.origin_xz = [0]; },
    (m) => { m.origin_xz = [0, NaN]; }, (m) => { m.cell_m = 0; }, (m) => { m.height_step_m = -1; }, (m) => { m.band_m = [0.3, 0.15, 0.25]; },
    (m) => { m.band_m = [0.1, 0.15, 0.25, 0.4]; }, (m) => { m.band_m = [0.3, 0.15, 0.5, 0.4]; }, (m) => { m.band_m = [0.3, 0.15, 0.25, 9]; },
  ];
  for (const b of breaks) {
    const m = JSON.parse(JSON.stringify(surfaces)); b(m);
    assert.equal(snowSurfacesOf({ snowSurfaces: m }), null, String(b));
    const s = sceneFromToday({ ...good(), snowSurfaces: m });
    assert.ok(s && s.snowSurfaces === undefined, String(b));
  }
  // An era re-aged from the same scan uses the same map.
  const row = {
    id: "walktest", standin: false, serves: [{ from: 1950, to: 1959 }], years: { from: 1950, to: 1959 },
    splat: { url: "/splats/today/walk-lod.rad", format: "rad-chunked" },
    poster: good().poster, camera: fx.walktest.camera, photo: { photographers: [] }, reage: { scan: fx.walktest.reage.scan },
  };
  assert.deepEqual(sceneFromEra(row, sceneFromToday(j)).snowSurfaces, surfaces);
  assert.equal(sceneFromEra(row, null).snowSurfaces, undefined);
});
test("an era row from today's scan gets the transform and a ground-frame camera; other rows keep the flip", () => {
  const today = sceneFromToday(good());
  const row = {
    id: "walktest", standin: false, serves: [{ from: 1950, to: 1959 }], years: { from: 1950, to: 1959 },
    splat: { url: "/splats/today/walk-lod.rad", format: "rad-chunked" },
    poster: good().poster, camera: fx.walktest.camera, photo: { photographers: [] }, reage: { scan: fx.walktest.reage.scan },
  };
  assert.ok(usableRow(row));
  const s = sceneFromEra(row, today);
  assert.deepEqual(s.transform, today.transform);
  near(s.camera.position, eraCameraInGround(row.camera, T).position, 1e-12, "position");
  // Without today's scene, or for a row that names no scan, a stand-in row, or another scan: the row as it is.
  for (const [r, t] of [[row, null], [{ ...row, reage: undefined }, today], [{ ...row, standin: true }, today], [row, { ...today, scan: "/other/scene.ply" }]]) {
    const plain = sceneFromEra(r, t);
    assert.equal(plain.transform, undefined);
    assert.deepEqual(plain.camera.position, row.camera.position);
  }
  assert.equal(fromTodaysScan(row, { ...today, scan: fx.walktest.reage.scan }), true);
});
test("a view of its own for portrait screens: carried to the scene, optional, and refused when it is broken", () => {
  const tall = { position: [1, 1.7, 2], target: [5, 3, -4], fov: 27 };
  const s = sceneFromToday({ ...good(), cameraTall: tall });
  assert.deepEqual(s.cameraTall, tall);
  assert.deepEqual(s.camera, good().camera);
  assert.equal("cameraTall" in sceneFromToday(good()), false);
  for (const bad of [null, {}, { ...tall, fov: 0 }, { ...tall, fov: "27" }, { ...tall, position: [1, 2] }, { ...tall, target: undefined }]) {
    assert.deepEqual(checkToday({ ...good(), cameraTall: bad }), { ok: false, why: "cameraTall" });
  }
});
test("the label and the Sources line for today's scene, in en, fi and sv", () => {
  assert.equal(STRINGS.en.todayLabel("2026-12-21"), "3D scan of Senate Square, 21 December 2026");
  assert.equal(STRINGS.fi.todayLabel("2026-12-21"), "Senaatintorin 3D-skannaus 21.12.2026");
  assert.equal(STRINGS.sv.todayLabel("2026-12-21"), "3D-skanning av Senatstorget, 21 december 2026");
  for (const l of ["en", "fi", "sv"]) {
    assert.ok(STRINGS[l].srcToday("2026-12-21").includes("2026"));
    assert.ok(/21\.?–22/.test(STRINGS[l].srcToday("2026-12-22", "2026-12-21")), "both days of the filming");
    assert.ok(STRINGS[l].srcEraScan("2026-12-21").includes("2026"));
    assert.ok(!/first|ensimmäinen|första/i.test(STRINGS[l].todayLabel("2026-12-21")));
  }
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log("ok    " + name); } catch (e) { failed += 1; console.log("FAIL  " + name + "\n      " + String(e?.message || e)); }
}
console.log(failed ? `FAIL (${failed} of ${tests.length})` : `PASS (${tests.length} tests)`);
process.exit(failed ? 1 : 0);
