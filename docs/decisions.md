# RepoFable — Decisions

Short records of choices and the reasons behind them, so they do not get re-debated. Add new entries at the bottom. If a decision is reversed, add a new entry instead of editing the old one.

Format: **ID — Title** · Status · Context · Decision · Consequences

---

**D-001 — Project name "RepoFable"** · Proposed
Context: The name came from a brainstorming chat and is a working title, not a researched brand.
Decision: Use "RepoFable" as the working name.
Consequences: Check domain, GitHub org, and existing products before building a public brand.

**D-002 — Mapping: folders = neighborhoods, files = houses, classes = floors, functions = rooms** · Proposed (confirm)
Context: The original idea was folders = houses and files = floors. A folder with many files would become a very tall, unreadable tower, and navigation would suffer.
Decision: Folders become neighborhoods/streets and files become houses. Classes become floors and functions or methods become rooms.
Consequences: Scales to large repos and keeps the aerial view readable. If the original mapping is preferred, update `design.md`, `data-model.md`, and `phases.md` together.

**D-003 — Stack: Next.js + React Three Fiber** · Accepted
Decision: Next.js (App Router) with React Three Fiber and drei, zustand for state, TypeScript strict.
Consequences: The scene is client-only (`ssr: false`). Backend logic lives in Next.js route handlers, so there is no separate backend in the MVP.

**D-004 — Use the git tree API, no cloning** · Accepted
Decision: Fetch the repo structure via the recursive git tree endpoint, fetch file contents lazily, and use a tarball only for the optional deep scan (Phase 11).
Consequences: Fast start and a small server footprint. Symbol counts are unknown until a file is opened or deep-scanned, so early building heights use file size.

**D-005 — Parsing with web-tree-sitter, in the browser** · Accepted
Decision: Parse lazily on the client using WASM grammars, for JavaScript, TypeScript/TSX, and Python in the MVP.
Consequences: No server parsing cost. Must guard against slow parses (worker if over 50 ms).

**D-006 — Deterministic layout from seeded hashes** · Accepted
Decision: Layout and visual variation are pure functions of the repo data, seeded by path hash. No `Math.random()`.
Consequences: Same repo and commit give the same town, which makes snapshot tests and a stable mental map possible.

**D-007 — Layout uses a squarified treemap** · Accepted
Decision: Use `d3-hierarchy` treemap for districts and lots.
Consequences: Predictable, fast, no overlaps. Roads are derived from padding between districts. May feel grid-like, so organic curves are added in the look phase.

**D-008 — Art style: Pixar-inspired, stylized real-time** · Accepted
Decision: Rounded, warm, toon-leaning look with baked AO and modular kit. Not a copy of any studio's designs, and no studio names in the product.
Consequences: Asset production is the main cost. Follow budgets in `art-direction.md`.

**D-009 — Setting: European countryside village** · Proposed (confirm)
Decision: Default to a European countryside setting (cottages, hills, stone paths).
Consequences: Easy to generate procedurally. Other settings (cartoon town, fantasy medieval, modern whimsical) are possible later by swapping the kit and palette.

**D-010 — Visuals first as grey boxes, art last** · Accepted
Decision: Build data, layout, navigation, and code inspection with simple boxes (Phases 1 to 7) before investing in art (Phase 8).
Consequences: Reduces the risk of building beautiful assets for a layout that does not work.

**D-011 — Public repositories only in the MVP** · Accepted
Decision: No authentication or private repos for the first versions.
Consequences: Simpler security model. OAuth can be added after launch.

**D-012 — Retention through history, not just the town** · Accepted
Decision: Time travel, replay, and shareable snapshots are central features (Phase 10), not extras.
Consequences: History data modeling is planned from the start (`HistoryModel`), even though it ships later.

**D-013 — Audience (A: explorers/sharers or B: onboarding developers)** · Accepted
Decision: Primary audience is A (explorers and sharers), chosen by the project owner on 2026-12-21, with the stated aim that the town helps anyone understand a repository's structure. So charm and polish lead, but structure stays legible first (art-direction rule 1), and search, the breadcrumb and the code panel stay first-class for B.
Consequences: Later phases weigh A first (snapshots and time-lapse in Phases 10 and 12), and keep B's tools (search, dependency roads in Phase 11) alive.

