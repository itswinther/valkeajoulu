// The 3D scene: a Spark SplatMesh in three.js, seen from one fixed viewpoint with a slow automatic
// drift and a gentle, damped one-finger drag that only turns the view a little (no flying away, no zoom).
// The camera frames exactly what the scene's poster shows (object-fit: cover), and it holds still at the
// poster's camera until the page releases it, so the scene can replace the poster without a jump.
// Snow comes from snow-layer.js and follows the numbers set with setWeather().
// Another scene (an era of data/eras.json, or the default scene) is shown with showScene(): its splat loads beside
// the one on screen, and once it can draw the camera glides from wherever it is to the new scene's camera while
// the two cross-fade (at most two scenes are resident; the old one is disposed after the fade).
// The camera can also stand where a museum photo was taken, showing the same part of it (standAt), and then travel to
// the scene's own view (travelHome): web/src/museum-photo.js.
import { makeSharpen } from "./sharpen.js";
import * as THREE from "three";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";
import { POSTER_TALL_QUERY } from "./scenes.js";
import { makeLyingSnow, makeFallingSnow, loadSnowSurfaces } from "./snow-layer.js";
import { createBlend } from "./blend.js";
import { hasWebGL2 } from "./webgl.js";
import { meshPlacement } from "./today.js";
import { toneEase } from "./year-tone.js";

const LIGHT_FALL = 0.35; // the share of the flakes on a day with hardly any snowfall (snow.js, isLightSnowfall)
const LIMITS = { yaw: 0.32, pitch: 0.1 }; // radians either side of the viewpoint's direction
// The slow automatic drift: turns the view (radians either side) and moves the eye a little sideways (metres), over
// `period` seconds. Set so the picture moves under a pixel per drawn frame at the 10 to 25 frames a second a
// laptop's integrated GPU draws: at that speed the soft splats creep rather than step.
const DRIFT = { yaw: 0.08, pitch: 0.016, sway: 0.08, period: 60 };
// The drift and the view's damping move on by the mean time of the last PACE_FRAMES drawn frames (each counted at
// most PACE_MAX_MS), never by one frame's own time: a laptop's integrated GPU took 40 to 190 ms a frame, unevenly, and
// a step sized by each frame's own time made the picture jump after every long frame. With the mean every frame
// moves almost the same small amount (it changes by a few per cent a frame; a median flipped between the two
// frame times when they came about half and half).
const PACE_FRAMES = 30;
const PACE_MAX_MS = 100;
const DAMPING = 4.0; // per second: how quickly the view follows the finger
const RESUME_MS = 3500; // drift resumes this long after the last drag
// A change of year eases the snow over this long, counted on drawn frames only (web/src/blend.js), so the hold
// while the glass changes shape does not eat the ease; none under reduced motion.
export const WEATHER_MS = 1000;
// The glide between two scenes' cameras: 1.2 s for a short step, up to 1.8 s for a long crossing or a large turn
// (distance plus 8 m per radian of turn, full length at 30 m). Short enough not to feel like waiting, long enough
// that the eye follows the move through the square; the 1 s snow ease starts with it and ends inside it.
export const MOVE = { minMs: 1200, maxMs: 1800, farM: 30, turnM: 8 };
// The path is the straight line between the two cameras, lifted on a gentle arc (4 % of the horizontal distance,
// at most 0.8 m, highest halfway): it stays inside the vertical band of the two cameras plus that lift, so it never
// dips under either camera's eye height and passes over people and vehicles rather than through them.
const LIFT = { perM: 0.04, maxM: 0.8 };
// From a museum photo's spot to the scene's own view: 2.5 s; up to 1 s longer when the camera has to turn more than 60
// degrees, or to go farther than 30 m (the whole second at 100 m): the longer of the two. It starts and ends at rest, and rises over people and stalls by up to 1.2 m on the
// way; `way` (a camera's own, optional) moves the middle of the path aside, round something solid.
// It is below FLOOR_M above the ground only where the photographer stood lower than that,
// and it rises from there first.
export const TRAVEL = { ms: 2500, longerMs: 1000, freeTurn: Math.PI / 3, freeM: 30, farM: 100, liftPerM: 0.06, liftMaxM: 1.2 };
const FLOOR_M = 1.2;
const AFTER_TAP_MS = 800; // a press stops the camera and gives the view to the finger; after a tap it goes on this long later, after a drag RESUME_MS later
const TAP_PX = 8;
// A slow frame moves the glide and the cross-fade on by at most this, so a stall (a shader built for the new
// scene's first frame) never shows as a jump; the move takes a little longer instead.
const MAX_STEP_MS = 70;
// The cross-fade: the new scene comes in over the old (which stays fully drawn), then the old goes, so every frame
// has a fully drawn scene. Each half is FADE_SHARE of the glide, so the two scenes are drawn together only in the
// first half of it (drawing both halves the frame rate at 1440x900 on this laptop); under reduced motion each half
// is 150 ms (300 ms in all).
const FADE_SHARE = 0.25;
const REDUCED_FADE_MS = 150;
const DRIFT_BACK_MS = 2000;
// At a museum photo's spot what is nearer than some metres may be left out (standAt's near). When the camera leaves, or a
// finger takes the view, that distance holds a moment, until the loose splats beside the photo's spot are out of the
// picture, and then shrinks to nothing, so the square fills in from far to near.
const NEAR_HOLD_MS = 900;
const NEAR_BACK_MS = 1600;
const WARM_FRAMES = 2; // frames a new scene is drawn unseen before the move to it starts
const LOAD_GIVE_UP_MS = 20000; // a scene that cannot draw by then is given up (the camera stays where it is)
const SPARK_CLEANUP_MS = 3000; // Spark 2.4.0: SparkRenderer drops a scene's LoD data 3 s after its last draw // after a move, the drift and the finger come back in over this long
const START_TIMEOUT_MS = 20000; // nothing drawn by then: the scene gives up and the poster stays (timeoutMs: what is left of it)
const MAX_FOV = 85;
// The drawing buffer's pixel budget: above it the canvas renders at a lower pixel ratio and CSS scales it up.
// Splat rendering costs per pixel covered, so a large or high-density screen is where the frames go.
// PIXEL_BUDGET is set from measurements; ?maxpx= overrides it, for tuning only.
export const PIXEL_BUDGET = 1_600_000;
// A phone starts at a pixel ratio of START_RATIO and goes up to MAX_RATIO only while it draws fast (EXTRA).
const MAX_RATIO = { phone: 2.25, other: 2 };
const START_RATIO = { phone: 1.5, other: 2 };
// The drawing buffer follows the frame rate: a scene whose splats lie large on screen (a scan seen from inside it)
// costs per pixel covered, many times over, and drew at 3 to 4 frames a second at 1440x900 on this laptop whatever
// the splat count. While the drift runs, a mean frame time over
// SLOW_MS lowers the pixel count by RES_STEP, under FAST_MS raises it again, between MIN_PIXELS and the budget; a
// step waits for RES_SETTLE_MS of drawn frames after the last one. Never during a move or a hold.
export const RES = { slowMs: 66, fastMs: 36, step: 0.72, minPixels: 300_000, settleMs: 1500 };
const EXTRA = { slowMs: 30, fastMs: 21 }; // the same two limits above START_RATIO: sharpness never costs a phone its smooth motion
// Spark's paged splats: the pages its textures reserve (65,536 splats each; with a scan's SH3 a page costs 3.7 MB of
// GPU memory, so Spark's own 256 pages on a desktop reserved 0.94 GB). Two scenes from a 2M-splat scan (37 pages
// each with the LoD tree's inner nodes) fit; past that the pager drops the pages least recently drawn.
// A phone reserves 24: the scan has 22, and Safari takes the graphics away from a page that holds too much.
const PAGES = { phone: 24, other: 80 };
// Spark's LoD splat target (its own: 2.5M on a desktop, 1M on Android, 1.5M on iOS). Each LoD update walks the trees
// of every scene on screen up to this count, and a scene asked for needs four such updates before it can draw; at
// 2.5M one update took about 1.4 s on this laptop, so a move started 5 to 20 s after the ask.
const LOD_SPLATS = { phone: 800_000, other: 1_200_000 };
// While a scene asked for cannot draw yet, the target drops to this, so those four updates take about 0.2 s each
// (the scene on screen draws a little coarser for that second or two); the move's start restores it, and the scenes
// fill in again during the glide.
const LOD_SPLATS_LOADING = 400_000;

