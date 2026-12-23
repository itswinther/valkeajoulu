// The words and addresses of a shared link's preview (the card a chat or a feed shows): for the page itself and for
// each year. A preview has one language, whatever the reader's browser says, because the sites that show it read
// the page once and keep what they found: LINK_LANG picks it, and the other language is written out beside it.
// A year's numbers and answer are the page's own: factFor() in facts.js, from the same row of the weather file.
// This file is plain data and text (no browser APIs); the build and its tests read it in Node.
import { factFor } from "./facts.js";
import { STRINGS } from "./i18n.js";

export const SITE = "https://valkeajoulu.eu";
export const LINK_LANG = "fi";
export const PICTURE = { width: 1200, height: 630, type: "image/jpeg" };
export const PICTURE_DIR = "/splats/link/"; // beside the scene's other pictures: made from it, never by hand

// `scan` is the year today's square was scanned, or null while the scene is the stand-in: then nothing is said about it.
const WORDS = {
  fi: {
    locale: "fi_FI",
    title: STRINGS.fi.question,
    description: (from, to, scan) => `Kirjoita vuosi väliltä ${from}–${to}, niin näet sen vuoden jouluaaton lumen${scan ? ` Senaatintorin 3D-skannauksessa vuodelta ${scan}` : ""}. Lumitiedot: Ilmatieteen laitos, Helsinki Kaisaniemi.`,
    alt: (scan) => (scan ? `Senaatintori ja Helsingin tuomiokirkko lumisina, 3D-skannaus vuodelta ${scan}, lumi lisätty` : "3D-näkymä, johon on lisätty lunta"),
    yearTitle: STRINGS.fi.yearTitle,
    yearScene: (y, scan) => `Kuvassa Senaatintori skannattuna ${scan}, lumitilanne vuoden ${y} mittauksesta.`,
    yearAlt: (y, snow, scan) => `${scan ? `Senaatintorin 3D-skannaus vuodelta ${scan}` : "3D-näkymä"}, lumitilanne 24.12.${y}: ${snow}`,
    onPicture: (scan) => ["Lumi: Ilmatieteen laitos, Kaisaniemi", ...(scan ? [`Tori skannattu ${scan}`] : [])],
  },
  en: {
    locale: "en_GB",
    title: STRINGS.en.question,
    description: (from, to, scan) => `Type a year from ${from} to ${to} and see that Christmas Eve's snow${scan ? ` on a 3D scan of Senate Square made in ${scan}` : ""}. Snow data: Finnish Meteorological Institute, Helsinki Kaisaniemi.`,
    alt: (scan) => (scan ? `Senate Square and Helsinki Cathedral in snow, 3D scan from ${scan}, snow added` : "A 3D scene with snow added"),
    yearTitle: STRINGS.en.yearTitle,
    yearScene: (y, scan) => `The picture shows Senate Square as scanned in ${scan}, with the snow measured in ${y}.`,
    yearAlt: (y, snow, scan) => `${scan ? `3D scan of Senate Square from ${scan}` : "3D scene"}, snow on 24 Dec ${y}: ${snow}`,
    onPicture: (scan) => ["Snow: FMI, Helsinki Kaisaniemi", ...(scan ? [`Square scanned in ${scan}`] : [])],
  },
};
export const LINK_LANGS = Object.keys(WORDS);

// The preview of the page itself, or of one year. `fmi` is { data, from, to } as facts.js uses it.
export function linkWords(fmi, year = null, { scan = null, lang = LINK_LANG } = {}) {
  const w = WORDS[lang];
  const t = STRINGS[lang];
  if (year === null) {
    return { locale: w.locale, url: `${SITE}/`, title: w.title, description: w.description(fmi.from, fmi.to, scan), picture: `${PICTURE_DIR}link.jpg`, alt: w.alt(scan) };
  }
  const fact = factFor(fmi, year, t);
  if (!fact.ok) throw new Error(`link-words: ${fact.message}`);
  // The page's answer (none without a measurement), its fact line, its source, then what the picture is.
  const description = [fact.answer && `${fact.answer}.`, `${fact.parts.join(" · ")} (${t.source}).`, scan && w.yearScene(year, scan)].filter(Boolean).join(" ");
  return { locale: w.locale, url: `${SITE}/${year}`, title: w.yearTitle(year), description, picture: `${PICTURE_DIR}${year}.jpg`, alt: w.yearAlt(year, fact.parts[1], scan) };
}

// The text drawn on a year's picture: the date, and the measured depth where there was snow. "24.12.1987" and "11 cm"
// need no translation. A year without snow gets the page's own words in the preview's language, never "0 cm": FMI's
// raw -1 is no snow, its raw 0 is no snow at the station but snow on the open ground around it. No measurement: the
// date alone, no number. Under it, in
// small type, where the number is from and when the square was scanned, so nobody takes the picture for that year's.
export function pictureText(fmi, year, { scan = null, lang = LINK_LANG } = {}) {
  const fact = factFor(fmi, year, STRINGS[lang]);
  if (!fact.ok) throw new Error(`link-words: ${fact.message}`);
  const depth = fact.verdict === "yes" ? `${Math.round(fact.row.snow_cm)} cm` : null;
  return { date: `24.12.${year}`, depth, words: fact.verdict === "no" || fact.verdict === "around" ? fact.parts[1] : null, small: WORDS[lang].onPicture(scan) };
}
