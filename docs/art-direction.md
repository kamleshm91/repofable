# RepoFable — Art Direction

## 1. Style statement
RepoFable is a warm, Pixar-inspired 3D cartoon world: rounded shapes, soft light, saturated but balanced color, and small details that reward close inspection. It aims for the *feel* of a polished animated film, within what a solo developer can build and run in real time in a browser.

We are inspired by the general look of modern 3D animation. We do not copy any studio's characters, props, logos, or recognizable designs, and we avoid naming any film or studio in the product.

Default setting: **European countryside village** (cozy cottages, hills, gardens, stone paths). This is a practical default because it is forgiving for procedural generation and matches the "old town" idea. See `decisions.md`.

Overall mood: **bright, colorful and cozy**, with a warm golden-hour feel.

## 2. Realistic target
What we build: stylized real-time rendering with soft toon-leaning shading, baked ambient occlusion, rounded modular models, warm lighting, and a tight palette.
What we do not build: offline-quality path-traced rendering, hand-sculpted unique buildings, or fur and subsurface effects.

## 3. Readability rules
1. Structure first. Size, height, and color must communicate data at a glance from the aerial view.
2. Silhouettes first. Each archetype must be recognizable by silhouette alone.
3. Detail appears with zoom. Small props only exist at close range.
4. Keep the ground calm. Mid-saturation greens and warm stone tones, so buildings stand out.
5. Reserve strong accent colors (red, orange, bright yellow) for meaningful signals such as construction or warnings.
6. Never let decoration hide a building or a street.

## 4. Palette
Define these as design tokens in `src/world/palette.ts`.

| Role | Colors (hex) |
|---|---|
| Grass | `#7FD639`, `#62C437`, `#9CE85A` (saturated in the visual overhaul, D-027) |
| Stone path | `#D9CFC1`, `#C9BDAA` |
| Water | `#6EC6E8`, `#4FA8D1` |
| Sky (day) | gradient `#BFE6FF` → `#FFF1D6` |
| Sky (night) | gradient `#1B2145` → `#3B2F63` |
| Wood | `#B9835A`, `#8F5E3C` |
| Wall pastels | `#F6E3C4`, `#F2C9C0`, `#CFE3F2`, `#D8EBC9`, `#F5DFA6`, `#E4D3F0` |
| Roof tones | `#E0402C` red, `#2F78E0` blue, `#FF9A1F` orange, `#9A4FBF` purple, `#1FB5A8` teal, `#A8582E` brown, `#FFCC1F` yellow |
| Accent / signal | construction `#F29E38`, warning `#E5484D`, new `#6AD07A` |

Per building, pick wall and roof colors from these lists using the seeded PRNG, and weight the choice by archetype and by district tint so neighborhoods feel related.

## 5. File type → building archetype
This table is what the code does (D-016 in `decisions.md`, `src/lib/layout/style.ts`). Walls take their color from the file's language (`src/world/appearance.ts`), so a district's mix is readable from above.
| File | Archetype | Wall pastel | Notes |
|---|---|---|---|
| Entry point (main/index/app) | hall | by language | Hip or dome roof, clock tower, taller and wider |
| 7 or more floors | tower | by language | Cone, dome or hip roof, steep |
| TSX / JSX | shop | lilac | Awning |
| TypeScript | townhouse | blue | Gable or flat roof, chimney on some |
| JavaScript | cottage | yellow | Gable or hip roof, chimney |
| Python | workshop | green | Gable or flat roof, chimney |
| Docs (md, mdx, txt, rst) | library | cool blue-white | Flat or hip roof |
| Config (json, yml, toml, ini, cfg) | cabin | cream | Steep roof, chimney |
| Everything else | barn | cream | Low, wide roof |
| Collapsed collection of files | library | rose | Added height by file count |

Archetype is chosen deterministically from language, extension and size. Roof color is chosen from the roof tones with a seed from the file id, weighted by archetype. Document any new rule here.

## 6. Modular building kit
Build once in Blender, export as GLB, and assemble procedurally.

