// The year sentences: one per year in Finnish, Swedish and English, written by an AI model from FMI's numbers
// and checked against them by code. The build puts them in /data/captions.json only once they are approved for
// the page (web/scripts/captions.mjs); otherwise the file is {"years":{}} and the page shows nothing.
// On an ordinary visit the file is fetched after the first paint at low priority, so it never delays the poster
// or the fact line. On a link straight to a year it is asked for at once, beside the weather file
// (web/public/year-link.js), and `pending` is that request.

export async function fetchCaptions(url = "/data/captions.json") {
  const res = await fetch(url, { cache: "no-cache", credentials: "same-origin", priority: "low" });
  if (!res.ok) throw new Error("captions " + res.status);
  return res.json();
}

export async function loadCaptions(pending = fetchCaptions()) {
  const data = await pending;
  return data && typeof data.years === "object" && data.years ? data.years : {};
}

// The sentence for a year in a language, or null.
export function captionFor(years, year, lang) {
  const text = years?.[String(year)]?.[lang];
  return typeof text === "string" && text.trim() ? text.trim() : null;
}
