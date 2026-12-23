# Where the photographers stood

38 museum photos of the square were tried in the scan: for each, the place, the direction and the lens of the camera were worked out. When they are right, the photo can dissolve into the 3D square building on building.

**29 of 38 photos are right. The page uses 25 of them, and only those**, so every photo on the page dissolves into the view it was taken from. The photos were picked for this: 25 good ones on the page do not mean that any old photo can be placed. The 13 left out, and why, are [below](#tried-and-left-out).

![Three rows: the museum photo, the scan drawn from the same place, and the two mixed half and half](../media/photo-alignment.jpg)

From left to right: the photo, the scan drawn from the camera that was worked out and in the tone the page gives it for that photo, and both mixed half and half. Rows: 1915, Nils Jakob Wasastjerna; 1940, Börje Roschier; April 1982, Volker von Bonin (CC BY 4.0, cropped, and mixed with the scan). Photos: Helsinki City Museum. The Christmas tree is this year's.

## How

1. Details in the photo are matched with frames of the scan's video (RoMa), on buildings, the statue and the lamps.
2. The matched points have a known place in 3D, so the camera's position, direction and focal length can be solved. A few photos were made with a shifted lens; for those the lens's centre is solved too.
3. A camera can be wrong and still fit its own points, so each one is judged by eye on the mixed picture: **right** when the dome, the pediment, the statue or the cornice falls within about 1.5 % of the picture's width, **near** when it is a little further off, **no** otherwise. An AI model did the judging; a person then looked through every year on the page.

`Error` is how far the matched points land from where they should, in pixels of the full photo. It is the solver's own figure. It does not prove that the place is right, and no photographer's position was measured on the ground.

## On the page

| Photo | Year | Matched points | Error, px | How | Verdict |
| --- | --- | --- | --- | --- | --- |
| `5e4d7196` | 1915 | 2703 | 1.93 | shifted lens | right |
| `32a64b29` | 1920 | 2108 | 1.29 | shifted lens | right |
| `651afde8` | 1920–1929 | 2606 | 1.71 |  | right |
| `f436f46a` | 1927 | 3084 | 1 | shifted lens | right |
| `f13e4125` | 1937–1939 | 1955 | 0.98 | shifted lens | right |
| `60776c7e` | 1936 | 1454 | 0.96 |  | right |
| `da0a6a74` | 1940 | 3943 | 1.76 |  | right |
| `aa59e019` | 1950–1959 | 2057 | 2.26 |  | right |
| `2f8d57db` | 1950–1959 | 1316 | 0.92 |  | right |
| `7f8b922f` | 1957 | 2397 | 1.37 |  | right |
| `cabc9583` | 1962 | 1505 | 1.17 |  | right |
| `6e249357` | 1967 | 1426 | 2 |  | right |
| `52676b6a` | 1971 | 962 | 1.72 | shifted lens | right |
| `06b8b6c2` | 1970 | 2661 | 1.13 |  | right |
| `1268843d` | 1971 | 1440 | 2.5 |  | right |
| `14cff3f9` | 1981 | 2909 | 1.17 |  | right |
| `44672f17` | 1982 | 1432 | 3.98 |  | right |
| `8d727349` | 1995 | 3757 | 2.73 | shifted lens | right |
| `a754c4f4` | 1995 | 1516 | 0.66 | shifted lens | right |
| `0c209d85` | 1995 | 1644 | 1.86 | shifted lens | right |
| `72ac8753` | 2000 | 1982 | 3.09 |  | right |
| `8366660b` | 2018 | 448 | 0.6 |  | right |
| `729fd5a4` | 2020 | 3996 | 1.12 | shifted lens | right |
| `c98feab1` | 2022 | 1592 | 2.58 |  | right |
| `1fb0d15d` | 2025 | 4180 | 3.99 | shifted lens | right |

## Tried and left out

| Photo | Year | Verdict | Why it is not on the page |
| --- | --- | --- | --- |
| [`902e539f`](https://www.finna.fi/Record/hkm.902E539F-B28F-4B42-A54A-A3C8246522B8) | 1911 | no | Looks at the south side, where the cleared scan has only fragments of the houses |
| [`3388816e`](https://www.finna.fi/Record/hkm.3388816E-4D08-450D-8A19-3ABEAB954CB1) | 1930 | no | A gap between the houses in the cleared scan, and loose pieces above them |
| [`53a1889a`](https://www.finna.fi/Record/hkm.53A1889A-972E-4B1F-B275-8A88E5407B09) | 1962 | no | Looks at the south side, where the cleared scan has only fragments of the houses |
| [`8dac0170`](https://www.finna.fi/Record/hkm.8DAC0170-457F-44C6-88D5-76223BE1D0B1) | 1990–1999 | no | The cleared scan barely has the houses it looks at, on the south side |
| [`d407a0c8`](https://www.finna.fi/Record/hkm.D407A0C8-C083-4ACE-B49E-8B4F963CBF23) | 1995 | no | The Cathedral about fits, the statue is far off |
| [`15831c66`](https://www.finna.fi/Record/hkm.15831C66-3401-4B56-935E-EFB67ADC0A64) | 2001 | right | A ramp for a snowboard event is being built in front of the Cathedral |
| [`2a173682`](https://www.finna.fi/Record/hkm.2A173682-57F9-4D5E-A61E-0CFDBACD404A) | 2001 | right | A ramp for a snowboard event is being built in front of the Cathedral |
| [`9442698d`](https://www.finna.fi/Record/hkm.9442698D-0246-42C5-ACAB-E74986281568) | 2001 | right | A ramp for a snowboard event is being built in front of the Cathedral |
| [`4bbe8595`](https://www.finna.fi/Record/hkm.4BBE8595-9423-4683-8193-A8CCACCA6077) | 2002 | no | Looks at the south side, where the cleared scan has only fragments of the houses |
| [`8a4d7d16`](https://www.finna.fi/Record/hkm.8A4D7D16-3F96-4AB0-8A73-85D58C7BF3CF) | 2019 | right | A crowd covers the lower half |
| [`fddbe1dd`](https://www.finna.fi/Record/hkm.FDDBE1DD-57C2-496F-BCC8-A44070A0B796) | 2019 | no | Taken from Sofiankatu, south of the square; the scan is empty there |
| [`7852ba94`](https://www.finna.fi/Record/hkm.7852ba94-59a5-46bc-a04a-468db9d944a6) | 2021 | no | Looks at the south side, where the cleared scan has only fragments of the houses |
| [`b40c4bbb`](https://www.finna.fi/Record/hkm.b40c4bbb-0a42-4243-9236-8a62d1448f21) | 2023 | no | Looks at the south side, where the cleared scan has only fragments of the houses |

Loose splats hang in front of some of these places, because nobody filmed from there. When the scan is drawn from a photographer's place, everything nearer than a set distance is left out: 1 m in the pictures of 1915 and 1982 above, 35 m in the one of 1940. The paving, the lowest steps, and parts of the sky, the walls, the tree and the lamps are [filled in, not filmed](scan-quality.md).

The cameras are in [data/photo-cameras.json](../data/photo-cameras.json), in metres in the scan's frame.
