<h1 align="center">White Christmas Time Machine</h1>

<p align="center">
  <b>Type the year you were born and see whether Helsinki had a white Christmas.</b><br/>
  <sub>A museum photo of Senate Square from that decade → today's square in 3D → with the snow measured that Christmas Eve</sub>
</p>

<p align="center"><b><a href="https://valkeajoulu.eu">valkeajoulu.eu</a></b> · <a href="media/film-en.mp4">the film (35 s)</a></p>

<p align="center">
  ⭐ <b><a href="https://www.linkedin.com/posts/aalto-university_milloin-helsingiss%C3%A4-on-viimeksi-ollut-valkoinen-activity-7543941030971359233-GXCj">Featured by Aalto University</a></b> · over 16,500 years looked up in the first eight days<br/>
  <sub>Counted from the site's anonymous year log, 23 to 30 December 2026.</sub>
</p>

<p align="center">
  <img alt="Spark 2.4.0" src="https://img.shields.io/badge/Spark-2.4.0-111?style=flat-square"/>
  <img alt="three.js 0.187" src="https://img.shields.io/badge/three.js-0.187-111?style=flat-square"/>
  <img alt="gsplat 1.5.3" src="https://img.shields.io/badge/gsplat-1.5.3-111?style=flat-square"/>
  <img alt="COLMAP" src="https://img.shields.io/badge/COLMAP-cameras-111?style=flat-square"/>
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers-111?style=flat-square"/>
  <a href="LICENSE"><img alt="Code: MIT" src="https://img.shields.io/badge/code-MIT-19c37d?style=flat-square"/></a>
</p>

<p align="center">
  <img src="media/hero.gif" alt="A photo of Helsinki Cathedral from 1940 dissolves into the 3D scan of 2026, drawn from the place where the photographer stood, in the colours of the photo" width="100%"/><br/>
  <sub>1940 → 2026, from the same spot and in the same tone. Photo: Börje Roschier, Helsinki City Museum, public domain.</sub>
</p>

---

## The problem

Everyone in Finland has an opinion on whether Christmas used to be whiter. The Finnish Meteorological Institute has measured it, but its numbers sit in tables, and a table does not feel like the Christmas you remember.

This page connects the two. You type a year. It answers yes or no from the snow depth measured in Helsinki on the morning of that Christmas Eve, shows a museum photo of Senate Square from that decade, and dissolves it into a 3D scan of the square with that year's snow on it.

| Result | Value | Compared with | Evidence | Check it |
| --- | --- | --- | --- | --- |
| White Christmas Eves since 1911 | **75 of 115** | "two of three", the share FMI has given | [decade-table](evidence/decade-table.md) | `python eval/check_decade.py` |
| The same in 1991–2020 | **16 of 30** | 24 of 30 in 1961–1990, 18 of 30 in 1931–1960 | [decade-table](evidence/decade-table.md) | the same |
| Video frames given a camera in the scan | **1,524 of 1,595** | 210 of 600 in the first scan | [scan-quality](evidence/scan-quality.md) | needs the video |
| The scan against frames it never saw | **20.6 dB** PSNR, before the market was taken away | 21.1 dB with the second day's video alone | [scan-quality](evidence/scan-quality.md) | needs the video |
| Museum photos placed in the scan | **29 of 38** | the page uses 25 of the 29; judged by eye on mixed pictures | [photo-alignment](evidence/photo-alignment.md) | `python eval/check_numbers.py` |

White means at least 1 cm of snow at Helsinki Kaisaniemi on the morning of 24 December. The 30-year counts are ours, made from FMI's measurements. In 1994 and 2000 the station had no snow but the open ground around it did; if you count those years as white, 1991–2020 has 18 of 30, level with 1931–1960.

## The pipeline

A phone video, a box of museum photos and a table of measurements become one page.

```mermaid
flowchart TB
    classDef input fill:#0b0f0e,stroke:#19c37d,color:#e8f3ec,stroke-width:1.5px
    classDef stage fill:#ffffff,stroke:#111,color:#111,stroke-width:1px
    classDef output fill:#19c37d,stroke:#0b3d31,color:#04120d,stroke-width:1.5px

    subgraph S1["01 · Video to 3D"]
        direction LR
        V[("24 min of<br/>phone video")]:::input --> FR["1,595<br/>frames"]:::stage --> CA["Cameras, clip by clip<br/>COLMAP · LightGlue"]:::stage --> TR["1.5 M splats<br/>gsplat"]:::stage
    end
    subgraph S2["02 · Clear the square"]
        direction LR
        PR["Drop splats<br/>nobody can see"]:::stage --> CL["Market, people<br/>and cars out"]:::stage --> GR["Ground laid again from<br/>the real paving"]:::stage
    end
    subgraph S3["03 · Old photos"]
        direction LR
        P[("38 museum<br/>photos")]:::input --> MA["Match with the video<br/>RoMa"]:::stage --> WH["Where the<br/>photographer stood"]:::stage --> TO["The photo's<br/>colours"]:::stage
    end
    subgraph S4["04 · Snow"]
        direction LR
        F[("FMI, every<br/>24 December")]:::input --> CO["Checked and<br/>counted"]:::stage --> SN["Snow on what<br/>faces up"]:::stage
    end
    subgraph S5["05 · The page"]
        direction LR
        ST["22 streamed<br/>pieces"]:::stage --> DR["Spark on<br/>three.js"]:::stage --> OUT{{"valkeajoulu.eu"}}:::output
    end
    S1 --> S2 --> S3 --> S5
    S3 ~~~ S4 --> S5
    classDef group fill:none,stroke:#8a9a92,stroke-width:1px
    class S1,S2,S3,S4,S5 group
```

