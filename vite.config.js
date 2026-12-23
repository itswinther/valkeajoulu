// Vite builds the page from web/ into web/dist, which wrangler.jsonc serves as Workers static assets.
// The data the page reads: /data/fmi-dec24.json, copied here from data/ (or
// the sample fixture in web/fixtures/ only when ALLOW_SAMPLE_DATA=1 is set: a build never ships made-up numbers by accident.
// /data/captions.json holds the year sentences, three languages per year and nothing else, and only once
// data/captions.json is approved for the page (or ALLOW_DRAFT_CAPTIONS=1 for a local preview): web/scripts/captions.mjs.
// The default scene: today's scan from data/today.json when it is there and usable (web/scripts/today.mjs), put into
// the page as __TODAY_SCENE__ (web/src/scenes.js); otherwise the stand-in, and the build says so.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { STANDIN, POSTER_TALL_QUERY } from "./web/src/scenes.js";
import { readToday } from "./web/scripts/today.mjs";
import { readCaptions } from "./web/scripts/captions.mjs";
import { readPhotoCameras } from "./web/scripts/photo-cameras.mjs";
import { parseEras, posterTableJson } from "./web/src/eras.js";
import { fmiFile, readFmi, yearsOf, previewTags, pictureProblems, sitemap, ROBOTS } from "./web/scripts/link-previews.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const TODAY = readToday();
const DEFAULT_SCENE = TODAY.scene || STANDIN;
const FMI_SAMPLE = path.join(here, "web", "fixtures", "fmi-dec24.sample.json");
const CAPTIONS = path.join(here, "data", "captions.json");
const ERAS = path.join(here, "data", "eras.json");
// Where the museum photos were taken from in today's scan (web/src/photo-view.js); an empty list when there is no usable file.
const photoCameras = () => readPhotoCameras(path.join(here, "data", "photo-cameras.json"), {
  scan: TODAY.scene?.scan, transform: TODAY.scene?.transform, photos: JSON.parse(fs.readFileSync(path.join(here, "data", "museum-photos.json"), "utf8")).photos,
});
// The era scenes the page may load: data/eras.json when it is there and reads as "eras/1"; otherwise an empty list,
// so the page's request always finds a file (the page then shows the default scene). data/eras.standin.json, the
// stand-in example, is never copied.
const EMPTY_ERAS = { schema: "eras/1", standin: false, eras: [] };
function readEras() {
  if (!fs.existsSync(ERAS)) return { json: EMPTY_ERAS, note: "data/eras.json not found: the page gets an empty list" };
  try {
    const json = JSON.parse(fs.readFileSync(ERAS, "utf8"));
    if (json?.schema !== "eras/1" || !Array.isArray(json.eras)) return { json: EMPTY_ERAS, note: "data/eras.json is not an eras/1 file: the page gets an empty list" };
    if (json.standin === true) return { json: EMPTY_ERAS, note: "data/eras.json is a stand-in example: the page gets an empty list" };
    return { json };
  } catch {
    return { json: EMPTY_ERAS, note: "data/eras.json does not parse: the page gets an empty list" };
  }
}

function siteData() {
  return {
    name: "site-data",
    configureServer(server) {
      server.middlewares.use("/data/fmi-dec24.json", (_req, res) => {
        res.setHeader("content-type", "application/json");
        res.end(fs.readFileSync(fmiFile()));
      });
      server.middlewares.use("/data/eras.json", (_req, res) => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(readEras().json));
      });
      server.middlewares.use("/data/photo-cameras.json", (_req, res) => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(photoCameras().slim));
      });
      server.middlewares.use("/data/captions.json", (_req, res) => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(readCaptions(CAPTIONS).slim));
      });
    },
    buildStart() {
      if (TODAY.note) this.warn(TODAY.note);
    },
    generateBundle() {
      const src = fmiFile();
      if (src === FMI_SAMPLE) this.warn("data/fmi-dec24.json not found: using the sample fixture");
      this.emitFile({ type: "asset", fileName: "data/fmi-dec24.json", source: fs.readFileSync(src) });
      const captions = readCaptions(CAPTIONS);
      if (captions.draft) this.warn("ALLOW_DRAFT_CAPTIONS=1: the year sentences are drafts, not approved for the page");
      this.emitFile({ type: "asset", fileName: "data/captions.json", source: JSON.stringify(captions.slim) });
      const cameras = photoCameras();
      if (cameras.note) this.warn(cameras.note);
      this.emitFile({ type: "asset", fileName: "data/photo-cameras.json", source: JSON.stringify(cameras.slim) });
      const eras = readEras();
      if (eras.note) this.warn(eras.note);
      this.emitFile({ type: "asset", fileName: "data/eras.json", source: JSON.stringify(eras.json) });
    },
  };
}

