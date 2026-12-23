// Draws the pictures of shared links for make-link-pictures.mjs: the scene's picture, the year's lying snow over it
// by the page's own rule (web/src/poster-snow.js), and the year's date and measured depth in the sky.
import { snowPixels } from "../src/poster-snow.js";

const INK = "#0d1a30";
const DATE_FONT = '600 40px "Inter Variable"';
const bigFont = (px) => `560 ${px}px "Fraunces Variable"`;
const BIG = 150; // the depth; a short phrase in its place is as large as fits, down to BIG_LEAST, a longer one wraps
const BIG_LEAST = 90;
const WORDS_FONT = '560 46px "Fraunces Variable"';
const SMALL_FONT = '500 21px "Inter Variable"';
const LEFT = 56;
const TEXT_WIDTH = 430; // the sky left of the Cathedral

async function load(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}
function pixels(img) {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}

let scene = null;
// The scene's picture and its snow map, both PNG data addresses of the same size; the fonts come in here too.
window.setScene = async (picture, map) => {
  const [a, b] = await Promise.all([load(picture), load(map)]);
  if (a.naturalWidth !== b.naturalWidth || a.naturalHeight !== b.naturalHeight) throw new Error("the picture and its snow map differ in size");
  scene = { img: a, picture: pixels(a), map: pixels(b) };
  for (const font of [DATE_FONT, bigFont(BIG), WORDS_FONT, SMALL_FONT]) {
    const faces = await document.fonts.load(font, "24.12. cm ä");
    if (!faces.length) throw new Error("font not loaded: " + font);
  }
};

function wrap(g, text, width) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    const next = last ? `${last} ${word}` : word;
    if (last && g.measureText(next).width > width) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines;
}

// One picture as a JPEG data address. `weather` is weatherFor()'s { cover, deep }; `text` is pictureText(), or null.
// `tone` is the year's colour matrix (web/src/year-tone.js), as the page lays it over the square, or null.
window.drawPicture = async ({ weather, text, quality, tone = null }) => {
  const { width, height } = scene.picture;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d");
  g.drawImage(scene.img, 0, 0);
  const snow = snowPixels(scene.picture.data, scene.map.data, weather);
  if (snow) {
    const layer = document.createElement("canvas");
    layer.width = width;
    layer.height = height;
    layer.getContext("2d").putImageData(new ImageData(snow, width, height), 0, 0);
    g.drawImage(layer, 0, 0);
  }
  if (tone) {
    const all = g.getImageData(0, 0, width, height);
    const d = all.data;
    for (let i = 0; i < d.length; i += 4) {
      const [r, v, b] = [d[i], d[i + 1], d[i + 2]];
      for (let k = 0; k < 3; k++) d[i + k] = tone[4 * k] * r + tone[4 * k + 1] * v + tone[4 * k + 2] * b + 255 * tone[4 * k + 3];
    }
    g.putImageData(all, 0, 0);
  }
  if (text) {
    // A pale haze behind the words, so they read on any sky.
    const haze = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    haze.addColorStop(0, "rgba(236, 243, 250, 0.82)");
    haze.addColorStop(0.55, "rgba(236, 243, 250, 0.5)");
    haze.addColorStop(1, "rgba(236, 243, 250, 0)");
    g.save();
    g.translate(LEFT + 150, 130);
    g.scale(520, 300);
    g.fillStyle = haze;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
    g.fillStyle = INK;
    g.textBaseline = "alphabetic";
    let y = 84;
    g.font = DATE_FONT;
    g.fillText(text.date, LEFT, y);
    const main = text.depth || text.words || "";
    g.font = bigFont(BIG);
    const size = Math.min(BIG, Math.floor((BIG * TEXT_WIDTH) / g.measureText(main || " ").width));
    if (main && size >= BIG_LEAST) {
      g.font = bigFont(size);
      y += Math.round(size * 0.86) + 13;
      g.fillText(main, LEFT - 6, y);
    } else if (main) {
      g.font = WORDS_FONT;
      y += 10;
      for (const line of wrap(g, main, TEXT_WIDTH)) g.fillText(line, LEFT, (y += 54));
    }
    g.font = SMALL_FONT;
    y += 20;
    for (const line of text.small) g.fillText(line, LEFT, (y += 29));
  }
  return c.toDataURL("image/jpeg", quality);
};
window.pictureReady = true;
