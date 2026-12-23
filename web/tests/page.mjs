// The built page in Microsoft Edge at a phone's size: types years, and compares the answer and the fact line with
// data/fmi-dec24.json, read here on its own terms. Run after `npm run build`: node web/tests/page.mjs
// Exit 3 when Edge is not installed. The 3D scene is checked only when its files are there (npm run fetch:scene).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchEdge } from "../scripts/edge.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORT = 8791, BASE = `http://127.0.0.1:${PORT}`;
const { years } = JSON.parse(fs.readFileSync(path.join(root, "data", "fmi-dec24.json"), "utf8"));
const hasScene = fs.existsSync(path.join(root, "web", "dist", JSON.parse(fs.readFileSync(path.join(root, "data", "today.json"), "utf8")).splat.url));
let failed = 0;
const check = (good, name, seen = "") => { console.log(`${good ? "ok  " : "FAIL"}  ${name}${good ? "" : `: ${seen}`}`); if (!good) failed += 1; };

// What the page should say for a year, from the station's raw values: -1 is no snow, 0 is snow only around the station.
function expected(year) {
  const { snow, tday } = years[year].raw;
  const cm = Number(snow), mean = Math.round(Number(tday));
  return {
    answer: cm >= 1 ? /^Yes/ : cm === 0 ? /^Not at the station/ : /^No/,
    fact: [`24 Dec ${year}`, cm >= 1 ? `${cm} cm of snow` : "no snow", `mean ${mean < 0 ? `−${-mean}` : Math.abs(mean)} °C`],
  };
}

let browser;
try { browser = await launchEdge(); } catch (e) { console.log(`Microsoft Edge did not start (${String(e.message).split("\n")[0]})`); process.exit(3); }

const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const store = path.join(root, "worker", ".wrangler-test", "page");
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };
fs.rmSync(store, { recursive: true, force: true });
spawnSync(process.execPath, [wrangler, "d1", "execute", "wctm-year-log", "--local", "--persist-to", store, "--file", path.join(root, "worker", "schema.sql"), "--yes"], { cwd: root, env });
const server = spawn(process.execPath, [wrangler, "dev", "--ip", "127.0.0.1", "--port", String(PORT), "--persist-to", store], { cwd: root, env, stdio: "ignore", detached: process.platform !== "win32" });
const stop = () => (process.platform === "win32" ? spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" }) : process.kill(-server.pid));

try {
  let up = false;
  for (let i = 0; i < 120 && !up; i++) { await new Promise((r) => setTimeout(r, 500)); up = await fetch(BASE).then((r) => r.ok, () => false); }
  if (!up) throw new Error("the site did not start");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "en-GB" });
  const page = await context.newPage();
  const errors = [], logged = [], outside = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => {
    if (r.url().endsWith("/api/log")) logged.push(JSON.parse(r.postData()));
    if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) outside.push(r.url());
  });
  const text = (sel) => page.locator(sel).innerText();
  const says = async (year) => {
    await page.waitForFunction((y) => document.querySelector("#back-year").textContent.includes(y) && document.querySelector("#fact").textContent.includes(y), String(year), { timeout: 20000 });
    const { answer, fact } = expected(year), got = [await text("#verdict"), await text("#fact")];
    check(answer.test(got[0]) && fact.every((part) => got[1].includes(part)), `${year}: "${got[0]}", "${got[1]}"`, `wanted ${answer} and ${fact.join(", ")}`);
  };

  await page.goto(BASE);
  check((await text("#question")).includes("the year you were born"), "the question is on the first screen");
  if (hasScene) check(await page.waitForFunction(() => performance.getEntriesByName("scene-takeover").length > 0, null, { timeout: 60000 }).then(() => true, () => false), "the 3D scene draws");
  for (const [i, year] of [1987, 1934, 1915, 1982].entries()) {
    if (i) await page.locator("#back").click();
    await page.locator("#year").fill(String(year));
    await page.keyboard.press("Enter");
    await says(year);
  }
  await page.goto(`${BASE}/2010`);
  await says(2010);
  check(JSON.stringify(logged) === JSON.stringify([1987, 1934, 1915, 1982, 2010].map((year, i) => ({ year, first: i === 0 || i === 4 }))), "the log gets the year and a first-look flag, nothing else", JSON.stringify(logged));
  check((await context.cookies()).length === 0, "no cookie is set");
  check(!outside.length, "no request leaves the site", outside.join(" "));
  check(!errors.length, "no script error", errors.join(" | "));
} catch (e) {
  check(false, "the page check ran to its end", e.message);
} finally {
  await browser.close().catch(() => {});
  try { stop(); } catch { /* already gone */ }
}
console.log(hasScene ? "with the 3D scene" : "without the 3D scene: its files are not here");
process.exit(failed ? 1 : 0);
