// The cameras of the museum photos as the build ships them (/data/photo-cameras.json): from data/photo-cameras.json only
// the ones the page can use, with the fields it reads. No file, a file that does not parse, or one made for another
// scan than data/today.json's gives an empty list and a note, and the page dissolves its photos as it does without it.
import fs from "node:fs";
import { camerasFor, scanName } from "../src/photo-view.js";

export function readPhotoCameras(file, { scan, transform, photos }) {
  const empty = { schema: "photo-cameras/1", scan: scanName(scan) || "", photos: {} };
  if (!fs.existsSync(file)) return { slim: empty, note: null };
  let json;
  try { json = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return { slim: empty, note: "data/photo-cameras.json does not parse: no photo dissolves into its own view" }; }
  const usable = camerasFor(json, { scan, transform, photos });
  const slim = { ...empty, photos: Object.fromEntries(Object.entries(usable).map(([id, c]) => [id, { position: c.position, quaternion: c.quaternion, fov_y_deg: c.fov_y_deg, width: c.width, height: c.height, verdict: c.verdict, ...(c.optical_centre ? { optical_centre: c.optical_centre } : {}), ...(c.near_m ? { near_m: c.near_m } : {}), ...(c.way ? { way: c.way } : {}) }])) };
  const right = Object.values(json?.photos || {}).filter((c) => c?.verdict === "right" || c?.shifted?.verdict === "right").length;
  const n = Object.keys(usable).length;
  return { slim, note: n < right || !n ? `data/photo-cameras.json (scan ${json?.scan}): ${n} of ${right} cameras judged right fit the photos, the scan and its placing on the page (${scan})` : null };
}