**D-014 — File cap algorithm, stats semantics and API error codes (Phase 1)** · Accepted
Context: `architecture.md` said "keep the largest files per folder, add a synthetic collection per folder". A uniform per-folder quota failed on microsoft/vscode (4,591 folders): it kept 0 files and showed only placeholders.
Decision: (1) A folder collapses only when at least 2 files are dropped, since a one-file placeholder saves nothing. (2) The largest per-folder quota that fits `MAX_FILES` is found by binary search, then leftover slots go to the biggest dropped files overall (ties by path). Slots used = individual files + placeholders, so the result is exactly `MAX_FILES` when capped. (3) A synthetic folder has no children and carries preset stats; `folder.stats` is the sum over children (invariant 3 reworded in `data-model.md`). `RepoStats.fileCount` counts all included files, collapsed ones included; `skippedCount` counts only ignore-rule, submodule and symlink skips. (4) Added API error codes `INVALID_URL`, `INVALID_PARAM`, `BINARY_FILE`, `UPSTREAM_ERROR`, `INTERNAL` alongside the four listed in `architecture.md`.
Consequences: vscode becomes 2,794 files + 2,206 placeholders. Layout (Phase 3) must treat synthetic folders as single "collection" lots and must not depend on `fetchedAt`, which changes between fetches of the same SHA.

**D-015 — Parser behaviour and conventions (Phase 2)** · Accepted
Context: `phases.md` leaves several parser details open.
Decision: (1) Parse on the main thread: a 2,000-line file takes about 10 ms (TypeScript 11 ms, Python 8 ms in Node), well under the 50 ms threshold in `architecture.md` section 9, so no Web Worker yet. (2) `parseFile` never throws. A failed parse, an unloadable grammar, or a file with syntax errors that yields no symbols returns `parseStatus: 'failed'` and one whole-file symbol (`name: "(file)"`, `symbolKind: "function"`, lines 1 to the end). Files over the parse cap return `skipped_large` with the same single symbol. Files with recoverable syntax errors keep the symbols that were found and set `syntaxErrors: true` in the result. (3) Only top-level functions, classes, interfaces, types, enums and class methods become symbols. Nested functions, constants, overload signatures and abstract method signatures do not. (4) A React component is a capitalized function or arrow function (also inside `memo()` or `forwardRef()`) that contains JSX. (5) `exported` means: has `export` (JS/TS), public by naming convention (Python), publicly visible (class members). (6) `ImportRef.external` is a syntactic guess until Phase 11 resolves paths against the repo: relative paths and `@/`, `~/`, `#` aliases are internal, everything else is external. (7) Grammar `.wasm` files are committed in `public/wasm` with a provenance README instead of being installed as dependencies. (8) Cyclomatic `complexity` is not computed yet; it is optional in the data model.
Consequences: Phase 7 must handle the whole-file symbol as an "open room". Phase 11 revisits `external` for absolute Python imports and TypeScript path aliases.