// The pixel ratio for a canvas of w x h CSS pixels: the screen's own, at most MAX_RATIO, and within the budget.
export function pixelRatioFor(w, h, { dpr = window.devicePixelRatio || 1, phone = isPhone(), budget = PIXEL_BUDGET } = {}) {
  const fit = budget > 0 && Number.isFinite(budget) ? Math.sqrt(budget / Math.max(1, w * h)) : Infinity;
  return Math.max(0.5, Math.min(dpr, phone ? MAX_RATIO.phone : MAX_RATIO.other, fit));
}

export function isPhone() {
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  return !!coarse && Math.min(screen.width, screen.height) < 820;
}


// Which poster the page shows on this screen (the same media query as the <picture> in index.html), and the camera it
// was made from: a scene may have its own view for portrait screens (cameraTall, web/src/today.js).
const isTall = () => !!window.matchMedia?.(POSTER_TALL_QUERY).matches;
export function posterFor(sceneDef) {
  return isTall() ? sceneDef.poster.tall : sceneDef.poster.wide;
}
export function cameraFor(sceneDef) {
  return (isTall() && sceneDef.cameraTall) || sceneDef.camera;
}

// The vertical field of view a poster was rendered with: the scene's own fov in landscape; in portrait the
// horizontal field of view is kept (so a phone sees the place rather than a slit), up to MAX_FOV.
export function posterFov(fov, aspect) {
  if (aspect >= 1) return fov;
  const hFov = THREE.MathUtils.degToRad(fov) * 1.25;
  return Math.min(MAX_FOV, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hFov / 2) / aspect)));
}

// The vertical fov that shows the same view as the poster scaled with object-fit: cover on this screen.
function coverFov(posterVFov, posterAspect, aspect) {
  if (aspect <= posterAspect) return posterVFov; // the poster fills the height; its sides are cropped
  const t = Math.tan(THREE.MathUtils.degToRad(posterVFov) / 2) * (posterAspect / aspect);
  return THREE.MathUtils.radToDeg(2 * Math.atan(t)); // it fills the width; top and bottom are cropped
}

function viewFor(sceneDef, { tuning = false } = {}) {
  const c = cameraFor(sceneDef);
  const view = { position: new THREE.Vector3(...c.position), target: new THREE.Vector3(...c.target), fov: c.fov };
  view.up = c.up ? new THREE.Vector3(...c.up).normalize() : new THREE.Vector3(0, 1, 0); // an era's photo may be a little tilted
  // ?cam=px,py,pz,tx,ty,tz[,fov] overrides the first scene's camera, for tuning and for posters only.
  const camParam = tuning ? new URLSearchParams(location.search).get("cam") : null;
  if (camParam) {
    const n = camParam.split(",").map(Number);
    if ((n.length === 6 || n.length === 7) && n.every(Number.isFinite)) {
      view.position.set(n[0], n[1], n[2]);
      view.target.set(n[3], n[4], n[5]);
      if (n.length === 7 && n[6] > 5 && n[6] < 120) view.fov = n[6];
    }
  }
  return view;
}

// Cubic Hermite from p0 (leaving with velocity v0 x the move's length) to p1 (arriving at rest), at s in 0..1, and
// its derivative in s. From rest (v0 = 0) it is the smoothstep ease in and out; a move started during another
// leaves with the camera's own velocity, so a retarget changes neither where the camera is nor how it moves.
const H = (s) => [2 * s ** 3 - 3 * s * s + 1, s ** 3 - 2 * s * s + s, -2 * s ** 3 + 3 * s * s];
const HD = (s) => [6 * s * s - 6 * s, 3 * s * s - 4 * s + 1, -6 * s * s + 6 * s];
function hermite(out, p0, v0, p1, s, len, d = false) {
  const [a, b, c] = d ? HD(s) : H(s);
  return out.set(0, 0, 0).addScaledVector(p0, a).addScaledVector(v0, b * len).addScaledVector(p1, c);
}
function hermite1(p0, v0, p1, s, len, d = false) {
  const [a, b, c] = d ? HD(s) : H(s);
  return p0 * a + v0 * len * b + p1 * c;
}
const smooth = (x) => x * x * (3 - 2 * x);
const smoother = (x) => x * x * x * (x * (6 * x - 15) + 10); // eases in and out more softly, for the longer travel

// The glide's length for a move from `from` (position, look direction) to a view.
export function moveMs(fromPos, fromDir, view) {
  const dir = view.target.clone().sub(view.position).normalize();
  const turn = Math.acos(THREE.MathUtils.clamp(fromDir.dot(dir), -1, 1));
  const k = Math.min(1, (fromPos.distanceTo(view.position) + MOVE.turnM * turn) / MOVE.farM);
  return MOVE.minMs + (MOVE.maxMs - MOVE.minMs) * k;
}

