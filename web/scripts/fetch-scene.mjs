// Gets the 3D scene, which is too large for git: node web/scripts/fetch-scene.mjs
// It is one tar file on this repository's release page. Its address, size and SHA-256, and those of every file in it,
// are in web/scene-files.json; a file that differs is not kept. It unpacks to web/public/splats/today/.
// --check only compares the files on disk with that list. SCENE_FILE=<path> unpacks a copy you downloaded yourself.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { release, files } = JSON.parse(fs.readFileSync(path.join(web, "scene-files.json"), "utf8"));
const right = (bytes, f) => bytes.length === f.bytes && createHash("sha256").update(bytes).digest("hex") === f.sha256;
const onDisk = (f) => path.join(web, "public", "splats", ...f.path.split("/"));
const wrong = () => files.filter((f) => !(fs.existsSync(onDisk(f)) && right(fs.readFileSync(onDisk(f)), f)));
const stop = (why) => { console.log(why); process.exit(1); };

if (process.argv.includes("--check")) {
  const bad = wrong();
  if (bad.length) stop(`missing or different: ${bad.map((f) => f.path).join(", ")}`);
} else if (wrong().length) {
  let tar;
  if (process.env.SCENE_FILE) tar = fs.readFileSync(process.env.SCENE_FILE);
  else {
    console.log(`${release.url} (${(release.bytes / 1e6).toFixed(1)} MB)`);
    const res = await fetch(release.url).catch((e) => stop(`no answer: ${e.message}`));
    if (!res.ok) stop(`the release page answered HTTP ${res.status}`);
    tar = Buffer.from(await res.arrayBuffer());
  }
  if (!right(tar, release)) stop("this is not the file this version was made with (size or SHA-256)");
  // A tar file: for each file a header of 512 bytes (name at 0, size in octal at 124), then its bytes, filled up to 512.
  for (let at = 0; tar[at]; ) {
    const name = tar.toString("latin1", at, at + 100).replace(/\0.*$/, "");
    const size = parseInt(tar.toString("latin1", at + 124, at + 136), 8);
    const f = files.find((f) => f.path === name);
    const bytes = tar.subarray(at + 512, at + 512 + size);
    if (!f || !right(bytes, f)) stop(`not on the list, or different: ${name}`);
    fs.mkdirSync(path.dirname(onDisk(f)), { recursive: true });
    fs.writeFileSync(onDisk(f), bytes);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  if (wrong().length) stop("some files are still missing");
}
console.log(`all ${files.length} scene files are in place`);