Pieces
- Wall segments: plain, with window, with door, with arch
- Corner pieces (rounded)
- Roofs: gable, hip, cone (tower), flat with parapet, dome
- Roof extras: chimney, dormer, weathervane
- Porch, steps, awning, balcony, flower box
- Foundations (stone base) and optional scaffolding set
- Signboard (for district entrances and the town hall)

Rules
- All pieces snap to a 1-unit grid. Wall height = 1 floor = 1.2 units.
- Rounded edges only, no sharp 90 degree hard corners on exteriors.
- Share one material atlas where possible. One or two materials per building.
- Bake ambient occlusion into vertex colors or a shared texture.

## 7. Decor kit
- Trees: three variants (round canopy, tall rounded, pine), puffy foliage, slight sway
- Bushes, flowerbeds, hedges
- Wells, fountains, benches, market stalls
- Fences (wood), lamp posts, signposts
- Bridges (stone arch), small boats
- Rocks, grass tufts (instanced)

Data-driven decor rules (keep in sync with `design.md`)
- Tree next to a building: file has not changed in a long time (needs Phase 10), else tree by seeded rule only in parks.
- Well in a courtyard: a module imported by many others (needs Phase 11), else a well at the town square.
- Sapling: file added within the recent window (needs Phase 10).
- Scaffolding: high churn (needs Phase 10).

## 8. Animals and characters
- Small set only: sheep, chickens, a cat, a dog, a rabbit, a fox, and ducks near water.
- Simple rigs or vertex animation: idle, walk. No complex skeletal animation in the MVP.
- Villagers are optional in later phases, and always original designs.
- Wander along paths using simple steering. Cap counts by quality tier (high: 60, medium: 25, low: 0).

## 9. Interiors
- Dollhouse cutaway: front wall hidden, floors stacked, warm interior light.
- Room templates: study (desk, lamp, shelf), workshop (bench, tools), archive (shelves, scrolls), lounge (sofa, rug). Chosen by function characteristics (for example, long functions get an archive).
- Wood furniture in warm tones, soft rugs, hanging lamps.
- Props reflect data lightly (parameters as items on the desk, length as room size), and each mapping must be documented here once implemented.

## 10. Lighting and rendering
- Key light: warm directional sun (`#FFE6B3`), soft shadows, only for the focused area.
- Fill: cool hemisphere light (sky `#BFE6FF`, ground `#8CCB5E`).
- Materials: `MeshToonMaterial` with a smooth, filtered 7-step light ramp (rounded, no hard bands; D-027). Avoid expensive PBR chains.
- Baked ambient occlusion in assets, plus N8AO (screen-space, `aoRadius` 5 world units) at `high` quality only.
- Shadows: soft, only inside a square of at most 220 units around the camera's target (`SHADOW_MAX_EXTENT`).
- Bloom: subtle, mainly at night for windows and lamps.
- Fog: light distance fog to hide the edge of the world and add depth.
- Day and night: gradual transition, windows light up at dusk.
- Tone mapping: ACES or neutral, tested so the pastels do not wash out.

## 11. Performance budgets
| Item | Budget |
|---|---|
| Building (far LOD) | ≤ 350 triangles (D-022: timber trim and tiled roofs) |
| Building (near LOD) | ≤ 3,000 triangles |
| Tree | ≤ 600 triangles |
| Animal | ≤ 1,500 triangles |
| Whole interior (entered) | ≤ 60,000 triangles |
| Draw calls, aerial view | ≤ 300 |
| Texture memory | ≤ 150 MB total, KTX2 compressed |
| Initial scene download | ≤ 12 MB (GLB with Draco or meshopt) |

## 12. Quality tiers
| Feature | high | medium | low |
|---|---|---|---|
| Shadows | soft, focused area | simple | off |
| SSAO / bloom | on | bloom only | off |
| Animals | up to 60 | up to 25 | none |
| Tree sway and smoke | on | on | off |
| Pixel ratio cap | 2 | 1.5 | 1 |

