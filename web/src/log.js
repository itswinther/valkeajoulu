// The year log: one anonymous event for each year the page shows. What is sent is the year and whether it is
// the first year of this visit, nothing else: no cookie, no storage, no id. "This visit" is this page load, kept
// in a variable, so a reload starts a new visit. The server stores year, time and that flag (worker/src/index.js).
// The log is never allowed to disturb the page: a failed or refused request is ignored.
let shown = 0;
let lastYear = null;

export function logYear(year) {
  if (year === lastYear) return; // the same year brought back is not a new check
  lastYear = year;
  const body = JSON.stringify({ year, first: shown === 0 });
  shown += 1;
  try {
    // keepalive lets the request finish if the visitor leaves right after typing; no credentials are sent.
    fetch("/api/log", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true, credentials: "omit" }).catch(() => {});
  } catch {
    // no fetch, or blocked: the page works without the log
  }
}
