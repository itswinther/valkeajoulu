// The year sentences the page may show, made from data/captions.json at build time (vite.config.js).
// The browser gets only { years: { "1987": { fi, sv, en } } }: no prompt, model, token counts or anything else.
// Sentences go in only when the source says "approved_for_page": true, or for a local preview with
// ALLOW_DRAFT_CAPTIONS=1. A missing or unreadable source counts as not approved. A year that lacks one of the
// three languages is left out whole, so the page never shows a sentence in one language and not the others.
import fs from "node:fs";

export const LANGS = ["fi", "sv", "en"];
export const EMPTY = Object.freeze({ years: {} });

// text: the source file's contents, or null when it could not be read.
// Returns { slim, draft, reason }: slim is the object to serve; draft is true when unapproved sentences went in.
export function slimCaptions(text, { allowDraft = false } = {}) {
  let src = null;
  try {
    src = text == null ? null : JSON.parse(text);
  } catch {
    src = null;
  }
  if (!src || typeof src !== "object" || !src.years || typeof src.years !== "object") {
    return { slim: { years: {} }, draft: false, reason: "source missing or unreadable" };
  }
  const approved = src.approved_for_page === true;
  if (!approved && !allowDraft) return { slim: { years: {} }, draft: false, reason: "not approved for the page" };
  const years = {};
  for (const [year, row] of Object.entries(src.years)) {
    if (!/^[0-9]{4}$/.test(year) || !row || typeof row !== "object") continue;
    if (!LANGS.every((l) => typeof row[l] === "string" && row[l].trim() !== "")) continue;
    years[year] = Object.fromEntries(LANGS.map((l) => [l, row[l].trim()]));
  }
  return { slim: { years }, draft: !approved, reason: approved ? "approved for the page" : "draft (ALLOW_DRAFT_CAPTIONS=1)" };
}

export function readCaptions(file, env = process.env) {
  let text = null;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    text = null;
  }
  return slimCaptions(text, { allowDraft: env.ALLOW_DRAFT_CAPTIONS === "1" });
}
