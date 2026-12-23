// Reads today's scene for the build and the Node scripts: data/today.json, or the file named by TODAY_JSON (a path
// relative to the repository, for a rehearsal or a test; never needed on the day). Missing or unusable: no today
// scene, and a note that says why, so the build can say the page falls back to the stand-in.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkToday, sceneFromToday } from "../src/today.js";
import { STANDIN } from "../src/scenes.js";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function todayFile(env = process.env) {
  return env.TODAY_JSON ? path.resolve(root, env.TODAY_JSON) : path.join(root, "data", "today.json");
}

// { scene, json, file, note }: scene is null when the file is missing or unusable (note says which).
export function readToday(env = process.env) {
  const file = todayFile(env);
  const rel = path.relative(root, file).split(path.sep).join("/");
  if (!fs.existsSync(file)) return { scene: null, json: null, file, note: `${rel} not found: the default scene is the stand-in` };
  let json;
  try {
    json = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { scene: null, json: null, file, note: `${rel} does not parse: the default scene is the stand-in` };
  }
  const check = checkToday(json);
  if (!check.ok) return { scene: null, json, file, note: `${rel} is not usable (${check.why}): the default scene is the stand-in` };
  const note = env.TODAY_JSON ? `today's scene from ${rel} (TODAY_JSON)` : null;
  return { scene: sceneFromToday(json), json, file, note };
}

// The scene the page opens on, as the build will see it.
export function defaultScene(env = process.env) {
  return readToday(env).scene || STANDIN;
}
