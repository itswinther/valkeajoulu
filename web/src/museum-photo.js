// The museum photo between the answer and the 3D square. When a year is shown, a real photo of Senate Square from that
// year's decade fills the screen behind the glass for about a second and a half, with its date and credit, then dissolves into
// today's square. A tap or a drag on the picture skips it (the layer lets the pointer through, so the same drag already
// turns the 3D view). The answer never waits for it: a photo that comes after LATE_MS, with the square already on screen,
// is not shown, without a word, and is still listed in Sources once it has come. On a slow line the photo stays until the
// square has drawn (or never will), so the answer never stands over a square without the year's snow. A year with no photo in data/museum-photos.json goes straight to the square.
// A photo whose camera is known (data/photo-cameras.json, web/src/photo-view.js) dissolves into the same view: once it
// covers the screen the 3D camera is put where the photographer stood, showing the same part of the picture, and after
// the dissolve and a short stay it travels to the page's own view (web/src/scene.js). Not under reduced motion.
// The table is made by web/scripts/make-museum-photos.py. Nothing here touches the DOM until createMuseumPhotos().
import { POSTER_TALL_QUERY } from "./scenes.js";
import { displayName } from "./eras.js";
import { lensFor, partOnScreen } from "./photo-view.js";

export const TIMES = { inMs: 300, holdMs: 1200, outMs: 900, skipMs: 250 };
export const SAME_VIEW = { outMs: 900, stayMs: 600 }; // the dissolve into the same view, and how long the 3D view then stands still
export const LATE_MS = 2500; // counted from the year being shown
export const SCENE_WAIT_MS = 200; // the longest the photo stays on for the 3D view's detail, once the square has drawn
const TONE_MS = 1000; // the square's colours change over this long where no photo covers the change
const PUSH_PER_S = 0.018; // the slow push-in: how much larger the picture gets each second

// The photo of a year, or null.
export function photoOfYear(table, year) {
  const id = table?.schema === "museum-photos/1" ? table.years?.[String(year)] : null;
  return (id && table.photos.find((p) => p.id === id)) || null;
}

// True when the photo's snow and the year's answer disagree: a bare square under "Yes, a white Christmas Eve", or snow
// under any other answer. verdict: facts.js, null without a measurement (then nothing is said).
export function snowDisagrees(photo, verdict) {
  return !!verdict && (photo.snow === "yes") !== (verdict === "yes");
}

// Where a picture of iw x ih that covers vw x vh sits, with its focus point as near the middle as it goes: the two
// percentages of CSS object-position.
export function coverPosition([fx, fy], iw, ih, vw, vh) {
  const s = Math.max(vw / iw, vh / ih);
  const axis = (f, size, view) => {
    const spare = size * s - view;
    return Number((spare < 0.5 ? 50 : Math.min(100, Math.max(0, ((f * size * s - view / 2) / spare) * 100))).toFixed(2));
  };
  return [axis(fx, iw, vw), axis(fy, ih, vh)];
}
export function objectPosition(...args) {
  return coverPosition(...args).map((v) => `${v.toFixed(2)}%`).join(" ");
}

// "Volker von Bonin, Helsinki City Museum, PDM": the names as the record has them, or the museum alone.
export function creditText(photo, t) {
  const names = (photo.photographers || []).filter((n) => n && String(n).trim()).map(displayName).join(` ${t.and} `);
  return [names, t.museum, photo.licence].filter(Boolean).join(", ");
}

// The photo in the shape the Sources list takes (eras.js: photoCredit, photoRecord, photoImage): the full frame.
export function sourcePhoto(photo) {
  const { url, width, height } = photo.wide;
  return { ...photo, image: { url, width, height } };
}

