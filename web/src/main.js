// One page, one box. State A ("ask"): the scene drifts behind one centred frosted-glass card with the question
// and the year field. State B ("answer"): the card eases into a slim glass bar at the bottom with the year as the
// way back (data-wow-back), Share, Sources, the answer and the fact line, nothing else: the station, the rule and
// the scene's museum photo are in Sources.
import { lang, t } from "./i18n.js";
import { loadFmi, factFor, parseYear } from "./facts.js";
import { hasWebGL2 } from "./webgl.js";
import { createPosterSnow } from "./poster-snow.js";
import { flatTone } from "./year-tone.js";
import { DEFAULT_SCENE, STANDIN, TODAY } from "./scenes.js";
import { weatherFor } from "./snow.js";
import { logYear } from "./log.js";
import { loadCaptions, captionFor } from "./captions.js";
import { noteFor } from "./year-note.js";
import { loadEras, eraFor, sceneFromEra, eraLabel, photoCredit, photoRecord, photoImage, photoDateLine } from "./eras.js";

// The scene on screen (web/src/scenes.js, or an era scene from data/eras.json): the era of the year in the address at
// load, then the era of each year shown, once the camera starts its move there. While it is the stand-in, the page
// says so on screen. WANTED is the scene of the year shown (it becomes SCENE when its move starts).
let SCENE = DEFAULT_SCENE;
let WANTED = DEFAULT_SCENE;

const MORPH_MS = 420; // card <-> bar and the poster's fade; between 300 and 500 ms, none under prefers-reduced-motion

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// The year the address asks for: ?y=, cleaned as the box cleans it, else a year's own page (/1987); null for neither.
const YEAR_PATH = /^\/([0-9]{4})$/;
const addressYear = params.has("y") ? (params.get("y") || "").replace(/[^0-9]/g, "").slice(0, 4) : YEAR_PATH.exec(location.pathname)?.[1] ?? null;
const gate = params.has("gate");
const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");

// A link straight to a year (/1987 or /?y=1987): web/public/year-link.js has kept the glass out of the first paint
// and asked for the weather file and the sentences already. The glass appears once, in its final form, when the
// answer is ready (or the card with a message when it cannot be). This block comes first and uses nothing
// defined later, so the give-up below still runs if anything after it fails.
const CAPTION_WAIT_MS = 400; // the longest the fact line waits for the sentence once the weather file is in
const yearLink = window.yearLink?.year ? window.yearLink : null;
const linkState = { settling: false, gaveUp: false };
let glassShown;
const glassOnScreen = new Promise((resolve) => { glassShown = resolve; });
function showGlass() {
  if (document.documentElement.dataset.yearLink === "wait") document.documentElement.dataset.yearLink = "shown";
  glassShown();
}
if (yearLink) {
  setTimeout(() => {
    if (linkState.settling) return; // the answer is in and appears within CAPTION_WAIT_MS
    linkState.gaveUp = true;
    $("year").value = yearLink.year;
    $("message").textContent = t.dataUnavailable;
    $("message").hidden = false;
    showGlass();
  }, Math.max(0, yearLink.giveUpMs - performance.now()));
  yearLink.main = true;
}

document.documentElement.lang = lang;
document.title = t.question;
$("question").textContent = t.question;
$("year-label").textContent = t.label;
$("show").setAttribute("aria-label", t.show);
$("show").title = t.show;
$("year").placeholder = t.placeholder;
$("hint").textContent = t.hint;
$("sources-title").textContent = t.sources;
$("share").textContent = t.share;
const standinEl = $("standin");
// The label on the scene: the stand-in warning, for an era scene which photo it was rebuilt from, and for today's
// scene that it is the site's own scan of the square, with its date.
function showSceneLabel() {
  const era = !!SCENE.era && !SCENE.standin;
  const today = !!SCENE.today;
  standinEl.textContent = era ? eraLabel(SCENE.photo.photographers, t) : today ? t.todayLabel(SCENE.credit.date) : t.standin;
  standinEl.classList.toggle("era", era || today);
  standinEl.hidden = !SCENE.standin && !era && !today;
}
showSceneLabel();

