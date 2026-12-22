# S6 review (flask, medium tier, software GL)

Reference: `docs/reference/1797921742018_image.png`. It is the "before" capture: it shows the defects of the brief (olive roofs, ochre walls, near-black shadow sides, brown specks in the sky, flat neon grass) together with the identity to keep (chibi courier with teal beanie, location chip, round minimap, cobble path with a dark edge, rail fence, crates). Rounds put the reference on the left and the current shot on the right: `round-1.png` (street-a, street-b, street-c, street-d, plaza, aerial, dusk-a, dusk-b) and `round-2.png` (east-lane, east-lane-dusk, pier, harbor-aerial, market-low, plaza-night, east-street, west-street). Raw shots in `docs/review/s6/`.

| Criterion (1-10) | Round 1 | After fixes | Notes |
|---|---|---|---|
| Style fidelity (identity kept, defects gone) | 8 | 8 | courier, HUD, cobble, fences kept; olive/ochre/black gone |
| Shape appeal | 8 | 8 | chunky houses, smooth canopies; boats and stalls are simple primitives |
| Color harmony | 7 | 8 | grass was neon; painted patches and softer saturation |
| Lighting and shadow color | 6 | 7 | shadows lifted and cool; night plaza still reads grey-blue stone |
| Composition and density | 6 | 8 | streets widened (D-070), market ring, one continuous lawn |
| Life | 8 | 8 | villagers, vehicles, boats, butterflies, birds, petals |
| Cleanliness | 6 | 7 | camera inside a pine (fixed with a foliage-only cutaway); trike can spawn beside props; very large butterflies and bulbs when they pass the camera |

Two criteria stay under 8 (lighting at night, cleanliness). Each got one fix iteration; the rest is logged as follow-ups below, not claimed as solved.

Style stats against `docs/baseline/style` (street-a..dusk-b): saturation fell 0.09 to 0.17 (ground pastelled on purpose; street-d, aerial and dusk-b are past the +-0.12 tolerance), value rose 0.03 to 0.15 (shadow fill; plaza and dusk-a are past +-0.10), 5th-percentile luma rose everywhere except street-a (0.231 to 0.203), dusk shadows 0.008 to 0.102. The largest flat region rose in street-b (0.12 to 0.27) and aerial (0.17 to 0.27): the roomy layout has more open lawn.

Follow-ups: night plaza warmth, trike spawn clearance from props, butterfly size near the camera, triangle count (medium tier 1.13 M at V1 to 1.78 M now: fences, foliage, string lights, boats; needs a profile on real hardware).