// table: data/museum-photos.json. page: the element that holds everything. sceneEl: the 3D scene's element; the photo
// goes right after it, under the glass. t: the page's strings. reducedMotion(): true for no movement and no fades.
// sceneReady: a promise that settles once the 3D square is on screen (or never will be). onPhoto({ year, photo, date }):
// the photo of the year on screen has arrived (just before it is shown, or too late for that), for the page's list of
// sources; photo is in the shape sourcePhoto() gives. cameras: the usable cameras by photo id, or a promise of them.
// view: the 3D view (main.js): stand(camera) puts it behind the photo and says whether it could; align() follows a change
// of the part on screen; ready() is true once the view's detail is in; travel(ms) lets it go to the page's own view
// after ms; home() puts it there at once.
// toneFor(photo): the colours of the photo's year (year-tone.js) or null. onTone(tone, ms): the square takes them, over ms:
// at once behind the photo that covers it, and they stay until another year. A year whose photo is not shown: null.
const NO_VIEW = { stand: () => false, align() {}, ready: () => true, travel() {}, home() {} };
export function createMuseumPhotos({ table, page, sceneEl, t, reducedMotion = () => false, sceneReady = Promise.resolve(), onPhoto = () => {}, cameras = {}, view = NO_VIEW, toneFor = () => null, onTone = () => {} }) {
  let known = {}; // the usable cameras, once they are in
  const camerasIn = Promise.resolve(cameras).then((c) => { known = c || {}; }, () => {});
  const loads = new Map(); // url -> promise of a decoded <img>
  let turn = 0; // counts years shown and skips: anything left over from an earlier one stops itself
  let asked = null; // the year on screen
  let up = null; // the photo on screen: { figure, sized, zoom, push, stood: the 3D view stands behind it, stay, out }
  let timer = 0;
  let waiting = false; // the year's photo is still on its way
  function noTone() {
    waiting = false;
    onTone(null, reducedMotion() ? 0 : TONE_MS);
  }

  function load(photo, { early = false } = {}) {
    const shape = window.matchMedia?.(POSTER_TALL_QUERY).matches ? photo.tall : photo.wide;
    if (!loads.has(shape.url)) {
      const img = new Image();
      img.alt = photo.title;
      img.lang = "fi"; // the record's own title
      if (early) img.fetchPriority = "low"; // on a link to a year the first picture goes first
      img.src = shape.url;
      loads.set(shape.url, img.decode().then(() => ({ img, shape })));
      loads.get(shape.url).catch(() => loads.delete(shape.url)); // asked for again next time
    }
    return loads.get(shape.url);
  }

  function put(photo, { img, shape }, verdict) {
    const still = reducedMotion();
    const figure = document.createElement("figure");
    figure.className = "museum-photo";
    figure.dataset.photo = photo.id;
    const caption = document.createElement("figcaption");
    const date = document.createElement("strong");
    date.textContent = t.museumPhoto(photo.date);
    const credit = document.createElement("span");
    credit.textContent = (snowDisagrees(photo, verdict) ? `${t.photoOtherDay} · ` : "") + creditText(photo, t);
    caption.append(date, credit);
    figure.append(img, caption);
    const fit = () => { img.style.objectPosition = objectPosition(shape.focus, shape.width, shape.height, sceneEl.clientWidth || 1, sceneEl.clientHeight || 1); };
    fit();
    const sized = new ResizeObserver(fit);
    sized.observe(sceneEl);
    sceneEl.after(figure);
    page.dataset.museumPhoto = "shown";
    const mine = up = { figure, sized, zoom: 1, push: null, stood: false, stay: SAME_VIEW.stayMs, out: null, tone: toneFor(photo), toned: false };
    performance.mark("museum-photo-shown");
    if (still) { takeTone(mine, 0); return; }
    // With a camera the push-in comes to rest before the dissolve, so the two pictures lie still on each other.
    const settles = !!known[photo.id];
    const push = TIMES.inMs + TIMES.holdMs + (settles ? 0 : SCENE_WAIT_MS + TIMES.outMs);
    figure.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TIMES.inMs, easing: "ease-out" });
    mine.zoom = 1 + (PUSH_PER_S * push) / 1000;
    mine.push = img.animate([{ transform: "scale(1)" }, { transform: `scale(${mine.zoom})` }], { duration: push, fill: "forwards", easing: settles ? "ease-out" : "linear" });
    const covered = new Promise((r) => setTimeout(r, TIMES.inMs + 50));
    covered.then(() => { if (up === mine) takeTone(mine, 0); });
    Promise.all([covered, sceneReady, camerasIn]).then(() => {
      if (up !== mine || page.dataset.museumPhoto !== "shown") return;
      const camera = known[photo.id];
      mine.stood = !!camera && view.stand({
        position: camera.position, quaternion: camera.quaternion, way: camera.way, near: camera.near_m,
        lens: (vw, vh) => {
          const [px, py] = coverPosition(shape.focus, shape.width, shape.height, vw, vh);
          return lensFor(camera, partOnScreen({ iw: shape.width, ih: shape.height, crop: shape.crop, px, py, vw, vh, zoom: mine.zoom }));
        },
      });
      if (!mine.stood) view.home(); // the view may still be on its way from the photo before
    });
  }

  function takeTone(mine, ms) {
    if (mine.toned) return;
    mine.toned = true;
    onTone(mine.tone, reducedMotion() ? 0 : ms);
  }

  function remove() {
    if (!up) return;
    const { stood, stay } = up;
    up.sized.disconnect();
    for (const a of up.figure.getAnimations({ subtree: true })) a.cancel();
    up.figure.remove();
    up = null;
    delete page.dataset.museumPhoto;
    performance.mark("museum-photo-gone");
    if (stood) view.travel(stay);
  }

  function dissolve(ms) {
    if (!up) return;
    if (page.dataset.museumPhoto === "leaving") {
      // A press during the dissolve into the same view: the finger has the view now, so the photo goes sooner.
      const left = up.out.effect.getTiming().duration - (up.out.currentTime || 0);
      if (up.stood && left > ms) up.out.updatePlaybackRate(left / ms);
      return;
    }
    if (reducedMotion()) { remove(); return; }
    const { figure } = up;
    if (up.stood) {
      // The picture stops exactly where it is, and the 3D view takes the same part of it.
      up.push.pause();
      up.zoom = new DOMMatrixReadOnly(getComputedStyle(figure.querySelector("img")).transform).a;
      view.align();
    }
    page.style.setProperty("--museum-out", `${ms}ms`);
    page.dataset.museumPhoto = "leaving"; // the words change over in museum-photo.css, one after the other
    const from = getComputedStyle(figure).opacity; // a skip can come while the photo is still fading in
    const out = figure.animate([{ opacity: from }, { opacity: 0 }], { duration: ms, easing: "ease-in-out", fill: "forwards" });
    up.out = out;
    out.finished.then(() => { if (up?.figure === figure) remove(); }, () => {});
  }

  // The 3D square has drawn, and when it stands behind the photo its detail for that view is in.
  async function squareReady() {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await sceneReady;
    if (!Object.keys(known).length) return;
    await frame();
    while (up?.stood && !view.ready()) await frame();
  }

  function skip() {
    turn += 1; // a photo still on its way is not shown any more
    clearTimeout(timer);
    if (up) { up.stay = 0; takeTone(up, TONE_MS); } else if (waiting) noTone();
    dissolve(TIMES.skipMs);
  }

  // A press anywhere on the picture (the scene gets it, the layer does not take it), or Escape.
  sceneEl.addEventListener("pointerdown", skip, { capture: true });
  sceneEl.addEventListener("wheel", skip, { capture: true, passive: true });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && up) skip(); });

  return {
    // Asks for a year's photo ahead of time, for a link straight to a year.
    fetchEarly(year) {
      const photo = photoOfYear(table, year);
      if (photo) load(photo, { early: true }).catch(() => {});
    },
    // Shows the year's photo as soon as it is in, then lets it go. A year without one: nothing. since: when the answer
    // came, on the page's clock. verdict: the year's answer (facts.js).
    show(year, since = performance.now(), verdict = null) {
      const mine = ++turn;
      clearTimeout(timer);
      remove();
      asked = year;
      const photo = photoOfYear(table, year);
      waiting = !!photo;
      if (!photo) { noTone(); return; }
      const loading = load(photo);
      loading.then(() => { if (asked === year) onPhoto({ year, photo: sourcePhoto(photo), date: photo.date }); }, () => {});
      const late = Promise.all([sceneReady, new Promise((r) => setTimeout(r, Math.max(0, since + LATE_MS - performance.now())))]).then(() => null);
      Promise.race([loading, late])
        .then((loaded) => {
          if (mine !== turn) return;
          if (!loaded) { noTone(); return; }
          waiting = false;
          put(photo, loaded, verdict);
          timer = setTimeout(async () => {
            await sceneReady;
            await Promise.race([squareReady(), new Promise((r) => setTimeout(r, SCENE_WAIT_MS))]);
            if (mine === turn) dissolve(up?.stood ? SAME_VIEW.outMs : TIMES.outMs);
          }, TIMES.inMs + TIMES.holdMs);
        })
        .catch(() => { if (mine === turn) noTone(); }); // the picture did not arrive: the square is on screen already
    },
    skip,
  };
}