// Scene. The poster (a picture of the same view) is already on screen from the first paint; the 3D scene
// draws under it and, once it has drawn, starts at the poster's camera while the poster fades out.
// If the scene cannot start, the poster stays and one line says so; the facts and Sources work regardless.
const sceneEl = $("scene");
const poster = $("poster");
const posterPlace = poster?.parentElement;
const progress = $("progress");
const posterImg = poster?.querySelector("img");
posterImg?.decode?.().then(() => requestAnimationFrame(() => performance.mark("poster-painted"))).catch(() => {});
let scene = null;
let pendingWeather = null;

function endProgress() {
  progress.classList.add("done");
}
let tookOver = false; // the 3D scene has replaced the poster
let posterGoneAt = Infinity; // the poster over the 3D scene has faded out by then
let sceneSettled; // the 3D scene is on screen, or never will be: a museum photo may go
const sceneReady = new Promise((resolve) => { sceneSettled = resolve; });
function takeOver() {
  scene.release();
  tookOver = true;
  posterGoneAt = performance.now() + MORPH_MS + 120;
  sceneSettled();
  if (WANTED.id !== SCENE.id) askScene(WANTED); // a year of another era was shown before the scene had drawn
  performance.mark("scene-takeover");
  performance.mark("scene-settled"); // the scene has drawn and taken over from the poster
  endProgress();
  $("hint").hidden = false;
  if (!poster) return;
  poster.removeAttribute("data-wow-loading");
  if (reducedMotion?.matches) { poster.remove(); return; }
  poster.classList.add("gone");
  setTimeout(() => poster.remove(), MORPH_MS + 120);
}
// The colours of the year on screen (web/src/year-tone.js), null for the scan's own. The 3D scene draws them itself; the
// flat picture takes them while it is still on screen, and with its snow when it stays for good.
let yearTone = null;
const flat = flatTone();
function drawTone(ms) {
  scene?.setTone(yearTone, ms);
  if (sceneGone) flat.set(sceneEl, yearTone, ms);
  else if (!tookOver && poster) flat.set(poster, yearTone, ms);
}
let posterSnow = null; // the flat picture's snow, only when the scene is not available
let sceneGone = false; // the scene gave up: the poster stays for good, and a late 3D chunk is ignored
function sceneUnavailable(e) {
  if (sceneGone) return;
  sceneGone = true;
  sceneSettled();
  console.warn("scene unavailable", e?.message || e);
  scene = null;
  if (poster && !poster.isConnected) { // the 3D scene had already replaced it
    poster.classList.remove("gone");
    posterPlace.append(poster);
  }
  drawTone(0); // the flat picture takes over
  endProgress();
  poster?.removeAttribute("data-wow-loading");
  sceneWait += 1;
  const note = $("scene-note");
  delete note.dataset.wait;
  note.textContent = t.sceneUnavailable;
  note.hidden = false;
  // The poster stays: the year's lying snow is drawn over it in 2D, by the 3D layer's rule.
  if (posterImg) {
    posterSnow = createPosterSnow({ container: sceneEl, img: posterImg, sceneDef: SCENE, reducedMotion: !!reducedMotion?.matches });
    if (pendingWeather) posterSnow.setWeather(pendingWeather);
    // Settled once the snow map is in (or could not be): the fallback fetches nothing after this.
    posterSnow.ready.then(() => performance.mark("scene-settled"));
  } else performance.mark("scene-settled");
}
// A phone can take the graphics away while the page is in the background, or when its memory runs short. The square then
// shows as its still picture, with the year's snow and colours, and the page loads once more (when the visitor is back, if
// it happened in the background), with a lighter 3D view. The time in history.state keeps it from loading again and again.
const AGAIN_MS = 60000;
sceneEl.addEventListener("webglcontextlost", (e) => {
  if (sceneGone) return;
  e.target.style.display = "none";
  poster?.classList.remove("gone");
  sceneUnavailable(new Error("the browser dropped the WebGL context"));
  if (Date.now() - (history.state?.again || 0) < AGAIN_MS) return;
  const again = () => {
    if (document.hidden) return;
    history.replaceState({ again: Date.now() }, "", location.href);
    location.reload();
  };
  document.addEventListener("visibilitychange", again);
  again();
}, true);
// A page that is left or loaded again gives its graphics memory back at once: Safari can hold on to it for a while, and
// the next page then finds too little.
window.addEventListener("pagehide", (e) => {
  if (e.persisted || sceneGone) return;
  sceneGone = true;
  sceneEl.querySelector("canvas")?.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
});
// The 3D code (three.js, Spark, the scene and its snow) is its own chunk, fetched here, after this small script
// has run: the facts, the answer, the sentence, Share and the year log never wait for it. The 20 s give-up counts
// from this moment, as it did when the 3D code was part of this script.
const START_TIMEOUT_MS = 20000;
function startScene() {
  if (!hasWebGL2()) { sceneUnavailable(new Error("no WebGL2")); return; }
  const started = performance.now();
  const giveUp = setTimeout(() => sceneUnavailable(new Error("3D code not loaded after 20 s")), START_TIMEOUT_MS);
  (sceneCode || import("./scene.js"))
    .then(({ createScene }) => {
      clearTimeout(giveUp);
      if (sceneGone) return;
      performance.mark("scene-code-in");
      scene = createScene({
        container: sceneEl,
        sceneDef: SCENE,
        lod: params.get("lod") !== "0",
        gate,
        reducedMotion: !!reducedMotion?.matches,
        light: !!history.state?.again,
        timeoutMs: Math.max(0, START_TIMEOUT_MS - (performance.now() - started)),
        onReady: () => takeOver(),
        onError: sceneUnavailable,
        onMove: sceneMoved,
        onSceneFailed: () => { WANTED = SCENE; endSceneWait(); },
        onProgress: (f) => { progress.style.transform = `scaleX(${Math.max(0.02, Math.min(1, f)).toFixed(3)})`; },
      });
      if (scene && pendingWeather) scene.setWeather(pendingWeather);
      scene?.setTone(yearTone);
    })
    .catch((e) => { clearTimeout(giveUp); sceneUnavailable(e); });
}
// Era scenes: data/eras.json is asked for at once (on a year link /year-link.js has asked already). For the year in
// the address, the row that serves it replaces the default scene and its poster before the 3D code starts; the
// scene waits for the file at most ERAS_WAIT_MS. No year, no file, a broken file or no row: the default scene.
const ERAS_WAIT_MS = 1500;
let eraRows = null; // the rows of data/eras.json once in ([] when there is none)
const erasReady = loadEras(yearLink?.eras).then((rows) => { eraRows = rows; return rows; });

