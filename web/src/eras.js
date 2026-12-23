// Era scenes: data/eras.json (shape "eras/1", pipeline/eras_schema.json) lists re-aged copies of the scan, each
// shown for the years it serves. The page picks the row whose `serves` holds the year asked and turns it into a
// scene in the shape of web/src/scenes.js. A missing, unreadable or malformed file, or a row the page cannot use,
// means the default scene: never an error the visitor sees.
// Plain logic (no DOM): web/tests/eras.test.mjs runs it in Node.
import { eraCameraInGround } from "./today.js";

export const ERAS_URL = "/data/eras.json";

const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const isPoster = (p) => p && typeof p.src === "string" && p.src && Number.isInteger(p.width) && p.width > 0 && Number.isInteger(p.height) && p.height > 0;
const FORMATS = new Set(["rad-chunked", "rad", "ply", "spz"]);

// True when the page has everything it needs to draw the row.
export function usableRow(row) {
  if (!row || typeof row !== "object" || typeof row.id !== "string") return false;
  if (!Array.isArray(row.serves) || !row.serves.length || !row.serves.every((s) => s && Number.isInteger(s.from) && Number.isInteger(s.to) && s.from <= s.to)) return false;
  if (!row.splat || typeof row.splat.url !== "string" || !row.splat.url || !FORMATS.has(row.splat.format)) return false;
  if (!row.poster || !isPoster(row.poster.wide) || !isPoster(row.poster.tall)) return false;
  const c = row.camera;
  if (!c || !isVec3(c.position) || !isVec3(c.target) || !Number.isFinite(c.fov) || c.fov <= 5 || c.fov >= 120) return false;
  if (c.up !== undefined && !isVec3(c.up)) return false;
  if (!row.photo || !Array.isArray(row.photo.photographers)) return false;
  return true;
}

// The rows of a parsed eras file, or [] when the file is not an "eras/1" file.
export function parseEras(json) {
  if (!json || typeof json !== "object" || json.schema !== "eras/1" || !Array.isArray(json.eras)) return [];
  return json.eras;
}

// The first usable row that serves the year, or null.
export function eraFor(rows, year) {
  if (!Array.isArray(rows) || !Number.isInteger(year)) return null;
  return rows.find((r) => usableRow(r) && r.serves.some((s) => year >= s.from && year <= s.to)) || null;
}

// 'Kohonen, Yrjö' -> 'Yrjö Kohonen'; a name without one comma is kept as it is (as pipeline/check_eras.py does).
export function displayName(recordName) {
  const parts = String(recordName).split(",").map((p) => p.trim());
  return parts.length === 2 && parts[0] && parts[1] ? `${parts[1]} ${parts[0]}` : String(recordName).trim();
}

// The label under the scene, in the page's language: t.eraLabel(names) with the names joined by t.and, or
// t.eraLabelNoName when the record names no photographer. English matches pipeline/check_eras.py's label_for.
export function eraLabel(photographers, t) {
  const names = (photographers || []).filter((n) => n && String(n).trim()).map(displayName);
  return names.length ? t.eraLabel(names.join(` ${t.and} `)) : t.eraLabelNoName;
}

// The credit line in Sources (links to the photo's record, with its own licence).
export function eraCredit(photo, t) {
  const names = (photo.photographers || []).filter((n) => n && String(n).trim()).map(displayName);
  return t.srcPhoto(names.join(` ${t.and} `));
}

// The credit for the photo: the photographer as the record names them (or the museum alone), the museum and the
// licence, in the form the rows carry ("Photo: Helsinki City Museum, PDM"), in the page's language.
export function photoCredit(photo, t) {
  const licence = typeof photo?.licence === "string" && photo.licence.trim() ? `, ${photo.licence.trim()}` : "";
  return eraCredit(photo || {}, t) + licence;
}

