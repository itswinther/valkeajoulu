// The preview a shared link shows, for the build and the tests: the tags of the page and of each year's own page,
// and whether the pictures (made by web/scripts/make-link-pictures.mjs) still show what the scene and the weather
// file say. The words are in web/src/link-words.js.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { PICTURE, PICTURE_DIR, SITE, linkWords, pictureText } from "../src/link-words.js";
import { STRINGS } from "../src/i18n.js";
import { weatherFor } from "../src/snow.js";
import { root } from "./today.mjs";

// The weather file the build ships (vite.config.js reads the same one), as { data, from, to }.
export function fmiFile(env = process.env) {
  const real = path.join(root, "data", "fmi-dec24.json");
  if (fs.existsSync(real)) return real;
  if (env.ALLOW_SAMPLE_DATA === "1") return path.join(root, "web", "fixtures", "fmi-dec24.sample.json");
  throw new Error("data/fmi-dec24.json is missing. Run python pipeline/fetch_fmi.py, or set ALLOW_SAMPLE_DATA=1 to build with the sample fixture.");
}
export function readFmi(env = process.env) {
  const data = JSON.parse(fs.readFileSync(fmiFile(env), "utf8"));
  const years = Object.keys(data.years).map(Number);
  const [from, to] = data.accepted_years || [Math.min(...years), Math.max(...years)];
  return { data, from, to };
}
export const yearsOf = (fmi) => Array.from({ length: fmi.to - fmi.from + 1 }, (_, i) => fmi.from + i).filter((y) => fmi.data.years[String(y)]);

// The year today's square was scanned, for the words; null while the scene is the stand-in.
export const scanYear = (scene) => (scene?.today ? scene.credit.date.slice(0, 4) : null);

// A short name for the scene as it is now: another splat, placement, opening view or poster gives another one.
export const sceneKey = (scene) => `${scene.id} ${createHash("sha256").update(JSON.stringify(scene)).digest("hex").slice(0, 12)}`;

// Why the pictures cannot be trusted, as sentences; empty when each one is there and shows the file's own numbers.
export function pictureProblems(fmi, scene, dir = path.join(root, "web", "public")) {
  const at = (src) => path.join(dir, ...src.split("/").filter(Boolean));
  const file = at(`${PICTURE_DIR}pictures.json`);
  const remake = "run node web/scripts/make-link-pictures.mjs";
  if (!fs.existsSync(file)) return [`the pictures of shared links are missing: ${remake}`];
  const list = JSON.parse(fs.readFileSync(file, "utf8"));
  const problems = [];
  if (list.scene !== sceneKey(scene)) problems.push(`the pictures of shared links were made from another scene or opening view (${list.scene}, now ${sceneKey(scene)}): ${remake}`);
  if (!fs.existsSync(at(`${PICTURE_DIR}link.jpg`))) problems.push(`link.jpg is missing: ${remake}`);
  const wrong = yearsOf(fmi).filter((year) => {
    const { cover, deep } = weatherFor(fmi.data.years[String(year)]);
    const made = list.years?.[year];
    return !made || !fs.existsSync(at(`${PICTURE_DIR}${year}.jpg`)) || made.cover !== cover || made.deep !== deep || JSON.stringify(made.text) !== JSON.stringify(pictureText(fmi, year, { scan: scanYear(scene) }));
  });
  if (wrong.length) problems.push(`${wrong.length} pictures are missing or show other numbers than the weather file (${wrong.slice(0, 5).join(", ")}): ${remake}`);
  return problems;
}

const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const SITE_NAMES = {
  "@context": "https://schema.org", "@type": "WebSite", url: `${SITE}/`, inLanguage: ["fi", "sv", "en"],
  name: STRINGS.fi.title, alternateName: [STRINGS.sv.title, STRINGS.en.title, "valkeajoulu.eu"],
};

// Every address a search engine should know: the front page and each year's own page. Nothing on the page links to them.
export function sitemap(fmi) {
  const row = (address) => `  <url><loc>${SITE}/${address}</loc></url>`;
  const head = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
  return [...head, ...["", ...yearsOf(fmi)].map(row), "</urlset>", ""].join("\n");
}
export const ROBOTS = ["User-agent: *", "Allow: /", "Disallow: /api/", "", `Sitemap: ${SITE}/sitemap.xml`, ""].join("\n");

// The tags for the page (year null) or for one year, as HTML lines.
export function previewTags(fmi, year, scene) {
  const w = linkWords(fmi, year, { scan: scanYear(scene) });
  const picture = new URL(w.picture, w.url).href;
  const og = (property, content) => `<meta property="og:${property}" content="${escape(content)}" />`;
  const named = (name, content) => `<meta name="${name}" content="${escape(content)}" />`;
  return [
    `<title>${escape(w.title)}</title>`,
    named("description", w.description),
    `<link rel="canonical" id="canonical" href="${escape(w.url)}" />`,
    og("type", "website"),
    og("site_name", "valkeajoulu.eu"),
    og("locale", w.locale),
    og("url", w.url),
    og("title", w.title),
    og("description", w.description),
    og("image", picture),
    og("image:type", PICTURE.type),
    og("image:width", PICTURE.width),
    og("image:height", PICTURE.height),
    og("image:alt", w.alt),
    named("twitter:card", "summary_large_image"),
    named("twitter:title", w.title),
    named("twitter:description", w.description),
    named("twitter:image", picture),
    named("twitter:image:alt", w.alt),
    // The site's names for search engines, on the front page only. A data block, never run.
    ...(year === null ? [`<script type="application/ld+json">${JSON.stringify(SITE_NAMES)}</script>`] : []),
  ].join("\n    ");
}
