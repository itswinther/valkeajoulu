// The museum photos as the page loads them: the module, its styles and the table in one file of their own, asked for once
// the first picture is on screen, so the first script stays small. museum-photo.js has the rules.
import { createMuseumPhotos } from "./museum-photo.js";
import "./museum-photo.css";
import { CAMERAS_URL, camerasFor } from "./photo-view.js";
import { toneOf } from "./year-tone.js";
import table from "../../data/museum-photos.json";
import tones from "../../data/photo-tones.json";

// Where the photos were taken from in the scan on the page (scan: its name); none when the file is missing or unusable.
const loadCameras = (scan) => fetch(CAMERAS_URL, { cache: "no-cache", credentials: "same-origin", priority: "low" })
  .then((res) => (res.ok ? res.json() : null))
  .then((json) => camerasFor(json, { scan, photos: table.photos }))
  .catch(() => ({}));

export const museumPhotos = ({ scan, ...options }) => createMuseumPhotos({ table, cameras: scan ? loadCameras(scan) : {}, toneFor: (photo) => toneOf(tones, photo), ...options });