// A year of another era (or of none, after an era): its scene loads beside the one on screen and the camera glides
// to it once it can draw (web/src/scene.js). The label and the photo in Sources change when the move starts. The
// screen says nothing about loading unless the scene takes longer than SCENE_WAIT_MS to start its move.
const SCENE_WAIT_MS = 1500;
let sceneWait = 0; // counts asks: a check from an earlier ask stops itself
function sceneFor(year) {
  if (!eraRows) return null;
  const row = eraFor(eraRows, year);
  return row ? sceneFromEra(row, TODAY) : DEFAULT_SCENE;
}
function askScene(def) {
  WANTED = def;
  if (!scene || sceneGone || !tookOver) return; // asked again at the take-over
  scene.showScene(def);
  performance.mark("scene-asked");
  endSceneWait();
  if (!scene.pending) return;
  // Checked on every animation frame rather than by a timer: while the new scene builds its splat program the page
  // can be busy for a second or more, and a timer due in that time could lose to the frame that starts the move.
  const asked = performance.now();
  const mine = ++sceneWait;
  const check = () => {
    if (mine !== sceneWait || !scene?.pending || sceneGone) return;
    if (performance.now() - asked < SCENE_WAIT_MS) { requestAnimationFrame(check); return; }
    const note = $("scene-note");
    note.textContent = t.sceneLoading;
    note.dataset.wait = "";
    note.hidden = false;
  };
  requestAnimationFrame(check);
}
function endSceneWait() {
  sceneWait += 1;
  const note = $("scene-note");
  if (note.dataset.wait !== undefined) { note.hidden = true; note.textContent = ""; delete note.dataset.wait; }
}
function sceneMoved(def) {
  endSceneWait();
  SCENE = def;
  showSceneLabel();
  fillSources();
  performance.mark("scene-shown-" + def.id);
}
// A year shown before the eras file was in: its era is asked for once the file arrives.
erasReady.then(() => {
  if (!shown) return;
  const def = sceneFor(shown.year);
  if (def && def.id !== WANTED.id) askScene(def);
});
function useEra(row) {
  SCENE = WANTED = sceneFromEra(row, TODAY);
  // Usually /year-link.js has put the era's poster in already, before the first paint; this covers the rest.
  const shape = (p) => [p.src, String(p.width), String(p.height)];
  const source = poster?.querySelector("source");
  if (source && source.getAttribute("srcset") !== SCENE.poster.tall.src) [source.srcset, source.width, source.height] = shape(SCENE.poster.tall);
  if (posterImg && posterImg.getAttribute("src") !== SCENE.poster.wide.src) [posterImg.src, posterImg.width, posterImg.height] = shape(SCENE.poster.wide);
  showSceneLabel();
  fillSources();
  performance.mark("era-scene");
}
const askedYear = parseYear(addressYear);
let sceneCode = null; // the 3D code, when it was asked for before the scene could start
// The scene's first piece is asked for beside the 3D code instead of after it, so the 3D view is on screen sooner. Spark
// asks for it with the same kind of request, so it is not fetched twice.
if (DEFAULT_SCENE.paged && hasWebGL2()) {
  const piece = Object.assign(document.createElement("link"), { rel: "preload", as: "fetch", crossOrigin: "anonymous", fetchPriority: "low", href: DEFAULT_SCENE.splat.replace(/\.rad$/, "-0.radc") });
  document.head.append(piece);
}
if (askedYear === null) startScene();
else {
  // The 3D code is asked for now, as on any visit; the scene itself waits for the era file and, on a link straight
  // to a year, for the bar to be on screen: starting the scene (its first frame compiles the splat shaders) holds
  // the main thread for 0.3 to 0.6 s on a laptop, and inside the bar's 400 ms wait it made the bar late.
  if (hasWebGL2()) { sceneCode = import("./scene.js"); sceneCode.catch(() => {}); }
  const eraPicked = Promise.race([erasReady, new Promise((r) => setTimeout(() => r([]), ERAS_WAIT_MS))])
    .then((rows) => {
      const row = eraFor(rows, askedYear);
      if (row) useEra(row);
    })
    .catch(() => {});
  Promise.all([eraPicked, yearLink ? glassOnScreen : null])
    .then(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))) // after the bar's frame is drawn
    .finally(startScene);
}
sceneEl.addEventListener("scene-interact", () => $("hint").classList.add("used"), { once: true });