## 13. Do and don't
Do
- Keep rounded forms, soft light, and warm colors.
- Make every decorative element either meaningful or clearly neutral.
- Test every new asset in the aerial view and at close range.

Don't
- Reproduce any film's specific characters, buildings, or props.
- Use harsh black outlines or photoreal textures.
- Fill streets with props until the structure is hard to read.
- Use red or orange for decoration, since they are reserved for signals.


## 9. Living world rules (Phase 9)
Every data-driven item has one rule, so a viewer can learn to read it. Placement is deterministic (hash of the folder path, never `Math.random()`), never on a house, a nested district or the square, and capped by tier.
| Item | Rule (source in code: `src/world/decor.ts`, `life.ts`) |
|---|---|
| Fountain | One in the square, always. |
| Market square | Walk world (D-086): a paved round square as big as the clear ground the layout left. One stall per top-level folder (biggest first, as many as fit), with the folder name on its sign. Its goods come from what the folder is: docs are books, tests are remedies, examples are fruit, src/lib is bread, assets are flowers, styles/templates are cloth, CI/config is pottery. How full it is depends on the file count (1–3 rows). Each stall has a seller, and some have a shopper. Stalls stand on the rim facing in, in arcs between the street entrances, which stay open. Inside them are a clear aisle, four benches and planters round the fountain, and festoon posts either side of each entrance. No vehicles or animals in the square. Orbit view keeps the simple ring of stalls. |
| Street vendors | Walk world (D-087, D-088): every folder with files has a vendor on its own street, or on a street along its edge if it has none. The vendor stands on the verge just beyond the footpath on the folder's side, faces the street and shows the folder name on its board. The first vendor is a kiosk of the folder's trade, as in the market, or a treat cart if all the folder's files are in subfolders. The folder gets one more for every 6 files of its own, up to 6, taking turns between ice-cream cart, flower barrow and kiosk. A big top-level folder also gets a treat cart. A seller stands at each, sometimes with a shopper beside it. Spots keep clear of houses, junctions, the market, paddocks, scenery and each other (11 apart). The total grows with the repo's file count: 45% / 30% / 10% of it by tier, at least 24 / 16 / 6 and at most 260 / 180 / 40. Stands use lite geometry, about 2k triangles each. The ring road (D-089) is lined, all the way round its outer verge, with kiosks, treat carts and three shows: a striped puppet theatre, two street musicians (drum and accordion) on a rug, and a juggler on a round stage. Each show has an audience of 3–5 people at its front corners, leaving the middle open so it can be seen from the road. There is one spot every 24 units of ring, at most 110 / 72 / 20 by tier, each named after the nearest top-level colony. |
| Traffic lights and zebra crossings | Walk world (D-089). A junction gets lights where two two-lane streets meet (width 10 or more, the ring road included), or at a crossroads on one. Every arm then has white zebra stripes just beyond the crossing street's footpath, a stop line across the incoming lane, and a chunky teal pole on the verge to the right of incoming traffic (the left if the right is crowded). The pole carries a yellow band, a push button, and a dark head on a yellow backboard with visors over three round lamps. Lamps glow when lit and are dim when off. The two axes take turns: 9 s green, 2.5 s amber, then 1.5 s all-red. The drawn lights and the traffic share one clock and one timing. |
| Crossroads monuments | Walk world (D-089): on a corner of each crossroads, on a round flower bed facing the junction, with the name of the widest street's folder on a cream plaque. tests/specs get a clock column, docs/examples a fountain, src/lib/core/app a bronze founder on a stepped plinth, and other folders a seeded choice that may also be an obelisk with a gold tip. At most 24 / 14 / 5 by tier. |
| Trees, hedges, fences | Groves along each district's edges, about one per 44 units: a large tree between two hedge bushes, a hedge row with fence runs, or a pair of large pines. A grove is planted whole or not at all. A folder named test, tests, spec, specs, `__tests__` or e2e gets only pines. |
| Well | One in each folder named utils, util, utilities, shared, common, lib, helpers, core or internal (shared code). |
| Flowerbeds | Three in each folder named docs, doc, documentation, examples, example or samples. |
| Cobblestone roads | The layout's street segments: a pale road with a kerb line either side, on top of the sandy yard of the folder that holds them. Straight only; curves were skipped. |
| Animals | Walk the streets and the square back and forth (a pure function of time, so deterministic); 60 / 30 / 0 on high / medium / low. |
| Chimney smoke | Three rising puffs for a stable subset of chimneys: 200 / 100 / 0. |
| Swaying trees | Vertex sway on trees and bushes (GPU only), phase from position. |
| Clouds | 14 / 8 / 4 drifting clouds. |
| Night | HUD toggle eases lights, sky and fog to night over about 1.5 s; windows glow (visible where near detail is on). Lamps do not glow yet. |
Not done: saplings and mature trees need file age, which arrives with the Phase 10 history data; ambient sound (optional) was skipped; water movement is limited to the fountain's static water.

