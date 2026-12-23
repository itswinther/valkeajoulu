// The colours of a year: while a year is shown the square keeps the look of that year's museum photo: grey for a
// black-and-white one, warm or cool as a colour one, and dim for a photo taken in the evening. The table
// data/photo-tones.json has one colour matrix a photo, measured by web/scripts/make-photo-tones.py: three rows of four,
// red' = m0 red + m1 green + m2 blue + m3, then green and blue, on sRGB values from 0 to 1. It is a tone laid over
// today's scan, not old colours brought back. The 3D scene applies it as it draws each splat (web/src/scene.js); the flat
// picture takes the same matrix as an SVG filter (flatTone).
export const NO_TONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

const whole = (m) => Array.isArray(m) && m.length === 12 && m.every((v) => Number.isFinite(v) && Math.abs(v) <= 2);

// The matrix for a photo, or null when the table has none for it.
export function toneOf(table, photo) {
  const row = photo && table?.schema === "photo-tones/1" && Object.hasOwn(table.photos || {}, photo.id) ? table.photos[photo.id] : null;
  return whole(row?.matrix) ? row.matrix : null;
}

// Goes from the matrix on screen to another: step(ms) moves it on and is true while it changes. Nothing jumps when the
// goal changes on the way.
export function toneEase() {
  let from = NO_TONE;
  let to = NO_TONE;
  let ms = 0;
  let elapsed = 0;
  const ease = {
    now: NO_TONE,
    get moving() { return elapsed < ms; },
    set(matrix, over = 0) {
      from = ease.now;
      to = matrix || NO_TONE;
      ms = Math.max(0, over);
      elapsed = 0;
      if (ms === 0) ease.now = to;
    },
    step(dt) {
      if (elapsed >= ms) return false;
      elapsed += dt;
      const k = Math.min(1, elapsed / ms);
      const s = k * k * (3 - 2 * k);
      ease.now = k === 1 ? to : from.map((v, i) => v + (to[i] - v) * s);
      return true;
    },
  };
  return ease;
}

// The same for the flat pictures: set(element, matrix, ms) lays the tone over an element, or takes it off.
export function flatTone() {
  const NS = "http://www.w3.org/2000/svg";
  const ease = toneEase();
  let matrix = null; // the <feColorMatrix>
  let target = null;
  let last = 0;
  const draw = () => {
    if (!ease.moving && ease.now === NO_TONE) { target.style.filter = ""; return; }
    if (!matrix) {
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("width", "0");
      svg.setAttribute("height", "0");
      svg.setAttribute("aria-hidden", "true");
      svg.style.position = "absolute";
      const filter = document.createElementNS(NS, "filter");
      filter.id = "year-tone";
      filter.setAttribute("color-interpolation-filters", "sRGB");
      for (const [k, v] of Object.entries({ x: "0", y: "0", width: "1", height: "1" })) filter.setAttribute(k, v);
      matrix = document.createElementNS(NS, "feColorMatrix");
      matrix.setAttribute("type", "matrix");
      filter.append(matrix);
      svg.append(filter);
      document.body.append(svg);
    }
    const m = ease.now;
    matrix.setAttribute("values", [0, 4, 8].map((r) => `${m[r]} ${m[r + 1]} ${m[r + 2]} 0 ${m[r + 3]}`).join(" ") + " 0 0 0 1 0");
    target.style.filter = "url(#year-tone)";
  };
  const frame = (t) => {
    if (!ease.step(t - last)) return;
    last = t;
    draw();
    requestAnimationFrame(frame);
  };
  return {
    set(element, m, ms = 0) {
      if (target && target !== element) target.style.filter = "";
      target = element;
      const going = ease.moving;
      ease.set(m, ms);
      last = performance.now();
      draw();
      if (ease.moving && !going) requestAnimationFrame(frame);
    },
  };
}
