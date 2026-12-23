"""The colours of each year's square: a small table from the museum photos, one row a photo.

    python web/scripts/make-photo-tones.py [--check]

While a year is shown the 3D square keeps the look of that year's photo (web/src/year-tone.js). This measures every photo
of data/museum-photos.json (the page's own copy for a phone, web/public/photos/<id>-tall.webp, the part above the card)
and writes data/photo-tones.json: the measured numbers and a colour matrix, by one rule for all of them. Because the
photo dissolves into the same view of the scan, the two are compared directly with what the scan shows there (SCAN):
- brightness: most of the way to the photo's own, so an evening photo gives an evening square;
- colour: a black-and-white photo makes the square 90 % grey in the print's own tint; a colour photo gives how strong its
  colours are and most of how warm or cool it is (no green or magenta);
- contrast next to the scan's, and the photo's black point (a faded print has no real black).
Every number is clamped (LIMITS). --check writes nothing and fails when the file is not what the photos give.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[2]
LUMA = np.array([0.2126, 0.7152, 0.0722])
GREY, FILM_BEFORE = 0.90, 2000
# What the scan itself shows from the photographers' own spots, in the same part of the screen (mean of ten views, no tone).
SCAN = {"mean": np.array([0.596, 0.611, 0.627]), "contrast": 0.42}
STRONG = 0.12  # colours of ordinary strength: the photos of 2000, 2020 and 2025
BRIGHT, CAST = 0.75, 0.8  # how far the square goes towards the photo's brightness and its warm or cool colour (powers)
LIMITS = {"tint": (0.85, 1.15), "saturation": (0.7, 1.5), "cast": (-0.2, 0.2), "contrast": (0.95, 1.2), "black": (0.0, 0.08), "bright": (0.66, 1.04)}


def clamp(v, name):
    return np.clip(v, *LIMITS[name])


def measure(path):
    img = Image.open(path).convert("RGB")
    img = img.crop((round(0.05 * img.width), round(0.10 * img.height), round(0.95 * img.width), round(0.72 * img.height)))
    px = np.asarray(img.resize((160, 160), Image.Resampling.BOX), float).reshape(-1, 3) / 255
    luma = px @ LUMA
    chroma = px.max(1) - px.min(1)
    tint = px.mean(0) / px.mean()
    off = np.abs(px - px.mean(1, keepdims=True) * tint).mean() * 255  # colours the print's tint does not explain
    low, high = np.quantile(luma, [0.1, 0.9])
    return {"colour": bool(off > 3), "tint": tint, "mean": px.mean(0), "saturation": chroma.mean(), "contrast": high - low, "black": np.quantile(luma, 0.01)}


def warmth(mean):
    return np.log(mean[0] / mean[2]) / 2  # above 0 warm, below cool


def tone(m, year):
    grey = np.outer(np.ones(3), LUMA)
    if not m["colour"]:
        kind = "grey"
        t = clamp(m["tint"] / (LUMA @ m["tint"]), "tint")
        mix = (1 - GREY) * np.eye(3) + GREY * np.diag(t) @ grey
    else:
        kind = "film" if year < FILM_BEFORE else "today"
        s = clamp(m["saturation"] / STRONG, "saturation")
        warm = clamp(CAST * (warmth(m["mean"]) - warmth(SCAN["mean"])), "cast")
        cast = np.exp([warm, 0.3 * max(warm, 0), -warm])  # warm goes towards gold
        cast *= (LUMA @ SCAN["mean"]) / (LUMA @ (cast * SCAN["mean"]))  # the colour alone, no lighter and no darker
        mix = np.diag(cast) @ (s * np.eye(3) + (1 - s) * grey)
    bright = clamp((LUMA @ m["mean"] / (LUMA @ SCAN["mean"])) ** BRIGHT, "bright")
    k, lift = clamp(m["contrast"] / SCAN["contrast"], "contrast"), clamp(m["black"], "black")
    # Contrast turns about 0.6 of the square's own brightness, so snow stays the brightest; the black point is lifted.
    mix, add = k * (1 - lift) * bright * mix, np.full(3, 0.6 * bright * (1 - k) * (1 - lift) + lift)
    return kind, [round(float(v), 4) for row, a in zip(mix, add) for v in (*row, a)]


def numbers(m):
    return {k: v if isinstance(v, bool) else [round(float(x), 3) for x in v] if np.ndim(v) else round(float(v), 3) for k, v in m.items()}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    table = json.loads((REPO / "data" / "museum-photos.json").read_text(encoding="utf-8"))
    year = {p["id"]: (int(p["date"]["from"][:4]) + int(p["date"]["to"][:4])) / 2 for p in table["photos"]}
    found = {p["id"]: measure(REPO / "web" / "public" / p["tall"]["url"].lstrip("/")) for p in table["photos"]}
    out = {
        "schema": "photo-tones/1",
        "about": "The colours the 3D square takes while a year is shown, measured from that year's museum photo by web/scripts/make-photo-tones.py. matrix: three rows of four; red' = m0 red + m1 green + m2 blue + m3, then green and blue, on sRGB values from 0 to 1. kind: grey (black-and-white photo), film (colour, before 2000), today (colour, from 2000 on). scan: what the scan shows from the photographers' spots, which the photo's brightness, warmth and contrast are compared with.",
        "scan": numbers(SCAN),
        "photos": {},
    }
    for i, m in found.items():
        kind, matrix = tone(m, year[i])
        out["photos"][i] = {"kind": kind, "matrix": matrix, "measured": numbers(m)}
        print(f"{i[4:12]}  {year[i]:6.1f}  {kind:5}  bright {LUMA @ m['mean']:.2f}  sat {m['saturation']:.2f}  warmth {warmth(m['mean']):+.2f}  contrast {m['contrast']:.2f}  black {m['black']:.2f}")
    text = json.dumps(out, ensure_ascii=False, indent=1) + "\n"
    path = REPO / "data" / "photo-tones.json"
    if args.check:
        same = path.exists() and json.loads(path.read_text(encoding="utf-8")) == json.loads(text)
        print("ok" if same else "data/photo-tones.json is not what the photos give: run this script again")
        sys.exit(0 if same else 1)
    path.write_text(text, encoding="utf-8", newline="\n")
    print("written:", path)


if __name__ == "__main__":
    main()