// Returns the scene's controls, or null when it cannot start (onError has then been called once).
// Two things added to the way Spark draws a splat. The year's colours (year-tone.js): each splat's own colour goes through
// the matrix before it is blended. The matrix is the same for all of them, so the picture comes out as if the finished
// frame had gone through it, with no second pass over the screen. And nearCut: splats of the scan nearer than that many
// metres and higher than GROUND_M are left out; the ground stays. Without the line it looks for
// (another Spark) the scene is drawn as Spark draws it.
const SPLAT_AT = "vRgba = rgba;";
const GROUND_M = 0.3; // metres: the paving lies at -0.1 over the whole square
function addToSplats(spark) {
  const { material, uniforms } = spark;
  if (material.vertexShader.split(SPLAT_AT).length !== 2) { console.warn("this Spark draws no year colours"); return; }
  uniforms.toneMix = { value: new THREE.Matrix3() };
  uniforms.toneAdd = { value: new THREE.Vector3() };
  uniforms.nearCut = { value: 0 };
  material.vertexShader = material.vertexShader
    .replace("void main() {", "uniform mat3 toneMix;\nuniform vec3 toneAdd;\nuniform float nearCut;\n\nvoid main() {")
    .replace(SPLAT_AT, `float height = dot(viewMatrix[1].xyz, viewCenter) + cameraPosition.y;
    if (-viewCenter.z < nearCut && height > ${GROUND_M.toFixed(1)}) return;
    vRgba = vec4(toneMix * clamp(rgba.rgb, 0.0, 1.0) + toneAdd, rgba.a);`);
}

