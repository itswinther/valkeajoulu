// Renders one scene at its poster camera for make-poster.mjs and says when the picture has settled.
// With ?map, it renders the scene's snow map instead (web/src/snow-layer.js, makeSnowMap) on a black ground.
import * as THREE from "three";
import { sceneById } from "../src/scenes.js";
import { createScene, cameraFor } from "../src/scene.js";
import { makeSnowMap, loadSnowSurfaces } from "../src/snow-layer.js";

const params = new URLSearchParams(location.search);
const sceneDef = sceneById(params.get("scene") || "standin");
const SETTLE_MS = 2500; // after the first frames, so the splat sort has caught up
// A chunked scene streams its chunks after its first frames: the picture is taken once the number of splats drawn
// has not changed for STABLE_MS (or after PAGED_MAX_MS), then SETTLE_MS for the sort.
const STABLE_MS = 2500;
const PAGED_MAX_MS = 45000;
function settle() {
  if (!sceneDef.paged) { setTimeout(() => { window.__posterReady = true; }, SETTLE_MS); return; }
  const start = performance.now();
  let last = -1;
  let since = start;
  const poll = () => {
    const n = scene?.splats?.paged?.numSplats ?? 0;
    const now = performance.now();
    if (n !== last) { last = n; since = now; }
    if ((n > 0 && now - since >= STABLE_MS) || now - start > PAGED_MAX_MS) {
      setTimeout(() => { window.__posterReady = true; }, SETTLE_MS);
      return;
    }
    setTimeout(poll, 250);
  };
  poll();
}
const scene = createScene({
  container: document.getElementById("scene"),
  sceneDef,
  lod: false,
  reducedMotion: true, // no falling snow in a poster
  maxPixels: Infinity, // the poster is rendered at its full size, whatever the page's pixel budget
  onReady: settle,
  onError: (e) => { window.__posterError = String(e?.message || e); },
});
if (scene && params.has("map")) {
  scene.renderer.setClearColor(0x000000, 1); // no splat: no snow
  const surfaces = sceneDef.snowSurfaces ? await loadSnowSurfaces(sceneDef.snowSurfaces) : null;
  scene.splats.worldModifier = makeSnowMap(new THREE.Vector3(...cameraFor(sceneDef).position), { ground: !!sceneDef.transform, surfaces });
  scene.splats.updateGenerator();
}