**D-016 — Layout algorithm and conventions (Phase 3)** · Accepted
Context: `phases.md` and D-007 say "squarified treemap for districts and lots" but leave the details open.
Decision: (1) Two-level treemap: districts and per-folder blocks first, then lots inside each block. Buildings are centered in their tile and clamped to it, so invariants 5 and 6 hold by construction. (2) The "town square at the center" is the free ground closest to the center (usually a street crossing), with at least 3 units clear (`PLAZA_MIN_RADIUS`). A treemap fills the whole rectangle, so the exact center is normally a building. (3) A fit loop measures real building shrinkage: the town grows as a whole if the 5th-percentile area ratio is under 0.8, and blocks with buildings under 0.4 are boosted individually (12 passes at most). A few buildings can still end up at 40 to 50 percent of their intended area. (4) Lot `rotationY` is 0 or PI only, so `width` and `length` are always world-aligned and overlap checks stay simple. (5) Town hall: the shallowest entry-point candidate, then name priority (`main`, `index`, `app`, `server`, `__main__`), then path. It becomes archetype `hall`, at least 2 floors, 1.2 times the footprint. (6) Footprint side is `clamp(4.5 + 1.1 * sqrt(KB), 4.5, 22)`. Floors are `1 + floor(sqrt(symbolCount))` (max 10) when symbols are known, else `1 + floor(log2(1 + bytes/256) / 2)` (max 8). Height is `floors * 3`. Archetype by language: tsx shop, ts townhouse, js cottage, py workshop, docs library, config cabin, other barn, 7 or more floors tower, collections library. (7) Coordinates are rounded to 3 decimals. `fetchedAt` never influences layout. (8) The Phase 1 file cap now keeps entry-point candidates first (shallowest first, then by size). Without this, vscode's `src/main.ts` was hidden in a "+20 more" collection and the town hall landed on an extension.
Consequences: Only about 10 percent of the town's ground is covered by buildings, because streets and yards take the rest. Phase 4 or Phase 8 can tune street widths if it feels sparse, but any change reshuffles every town and updates the layout snapshots. Renderers must draw districts by `level`, because a district's rectangle contains its nested districts.

**D-017 — Grey-box rendering conventions (Phase 4)** · Accepted
Context: `phases.md` lists what Phase 4 shows but not how.
Decision: (1) Flat layers (ground, district tiles, plaza, labels) have `depthWrite` off and fixed `renderOrder`, so they never z-fight and need no height offsets; districts are drawn parents first by `level`. (2) All district tiles are one InstancedMesh; buildings are one InstancedMesh per archetype with unit boxes scaled per lot, and the instance index is the position in the archetype's lot group. (3) District labels are canvas textures on ground quads in the empty north-edge margin (at most 150 of the biggest districts), so no font is downloaded. (4) Shadows cover a box that follows the camera target (extent 40 to 700 units), because one map over a 4 km town would be unusable. (5) The town is opened from the URL (`?repo=`), so a reload or shared link rebuilds the same town; `?stats=1` shows an FPS meter and `?debug=1` exposes render stats and a layout hash on `window`. (6) Layout runs on the main thread after the model arrives (160 ms for 5,000 lots); no worker yet.
Consequences: Phase 8 replaces boxes with GLB models but can keep the instancing and index scheme. Raycasting 5,000 instances on hover may need a spatial index later.

