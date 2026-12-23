// What the scene draws for a year's weather, as plain numbers, so it can be tested without a browser.
// The shader in snow-layer.js only reads these numbers; it never decides what the record says.

// Snow depth (cm on the morning of 24 Dec) -> how much of the up-facing surfaces is snow.
//   cover: 0..1, the share of up-facing surfaces under snow (patchy below 1)
//   deep:  0..1, extra for deep snow: steeper surfaces (ledge edges) take snow too, and it is brighter
const COVER_POINTS = [
  [0, 0],
  [1, 0.15],
  [5, 0.45],
  [10, 0.75],
  [15, 1],
];
const DEEP_FROM_CM = 30;
const DEEP_FULL_CM = 50;

function lerpPoints(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return points[points.length - 1][1];
}

export function snowCoverage(cm) {
  // No measurement (null), no snow (0) and anything that is not a positive number leave the scene untouched.
  if (typeof cm !== "number" || !Number.isFinite(cm) || cm <= 0) return { cover: 0, deep: 0 };
  const cover = lerpPoints(COVER_POINTS, Math.min(cm, 15));
  const deep = Math.min(1, Math.max(0, (cm - DEEP_FROM_CM) / (DEEP_FULL_CM - DEEP_FROM_CM)));
  return { cover: Math.round(cover * 1000) / 1000, deep: Math.round(deep * 1000) / 1000 };
}

// The colour of lying snow: from `shade` (blue-grey) to `lit` by the surface's own brightness (luminance from
// lumFrom to lumTo), a little brighter in deep snow (deepBoost), mixed over the surface at `strength`. The shader
// in snow-layer.js writes these numbers as literals and the flat picture (poster-snow.js) reads them from here;
// web/tests/snow.test.mjs checks that the two agree.
export const SNOW_COLOUR = { lit: [0.93, 0.95, 0.99], shade: [0.56, 0.64, 0.79], deepBoost: 0.07, lumFrom: 0.04, lumTo: 0.55, strength: 0.94 };

// Falling snow is drawn only when the record supports it: precipitation that day (more than 0 mm) and a
// daily mean temperature at or below 0 °C. A missing value (null) never draws snow.
export function isFallingSnow(row) {
  if (!row) return false;
  const p = row.precip_mm;
  const t = row.tmean_c;
  return typeof p === "number" && typeof t === "number" && p > 0 && t <= 0;
}

// Snowfall of less than half a millimetre of water in the day is a few flakes in the air, not a snowfall.
const LIGHT_BELOW_MM = 0.5;
export function isLightSnowfall(row) {
  return isFallingSnow(row) && row.precip_mm < LIGHT_BELOW_MM;
}

// FMI's raw snow depth "0" means: no snow at the station, but snow on open ground around it
// ("-1" means no snow). The raw string is kept per year under raw.snow.
export function isRawZeroSnow(row) {
  const raw = row?.raw?.snow;
  if (raw === null || raw === undefined || raw === "") return false;
  const n = Number(raw);
  return Number.isFinite(n) && n === 0;
}

// Everything the scene needs for one year, from one row of data/fmi-dec24.json (or nothing for no year).
export function weatherFor(row) {
  if (!row) return { cover: 0, deep: 0, falling: false };
  return { ...snowCoverage(row.snow_cm), falling: isFallingSnow(row), ...(isLightSnowfall(row) ? { light: true } : {}) };
}
