// Every scene the page can show. Each one has a splat file, a poster (a picture of the same view, shown in the
// first paint and replaced by the 3D scene once it has drawn), the camera both were made from, and a credit.
// The posters come in two shapes; the page picks one with the same media query everywhere (POSTER_TALL_QUERY):
// a tall one for portrait screens and a wide one for the rest. The 3D camera then frames the same view the
// cropped poster shows (object-fit: cover), so the scene takes over without a jump.
// This file is plain data (no browser APIs). The default scene is today's scan when data/today.json is there and
// usable (web/src/today.js): the build puts it in as __TODAY_SCENE__ (vite.config.js); otherwise the stand-in.
// Node scripts that need the default scene read it with web/scripts/today.mjs (defaultScene), not from here.

export const POSTER_TALL_QUERY = "(max-aspect-ratio: 1/1)";

export const STANDIN = {
  id: "standin",
  standin: true, // labelled on screen as a stand-in while it is used
  splat: "/splats/standin.ply",
  // Made by web/scripts/make-poster.mjs from the splat at `camera`; local only, like the splat itself.
  // snowMap: where snow can lie in that picture, at half its size (web/src/snow-layer.js, makeSnowMap); read
  // only when the 3D scene is not available, to draw the year's snow over the poster (web/src/poster-snow.js).
  poster: {
    wide: { src: "/splats/standin-poster-wide.jpg", width: 1280, height: 800, snowMap: "/splats/standin-snowmap-wide.png" },
    tall: { src: "/splats/standin-poster-tall.jpg", width: 640, height: 1280, snowMap: "/splats/standin-snowmap-tall.png" },
  },
  // In the splat file's coordinates after the y-down -> y-up flip. A covered car park: down the length of
  // the hall (found with ?cam=). Today's scan brings its own camera, in metres above its ground (data/today.json).
  camera: { position: [-20, 1.8, 8], target: [4, 1.8, 0], fov: 62 },
  credit: {
    photographer: null,
    institution: null,
    licence: "CC BY 4.0",
    url: "https://huggingface.co/datasets/mini99/Gaussian-Splat",
    title: "Gstaad",
    author: "mini99 (Hugging Face)",
  },
};

// eslint-disable-next-line no-undef
export const TODAY = typeof __TODAY_SCENE__ !== "undefined" && __TODAY_SCENE__ ? __TODAY_SCENE__ : null;
export const SCENES = TODAY ? [TODAY, STANDIN] : [STANDIN];
export const DEFAULT_SCENE = SCENES[0];

export function sceneById(id) {
  return SCENES.find((s) => s.id === id) || null;
}
