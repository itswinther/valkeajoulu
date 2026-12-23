// Plain Node test of the museum photos' cameras (web/src/photo-view.js): which cameras the page takes from
// data/photo-cameras.json, which part of the photo is on the screen, and the projection that shows the same part in 3D.
//   node web/tests/photo-view.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { camerasFor, cameraOf, usableCamera, scanName, partOnScreen, lensFor } from "../src/photo-view.js";
import { coverPosition } from "../src/museum-photo.js";
import { readPhotoCameras } from "../scripts/photo-cameras.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { photos } = JSON.parse(fs.readFileSync(path.join(root, "data", "museum-photos.json"), "utf8"));
const file = { ...JSON.parse(fs.readFileSync(path.join(root, "web", "tests", "photo-cameras.test.json"), "utf8")), scan: "senate-x" };
const SCAN = "~/wctm/out/scan/senate-x/export/scene.ply";
const ids = Object.keys(file.photos);
const photoOf = (id) => photos.find((p) => p.id === id);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("the scan's name, from a path or as it is", () => {
  assert.equal(scanName(SCAN), "senate-x");
  assert.equal(scanName("senate-x"), "senate-x");
  assert.equal(scanName("senate-x (the walk, both days)"), "senate-x");
  for (const v of [undefined, null, "", 3, "a/b", " x"]) assert.equal(scanName(v), null);
});
test("cameras judged right, for the scan on the page, are used", () => {
  assert.deepEqual(Object.keys(camerasFor(file, { scan: SCAN, photos })).sort(), [...ids].sort());
});
test("a file of another shape or scan gives none", () => {
  for (const bad of [null, [], "x", {}, { ...file, schema: "photo-cameras/2" }, { ...file, scan: "senate-y" }, { ...file, scan: undefined }, { ...file, photos: null }, { ...file, photos: [] }]) {
    assert.deepEqual(camerasFor(bad, { scan: SCAN, photos }), {});
  }
  assert.deepEqual(camerasFor(file, { scan: undefined, photos }), {});
});
test("a camera that is not right, broken, or for another picture is left out and the others stay", () => {
  const [id, ...rest] = ids;
  const c = file.photos[id];
  const bad = [null, { ...c, verdict: "near" }, { ...c, verdict: undefined }, { ...c, position: [1, 2] }, { ...c, position: [1, null, 3] }, { ...c, position: [9e9, 0, 0] },
    { ...c, quaternion: [0, 0, 0, 2] }, { ...c, quaternion: "x" }, { ...c, fov_y_deg: 0 }, { ...c, fov_y_deg: "41" }, { ...c, way: [1, 2] }, { ...c, way: [0, 99, 0] }, { ...c, near_m: "9" }, { ...c, near_m: -1 }, { ...c, near_m: 900 }, { ...c, width: 0 }, { ...c, height: c.height * 1.02 }];
  for (const b of bad) assert.deepEqual(Object.keys(camerasFor({ ...file, photos: { ...file.photos, [id]: b } }, { scan: SCAN, photos })).sort(), [...rest].sort(), JSON.stringify(b));
  assert.equal(usableCamera(c, { ...photoOf(id), tall: {} }), false);
});
test("a camera with a raised lens is used where it is whole, else the plain one", () => {
  const id = ids[0];
  const c = file.photos[id];
  const shifted = { position: [1, 2, 3], quaternion: [0, 0, 0, 1], fov_y_deg: 38, optical_centre: [c.width * 0.5, c.height * 0.66] };
  const got = cameraOf({ ...c, shifted }, photoOf(id));
  assert.deepEqual([got.position, got.fov_y_deg, got.optical_centre, got.width], [shifted.position, 38, shifted.optical_centre, c.width]);
  for (const bad of [{ ...shifted, optical_centre: undefined }, { ...shifted, optical_centre: [1] }, { ...shifted, optical_centre: [9e9, 0] }, { ...shifted, position: null }]) {
    assert.deepEqual(cameraOf({ ...c, shifted: bad }, photoOf(id)), c);
  }
  assert.equal(cameraOf({ ...c, verdict: "near", shifted }, photoOf(id)), null);
  assert.deepEqual(cameraOf({ ...c, verdict: "near", shifted: { ...shifted, verdict: "right" } }, photoOf(id)).position, shifted.position, "judged on its own");
  assert.deepEqual(cameraOf({ ...c, shifted: { ...shifted, verdict: "near" } }, photoOf(id)), c);
});
test("cameras made for another placing of the same scan are not used", () => {
  const transform = { scale: 3, rotation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], translation: [1, 2, 3] };
  const n = (t) => Object.keys(camerasFor({ ...file, transform: t }, { scan: SCAN, transform, photos })).length;
  assert.deepEqual([n(transform), n(undefined), n({ ...transform, scale: 3.1 }), n({ ...transform, translation: [1, 2, 3.5] }), n({ scale: 3 }), n("x")], [3, 3, 0, 0, 0, 0]);
});
test("the build ships the usable cameras with the fields the page reads, and an empty list otherwise", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cameras-"));
  const f = path.join(dir, "c.json");
  const empty = { schema: "photo-cameras/1", scan: "senate-x", photos: {} };
  assert.deepEqual(readPhotoCameras(f, { scan: SCAN, photos }), { slim: empty, note: null });
  fs.writeFileSync(f, "{ not json");
  assert.deepEqual(readPhotoCameras(f, { scan: SCAN, photos }).slim, empty);
  fs.writeFileSync(f, JSON.stringify({ ...file, photos: { ...file.photos, [ids[0]]: { ...file.photos[ids[0]], how: "by hand", inliers: 9, way: [0, 0, 4] } } }));
  const { slim, note } = readPhotoCameras(f, { scan: SCAN, photos });
  assert.equal(note, null);
  assert.deepEqual(slim.photos, { ...camerasFor(file, { scan: SCAN, photos }), [ids[0]]: { ...file.photos[ids[0]], way: [0, 0, 4] } });
  assert.deepEqual(readPhotoCameras(f, { scan: "other", photos }).slim.photos, {});
  assert.match(readPhotoCameras(f, { scan: "other", photos }).note, /0 of 3/);
  fs.rmSync(dir, { recursive: true });
});
test("every photo's crop for a phone has the shape of its file", () => {
  for (const p of photos) {
    const [x, y, w, h] = p.tall.crop;
    assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.000001 && y + h <= 1.000001, p.id);
    assert.ok(Math.abs(((w * p.wide.width) / (h * p.wide.height)) * (p.tall.height / p.tall.width) - 1) < 0.002, p.id);
  }
});
// The projection against the picture: a direction from the photographer's camera is a point of the full photo; where
// the browser draws that point (cover, object-position, the enlargement about the middle) and where the 3D camera
// projects it must be the same pixel.
test("a 3D point lands on the photo's own pixel within 0.6 px: every photo, two files, eight screens, three enlargements", () => {
  let worst = 0;
  let seen = 0;
  for (const p of photos) for (const [vw, vh] of [[390, 844], [360, 740], [430, 932], [768, 1024], [844, 390], [1440, 900], [1920, 1080], [2560, 1080]]) {
    const shape = vw <= vh ? p.tall : p.wide;
    const crop = shape.crop || [0, 0, 1, 1];
    const [px, py] = coverPosition(shape.focus, shape.width, shape.height, vw, vh);
    for (const zoom of [1, 1.017, 1.042]) {
      const fovY = 41;
      const centre = p.snow === "yes" ? [0.52, 0.67] : [0.5, 0.5]; // half of them as if made with a raised lens
      const camera = { fov_y_deg: fovY, width: p.wide.width, height: p.wide.height, ...(p.snow === "yes" ? { optical_centre: [centre[0] * p.wide.width, centre[1] * p.wide.height] } : {}) };
      const lens = lensFor(camera, partOnScreen({ iw: shape.width, ih: shape.height, crop, px, py, vw, vh, zoom }));
      const s = Math.max(vw / shape.width, vh / shape.height);
      for (const u of [0.05, 0.3, 0.5, 0.8, 0.95]) for (const v of [0.05, 0.3, 0.5, 0.8, 0.95]) {
        // Drawn by the browser: full photo -> file -> screen.
        const fx = ((u - crop[0]) / crop[2]) * shape.width * s - ((shape.width * s - vw) * px) / 100;
        const fy = ((v - crop[1]) / crop[3]) * shape.height * s - ((shape.height * s - vh) * py) / 100;
        const sx = vw / 2 + (fx - vw / 2) * zoom;
        const sy = vh / 2 + (fy - vh / 2) * zoom;
        if (sx < 0 || sx > vw || sy < 0 || sy > vh) continue;
        // Projected: the direction of that point of the photo, through the lens.
        const t = Math.tan((fovY * Math.PI) / 360);
        const [dx, dy] = [2 * (u - centre[0]) * t * (p.wide.width / p.wide.height), 2 * (centre[1] - v) * t];
        const tv = Math.tan((lens.fov * Math.PI) / 360);
        const nx = dx / (tv * (vw / vh)) - lens.x;
        const ny = dy / tv - lens.y;
        worst = Math.max(worst, Math.hypot(((nx + 1) / 2) * vw - sx, ((1 - ny) / 2) * vh - sy));
        seen += 1;
      }
    }
  }
  assert.ok(seen > 5000 && worst < 0.6, `${seen} points, worst ${worst.toFixed(3)} px`);
});
test("a photo in the middle of the screen needs no shift", () => {
  const l = lensFor({ fov_y_deg: 40 }, partOnScreen({ iw: 1000, ih: 1000, px: 50, py: 50, vw: 500, vh: 1000 }));
  assert.ok(Math.abs(l.x) < 1e-12 && Math.abs(l.y) < 1e-12 && Math.abs(l.fov - 40) < 1e-9);
});
let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log("ok    " + name); } catch (e) { failed += 1; console.log("FAIL  " + name + ": " + e.message); }
}
process.exit(failed ? 1 : 0);
