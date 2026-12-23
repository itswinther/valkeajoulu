// Makes the pictures a shared link shows (1200x630): one for the page, with snow, and one for each year the box
// accepts, with that year's lying snow and colours, its date and its measured depth. One command, run again whenever the scene,
// its opening view or the weather file changes:
//   node web/scripts/make-link-pictures.mjs [--years=1915,1934] [--cam=px,py,pz,tx,ty,tz,fov]
// The default scene (web/scripts/today.mjs) is rendered twice in the installed Edge, as it is and as its snow map
// (poster.html, as for the posters); every picture is then those two with the page's snow rule (link-picture.js).
// The camera is the page's opening view for wide screens at its full height, a little wider; --cam sets another one,
// in the scene's own metres, with the vertical field of view of the 1200x630 picture itself.
// They go to web/public/splats/link/ (git-ignored, like the splat and the posters) with pictures.json, which says
// what each one shows: the build and the tests compare it with the weather file, so a picture is never out of date
// unnoticed.
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";
import { PICTURE, PICTURE_DIR, pictureText } from "../src/link-words.js";
import { weatherFor } from "../src/snow.js";
import { readFmi, sceneKey, scanYear } from "./link-previews.mjs";
import { defaultScene, root } from "./today.mjs";
import { launchEdge } from "./edge.mjs";
import { toneOf } from "../src/year-tone.js";

const MAX_YEAR_BYTES = 100_000; // 115 of them: under 12 MB together
const MAX_PAGE_BYTES = 280_000;
const PAGE_SNOW_CM = 40; // the page's own picture: deep snow, and no number on it, because it is no year's
const outDir = path.join(root, "web", "public", ...PICTURE_DIR.split("/").filter(Boolean));

const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) || null;
const fmi = readFmi();
const all = Array.from({ length: fmi.to - fmi.from + 1 }, (_, i) => fmi.from + i);
const only = option("years")?.split(",").map(Number) || null;
if (only?.some((y) => !all.includes(y))) { console.error(`make-link-pictures: --years takes years from ${fmi.from} to ${fmi.to}`); process.exit(2); }
const sceneDef = defaultScene();
const readData = (name) => JSON.parse(fs.readFileSync(path.join(root, "data", name), "utf8"));
const photoOf = readData("museum-photos.json").years;
const tones = readData("photo-tones.json");

// Vertical field of view a, seen at aspect `from`, that shows the same width at aspect `to`.
const deg = (r) => (r * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;
const sameWidth = (a, from, to) => deg(2 * Math.atan((Math.tan(rad(a) / 2) * from) / to));

// The scene page frames a camera as the wide poster does and then covers this picture's shape with it (it keeps the
// width and crops top and bottom), so the field of view it is given is the wanted one at the poster's shape.
const poster = sceneDef.poster.wide;
const posterAspect = poster.width / poster.height;
const aspect = PICTURE.width / PICTURE.height;
const given = option("cam")?.split(",").map(Number) || null;
if (given && !(given.length === 7 && given.every(Number.isFinite))) { console.error("make-link-pictures: --cam=px,py,pz,tx,ty,tz,fov"); process.exit(2); }
const camera = given || [...sceneDef.camera.position, ...sceneDef.camera.target, sceneDef.camera.fov];
const cam = [...camera.slice(0, 6), sameWidth(camera[6], aspect, posterAspect)].join(",");

let server = null;
let browser = null;
let code = 0;
try {
  server = await createServer({
    configFile: path.join(root, "vite.config.js"),
    logLevel: "error",
    server: { host: "127.0.0.1", port: 5181, strictPort: false, hmr: false },
  });
  await server.listen(); // on the host set above: 127.0.0.1, never a public address
  const base = server.resolvedUrls.local[0].replace(/\/$/, "");
  if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(base + "/")) throw new Error("the picture server is not on loopback: " + base);
  browser = await launchEdge();
  const context = await browser.newContext({ viewport: { width: PICTURE.width, height: PICTURE.height }, deviceScaleFactor: 1 });
  const open = async () => {
    const page = await context.newPage();
    page.on("pageerror", (e) => console.log("page error: " + String(e).slice(0, 200)));
    return page;
  };
  const render = async (map) => {
    const page = await open();
    await page.goto(`${base}/scripts/poster.html?scene=${encodeURIComponent(sceneDef.id)}&cam=${encodeURIComponent(cam)}${map ? "&map" : ""}`);
    await page.waitForFunction(() => window.__posterReady || window.__posterError, null, { timeout: 120000 });
    const err = await page.evaluate(() => window.__posterError);
    if (err) throw new Error("scene did not render: " + err);
    const png = await page.locator("canvas").screenshot({ type: "png" });
    await page.close();
    return "data:image/png;base64," + png.toString("base64");
  };
  const picture = await render(false);
  const map = await render(true);

  const page = await open();
  await page.goto(`${base}/scripts/link-picture.html`);
  await page.waitForFunction(() => window.pictureReady, null, { timeout: 30000 });
  await page.evaluate(([a, b]) => window.setScene(a, b), [picture, map]);
  // The best JPEG quality that fits.
  const draw = async (weather, text, maxBytes, tone = null) => {
    for (let q = 88; q >= 40; q -= 4) {
      const url = await page.evaluate((o) => window.drawPicture(o), { weather, text, quality: q / 100, tone });
      const jpeg = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
      if (jpeg.length <= maxBytes) return { jpeg, q };
    }
    throw new Error(`a picture is over ${maxBytes} bytes even at quality 40`);
  };

  fs.mkdirSync(outDir, { recursive: true });
  const listFile = path.join(outDir, "pictures.json");
  const key = sceneKey(sceneDef);
  // A run for a few years adds to the list only when the rest was made from the same scene and camera.
  let list = { scene: key, camera, page: null, years: {} };
  if (only && fs.existsSync(listFile)) {
    const old = JSON.parse(fs.readFileSync(listFile, "utf8"));
    if (old.scene === key && JSON.stringify(old.camera) === JSON.stringify(camera)) list = old;
  }
  let total = 0;
  const save = (name, { jpeg, q }) => {
    fs.writeFileSync(path.join(outDir, name), jpeg);
    total += jpeg.length;
    return { bytes: jpeg.length, quality: q };
  };
  list.page = { snow_cm: PAGE_SNOW_CM, ...save("link.jpg", await draw(weatherFor({ snow_cm: PAGE_SNOW_CM }), null, MAX_PAGE_BYTES)) };
  for (const year of only || all) {
    const { cover, deep } = weatherFor(fmi.data.years[String(year)]);
    const text = pictureText(fmi, year, { scan: scanYear(sceneDef) });
    list.years[year] = { text, cover, deep, ...save(`${year}.jpg`, await draw({ cover, deep }, text, MAX_YEAR_BYTES, toneOf(tones, { id: photoOf[String(year)] }))) };
  }
  fs.writeFileSync(listFile, JSON.stringify(list, null, 1) + "\n");
  const q = Object.values(list.years).map((y) => y.quality);
  console.log(`make-link-pictures: ${(only || all).length} years and the page's own, ${total} bytes, JPEG quality ${Math.min(...q)} to ${Math.max(...q)}, camera ${camera.map((n) => Math.round(n * 100) / 100).join(",")}`);
} catch (e) {
  console.error("make-link-pictures failed: " + String(e?.message || e));
  code = 1;
} finally {
  try { await browser?.close(); } catch {}
  try { await server?.close(); } catch {}
}
process.exit(code);
