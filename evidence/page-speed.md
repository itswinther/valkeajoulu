# Page weight and speed

Measured on Tue 22 Dec 2026, on a copy of this repository with the scene files in place, in Microsoft Edge on a desktop machine. No real phone or mobile network was used.

| What | Value | How |
| --- | --- | --- |
| All files of a first visit on a phone's screen, one year typed | 27,115,833 bytes | Edge at 390x844, 3x, everything fetched in 30 s, files as they are on disk |
| of which the 3D scene | 23,340,368 bytes | the same run |
| First picture on a real phone | not measured | |
| Frame rate on a real phone | not measured | |
| Time to the 3D scene on a mobile network | not measured | |

## Before and after the last round of work

Measured in the evening of Tue 22 Dec 2026 in Microsoft Edge without a window, on a fast machine in a data centre with the network slowed down on purpose. One run each, so small differences may be chance. A phone is slower than this machine: read these as comparisons, not as what a visitor waits.

| What | Before | After | How |
| --- | --- | --- | --- |
| 3D view on screen | 1.96 s | 1.76 s | 390x844, 20 Mbit/s, 50 ms |
| | 1.08 s | 0.88 s | 390x844, 60 Mbit/s, 30 ms |
| The same, from a link to a year | 1.94 s | 1.75 s | 20 Mbit/s, 50 ms |
| | 1.08 s | 0.94 s | 60 Mbit/s, 30 ms |
| Museum photo of 1995, from shown to gone | 5.3 s | 2.6 s | 390x844 |
| Frames a second while snow falls, 2012 | 45 | 60 | 1440x900, processor slowed four times |
| | 60 | 60 | 390x844, processor slowed four times |
| Room kept for splats on a phone | 48 pages | 24 pages | the scan fills 22; a page is 65,536 splats |

## Notes

The scene comes in 22 pieces, fetched as the view needs them. In this run all of them were fetched within the 30 seconds. Text files travel compressed, so a visit costs a little less than the table says.

The first picture is a still of the opening view, so there is something to see before the 3D scene has loaded. Without WebGL2, or when the scene does not load, the still stays and the year's snow is drawn on it.