// The stage follows the visual viewport, so the card stays fully visible above a phone's keyboard
// (dvh alone does not shrink for the keyboard on iOS Safari or on Android Chrome's default resizes-visual).
const page = document.querySelector(".page");
const stage = $("stage");
const glass = $("glass");
const vv = window.visualViewport;
// The museum photo of a year's decade, shown over the scene before the square (web/src/museum-photo.js). Its code, and
// on a link straight to a year the photo itself, is asked for once the first picture is in. Without it (the code did
// not arrive) the page goes straight to the square.
// The 3D view behind a photo whose place in today's scan is known: only when today's scan is what is on screen.
const photoView3d = {
  stand: (camera) => !!(scene && tookOver && !sceneGone && SCENE.today && WANTED.id === SCENE.id && !scene.pending && scene.standAt(camera)),
  align: () => scene?.alignView(),
  ready: () => !scene || (scene.viewLoaded && performance.now() > posterGoneAt),
  travel: (ms) => scene?.travelHome(ms),
  home: () => scene?.goHome(),
};
let yearPhoto = null; // the photo of the year on screen, once it has arrived, for Sources
const museumPhotos = Promise.resolve(posterImg?.decode?.()).catch(() => {}).then(() => import("./museum-photo-page.js")).then((m) => {
  const photos = m.museumPhotos({ page, sceneEl, t, reducedMotion: () => !!reducedMotion?.matches, sceneReady,
    scan: TODAY?.scan, view: photoView3d,
    onTone: (tone, ms) => { yearTone = tone; drawTone(ms); fillSources(); },
    onPhoto: (photo) => { yearPhoto = photo; fillSources(); } });
  if (askedYear !== null) photos.fetchEarly(askedYear);
  return photos;
}).catch(() => null);
if (vv) {
  const fit = () => {
    stage.style.height = `${vv.height}px`;
    stage.style.transform = vv.offsetTop ? `translateY(${vv.offsetTop}px)` : "";
  };
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  fit();
}
// The hint sits above the bar: keep --bar-h in step with the bar's height.
new ResizeObserver(() => {
  const h = stage.dataset.state === "answer" ? glass.offsetHeight : 0;
  document.documentElement.style.setProperty("--bar-h", `${h}px`);
}).observe(glass);