// Spark ships its worker as a string that still ends in "//# sourceMappingURL=worker-….js.map". No such map
// is in our build, so the browser would ask for a file that is not there: drop the dangling comment.
function noDanglingSourceMaps() {
  return {
    name: "no-dangling-source-maps",
    renderChunk(code) {
      const cleaned = code.replace(/\/\/# sourceMappingURL=[\w.-]+\.map/g, "");
      return cleaned === code ? null : { code: cleaned, map: null };
    },
  };
}

// Preload the Fraunces and Inter Latin files (the question's font, and the font of the field and the bar), so they
// are in before the text that uses them is drawn: on a link straight to a year nothing in the first paint uses
// Inter, so without the preload it is asked for only when the bar is drawn. The files are bundled from
// @fontsource-variable through web/src/fonts.css; their hashed names are only known here.
function preloadFonts() {
  return {
    name: "preload-fonts",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        return [/fraunces-latin-wght-normal/, /inter-latin-wght-normal/].map((name) => {
          const font = Object.values(ctx.bundle || {}).find((f) => f.type === "asset" && name.test(f.fileName));
          if (!font) throw new Error(`preload-fonts: ${name.source} is not in the bundle`);
          return { tag: "link", attrs: { rel: "preload", href: "/" + font.fileName, as: "font", type: "font/woff2", crossorigin: "" }, injectTo: "head" };
        });
      },
    },
  };
}

// The default scene's poster in the first paint: a <picture> (tall file on portrait screens, wide elsewhere)
// in place of the marker in web/index.html, and a preload for each with the same media query, so the browser
// asks for the right one before any script runs. The 3D scene takes over from it (web/src/main.js).
function scenePoster() {
  const { wide, tall } = DEFAULT_SCENE.poster;
  const wideQuery = `not all and ${POSTER_TALL_QUERY}`;
  return {
    name: "scene-poster",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        const marker = "<!-- scene-poster -->";
        if (!/(^|\/)index\.html$/.test(ctx.path || "")) return html; // the poster maker's own page has none
        if (!html.includes(marker)) throw new Error("scene-poster: the marker is missing from web/index.html");
        for (const p of [wide, tall]) {
          if (!fs.existsSync(path.join(here, "web", "public", p.src))) console.warn(`scene-poster: ${p.src} is missing (run node web/scripts/make-poster.mjs)`);
        }
        const picture = [
          `<picture class="poster" id="poster" data-wow-loading>`,
          `<source media="${POSTER_TALL_QUERY}" srcset="${tall.src}" width="${tall.width}" height="${tall.height}" />`,
          `<img src="${wide.src}" width="${wide.width}" height="${wide.height}" alt="" fetchpriority="high" decoding="async" elementtiming="poster" />`,
          `</picture>`,
        ].join("");
        return {
          html: html.replace(marker, picture),
          tags: [
            // The era posters, read by /year-link.js before the poster is parsed: on a link straight to a year of an
            // era, the era's poster replaces the default one before the first paint (web/src/eras.js, posterTable).
            // A data block, never run, so the page's script policy is unchanged.
            { tag: "script", attrs: { type: "application/json", id: "era-posters" }, children: posterTableJson(parseEras(readEras().json)), injectTo: "head-prepend" },
            { tag: "link", attrs: { rel: "preload", as: "image", href: tall.src, media: POSTER_TALL_QUERY, fetchpriority: "high" }, injectTo: "head-prepend" },
            { tag: "link", attrs: { rel: "preload", as: "image", href: wide.src, media: wideQuery, fetchpriority: "high" }, injectTo: "head-prepend" },
          ],
        };
      },
    },
  };
}

// What a shared link shows (web/scripts/link-previews.mjs): the page's own title, description and picture in place of
// the marker in web/index.html, and one small page per year (/1987, from 1987.html), the same page with that year's
// tags. web/public/year-link.js and web/src/main.js open it on its year. The pictures are made by
// web/scripts/make-link-pictures.mjs; the build says so when they are missing or out of date.
function linkPreviews() {
  const marker = "<!-- link-preview -->";
  return {
    name: "link-previews",
    enforce: "post", // after Vite has written the final index.html into the bundle
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (!/(^|\/)index\.html$/.test(ctx.path || "")) return html;
        if (!html.includes(marker)) throw new Error("link-previews: the marker is missing from web/index.html");
        return html.replace(marker, () => previewTags(readFmi(), null, DEFAULT_SCENE));
      },
    },
    generateBundle(_options, bundle) {
      const fmi = readFmi();
      for (const problem of pictureProblems(fmi, DEFAULT_SCENE)) this.warn(problem);
      const html = String(bundle["index.html"]?.source || "");
      const own = previewTags(fmi, null, DEFAULT_SCENE);
      if (html.split(own).length !== 2) throw new Error("link-previews: the page's own tags are not in the built index.html exactly once");
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap(fmi) });
      this.emitFile({ type: "asset", fileName: "robots.txt", source: ROBOTS });
      for (const year of yearsOf(fmi)) {
        this.emitFile({ type: "asset", fileName: `${year}.html`, source: html.replace(own, () => previewTags(fmi, year, DEFAULT_SCENE)) });
      }
    },
  };
}

export default defineConfig({
  root: "web",
  publicDir: "public",
  base: "/",
  plugins: [siteData(), noDanglingSourceMaps(), preloadFonts(), scenePoster(), linkPreviews()],
  define: { __TODAY_SCENE__: JSON.stringify(TODAY.scene) },
  build: { outDir: "dist", emptyOutDir: true, target: "es2022", sourcemap: false, chunkSizeWarningLimit: 4000 },
  server: { host: "127.0.0.1", port: 5173 },
});