export function createScene({ container, sceneDef, lod = true, gate = false, reducedMotion = false, light = false, maxPixels = PIXEL_BUDGET, timeoutMs = START_TIMEOUT_MS, onReady, onError, onProgress, onMove, onSceneFailed }) {
  let failed = false;
  let ready = false;
  let renderer = null;
  let adaptRes = true; // the drawing buffer follows the frame rate (RES); ?maxpx= fixes it, for tuning
  let resPixels = null; // the pixel count RES has settled on (at most maxPixels); null until its first step
  let resCeiling = Infinity; // the pixel count last found too slow for this scene: RES stays under it
  const fail = (e) => {
    if (failed || ready) return;
    failed = true;
    try { renderer?.setAnimationLoop(null); } catch {}
    try { renderer?.domElement.remove(); renderer?.dispose(); } catch {}
    onError?.(e);
  };
  if (!hasWebGL2()) { fail(new Error("no WebGL2")); return null; }

  let scene, camera, spark, sharpen, lying, falling, fallingCentre, lodTarget;
  let surfacesAsked = false;
  // Each scene on screen or on its way: { def, view, mesh, opacity (0..1, linear), initialized, failed }.
  const layers = [];
  function makeLayer(def, { first = false } = {}) {
    // LoD: Spark builds an LoD tree in a worker when the scan is above the Android budget (1M splats);
    // that build costs 6-10 s on this laptop, so the 0.9M-splat stand-in renders without it.
    // An era scene ships as a pre-built LoD .rad with its .radc chunks beside it: { paged: true } streams the
    // chunks the view needs (Spark 2.4.0, SplatMeshOptions.paged).
    const mesh = def.paged
      ? new SplatMesh({ url: def.splat, paged: true })
      : new SplatMesh({
        url: def.splat,
        lod,
        lodAbove: 1_000_000,
        onProgress: first ? (e) => { if (e?.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total); } : undefined,
      });
    if (def.transform) {
      // A scene from a scan with its ground found (data/today.json, and the eras re-aged from it): the scan's own
      // transform puts it on the ground at y = 0, +Y up, in metres (web/src/today.js).
      const at = meshPlacement(def.transform);
      mesh.position.fromArray(at.position);
      mesh.quaternion.fromArray(at.quaternion);
      mesh.scale.setScalar(at.scale);
    } else mesh.quaternion.set(1, 0, 0, 0); // the scan is y-down (COLMAP convention); flip it to three.js y-up
    // The lying-snow modifier is part of the splats' generator from the start, so its shader is built while the
    // poster is still up. Attached at the first snowy year instead, the build stalled the first frame of the ease
    // (60 to 700 ms on this laptop). With no snow it returns each splat unchanged, and the generator runs only when
    // the splats change, never per frame.
    mesh.worldModifier = def.transform ? lying.groundModifier : lying.modifier; // on its ground: snow-layer.js, GROUND
    // Its map of upward surfaces (roofs, steps, ledges), once per page: every scene on a ground is the same scan.
    if (def.snowSurfaces && !surfacesAsked) {
      surfacesAsked = true;
      loadSnowSurfaces(def.snowSurfaces).then((loaded) => {
        lying.setSurfaces(loaded);
        for (const l of layers) l.mesh.updateVersion();
      }, () => {}); // without it, snow lies on the ground only
    }
    const maxSh = Number(new URLSearchParams(location.search).get("maxsh")); // tuning only
    if (Number.isInteger(maxSh) && maxSh >= 0 && maxSh <= 3) mesh.maxSh = maxSh;
    const layer = { def, tuning: first, view: viewFor(def, { tuning: first }), mesh, opacity: first ? 1 : 0, initialized: false, failed: null, frames: 0, born: performance.now() };
    mesh.opacity = layer.opacity;
    mesh.initialized.then(() => { layer.initialized = true; }, (e) => { layer.failed = e || new Error("splat failed"); });
    // Spark 2.4.0 calls a paged scene initialized before its header is in: a header that cannot be fetched or read
    // fails the scene here, at once, rather than at the give-up 20 s later.
    mesh.paged?.radMetaPromise?.catch((e) => { layer.failed = e || new Error("splat header failed"); });
    scene.add(mesh);
    layers.push(layer);
    return layer;
  }
  // A paged scene is initialized before any chunk is in: it is resident once splats are in. It can draw (and the
  // move to it can start) once it has also been drawn twice unseen, at opacity 0: its first draw builds its splat
  // program (up to about 1.2 s on this laptop for the first chunked scene), and that stall then falls before the
  // glide, never inside it.
  const resident = (l) => l.initialized && !l.failed && (!l.def.paged || l.mesh.paged?.numSplats > 0);
  const canDraw = (l) => resident(l) && l.frames >= WARM_FRAMES;
  function dropLayer(l) {
    const i = layers.indexOf(l);
    if (i >= 0) layers.splice(i, 1);
    scene.remove(l.mesh);
    const paged = l.mesh.paged;
    try { l.mesh.dispose(); } catch {}
    // Spark's LoD worker can still hand a removed paged scene one more set of indices, which makes its small index
    // texture again; Spark drops the scene for good once it has not been drawn for 3 s, so dispose that then too.
    if (paged) setTimeout(() => { try { paged.dispose(); } catch {} }, SPARK_CLEANUP_MS + 1000);
  }

  let first;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
    const maxpx = new URLSearchParams(location.search).get("maxpx");
    if (maxpx !== null && Number.isFinite(Number(maxpx))) { maxPixels = Number(maxpx) > 0 ? Number(maxpx) : Infinity; adaptRes = false; }
    renderer.setClearColor(new THREE.Color("#0d1626"), 1);
    renderer.domElement.setAttribute("aria-hidden", "true");
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(sceneDef.camera.fov, 1, 0.05, 500);
    // ?lodsplats=N sets Spark's LoD splat target (LOD_SPLATS), for tuning only.
    const q = new URLSearchParams(location.search);
    const lodSplats = Number(q.get("lodsplats"));
    const pages = Number(q.get("pages")); // tuning only: Spark's paged-splat pages (65,536 splats each)
    const fetchers = Number(q.get("fetchers")); // tuning only: chunks fetched at once
    const phone = isPhone();
    spark = new SparkRenderer({
      renderer,
      timer: new THREE.Timer(), // Spark advances only a timer it is given
      lodSplatCount: lodTarget = Number.isInteger(lodSplats) && lodSplats >= 100000 ? lodSplats : phone ? LOD_SPLATS.phone : LOD_SPLATS.other,
      maxPagedSplats: (Number.isInteger(pages) && pages >= 8 ? pages : phone ? PAGES.phone : PAGES.other) * 65536,
      // No second, smaller LoD walk every 500 ms for raycasting: the page never raycasts the splats.
      lodRaycast: 0,
      blurAmount: 0, // Spark's own softening lowers a small splat's opacity; preBlurAmount (resize) does not
      ...(Number.isInteger(fetchers) && fetchers >= 1 ? { numLodFetchers: fetchers } : {}),
    });
    const amount = light ? 0 : q.get("sharpen"); // ?sharpen= is for tuning only
    sharpen = makeSharpen(renderer, amount === null ? {} : { amount: Number(amount) });
    addToSplats(spark);
    scene.add(spark);
    lying = makeLyingSnow();
    first = makeLayer(sceneDef, { first: true });

    // Falling snow fills a box in front of the viewpoint; never under prefers-reduced-motion. After a move the box
    // is in front of the new viewpoint (it travels with the camera during the glide).
    if (!reducedMotion) {
      fallingCentre = boxCentre(first.view.position, first.view.target.clone().sub(first.view.position));
      const box = new THREE.Box3().setFromCenterAndSize(fallingCentre, new THREE.Vector3(15, 6, 15));
      falling = makeFallingSnow({ box, count: isPhone() ? 1800 : 2500, tone: { mix: spark.uniforms.toneMix, add: spark.uniforms.toneAdd } });
      // Drawn from the start at opacity 0, so its program is built while the poster is up: built at the first
      // year with falling snow instead, it stalled one frame for 0.8 to 1.2 s on this laptop (inside a move).
      // A few thousand transparent flakes cost next to nothing.
      falling.object.visible = true;
      scene.add(falling.object);
    }
  } catch (e) {
    fail(e);
    return null;
  }
  function boxCentre(pos, dir) {
    const flat = new THREE.Vector3(dir.x, 0, dir.z);
    if (flat.lengthSq() < 1e-9) flat.set(0, 0, -1);
    flat.normalize();
    return new THREE.Vector3(pos.x + flat.x * 7, pos.y + 1.5, pos.z + flat.z * 7);
  }

  // Weather: eased from wherever the snow is to the new year's values (web/src/blend.js).
  const weather = createBlend({ ms: WEATHER_MS, keys: ["cover", "deep", "fall"] });
  let blendDrawn = false; // the current blend has drawn its first frame
  let heldWeather = null; // a year's snow waiting for its scene's move to start

  // The scene the camera belongs to (home) and the one asked for (want).
  let home = first;
  let want = sceneDef;
  let move = null; // { layer, ms, elapsed, from: {p, look, up, fov}, vel: {p, look, up, fov} per ms, lift, len }
  let moveEnd = null; // the camera at the end of the last move, for tests
  let moves = 0;
  let gain = 1; // how much of the drift and the finger's offset is applied (0 during a move, back to 1 after)
  let gainClock = DRIFT_BACK_MS;

  // View state: the look direction is home's direction turned by yaw/pitch.
  let baseYaw = 0;
  let basePitch = 0;
  // While the camera stands somewhere else than on home's view (a museum photo's spot, or where a finger stopped it on
  // the way from there): { view: {position, target, up}, lens(w, h) -> {fov, x, y}, goAt: when it travels on (Infinity:
  // told by travelHome), way: how far the middle of the path home lies off the straight line, loaded: drawn frames with
  // the detail for this view in }.
  let perch = null;
  const standing = () => perch?.view || home.view; // the view the camera rests on
  function setBase() {
    const { position, target } = standing();
    const d = target.clone().sub(position).normalize();
    baseYaw = Math.atan2(d.x, -d.z);
    basePitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
  }
  setBase();
  camera.up.copy(home.view.up);
  const user = { yaw: 0, pitch: 0 }; // where the finger wants the view
  const shown = { yaw: 0, pitch: 0 }; // where the view is (damped)
  let lastDrag = -Infinity;
  let driftClock = 0;
  let held = true; // at the poster's camera until release()
  // The drift as drawn. Under ?gate a test can change it (__wow.drift), and `paced: false` steps it by each frame's
  // own time as before, so web/scripts/measure-drift.mjs can compare both in one page load.
  const drift = { ...DRIFT, paced: true };

  // One-finger (or mouse) drag. A second finger is ignored, so pinch does nothing. No drag during a move between scenes;
  // on the way from a photo's spot a press stops the camera where it is, and the finger turns the view from there.
  const el = renderer.domElement;
  let active = null;
  el.addEventListener("pointerdown", (e) => {
    if (active !== null || held || (move && !move.travel)) return;
    if (move) stopTravel();
    if (perch) nearBack();
    active = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: user.yaw, pitch: user.pitch, dragged: false };
    el.setPointerCapture?.(e.pointerId);
    lastDrag = performance.now();
    container.dispatchEvent(new CustomEvent("scene-interact"));
  });
  // How far the finger may turn the view: LIMITS, and on the scene's own view never so far that an edge of a wide screen
  // passes what the scan shows whole (the scene's seenYaw).
  function yawLimits() {
    const seen = home.def.seenYaw;
    if (!seen || perch) return [-LIMITS.yaw, LIMITS.yaw];
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    return [
      Math.min(0, Math.max(-LIMITS.yaw, THREE.MathUtils.degToRad(seen[0]) - (baseYaw - half))),
      Math.max(0, Math.min(LIMITS.yaw, THREE.MathUtils.degToRad(seen[1]) - (baseYaw + half))),
    ];
  }
  el.addEventListener("pointermove", (e) => {
    if (!active || e.pointerId !== active.id) return;
    if (Math.hypot(e.clientX - active.x, e.clientY - active.y) > TAP_PX) active.dragged = true;
    const k = 2.2 / Math.max(el.clientWidth, el.clientHeight);
    const [left, right] = yawLimits();
    user.yaw = THREE.MathUtils.clamp(active.yaw - (e.clientX - active.x) * k, left, right);
    user.pitch = THREE.MathUtils.clamp(active.pitch + (e.clientY - active.y) * k, -LIMITS.pitch, LIMITS.pitch);
    lastDrag = performance.now();
  });
  const end = (e) => {
    if (!active || e.pointerId !== active.id) return;
    lastDrag = performance.now();
    if (perch) perch.goAt = lastDrag + (active.dragged ? RESUME_MS : AFTER_TAP_MS);
    active = null;
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("wheel", (e) => e.preventDefault(), { passive: false });

  // The vertical fov that frames a scene's poster on this screen.
  function fovFor(layer) {
    const poster = posterFor(layer.def);
    const pa = poster.width / poster.height;
    return coverFov(posterFov(layer.view.fov, pa), pa, camera.aspect);
  }
  // A phone turned on its side (or back): each scene takes the view of the new shape.
  let tall = isTall();
  function followShape() {
    if (isTall() === tall) return;
    tall = !tall;
    for (const l of layers) if (l.def.cameraTall) l.view = viewFor(l.def, { tuning: l.tuning });
    setBase();
    if (!move) placeFalling(standing().position, standing().target);
  }
  // Training draws every splat at least about half a pixel wide. On a sharper screen that pixel is smaller, so the tree
  // lights and lamps, splats smaller than a pixel, would lose most of their light. Each splat is therefore widened by
  // the same angle on every screen: 0.3 px² at a focal length of 700 px. Set by eye against a frame of the walk.
  function keepSmallLights(bufferHeight) {
    const focal = bufferHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    spark.preBlurAmount = 0.3 * Math.max(1, (focal / 700) ** 2);
  }
  // The projection: the vertical field of view, and for a museum photo that is cropped off its middle how far the middle
  // of the screen is off the optical axis (web/src/photo-view.js, lensFor).
  const shift = { x: 0, y: 0 };
  function setLens({ fov, x = 0, y = 0 }) {
    camera.fov = fov;
    shift.x = x;
    shift.y = y;
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    if (x || y) camera.setViewOffset(w, h, (x / 2) * w, (-y / 2) * h, w, h);
    else camera.clearViewOffset(); // updates the projection as well
    camera.updateProjectionMatrix();
    keepSmallLights(renderer.domElement.height);
  }
  let front = null; // what is nearer than front.from metres is left out; elapsed (ms) runs once it is on its way back
  function setNear(m) {
    if (spark.uniforms.nearCut) spark.uniforms.nearCut.value = m;
  }
  function nearBack() {
    if (front && front.elapsed === null) front.elapsed = 0;
  }
  function stepNear(ms) {
    if (!front || front.elapsed === null) return;
    front.elapsed += ms;
    const left = 1 - THREE.MathUtils.clamp((front.elapsed - NEAR_HOLD_MS) / NEAR_BACK_MS, 0, 1);
    setNear(front.from * left * left);
    if (left === 0) front = null;
  }
  const lensNow = () => (perch ? perch.lens(container.clientWidth || 1, container.clientHeight || 1) : { fov: fovFor(home) });
  const startPixels = (w, h) => (adaptRes ? w * h * (isPhone() ? START_RATIO.phone : START_RATIO.other) ** 2 : Infinity);
  function resize() {
    followShape();
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setPixelRatio(pixelRatioFor(w, h, { budget: Math.min(maxPixels, resPixels ?? startPixels(w, h)) }));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    setLens(move ? { fov: camera.fov, ...shift } : lensNow());
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function applyWeather(w) {
    lying.cover.value = w.cover;
    lying.deep.value = w.deep;
    if (falling) {
      falling.opacity.value = w.fall;
      // Hidden while it has no opacity (after its first frames, which build its program).
      falling.object.visible = w.fall > 0 || fallWarm > 0;
    }
    for (const l of layers) l.mesh.updateVersion();
  }
  function setWeatherNow(to) {
    if (reducedMotion) {
      applyWeather(weather.set(to, { instant: true }));
      performance.mark("snow-blend-end");
      return;
    }
    weather.set(to);
    blendDrawn = false;
  }

  const look = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  // Where the camera is and how it moves (per ms), wherever it is: on a move, from the path; else at rest.
  function poseNow() {
    camera.getWorldDirection(fwd);
    if (!move) {
      const len = home.view.position.distanceTo(home.view.target);
      return { p: camera.position.clone(), look: camera.position.clone().addScaledVector(fwd, len), up: camera.up.clone(), fov: camera.fov, shift: { ...shift }, vel: null };
    }
    if (move.travel) return { ...travelPose(move, Math.min(1, move.elapsed / move.ms)), vel: null };
    const s = Math.min(1, move.elapsed / move.ms);
    return { ...movePose(move, s), vel: moveVel(move, s) };
  }
  function moveTo(layer) {
    const to = layer.view;
    const from = poseNow();
    const fromDir = from.look.clone().sub(from.p).normalize();
    const ms = reducedMotion ? 0 : moveMs(from.p, fromDir, to);
    const flat = Math.hypot(to.position.x - from.p.x, to.position.z - from.p.z);
    const zero = new THREE.Vector3();
    perch = null;
    move = {
      layer, ms, elapsed: 0,
      from: { p: from.p, look: from.look, up: from.up, fov: from.fov, shift: from.shift },
      vel: from.vel || { p: zero.clone(), look: zero.clone(), up: zero.clone(), fov: 0 },
      lift: Math.min(LIFT.maxM, LIFT.perM * flat),
    };
    home = layer;
    moves += 1;
    performance.mark("scene-move-start");
    user.yaw = user.pitch = shown.yaw = shown.pitch = 0; // the offset is in the starting pose; it fades back in after
    active = null;
    driftClock = 0;
    gain = 0;
    gainClock = 0;
    if (heldWeather) { setWeatherNow(heldWeather); heldWeather = null; }
    onMove?.(layer.def);
    if (ms === 0) finishMove(); // reduced motion: a cut of the camera, then the short cross-fade
  }

  // The camera at a point, turned as the quaternion says, seen through a lens; it stays until travelHome or a new year.
  function perchAt(p, q, lens, way) {
    move = null;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const target = p.clone().addScaledVector(dir, home.view.position.distanceTo(home.view.target));
    perch = { view: { position: p, target, up: new THREE.Vector3(0, 1, 0).applyQuaternion(q) }, lens, way, goAt: Infinity, loaded: 0 };
    settle();
  }
  // Puts the camera on the view it rests on, with no offset from a finger and no drift.
  function settle() {
    const v = standing();
    user.yaw = user.pitch = shown.yaw = shown.pitch = 0;
    active = null;
    driftClock = 0;
    gain = 0;
    gainClock = 0;
    setBase();
    camera.position.copy(v.position);
    camera.up.copy(v.up);
    camera.lookAt(v.target);
    setLens(lensNow());
    placeFalling(v.position, v.target);
  }
  function stopTravel() {
    const lens = { fov: camera.fov, ...shift };
    const left = 1 - smoother(Math.min(1, move.elapsed / move.ms));
    perchAt(camera.position.clone(), camera.quaternion.clone(), () => lens, move.way.clone().multiplyScalar(left * left)); // the rest of the same curve
    performance.mark("photo-travel-stopped");
  }
  function travelNow() {
    const from = poseNow();
    const to = home.view;
    const q0 = camera.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(to.position, to.target, to.up));
    const turn = q0.angleTo(q1);
    const flat = Math.hypot(to.position.x - from.p.x, to.position.z - from.p.z);
    const more = Math.max((turn - TRAVEL.freeTurn) / (Math.PI - TRAVEL.freeTurn), (flat - TRAVEL.freeM) / (TRAVEL.farM - TRAVEL.freeM));
    const ms = TRAVEL.ms + TRAVEL.longerMs * THREE.MathUtils.clamp(more, 0, 1);
    move = { layer: home, travel: true, ms, elapsed: 0, from, q0, q1, way: perch.way, lift: Math.min(TRAVEL.liftMaxM, TRAVEL.liftPerM * flat) };
    perch = null;
    user.yaw = user.pitch = shown.yaw = shown.pitch = 0; // the finger's offset is in the starting pose
    driftClock = 0;
    gain = 0;
    gainClock = 0;
    nearBack();
    performance.mark("photo-travel-start");
  }
  function travelPose(m, s) {
    const to = m.layer.view;
    const k = smoother(s);
    const p = m.from.p.clone().lerp(to.position, k).addScaledVector(m.way, 4 * k * (1 - k));
    p.y += m.lift * Math.sin(Math.PI * k);
    p.y = Math.max(p.y, Math.min(FLOOR_M, m.from.p.y + (FLOOR_M - m.from.p.y) * smooth(Math.min(1, k * 5))));
    const q = m.q0.clone().slerp(m.q1, k);
    // The field of view changes evenly to the eye when its tangent changes by an even factor.
    const tan = (deg) => Math.tan(THREE.MathUtils.degToRad(deg) / 2);
    const [t0, t1] = [tan(m.from.fov), tan(fovFor(m.layer))];
    return {
      p, up: new THREE.Vector3(0, 1, 0).applyQuaternion(q),
      look: new THREE.Vector3(0, 0, -1).applyQuaternion(q).multiplyScalar(to.position.distanceTo(to.target)).add(p),
      fov: THREE.MathUtils.radToDeg(2 * Math.atan(t0 * (t1 / t0) ** k)),
      shift: { x: m.from.shift.x * (1 - k), y: m.from.shift.y * (1 - k) },
    };
  }

  // The colours of the year on screen (web/src/year-tone.js).
  const tone = toneEase();
  const NIGHT = [0x0d / 255, 0x16 / 255, 0x26 / 255]; // the colour behind the splats
  const clear = new THREE.Color();
  function applyTone() {
    const m = tone.now;
    const u = spark.uniforms;
    if (!u.toneMix) return;
    u.toneMix.value.set(m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]);
    u.toneAdd.value.set(m[3], m[7], m[11]);
    const n = [0, 4, 8].map((r) => THREE.MathUtils.clamp(m[r] * NIGHT[0] + m[r + 1] * NIGHT[1] + m[r + 2] * NIGHT[2] + m[r + 3], 0, 1));
    renderer.setClearColor(clear.setRGB(...n, THREE.SRGBColorSpace), 1);
  }

  // True once Spark has chosen the splats for the view the camera has now, and fetched and uploaded all of them.
  function detailIn() {
    if (!home.def.paged) return true;
    const l = spark.lastLod;
    return !!l && l === spark.currentLod && !spark.lodDirty && l.pos.distanceTo(camera.position) < 0.01 && Math.abs(l.quat.dot(camera.quaternion)) > 0.99999
      && !!spark.pager && !spark.pager.isFetching() && !spark.pager.hasQueued();
  }
  function movePose(m, s) {
    const to = m.layer.view;
    const p = hermite(new THREE.Vector3(), m.from.p, m.vel.p, to.position, s, m.ms);
    p.y += m.lift * Math.sin(Math.PI * s);
    return {
      p,
      look: hermite(new THREE.Vector3(), m.from.look, m.vel.look, to.target, s, m.ms),
      up: hermite(new THREE.Vector3(), m.from.up, m.vel.up, to.up, s, m.ms).normalize(),
      fov: hermite1(m.from.fov, m.vel.fov, fovFor(m.layer), s, m.ms),
      shift: { x: m.from.shift.x * (1 - smooth(s)), y: m.from.shift.y * (1 - smooth(s)) },
    };
  }
  function moveVel(m, s) {
    const to = m.layer.view;
    const p = hermite(new THREE.Vector3(), m.from.p, m.vel.p, to.position, s, m.ms, true).divideScalar(m.ms);
    p.y += (m.lift * Math.PI * Math.cos(Math.PI * s)) / m.ms;
    return {
      p,
      look: hermite(new THREE.Vector3(), m.from.look, m.vel.look, to.target, s, m.ms, true).divideScalar(m.ms),
      up: hermite(new THREE.Vector3(), m.from.up, m.vel.up, to.up, s, m.ms, true).divideScalar(m.ms),
      fov: hermite1(m.from.fov, m.vel.fov, fovFor(m.layer), s, m.ms, true) / m.ms,
    };
  }
  function placeFalling(pos, lookAt) {
    if (!falling) return;
    falling.object.position.copy(boxCentre(pos, tmp.copy(lookAt).sub(pos))).sub(fallingCentre);
  }
  // At the end the camera sits exactly on the scene's camera, so the photo in Sources lines up with it.
  function finishMove() {
    const v = move.layer.view;
    camera.position.copy(v.position);
    camera.up.copy(v.up);
    camera.lookAt(v.target);
    setLens({ fov: fovFor(move.layer) });
    placeFalling(v.position, v.target);
    moveEnd = { id: move.layer.def.id, position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), fov: camera.fov };
    const { travel } = move;
    if (!travel) resCeiling = Infinity; // another scene costs another amount per pixel
    move = null;
    setBase();
    performance.mark(travel ? "photo-travel-end" : "scene-move-end");
  }

  // The scenes: the one asked for is loaded as soon as there is room (two at most), and the camera moves to it once
  // it can draw. Home fades in over the others; the others fade out once home is fully drawn, then are disposed.
  function stepLayers(stepMs) {
    const now = performance.now();
    for (const l of layers) if (!l.failed && l !== home && !resident(l) && now - l.born > LOAD_GIVE_UP_MS) l.failed = new Error(`not drawn after ${LOAD_GIVE_UP_MS / 1000} s`);
    for (const l of [...layers]) {
      if (!l.failed) continue;
      console.warn("scene unavailable", l.def.id, l.failed?.message || l.failed);
      if (l === home) continue; // the first scene: its own give-up handles it
      dropLayer(l);
      if (want.id === l.def.id) {
        want = home.def;
        if (heldWeather) { setWeatherNow(heldWeather); heldWeather = null; }
        onSceneFailed?.(l.def);
      }
    }
    let target = layers.find((l) => l.def.id === want.id);
    if (!target) {
      // Room for it: a scene that is neither home nor asked for and not on screen goes at once.
      for (const l of [...layers]) if (l !== home && l.opacity <= 0) dropLayer(l);
      if (layers.length < 2) target = makeLayer(want);
    }
    if (target && target !== home && canDraw(target)) moveTo(target);
    const loading = !!target && target !== home && !target.failed;
    const lodNow = loading ? Math.min(lodTarget, LOD_SPLATS_LOADING) : lodTarget;
    if (spark.lodSplatCount !== lodNow) spark.lodSplatCount = lodNow;
    const fadeMs = reducedMotion ? REDUCED_FADE_MS : Math.max(200, (move?.ms || MOVE.minMs) * FADE_SHARE);
    if (canDraw(home)) home.opacity = Math.min(1, home.opacity + stepMs / fadeMs);
    for (const l of [...layers]) {
      if (l === home || l === target) continue;
      if (home.opacity >= 1) l.opacity = Math.max(0, l.opacity - stepMs / fadeMs);
      if (l.opacity <= 0 && l !== target) dropLayer(l);
    }
    for (const l of layers) {
      const o = smooth(l.opacity);
      if (l.mesh.opacity !== o) l.mesh.opacity = o;
    }
  }

  // ?gate also lets a test read the snow, the scenes and the camera as drawn.
  if (gate) window.__wow = {
    renderer, scene, camera, spark,
    get splats() { return home.mesh; },
    weather: () => ({ now: weather.now, target: weather.target, moving: weather.moving }),
    layers: () => layers.map((l) => ({ id: l.def.id, opacity: l.opacity, drawn: l.mesh.opacity, canDraw: canDraw(l), home: l === home })),
    tone: () => ({ now: [...tone.now], moving: tone.moving, drawn: !!spark.uniforms.toneMix }),
    near: () => spark.uniforms.nearCut?.value,
    flakes: () => spark.uniforms.flakes?.value.toArray(),
    perch: () => perch && { position: perch.view.position.toArray(), goAt: perch.goAt, loaded: perch.loaded },
    move: () => ({ moving: !!move, travel: !!move?.travel, moves, id: home.def.id, want: want.id, s: move ? Math.min(1, move.elapsed / move.ms) : null, ms: move?.ms ?? null, end: moveEnd, step: lastStep }),
    view: (id) => { const l = layers.find((x) => x.def.id === id); return l ? { position: l.view.position.toArray(), target: l.view.target.toArray(), up: l.view.up.toArray(), fov: fovFor(l) } : null; },
    pose: () => ({ position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), fov: camera.fov }),
    memory: () => ({ ...renderer.info.memory }),
    resolution: () => ({ width: renderer.domElement.width, height: renderer.domElement.height, ratio: renderer.getPixelRatio(), adapt: adaptRes }),
    // Spark's paged splats: the pages it reserved, what its textures hold in bytes, and each scene's drawn splats.
    paging: () => {
      const p = spark.pager;
      const texBytes = (t) => { const i = t?.value?.image; if (!i?.depth || i.depth < 2) return 0; return i.width * i.height * i.depth * (t.value.format === THREE.RGIntegerFormat ? 8 : 16); };
      return {
        pages: p ? p.maxPages : null, used: p ? p.maxPages - p.pageFreelist.length : null, fetching: p ? p.fetchers.length : null,
        bytes: p ? [p.packedTexture, p.extTexture, ...p.shTextures].reduce((a, t) => a + texBytes(t), 0) : 0,
        sh: p ? p.shTextures.filter((t) => texBytes(t) > 0).length : 0,
        layers: layers.map((l) => ({ id: l.def.id, numSh: l.mesh.paged?.numSh ?? null, drawn: l.mesh.paged?.numSplats ?? l.mesh.numSplats ?? null })),
        active: spark.activeSplats ?? null,
      };
    },
    drift: (patch) => {
      const { clock, ...rest } = patch || {};
      if (Number.isFinite(clock)) driftClock = clock; // where on its cycle the drift is, in seconds
      return Object.assign(drift, rest);
    },
    falling: () => falling?.object || null,
  };

  let last = performance.now();
  let lastStep = 0; // the time the last drawn frame moved things on by (ms), for tests
  let readyFrames = -1;
  let firstSplats = false;
  const timer = setTimeout(() => fail(new Error("nothing drawn after " + START_TIMEOUT_MS / 1000 + " s")), timeoutMs);
  first.mesh.initialized.then(() => { if (!failed) readyFrames = 0; }).catch((e) => { clearTimeout(timer); fail(e); });
  first.mesh.paged?.radMetaPromise?.catch((e) => { clearTimeout(timer); fail(e); });

  let holdUntil = 0; // while the glass changes shape the scene keeps its last frame, so the move gets the whole frame budget
  const paceTimes = [];
  let paceSum = 0;
  let fallWarm = 3; // frames the falling snow is drawn unseen at the start
  // The drawing buffer's pixels follow the drift's frame time (RES), measured over its own window.
  let resMs = 0;
  let resFrames = 0;
  function adaptResolution(frameMs) {
    resMs += Math.min(250, frameMs);
    resFrames += 1;
    if (resMs < RES.settleMs) return;
    const mean = resMs / resFrames;
    resMs = resFrames = 0;
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    const px = w * h * renderer.getPixelRatio() ** 2;
    const floor = Math.min(RES.minPixels, px);
    const start = startPixels(w, h);
    const slowMs = px > start * 1.01 ? EXTRA.slowMs : RES.slowMs;
    const fastMs = px > start * 0.99 ? EXTRA.fastMs : RES.fastMs;
    const most = Math.min(w * h * pixelRatioFor(w, h, { budget: maxPixels }) ** 2, light ? start : Infinity); // what this screen can use
    let next = null;
    if (mean > slowMs && px > floor * 1.05) { resCeiling = px; next = Math.max(floor, px * RES.step); }
    else if (mean < fastMs && px < Math.min(most, resCeiling * RES.step) * 0.95) next = Math.min(most, resCeiling * RES.step, px / RES.step);
    if (next === null) return;
    resPixels = next;
    resize();
    if (gate) performance.mark(`scene-res-${Math.round(w * h * renderer.getPixelRatio() ** 2)}`);
  }
  function pace(frameMs) {
    const ms = Math.min(PACE_MAX_MS, frameMs);
    paceTimes.push(ms);
    paceSum += ms;
    if (paceTimes.length > PACE_FRAMES) paceSum -= paceTimes.shift();
    return paceSum / paceTimes.length;
  }
  renderer.setAnimationLoop((now) => {
    if (failed) return;
    if (ready && now < holdUntil) { last = now; return; }
    const frameMs = now - last; // since the last drawn frame (a hold sets `last` on every skipped frame)
    const stepMs = Math.min(MAX_STEP_MS, frameMs);
    const paced = pace(frameMs) / 1000;
    const pdt = drift.paced ? paced : Math.min(0.1, frameMs / 1000); // the drift's even step (PACE_FRAMES)
    lastStep = stepMs;
    last = now;
    if (ready) stepLayers(stepMs);
    if (ready && adaptRes && !held && !move && !perch && layers.length === 1) adaptResolution(frameMs);
    else resMs = resFrames = 0;

    if (perch && !active && now >= perch.goAt) travelNow();
    if (move) {
      move.elapsed += stepMs;
      if (move.elapsed >= move.ms) finishMove();
      else {
        const pose = (move.travel ? travelPose : movePose)(move, move.elapsed / move.ms);
        camera.position.copy(pose.p);
        camera.up.copy(pose.up);
        camera.lookAt(pose.look);
        setLens({ fov: pose.fov, ...pose.shift });
        placeFalling(pose.p, pose.look);
      }
    } else {
      if (!perch && gainClock < DRIFT_BACK_MS) { gainClock += stepMs; gain = smooth(Math.min(1, gainClock / DRIFT_BACK_MS)); }
      const idle = now - lastDrag > RESUME_MS && !active;
      if (!held && idle && !perch) {
        driftClock += pdt;
        // Ease the finger's offset back to the drift path while idle.
        user.yaw += (0 - user.yaw) * Math.min(1, pdt * 0.4);
        user.pitch += (0 - user.pitch) * Math.min(1, pdt * 0.4);
      }
      const phase = (driftClock / drift.period) * Math.PI * 2;
      const yaw = user.yaw + gain * drift.yaw * Math.sin(phase); // the finger turns the view at once, whatever the drift does
      const pitch = user.pitch + gain * drift.pitch * Math.sin(phase * 0.5);
      const a = 1 - Math.exp(-DAMPING * pdt);
      shown.yaw += (yaw - shown.yaw) * a;
      shown.pitch += (pitch - shown.pitch) * a;

      const y = baseYaw + shown.yaw;
      const p = basePitch + shown.pitch;
      const sway = gain * drift.sway * Math.sin(phase * 0.7);
      camera.position.copy(standing().position);
      camera.position.x += Math.cos(y) * sway;
      camera.position.z += Math.sin(y) * sway;
      look.set(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)).add(camera.position);
      camera.lookAt(look);
    }
    stepNear(stepMs);
    if (tone.step(stepMs)) applyTone();
    lying.eye.value.copy(camera.position);
    if (falling) falling.time.value += Math.min(0.1, paced); // the mean of the last frames, so an uneven frame does not make the snow jump

    if (weather.moving) {
      // The first drawn frame of a blend shows where the snow was; later frames move it on by their own time, in
      // full, so a slow frame never stretches the ease past its second (time under a hold is never counted).
      const w = weather.step(blendDrawn ? frameMs : 0);
      if (!blendDrawn) { blendDrawn = true; performance.mark("snow-blend-start"); }
      applyWeather(w);
      if (!weather.moving) performance.mark("snow-blend-end");
    }

    renderer.render(scene, camera);
    sharpen();
    if (perch) perch.loaded = detailIn() ? perch.loaded + 1 : 0;
    for (const l of layers) if (l.frames < WARM_FRAMES && resident(l)) l.frames += 1;
    if (falling && fallWarm > 0 && --fallWarm === 0 && !(weather.now.fall > 0)) falling.object.visible = false;
    if (readyFrames === 0 && !firstSplats) {
      if (!resident(first)) return;
      firstSplats = true;
      performance.mark("scene-first-splats");
    }
    if (readyFrames >= 0 && readyFrames < 3 && ++readyFrames === 3) {
      ready = true;
      clearTimeout(timer);
      onReady?.();
    }
  });

  return {
    renderer, scene, camera,
    get splats() { return home.mesh; },
    // Lets the camera drift and the finger turn it; until then it stays at the poster's camera.
    release() { held = false; },
    // Keeps the last frame for ms (the drift and the snow pause, then carry on from where they were).
    hold(ms) { holdUntil = performance.now() + ms; },
    // The scene to show: loaded beside the one on screen, then the camera glides to it while they cross-fade.
    // Asking for the scene on screen (or on its way) changes nothing.
    showScene(def) {
      if (!def || def.id === want.id) return;
      want = def;
      if (def.id === home.def.id && heldWeather) { setWeatherNow(heldWeather); heldWeather = null; }
    },
    // The camera where a museum photo was taken, at once: position, quaternion (x, y, z, w), lens(w, h) for the part of
    // the photo on a w x h screen. False when the scene cannot do it now.
    // way: see TRAVEL. near: nothing of the scan nearer than that
    // (metres) but the ground is drawn while the camera stands there.
    standAt({ position, quaternion, lens, way = [0, 0, 0], near = 0 }) {
      if (failed || !ready || held || reducedMotion || layers.length !== 1 || (move && !move.travel)) return false;
      perchAt(new THREE.Vector3(...position), new THREE.Quaternion(...quaternion).normalize(), lens, new THREE.Vector3(...way));
      front = near > 0 ? { from: near, elapsed: null } : null;
      setNear(near);
      performance.mark("photo-stand");
      return true;
    },
    alignView() { if (perch) setLens(lensNow()); },
    // The view the camera stands at is drawn with all its detail (three frames, so the last splats are on screen).
    get viewLoaded() { return !perch || perch.loaded >= 3; },
    // From there to the scene's own view, ms from now; later when a finger has the view.
    travelHome(ms) { if (perch && perch.goAt === Infinity) perch.goAt = performance.now() + ms; },
    // To the scene's own view at once (behind a picture that covers the screen).
    goHome() {
      if (!perch && !move?.travel) return;
      perch = move = null;
      front = null;
      setNear(0);
      settle();
    },
    // The colours of the year on screen (a matrix of year-tone.js, null for the scan's own), over ms.
    setTone(matrix, ms = 0) {
      tone.set(matrix, reducedMotion ? 0 : ms);
      applyTone();
    },
    // The id of the scene the camera is on, and whether another one is on its way.
    get sceneId() { return home.def.id; },
    get pending() { return want.id !== home.def.id; },
    // { cover, deep, falling } from weatherFor() in snow.js.
    // Under reduced motion the new snow is drawn at once; otherwise it eases from wherever it is. While another
    // scene is on its way, the snow waits for its move and eases with it.
    setWeather({ cover = 0, deep = 0, falling: isFalling = false, light = false } = {}) {
      const to = { cover, deep, fall: isFalling && falling ? (light ? LIGHT_FALL : 1) : 0 };
      if (want.id !== home.def.id) { heldWeather = to; return; }
      heldWeather = null;
      setWeatherNow(to);
    },
  };
}