// The photo's record page on Finna, or null for any other address.
export function photoRecord(photo) {
  const url = photo?.record_url;
  return typeof url === "string" && /^https:\/\/www\.finna\.fi\/Record\/[^\s"<>]+$/.test(url) ? url : null;
}

// The site's own copy of the photo ({url, width, height}), or null: only a path on this site (the page's
// Content-Security-Policy allows no other origin for images) with a positive width and height, so its box can be
// reserved before it loads.
export function photoImage(photo) {
  const img = photo?.image;
  if (!img || typeof img !== "object" || typeof img.url !== "string") return null;
  if (!/^\/(?![/\\])[^\s"<>\\:?#]+\.(jpe?g|png|webp)$/i.test(img.url)) return null;
  if (!Number.isInteger(img.width) || img.width <= 0 || !Number.isInteger(img.height) || img.height <= 0) return null;
  return { url: img.url, width: img.width, height: img.height };
}

const span = (from, to) => (from === to ? String(from) : `${from}–${to}`);

// The photo's date as its record gives it, never narrower: its single year, or its span of years; without
// either, the row's own `years` (which the rows set equal to the photo's date). Returns { text, span } or null.
export function photoDate(photo, years) {
  if (Number.isInteger(photo?.year)) return { text: String(photo.year), span: false };
  const from = Number.isInteger(photo?.year_from) ? photo.year_from : years?.from;
  const to = Number.isInteger(photo?.year_to) ? photo.year_to : years?.to;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) return null;
  return { text: span(from, to), span: from !== to };
}

// "Photo from 1937–1939 (museum record), used for the scene of the years 1930–1945", in the page's language;
// null when the record gives no date.
export function photoDateLine(scene, t) {
  const date = photoDate(scene?.photo, scene?.years);
  const serves = (scene?.serves || []).filter((s) => s && Number.isInteger(s.from) && Number.isInteger(s.to));
  if (!date || !serves.length) return null;
  return t.photoDate(date.text, date.span, serves.map((s) => span(s.from, s.to)).join(", "));
}

// True when the row is a re-aged copy of today's scan, so it is placed with today's transform: the row names the scan
// it was made from, is not a stand-in row, and when today's file names its scan too, they match.
// Any other row (the test rows on the stand-in, an older scan) keeps the fixed flip of its splat file.
export function fromTodaysScan(row, today) {
  if (!today?.transform || !row || row.standin === true) return false;
  const scan = row.reage?.scan;
  if (typeof scan !== "string" || !scan) return false;
  return !today.scan || today.scan === scan;
}

// A row as a scene in the shape of web/src/scenes.js. With today's scene given and the row from its scan, the mesh
// gets today's transform and the camera (page frame in the row) goes into the ground frame: where the photographer
// stood, in metres above the ground.
export function sceneFromEra(row, today = null) {
  const fmt = row.splat.format;
  const camera = { position: row.camera.position, target: row.camera.target, up: row.camera.up, fov: row.camera.fov };
  const ground = fromTodaysScan(row, today);
  return {
    ...(ground ? { transform: today.transform } : {}),
    ...(ground && today.snowSurfaces ? { snowSurfaces: today.snowSurfaces } : {}), // same scan, same surfaces
    id: row.id,
    era: true,
    standin: row.standin === true,
    splat: row.splat.url,
    // Chunked RAD streams its chunks on demand (Spark's `paged`); a single .rad may ask for it with `paged: true`.
    paged: fmt === "rad-chunked" || (fmt === "rad" && row.splat.paged === true),
    poster: { wide: row.poster.wide, tall: row.poster.tall },
    camera: ground ? eraCameraInGround(camera, today.transform) : camera,
    photo: row.photo,
    years: row.years,
    serves: row.serves,
  };
}

// The posters of the usable rows, in the file's order, for the head script (web/public/year-link.js): the build
// puts this table in the page (vite.config.js), so a link straight to a year paints its era's poster from the first
// paint. Picking the first row whose serves hold the year gives the same row as eraFor().
export function posterTable(rows) {
  const shape = (p) => ({ src: p.src, width: p.width, height: p.height });
  return (Array.isArray(rows) ? rows : []).filter(usableRow).map((r) => ({
    serves: r.serves.map((s) => [s.from, s.to]),
    wide: shape(r.poster.wide),
    tall: shape(r.poster.tall),
  }));
}

// The table as the text of a <script type="application/json"> element: "<" escaped, so no value can end the element.
export function posterTableJson(rows) {
  return JSON.stringify(posterTable(rows)).replace(/</g, "\\u003c");
}

// Fetches the eras file (or uses a fetch already started) and returns its rows; [] on any failure.
export async function loadEras(pending) {
  try {
    const json = await (pending || fetch(ERAS_URL, { cache: "no-cache", credentials: "same-origin" }).then((res) => {
      if (!res.ok) throw new Error(`${ERAS_URL} ${res.status}`);
      return res.json();
    }));
    return parseEras(json);
  } catch {
    return [];
  }
}
