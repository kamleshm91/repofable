# P0 baseline (2026-12-22, pallets/flask, software GL, low tier)

Screens: `walk-street.png` (walk mode at 10,30) and `orbit-aerial.png` (default orbit view). Taken with the build as of commit `bcdaecb` (legacy treemap layout + R2 village at `?village=1`).

## Defect list (from the brief, with what the shots show)
| # | Defect | Seen in baseline | Planned fix |
|---|---|---|---|
| 1 | Roads follow the folder tree: dead ends, double strips | orbit: long sand strips ending at house walls | P1 street skeleton (restored `src/lib/town`) |
| 2 | Roofs of row houses intersect | orbit: roofs touch in the lower rows | P1 OBB fit with roof overhang |
| 3 | Fence, bed and bush overlaps, props at doors, floating props | orbit: stray fence bits, props on paths | P1 garden grammar + exclusion masks |
| 4 | Chimneys beside houses | orbit: chimney blocks beside roofs | P5 sockets |
| 5 | Flat saturated green ground, faceted bushes | both shots | P1 splat map, P6 foliage |
| 6 | Hard black banded shadows, near-black house backs, flat colours | walk: near black walls, flat dark roofs | P3 lighting |
| 7 | Dusk and night black, lamps do not glow | not shot (day only) | P3 |
| 8 | Dull water, grey shore, no beach | orbit: grey-blue strip | P4 |
| 9 | HUD clutter: help bar covers the character, Quality clipped by Sound, large cards and minimap | walk: all of it, 4 rows of controls | P2 |
| 10 | Next.js dev badge | hidden in the shots by CSS | `devIndicators: false` in `next.config.ts` (needs a dev-server restart to apply) |

Console errors in both shots: 0. FPS not measured (software rendering).