## 10. History visuals (Phase 10)

> **Removed (D-040).** The commit-history feature, its slider and its visuals were taken out of the product; this section is kept as a record only.
| Visual | Meaning |
|---|---|
| House missing | The file did not exist yet at the chosen commit. |
| Sapling (small, growing house) | Added within the last 4 commits; it grows to full size over those commits. |
| Scaffolding | Changed at least twice in the last 10 commits up to the chosen one (high churn). |
| Moss on the walls | Stood before the window and no commit in the window touched it (old and stable). |
Files that were deleted are not drawn: the town is the layout of the current commit, and a deleted file has no lot in it. The slider only hides, scales or tints houses, so nothing moves.

## 11. Dependency visuals (Phase 11)
| Visual | Meaning |
|---|---|
| Blue arched bridge | From the selected file to a file it imports. |
| Orange arched bridge | From a file that imports the selected file, to it. |
| House leaning blue / orange / violet | The file is imported by / imports / both with the selected file. |
| Faint grey-blue arches | "Show all dependencies": every import link, thinned evenly to 4,000 / 2,000 / 600 by tier. |
| Taller or shorter buildings after a scan | Heights and floors now come from real symbol counts (the layout reads `symbolCount`, D-016). |
Bridges are arches, not roads on the ground, so they cross districts without cutting through houses. Imports of outside packages are not drawn.

## 12. Ground and water (visual overhaul, D-027)
Grass is the default ground. The only sand is the layout's street segments (narrow paths) and the plaza. The town stands on a finite rounded island with a sandy rim, in water (`#6EC6E8`) with a pale shore ring; the water runs out into fog that matches the sky's horizon color, so there is no hard horizon line. Camera: 25 degree lens, town view locked to a 50 degree tilt, opening on the main district.

## 13. Building variety (visual overhaul step 4, D-027)
| Rule | Source |
|---|---|
| Roof color | 55% the language tone (JS yellow, TS blue, TSX purple, Python teal, other red), 45% a seeded red, blue, orange or yellow. |
| Wall color | Cream plaster for about 75%, a warm pastel for the rest; docs stay blue-white and collections rose. |
| Roof shape | The layout's shape, except `flat`, which is drawn as a gable (hip for libraries). |
| Roof height | Archetype pitch times a seeded 0.85 to 1.30. |
| Cross-gable, dormer, porch | Seeded, only on houses above a size (cross-gable 8 units, dormer 7, porch 6); never on towers, halls, libraries, domes or cones. |
The grey-box renderer is available with `?models=box`.

## 14. Landmarks (visual overhaul step 6, D-027)
The entry-point file (the town hall) is drawn as a round keep with a rainbow cone roof, rising through the middle of the hall to at least 16 units above its walls, so it is taller than almost every house. The opening camera aims most of the way from the middle of the hall's top-level district to the tower. The tower stands where the treemap puts the entry file's folder, not at the exact center of the town: the folder rule (a file lives in its own district) outranks centering. The market square is at the free ground nearest the center.