**D-018 — Navigation model (Phase 5)** · Accepted
Context: `phases.md` asks for click, double-click or scroll-in to go deeper, but only town, district and building exist before Phase 7.
Decision: (1) Focus is a typed value in the store (`town`, `district` with a folder id, or `building` with a file id). `zoomLevel` and `focusId` are always derived from it, and unknown ids are ignored, so stale clicks cannot corrupt state. (2) A click on bare ground goes one level deeper toward the clicked point (the clicked position picks the district, because a parent's rectangle contains its children); double-click goes straight to the deepest district; a click on a house focuses it. Esc, the up button and the breadcrumb go up or jump. (3) Scrolling only zooms the camera. It does not change the level, because changing level from zoom distance can fight with the flight and leave the focus out of step with the view. Revisit in Phase 7 if entering a building by zooming is wanted. (4) Every flight starts from the real current camera pose and is interrupted by any user input, and every end pose passes through `constrain` (above the ground, within distance and pan limits). (5) Outside the focused district, buildings and district tiles fade toward the street color instead of being hidden, so the town keeps its shape. (6) Search covers file names, paths and folder names; symbols join in Phase 6. Root-folder files have no district, so their parent is the town.
Consequences: Phase 6 can react to `focus.kind === "building"`. Phase 7 adds a `room` target.

**D-019 — Code panel conventions (Phase 6)** · Accepted
Context: `phases.md` says to parse on entering a building and attach symbols to the in-memory `FileNode`.
Decision: (1) Parse results live in a session cache keyed by file id (`inspections` in `CodePanel.tsx`), not on the `FileNode`. Layout uses `symbolCount` for floors when it is known (D-016), so mutating the model after the town is built could make a later layout of the same model differ from the first. (2) The panel is open exactly when the focus is a building, so Esc, the up button and the breadcrumb close it, and `selectedSymbolId` clears on any focus change. (3) Code is highlighted with Shiki's JavaScript regex engine (no WebAssembly) and a lazy grammar per language, and turned into plain tokens that React renders as text. There is no `innerHTML` anywhere (a test scans `src/`). (4) Highlighting is skipped above 200,000 characters or 4,000 lines, and at most 10,000 lines are rendered. (5) On narrow screens the panel is a full-screen overlay; from `md` up it is a right-side panel, and the breadcrumb and search shift to stay centered over the visible town.
Consequences: Phase 7 should reuse `inspectFile` and the cache for interiors. A future change that wants symbols in the tooltip must read the cache, not the model.

**D-020 — Interior rules (Phase 7)** · Accepted
Context: `design.md` maps classes to floors and functions to rooms, but not variables, nested symbols, big files or sizes.
Decision: (1) Every symbol is exactly one room, so the room count equals the symbol count in the panel (nested symbols count, the whole-file stand-in does not). A class is a floor: its own "lobby" room first, then its methods in source order. All other symbols sit on a "Top level" floor. Variables and constants are rooms like the rest, not objects in rooms. (2) A floor holds at most 8 rooms; a larger group continues on the floor above and the label shows `(2/5)`, so 300 functions make a tall narrow building (39 floors) rather than one huge floor. (3) Room side is `3 + 0.55 * sqrt(lines)`, clamped to 3 to 9, stretched into a rectangle by a seeded factor from the symbol id. (4) Props: one window (two if exported), one desk per two parameters up to three, a bookshelf if there is a doc comment, a lamp always, all limited by what fits. These rules are the only place props come from. (5) A file with no symbols, or whose parse produced only the whole-file stand-in, is one open room. (6) The interior is placed over the entered house at real scale and the outside box is hidden; other houses it would cut through are hidden too while it is open. (7) A new focus level `room` (symbol id plus file id) sits under `building`. The panel is open for a building or a room, and choosing a symbol in the panel focuses its room, so list, 3D view and breadcrumb stay in step. (8) The whole interior is a single InstancedMesh of boxes; only the entered building mounts one, and it is removed on exit (verified over 100 enter and exit cycles).
Consequences: Phase 8 can restyle the boxes without changing the layout rules. Phase 9 should not add animated props to every room, only to the focused one.

**D-021 — Phase 8 asset route and rendering conventions** · Accepted
Context: `phases.md` plans a Blender kit exported as GLB. The owner asked to install Blender and script it (Blender 5.3.1 was installed with Homebrew).
Decision: (1) The kit is generated by `tools/blender/build_kit.py` into `public/models/kit.glb` (30 KB, 11 meshes: body, five roofs, chimney, awning, clock tower, window, door). Pieces are built in three.js axes in a unit box and scaled per building at runtime. Ambient occlusion is baked into vertex colors by ray casting (32 fixed rays per vertex against the piece and stand-in ground or walls), so the file is identical on every run. Rebuild with `blender --background --python tools/blender/build_kit.py -- public/models/kit.glb`. (2) The kit is not bevelled all round: the body has a one-segment bevel (44 triangles) to stay within the 150-triangle far budget; other pieces are low-poly. (3) The layout still owns each lot's size, archetype and roof shape. Colors and extras (chimney, awning, clock tower, roof height) come from `src/world/appearance.ts` with seeds from the file id, so no layout snapshot changed. Wall color follows the language (a district's language mix is readable) from the art-direction pastels. (4) One shared toon material (four bands) multiplies baked vertex colors by per-instance color; the town is one InstancedMesh per piece type. (5) Near detail (windows, doors) is drawn only for houses near the camera target while the camera is within 260 units, written into two fixed-size instance buffers, and is off on the `low` tier. (6) Tiers follow art-direction section 12: high = soft shadows (2048), SSAO and bloom; medium = shadows (1024) and bloom; low = nothing extra. The tier starts from the device (`?quality=` overrides and locks it), a governor lowers it after two slow 3-second windows under 30 fps and never raises it, and the HUD select locks the choice. (7) `art-direction.md` section 5 listed an archetype table that disagreed with D-016's rules; D-016 is what the code does, so the table was corrected.
Consequences: Draw calls stay about 60 for a 227-file town and 164 for a 5,000-building town at `low`. Phase 9 trees and animals should be instanced the same way and respect the tier table.

