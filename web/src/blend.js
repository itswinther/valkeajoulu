// The ease between two years' snow, as plain numbers, so it can be tested without a browser.
// The blend's clock runs only on frames the scene actually draws (step(dt) is called from drawn frames). While the
// scene holds its last frame (the glass changing shape) the blend waits, then plays in full: a clock on the wall
// would spend most of the ease inside the hold and the snow would jump to the new year in the first drawn frame.
// A new target during a blend starts from wherever the snow is at that moment.
//
//   const b = createBlend({ ms: 1000, keys: ["cover", "deep", "fall"] });
//   b.set({ cover: 1, deep: 0, fall: 0 });      // eased; b.set(to, { instant: true }) jumps (reduced motion)
//   const now = b.step(16.7);                    // per drawn frame: the values to draw, or null when at rest

export const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

export function createBlend({ ms = 1000, keys = ["cover", "deep", "fall"] } = {}) {
  const zero = () => Object.fromEntries(keys.map((k) => [k, 0]));
  let from = zero();
  let to = zero();
  let now = zero();
  let elapsed = 0;
  let moving = false;
  return {
    get now() { return { ...now }; },
    get target() { return { ...to }; },
    get moving() { return moving; },
    // Sets the new target. Returns the values to draw at once when instant, else null (step() moves them).
    set(next, { instant = false } = {}) {
      to = Object.fromEntries(keys.map((k) => [k, Number.isFinite(next?.[k]) ? next[k] : 0]));
      if (instant) {
        now = { ...to };
        from = { ...to };
        moving = false;
        return { ...now };
      }
      from = { ...now };
      elapsed = 0;
      moving = true;
      return null;
    },
    // Advances the blend by one drawn frame of dtMs; returns the values to draw, or null when nothing moves.
    step(dtMs) {
      if (!moving) return null;
      elapsed += Math.max(0, Number.isFinite(dtMs) ? dtMs : 0);
      const k = Math.min(1, elapsed / ms);
      const e = ease(k);
      for (const key of keys) now[key] = from[key] + (to[key] - from[key]) * e;
      if (k >= 1) { now = { ...to }; moving = false; }
      return { ...now };
    },
  };
}
