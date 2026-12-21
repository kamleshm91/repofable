# G0 baseline: the rejected build, reproduced

Shots (flask, 227 files, software GL, 1280x720): `docs/img/g0-street.png`, `docs/img/g0-aerial.png`. Audit numbers: `npm run audit:legacy` (see docs/progress.md, R0).

| # | Defect (section 2) | Reproduced by | Status in G0 |
|---|---|---|---|
| 1 | Roads glitch (derived from folders: dead ends, cut-off strips on lawn) | g0-aerial: sand-brick paths stop in bare grass; legacy audit `door-unreachable` 10 / 479 / 2,921 | OPEN, fixed by G1 skeleton |
| 2 | Overlaps (fence, flower beds, bushes; orphan fence; detached chimney; floating plank) | g0-aerial: a fence panel alone on a lawn, chimneys read as separate boxes; audit `prop-in-building` 2 / 40 / 268, `prop-on-road` 19 / 70 / 217 | OPEN, G1 placement + G5 sockets |
| 3 | HUD clutter | g0-street: 9 HUD blocks, 3 overlap the center band, hint bar and buttons cover the view | OPEN, G2 |
| 3b | Clipped "Quality" control | g0-street, bottom right: "Qua" is cut off by the Aerial button | OPEN, G2 |
| 3c | Next dev badge | g0-street, bottom left | FIXED (`devIndicators: false`) |
| 4 | Camera sky / clips into houses | g0-street: camera is inside the roof of a house (green roof fills the frame) | OPEN, G2 |
| 5 | Flat single-color buildings, same roof color | g0-aerial: ten identical teal roofs; no texture; dark outlines | OPEN, G5 |
| 6 | Hard, black, pixelated shadows | g0-street, g0-aerial: stair-stepped black shadow edges | OPEN, G4 |
| 7 | Flat saturated green ground, no beach | both shots; there is no coast at all | OPEN, G3 |
| 8 | Fireflies in daylight | gate was `night > 0.35`; now `fireflyStrength` (0 until night > 0.55), test over 6:30-17:30 | FIXED + tested |

Scores of the baseline (harsh, 1-10): believability 2, road quality 2, lighting 2, color harmony 3, detail density 2, overlap-free 3, readability 3, charm 3.