**D-022 — Storybook village look, and branch selection** · Accepted
Context: the owner supplied a reference image (cream timber-framed houses, steep tiled roofs in red, blue, orange and yellow, a rainbow-roofed round keep, market stalls, trees, hedges and fences, sandy paths between grass blocks, a vivid blue sky) and asked for the town to look like it. They also asked for a way to change the branch.
Decision: (1) Walls are cream plaster; the roof carries the color, and the language signal moved from walls to roofs (`LANGUAGE_ROOF`: JavaScript yellow, TypeScript blue, TSX purple, Python teal, other red; a fifth of files take the next tone). Docs stay blue-white and collections rose. (2) Kit v2 (88 KB, 17 pieces): the body gets baked timber trim (stone plinth, corner posts, eave beam), gable and hip roofs are tiled with alternating shades, the clock tower became `castle_tower` (round keep, battlements, rainbow cone, flag) used for halls, and new scenery pieces were added: round tree, pine, bush, fence, lamp, market stall. Far-view budget raised from 150 to 350 triangles per building. (3) Scenery is planned in the world layer (`src/world/decor.ts`), not the layout, so layout snapshots stay as they are: positions come from each district's own rectangle and a hash of its path, never from `Math.random()`, and nothing is placed on a house, a nested district or the plaza. Counts are capped per tier (6,000 / 3,000 / 800) and thinning is a stable hash rank, so a smaller budget is a subset of a bigger one. Stalls ring the plaza and lamps sit around it and at the corners of larger districts. (4) District tiles are raised, rounded-corner slabs (one instanced geometry) on a sand street base. A folder that holds sub-folders is drawn as a sandy yard, so its sub-folders show as grass blocks with sand paths between them. (5) Rivers, bridges and water in the reference are not drawn: the repository has no data to drive them (CLAUDE.md: every visual element must be driven by real data). (6) Branches: `GET /api/branches?url=` lists branches (default first, then alphabetical, at most 200, cached 5 minutes); `GET /api/repo` already accepted `ref`. The landing page has an optional branch box with suggestions (free text also takes tags and commits); the HUD has a branch select that reloads the town; `?ref=` is kept in the address so a link opens the same branch.
Consequences: a bug found on the way: bmesh reuses freed slots, so face creation order is not polygon order, and per-face colors must be keyed by face (fixed in `build_kit.py`). Rivers and bridges could return in Phase 9 only if tied to data (for example dependency edges).

**D-023 — Phase 9 living-world conventions** · Accepted
Context: Phase 9 asks for roads, decor with data rules, animals, ambient motion and day and night.
Decision: (1) Decor rules are listed in `art-direction.md` section 9 and live in `decor.ts` (planning) and `life.ts` (motion). (2) Animals, smoke and clouds are pure functions of (plan, time): no per-frame state and no randomness, so the same repo shows the same creatures and tests can sample any moment. (3) Animals walk the layout's street segments back and forth, with a ring around the square as fallback, instead of free steering; this keeps them off buildings by construction. (4) Day and night is a viewing preference in the store (`night`), kept across towns; a module-level `hour` holds the eased value and look, and lights, sky, fog and windows apply it only when its version changes. (5) Tree sway is a vertex shader patch on the kit material, so it costs no CPU. (6) Kit grew to 22 pieces (well, fountain, flowerbed, animal, cloud added). (7) Skipped on purpose: saplings (need history, Phase 10), curved roads, ambient sound, glowing lamps.
Consequences: the CPU cost of all animation measured 0.01 to 0.07 ms per frame in headless Chrome (budget 2 ms); GPU cost is unmeasured here.
