# Scale bible

1 world unit = 1 meter. The code mirror of this file is `src/lib/scale/bible.ts`; `tests/lib/scale` fails if a model or a planned building leaves its range.

| Thing | Size |
|---|---|
| Character | 1.7 m |
| Door | 2.1 m high, 1.0 m wide |
| Storey | 2.8 m |
| Window sill | 0.9 m |
| Main street | 6 m carriageway + 1.5 m sidewalk each side |
| Lane | 4 m |
| Footpath | 1.5 m |
| Lamp post | 3.5 m, one every 12 to 15 m, never a gap above 18 m; also at every intersection, bridge end and the plaza |
| Cart 3 m, horse 2.4 m long, sheep 0.8 m, tree 6 to 14 m | |
| River | 9 m water inside a 26 m band (banks) where nothing is built |
| Neighbourhood buffer | 6 to 10 m of hedge, wall, green or gate between top-level districts |

## Building classes (footprint = width along the street x length)

| Class | Footprint | Storeys | Height |
|---|---|---|---|
| hut | 3.5-4.5 x 4.5-5.5 | 1 | 3-5 |
| cottage | 4.5-6 x 6-8 (about 5x7) | 1-2 | 4-8 |
| townhouse | 5.5-7 x 8-10 (about 6x9) | 2-3 | 7-11.5 |
| hall | 9-11 x 14-17 (about 10x16) | 2-3 | 8-13 |
| manor | 11-14 x 16-20 | 3-4 | 11-16 |
| barn | 11-13 x 18-22 (about 12x20) | 1-2 | 7-11 |
| tower | 6-8 round | 4-7 | 14-22 |
| town hall (entry-point file) | about 10 across | 8-11 | 27-33 |

## Rule: file size never scales a building
File size, symbol count and file kind choose a **class** (`classifyFile` in `src/lib/village/classify.ts`). The footprint is then a seeded value inside that class's range. Plots are sized from the footprint plus yard, so a big file gets a bigger plot, never an overlapping one.

## Legacy models (baseline, see docs/progress.md)
The Blender kit built in M4/M5 was modelled at roughly one third of these sizes (a "hall" is 5 x 4 m) and is stretched by `fitScale` to its lot. Those assets fail the scale test and are listed in `KNOWN_OUT_OF_RANGE` in `tests/lib/scale/models.test.ts`. The list may only shrink: the test also fails when a listed model has been fixed.