| | Stage | Tools | What comes out |
| --- | --- | --- | --- |
| **01** | Frames from the video, people and vehicles masked | FFmpeg, Grounding DINO, Segment Anything | 1,595 frames, moving things left out of the training |
| | A camera for every frame. Each clip is solved alone and joined to the others only when enough of its frames agree on one place | COLMAP, SIFT, ALIKED + LightGlue, DINOv2 | 1,524 cameras |
| | Training, 30,000 steps | gsplat (MCMC) | 1,500,000 splats |
| **02** | Splats that never cover two pixels go, then the market. The paving is cut from a picture of the ground made from 619 frames and repeated on the square's own grid | our own [`clear_square.py`](pipeline/scan/clear_square.py), NumPy | 893,997 splats, an empty square |
| **03** | Each photo is matched with the video, the matches become points in 3D, and the points give the camera | RoMa, our own solver | 29 cameras that are right, 25 used |
| | The square's colours follow the photo's | our own [`make-photo-tones.py`](web/scripts/make-photo-tones.py) | one tone for each photo |
| **04** | Snow depth of every Christmas Eve, fetched, checked and counted | [`fetch_fmi.py`](pipeline/fetch_fmi.py), [`decade_table.py`](eval/decade_table.py) | 115 years with an answer |
| | Flat splats that face up turn white, more of them the deeper the snow | our own shader, [`snow-layer.js`](web/src/snow-layer.js) | any year's snow on one scan |
| **05** | The scan comes in pieces, those in view first. The photo dissolves from the photographer's spot | Spark, three.js, Vite, Cloudflare Workers | a page that runs in a phone's browser |

The code of the page, the clearing and the counts is here. The rest of the scan's code is not: it needs the video, and the video shows strangers' faces.

## The demo

<table>
<tr>
<td width="25%"><img src="media/page-1-dissolve.jpg" alt="A photo of the Cathedral from April 1982 half dissolved into the 3D square"/><br/><sub><b>1987.</b> A photo from 1982 dissolves into the square, seen from where it was taken.</sub></td>
<td width="25%"><img src="media/page-2-deep-snow.jpg" alt="The square in 3D under deep snow in grey tones, 1915"/><br/><sub><b>1915.</b> 63 cm, the most in the record, in the grey of the photo.</sub></td>
<td width="25%"><img src="media/page-3-colour-film.jpg" alt="The square in 3D with snow in the colours of old film, 1978"/><br/><sub><b>1978.</b> 14 cm, in the colours of a photo from 1971.</sub></td>
<td width="25%"><img src="media/page-4-bare.jpg" alt="The square in 3D without snow in blue evening light, 2015"/><br/><sub><b>2015.</b> No snow, in the evening light of a photo from 2018.</sub></td>
</tr>
</table>

<sub>Photo in the first picture: Volker von Bonin, April 1982, Helsinki City Museum, CC BY 4.0, cropped and mixed with the scan.</sub>

## How good is the scan