// Card <-> bar. One element changes place and shape; FLIP keeps the move on the compositor (transform only),
// and the new contents fade in from the start of the move, full by CONTENT_IN of it (the shape is nearly settled by then),
// so the glass is never an empty box. While it moves the glass keeps its tint but has no backdrop blur (style.css,
// .glass.moving): re-blurring the full-screen 3D canvas
// under a moving card at every step held back whole frames on a laptop GPU. The blur comes back
// when the move ends.
const ask = $("year-form");
const answer = $("answer");
const CONTENT_IN = 0.45;
let moves = 0;
function setState(next, { animate = true } = {}) {
  if (stage.dataset.state === next) return;
  const first = glass.getBoundingClientRect();
  stage.dataset.state = next;
  page.dataset.state = next;
  ask.hidden = next !== "ask";
  answer.hidden = next !== "answer";
  if (next === "ask") $("sources").open = false;
  document.documentElement.style.setProperty("--bar-h", `${next === "answer" ? glass.offsetHeight : 0}px`);
  if (!animate || reducedMotion?.matches || !glass.animate) return;
  scene?.hold(MORPH_MS + 60); // a 3D frame with snow can take most of a weak device's frame time: the move comes first
  const last = glass.getBoundingClientRect();
  const dx = first.left - last.left;
  const dy = first.top - last.top;
  const sx = first.width / last.width;
  const sy = first.height / last.height;
  const move = ++moves;
  glass.classList.add("moving");
  const anim = glass.animate(
    [{ transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transformOrigin: "0 0", transform: "none" }],
    { duration: MORPH_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  );
  const settled = () => { if (move === moves) glass.classList.remove("moving"); };
  anim.finished.then(settled, settled);
  (next === "ask" ? ask : answer).animate([{ opacity: 0 }, { opacity: 1 }], { duration: MORPH_MS * CONTENT_IN, easing: "ease-out" });
}
page.dataset.state = stage.dataset.state;

// Facts
const input = $("year");
const form = $("year-form");
let fmi = null;

function show(el, text) {
  el.textContent = text ?? "";
  el.hidden = !text;
}

function showFact(parts) {
  const el = $("fact");
  el.replaceChildren();
  parts.forEach((p, i) => {
    if (i) el.append(" · ");
    const span = document.createElement("span"); // a short part stays on one line; lines break between parts
    span.textContent = p;
    if (p.length > 24) span.className = "long"; // a long phrase may wrap inside itself
    el.append(span);
  });
  el.hidden = false;
}

// The year's sentence under the fact line, with its label in the same block. The element exists only while a
// sentence is shown, so a year without one (or an empty file) leaves nothing behind and reserves no space.
// It is placed before the card turns into the bar, so it is part of that move and nothing shifts later; a file
// that arrives after a year is already on screen waits for the next year shown.
let captions = null;
function showCaption(year) {
  $("caption")?.remove();
  const text = captionFor(captions, year, lang);
  if (!text) return;
  const p = document.createElement("p");
  p.className = "caption";
  p.id = "caption";
  const sentence = document.createElement("span");
  sentence.className = "caption-text";
  sentence.textContent = text;
  const label = document.createElement("span");
  label.className = "caption-label";
  label.textContent = t.captionLabel;
  p.append(sentence, " ", label);
  $("fact").after(p);
}

// The extra line of a year with a record or a streak. Like the sentence, it exists only while it is shown.
function showNote(year) {
  $("note")?.remove();
  const text = year === null ? null : noteFor(fmi, year, t);
  if (!text) return;
  const p = document.createElement("p");
  p.className = "note";
  p.id = "note";
  p.textContent = text;
  $("fact").after(p);
}

// Share. The address is the year's own page on this origin (/1987, which has its own preview picture and words),
// nothing else from the address bar. With a share sheet (navigator.share) the system shares it; a cancelled sheet is
// not an error and shows nothing. Without one, the address goes to the clipboard and a line over the bar says so,
// then goes; if the clipboard is refused too, the address itself is shown, selectable. No request of its own, no
// year-log event.
let shown = null; // { year, parts } of the year on screen
const shareStatus = $("share-status");
const shareLive = $("share-live");
let shareTimer = 0;
let shareEmptyTimer = 0;
// The visible line changes its words only while it is hidden, so its box never moves on screen: it fades out
// first, and the words go once it is gone.
function clearShareStatus() {
  clearTimeout(shareTimer);
  shareStatus.classList.remove("shown");
  page.classList.remove("sharing");
  shareLive.textContent = "";
  clearTimeout(shareEmptyTimer);
  shareEmptyTimer = setTimeout(emptyShareStatus, 300);
}
// Empties the line once it is hidden. On a busy device the fade can still be on screen when the timer fires, and
// emptying it then moves its top-left corner (it is anchored at the bottom right): wait until it is hidden.
function emptyShareStatus() {
  if (shareStatus.classList.contains("shown")) return; // shown again meanwhile: it has its new words
  if (getComputedStyle(shareStatus).visibility !== "hidden") { shareEmptyTimer = setTimeout(emptyShareStatus, 100); return; }
  shareStatus.textContent = "";
  shareStatus.classList.remove("address");
}
function showShareStatus(text, { address = false } = {}) {
  clearTimeout(shareTimer);
  clearTimeout(shareEmptyTimer);
  shareStatus.textContent = text;
  shareStatus.classList.toggle("address", address);
  shareStatus.setAttribute("aria-hidden", address ? "false" : "true"); // the address stays reachable, to copy by hand
  shareStatus.classList.add("shown");
  shareLive.textContent = text;
  page.classList.add("sharing"); // the drag hint steps aside while the line is up
  if (!address) shareTimer = setTimeout(clearShareStatus, 2600);
}
function shareUrl(year) {
  return `${location.origin}/${year}`;
}
async function share() {
  if (!shown) return;
  const url = shareUrl(shown.year);
  const text = t.shareText(shown.year, shown.parts[1], shown.verdict);
  clearShareStatus();
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text, url });
      return;
    } catch (e) {
      if (e?.name === "AbortError") return; // the visitor closed the sheet
      // Any other refusal: fall through to the clipboard.
    }
  }
  try {
    if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(url);
    showShareStatus(t.copied);
  } catch {
    showShareStatus(url, { address: true });
  }
}
$("share").addEventListener("click", share);

