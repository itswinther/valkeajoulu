// Builds the one fact line from data/fmi-dec24.json (served at /data/fmi-dec24.json).
// null means FMI returned no measurement: it is shown as "no ... measurement", never as 0.
// FMI's raw snow depth tells "-1" (no snow) apart from "0" (no snow at the station, snow on open ground
// around it); both are stored as snow_cm 0, so the raw string decides the words.
import { isRawZeroSnow } from "./snow.js";

export async function fetchFmi(url = "/data/fmi-dec24.json") {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error("fmi data " + res.status);
  return res.json();
}

// `pending` is the parsed file on its way: a link straight to a year asks for it before the main script runs
// (web/public/year-link.js); otherwise it is fetched here.
export async function loadFmi(pending = fetchFmi()) {
  const data = await pending;
  const years = Object.keys(data.years || {}).map(Number).filter(Number.isInteger).sort((a, b) => a - b);
  if (!years.length) throw new Error("fmi data has no years");
  // The box accepts `accepted_years` (the unbroken run of snow depths, set when the file is built);
  // a file without it accepts every year it holds. No year is hard-coded here.
  const [from, to] = Array.isArray(data.accepted_years) ? data.accepted_years : [years[0], years[years.length - 1]];
  return { data, from, to };
}

const MINUS = "−";

export function formatTemp(c) {
  const r = Math.sign(c) * Math.round(Math.abs(c)); // half a degree goes away from zero, above and below it alike
  return (r < 0 ? MINUS + Math.abs(r) : String(r)) + " °C"; // Math.round(-0.4) is -0: shown as 0
}

// Returns { ok: true, parts: [...] } or { ok: false, message }.
export function factFor(fmi, year, t) {
  const { data, from, to } = fmi;
  const row = data.years[String(year)];
  if (!row || year < from || year > to) return { ok: false, message: t.outOfRange(year, from, to) };
  const snow = snowWords(row, t);
  const temp = row.tmean_c === null || row.tmean_c === undefined ? t.noTempMeasurement : t.mean(formatTemp(row.tmean_c));
  const verdict = verdictFor(row);
  return { ok: true, parts: [t.date(year), snow, temp], row, verdict, answer: verdict ? t.answer[verdict] : null };
}

// The answer to the page's question, from the same row and the same rule as the decade finding
// (eval/decade_table.py): white means a snow depth of at least 1 cm on the morning of 24 Dec at Kaisaniemi.
// "yes": 1 cm or more. "no": FMI's raw -1 (no snow). "around": FMI's raw 0 (no snow at the station, snow on the
// open ground around it), which is neither yes nor no. null: no measurement, so no answer word at all.
export function verdictFor(row) {
  if (!row || row.snow_cm === null || row.snow_cm === undefined) return null;
  if (row.snow_cm >= 1) return "yes";
  return isRawZeroSnow(row) ? "around" : "no";
}

function snowWords(row, t) {
  if (row.snow_cm === null || row.snow_cm === undefined) return t.noSnowMeasurement;
  const cm = Math.round(row.snow_cm);
  if (cm > 0) return t.snow(cm);
  return isRawZeroSnow(row) ? t.snowAround : t.noSnow;
}

export function parseYear(raw) {
  const s = String(raw ?? "").trim();
  return /^[0-9]{4}$/.test(s) ? Number(s) : null;
}