![Top: the trained scan with the Christmas market, and the same view with the market taken away. Bottom: the page's own view, and the same view with everything filled in painted orange](media/clearing.jpg)

The square was filmed with a phone on 21 and 22 December 2026, in the middle of the Christmas market. The buildings, the statue and the tree came out well; the crowded ground did not. So the market was taken away and the ground laid again.

**Filmed:** the Cathedral, the houses, the statue, the upper stairs, most of the tree. **Filled in:** the paving (pieces of the real one, from the same video, repeated on the square's own grid), the lowest steps, and parts of the sky, the walls, the tree and the lamps. That is 35 % of the opening picture on a wide screen, orange above.

One of every eight frames of the second day was kept out of the training, then compared with what the scan shows from that frame's place: 20.6 dB, a typical error of about 9 % of the brightness range, passers-by included. That is the scan **before** the market was taken away; the empty square has no score, because nobody filmed it empty. [All scores, and the same views from each day's scan](evidence/scan-quality.md) · [the code of the clearing](pipeline/scan/clear_square.py)

## What made it better

| | Before | Now | What changed |
| --- | --- | --- | --- |
| Frames with a camera | 210 of 600 | **1,524 of 1,595** | A second day of video in daylight (1,128 of its 1,199 frames), and every clip solved alone, then joined. Solving all clips at once had put the statue 13 m from its place |
| Training, 1,010 frames of the first day | 20.5 dB | **22.4 dB** | A weaker push towards small, transparent splats. The usual one is too strong when there are many frames |
| Splats before the clearing | 1,500,000 | **726,520** | Those that never cover two pixels removed. Cost: 0.03 dB |
| 3D view on screen, 20 Mbit/s | 1.96 s | **1.76 s** | The first piece of the scan is asked for together with the code that draws it |
| Museum photo, from shown to gone | 5.3 s | **2.6 s** | A shorter fade, which no longer waits for the last detail of the view behind it |
| Falling snow, slowed processor | 45 frames a second | **60** | The flakes are their own layer, so the scan is not sorted again for every frame |

<sub>The first three are measured on the scan ([how](evidence/scan-quality.md)), the last three in a browser on a fast machine, not on a phone ([how](evidence/page-speed.md)).</sub>

## Where the photographers stood

![Three museum photos, the scan drawn from the same place, and both mixed](media/photo-alignment.jpg)

<sub>Photo, scan in the photo's tone, and the two mixed. 1915, Nils Jakob Wasastjerna; 1940, Börje Roschier; 1982, Volker von Bonin (CC BY 4.0, cropped, and mixed with the scan). Helsinki City Museum.</sub>

The buildings have hardly changed, so a photo's camera can be worked out from the points it shares with the scan. On the page the photo dissolves into the 3D square seen from the photographer's own spot, and only then does the view move to the page's own. The page has 25 photos, picked because their place is right. 38 were tried: for nine the place or the scan behind it is not good enough, most of them looking at the south side, where the scan has only fragments, and four more were left out for what stood in front of the Cathedral. [All 38, and how they were judged](evidence/photo-alignment.md).

While a year is shown, the square also takes its colours from that year's photo: grey for a black-and-white one, warm or cool for a colour one, and most of the way to its brightness, so a photo taken in the evening gives an evening square. One rule does this for every photo, from what is measured in it. It is a tone laid over today's scan, not old colours brought back. [The rule](web/scripts/make-photo-tones.py) · [the tones](data/photo-tones.json)

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/architecture-dark.svg">
  <img src="media/architecture.svg" width="1200" alt="The page reads static files from Cloudflare and sends one anonymous event per answer to a small Worker">
</picture>

## Run it

Node 22 or later, Python 3.10 or later, and Microsoft Edge for the page check.

```sh
git clone https://github.com/itswinther/valkeajoulu
cd valkeajoulu
npm ci
npm run fetch:scene   # the 3D scene from the release page, 24 MB, SHA-256 compared
npm run dev           # http://127.0.0.1:8787
bash verify.sh        # the last line is PASS or FAIL
```

No key is needed. The scene is not in git: it is one file on the [release page](https://github.com/itswinther/valkeajoulu/releases). Without the scene files the answers and the photos still work, and `verify.sh` says what it skipped. With the scene, the page check needs a graphics card: without one the browser can be too slow for it.

```
web/        the page and its tests
worker/     the anonymous year log
data/       snow, photo records, the photos' cameras and colours, the scene's settings
eval/       the counts, and the scripts that check them
pipeline/   fetching FMI's measurements and checking them; clearing the square
evidence/   what was measured, and how
```

## Limits

- **One scan for every year.** The 3D square is from December 2026, with that year's Christmas tree. Only the snow and the colours change.
- **Part of the square is filled in,** not filmed: the paving, the lowest steps, and parts of the sky, the walls, the tree and the lamps. See [what is what](evidence/scan-quality.md).
- **The south side is thin.** Turn round and the houses there are only fragments.
- **The snow is drawn.** Its depth is measured; where it lies is worked out from which way a surface faces. Deeper snow covers more, it does not pile up.
- **The photo is from the decade,** rarely from that Christmas. In 32 of 115 years its snow disagrees with the answer, and the page says it was taken on another day.
- **One station, one morning a year.** It moved in 1962 and 1969. The counts say nothing about causes.
- **Speed on real phones is not measured.** It was tried on phones by hand; [the numbers](evidence/page-speed.md) come from a desktop browser.

## Credits

| | |
| --- | --- |
| **Photographs** | Helsinki City Museum, through [Finna](https://www.finna.fi). [Every photographer, licence and link](CREDITS.md#photographs) |
| **Weather** | Finnish Meteorological Institute, open data, CC BY 4.0 |
| **From video to 3D** | [COLMAP](https://colmap.github.io), [LightGlue](https://github.com/cvg/LightGlue), [gsplat](https://github.com/nerfstudio-project/gsplat), [Grounding DINO](https://huggingface.co/IDEA-Research/grounding-dino-base), [Segment Anything](https://huggingface.co/facebook/sam-vit-huge) |
| **Placing the old photos** | [RoMa](https://github.com/Parskatt/RoMa) |
| **On the page** | [Spark](https://sparkjs.dev), [three.js](https://threejs.org), [Fraunces](https://github.com/undercasetype/Fraunces), [Inter](https://rsms.me/inter/) |

Filmed and made by one person in four days, December 2026. AI coding tools were used to write the code and the texts. [All parts, versions and licences](CREDITS.md).

Code: [MIT](LICENSE). Photos, data, the scan and the film keep [their own terms](CREDITS.md).