// Shows the year if it can; returns true when it did (and the page moved to state B).
function render(year, { updateUrl, animate = true }) {
  if (!fmi) return false;
  if (year === null) {
    show($("message"), input.value.trim() ? t.notAYear(fmi.from, fmi.to) : "");
    return false;
  }
  const result = factFor(fmi, year, t);
  if (!result.ok) {
    show($("message"), result.message);
    show($("verdict"), "");
    show($("fact"), "");
    $("caption")?.remove();
    showNote(null);
    return false;
  }
  show($("message"), "");
  // The answer first; no measurement gives no answer word, and the fact line's own words stand alone.
  show($("verdict"), result.answer);
  $("verdict").dataset.verdict = result.verdict || "none";
  showFact(result.parts);
  showCaption(year);
  showNote(year);
  shown = { year, parts: result.parts, verdict: result.verdict };
  clearShareStatus();
  $("back-year").textContent = String(year);
  $("back").setAttribute("aria-label", t.change(year));
  if (updateUrl) {
    const url = new URL(location.href);
    // The year's own page, so an address copied from the bar shows that year's preview; any other parameter stays.
    url.pathname = `/${year}`;
    url.searchParams.delete("y");
    history.replaceState(history.state, "", url);
  }
  // A phone browser's own share menu sends the canonical address: keep it on the year on screen.
  const canonical = $("canonical");
  if (canonical) canonical.href = new URL(`/${year}`, canonical.href).href;
  document.title = t.yearTitle(year); // a search engine reads the title after the script has run
  setState("answer", { animate });
  yearPhoto = null;
  fillSources();
  const shownAt = performance.now();
  museumPhotos.then((photos) => photos?.show(year, shownAt, result.verdict));
  // The year's scene first, so its snow eases in with the camera's move to it (a year of the same era: no move).
  const def = sceneFor(year);
  if (def && def.id !== WANTED.id) askScene(def);
  // The snow follows the record: lying snow from the depth, falling snow only when the day supports it.
  pendingWeather = weatherFor(result.row);
  scene?.setWeather(pendingWeather);
  posterSnow?.setWeather(pendingWeather);
  logYear(year);
  return true;
}

