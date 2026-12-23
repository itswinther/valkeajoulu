// Today's scene: data/today.json (shape "today/1") names the scan of the square that is the page's default scene,
// with the transform that puts the scan on the ground. Plain logic (no DOM, no three.js): vite.config.js reads the
// file at build time, web/tests/today.test.mjs runs the maths in Node.
//
// Frames:
// - COLMAP: the frame the splat file is trained in (y down, arbitrary units).
// - page: the splat file's coordinates after the y-down -> y-up flip, F = diag(1, -1, -1). The eras/1 rows give their
//   camera in this frame (pipeline/eras_schema.json).
// - ground: the scan's ground at y = 0, +Y up, metres. p_ground = scale * R @ p_colmap + t (the pipeline's
//   scene_transform.json, kept as it is). Today's camera is in this frame, so it can be picked with ?cam=.
// `cameraTall` (optional, same shape as `camera`) is the view on portrait screens; without it they get `camera`. Its fov
// means what camera.fov means: web/src/scene.js (posterFov) widens it for a portrait picture.
// A scene with a `transform` is placed in the ground frame; a scene without one (the stand-in) keeps the flip.

const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const isCamera = (c) => !!c && isVec3(c.position) && isVec3(c.target) && Number.isFinite(c.fov) && c.fov > 5 && c.fov < 120;
const isPoster = (p) => p && typeof p.src === "string" && /^\/splats\/[\w./-]+\.jpg$/.test(p.src) && Number.isInteger(p.width) && p.width > 0 && Number.isInteger(p.height) && p.height > 0;

// True when R is a rotation (orthonormal rows, determinant +1) within a small tolerance.
export function isRotation(R) {
  if (!Array.isArray(R) || R.length !== 3 || !R.every(isVec3)) return false;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const d = R[i][0] * R[j][0] + R[i][1] * R[j][1] + R[i][2] * R[j][2];
      if (Math.abs(d - (i === j ? 1 : 0)) > 1e-4) return false;
    }
  }
  return Math.abs(det3(R) - 1) < 1e-4;
}
function det3(m) {
  return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
}

export function isTransform(t) {
  return !!t && Number.isFinite(t.scale) && t.scale > 0 && isRotation(t.rotation) && isVec3(t.translation);
}

const mul = (R, v) => [0, 1, 2].map((i) => R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2]);
const flip = (v) => [v[0], -v[1], -v[2]];
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

// A point of the splat file (COLMAP frame) in the ground frame: what the mesh's transform does to each splat.
export function groundFromColmap(t, p) {
  const r = mul(t.rotation, p);
  return r.map((x, i) => t.scale * x + t.translation[i]);
}
// A point in the page frame (an eras/1 row's camera position or target) in the ground frame: the flip back to the
// splat file's coordinates, then the transform.
export function groundFromPage(t, p) {
  return groundFromColmap(t, flip(p));
}
// A direction in the page frame (an eras/1 row's up vector) in the ground frame, unit length.
export function groundDirFromPage(t, d) {
  return norm(mul(t.rotation, flip(d)));
}

// The mesh's placement for three.js: position, quaternion (x, y, z, w) and uniform scale, from the transform.
export function meshPlacement(t) {
  return { position: [...t.translation], quaternion: quatFromMatrix(t.rotation), scale: t.scale };
}
// Quaternion (x, y, z, w) of a rotation matrix (rows), the usual branch on the largest diagonal term.
export function quatFromMatrix(m) {
  const [[m11, m12, m13], [m21, m22, m23], [m31, m32, m33]] = m;
  const tr = m11 + m22 + m33;
  let x, y, z, w;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    w = 0.25 / s; x = (m32 - m23) * s; y = (m13 - m31) * s; z = (m21 - m12) * s;
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    w = (m32 - m23) / s; x = 0.25 * s; y = (m12 + m21) / s; z = (m13 + m31) / s;
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    w = (m13 - m31) / s; x = (m12 + m21) / s; y = 0.25 * s; z = (m23 + m32) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    w = (m21 - m12) / s; x = (m13 + m31) / s; y = (m23 + m32) / s; z = 0.25 * s;
  }
  return [x, y, z, w];
}

// An era scene's camera (page frame, as the row gives it) in the ground frame of the scan it was re-aged from.
export function eraCameraInGround(camera, t) {
  return {
    position: groundFromPage(t, camera.position),
    target: groundFromPage(t, camera.target),
    up: groundDirFromPage(t, camera.up || [0, 1, 0]),
    fov: camera.fov,
  };
}

