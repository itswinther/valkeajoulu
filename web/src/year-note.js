// One short extra line for the years with a record or a long streak, worked out here from the same FMI file as the
// fact line. It never repeats what the card already says (the date, the depth, the temperature, white or not), and
// most years have none. White and bare follow the answer's own rule (facts.js); a year that is neither ends a streak.
import { verdictFor } from "./facts.js";
import { isFallingSnow } from "./snow.js";

const WHITE_RUN = 5; // a streak of white Christmas Eves is worth a line from this length
const BARE_RUN = 3; // the longest streak of bare ones is three
const DEEP_GAP = 15; // "the most snow since ...": at least this many years back
const COLD_GAP = 40;

// { kind, ... } or null. The first that holds wins: a record says more than a place in a streak.
export function noteFact(fmi, year) {
  const { data, from, to } = fmi;
  const row = (y) => (y >= from && y <= to ? data.years[String(y)] : undefined);
  if (!row(year)) return null;
  const years = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(row);
  const num = (y, key) => (Number.isFinite(row(y)[key]) ? row(y)[key] : null);
  const snow = num(year, "snow_cm"), temp = num(year, "tmean_c");
  const others = (key) => years.filter((y) => y !== year && num(y, key) !== null);

  // Snow falls in the picture and the card says there was none: the day had both.
  if (verdictFor(row(year)) === "no" && isFallingSnow(row(year))) return { kind: "fellLater" };
  if (snow > 0) {
    const deeper = others("snow_cm").filter((y) => num(y, "snow_cm") > snow);
    const asDeep = others("snow_cm").filter((y) => num(y, "snow_cm") >= snow);
    if (!asDeep.length) return { kind: "deepest", from, to };
    if (deeper.length === 1) return { kind: "onlyMore", year: deeper[0] };
    const last = Math.max(...asDeep.filter((y) => y < year));
    if (Number.isFinite(last) && year - last >= DEEP_GAP) return { kind: "deepestSince", year: last };
  }
  if (temp !== null) {
    if (others("tmean_c").every((y) => num(y, "tmean_c") < temp)) return { kind: "warmest", from, to };
    const last = Math.max(...others("tmean_c").filter((y) => y < year && num(y, "tmean_c") <= temp));
    if (Number.isFinite(last) && year - last >= COLD_GAP) return { kind: "coldestSince", year: last };
  }

  const verdict = verdictFor(row(year));
  if (verdict !== "yes" && verdict !== "no") return null;
  const same = (y) => row(y) !== undefined && verdictFor(row(y)) === verdict;
  let first = year, last = year;
  while (same(first - 1)) first -= 1;
  while (same(last + 1)) last += 1;
  const length = last - first + 1;
  // A streak that the newest year is still part of is not over, so its length is not known.
  if (last === to || length < (verdict === "yes" ? WHITE_RUN : BARE_RUN)) return null;
  return { kind: "run", place: year - first + 1, length, first, last, white: verdict === "yes" };
}

export function noteFor(fmi, year, t) {
  const fact = noteFact(fmi, year);
  return fact ? t.note[fact.kind](fact) : null;
}