input.addEventListener("input", () => {
  const digits = input.value.replace(/[^0-9]/g, "").slice(0, 4);
  if (digits !== input.value) input.value = digits;
  if (digits.length === 4) {
    // Four valid digits show the year at once; closing the keyboard lets the scene show.
    if (render(parseYear(digits), { updateUrl: true })) input.blur();
  } else show($("message"), "");
});
form.addEventListener("submit", (e) => {
  e.preventDefault();
  // The arrow is never disabled: with the field empty it puts the caret in the field (and opens a phone's keyboard).
  if (!input.value.trim()) { input.focus({ preventScroll: true }); return; }
  if (render(parseYear(input.value), { updateUrl: true })) input.blur();
});

// The way back: the year on the bar brings the card back to change it.
$("back").addEventListener("click", () => {
  clearShareStatus();
  museumPhotos.then((photos) => photos?.skip());
  setState("ask");
  input.focus({ preventScroll: true });
  input.select();
});

// The scene's museum photo in Sources: the picture (when the row has the site's own copy), its credit linked to
// the record on Finna, and its date as the record gives it with the years the scene is used for. The picture's box
// is reserved from its width and height, and the file is asked for only when Sources is opened (loadPhoto).
function photoItem(scene, date = photoDateLine(scene, t)) {
  const li = document.createElement("li");
  li.className = "photo";
  li.dataset.photo = "";
  const img = photoImage(scene.photo);
  if (img) {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "photo-open";
    open.setAttribute("aria-label", t.photoOpen);
    open.title = t.photoOpen;
    const pic = document.createElement("img");
    pic.alt = scene.photo.title || "";
    pic.width = img.width;
    pic.height = img.height;
    pic.decoding = "async";
    pic.dataset.src = img.url; // becomes src when Sources opens
    open.style.aspectRatio = `${img.width} / ${img.height}`;
    open.append(pic);
    open.addEventListener("click", () => viewPhoto(img, pic.alt));
    li.append(open);
  }
  const credit = document.createElement("span");
  credit.className = "photo-credit";
  const record = photoRecord(scene.photo);
  if (record) {
    const a = document.createElement("a");
    a.href = record;
    a.rel = "noopener";
    a.textContent = photoCredit(scene.photo, t);
    credit.append(a);
  } else credit.append(photoCredit(scene.photo, t));
  li.append(credit);
  if (date) {
    const d = document.createElement("span");
    d.className = "photo-date";
    d.textContent = date;
    li.append(d);
  }
  if ($("sources").open) loadPhoto();
  return li;
}
function loadPhoto() {
  for (const pic of document.querySelectorAll("#sources-list img[data-src]")) {
    pic.src = pic.dataset.src;
    delete pic.dataset.src;
  }
}
$("sources").addEventListener("toggle", () => { if ($("sources").open) loadPhoto(); });

// The photo larger, in a dialog over the page; a tap anywhere on it, the button or Escape closes it.
const photoView = $("photo-view");
function viewPhoto(img, alt) {
  if (!photoView?.showModal) return;
  const big = document.createElement("img");
  big.src = img.url;
  big.alt = alt;
  big.width = img.width;
  big.height = img.height;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "photo-close";
  close.textContent = t.photoClose;
  photoView.replaceChildren(big, close);
  photoView.showModal();
  close.focus({ preventScroll: true });
}
photoView?.addEventListener("click", () => photoView.close());
photoView?.addEventListener("close", () => photoView.replaceChildren());