// The map of upward surfaces above the ground (pipeline/snow_surfaces.py; web/src/snow-layer.js, SURFACE_MAP_GLSL), or
// null when the file has none or its shape is wrong: the page then has snow on the ground only.
export function snowSurfacesOf(json) {
  const m = json?.snowSurfaces;
  if (!m || typeof m.src !== "string" || !/^\/splats\/[\w./-]+\.png$/.test(m.src)) return null;
  const xz = m.origin_xz;
  if (!Array.isArray(xz) || xz.length !== 2 || !xz.every(Number.isFinite)) return null;
  if (!(m.cell_m > 0 && m.cell_m <= 4) || !(m.height_step_m > 0 && m.height_step_m <= 1)) return null;
  const b = m.band_m;
  if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => Number.isFinite(v) && v >= 0 && v <= 2)) return null;
  if (!(b[1] < b[0]) || !(b[2] < b[3])) return null;
  return { src: m.src, origin_xz: [...xz], cell_m: m.cell_m, height_step_m: m.height_step_m, band_m: [...b] };
}

function seenYawOf(json) {
  const y = json.seenYaw;
  return Array.isArray(y) && y.length === 2 && y.every((v) => Number.isFinite(v) && Math.abs(v) <= 360) && y[0] < y[1] ? [...y] : null;
}

// The checks the page needs before it uses the file; returns { ok, why } (why: the first thing missing).
export function checkToday(json) {
  if (!json || typeof json !== "object") return { ok: false, why: "not an object" };
  if (json.schema !== "today/1") return { ok: false, why: "schema is not today/1" };
  if (typeof json.id !== "string" || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(json.id)) return { ok: false, why: "id" };
  const s = json.splat;
  if (!s || typeof s.url !== "string" || !/^\/splats\/[\w./-]+\.(rad|ply|spz)$/.test(s.url)) return { ok: false, why: "splat.url" };
  if (!["rad-chunked", "rad", "ply", "spz"].includes(s.format)) return { ok: false, why: "splat.format" };
  if (!isTransform(json.transform)) return { ok: false, why: "transform (scale > 0, rotation a rotation matrix, translation three numbers)" };
  if (!isCamera(json.camera)) return { ok: false, why: "camera" };
  if (json.cameraTall !== undefined && !isCamera(json.cameraTall)) return { ok: false, why: "cameraTall" };
  if (!json.poster || !isPoster(json.poster.wide) || !isPoster(json.poster.tall)) return { ok: false, why: "poster" };
  if (!json.credit || json.credit.kind !== "own-scan" || typeof json.credit.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(json.credit.date)) return { ok: false, why: "credit" };
  return { ok: true, why: null };
}

// The file as a scene in the shape of web/src/scenes.js, or null when the page cannot use it.
export function sceneFromToday(json) {
  if (!checkToday(json).ok) return null;
  const fmt = json.splat.format;
  const camera = (c) => ({ position: [...c.position], target: [...c.target], fov: c.fov });
  const poster = (p) => ({ src: p.src, width: p.width, height: p.height, ...(typeof p.snowMap === "string" && /^\/splats\/[\w./-]+\.png$/.test(p.snowMap) ? { snowMap: p.snowMap } : {}) });
  return {
    id: json.id,
    today: true,
    standin: false,
    splat: json.splat.url,
    paged: fmt === "rad-chunked" || (fmt === "rad" && json.splat.paged === true),
    transform: { scale: json.transform.scale, rotation: json.transform.rotation.map((r) => [...r]), translation: [...json.transform.translation] },
    poster: { wide: poster(json.poster.wide), tall: poster(json.poster.tall) },
    camera: camera(json.camera),
    ...(json.cameraTall ? { cameraTall: camera(json.cameraTall) } : {}),
    // How far round the scan shows the square whole, as compass angles (0 = -z, 90 = +x) of the picture's two edges.
    ...(seenYawOf(json) ? { seenYaw: seenYawOf(json) } : {}),
    credit: { kind: "own-scan", date: json.credit.date, ...(/^\d{4}-\d{2}-\d{2}$/.test(json.credit.from ?? "") ? { from: json.credit.from } : {}) },
    ...(snowSurfacesOf(json) ? { snowSurfaces: snowSurfacesOf(json) } : {}),
    // The scan the eras were re-aged from (an eras/1 row's reage.scan), when the file names it: web/src/eras.js.
    ...(typeof json.scan === "string" && json.scan ? { scan: json.scan } : {}),
  };
}
