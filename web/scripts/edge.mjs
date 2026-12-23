// The installed Edge, never a downloaded browser: channel "msedge" first; if Edge is not where Playwright
// looks for it, the Edge binary under EdgeCore (or EDGE_PATH). EDGE_ARGS adds browser flags, for a machine whose
// graphics card is off by default in a headless browser.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

export async function launchEdge({ headless = true, args = [] } = {}) {
  args = [...args, ...(process.env.EDGE_ARGS || "").split(" ").filter(Boolean)];
  try {
    return await chromium.launch({ channel: "msedge", headless, args });
  } catch (e) {
    if (!/not found/i.test(String(e))) throw e;
    const core = "C:/Program Files (x86)/Microsoft/EdgeCore";
    const found = process.env.EDGE_PATH || (fs.existsSync(core)
      ? fs.readdirSync(core).sort().reverse().map((v) => path.join(core, v, "msedge.exe")).find((f) => fs.existsSync(f))
      : null);
    if (!found) throw e;
    console.log("info  channel msedge not found; using installed Edge at " + found);
    return chromium.launch({ executablePath: found, headless, args });
  }
}