function fillSources() {
  const list = $("sources-list");
  list.replaceChildren();
  const add = (text, href, licence) => {
    const li = document.createElement("li");
    if (href) {
      const a = document.createElement("a");
      a.href = href;
      a.rel = "noopener";
      a.textContent = text;
      li.append(a);
    } else li.append(text);
    if (licence) li.append(` (${t.licence}: ${licence})`);
    list.append(li);
  };
  // First where the numbers on the card come from (the station), then the rule in short and in full.
  const src = fmi?.data?.source;
  add(t.srcNumbers(t.source) + (src?.stored_query ? `, ${src.stored_query}` : ""), "https://en.ilmatieteenlaitos.fi/open-data", src?.licence);
  add(t.rule);
  add(t.srcRule);
  // Then the museum photo shown before the square, to look at again.
  if (yearPhoto) list.append(photoItem(yearPhoto, t.museumPhotoSource(yearPhoto.date, yearPhoto.year)));
  add(t.srcNote);
  add(t.srcSnow);
  if (captions && Object.keys(captions).length) add(t.srcCaptions);
  if (SCENE.era && !SCENE.standin) list.append(photoItem(SCENE));
  const standinCredit = SCENE.credit || STANDIN.credit; // an era row on the stand-in is the same scan
  if (SCENE.standin) add(`${t.srcScene}: ${standinCredit.title}, ${standinCredit.author}`, standinCredit.url, standinCredit.licence);
  if (SCENE.today) {
    add(t.srcToday(SCENE.credit.date, SCENE.credit.from));
    if (yearTone) add(t.srcTone);
    add(t.srcCleaned);
  } else if (SCENE.era && TODAY && SCENE.transform) add(t.srcEraScan(TODAY.credit.date)); // an era re-aged from today's scan
  add(t.srcFonts, "https://fontsource.org/", "OFL-1.1");
  add(t.srcSoftware, "https://sparkjs.dev/");
  add(t.srcLog);
}

// The year sentences (often an empty file until they are approved). A sentence that arrives after a year is on
// screen waits for the next year shown. On a link straight to a year the request is already out; otherwise it
// starts after the first paint, at low priority.
function useCaptions(pending) {
  return loadCaptions(pending)
    .then((years) => {
      captions = years;
      performance.mark("captions-loaded");
      if (Object.keys(years).length) fillSources();
    })
    .catch(() => {}); // no sentences: the page is complete without them
}
const captionsReady = yearLink
  ? useCaptions(yearLink.captions)
  : new Promise((resolve) => requestAnimationFrame(() => setTimeout(() => resolve(useCaptions()), 0)));

loadFmi(yearLink?.fmi)
  .then(async (loaded) => {
    fmi = loaded;
    performance.mark("fmi-in");
    if (fmi.data.sample) show($("sample"), t.sample);
    fillSources();
    if (linkState.gaveUp) {
      // The card is already on screen with the year in the field: the data came late, so the message goes and
      // the visitor shows the year with the arrow. Nothing jumps from card to bar on its own.
      show($("message"), "");
      return;
    }
    if (addressYear !== null) {
      // Show what the box shows: the cleaned value, so ?y=19871 behaves like typing it.
      input.value = addressYear;
      const year = parseYear(input.value);
      if (yearLink && year !== null && factFor(fmi, year, t).ok) {
        // The sentence comes with the fact line when it is in within CAPTION_WAIT_MS; otherwise the fact line goes alone.
        linkState.settling = true;
        // When the timer ends the wait, "caption-wait-fired" stamps that moment, so a test can tell the page's own
        // wait from a busy laptop.
        // Inter as well: nothing in the first paint of a year link uses it, so it may still be on its way, and the
        // bar drawn in the fallback font would move when it arrives (the year chip is wider in Inter).
        const interReady = document.fonts?.load ? document.fonts.load(`650 22px "Inter Variable"`, String(year)).catch(() => {}) : Promise.resolve();
        let waited = false;
        await Promise.race([Promise.all([captionsReady, interReady]), new Promise((r) => setTimeout(() => { if (!waited) performance.mark("caption-wait-fired"); r(); }, CAPTION_WAIT_MS))]);
        waited = true;
      }
      if (render(year, { updateUrl: false, animate: false })) performance.mark("year-shown");
      showGlass();
    } else if (input.value.length === 4) {
      // A year typed before the data arrived.
      if (render(parseYear(input.value), { updateUrl: true })) input.blur();
    }
  })
  .catch((e) => {
    console.warn("fmi data unavailable", e?.message || e);
    if (yearLink && !linkState.gaveUp) input.value = yearLink.year; // the card comes with the year in the field
    show($("message"), t.dataUnavailable);
    fillSources();
    showGlass();
  });
