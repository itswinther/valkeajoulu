# How good is the scan

Senate Square was filmed with a phone on two days: Mon 21 Dec 2026 at dusk (14 clips, 700 s) and Tue 22 Dec 2026 at midday (3 clips, 761 s). The Christmas market was on. The page shows the model trained on **both days**, with the market taken away and the ground laid again.

| | Monday | Tuesday | **Both days** |
| --- | --- | --- | --- |
| Frames given a camera | 210 of 600 | 1,128 of 1,199 | **1,524 of 1,595** |
| Splats trained | 1,000,000 | 1,500,000 | 1,500,000 |
| Frames held out of the training | 27, Monday's own | 141, Tuesday's | the same 141 |
| PSNR on them, as rendered | 21.27 dB | 21.08 dB | **20.61 dB** |
| PSNR after a colour correction | 22.85 dB | 22.67 dB | 22.40 dB |
| SSIM / LPIPS, as rendered | 0.789 / 0.354 | 0.832 / 0.242 | 0.823 / 0.260 |

**These scores are for the models as trained, before the market was taken away.** The scene on the page has no score of its own: no frame shows the square empty, so there is nothing to compare it with.

Tuesday's model scores a little better on Tuesday's frames. The page shows the two-day model all the same: it saw more of the square. Tuesday's has no clear houses on the south side; this one has them at least in fragments.

## What is filmed and what is filled in

![Top: the trained scan with the market, and the same view after it was taken away. Bottom: the page's own view, and the same view with everything filled in painted orange](../media/clearing.jpg)

In the page's opening view on a wide screen, 35 % of the picture is filled in: the paving, the lowest steps, and parts of the walls, the tree and the lamps.

| Part | Filmed or filled in |
| --- | --- |
| Cathedral, houses, statue, upper stairs, the tree above 3.4 m | Filmed. No splat was moved or recoloured by this step |
| Stalls, carousel, people, vehicles, a banner on the wall | Filmed, and taken away |
| Paving, streets, pavements | Filled in. Pieces of the real paving, cut from a picture of the ground put together from the same video, and repeated on the square's own grid of light stone bands (3.15 x 3.22 m). The pattern is the square's; a single stone is not where it lies |
| The lower flight of the stairs | Filled in. 31 drawn steps that go on with the slope and colour of those above |
| Walls beside the stairs | The lowest 2 m repeat what is right above. The wall to the right repeats the one to the left |
| The tree below 3.4 m, the lamp posts below 1.3 m | Filled in. Copies of what is right above |
| Two of the four lamps by the statue | Copies of the other two |
| Sky | Filmed where the video shows it. A plain dome closes the rest |

In splats: 726,520 went in, 147,675 were taken away, 45,591 were repeated and 269,561 were laid. 893,997 are on the page (`data/today.json`). The picture of the ground comes from 619 frames and covers 1,741 m2, 1,279 m2 of it seen three times or more. The code is [clear_square.py](../pipeline/scan/clear_square.py); it can be read here but not run, because the trained model is not published.

## What the score means

Every eighth of Tuesday's frames was kept out of the training. The model is then drawn from that frame's camera and compared with the frame, pixel by pixel. PSNR is that difference: 20.6 dB is a typical error of about 9 % of the full brightness range. Higher is better; for LPIPS, which is closer to how a person sees, lower is better.

- **Tuesday and Both days can be compared**: same frames. **Monday cannot be compared with them**: its frames are other frames, in other light.
- **Passers-by count against the score.** People and vehicles were left out of the training on Tuesday's and the two-day model, but they are in the frames the models are scored on.
- The colour correction takes out the phone's changing exposure, which a model cannot know for a frame it has not seen.
- One training run each, so a few tenths of a decibel may be chance.

## Same views, three models, before the market was taken away

![Four views drawn from each model: Monday, Tuesday, both days](../media/scan-compare.jpg)

None of these views is a frame of the video. On the new models the statue, the carousel and the building on the left hold together, and there are fewer streaks in the sky. The ground and the crowd are worse than Monday's, because the people who stood there were left out and little was seen behind them. That is why the ground was laid again.

## What helped the scan

- **Clips solved one by one.** Two attempts to solve all clips together put the statue 13 m from its place while their own error stayed low, because few frames see both the market and the statue. Now each clip is solved alone and joined to the others only when at least 8 of its frames, placed one by one, agree on one position. A clip that fits nowhere is left out.
- **A weaker push towards small, transparent splats.** The trainer's usual strength is 0.01. On 1,010 frames of Monday's video, after 7,000 steps and on the same 127 held-out frames, it gave 20.54 dB, 0.002 gave 22.44 dB and 0.0005 gave 22.61 dB. One run each.

## Smaller print

- 71 of Tuesday's 1,199 frames found no camera that agreed with the others. Of Monday's frames, the two-day model uses the 396 that had been placed before.
- Splats that never cover two pixels were removed before the market was: 726,520 of 1,500,000 stayed. Over 191 held-out frames of both days the score went from 20.77 to 20.74 dB.
- Nothing was measured against a survey of the square. Sizes come from the height the phone was held at, taken as 1.5 m.
- The videos are not published: strangers' faces are in them. The numbers for the scan can therefore not be made again from this repository.
