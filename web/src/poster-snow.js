// The year's lying snow drawn over the poster when the 3D scene is not available (no WebGL2, an error, or nothing
// drawn in time). The rule is the 3D layer's (web/src/snow-layer.js), applied to the poster's snow map instead of to
// each splat: the map holds, per pixel, how much the surface there faces up (at no extra depth and at full depth)
// and the world-space noise; the year's cover and depth come from snowCoverage() in web/src/snow.js, the same
// numbers the 3D layer gets. So no snow when FMI says none (raw -1 or raw 0, both 0 cm), nothing without a
// measurement, and the same patches as the 3D view at the poster's camera. Still: no falling snow, nothing moves
// but a 600 ms fade when the year changes (none under reduced motion). Approximations, both small: up between the
// two depths is a straight mix (the shader moves its threshold), and the fine 7 % grain of the snow colour is left out.
import { SNOW_COLOUR as C } from "./snow.js";

const FADE_MS = 600; // the flat picture's cross-fade between two years (style.css, .poster-snow); the 3D layer eases over 1 s

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("could not load " + src));
    img.src = src;
  });
}

// The poster entry (tall or wide) whose file the <picture> chose.
function shownPoster(sceneDef, img) {
  const path = new URL(img.currentSrc || img.src, location.href).pathname;
  return Object.values(sceneDef.poster).find((p) => p.src === path) || null;
}

// RGBA pixels of the snow layer for { cover, deep } (0..1 each), or null when there is nothing to draw.
export function snowPixels(poster, map, { cover = 0, deep = 0 } = {}) {
  if (!(cover > 0.0005 || deep > 0.0005)) return null;
  const out = new Uint8ClampedArray(poster.length);
  const edge = 1.04 + (-0.04 - 1.04) * cover; // mix(1.04, -0.04, cover)
  const boost = 1 + C.deepBoost * deep;
  let any = false;
  for (let i = 0; i < poster.length; i += 4) {
    const up = (map[i] + (map[i + 1] - map[i]) * deep) / 255;
    if (up <= 0) continue;
    const amount = up * smoothstep(edge - 0.05, edge + 0.05, map[i + 2] / 255) * C.strength;
    if (amount <= 0.002) continue;
    let lum = (0.2126 * poster[i] + 0.7152 * poster[i + 1] + 0.0722 * poster[i + 2]) / 255;
    // Thick snow hides the paving's pattern on the ground, the steps and the roofs, as it does in the shader.
    if (lum < 0.5) lum += (0.5 - lum) * smoothstep(0.9, 1, up) * cover * (0.7 + 0.3 * deep);
    const k = smoothstep(C.lumFrom, C.lumTo, lum);
    for (let c = 0; c < 3; c++) out[i + c] = 255 * (C.shade[c] + (C.lit[c] * boost - C.shade[c]) * k);
    out[i + 3] = 255 * amount; // drawn over the poster: mix(poster, snow colour, amount), as the shader mixes
    any = true;
  }
  return any ? out : null;
}

// Returns { setWeather(w) } where w is weatherFor()'s { cover, deep, falling }; falling is not drawn.
export function createPosterSnow({ container, img, sceneDef, reducedMotion = false }) {
  let wanted = null;
  let source = null; // { width, height, poster: pixels, map: pixels }, once both pictures are in
  let layer = null;
  let failed = false;

  const ready = (img.complete && img.naturalWidth ? Promise.resolve() : new Promise((r, j) => { img.addEventListener("load", r, { once: true }); img.addEventListener("error", j, { once: true }); }))
    .then(() => {
      const shape = shownPoster(sceneDef, img);
      if (!shape?.snowMap) throw new Error("no snow map for this poster");
      return loadImage(shape.snowMap);
    })
    .then((mapImg) => {
      const width = img.naturalWidth, height = img.naturalHeight;
      const read = (picture) => {
        const c = document.createElement("canvas");
        c.width = width; c.height = height;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.imageSmoothingEnabled = true;
        g.drawImage(picture, 0, 0, width, height);
        return g.getImageData(0, 0, width, height).data;
      };
      source = { width, height, poster: read(img), map: read(mapImg) };
      draw();
    })
    .catch((e) => { failed = true; console.warn("poster snow unavailable", e?.message || e); });

  function fadeOut(el) {
    if (reducedMotion) { el.remove(); return; }
    el.classList.remove("shown");
    setTimeout(() => el.remove(), FADE_MS + 50);
  }

  function draw() {
    if (!source || !wanted) return;
    const pixels = snowPixels(source.poster, source.map, wanted);
    const old = layer;
    layer = null;
    if (pixels) {
      const canvas = document.createElement("canvas");
      canvas.className = "poster-snow";
      canvas.setAttribute("aria-hidden", "true");
      canvas.dataset.cover = String(wanted.cover);
      canvas.width = source.width; canvas.height = source.height;
      canvas.getContext("2d").putImageData(new ImageData(pixels, source.width, source.height), 0, 0);
      container.append(canvas);
      layer = canvas;
      if (reducedMotion) canvas.classList.add("shown");
      else requestAnimationFrame(() => requestAnimationFrame(() => canvas.classList.add("shown")));
    }
    if (old) fadeOut(old);
  }

  return {
    ready,
    get failed() { return failed; },
    setWeather(w) {
      const next = { cover: w?.cover || 0, deep: w?.deep || 0 };
      if (wanted && wanted.cover === next.cover && wanted.deep === next.deep) return;
      wanted = next;
      draw();
    },
  };
}
