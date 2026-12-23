// Where a museum photo was taken from, and how the 3D camera shows the same part of it as the screen does.
// data/photo-cameras.json ("photo-cameras/1") has a camera for each photo that could be placed in the scan: position
// and quaternion (x, y, z, w) in the ground frame of today's scan (web/src/today.js: metres, +y up), looking down -z as
// in three.js, with the vertical field of view and the size of the full photo, its optical centre in the middle. A photo
// made with a raised lens (a view camera) may have a closer camera as `shifted`, with its own `optical_centre` (pixels of
// the full photo from its top left); that one is used when it is whole.
// `near_m` (optional, metres): nothing of the scan nearer than this but the ground is drawn while the photo stands (loose splats hang in front of
// the places nobody walked through).
// `way` (optional, metres) leads the camera round something solid on its way to the page's own view.
// Only a camera judged `right`, made for the scan on the page, is used; anything else means the ordinary dissolve.
// Plain maths (no DOM, no three.js): web/tests/photo-view.test.mjs runs it in Node.
export const CAMERAS_URL = "/data/photo-cameras.json";
const ASPECT_TOLERANCE = 0.005; // the camera's photo and the page's copy of it have the same shape, within this share

const numbers = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

// True when the camera can be used for this photo of data/museum-photos.json.
export function usableCamera(c, photo) {
  if (!c || typeof c !== "object" || c.verdict !== "right") return false;
  if (!numbers(c.position, 3) || !numbers(c.quaternion, 4) || Math.abs(Math.hypot(...c.quaternion) - 1) > 0.01) return false;
  if (Math.hypot(...c.position) > 500) return false; // metres: farther than the scene is drawn
  if (c.way !== undefined && !(numbers(c.way, 3) && Math.hypot(...c.way) <= 40)) return false;
  if (!numbers([c.fov_y_deg, c.width, c.height], 3) || c.fov_y_deg <= 3 || c.fov_y_deg >= 120 || c.width <= 0 || c.height <= 0) return false;
  if (c.near_m !== undefined && !(Number.isFinite(c.near_m) && c.near_m >= 0 && c.near_m <= 200)) return false;
  const { width, height } = photo?.wide || {};
  if (!(Math.abs((c.width / c.height) * (height / width) - 1) < ASPECT_TOLERANCE)) return false;
  if (c.optical_centre !== undefined && !(numbers(c.optical_centre, 2) && Math.abs(c.optical_centre[0] / c.width - 0.5) < 1 && Math.abs(c.optical_centre[1] / c.height - 0.5) < 1)) return false;
  return numbers(photo.tall?.crop, 4);
}

// The camera to use: the photo's `shifted` one when it has a usable one, else its own; null when neither is usable.
export function cameraOf(c, photo) {
  if (!c || typeof c !== "object") return null;
  const { shifted, ...own } = c;
  const moved = shifted && { ...own, ...shifted }; // with its own verdict where it has one
  if (moved && numbers(moved.optical_centre, 2) && usableCamera(moved, photo)) return moved;
  return usableCamera(own, photo) ? own : null;
}

// "~/wctm/out/scan/senate-mon21/export/scene.ply" and "senate-mon21" both name the scan senate-mon21; so does the
// name with words after it ("senate-mon21 (the first walk)").
export function scanName(scan) {
  if (typeof scan !== "string") return null;
  return /(?:^|\/)scan\/([^/]+)\//.exec(scan)?.[1] || /^([\w.-]+)(?:\s|$)/.exec(scan)?.[1] || null;
}

// The usable cameras of a parsed file, by photo id: {} for a file of another shape or made for another scan than the
// one on the page (scan: data/today.json's), or for another placing of that scan (transform, compared when both are
// given): their frame would put every camera in the wrong place.
export function camerasFor(json, { scan, transform, photos }) {
  const name = scanName(scan);
  if (json?.schema !== "photo-cameras/1" || !name || !json.photos || typeof json.photos !== "object") return {};
  if (scanName(json.scan) !== name) return {};
  if (json.transform && transform && !sameTransform(json.transform, transform)) return {};
  const out = {};
  for (const photo of photos || []) {
    const c = Object.hasOwn(json.photos, photo.id) ? json.photos[photo.id] : null;
    const camera = cameraOf(c, photo);
    if (camera) out[photo.id] = camera;
  }
  return out;
}
function sameTransform(a, b) {
  const flat = (t) => [t.scale, ...[t.rotation].flat(2), ...[t.translation].flat()].map(Number);
  const [x, y] = [flat(a), flat(b)];
  return x.length === 13 && y.length === 13 && x.every((v, i) => Math.abs(v - y[i]) < 0.01);
}

// The part of the full photo that is on a vw x vh screen, as fractions of the full photo {x, y, w, h}. The picture file
// (iw x ih) holds `crop` of the full photo ([left, top, width, height], fractions); the page scales it to cover the
// screen at object-position px %, py %, then enlarges it about the screen's middle by `zoom`.
export function partOnScreen({ iw, ih, crop = [0, 0, 1, 1], px, py, vw, vh, zoom = 1 }) {
  const s = Math.max(vw / iw, vh / ih);
  const side = (size, view, percent) => {
    const start = ((size * s - view) * percent) / 100; // what is cut off before the screen's edge, in screen pixels
    return [(start + (view - view / zoom) / 2) / (size * s), view / zoom / (size * s)];
  };
  const [x, w] = side(iw, vw, px);
  const [y, h] = side(ih, vh, py);
  return { x: crop[0] + x * crop[2], y: crop[1] + y * crop[3], w: w * crop[2], h: h * crop[3] };
}

// The projection that shows exactly that part of the photo on the whole screen: the vertical field of view of the part
// (degrees), and how far its middle is off the optical axis, in halves of the screen (x right, y up; 0, 0 when centred).
export function lensFor({ fov_y_deg, width, height, optical_centre }, part) {
  const [cx, cy] = optical_centre ? [optical_centre[0] / width, optical_centre[1] / height] : [0.5, 0.5];
  const tan = Math.tan((fov_y_deg * Math.PI) / 360) * part.h;
  return {
    fov: (Math.atan(tan) * 360) / Math.PI,
    x: (part.x + part.w / 2 - cx) / (part.w / 2),
    y: (cy - part.y - part.h / 2) / (part.h / 2),
  };
}
