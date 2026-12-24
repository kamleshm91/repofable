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

**D-024 — History and time travel (Phase 10)** · Accepted
Context: `phases.md` asks for `/api/history`, a slider with replay, wear visuals and sharing, and says layout uses the full-history layout.
Decision: (1) GitHub gives file lists only per commit, so history costs one API call per commit. The window is the latest 100 commits by default and 500 at most (`?limit=`), fetched six at a time, cached for a day per repo, commit and window; the timeline is only fetched when the visitor opens it. `truncated` says older commits exist. (2) The town stays the layout of the viewed commit (D-016 is untouched); deleted files have no lot, so they are recorded (`removedAt`) but not drawn. A "full-history layout" would need a different layout per repo and was not built. (3) History is keyed by file path, not file id, so it does not depend on the repo model's ids; `fileStats` was added to `HistoryModel`. A file never added inside the window has no `firstSeen` and counts as standing from the start. A rename is a removal plus an addition that keeps the old first-seen index. GitHub reports at most 300 files per commit, so a huge commit (such as an initial import) can undercount. (4) The slider changes only `timeIndex` in the store; `timeView.ts` turns (history, time) into per-lot growth, scaffolding and moss, and the renderer hides, scales or tints instances, so no house moves. (5) The address carries `t` (commit index) and `f` (focus: `b:` building or `d:` district); the Explorer keeps them in step with `replaceState`, and opening such a link restores repo, branch, time and focus. A room focus is shared as its building. (6) PNG export renders the scene once more on request (without post effects) rather than keeping the drawing buffer on every frame.
Consequences: the contributors-as-villagers option was skipped. A scaffolding piece was added to the kit (23 pieces).

**D-025 — Deep scan and dependency links (Phase 11)** · Accepted
Context: `phases.md` asks for an optional server-side scan of the source archive, import resolution, links between buildings and a code-health overlay (optional).
Decision: (1) `GET /api/scan` downloads GitHub's tarball for the commit, streams it through gunzip and a small tar reader (`src/lib/scan/tar.ts`, no new dependency; handles ustar prefixes, pax and GNU long names), and parses each supported file the model knows with the same tree-sitter parser, one file in memory at a time, handing the event loop back every 50 files. It returns `loc`, `symbolCount` and resolved imports per path (about 350 KB for 530 files, 800 KB for 1,700). Concurrent requests for one commit share one run and the result is cached for a week. Measured live: flask (83 files) 1.6 s, vuejs/core (529) 4.8 s, django (1,732) 6.9 s. (2) The scan runs only when the visitor clicks "Deep scan" and never blocks the page: the request is asynchronous and the town stays usable; the one main-thread step is laying the town out again, as at load. (3) `applyScan` returns a copy of the model with the real values and keeps every id, so history, focus and shared links still match; the scan must be for the same commit or it is refused. Layout stays deterministic: the same model plus the same scan is the same town (tested), and it is a different town from the unscanned one, because heights and floors now follow real symbol counts. (4) Imports resolve against the model's files: relative JS and TS imports (extensions, `index` files, TypeScript's `.js` for `.ts`), the `@/` and `~/` aliases (to `src/` when there is one), Python relative imports, and absolute Python imports against the repo root or `src/`. Anything else, such as npm packages, stays external and is not drawn (no "outside world" gate). Monorepo workspace package names (`@vue/shared`) and tsconfig path maps other than `@/` are not resolved. (5) Links are drawn as arches, thick for the selected file and faint for all (a toggle), with connected houses tinted, plus a card listing what the file imports and what imports it; clicking an entry jumps to it. (6) Skipped: the code-health overlay (optional).
Consequences: a repository truncated into collections cannot link files inside a collection. Phase 12 should decide whether to scan automatically for small repos.

**D-026 — Launch polish and deployment readiness (Phase 12)** · Accepted
Context: Phase 12 asks for onboarding, accessibility, a performance pass, clear error states, analytics, rate limiting, a persistent cache, a deploy and a README with screenshots. A deploy needs the owner's hosting account and token, so the app was prepared but not deployed.
Decision: (1) Landing: example cards with one-line notes, a "how to read the town" legend, optional feedback link (`NEXT_PUBLIC_FEEDBACK_URL`). (2) Onboarding: three dismissible hints, each shown once and remembered in `localStorage` (the first look, the first house, the first room), and a `?` controls overlay (Esc closes it before it climbs a level). (3) Accessibility: a visible focus ring, the scene wrapped in a labelled `role="img"` (the search box is the keyboard route through the town), `prefers-reduced-motion` honoured (camera jumps, no animals, smoke, clouds or sway; CSS transitions off), contrast fixed on the green buttons. (4) Failure states: a boundary around the scene explains a missing WebGL or a crash and offers reload or a new repository; an empty town shows a message. (5) Server: a per-client token-bucket rate limit per route (in memory, so per instance), a cache that never fails a request when the disk is read-only (temp dir on Vercel), and basic security headers. (6) Analytics are Plausible, cookie-free, loaded only when `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` is set. (7) Skipped on purpose: KTX2 (the scene has no textures) and meshopt or Draco (the 140 KB kit is already small; draw calls were measured in Phase 8 at 61 to 164), a persistent shared cache (the `Cache` interface is ready for one, see `docs/deploy.md`), a demo video.
Consequences: the project still needs, from the owner, a hosting account, a `GITHUB_TOKEN` and a decision on a shared cache and global rate limit before a public launch.

**D-027 — Visual overhaul toward the cozy-village reference** · Accepted
Context: the owner supplied a reference (saturated isometric-feeling village on a rounded island) and asked for a seven-step overhaul, committed step by step. The town looked like grey boxes in large empty lots.
Decision (steps 1 to 7): (1) Camera: FOV 25 (`FOV_DEGREES` in `camera.ts`, also used by `framing.ts`), the town view is locked to a 50 degree tilt (`TOWN_POLAR`; the controls' polar limits are lifted only during a camera flight and while an interior is open, so dollhouse views still work), distance is clamped from 12 units to a maximum that fits the whole town at that lens, and the first view frames the main district (the top-level folder holding the most buildings, `mainDistrict`) while the home pose, Esc and the root breadcrumb return to it. (2) Lot fill: a building is scaled so its footprint covers `LOT_FILL` (70%) of its treemap tile, within what fits, never below a 4.5 unit side (`MIN_FOOTPRINT_SIDE`) and never above 1.8 times its intended side. The fit loop still reads the old shrink ratio, so the town's size logic is unchanged. Still deterministic (no randomness added). Town-wide building coverage went from about 10% to about 26% (streets and block margins are the rest). Layout snapshots were regenerated on purpose.
(3) Ground: grass is the default. The old sand base and sandy parent yards are gone; the layout's street segments are the only sand, drawn as narrow paths (`Roads.tsx`). District tiles are thin grass patches (tint varies a little per folder). The town stands on a finite island (`island.ts`: rounded rectangle, corner radius 20% of the shorter side, margin sized so no town corner is in the water; one extruded mesh with grass on top and a sand beveled rim), surrounded by a water plane with a pale shore ring. The green horizon plane is gone: water runs out to the fog, whose color is the sky's horizon color (and eases to night with the sky), and the sky dome is the gradient behind it. The camera near plane went from 1 to 4 to keep flat layers from z-fighting at distance.
(4) Models: no third-party kit was added; the kit stays our own Blender script (`tools/blender/build_kit.py`, so no license to track), now 25 pieces with a `dormer` and a `porch`. Variety comes from assembling pieces, all seeded by the file id and kept out of the layout so snapshots do not move (`appearance.ts`, `pieces.ts`): the layout's `flat` roof is drawn as a gable (a hip for libraries) because a flat roof looked like an open box; roofs are chunkier (pitch by archetype times a 0.85 to 1.30 jitter); 55% of roofs take the language tone and the rest a cheerful red, blue, orange or yellow; a quarter of walls take a warm pastel; houses over a size may get a cross-gable, a dormer (its own small gable roof) and a porch. Bodies keep the full lot footprint, because hover, windows, doors and interiors rely on it, so there are no side wings. All pieces are still one InstancedMesh per piece type. The plain renderer stays as a fallback: `?models=box` (store `buildingModels`) draws each lot as a grey box with a flatter box roof in two draw calls, with the same hover, click, fade and history behaviour.
(5) Materials and light: the toon ramp is now seven filtered steps instead of four hard bands (smooth shading, same material class, so the tree-sway patch is untouched); the palette's grass, roof tones, foliage and sky are more saturated; SSAO is replaced by N8AO on the `high` tier (the quality flag `ssao` is now `ao`), bloom stays on high and medium; shadows keep the warm key light and cool hemisphere fill but their box is capped at 220 units (about the focused area) with a softer edge (`shadow-radius`). `PCFSoftShadowMap` no longer exists in three 0.187, so soft edges come from the PCF radius.
(6) Landmarks and decor: the hall's `castle_tower` piece is centered in the hall, wide (0.8 of the footprint's short side) and at least 16 units tall above the walls. It cannot be at the town's exact center: measured on fixtures and real repos the entry point lands 0.57 to 0.76 of the way from the center to the corner, and moving it would put a file outside its folder's district, so the camera opens on the hall's top-level district aimed at the tower instead (`mainDistrict`). The square searches larger clear radii (9, 7, 5.5, 4.5, 3) near the center, the world draws it at the radius of the clear ground (`plazaRadius`) with a fountain, 4 to 8 stalls sized from ring spacing, and 4 lamps. Scenery became groves (see art-direction section 9) with large trees (round scale at least 1.5 times, pines at least 1.2), planted whole or not at all, and lamps dropped from about 12 per square plus 2 per district to 4 plus 1 per top-level district. The stall canopy and the shop awning were wound inside out in `build_kit.py` (their top faces were culled, so stalls looked like dark boxes); both are fixed and the kit rebuilt.
(7) UI: the faded History, Share link and Save PNG buttons and the search placeholder were light panels with no text color of their own, so under a dark OS theme they inherited the near-white page foreground (`rgb(237,237,237)` on 80 to 95% white). They now use solid white, `text-slate-900` and a border; the search box has `placeholder:text-slate-600`; the other overlay panels (HUD, breadcrumb, history bar, dependency card) name `text-slate-900` too. A test guards the three buttons and the search box.
Consequences: buildings grow in roomy tiles, so heights and widths are less tied to file size than before; the relative order inside a block is kept because tile area follows size. Data model unchanged.

**D-028 — Walk mode becomes core; streamed world** · Accepted
Context: the owner asked for a walkable, Pixar-inspired village streamed around a character, replacing "walk mode" as out of scope.
Decision (one line each): mapping stays folders = neighborhoods and streets, files = houses, classes = floors, functions = rooms. Setting is a storybook European countryside. Audience is explorers and sharers; search, code panel and map stay. Layout, data model and determinism are unchanged. Rendering is streamed by 32-unit chunks in rings (near 0-1, mid 2, far 3, skyline beyond) with hysteresis and a per-frame time budget. The old triangle budgets are superseded by: near house 15k (hero 60k), mid 3k, far 300, tree 4k, animal 8k, character 20k, interior 200k, scene about 3M tris and under 600 draw calls. The character is an original courier with a satchel. The three cottage GLBs in `blender/` stay as drafts: A is kept, B and C are reworked. Autonomous mode: ambiguities are resolved by judgment and logged here.
Consequences: the orbit explorer stays as the "aerial view". `docs/art-direction.md` budgets (section 11) are historical for the box kit.

**D-029 — Walk scale and M1 shortcuts** · Accepted
Decision: layout houses are 5 to 20 units wide (orbit-view scale), so the walker is driven and drawn at 2.2 times a real person (`PLAYER_SCALE`); the layout and its snapshots are untouched. M1 uses grey boxes, a flat ground and no fade-in or skyline ring; those arrive with M3 and M4. Walk mode is opened with `?walk=1` until the orbit view is retired to an "aerial" toggle. Chunks near the far ring edge include empty ones (no lots), which cost a group but no draw call.

**D-030 — Courier character and M2 controls** · Accepted
Decision: the character is "the courier" (`blender/scripts/character.py`): big round head, soft teal cap with a leaf, scarf, satchel with scrolls, 4,000 triangles, 11 bones with rigid skinning (parts weighted 100% to one bone, joints hidden by overlapping spheres), 8 looping or one-shot clips (idle, walk, run, jump, wave, look, sit, interact) exported inside an uncompressed GLB (295 KB; Draco is skipped for skinned meshes). Cap and scarf use the accent slot so they can be recolored later. Controls merge keyboard, gamepad, touch stick and click-to-walk into one `Intent` (`walk/input.ts`); any manual input cancels a click walk. Camera is pulled in by `cameraClearance` (a march along the view ray against footprints), eases out slowly, adds a small FOV kick and sway when running. Sound is synthesized (no files), off by default. Idle fidgets (look, then wave) are cyclic, not random. Player scale is now 2.4 (`PLAYER_SCALE`).
Consequences: foot sliding is not tuned (walk clip speed is 4.5 u/s, `timeScale` follows speed). Jump-over-obstacles is a plain hop, not obstacle-aware. Animations are not retargeted to the animals yet.

**D-031 — M3 world: terrain, water, hills, and reuse of the orbit renderers** · Accepted
Decision: (1) Walk mode reuses the orbit renderers that are already whole-town and cheap (sky dome, day and night, island and shore, district tiles, plaza, roads, labels, decor, life, kit buildings, N8AO and bloom), and streams only buildings: chunks in rings 0 to 2 hand their lots to `Buildings` (rebuilt at most every 150 ms), ring 3 draws instanced colored boxes. (2) The town and island are flat (`terrainHeight` is 0 there) so layout stays deterministic and buildings stand on level pads; a 70-unit moat is a seabed, and beyond it rolling seeded hills rise toward the horizon with a patchy forest of 1,600 instanced pines (`Hills.tsx`, `terrain.ts`). So "terrain following" is in place (`groundHeight`) but has nothing to follow until the player can leave the island. (3) The "winding river" is the water around the island, not a river through town: a river would cut through lots the layout has already placed. Bridges for imports stay as the existing arches. (4) Water is one quad with a shader: ripples, foam along the real shore distance, fog and night dimming. (5) A cheap tower stands in for the town hall when the player is more than 220 units away. (6) Fog runs 170 to 640 units. (7) Scenery now blocks the player (`decorFootprints`: trees, hedges, fences, lamps, wells, stalls, fountain; flowerbeds are walk-through). (8) `PLAYER_SCALE` is 3.2, and gait speeds come from stride length (`WALK_CYCLE_SPEED`, `RUN_CYCLE_SPEED`) to reduce foot sliding.
Consequences: mid-ring chunks look the same as near ones until M4 adds real mid LODs. Clouds, fireflies, rain puddles and god rays are not done. Grass blades and flowers near the player are not done.

**D-032 — M4 building kit: Blender archetypes, GLB instancing, no mid LOD** · Accepted
Decision: (1) `blender/scripts/buildings.py` builds 8 archetypes (townhouse, barn, hall, workshop, library, shop, cabin, tower) with 3 variants each, plus the town hall; cottages stay in `cottage.py`. That is 3 variants per archetype, not the 6 the brief asked for; cabin a and c and townhouse a and c are close to identical (known gap). (2) Each asset is a Draco GLB with one shared vertex-color material; `COLOR_0` is albedo times baked AO and `_SLOT` (0 fixed, 1 wall, 2 roof, 3 accent) lets three.js multiply per-instance wall, roof and accent colors from the lot's style. (3) `GlbBuildings.tsx` draws one InstancedMesh per asset and level; the variant is chosen from a hash of file id and style seed, the scale fits the lot footprint within 2.6 to 4.2 (`buildingKit.ts`), and the entry lot gets the town hall. (4) Rings 0 and 1 use the near model, ring 2 the 32-triangle far silhouette; there is no 3k mid LOD (near is at most 6.4k triangles, so it was not worth the build time). (5) `?models=box` keeps the old procedural kit and grey far boxes. (6) `PLAYER_SCALE` drops from 3.2 to 2.4 because the new houses are a real size relative to the courier. (7) The Draco decoder is vendored in `public/draco/` and excluded from lint.
Consequences: houses in the orbit view (non-walk) still use the old kit. Variants are 3 per archetype. Sockets (door, chimney, sign, window light) exist in the GLBs but are not used by the client until M6.

**D-033 — M5 nature, props, animals and life in walk mode** · Accepted
Decision: (1) `blender/scripts/nature.py` builds 26 GLBs in the courier's scale: 3 oaks, 2 pines, 2 bushes, flowerbed, 2 rock groups (not placed yet), lamp, well, bench, fence, stall, crates, fountain, signpost (not placed yet), haystack, cart, windmill and its blades, and sheep, dog, cat, hen. All are 42 to 708 triangles (budgets were 4k tree, 8k animal). (2) `PropLayer` turns the existing decor plan into these assets (`decorToProps`) so positions and collision footprints stay the same, adds benches round the square and crates, haystacks and carts by shops and barns (`planExtras`), and one windmill on the island rim (`planWindmill`, seeded, clear of lots) whose blades turn. (3) Animals keep the pure `planAnimals` routes; `Animal.species` picks the GLB, `Herd` moves them (hop and waddle, no skeletal rig). Hens were added to the coat table, which shifts which animal gets which coat. (4) Chimney smoke now comes from each GLB's `socket_chimney` (`CHIMNEYS`, `chimneyWorld`). (5) Building material has a cutaway: fragments between the camera and the courier are discarded, so a wall behind the courier never fills the screen. (6) Foliage sways in the vertex shader.
Consequences: animals are rigid models, not rigged; rocks, signposts, grass blades and fireflies are not placed; the orbit view still uses the old decor kit. Birds, fish and butterflies are not done.

**D-034 — M6 walkable interiors, books, search-teleport, aerial toggle** · Accepted
Decision: (1) Going through a door (F within 3.6 courier-scales of a building's `socket_door`) opens that file's interior as a gallery stage at x = 3000, far from the town, built from the same `layoutInterior` rooms: each floor (class or "Top level") is a row of rooms opening onto a corridor, the entrance is on the south wall, all sizes scaled by the courier's scale. The orbit view's cutaway dollhouse is unchanged. The stage is one InstancedMesh of boxes plus a ceiling that casts no shadow; collision is its walls, desks, shelves and lecterns. (2) Every room has a lectern with a book; F at a book focuses that room, which opens the existing code panel on that symbol. Esc or the panel's close button returns to the world (in walk mode `goUp` goes straight to the town). (3) Chunk streaming stays centred on the door while the courier is inside, so leaving shows no pop-in. (4) Search and breadcrumb picks teleport: the courier appears in front of the file's door (or on the street nearest the folder) and focus returns to the town. (5) V or a button toggles an aerial view: the camera rises and looks down; the courier stays walkable and the cutaway keeps them visible through roofs. (6) The building material discards fragments between the camera and the courier.
Consequences: no stairs and no per-floor vertical stacking (floors are rows); rooms are plain boxes with a handful of props, not the kit furniture; the interior has no ambient life; the code panel is the 2D panel, not an in-world book texture; the book is a prop, not an animated open book. Needs manual check: gamepad and touch interaction (the on-screen prompt is clickable), real-GPU frame rate.

**D-035 — M7 night, history wear, share links, quality tiers** · Accepted
Decision: (1) Night (the existing toggle, or `n=1` in a link) lights window glass and lamp lanterns: the GLB shader flags fixed-color vertices that are pale blue or gold and adds an emissive scaled by the hour (`glow`); 70 fireflies drift around the courier after dark (a repeating 110-unit cell, so they cover the whole town for free). There is no automatic day cycle: night is a toggle. (2) The history slider drives the GLB buildings: houses not yet built are hidden, growing ones are small, untouched ones are mossy (wall tint mixed with moss). Scaffolding and saplings from the orbit view are not drawn in walk mode. (3) Share link: `p=x,z`, `r=yaw` and `n=1` are kept in the address bar (inside a building, the door the courier came through); parsing and writing are pure (`shareLink.ts`). Quality is not part of the link. The history position is not either. (4) Quality tiers gain a ring scale (1, 0.8, 0.6 of 48, 96 and 160 units); a tier change applies to the running planner. The existing frame-rate governor (warm-up, 2 slow windows, never raises) is the auto benchmark, with the initial tier from device class (touch, narrow screen or 4 or fewer cores start on medium). (5) Mobile: the joystick and jump button exist, the door prompt is tappable, the long controls hint is hidden on small screens.
Consequences: real-device frame rates and thermal behaviour are not measured (needs manual check on a phone and a mid laptop: open `?walk=1&stats=1` and watch fps and the tier). The governor can only lower the tier within a session.

**D-036 — M8 polish and honest status** · Accepted
Decision: (1) Walk-mode shadows use a larger normal bias (0.3, bias -0.0008): the walk world is several times bigger than the orbit one and the old values showed moire stripes on walls. (2) Debug draw-call counts now cover the whole frame (`autoReset` off, reset once per frame), because post-processing made the old counter report the last pass only. (3) Rocks now sit at the foot of about one tree in five. (4) Search teleport stands 2.2 courier-scales in front of the door itself, so the Enter prompt is always in reach. (5) README gets four walk screenshots; the town hall close-up was dropped because the 52-unit-tall hall fills the frame and the camera is pressed against it.
Not done, in order of importance: a third variant that really differs for townhouse and cabin, and 6 variants per archetype (3 built); rocks are placed but signposts are not; no scaffolding in walk mode; no automatic day cycle, clouds check, god rays, depth of field or colour grading; no skeletal animal rigs; interior is boxes. Frame rate on real hardware, memory and thermal behaviour were never measured (only headless software rendering).

**D-037 — Six variants per archetype** · Accepted
Decision: every archetype now has 6 variants (a to f), 55 buildings with the town hall, so a file's house is one of six by seed. New: townhouse c (striped awning, wider), d (bay window), e (hip roof), f (tall, two chimneys); townhouse b's balcony is now attached; cabin c (long, no porch), d (steep A-frame with porch), e (long low), f (loft with balcony); barn d (two silos), e (stable sheds), f (cupola and weathervane); hall d (tower at each end), e (arched porch), f (round turret); workshop d (forge chimney, anvil), e (cart shed), f (hay loft hoist); library d (dome), e (side wings), f (bell tower); shop d (double awning, lamp), e (flag, barrels), f (bakery chimney, sacks); tower d (wooden lookout), e (lighthouse), f (square, battlements); cottage d (steep, porch), e (long, outside chimney), f (dormer and porch). `tools/gen_assets.py` regenerates `src/world/assets.ts` from the GLBs. This resolves the variant gap in D-032 and D-036.
Consequences: variants differ in silhouette and features, not yet in interior or window layout. Hall d's towers stand on the roof edge, barn e's sheds are small; both are about 7/10.

**D-038 — Signposts and scaffolding in walk mode** · Accepted
Context: the last two items of the "not done" list in D-037 that were cheap and visible.
Decision: (1) `planSignposts` (pure, seeded by folder id) plants one signpost per top-level district (at most 40) at the verge of the nearest street, trying both sides and keeping the first spot clear of every lot; it faces the street and takes its accent colour from the district tint. It has a small tree-kind collision footprint. (2) `scaffold.glb` (240 triangles, unit frame with poles, rails, planks and braces) is drawn round near houses that are "hot" at the slider's moment (changed at least twice in the last ten commits), stretched to 1.25x the house footprint and 0.95x its height; one instanced draw. It appears only while the history slider is open. `walkStats.scaffolds` counts them.
Consequences: browser check on flask (software GL): 5 scaffolds at commit 41 of 100, shown round a house in the aerial view; no console errors. Signposts are covered by unit tests (deterministic, never inside a lot) but were not looked at in a screenshot. Still not done: automatic day cycle, clouds, god rays, depth of field, colour grading, skeletal animal rigs, detailed interiors; real-GPU frame rate is unmeasured.

**D-039 — Day cycle, sky clouds, sun and god rays in walk mode** · Accepted
Decision: (1) Walk mode runs a clock (`hour.tod`, 360 real seconds per 24 hours, starts at 09:30). `nightAt(tod)` gives darkness (dusk 17:00 to 19:30, dawn 05:00 to 07:00) and feeds the existing `lookAt`, which now also warms the sky, fog, sun and clouds at twilight (zero at both ends, so the plain day and night looks are unchanged). The key light follows the sun on its path (`lightDirAt`, floored above the ground so shadows stay finite) and swings to a fixed moon at night. The HUD has a "Day cycle" toggle; the manual day/night button stops the clock; reduced motion freezes it; a link with `n=1` opens at fixed night; the share link writes `n=1` when the clock shows night. Orbit mode is unchanged. (2) `SkyClouds`: 10 to 20 seeded cloud banks (5 squashed spheres each, one InstancedMesh), 110 to 190 units up, wrapped round the courier, drifting on the wind, ignoring fog, coloured by the hour; the old low clouds are skipped in walk mode (they were hidden by fog). (3) `SunSky`: sun and moon discs on the sky; the sun disc is the source for `GodRays` (postprocessing) on medium and high tiers, hidden (no rays) when the sun is down. Low tier has no composer, so no rays. (4) Holding R tips the camera up to the sky (the walk camera had no pitch), since the sky was a thin strip otherwise.
Consequences: browser check on flask (software GL, medium): 09:30, noon, 17:55 (warm, long shadows), 20:30 (night, fireflies, lit windows) and a look-up view with clouds and the sun glow; no console errors. The rays show as a glow round the sun and are blocked by clouds; they were not measured for cost, and real-GPU frame rate is still unmeasured. No cloud shadows on the ground, no stars. Still not done: depth of field, colour grading, rigged animals, detailed interiors.

**D-040 — Commit history and time travel removed** · Accepted
Context: the history feature is not wanted. It was a late-MVP item (D-024, D-035, D-038).
Decision: removed the History button, slider, replay and commit toast (`Timeline.tsx`), `/api/history`, `src/lib/history/*`, `fetchHistory`, the GitHub `listCommits`/`getCommitFiles` calls, `HistoryModel`/`CommitSummary`/`FileGitStats` and `RepoModel.history`/`FileNode.git`, the store's `history` and `timeIndex`, the `t` address parameter, `timeView.ts`, saplings, moss and scaffolding (orbit kit piece and `scaffold.glb`, which was only for history), and the history rate limit. `kit.glb` was rebuilt without its scaffold piece. Share link and Save PNG lived inside the timeline bar; they now live in `ShareBar.tsx`, unchanged in behaviour (the PNG file name no longer carries a commit number). Past entries D-024, D-035 and the scaffolding part of D-038 are kept as history but no longer describe the code.
Consequences: houses no longer change with time; the building batcher no longer takes `entries`. Tests for history were deleted; 411 remain.

**D-041 — Depth of field and colour grading in walk mode** · Accepted
Decision: (1) Colour grade (`GradeEffect`, a small custom postprocessing effect merged into the composer's single pass, after tone mapping): split-toning (cool shadows, warm highlights), saturation and contrast, driven by the hour (`gradeAt`, part of `Look`): rich and cool-warm by day, gold and violet at dusk, muted blue at night. A light vignette goes with it. (2) Depth of field (`WalkDepthOfField`): the focus target follows the courier (focus range 90 units, half-resolution, bokeh scale 2.4), so the street round them is sharp and the far hills and skyline soften like a tilt-shift diorama; off indoors, softer in the aerial view. (3) Tiers: grade and vignette on high and medium, depth of field on high only (it is the costliest pass); low has no composer. Orbit mode is unchanged. (4) The god-ray effect needs the composer's `autoClear` off; set when the sun exists (the browser warned about it before).
Consequences: browser check on flask (software GL, high): noon and dusk, far houses visibly softened, warm dusk grade, no console errors or warnings after the autoClear fix. Cost of the passes on a real GPU is not measured; if it is too slow the governor lowers the tier, which drops depth of field first.

**D-042 — Orbit view uses the Blender kit** · Accepted
Context: the default view (orbit) still drew the old procedural kit: blocky houses, low-poly clouds, a grey-box decor set. Only walk mode had the GLB kit.
Decision: (1) `OrbitBuildings` draws the GLB houses in orbit with the same batcher as walk mode: the lots nearest the camera's target (260, 150 or 60 by tier, within about 0.9 of the camera distance) get the full model, all others the 32-triangle silhouette, re-chosen about 2.5 times a second. Picking uses invisible box proxies (the full models are too heavy to ray cast); focus fade, dependency colours and the entered building's hiding are written into the per-lot tints (`BuildingBatcher.setView`). (2) Orbit also uses `PropLayer` (GLB scenery), `WalkAnimals`, and chimney smoke from the GLB chimney sockets; the old low-poly clouds are not drawn there. (3) The colour grade and vignette apply in orbit too (depth of field and god rays stay walk-only). (4) The old kit building code (`KitBuildings`, near-detail windows and doors) was deleted; `?models=box` still gives the grey boxes. (5) Building tint multiplier raised from 1.25 to 1.5 and day saturation lowered a little.
Consequences: browser check (vuejs/core, 701 files, software GL, medium): 209 draw calls, 1.2 M triangles, click focuses a house and opens the code panel; no console errors. Orbit has no sky clouds (a cloud layer would sit between a high camera and the town). The orbit interior view is still the old box room.

D-042 addendum: stars (420 seeded points on the upper sky, fade in after dusk, follow the camera) were added to both views; browser check at 23:00 in walk mode shows them over the clouds.

**D-043 — Walk bugs and a livelier old town** · Accepted
Fixes: (1) The courier's facing used the wrong sign (`atan2(-vx, -vz)`), so the model faced backwards to its travel and looked like it was walking the opposite way to the keys; it is now `atan2(vx, vz)`, and the facing is set from the camera yaw on spawn, teleport and leaving a building. Checked in the browser: W, D and S give travel along camera forward, right and back, and the model's front agrees with the velocity (dot product 1.0). (2) The "sphere round the courier" was the camera-to-courier cutaway discarding wall fragments; it is switched off in walk mode (radius 0), and the camera is pulled in by walls instead. (3) The interior stands in open water, and the doorway led out onto it, so walking out of the door without pressing F took the courier into the sea; an invisible collision plug now closes the doorway just outside the door line (leaving is the key's job). Checked: after holding the back key for 14 s the courier stopped at the threshold, still inside.
Town: (4) Streets are cobbled (stone rows from the world position, so the pattern runs across segments, fading to flat colour at distance) with a darker kerb stripe, a little wider than before. (5) `planStreetside` puts lamp posts at an even spacing on alternating sides of every street, with benches, flower beds and crates on the other verge, skipping any spot inside a lot, capped by a share of the decor budget; lamps, benches and crates have small collision footprints. (6) Townspeople: four villager models (cap, wide hat, bun, hood; about 730 triangles, shirt, hat and trousers tinted per person) walk the streets and the square on the same pure routes as the animals (`planVillagers`, one herd). Population is about one per five files, at least five, capped by the tier (70, 40 or 14).
Consequences: browser check (flask and vuejs/core, software GL): cobbled street with lamps and flower beds; villagers at the market stalls; no console errors. The villagers sway and bob but have no arm or leg animation. Streets are still the layout's own segments (no new roads); "old town" here means paving, furniture and people, not new buildings. Standing in an interior doorway the camera still sits ahead of the courier.


**D-044 — Tidy streets, district boards, real mouse look, benches** · Accepted
Fixes: (1) Nested folders drew a second road on every edge they shared with their parent district; `streetsFor` now skips an edge that lies on the parent's own boundary (layout snapshots updated: only roads were removed). (2) Street furniture is regular again: lamps alternate sides at an even spacing, the opposite verge repeats bench / flowers / crates by a fixed rhythm, and the old "one lamp per district corner" lamps are gone. (3) Every district (level 1 and deeper, at most 80) gets a `district-sign` board (new Blender asset, 332 triangles) just inside its edge facing the street, with the folder name painted on it (canvas texture, no font download), never inside a lot and never within 4 player-scales of another board. A "Entering <folder>" banner shows for 3 s when the deepest district under the courier changes. The old single signposts were removed.
Controls: (4) Clicking the scene captures the mouse (pointer lock): moving it turns and tilts the camera with no button held, the wheel zooms, Esc releases. Where capture is refused, dragging still turns it. Camera pitch is the elevation angle around the look-at point (`cameraRig.ts`); pitching down far enough tips the view up to the sky, which replaces hold-R. Click-to-walk is kept for touch and pens only, because a captured mouse has no cursor. (5) F near a bench sits the courier on it (faces the bench's front, raised to the seat, no collision push-out); F, C or any move key stands up at a point in front of the bench.
Consequences: pointer lock cannot be tested headless, so the mouse path is untested in a browser (unit tests cover the camera rig and bench maths; sit, stand, boards and banner were checked in the browser on flask, software GL). The bench's seat height (`SEAT_RISE`) is a visual estimate. Real-GPU fps is still unmeasured.

D-044 addendum: (1) The flat district names painted on the ground are no longer drawn in walk mode (they read upside down from one side and the boards replace them); orbit keeps them. (2) Townspeople now swing legs and arms: a vertex-shader tweak in the tint material (`walker` option) rotates vertices by height and side about the hip and shoulder, in one shared stride phase. Animals keep the waddle (their leg heights are unknown to the shader). Browser check: villagers render intact with no console errors; the swing itself is not verified (software GL is about 1 fps), needs manual check. Orbit sky clouds were left out on purpose: a cloud layer would sit between a high orbit camera and the town.

**D-045 — A market square you can walk through** · Accepted
Context: the square was 3 to 9 units wide for a courier 3 units tall, with a ring of stalls at 0.66 of its radius and the strolling ring running through them, so stalls, a fountain, people and animals were jammed together across the street.
Decision: (1) the layout tries bigger squares first (radii 16, 13, 10.5, 8.5, 7, 5.5, 4.5, then the old 3 minimum); layout snapshots updated. (2) A square under 8 has only a fountain, lamps and benches; from 8 up it has 4 stalls (one per diagonal), from 12 up 8, pushed out to 0.76 of the radius so the street axes stay open; the fountain is at most 5 wide. (3) Walkers' promenade is a ring at 0.46 of the radius with almost no lane spread, between fountain and stalls; fewer creatures use it (people 1 in 6, animals 1 in 12). (4) Also: ground district names hidden in walk; townspeople swing legs and arms (shader; the swing itself needs a manual look on a real GPU; animals keep the waddle); no orbit sky clouds on purpose.
Consequences: a tiny repo may still get a small square with no stalls. Browser check (flask): open paved square with stalls on the rim and people on the promenade; no console errors.

**D-046 — Town map with a marker** · Accepted
Decision: in walk mode, M (or the Map button) opens a full-town map drawn from the layout (districts, streets, houses, landmarks, folder names, the courier). A click drops a marker: on a house it targets the door and shows the file name; on open ground it snaps to the nearest street (or the market square) and shows the folder. "Teleport here" moves the courier (leaving a building first); otherwise the marker shows as a gold beam and ring in the world, a pin on both maps and a chip under the minimap (arrow, name, distance; click to clear; clears itself within 6 units). No auto-walk: there is no path finding, so a straight walk would get stuck on houses.
Consequences: pure maths in `marker.ts` is unit-tested; the map and teleport were checked in a browser (flask, software GL). Distances are world units, not metres.

D-046 addendum (bug): clicking bare ground in walk mode moved the courier. The district ground slabs, shared with orbit, focused the clicked district on click, and walk mode turns a district focus into "teleport to that folder". `Districts` now takes `interactive`; walk passes false, so the slabs ignore clicks there.

**D-047 — Rebuild program R0-R8 (village rebuild)** · Accepted
Context: the walk world was rejected: missing roads, overlaps, weak lighting, no life, sheet-like. A baseline audit (R0) shows why: the treemap layout overlaps buildings (775 of 3,000), puts 127 buildings in road corridors, has no door paths, no river and no buffers.
Decision: rebuild layout, roads and placement as a street-based site planner (`src/lib/village`), keep GLB assets only if they pass the scale audit. Decisions are taken autonomously and logged one line each below. Setting stays an old European village with a river, hills, market square and a town-hall tower.
Consequences: `LayoutModel` stays for the orbit view until the planner is wired in (R2+); then it is replaced.

**D-048 — Scale bible and audit are the gate** · Accepted
Decision: 1 unit = 1 m (`docs/scale.md`, `src/lib/scale/bible.ts`). `npm run audit:world` (planner) and `npm run audit:legacy` (old layout) check nine rules on three repos (20, 500, 3,000 files) and write a top-down PNG to `.cache/audit/`. Legacy models that fail the scale test are listed in `tests/lib/scale/known-out-of-range.json`; the list may only shrink.

**D-049 — Village planner structure** · Accepted
Decision: neighbourhoods are comb blocks (a trunk street with plots on both sides, side lanes that cross it, child blocks hanging off the lanes), packed in disjoint rectangles with 8 m (top level) or 6 m gaps, so overlaps are impossible by construction and the occupancy grid and audit prove it. Root files line High Street east and west of the market square, the entry file is the town hall at the east end, top-level folders hang off two wings (north and south). A river band is reserved west of High Street; lanes that cross it become bridges, or fords for narrow lanes. A folder's files past 12 go to side rows. Lamps every 12.5 m (alternating sides), at junctions, bridge ends and around the plaza.
Consequences: R1 limits (below) are known and logged in docs/progress.md.

**D-050 — River valley carved on lookup; bridges span the banks** · Accepted
Decision: the baked heightfield (5 m) holds meadow and hills only. `groundHeight` cuts the river valley (3 m steep bank) from the distance to the river center line, so banks stay sharp at any mesh resolution and houses and roads ask the same function the renderer uses. Bridges are 20 m long (`BRIDGE_HALF` 10) so decks start beyond the bank crest; main-street bridges carry the sidewalks.

**D-055 — Creative direction locked; reference board empty** · Accepted
Decision: sun-warm coastal hillside town, Pixar-grade believable look, golden-hour default (`docs/creative-direction.md`). `docs/reference/` held no images when P0 started, so nothing was compared against pictures; scoring against them waits for the images. `devIndicators: false` hides the Next dev badge (applies after a dev-server restart).

**D-056 — Plots and garden grammar (`src/lib/town/garden.ts`)** · Accepted
Decision: plot = house + 2 m side yards (`SIDE_GAP` 4) + 4 m setback + 4.5 m back yard (`BACK`); plots are disjoint by construction. Per plot one boundary chain (picket, hedge or stone wall, inset by half its thickness) with a 2 m gate on the door path; zones door / front / side / back; pieces come from Poisson-disk samples and must clear the footprint (+0.15; trees +0.5 roof overhang), the apron + 0.8 m, the path strip, the boundary + 0.6 m and each other. Seeded by building id.
Consequences: lots are about 40 percent deeper than in G1, so more blocks are needed; block interiors are still empty (below).

**D-057 — One stamped heightfield and splat map (`src/lib/town/heightfield.ts`)** · Accepted
Decision: 1 m height grid; streets stamp their profile (corridor flat across, 3 m shoulder), plots stamp a terrace (level within -0.5 / +0.9 m of the street in front), plaza flat. 8-channel splat map (road, cobble, grass, dirt, sand, wetSand, rock, moss) at 1 m (coarser above 2.5 M cells), painted from the plan: plaza and sidewalks cobble, carriageways road or cobble, door paths and aprons cobble, beds dirt. No road mesh exists, so no z-fighting or double strips by construction.

**D-058 — Hill: the plaza is a row, not the top; stairs from the steepest 8 m** · Accepted
Decision: `plazaRow` (about 30 percent of the rows, 1 to 3) leaves rows above it as hillside (slope grows to 17 percent). A street is stairs when ANY 8 m stretch exceeds 12 percent. Fill order runs outward from the plaza row. Audit: every non-stair street stays under 15 percent over 8 m on the STAMPED field; every house pad varies under 0.3 m.
Consequences: switchbacks, alleys and shared courtyards are NOT built (stairs only); see progress.md.

**D-059 — Game HUD, pause menu, palette, photo mode** · Accepted
Decision: the default screen shows a location chip (top-left), a round 112 px minimap with N (top-right, click opens the map), a screen-edge waypoint arrow with distance (only with a marker), the interaction prompt near the character and a control hint for 10 s; all inside 24 px margins and fading to 40 percent after 4 s idle. Everything else moved behind Esc (Repository with branch and deep scan, Settings with quality, day cycle, night, sound, aerial, Controls, Photo mode, Share link, New town). Search is a centered palette on "/". Esc order: palette, photo mode, map and pause menu close themselves (capture phase); else leave the focus (code panel); else open the menu. Photo mode (P): HUD hidden, free camera (drag, WASD, Q/E, wheel = FOV), depth of field slider, hour slider (pins the day clock to an hour, golden hour 16:30 by default), Save PNG taken right after the post pass so it includes effects; it switches to the high tier while on.
Consequences: ShareBar, Hints and ShortcutsOverlay deleted. Every HUD element has `data-hud`; `tests/e2e/hud.spec.ts` (`npm run test:e2e`, needs a dev server and a Chromium; config in `playwright.config.ts`) checks overlap, 24 px margins, clear center and under 12 percent at 1280x720, 1920x1080 and 390x844 touch.

**D-060 — Look-dev scene (`?town=1`): colour script, CSM, sky dome, post chain** · Accepted
Decision: a pure colour script (`src/lib/town/colorScript.ts`, hour to sun, hemisphere, fog, sky, grade, lamps, windows) drives everything. Cascaded shadows (three CSM, 3 cascades, created in `useEffect`, not `useMemo`: StrictMode would add a second set of lights and break the shaders). Procedural sky dome plus PMREM environment, hemisphere bounce light, N8AO and GodRays on `quality=high`, bloom on HDR, AgX, a generated 3D LUT per hour, vignette, SMAA. Houses come from a new pure geometry builder (`buildGeometry.ts`: crooked roofs, sunk chimneys, shutters, steps, bell tower); props are instanced. Lamp bulbs are unlit MeshBasicMaterial scaled above 1 for bloom; the driver re-applies the look when the world (and so the material) is rebuilt. The sea is a placeholder plane until P4.
Consequences: the new scene is not yet walkable (walk mode still uses the legacy layout). File-level eslint disable of two React-compiler rules in `TownScene.tsx` (imperative three objects). Not done: three-good-godrays, real-GPU fps, path-traced stills.

**D-061 — Coast: water shader, pier, breakwater, lighthouse, dependency boats** · Accepted
Decision: the sea is one shader plane (`src/world/town/water.ts`): depth from a 1D texture of the plan's `shoreZ` and the heightfield's seabed slope, shallow-to-deep colour, fresnel sky reflection, sun glitter, animated foam front, fog. No refraction or planar reflection (cost; the sky reflection carries it). The pier, breakwater (34 instanced rocks), lighthouse (banded tower, lantern that glows with the lamps, additive sweeping beam) come from `plan.coast`. One boat per external package the repo imports (`src/lib/town/harbor.ts`, pure and tested), length by number of importing files, at most 18, slips on both sides of the pier. Boats need parsed imports: a repo without a deep scan has an empty harbor (no invented dependencies); `?town=1&scan=1` runs the scan automatically in the look-dev scene. Beach sand is now tinted from the riverbed photo's grain only (the photo is dark mud).
Consequences: boats bob in JS per frame (18 nodes). Known: at night a cream strip along the waterline is brighter than the dry sand beside it (cause not found); the lighthouse stands on the sand at the east end, not on a rocky headland; no boat name labels yet (P8).

**D-063 — Style lock v1 and look-dev single source** · Accepted
Decision: the walk-world look in the reference screenshot (`docs/reference/style-lock.png`) is the target. Tag `style-lock-v1` marks it. `src/world/lookdev.ts` now holds the palette, light rig, fog, sky, post settings and grade colors; `palette.ts`, `daynight.ts`, `Rig.tsx`, `Town.tsx` and `WalkTown.tsx` read from it. `npm run audit:palette` fails on khaki, olive and black (hue 40 to 80 with HSL saturation under 45 percent, lightness under 7 percent). Baseline shots and stats are in `docs/baseline/style`.
Consequences: other files (props, flowers, water, sky details) still carry literal colors; they move into lookdev as each milestone touches them. The audit and the vehicle work run on the walk world's legacy layout (`audit:legacy` adapter), because that is the world the reference shows; `audit:world` default still checks the new planner.

**D-064 — Vehicles: diagnosis and design (V1)** · Accepted
Diagnosis: no vehicle appeared because none existed. The repo had no vehicle code, asset, spawn rule or path; the only "cart" is a static barn prop GLB (`src/world/assets.ts`). Nothing was hidden by streaming, scale, layers or tiers.
Decision: traffic is planned by pure, deterministic code in `src/lib/vehicles` (routes on clear stretches of street, a seeded ambient fleet, parked set dressing, a step function with curves, junction turns, queueing and stops for walkers) and drawn by `src/world/walk/vehicles` (primitive-built rounded models in `models.ts`, a pooling `Fleet`, `VehicleLayer`). Routes are streets only (never paths, stairs or bridges) and are cut wherever a building, tree, fence or street furniture is within 3.5 units of the center line, so a vehicle cannot clip by construction; `checkVehicleRoutes` re-checks every route against building boxes with the audit's own geometry and `audit:world` fails on any violation. Vehicles are simulated only inside a ring around the player (140 units plus 5 per unit of speed); outside it they cost nothing and are advanced analytically on return. F3 shows counts per chunk and each vehicle's state. `?vehicles=0` turns traffic off for A/B measurements.
Consequences: units are world units (1 m of the brief = 2.4 units = `PLAYER_SCALE`). Draw calls: +65 on medium (9 moving, 16 parked; parked vehicles are baked into one mesh), measured 164 to 229 in software GL. Not done yet: boats and water traffic (S5), rideable tricycle (V2), bell and creak sounds, vehicle shadows only on tiers with shadows.

**D-065 — Rideable courier tricycle and streaming at speed (V2)** · Accepted
Decision: the courier owns a delivery tricycle, parked near the start on clear ground, facing the longest clear run (`CourierTrikeLayer`). F mounts within 7.7 units and dismounts; W/S pedal and brake, A/D steer a kinematic arc (`stepRide`, wheelbase 2.6, steering shrinks with speed), Shift pushes from 6 m/s (14.4 units/s) to 9 m/s (21.6), mouse look keeps working and the camera otherwise swings in behind, pulls back 20 to 35 percent and widens the field of view with speed. B rings a bell and the frame creaks (both synthesized, silent unless sound is on). Collision uses the same footprints as walking with a 1.7-unit circle; a hit takes 65 percent of the speed. Auto-dismount: a door within 3.6 units when slow or blocked, the island edge 6 units ahead (water), stairs (the check exists but the walk world has no stairs: the planner that has them is not drawn in walk mode). Dust from the rear wheels and 160 fading tire-track quads. The rear basket shows one parcel per waiting delivery; the three buildings nearest the square start with a parcel (real files, wall colour of the building) and walking into their door delivers it. There was no delivery quest in the repo before this change.
Streaming: `ringsForSpeed` grows the rings up to 60 percent and the look-ahead up to 3.6 s above walking pace; `frameBudgetForSpeed` grows the chunk budget from 2 to 6 ms. Tests pin both.
Consequences: rendered speeds cannot be judged on the software rasterizer (the step is capped at 50 ms, so simulated time runs slower than the clock there); needs manual check on a GPU for feel and for chunk pop-in at 21.6 units/s. The tricycle is not an obstacle for walking (no collision when parked).

**D-066 — S1: palette widening, shadow fill, rim light** · Accepted
Decision: building colors come from `LOOKDEV.buildings` (six saturated roofs, six pastel walls); the language still picks the roof family two times in three, so a district stays readable from above. Each top-level folder has a signature accent (shutter and door color, and one roof in three); a second pass (`rollColors`) makes sure no two houses within 24 units share roof and wall. `style.ts` no longer builds hue-from-language colors (that made the olive roofs and ochre or green walls). Layout snapshots were regenerated: only color fields changed (positions are untouched, checked in the diff). Lighting: hemisphere ground is a warm bounce `#C9DB72` instead of the neon lime, hemisphere intensity 1.5 to 1.55 by day and 1.35 to 1.5 at night, a cool shadowless rim light opposite the sun, blue-violet shadow grade slightly stronger, warm AO tint, vignette 0.5 to 0.32, bloom threshold 0.92 to 0.86.
Measured against the baseline (8 shots): saturation -0.03 to -0.05 (inside tolerance), edge density +0.01 to +0.04 (one shot at the limit), value up to +0.14 before the hemisphere was trimmed back (limit 0.10; retrimmed, re-measure in the next round). Dusk 5th-percentile luminance rose from 0.008 to 0.05 to 0.10.
Not done in S1: curtains, thicker window frames and window reflection (needs a Blender kit change), string lights (S4).

## D-067 — S2: painterly ground, soil verges, smooth foliage, plot fences (2026-12-22)
Ground gets a world-space shader (warm/cool patches, mottle, clover, flower dots) injected into the toon material; roads get a soft soil verge strip; tree/bush GLBs are welded and re-normaled for round canopies; crates/hay/carts sit at their own house's front wall; each cottage-class lot gets a closed fence with a door-centred gate (always at least one segment dropped), thinned by decor budget, with collision footprints. `audit:legacy` already failed at HEAD before S2 (not a regression; prop-on-road 19→18).

## D-069 — S4: chibi townspeople, air life, string lights, white smoke (2026-12-22)
Townspeople heads grow 1.3x about the neck in the walker vertex shader (courier proportions, no new assets). Brown sky specks were chimney smoke shaded dark: smoke is now self-lit white and 1.5x larger (defect 8). `AirLife` adds daytime butterflies, high circling birds and drifting petals (pure functions of index and time, 3 draw calls, hidden at night/reduced motion). `StringLights` hangs coloured festoon bulbs on 7 posts round the market square, pastel by day and bright at night (defect 9 for the square; lamp poles unchanged). Not done: new animal species, lit lamp glass on every pole.

## D-070 — Roomy streets, one lawn, orderly market, ride any vehicle (2026-12-22)
User feedback after S4. (1) Street widths 8/6/4.5/3.5 -> 14/10/8/6.5 and LOT_FILL 0.7 -> 0.62, so carts, walkers and the trike fit side by side; building footprint share of the ground falls to about 10% (test threshold lowered to 8%). Layout snapshots regenerated. (2) Walk-mode district tiles all use the base lawn colour and slab sides are no longer darkened, so nested folders stop reading as overlapping patches with outlines. (3) Market: stalls sit on one evenly spaced ring facing the fountain with gaps at the street axes, count follows radius; plaza radius cap 16 -> 22; plaza draws after roads (transparent) so soil verges no longer show through. (4) Every vehicle kind is rideable (`RIDE_SPECS`, per-kind speed, wheelbase and radius); F claims the nearest street vehicle (moving or parked) via `Fleet.nearest/claim`; the courier trike and any vehicle left behind stay where they stopped (stash of 8).

## D-071 — S5: harbor, pier, dependency boats, cruising boats (2026-12-22)
South shore gets a walkable pier (`IslandPlan.extra` rectangles count as ground, so the courier and the trike can go out on it; auto-dismount at the pier end). One moored boat per external package the repo imports (name plate on the hull facing the pier, size by file count, max 12) via `dependencyCounts`; a repo with no parsed imports has no boats (nothing invented; `?harborDemo=1&debug=1` fabricates six clearly named demo boats for look-dev only). Five cruisers (sail, rowing, ferry) shuttle along lanes beyond the moorings with foam wakes, positions a pure function of time (`harborPlan.ts`, tested). Not done: boats the courier can ride, fishing nets/crates on the pier, beach props, a lighthouse.

## D-072 — S6: review, foliage cutaway, night ground (2026-12-22)
16 spots reviewed (`docs/review/round-1.png`, `round-2.png`, `scores.md`). The reference image is the pre-fix state, so it is used for identity and defect comparison. Fixes: foliage-only cutaway (`foliageCut`, radius 5) so a canopy between camera and courier is not drawn; `nightGround` lifted to #6A78B8. Measured (software GL): medium 210-219 calls, 1.77-1.78 M triangles; low 108 calls, 0.54 M. fps needs a manual check. Style stats and open follow-ups are in `scores.md`.

- D-073 — Riding steering fixed: heading grows toward the rider's left, so `Player.tsx` passes `turn: -intent.ix` (D = right, A = left); dismount now steps out on the rider's right (-cos h, sin h). e2e asserts D lowers heading.

- D-074 — Day mode: `noon` store flag (pause menu → Settings → "Day mode") pins the walk clock at 12:00 through the existing cycle path, so the sun sits at its peak with full daylight. Exclusive with the day cycle and night.

- D-075 — Animals roam freely in walk mode: `planAnimals(layout, n, { roam: true })` gives 4 in 5 animals a seeded wander route over open ground (clear of lot footprints, decor and landmarks, inside the town bounds); 1 in 5 stay on streets. Villagers still use streets. Pure and deterministic; street-only remains the default for the non-walk town.

- D-076 — Meadows are tidy paddocks. `planMeadows` finds open spots (12 units clear of houses, streets, landmarks and the decor that is really drawn, at least 30 apart; count = decor budget/120) and turns each to face the nearest street. `planMeadowProps` builds a rail-fenced 13x9.6 paddock with a gate towards the street, two haystacks in the back corners, flower beds, hedges and a boulder outside in mirrored pairs. `planCattle` puts 3 cows (sheep model scaled up, cow coats; none on `low`) in fixed slots spaced over 3 units apart. All slots are in the paddock's own frame, so nothing overlaps. `meadowsFor` caches them so props and cattle agree. Debug hook `__walk.meadows`.

- D-077 — Tidy roadside scenery: `planDecor` groves now avoid streets (road discs + 0.8 verge), may not overlap another grove's drawn canopy (true radii: round tree 0.6, hedge 0.55, pine 0.5 of scale), copse hedges sit clear of the canopy, fence runs are planted only as a matched pair, and a grove that finds no room at the district edge retries 5 and 10 units inward. Large fixture: 4175 → 2079 decor items (596 → 235 round trees), a deliberate thinning; the budget-subset property is unchanged.

- D-078 — Practical roads: one shared `roadProfile(width)` (src/lib/vehicles/profile.ts). Widths 14 and 10 are two-lane streets (lane offset = carriageway/4, dashed centre line; on 10-wide only vehicles whose width fits a 3-unit lane); 8 and 6.5 are single-lane (one vehicle per route, centred). Every street has a light footpath each side (2.25/2/1.8/1.5) and a dark kerb line, drawn in layers (footpaths, kerbs, carriageways, marks) so junctions stay clean. Vehicles pick lanes from the profile, kinds are filtered by lane width, and townspeople walk on the footpaths. Layout widths are unchanged.

- D-079 — Fit and clearance. (1) Collision follows what is drawn: decor footprints are shares of the drawn width (fence 0.5, well 0.42, fountain 0.45, stall 0.5x0.4, hedge 0.5, trunks 0.12/0.16, lamp 0.1) instead of 1.0-1.8 x scale, and houses block by their model's own footprint (`buildingFootprints`) not the whole lot, so there is no invisible margin and the courier slides along walls. (2) Anything placed after the scenery (parked vehicles) keeps out of every drawn prop through `propKeepOut(allProps(...))`; `allProps` is the one prop list the PropLayer, collision and traffic plan share. (3) Street-side flowers: one colour per street, one bed in six stations, smaller; trees and hedges keep off the street-side strip. (4) Bicycle proportions fixed (wheels 0.4, saddle at the rider's hips, feet at the pedals) and ambient vehicles now steer their front wheel with the turn. (5) String-light bulbs smaller.

- D-080 — Yards and lawns are planted. `yardProps` (propPlan.ts, part of `allProps`): every house gets a back-yard tree and side-wall shrubs turned with the house, and the open lawns get an even 17-unit lattice (tree, shrub, gap per row, one species mix per 60-unit block). Each piece must clear houses (model footprints), streets, landmarks, all earlier props and earlier yard pieces by its drawn size; hashed-rank order, cut at 0.7 x decor budget, so smaller budgets are subsets. Trunks and shrubs get collision (`yardFootprints`); canopies are walk-under. Large fixture (3000 lots, medium budget): 997 yard pieces; the dense core stays sparse because houses and streets leave no room there.

- D-081 — Tyre tracks follow the vehicle: `WHEEL_MARKS` (models.ts) lists each kind's ground contacts and tyre width, mirroring its wheelPair calls; the track layer writes one stripe per wheel at that wheel's own position (bicycle and scooter one thin line, market trike three, carts two at their own gauge, stagecoach four), instead of two fixed stripes behind a trike.

- D-082 — Streets are one open network. (1) Rendering: a street's carriageway is carried to the centre line of the street it ends on (square cap at an L), so no footpath band crosses a junction mouth. (2) Vehicles: `Live.route` replaces `spec.route` in the sim; passing a junction a vehicle turns into a cross street with 45% (always at a route end, where it used to U-turn), choosing among routes whose lane fits its kind and, for single-lane streets, that are empty; the position jump is eased as a slip. (3) Townspeople: `roadGraph.ts` joins street ends to the street they land on and each villager walks a 220-480 unit route that turns at junctions, on the footpath, starting at an evenly spaced point along the total street length. (4) Even spread: ambient vehicles are shared out by street length (largest remainder) and spaced along each street, no random clumps. Folder (district) boundaries no longer limit where anyone goes.

## D-083 — Streets that stop short are joined; single-lane streets keep right
Many street ends stop 12–34 units short of the street they point at (a folder boundary gap), so the cross street's footpath still ran past them and vehicles/people could not pass. `joinStreets` (src/lib/vehicles/join.ts, pure, layout untouched) carries such ends on to the other street's centre line when they point at it (within ~40°). Rendering, vehicle routes, the villager graph, decor and prop placement all read the joined copies. Single-lane streets now have a keep-right lane offset (`laneOffsetFor`, limited by vehicle width), so a vehicle that turns round returns on the other side.

## D-084 — Ring road, keep-right lanes with U-turns, and walking legs that actually move
- A closed ring road (`src/world/streetNetwork.ts`, 14 wide, 12 units outside the town's rectangle, rounded corners) is added to the walk world's streets; `townStreets(layout)` (layout streets + ring, ends carried on by `joinStreets`) is what is drawn, driven, walked, shown on the minimap and kept clear by decor, props and the windmill. The island margin grows (`max(0.3 r + 17, 26)`) so the ring and a beach fit, corners included. The layout itself is unchanged.
- Lanes: `lane` was flipped with direction while the right-of-travel vector already flips, so both directions shared one lane. It is now always a keep-right offset. A dead end is a half-circle U-turn to the left into the other lane (`Live.uturn`), and the ring is a loop route driven round without turning back.
- Walking: every tint-material variant shared one onBeforeCompile, and three.js keyed the program by its source, so the first variant compiled was reused for all of them. The townspeople's stride shader never ran (they slid and hopped). Each variant now has its own `customProgramCacheKey`. With the stride live, its head-scale line was found lifting every non-head vertex by 1.06 (people upside down) and is fixed. Animals get a diagonal-pair trot on their low fixed-colour leg parts, and the CPU hop is reduced to a small bob.

## D-085 — Draft animals swing each leg from its own hip
The donkey's and horse's diagonal leg pairs are groups at the animal's middle on the ground, and `poseRig` rotated those groups, so the legs swung round the body (hips moved up to 0.8 units, hooves splayed out front and back). Each leg inside the pair is now rotated about its own hip. A test checks that hips stay put, hooves stay under the animal and on the ground, and the legs do step.

## D-086 — A planned market square (walk world)
The square is the repo's root, so its market is where the neighbourhoods trade. `planMarket` (src/world/marketPlan.ts, pure, cached) gives one stall per top-level folder, biggest first, as many as fit. Each stall is named after its folder, its goods come from what the folder is (`tradeFor`), and it has 1–3 rows of goods by file count, a seller, and sometimes a waiting shopper.
- Layout from the rim in: stalls with their backs to the rim, facing the middle, in arcs between the street entrances (entrances are found from the streets, overlapping ones merged, and kept as wide as the street). Then a clear aisle, which the strolling townspeople follow. Then four benches facing the fountain with planters, and lamps. Festoon posts stand either side of each entrance, so the strings arch over the way in. Empty slots get crates and barrels.
- Drawn by `MarketLayer`: cobbled paving with a kerb and a lighter seating circle, all stalls, crates and planters in one geometry and one draw call, and all signs in one texture atlas and one draw call. Models (`marketModels.ts`) are built from the vehicles' primitive mesher in the town's style.
- The walk decor drops the old ring of stalls and the square lamps (`walkDecor`). Street furniture skips the square. Vehicle routes and parked vehicles keep out of it, so a street through the square is cut at its edge. Animals keep out too (a town without streets still uses the square's ring). The delivery trike waits just outside an entrance. Stalls, benches, planters, crates and shoppers are solid. The orbit view's decor is unchanged.

## D-087 — Street vendors in every neighbourhood
Trade is not only in the market. `planVendors` (src/world/walk/vendorPlan.ts, pure, cached per budget) gives each folder with files a vendor on its own street: a kiosk of its trade, and for bigger folders an ice-cream cart or a flower barrow.
- Placement: on the verge just beyond the footpath on the folder's side, facing the street, and never near a street end. Each spot is clear of lots, every scenery prop (with a unit to spare), the market, paddocks and other vendors (16 apart).
- Order: big folders' second and third vendors are interleaved with small folders' first, so a tight cap still mixes kinds.
- Caps: 48 / 30 / 10 by tier.
- Drawn by `VendorLayer`: stands, sellers and shoppers in one geometry, and all name boards in one atlas (`signAtlas`, now shared with the market).
- Stands and shoppers are solid, and parked vehicles keep clear of them.

## D-088 — Vendor numbers scale with the repo, and every colony gets one (2026-12-22)
- **Why:** with fixed caps of 48 / 30 / 10 and a 2-file minimum, flask had 36 vendors and many colonies had none.
- **Rule:** every folder with files wishes for one vendor, plus one more for every 6 files of its own (up to 6), plus a treat cart for a big top-level folder.
- **Order:** every colony's first vendor is placed before any colony's second. Top-level folders' extras interleave with that first round, so a capped town still has carts.
- **Where:** a folder without its own street uses a street along its edge, with the spot inside its rectangle.
- **Spacing:** 11 sample points along each street; vendors keep at least 11 apart (`VENDOR_GAP`).
- **Cap:** `vendorCap(budget, files)` is 45% / 30% / 10% of the file count by tier, between 24–260, 16–180 and 6–40.
- **Cost:** a `Mesher({ lite: true })` mode gives one rounding step, sharp thin parts and coarser balls. Vendors went from about 23k to about 6k vertices each, so 260 stands with shoppers come to about 0.5M triangles in one draw call. fps needs a manual check.
- **Result:**
  - flask: 68 vendors in 45 of 50 colonies (was 36).
  - Medium fixture: 99 in 41 of 46.
  - Large fixture: 180 in 153 of 197 (medium quality) and 260 in 179 of 197 (high quality).
- **Planning time:** placement looks only at lots and streets near each colony, about 170 ms on the 3000-file fixture.

## D-089 — Traffic lights, zebra crossings, crossroads monuments, stalls and shows round the ring road (2026-12-22)
- **Junctions** (`src/world/junctionPlan.ts`): pure, from `townStreets`. They are the crossings of street polylines, merged within 6 units, with arms where a street runs on for 7 or more units. Arms pointing the same way are one street.
- **Which get lights:**
  - two two-lane streets meet (width 10 or more, the ring included), or a crossroads has one;
  - and every zebra and stop line lies on its own straight arm, clear of the junction's other streets.
  - Tangled junctions where a joined street runs in at a slant keep the give-way rule.
  - flask has 23 signalled junctions out of 75; the 3000-file fixture has 26 of 279.
- **Groups and timing:** arms split into two groups by axis, with the widest street on group 0. The timing in `src/lib/vehicles/signals.ts` is 9 s green, 2.5 s amber, 1.5 s all-red, a 26 s cycle, with a per-junction offset.
- **Traffic obeys them:**
  - `attachSignals` turns every stop line into a stop on the routes of that street, for traffic driving in.
  - `step` (now given the scene clock) stops at the line on red, and on amber unless it can't stop comfortably. A vehicle already at the line carries on.
  - At signalled junctions the give-way-by-rank rule is off; waiting for a vehicle still inside the junction stays.
  - Lamps (`JunctionLayer`) use the same clock (`clock.elapsedTime`) and the same function, so what is drawn is what is driven.
- **Markings:** white zebra stripes 0.68 wide, 1.1 apart and 3.2 deep, starting 0.6 beyond the crossing street's footpath; a stop line 0.9 behind them across the incoming lane. Centre dashes stop short of the box. The mark material gained a faint emissive so paint reads from street level.
- **Poles:** on the verge to the right of incoming traffic, or the left if the right is crowded, or none. Solid to the player, added to collision after the routes are cut; parked vehicles and stalls keep clear.
- **Monuments** (`src/world/monumentPlan.ts`):
  - At a corner of each crossroads, biggest first, honouring the folder of the widest street; the kind follows the folder name.
  - Clear of every street's full width, houses, poles, props, the market and paddocks, and at least 20 apart. Cap 24 / 14 / 5.
  - flask: 8–14 depending on the layout the browser builds.
- **Ring road:** outer-verge stalls and shows (`ringVendors` in `vendorPlan.ts`), evenly all the way round.
  - One every 24 units, or wider apart under the tier cap of 110 / 72 / 20, so they grow with the ring and with the repo.
  - Kinds cycle kiosk, puppets, ice cream, music, flowers, juggler.
  - Each show has a 3–5-person audience at its front corners.
  - Each stays on land, clear of the windmill, paddocks, props, houses, streets coming out to the ring, and other vendors.
  - New kinds: `ShowKind`, plus `crowd` on `Vendor`. This is a world-layer type, not the data model.
- **Cost:** about 0.43M vendor triangles on flask at high quality, about 0.83M on the 3000-file fixture at high. Lights and monuments are one merged mesh, the lamps one instanced mesh recoloured only on change, and the plaques one atlas. fps needs a manual check.
- **Not done:** villagers are a pure function of time and do not wait at the lights. They keep to the footpaths, and vehicles still stop for anyone in front of them.

## D-090 — Nothing that stands still stands in the way (2026-12-22)
- **Houses on roads.** Every case came from `joinStreets`: a street end carried on to the next street ran through a house.
  - `joinStreets(roads, blocked)` now leaves an end where the layout put it if any point of its extension, at the street's half-width plus 0.5, touches a lot.
  - `townStreets` passes the lots (and caches those calls apart from partial calls without lots).
  - A list `joinedStreets` already returned is not joined again (`Roads`, `roadGraph`), so a skipped end stays skipped.
  - flask had 1 such house, the fixtures 6 and 8; now none.
  - The cost: a few street ends stay short of the next street again (vehicles U-turn there).
- **Name boards on roads.** `planDistrictSigns` checked only houses. Boards must now clear every street as walked (extended ends and the ring included) by 0.4, with two more spots tried per side. All boards are still placed: 3–11 per town were on a street.
- **Vehicles in the way.**
  - **Parked set dressing:** moved from 1.6 to 2.1 beyond the street's edge, and any whose box reaches a street or footpath is dropped. On flask that was 17 of 170, which used to land on cross streets near junctions.
  - **Ridden vehicles:** one the courier hops off on a carriageway pulls over (`kerbPose`) to the verge on its nearer side, turned along the street, clear of streets, anything solid and the water. Otherwise the other side, or up to 12 units along; else it stays.
- **Vendors:** they now also clear carried-on street ends and the ring, while still laid out along their folder's own street.
- **Helpers:** `boxOnStreet` and `distToStreet` in `streetNetwork.ts`. Tests in `tests/world/clearOfStreets.test.ts`.

## D-091 — A better-balanced population (2026-12-22)
- **Why:** flask on high quality had 438 people, and only 45 of them walked; most stood at ring-road shows and stalls.
- **Ring road:** one spot every 44 units instead of 24, capped at 50 / 34 / 10. Shows draw 2–3 watchers instead of 3–5.
- **Shoppers:** a stall has a waiting shopper one time in three instead of one in two.
- **Colony vendors:** `vendorCap` is 30% / 22% / 10% of the file count, between 20–160, 14–150 and 6–40. Small colonies still come first.
- **Walkers and animals:** one townsperson walking per 4 files instead of 5. Roaming animals are 36 / 20 instead of 60 / 30.
- **Result:**
  - flask high: 438 → 257 people (57 walking); medium: 341 → 190.
  - The 3000-file fixture on high: 769 → 399.

## D-092 — Townspeople cross on the zebras when the lights let them (2026-12-22)
- **Zebras at the mouth:** each zebra now starts 0.3 past the crossing street's carriageway (it used to start past its footpath), so it spans the line of that street's footpaths. A walker along them steps straight onto the stripes, as at a real junction. Stop lines and poles move in with it.
- **Crossings on routes:** `findCrossings` samples each townsperson's route every 0.4 and records the stretches that go across a signalled zebra (from one kerb to the other, within `ZEBRA_REACH` 0.6 of the stripes) with the light of the street crossed.
- **Waiting for the lights:**
  - A walker starts across only while that street's traffic has red, with time enough left to get across.
  - Otherwise they stand at the kerb: no steps (a per-instance `aStill` in the walking shader) and no bob.
- **Still a function of time:** position is the walk advanced event by event from time 0, cached per walker in a cursor, so it is cheap frame to frame. Asking for an earlier time starts again; the vehicle layer and the herd get the same answer.
- **Vehicles:** they already stop for anyone in front of them, which now includes people on the zebra.
- **Tests:** two of the 3000-file vendor tests get a 20 s timeout. They take about 1.5 s alone but more than 5 s when the whole suite runs in parallel.

## D-093 — Townspeople go on errands the repo gives them (2026-12-22)
- **Trips from the repo:** `planTrips` (src/world/walk/tripPlan.ts) pairs houses along real import links (`buildDependencyGraph` after a deep scan: file A's house to the house of a file it imports). Before any scan, or when there are too few links, neighbours in the same folder call on each other. One trip in three is shopping: from a house to one of the three stalls nearest it. Order comes from a path hash, so the result is deterministic and works for any repo.
- **Routes:** `shortestRoute` (roadGraph.ts) runs Dijkstra over the street graph, entering and leaving part-way along an edge. The door leg must be at most 36 long and must not cross any lot but the walker's own. A house with no street that close (an inner plot) is passed over for the next candidate. The walk keeps to the footpath on the door's side, with mitred corners, and errands over 700 are dropped.
- **Pause:** at each end the errand-runner stands 3–8 s (`Animal.dwell`, through the same event cursor as the zebra waits, D-092), then walks back. Zebra waits apply to errands too.
- **Population unchanged:** about one street walker in three becomes an errand-runner, so totals stay what `populationFor` gives (D-091). `townsfolk()` caches one shared list per layout, cap, links and decor budget, so the herd and the traffic see the same walkers.
- **Not done:** the courier quest still uses its own routing. Vendor planning on a 5000-file repo takes about 23 s; that cost predates this change and is noted for a later fix.

## D-094 — Big repos plan their streets and stalls about 5x faster (2026-12-22)
- **Why:** a 5000-file town (django) spent 22.4 s in Node planning streets, junctions and vendors, and the browser pays the same on every walk-mode visit.
- **Fixes:**
  - `lotBlocker` buckets lots in a 24-unit grid.
  - `joinStreets` skips streets whose extent (plus `JOIN_REACH`) is not near the end it is joining.
  - Junction poles skip streets by extent, and `insideLot` rejects far lots before the trigonometry (in junctionPlan and vendorPlan).
  - Vendor placement works out each folder's nearby streets and lots once per folder, not once per vendor tried.
  - Folder file counts use a binary search over sorted file ids.
- **Results:** the output is byte-identical (hashes of streets, junctions, monuments and vendors match on flask, kamleshm91/repofable and django). django went from 22.4 s to 4.6 s, kamleshm91/repofable from 199 to 173 ms, and flask stayed in the noise (131 vs 121 ms).

## D-095 — Turning circles at dead ends, and buildings kept off the streets (2026-12-23)
- **Buildings off the streets:** kit buildings never go below MIN_SCALE, so on a small plot they overhang it. On 1–2% of plots the overhang reached a street: 8 of 500 in the medium fixture, 69 of 3000 in the large one, 86 of 5000 on django. Traffic routes were cut there, so vehicles U-turned mid-street in front of a barn.
  - `fitBuildingsToStreets` (walk/buildingFit.ts) shrinks just those buildings, by binary search on their scale, down to 1.5, or down to the plot's own fit for a plot right beside a street. The result goes into a per-lot cap that `fitScale` honours, so the drawn building, door, chimney and collision box all agree.
  - It is called where the layout is made (Explorer) and in `planWalkScene`.
  - Result: none of the five towns checked has a building on a street, and routes are no longer cut by buildings. Route ends that meet no junction went from 37 to 0 in the large fixture.
- **Turning circles:** `planTurningCircles` puts a round paved bulb past every street end that meets no other street, with a planter in the middle.
  - Sizing: drive radius 5.2, planter 1.8, carriageway 7.5 plus the street's footpath.
  - Conditions: the bulb must be clear of houses (their drawn footprints), other streets, the square, other circles and the island edge.
  - It depends on the layout alone, and the scenery gives way to it: decor, extras, signs, street furniture and yard planting drop anything inside a circle, and meadows, vendors and parked carts treat the circles as keep-out areas.
  - Counts: flask has 2 circles, django 1, vscode 70; the two fixtures and kamleshm91/repofable have none. Real dead ends are rare because the street join links most ends.
- **Driving round:** a vehicle reaching a route end at a circle drives an S-curve out to the drive circle, half way round with the planter on its left, and an S-curve back into the other lane. The way is a cached polyline, and the heading looks 0.8 ahead so it turns smoothly (under 0.25 rad per frame in the test, for bicycle, stagecoach and horse wagon).
- **Drawing:** `Roads` now draws each layer (verge, footpath, kerb, carriageway, marks) as its own batch of rectangles, then circles, in that order, so a street runs cleanly into its bulb. The verge disc fades radially. `TurningCircleLayer` merges all planters into one mesh: a stone rim, a flower ring, and a tree or shrubs chosen by seed.
- **Refactor:** WalkTown's solid-scenery and traffic planning moved to the pure `planWalkScene` (walk/scenePlan.ts), so tests build exactly what the browser builds.
- **Speed:** `streetIndex` (a grid of street segments) keeps the building fit and circle planning at 29–45 ms on 5000-file towns (1.6–3.5 s before the index).

## D-096 — Any repo, any size: the town is furnished by its own numbers, never one repo's (2026-12-23)
- **Why:** the work so far was checked mostly on one repo. A census of the fixtures and eight cached repos (1 to 5000 files; `npm run census`) showed fixed caps and first-come limits: a 20-file hamlet had 5 traffic lights and 16 ring-road stalls, a 1-file repo had 5 people, a 5000-file town had 70 people and furniture only on its first streets, and its planning took 26–47 s.
- **People:** residents come from the houses, at a rate set by how many houses one can see (`residentsFor`: about 25 seen near a house, 0.25–1.2 per house, at most two per house in a hamlet, 3000 at most). Each starts at their own front door. Only the nearest ones within 170 are drawn, up to the quality tier's count, and the selection updates every 0.5 s (`herd.ts`). Pedestrians the traffic gives way to are the drawn ones.
- **Lights:** at most one signalled junction for every 25 houses (`LOTS_PER_SIGNAL`), the busiest kept. A hamlet gives way at every corner.
- **Ring road:** one stall or show for every 10 houses (`RING_HOUSES`), at least two, within the tier cap.
- **Monuments:** kept a fair share of the town apart (half the side of an even share of its area), so they spread over a big town instead of bunching at its widest crossroads.
- **Street furniture:** every street is furnished, and when that exceeds the budget the whole town is thinned evenly to exactly the budget. Before, the first streets were furnished fully and the rest had nothing. Plans are cached per layout.
- **Neutral examples:** the harbour's demo crates use generic package names, and the shot scripts take a `REPO` environment variable.
- **Speed:** grids replace the all-pairs scans in the street join, junction finding, parked carts, road-graph nearest edge (with an early-exit Dijkstra) and errand legs. vscode: townsfolk 31 s → 0.33 s, whole scene 19.5 s → 6.4 s. Output for the existing towns is unchanged except where a rule above changed it.

## D-097 — Street names, name boards at the corners, house numbers (2026-12-23)
- **Names come from the repo:** a street is named after the folder whose block it runs along (`placeName`: punctuation dropped, words split at separators, camelCase and digits, Title Case, at most 3 words). Its width sets the kind: main roads are Avenue, Road, Parade or Boulevard; then Street, Way, Row, Walk; then Lane, Grove, Terrace, Hill; the narrowest are Mews, Alley, Passage, Court. A dead end with a turning circle is a Close. The ring road is Ring Road. A folder's four sides take different suffixes. When a name is taken, the parent folder's name goes in front (then the grandparent's), then Upper, Lower, Old or New. Names are unique in every town checked (fixtures, flask, django, vue, shadcn, vscode, repofable). No word lists keyed to any repo or language.
- **House numbers:** each house takes the street its front faces. Numbers run from the end nearest the square, odd on the left and even on the right, without gaps. The ring road counts from its first point. Every house in the fixtures gets an address. Big towns: houses up to 160 from a street are addressed (most are). A plaque hangs on the front wall beside the door (`numberPlaque`, from the kit's door socket), and the door prompt reads "Enter app.py · 12 Mill Lane".
- **Boards:** one fingerpost at a corner of each junction, carrying the names of the two streets that meet there, each plate lying along its street and lettered on both faces. The corner is the first, in a seeded order, that is clear of streets, houses, light poles, props and turning circles. Posts are solid.
- **Cost:** vscode has about 4.5k boards and 5k plaques, so `AddressLayer` builds only those near the player (boards within 90, plaques within 40) into one merged mesh and one text atlas, rebuilt every 15 units walked. `signAtlas` now gives identical labels one shared row. Planning on vscode takes 0.5 s (names, addresses and boards, cached per layout).
- Addresses are derived in the world plan, not stored in `LayoutModel`, so the data model is unchanged.

## D-098 — The market square gets a field of its own (2026-12-23)
- **Why:** the square used to be placed on the free ground nearest the town centre, which is usually a street crossing. Streets ran through it and houses crowded its rim, blocking their own doors. A real town keeps its square as a block of its own, with streets round it.
- **Layout:** the market is a leaf in the treemap with no lots and no streets of its own, so the neighbouring blocks' streets run round it. It sits inside the folder whose block covers the town centre, going down while that block is at least 8 fields big (`marketHost`, from one rough treemap without the market). Within that block the field is a square. The tiler tries three cuts and keeps the one that squeezes the other blocks least while staying central: an L (the field at the corner nearest the centre), a pinwheel of four regions round it, or a sandwich (a block either side). Each region is squarified.
- **Size:** radius `marketRadiusFor(files)` = 9 + 0.5·√files, at most 22 (hamlet 11, flask 16.5, big repos 22), plus a 2.5 lawn margin (`MARKET_MARGIN`) before the streets. The field's share is corrected every pass so it stays that size however much the town grows. The radius is stored on the square landmark (`Landmark.radius`, new and optional; docs/data-model.md and src/types updated), and `plazaRadius` returns it, so every part of the scene agrees.
- **Fit loop:** after the loop finds a size that fits, it looks back (three halvings between the last size that was too small and the one that fits) and keeps the smallest that still fits with no more undersized houses. Most towns end within a few percent of their old size: flask 670 (was 689), django and vscode unchanged, vue +8%, repofable +16%. The tiny fixture is 160 (was 138), the market's own ground.
- **Ways in:** each street running past the field gets an opening in the stall ring facing it, so people walk in from the pavement.
- **Also:** a junction where a much narrower street crosses the same arm as a wide one now gives way instead of signalling (that street's footpath met the zebra short). The crossings test uses 200 walkers, so enough of them cross a zebra whatever the town. Layout snapshots updated.

## D-099 — Lay-bys and car parks: parked vehicles stand in places made for them (2026-12-23)
- **Why:** parked carts used to stand loose on the verge every 26 units, wherever there was room. A real town parks in marked places.
- **Lay-bys:** a cobbled bay just beyond the footpath, inside a kerb, with white bay lines. It is two vehicles long (9.2 per bay, end on, parallel to the street), or one bay where the street lamps leave no room. There is one every 64 units on each street, on the side with the nearer house (within 26). The vehicles suit that house, as before (wagons by barns, handcarts and trikes by shops, bikes and scooters by homes). About 60% of bays are taken, at least one per pad.
- **Car parks:** a row of nose-in bays (4.4 wide, 9.6 deep) with a back line. The market's car park goes at the nearest free verge to the square, with 4 to 8 bays by town size, filled with traders' carts. If needed it stands back behind the lamp row or takes fewer bays. A bigger town gets one more car park for every 600 houses (`CAR_PARK_HOUSES`), at most 6 more, spread round its widest streets and at least 150 apart.
- **Pads:** each pad must be on free ground, on a straight stretch, off every street, footpath, square and other pad. They are planned in the traffic plan (`planParking` in lib/vehicles/parking.ts, which replaced `planParked`), drawn with the road layers, and kept clear by the name boards.
- **Counts:** tiny 6 lay-bys and 1 car park; flask 83 and 1; vue 174 and 2; large fixture 422 and 6; vscode about 5000 and 7. vscode's scene plan time is unchanged (about 6 s).

## D-100 — Day mode is the default (2026-12-23)
- The user asked for the town to open in day mode. The store starts with `noon: true`, and walk mode selects day mode on entry instead of starting the day cycle. The clock is held at 12:00, in full daylight. A shared night link still opens at night. The day cycle and night stay in the pause menu (Settings), and turning either on clears day mode as before. Checked in the browser: after 8 s the clock reads 12, and Settings shows Day mode ticked, Day cycle and Night off.

## D-101 — A game-style town map with routes (2026-12-23)
- **What the user asked for:** a map that behaves like a game's map: zoom in and out, landmarks, the shops and places nearby, and a route drawn on the map once a marker is set. The on-screen waypoint arrow is no longer wanted.
- **Full map (M or the minimap):**
  - Fills the screen and opens centred on the courier, a few streets across.
  - Zoom with the wheel about the cursor, the +/− buttons, the +/- keys or a pinch, from the whole island down to about 10 px per metre. Pan by dragging or with WASD and the arrows.
  - While the map is open it has the keyboard, so nothing reaches the courier. Esc and M close it.
  - Names come in as you zoom: top folders first, then deeper folders, street names along their streets, place names, then house file names close up. Labels never overlap, and icons win over text.
  - Hovering shows what is under the pointer: a place, or a house with its address.
  - A side panel shows the destination with its road distance, the 8 nearest places with distance and compass direction (click one to route there), and a legend whose ticks hide or show each kind.
- **Places (`world/mapPois.ts`):** every icon comes from a plan the world is built from: the market and its stalls, the town hall door, kiosks, ice-cream carts, flower barrows, street shows, monuments, car parks (not lay-bys), the harbour and the windmill. Each is named by kind and folder, e.g. "Bookshop kiosk · Docs".
- **Route (`world/mapRoute.ts`):**
  - Clicking a place or a house sets the marker. The route is the shortest way along the street graph: from the courier onto the nearest street, avoiding gardens where it can (`legClear`), along the streets, then off to the marker. Without a connecting street it is a dashed straight line.
  - It is drawn in purple on both maps. It is re-planned after every 3 m the courier moves, so taking another turning gives a new route. Within 6 m the marker clears (arrival).
  - Clicking the marker again clears it. The world beam stays. The on-screen arrow is removed.
- **Minimap:** a radar centred on the courier and turned with them, so ahead is up. It shows about 70 m, with a north badge on the rim. It shows the route, the place icons (market stalls are left to the market's icon) and the marker, clamped to the rim when out of range. Below it a pill shows "➜ distance · destination" with a route, otherwise the nearest place within 30 m.
- **Rendering (`ui/map/drawMap.ts`):** one 2D canvas renderer for both maps, drawn from the layout and plans in `mapInfo`, never from the 3D scene. It draws only what is in view.
- **Road graph fixes, found while checking routes in every census town:**
  1. Several side streets landing on one long stretch were spliced in out of order, so the street ran back and forth. Landings are now sorted along each street.
  2. Streets that cross part-way, with neither ending there, are now joined at the crossing.
  3. A street laid over another along a shared folder edge now meets it at each corner.
  4. A dead end whose paving reaches another street joins it, looking past a twin street that ends at the same spot.
  - The town walkers use the same graph, so their errands improve too.
  - Mean detour (route length ÷ straight distance, 300 random pairs) went from 1.44–2.00 to 1.26–1.42 across all towns. The worst case went from up to 23× to under 2.8×, except one vscode case at 4× round a very large block. Every town is one connected graph.
- **Fix (same day):** on high-DPI screens the map left trails of old frames. The sea fill that clears each frame was drawn under an identity transform at CSS size, so it covered only 1/dpr² of the canvas. It is now drawn under the caller's DPR transform. The minimap also clears its canvas each frame. The view's centre is clamped to the island, so a drag cannot lose the town in open sea. Checked with a 2× device scale after zooming and dragging.

## D-102 — Courts: big folders get lanes, front gardens and a green (2026-12-23)
- **Why:** the user asked for a "professional game town" redesign (an external brief) and showed the map. Judged against RepoFable's own rules (the town is the data, deterministic, any repo), the real problems were:
  - A folder with many files was one big plain treemap of houses. Most of those houses had no street: on repofable 58% of doors were more than 15 m from any street, and on shadcn 57%. The block read as a field of identical sheds, as public/models did on the map.
  - There was no green space with a purpose.
  - At the whole-town view the map was buried under kiosk and cart icons.
- **Courts (`lib/layout/courts.ts`):** a folder with 6 or more houses is laid out like an old town block instead of a treemap.
  - **Bands:** the block is cut into east–west bands, each two rows of houses back to back, with a 6.5 m lane between bands. Every door faces its lane or the block's own street, so the 0/π rotation rule holds.
  - **Plots:** each plot is as wide as its house and its row is as deep as the row's deepest house. Bands are grouped by house size, a street of big houses and a street of small ones, so little ground is wasted. Path order is kept within a row, so related files stay neighbours.
  - **Front gardens:** a 2 m verge stands between every lane or block edge and the plots (`VERGE`). It is needed because kit houses are often drawn larger than their plot.
  - **Cross lanes:** rows longer than about 110 m get cross lanes. They are staggered half a column on alternate bands ("brick bond"), so lanes meet in Ts, never in crossroads.
  - **Setbacks:** houses stand a little forward on their plots (seeded per file), with a garden behind. Front lines are never ruled straight.
  - **Choice of plan:** every band count near the depth's estimate is tried and the best fit wins. The court is used only when it fits about as well as the old treemap; a thin strip of a block keeps the treemap.
  - **Lanes in the data:** they are ordinary `street` roads in `LayoutModel.roads` (`<folder>#lane-<n>`, `<folder>#cross-<band>-<n>`). Traffic, walkers, junctions, lamps and turning circles use them unchanged. Street names give them the narrow-street suffixes (Mews, Alley, Passage, Court) after their folder.
- **Greens:** a court with 24 or more houses keeps a green in the middle of its middle band. Its side is `22 + √houses`, up to 40, and it is kept near square when the block is roomier than planned.
  - **Data model:** it is a new `Landmark` kind `green` with `width`, `length` and `refId` (the folder). `docs/data-model.md` and `src/types` are updated.
  - **Walk world (`world/greenPlan.ts`, `planGreenProps`):** a small park. A tree ring round the edge leaves a gate where each lane comes in, with a lamp either side. Benches on the diagonals face the middle, and one big tree in the middle stands in a ring of flower beds. Lawn-lattice planting, decor groves and paddocks keep off greens.
  - **Map:** a lusher lawn with its tree dots, and a "Models Green" style place (♣).
- **Fit loop:** the look-back that shrinks the town after it has grown now runs 2 boost passes at each size it tries. It also accepts a size where at most 1% more houses fall below the minimum footprint than at the size that fits. Before, one squeezed one-file folder kept the whole town a third bigger than needed. Town sides, before → after: medium 661 → 687, large 1463 → 1585, repofable 892 → 1041, flask 821 → 710, vue 1143 → 1074, shadcn 2552 → 2561, django 3330 → 3190.
- **Result:** doors more than 15 m from a street fell from 42–58% to 4–9% on repofable, vue and shadcn. Flask fell from 53% to 15% (mostly small folders, which keep the treemap). django is unchanged at 11% (thousands of folders of 1–5 files).
- **Map declutter:** kiosks, ice-cream carts, flower barrows and street shows show from zoom 1.8 (was 1.1). The whole-town view now shows only the market, hall, car parks, monuments, greens, harbour and windmill.
- **Latent bugs the new geometry exposed, fixed:**
  1. `boxOnStreet` sampled a fixed 5×5 grid, so a 35 m car park could step over a 6.5 m street between samples. Samples are now at most 3 m apart.
  2. Extra car parks were spaced by their street point, not the pad, and could end up 142 m apart against the 150 m rule.
  3. Thinning street furniture to a budget took every k-th piece, which left short lanes dark. Every street now keeps its first lamp.
  4. Two tests (address boards, green validation) called `expect` per sample and timed out on bigger towns. They now assert once per item.
- **Known, and kept:**
  - "Shrunk" houses rose (repofable 8 → 72 of 718, vue 10 → 40). Kit houses for tiny files are drawn much larger than their plots (an 18×13 barn on a 7×8 plot). The treemap used to hide that overhang in neighbours' yards. Now every house fronts a lane, so `fitBuildingsToStreets` shrinks it to fit (D-095).
  - The 5,000-file layout went from about 50 ms to about 175 ms (budget 500): more fit passes and a few court plans per big block. Measured alone; the parallel suite on a loaded machine inflates it.
- **Not done, on purpose (the brief conflicts with the project's rules):**
  - No district theming by folder name ("PUBLIC = plaza", "TESTS = labs"). It would only fit one kind of repo.
  - PUBLIC is not shrunk. Its size is its file count.
  - No invented landmarks without data (railway station, library, observation tower).
  - No curves for their own sake: the treemap skeleton keeps the stable, readable map and the whole traffic, junction and address stack. Bent lanes are a possible next step.
  - No rooftops, collectibles, hills inside the town or secret paths: these are gameplay features outside the current program.

## D-103 — Garden walks: a stone path from every door to the street (2026-12-23)
- **Why:** the user asked for "a stone path from house to roads", so each house reads as connected to its street. Before, a house stood on the grass with nothing joining its door to the footpath.
- **Planner (`world/doorPaths.ts`, `planDoorPaths`, cached per town in `townDoorPaths`).** It is pure and deterministic: lots, streets (`townStreets`, so the ring road counts) and the kit's door socket (`doorWorld`).
  - **Straight walk:** the walk leaves the door straight ahead, the way the house faces (0/π rule), up to 40 m. It ends 0.4 m inside the first street's footpath, so the footpath covers the join.
  - **Dogleg:** if a straight walk is blocked or longer than 9 m, a dogleg is tried. It goes out through the plot's front (where a plot fence leaves its gate), then either straight to the nearest street or round either side of the plot first. The 8 nearest tries are checked. A dogleg wins only if it is under 0.6 of the straight walk's length.
  - **Clearance:** every walk, 1.8 m wide, clears every other house's drawn footprint. After its first leg it keeps off its own plot.
  - **Coverage:** 97–100% of houses on every cached repo and fixture (django 97.0%, vscode 99.7%, repofable 99.9%). The rest have a neighbour's oversized kit model standing over their door (D-095 overhang).
  - **Speed:** 5,000 houses take about 130–430 ms.
- **3D (`Roads.tsx`, `doorPathStrips`):** each leg is a kerb-dark edge and a cobble paving strip, a shade greyer than the footpaths. They sit in the footpath layer, emitted before the streets, so each street's footpath is drawn over the walk's end. Legs overlap half a walk at a bend, so corners are square.
- **Map (`drawMap`):** walks show as thin stone lines under the streets once a metre is over 1.2 px. Both the minimap and the full map use them.
- **Scenery keeps the walks open (`onDoorPath` keep-out):**
  - A street lamp, bench or crates slide along the verge off a walk, inside the budget, so the furniture count is unchanged.
  - Shop crates and barn carts by the door take the other side of the door.
  - Yard trees, shrubs and decor groves keep off the walks.
  - A plot fence leaves a gap where a neighbour's walk crosses it.
  - Lay-bys, parked dressing and street name posts treat walks as taken.
- **Not done:** walks are not routes for townspeople or vehicles; walkers already reach doors across the grass. Walks are not in `LayoutModel`, since they are derived in the world layer like turning circles.

## D-104 — A closer third-person camera, and a first-person view (2026-12-23)
- **Why:** the user found the walk camera too far from the courier. It sat 7 courier scales back (about 5.4 courier heights) and high up, with a strong tilt-shift blur, so the town read as a miniature and sizes felt wrong.
- **Third person (default):** an over-the-shoulder action-game camera.
  - It sits 3.4 courier scales back (about 2.6 heights), 4 when running and 5 on a vehicle. Default pitch is 0.22, so it stands under 2 courier heights up.
  - It aims at the courier's shoulders, 0.42 scales to the right; the offset eases to centre on a vehicle.
  - Walls pull it in as before. It follows a little more tightly than before.
  - Wheel zoom runs from 0.6 to 3, so the old far view is still available.
- **First person:** the camera sits at eye height, a little ahead of the face, with no lag.
  - The mouse looks up and down (±1.3 rad) and there is a slight head bob while walking. FOV is 72.
  - The courier is hidden. On a vehicle the view is from the saddle.
- **Switching:** V cycles third person → first person → aerial (no aerial indoors). Scrolling all the way in goes to first person and scrolling out comes back. The pause menu has a Camera selector. The rules are pure in `cameraRig.ts` (`nextView`, `wheelView`, `eyeRig`) and tested.
- **Depth of field:** off in first person, because the focus would be the eye. Lighter in third person (bokeh 2.4 → 1.4), so the street reads at full size rather than as a diorama.
- **Not changed:** asset scales. The courier (×2.4) and kit houses (×2.6–4.2) were sized together (D-029, D-031). The far, high camera made them look mismatched, not the scales themselves.

## D-105 — Vehicles change hands: drivers on foot, townspeople borrowing parked vehicles (2026-12-23)
- **Why:** taking a vehicle that someone was driving made the courier look like that driver. The claimed vehicle's rig was built with its stranger driver. The user also asked for the town to react: the driver should be left on the footpath, and townspeople should borrow parked vehicles and park them again elsewhere.
- **Rider look:** `buildRig` takes an optional `look`. A vehicle the courier rides wears `COURIER_LOOK`. A driver's clothes come from `driverLook(colorway)`, so the person who gets out of a vehicle wears what they wore driving it.
- **Bays (`lib/vehicles/bays.ts`, pure):** the D-099 pads are cut into bays.
  - Each bay has a door on the footpath side and the length it fits, plus a map of which vehicle stands in it.
  - Pure choices:
    - `pickBorrow`: hashed from a counter, nearer bays likelier, 25–140 units from the player.
    - `freeBayNear` and `takenBayNear`.
    - `routeEntry`: the nearest street the vehicle fits, driving with the bay on its right (traffic keeps right).
- **Trips (`Fleet`):**
  - **Borrowing:** every 7 s, while fewer than 3 trips are under way, a townsperson walks from the nearest door to a parked vehicle (brisk pace). The bay is reserved for them.
  - **Pull out:** the vehicle eases out of the bay into its lane (2.4 s) and drives with the ordinary traffic for 30–80 s.
  - **Pull in:** it then takes the first free bay it passes (2.4 s), and the driver walks to the nearest door. A borrowed vehicle out of sight long after its time parks in a free bay out of sight.
  - **Displaced driver:** taking a vehicle that is being driven puts its driver on the kerb side of the footpath, in the same clothes. They walk to the nearest parked vehicle (within 160) and borrow it, or home if there is none.
  - **Walkers:** routed like errands (`oneWayWalker` in `life.ts`, keeping to footpaths) and listed in `streetFolk`. The herd draws them first among the townspeople, in a species it has. Traffic gives way to them like any drawn walker.
  - **Clothes:** a borrower keeps their own clothes in a vehicle of another colour; the rig pool key includes the driver.
- **Collision:** parked vehicles are live (`vehicles/parkedBoxes.ts`, joined to the walk collision by `withParked`). A vehicle that drove off, or one the courier took, no longer leaves an invisible wall; this was already true of vehicles the courier took. One that parked is solid.
- **Fixed, pre-existing:** the simulator picked a turn at a junction with `options[(h >> 8) % n]` on an unsigned hash. For hashes of 2³¹ and up that index is negative, and it crashed on `world.onRoute[undefined]`. Borrowed vehicles' ids hit it at once; planned ones could too. Now `>>>`.
- **Not done:** borrowers don't use the courier's stashed vehicles. Walkers on foot don't wait at zebra crossings: they are unpaced, so their pose is a plain function of time. No borrowing on reduced motion.

## D-106 — Feeding the animals (2026-12-23)
- **Why:** the user asked to be able to feed an animal they are near.
- **Prompt:** within 2.8 courier scales of a hungry animal, and nearer than any door, F offers its food:
  - "Feed the sheep some hay"; goats (the tan sheep) and cows get hay too.
  - "the hen some grain", "the dog a biscuit", "the cat a fish".
  - Townspeople are not fed.
- **How it fits the pure animal walks (`walk/feeding.ts`):** an animal's pose is `animalPose(a, t)`, a function of time. A meal pauses the animal's own clock, `tau = t − base − held`, for FEED_TIME (4.5 s). It stops where it stands, turns to the courier, and afterwards walks on from that same spot with no jump. (D-107 extends the hold to the whole outing with the courier.)
- **Look:**
  - The courier turns to the animal and does the "interact" gesture.
  - The animal lowers its head, nods as it chews, and gives a small hop at the end. Its legs stop trotting: `aStill` now works in the animal shader too.
  - A pile of its food lies at its mouth and shrinks as it eats. Three hearts float up as it finishes (`FeedFx`).
  - With sound on: three soft crunches and a chirp.
- **State:** module state like `ride` (`feeding.entries`, cleared for a new town; `feeding.count`). The herd keeps each eating animal's place for the effects layer.
- **Not done:** there is no food to buy or carry. (Following came in D-107.)

## D-107 — Fed animals follow the courier (2026-12-23)
- **Why:** the user asked that animals follow them after they feed them.
- **Outing (`walk/feeding.ts`, run by the herd each frame):**
  1. After the meal, the animal follows the courier for FOLLOW_TIME (60 s).
  2. Then it walks back to the spot where it ate and picks up its own walk there.
  - Its clock (D-106) stays stopped from the meal until it is home, so its path pose stays that spot and it rejoins with no jump. The clock then runs behind by the length of the outing.
  - It stays full, with no prompt, while it is away and for FULL_TIME (now 20 s) after it is home.
- **Walking in the courier's footsteps:**
  - The herd keeps a breadcrumb trail of where the courier walked (a crumb every 0.8 courier scales, up to 300). A jump of more than 20 scales, such as a new spot or a door, starts it again.
  - Each follower aims at a point measured back along that trail: the first at 1.7 scales, each next one 0.85 further, alternately a little left and right. So a line of animals follows round corners and past houses without cutting through them.
  - It slows as it gets to its place, and it can go a little faster than a running courier (4.4 scales/s). A vehicle leaves it behind; further than 45 scales away it gives up and goes home.
  - Indoors, the courier counts as being at the door they went in by, and the followers wait there.
- **Going home:** back along its own steps, newest first, at a trot, then to the spot where it ate. A very long outing forgets its first steps (600 kept); from the oldest it goes straight home.
- **Look:** legs walk while it moves and stand while it waits. The hearts from the meal float up from it as it sets off.
- **Frame clamp:** the follow step uses the courier's 0.05 s frame clamp, so on a slow frame both slow down together.
- **Not done:**
  - Followers don't collide with the world; they rely on the trail. On the way home a straight leg can cross a fence.
  - Feeding a follower again doesn't keep it longer.
  - There is no cap on how many follow. Each fed animal takes the next place in line.

## D-108 — The town square fills its field, in a shape of its own (2026-12-23)
- **Why:** the user found the plaza the weakest part of the town. It was a circle in a square field, with stalls evenly round its rim. It did not use the field, and it read as a stamped shape. A real square fills its block and is shaped by the streets round it.
- **Data:** the square landmark keeps its `radius` and gains `width` and `length`: its whole field inside its streets, as greens already have (D-102). `docs/data-model.md` and `src/types` are updated, and the layout snapshots change by those two fields only.
- **Shape (`world/plazaShape.ts`, pure, cached per layout):**
  - The paving is a rounded rectangle inside a lawn verge at least 0.8 wide. Each corner has its own radius: one large, one tight, two between, in a seeded order.
  - Each side is bowed. The side facing the widest street running past bulges out towards it. The others curve in by up to 5% of the side, or out a little, with an S-wave on top.
  - Each side keeps back only the room its own bulge needs, so the paving covers over 80% of the field (a circle would cover under 79%).
  - Seeded by the square's id, so every town differs and the same town is always the same.
  - Every inset of the shape is sampled point for point, so kerbs, stall lines and the strolling loop follow it exactly.
- **Layout (`marketPlan.ts`):**
  - **Ways in:** one in the middle of each side: wider facing the main street, narrower on a side with no street (people cross the lawn), and one where a street comes up to the field. Ways that are close together merge.
  - **Stalls:** along the line at stall depth inside the kerb, between the ways in. A stall goes wherever its whole footprint stands inside the kerb and clear of the stalls already placed. So straight sides fill in rows, a round corner takes stalls round its curve, and a tight corner takes none. Each row is centred in its stretch. Slots with no stall get crates and flower tubs in turn.
  - **Aisle:** the strolling loop follows the shape, clear of the shoppers at the counters.
  - **The open middle:**
    - A pale path runs from each way in, across the verge from the footpath, to a pale round of stone with the fountain. Four benches face the fountain, with planters and lamps.
    - Between the paths, where the middle has room, up to six raised beds stand, the roomiest first.
    - The bed nearest the main way in holds a statue of the repository, named on its plaque and facing the way in. The others take turns: a tree with a ring of flowers and a bench facing the fountain beside a lamp, or a bed of flowers.
  - **Verge:** a tree and shrubs in each field corner a round corner leaves roomy, and flower beds along a side that curves in.
- **Rendering (`MarketLayer`):**
  - The paving, the paths and the round, and the kerbs are flat polygons in world space, so the cobble pattern runs on. The kerb is broken where a path crosses it.
  - Beds, the statue, stalls, crates and planters are one geometry. Stall signs and the statue's plaque share one atlas.
  - Trees, flowers, shrubs, benches and lamps come from the prop kit (`marketProps`).
- **Integration:**
  - The rest of the town keeps out of the whole field, verge included (`inSquareField`, `inMarket`). That covers street furniture, yard planting, the town's decor (except the fountain), parked vehicles and pads, vendors, monuments, turning circles and animals.
  - Townspeople stroll the shaped aisle. Both maps draw the real outline. The courier's tricycle waits on the footpath outside a way in.
- **Result:** every census town keeps all its stalls (flask 6 of 6, vscode 14 of 14). Towns of 50 or more units across get 2 to 4 beds and a statue. flask (38) gets three flower beds round its fountain.
- **Not done:**
  - The orbit view still draws the old round plaza and its ring of stalls.
  - Beds are round.
  - No second fountain.
  - The verge is plain lawn where no corner or curve leaves room.


## D-109 — A furnished house, a file read as a book, and a square with its own block (2026-12-23)
- **Why:** inside a house the rooms were bare boxes. Reading a file opened the side panel, whose code text was near-white on paper in a dark system theme. On the map the square shared its block with houses, with no street between them.
- **Code text:** the panel and the code view set their own dark text, so the page's dark-mode foreground no longer bleeds into plain tokens.
- **The book (`BookReader`, `src/lib/code/book.ts`):**
  - In walk mode, opening a file or a room shows the file full screen as a book: two pages to a spread (one when narrower than 900 px), the source highlighted on paper, line numbers, and a running head naming the function.
  - The first page is the title and contents: language, name, path, size, a link to GitHub, and every symbol with the page it starts on, each a link to that page.
  - Opened from a room, it starts at that function's page with its lines marked.
  - Pages break between lines, never inside one; a long line wraps. Breaks are pure and tested, from the measured page size.
  - The reader's place is a source line, not a page number, so resizing keeps the same code in view.
  - Keys: arrows, Page Up/Down and space turn pages; Home and End; Esc, F (the key that opened it), Q or the close button shuts the book.
  - While open, the book has the keyboard and the mouse. It releases a captured mouse as it opens, so the pointer can turn pages and Esc reaches the book instead of the browser (with the mouse captured, the browser uses Esc to release it). No other listener hears a key: not the pause menu, map or palette. The courier stands still, and a key held as the book opened is dropped. Closing with F or the button captures the mouse again; after Esc the browser refuses that, so the next click on the scene does it.
  - The orbit view keeps the side panel.
- **The square's block (`marketStreets` in `layoutRepo.ts`):** a street is laid along every side of the market field that faces the rest of its block and has none, the width of the block's own streets, joined to the streets at each end. A side on the town's outer edge stays open. So the square always has a block to itself (flask, vscode, shadcn and others gained streets; django and vue had them already).
- **Interior (`walkInterior.ts`):** still one gallery of rooms, each furnished from its function:
  - plank floors, panelled walls under plaster, ceiling beams, a door frame and a mat;
  - a red runner down each corridor with lamps hanging over it;
  - a rug in the room's kind colour;
  - windows (one, or two if exported) with frames, glazing bars, sills and curtains;
  - a desk with a chair, papers and an inkwell for each two parameters;
  - a bookcase of many-coloured books if it has a doc comment;
  - a floor lamp, a potted plant in a roomy room, and a slanted lectern with the book open on it;
  - its name on a wooden board.
  - Book heights and plank shades come from a hash of the room id, so the same file is always furnished the same way.
  - Glass and lamp shades are drawn unlit, in a second instanced mesh.

## D-110 — Watering the flowers (2026-12-23)
- **What:** next to any flowerbed the town draws (street, yard, green or square), F waters it, as with feeding (D-106).
- **How it looks:** the courier turns to it and tips a green can over it. Drops fall in arcs onto the bed, with a patter and a chime. Blossoms in the bed's own colour and bright garden colours pop open one by one, with sparkles.
- **Timing:** the blossoms stay open for 45 s. The bed can be watered again once it has dried, 60 s after watering.
- **Code:**
  - `watering.ts` indexes the flowerbeds from `allProps`, on a 24-unit grid so the nearest one is cheap to find.
  - `WaterFx` draws the can, drops, blossoms and sparkles in four instanced meshes, and keeps the clock.
  - A bench right beside a bed still offers "Sit" first.
- **Not done:** the bed's own model does not change; watering is not saved between visits.

## D-111 — Several squares in a bigger town (2026-12-23)
- **Why:** a big town had one square in its middle; the rest of the town had none.
- **How many:** one square under 150 files; then one more for each 400 files past 150, up to four (`squareCountFor`). So flask gets two, a 500-file repo three, vscode four.
- **Data model:** `square` landmarks may repeat. The market square comes first, with the same id as before (`<repo>:square`) and no `refId`. Each neighbourhood square has id `<repo>:square:<folder path>` and its folder as `refId`. Consumers that want "the" square still take the first; keep-outs (`inSquareField`) cover them all.
- **Layout (`marketHost`, `layoutRepo.ts`):**
  - A neighbourhood square goes in a folder whose block is at least five of its fields and wide enough to hold the field in its middle. It is at least 22% of the town's diagonal from the squares already placed, and no folder holds two.
  - Among folders far enough apart, the one nearest the top of the tree wins (a real neighbourhood, not a test-fixture folder deep inside one), then the furthest away, then by path.
  - Its radius is 75% of the market square's, at least 12 and at most 16.
  - The field leans to the middle of its own block, not to the town's centre, and is not cut with lawn strips beside it, so the folder's own houses face a street, not a lawn.
  - Each field gets its street ring (D-109); squares side by side share the street between them.
  - Every field keeps its own share in the fit loop.
- **Each square's plan (`planMarkets`):**
  - A neighbourhood square's stalls are its folder's sub-folders, biggest first. With fewer than four, the next level of sub-folders, then the folder's biggest real files (never a collection).
  - Its statue is of its folder, and it is named for it on the map (e.g. "Extensions Square").
  - It has a smaller fountain, so benches fit round it.
  - A shopper at a counter is left out where a tight curve would put them on the strolling loop.
- **Everything else:** the 3D layer, props, fountains, festoon lights, collisions, the maps and their places, and the townspeople strolling the squares now cover every square.
- **Costs:**
  - Layout snapshots changed for the medium, large and capped fixtures.
  - The 5,000-file layout takes about 195 ms alone.
  - The medium town's reflow leaves 3 more of 500 doors far from a street (8.0%, from 7.4%), none near a square; the court test's limit is now 8.5%.
  - The borrowing test runs 330 s instead of 260 s: in the reflowed medium town the first borrowed vehicle parks again at 264 s.
- **Not done:** the orbit view still draws only the market square, and as a round plaza.

## D-112 — Fountains run (2026-12-23)
- **Why:** fountains stood still. The crossroads fountain (a docs or examples folder's monument) even had its drops frozen in the air.
- **What:** every fountain now runs:
  - a jet rises from the spout and falls back into the upper bowl;
  - water spills all round the bowl's rim into the basin;
  - rings spread across the basin, white at first and fading into the water, and a small ring forms in the bowl where the jet lands.
- **Where (`fountains.ts`, pure and tested):**
  - The kit's fountain (each square's), from its model's proportions times its prop scale.
  - The crossroads fountain, from its model in `streetModels` (`MONUMENT_FOUNTAIN`). Its frozen beads are gone.
- **Drawing (`FountainWater`):**
  - Two instanced meshes: drops and rings.
  - Only the 14 fountains nearest the courier play, chosen twice a second.


## D-113: Fewer butterflies, and more detail on street furniture and the scooter
- **Why:** butterflies swarmed (22 at once) as flat bow-ties. The bench, lamp, folder sign, street-name posts and scooter were blocky.
- **Butterflies (`AirLife`):**
  - There are 8 now. Each has fore and hind wings shaded root to rim, and a body with a head and antennae. The wings flap about the body.
  - Each one flutters round a real flower bed near the courier (`watering.index.beds`), so they gather where the flowers are.
- **Kit models (`blender/scripts/nature.py`), with their outer sizes and key points unchanged:**
  - Bench: cast-iron ends with splayed legs, armrests and feet; three seat slats and three tilted back slats. The seat top is still 0.41, so sitting lines up.
  - Lamp: a stepped base, a post with collars, a ladder bar, and a four-paned lantern with a frame and cap. The light is still at 1.7.
  - Folder sign: squared posts on stone footings, capped tops, corner brackets, an arched crest, and a window box of flowers. The board keeps its place and size, so the folder name still sits on it.
  - `assets.ts` has the new triangle counts and sizes.
- **Street-name posts (`AddressLayer`):** a stone step, a flared iron foot, gilt rings and collars, and a ball-and-spike finial. Each plate has end knobs, kept clear of the text.
- **Scooter (`vehicles/models.ts`):** a rounded rear cowl, side panels with chrome strips, a tilted leg shield, a piped seat, a rear rack, a tail light, a number plate, an exhaust and a kickstand. The front has a fender, steering column, ringed headlight, grips and mirrors. Wheel size, wheelbase and rider pose are unchanged.

## D-114: The butterflies' upgrade for every creature, and cows of their own
- **Why:** the butterflies' upgrade (D-113) went down well, and every other creature was still a blob of a few primitives. Cows were the sheep model, scaled up, in a cow's coat.
- **Fireflies (`Fireflies`):**
  - There are 36 now, down from 70. Each is a small beetle with wing cases and antennae, a glowing tail that pulses, see-through wings beating fast, and a soft halo so the light still reads from across a street.
  - Two in three hover over a flower bed near the courier; the rest drift in the cell round them.
- **Birds (`AirLife`):** gulls with a white body, a grey back, a yellow beak and a fanned tail, on two hinged wings shaded white to black-tipped. They beat their wings for a while, then glide on a shallow V, banking into their circle.
- **Shared shapes (`insects.ts`):** `tinted`/`mergeParts` (painted parts merged into one draw call), `insectWing`, `birdWing` and `birdBody`.
- **Farm animals (`blender/scripts/nature.py`):** sheep (a fleece of puffs, a dark face with a woolly cap), dog (white socks, blaze, collar and tag, tongue, curled tail), cat (white bib and paws, pink-lined ears, slit-pupil eyes, whiskers, curling tail) and hen (wings, a tail fan, a three-lobed comb, a wattle, toes). Footprints are kept within the scale bible; the cat was trimmed to 0.38 tall to stay under its 0.4.
- **Cows:**
  - A model of their own (`cow.glb`): a deep barrel, hips and chest, cream patches, white stockings and dark hooves, an udder, a collar and bell, a broad head with a pink muzzle, horns, and a tufted tail.
  - The herd scales it by 1.3, where the sheep stand-in was scaled by 1.5, so cows stay a little larger than before.
  - `MODEL` in `herd.ts` has no borrowings left.
- **Rules for any new animal model (in the script):**
  - The trot shader swings fixed-colour parts below 0.2 from a hip at 0.2, so only legs, hooves and paws are fixed colour down there. Coat may go lower.
  - Fixed colours avoid pale blue and gold, which glow at night as glass and lanterns.
- **Cart horses and donkeys (`vehicles/models.ts`):**
  - Rounded barrel, chest and rump; a paler belly; a donkey's dark cross; an arched neck with a tufted mane and forelock; a pale muzzle with nostrils; eyes with whites; ears (a donkey's long and dark-tipped); a horse's blaze and blinkers.
  - Collar, hames, girth, saddle pad and bridle, and a horse's flowing tail or a donkey's tufted one.
  - Jointed legs with a fetlock and hoof. The leg pivots are unchanged, so the gait is unchanged.

## D-115: Falling petals as real petals
- **Why:** the blossom petals drifting down over the town were still flat bow-ties of two triangles, the last flying thing not upgraded with the creatures (D-113, D-114).
- **What (`AirLife`, `insects.ts` `petalGeometry`):**
  - Each petal is a rounded teardrop, cupped across its width and curled along its length, deeper in colour at the base and pale at the tip.
  - They tumble as they fall: spinning, rocking and flipping, with a side-to-side swoop like a falling leaf.
  - There are 28, down from 40.

## D-116: A square laid out like a planned garden, and flowers planted in kyaris
- **Why:** the square looked cluttered and unplanned.
  - Beds were dropped wherever there was most room, so they came out uneven in size and lopsided.
  - Every tree bed brought its own bench and lamp, crowding the fountain's.
  - Empty stall spots were filled with stacked crates.
  - Flowers everywhere were beads on sticks, and in the square's beds they were half sunk into a raised top.
- **The square (`marketPlan.ts`):**
  - **Beds:** one sits in the middle of each sector between two paths, or two in a very wide one. All of them are on one ring round the rosette, and all are the same size. That size is the smallest among the sectors not much tighter than the roomiest; a sector too tight keeps no bed and does not shrink the rest.
  - **Pairs:** beds come in pairs across the fountain, so when a sector can't take one, the bed facing it goes too.
  - **Sculpture and trees:** the sculpture sits on the bed nearest the main way in. Going round from it, beds alternate tree and flowers, so the beds facing each other match. The thresholds follow what fits: the statue's plinth is 1.7 wide, so a bed of 2.2 holds it, and a tree needs 2.4.
  - **Fountain:** there is a bench in each sector, facing the water with its back to that sector's bed. A pair of lamps flanks each path where it reaches the rosette. The planters on the axes, and the extra bench and lamp per tree bed, are gone.
  - **Stalls:** stalls stand 2.8 apart instead of 1.6. An empty stall spot gets a flower tub, not crates.
- **Kyaris:**
  - **Street, yard and verge beds:** `flowers-a` is now a round kyari: a ring of tilted bricks in two reds, soil heaped a little, and plants in rings. In the middle is a tall bloom, then two rings in the bed's own colour (the instance accent), then low white flowers along the edge, with leafy mounds under them. It has 1,940 triangles; a large town has about 160 beds.
  - **The square's beds:** they are kyaris too, with a brick edge and a low bed inside. The flower beds are planted out with `flowers-b` clumps (a tall bloom among six) in even rings, one colour per ring; a tree's bed has one ring round its edge. The clumps count as beds for watering.
  - **Other flowers:** monument beds, market planters, the flower stall's pots, the flower barrow and the turning circles' planters now use a shared `Mesher.flower`: five petals round a warm brown centre, on a stem.
  - **Colours:** flower centres are brown, not yellow, which the night shader would light as a lantern.

## D-117: Strolls and seats in the square, slow cattle, solid paddock fences, short-lived pet followers
- **Why:** the user saw several things that looked fake:
  - people in the square marched round its edge in straight lines and never sat down;
  - cows trotted inside their paddock at running pace;
  - anything could walk through a fence;
  - every fed animal followed the courier, and for a whole minute.
- **Strolls (`src/world/strolls.ts`, `life.ts`):**
  - A plaza walker now takes a planned stroll. It starts at a stall counter or a bench seat, follows the aisle to a path, and turns in along the path to a ring round the fountain, between the basin and the benches. It goes round the ring to its end's side, then sits on a seat or walks back out to another counter.
  - A start right beside its end takes a whole extra lap, so the walk still leaves where it meant to.
  - Each spoke meets the aisle where the path's own line crosses it: nearest in angle, not in distance. On a squarish aisle the nearest point is a corner, and a spoke from there cut across a bed.
  - Routes are resampled to even steps, given a gentle meander, and rounded with three passes of Chaikin corner cutting. Ends are kept exactly.
  - Pauses: 14–30 s on a seat, 3–8 s at a counter.
- **Sitting (`glbKit.ts`, `herd.ts`):**
  - Half the strollers take two seats, one at each end. Each bench has two seats either side of its middle, and no seat is used by two people.
  - A walker paused at its seat is drawn sitting: placed on the bench at seat height, facing the way the bench faces. A per-instance `aSit` attribute bends the walker shader's legs: thigh forward at the hip, shin straight down from the knee.
- **Cattle (`life.ts` `planCattle`, `gaitRate`):**
  - Each cow ambles a few steps round its own patch at 0.28–0.4 units a second (a person walks about 1), then grazes for 7–15 s.
  - Every animal's legs step at its own pace: a per-instance `aRate` scales the quad trot shader.
- **Fences (`propPlan.ts` `paddockFootprints`, `scenePlan.ts`, `life.ts` `inPaddock`):**
  - Paddock rails and haystacks are solid footprints, so the courier gets into a paddock only through its gate.
  - Roaming animals keep 2.5 units clear of every paddock. Plot fences were already solid, and roamers already keep clear of whole lots.
- **Paddock flowers:** a border of flower clumps, in one colour per paddock, now lines the front rails either side of the gate, beside the existing kyaris.
- **Feeding (`feeding.ts`, `herd.ts`):** only dogs and cats follow the courier after a meal, and for 25 s instead of 60. Every other animal eats and walks on.

## D-118: Fruit trees, banana plants on a beach, fruit to pick that grows back
- **Why:** the user asked for trees with apples, mangoes and other fruit; banana plants by the outer ring road, on the beach; and fruit they can pick, which grows back after a while.
- **Models (`blender/scripts/nature.py`):**
  - **`tree-fruit`:** an orchard tree with an open-pruned trunk of three limbs. The lower canopy is one plain ellipsoid, so the app knows exactly where fruit can hang.
  - **`tree-banana`:** a green pseudostem with old brown sheaths at its foot, seven long arching leaves with pale midribs, and a stalk arcing to a purple bud.
  - Both are built at real size in metres, 2.6 times the old kit units, so the scale audit passes them without adding to its legacy list.
  - The fruit is not part of either model.
- **Where they grow:**
  - Every second back-yard tree, and one in four lawn-lattice trees, is a fruit tree (`propPlan.ts` yard planting), drawn at 0.8 of a shade tree's canopy so its fruit is within reach.
  - Each tree's fruit comes from a hash of its position: apple, mango, orange or pear.
  - Banana groves of two or three plants stand round the ring road on its shore side, near the water (`walk/bananaPlan.ts`).
  - There is at most one grove per 120 of decor budget, so a medium town has about 60 plants. Groves give way to the ring's stalls, the windmill, the paddocks, the harbour pier and every other prop. A plant whose leaves would hang over water is dropped.
- **Beach (`Ground.tsx`):** a 4.5-unit band of sand runs along the inside of the island's edge. It is built as a strip between two concentric rounded rectangles, because a shape-with-hole triangulation is unreliable on the largest islands.
- **Fruit (`src/world/fruit.ts`, `walk/FruitLayer.tsx`):**
  - A fruit tree carries 12 fruit, spread by the golden angle round the lower canopy from 4° to 40° below its widest part. A banana plant carries one bunch.
  - Each fruit kind is one instanced mesh, filled each frame from the 90 nearest trees within 75 units of the courier.
  - A fruit inside the foliage cutaway is hidden with its canopy, so it never floats in the air.
- **Picking (`interactions.ts`):**
  - F within 1.5 × PLAYER_SCALE of a ripe fruit, hanging no higher than 1.75 × PLAYER_SCALE, picks it: "Pick a mango", "Pick the bananas", and so on.
  - The fruit flies to the courier's hand with a pluck sound (`playPluck`).
- **Regrowth:** a picked fruit is gone, then comes back small and green and swells and ripens over its last 30 s. Fruit regrows in 90 s and bananas in 150 s, and only ripe fruit can be picked. Picks and the basket count are plain module state (`orchard`), like `watering`.
- **Deterministic:** the same town always bears the same crop in the same places.

## D-119: A wooden park bench, and townspeople who sit properly
- **Why:** the user found two faults.
  - The bench's legs were on backwards. Both pairs leaned with their feet tucked in under the seat: the front legs were tilted +8° and the back legs −10° about X, the wrong way round.
  - Sitters looked wrong. Their back sank into the backrest, and their feet dangled well above the ground.
- **Bench (`nature.py` `bench`):**
  - It is now all wood. Four square legs: the front pair straight, the back pair raked back at the foot and running on up as the back posts.
  - Aprons run under the seat, with a low stretcher and side rails between the legs.
  - The seat has four slats with gaps. Three back slats lean back with the posts, and wooden armrests sit on the front legs. Bolt heads mark the joints.
  - The seat top is still at 0.41 and the length still 1.0, so the courier's sit and the two seats per bench still line up. It has 1,088 triangles.
- **Pose (`glbKit.ts` walker shader, `herd.ts`):**
  - Thighs are level (90° at the hip), and shins hang straight down from the knee.
  - The chibi legs are too short to reach the ground from a bench seat. So, when sitting, the shin (the trousers between the knee and the shoe top) is drawn 1.95 times longer, and the shoe moves down with it. The feet then rest on the ground.
  - Arms come 0.45 rad forward, hands towards the lap.
  - The body sits 0.12 forward of the bench's centre line (`SIT_FORWARD`), so the back rests against the slats instead of passing through them.

## D-120: A beach worth walking on, with coconut palms
- **Why:** the user found the beach too empty. A wide grass verge ran between the ring road and the water, with only a thin line of sand and a few banana plants. They asked for more creativity on the beach and for coconut trees.
- **Room (`island.ts`):** the island's margin grows by `BEACH_ROOM` = 10, so even a small town has a real beach beyond its ring road.
- **Sand (`beach.ts`, `Ground.tsx`):** the sand now starts at the ring road's outer edge plus a 3-unit grass verge (`beachInner`, a rounded rectangle whose corners follow the road's own). It runs from there to the island's edge. The ground is still one quad strip between two rounded rectangles sampled at the same corner angles, so it holds on the largest islands. `BEACH_BAND` is gone, and `RING_CORNER` is now exported.
- **Planner (`walk/beachPlan.ts` `planBeach`, replacing `bananaPlan.ts`):**
  - Spots sit at even steps round the ring road, at most one per 45 units of decor budget. On sand at least 12 deep they come in two staggered rows: a back row of shade and huts, and a front row of play and boats.
  - Each spot gets a seeded vignette:
    - a coconut grove of 2–3 palms leaning out towards the water;
    - a banana grove;
    - a parasol with two loungers whose feet point to the sea;
    - a row of 2–4 bathing huts by the verge, doors to the sea;
    - a sandcastle with shells and a starfish;
    - a rowboat pulled up near the water, with driftwood.
  - A lifeguard tower stands every 220 units of shore, with at least six other spots between two towers. Lone palms fill in between.
  - A vignette is placed whole or not at all.
  - Everything keeps clear of the water's edge, the ring's stalls and shows, the windmill, the paddocks, the harbour pier and every other prop.
- **Data:** huts, parasols, loungers, sandcastle flags and boats take the signature tone (`districtSignature`) of the nearest top-level folder. That is the same tone its houses carry, so the beach shows which part of the repository it fronts.
- **Collision (`beachFootprints`):** palm and banana stems, the parasol's pole, huts, the tower, boats, loungers and sandcastles are solid. Leaves and parasol canopies are walk-under, and shells are walked over.
- **Coconuts (`fruit.ts`):**
  - A new fruit kind, `coconut`: five per palm, ringed under the crown (`PALM_TOP`), green to brown. They regrow after 180 s.
  - They hang far above `PICK_TOP`, so they are the one exception to it: under a palm the prompt reads "Shake down a coconut", and the coconut drops into the courier's hand.
- **Models (`nature.py`, 8 new GLBs):**

  | Model | Triangles |
  |---|---|
  | `tree-coconut` (built at real size like the other fruit trees) | 2,796 |
  | `beach-umbrella` | 308 |
  | `beach-lounger` | 836 |
  | `beach-hut` | 952 |
  | `sandcastle` | 1,116 |
  | `lifeguard-tower` | 1,152 |
  | `rowboat` (one lofted hull) | 396 |
  | `beach-bits` | 416 |

## D-121: Working shops: customers who buy, and a menu for the courier
- **Why:** the user wanted every shop and stall to work like a real one: customers come, buy and go, and the courier can walk up, see a menu and take an item. Until now each stall had a frozen "waiting shopper", and errand walkers paused at a counter and walked back empty-handed.
- **Shops (`shops.ts`):** one list of every shop: each market square's stalls, plus the street kiosks, ice-cream carts and flower barrows. Shows (puppets, music, juggler) have an audience, not customers, so they are not shops. Each shop has a front, where people are served (`shopFront`), and `shopAt` only serves from in front of the counter, never from behind it.
- **Goods (`goods.ts`):** a shop's trade says how its goods are carried away:

  | Shop or trade | Carried as |
  |---|---|
  | fruit, remedies, cloth | a paper bag |
  | bakery | a loaf |
  | books | a book |
  | pottery | a jug |
  | flowers, flower barrow | a bouquet |
  | ice-cream cart | a cone |

  Everything except the loaf takes the shop's own colour, so a bag shows where it came from.
- **Route ends (`life.ts` `RouteEnd`):** each end of a walker's route can now carry a purchase (`buys`), a heading (`face`), its own `dwell`, and `indoors`. `walkerLeg` says which end a walker stands at, or which end they are walking away from. `carriedBy` returns what they hold: the purchase from the end they last left. It is handed over only as they turn to go.
- **Customers:**
  - Every street stand has its own regular (`planRegulars`): someone from the nearest house not already a regular. Regulars come on top of the town's residents, and townspeople are streamed, so the per-frame cost does not grow.
  - A regular walks from their door to the counter, stands 5–8 s facing it, then walks home carrying what they bought. They go indoors (not drawn) for 20–60 s, then come out for the next errand.
  - Other shopping trips stand at the counter's second place, so two customers stand side by side.
  - In the market squares, a stroller whose route ends at a counter buys there. Customers stand at one of three places along the counter.
  - The frozen waiting shoppers on stalls and kiosks are gone, along with their footprints.
- **Drawing (`herd.ts`, `goodsModels.ts`):** one instanced mesh per kind of goods, refilled each frame, holds what the townspeople near the courier carry, in front of the chest (`CARRY_AT`). A customer at the counter faces the shop, and a walker indoors is not drawn.
- **The courier (`interactions.ts`, `ui/ShopMenu.tsx`, `walk/shopping.ts`):**
  - Standing at a shop's front, the prompt reads "Shop at <folder>". A shop wins over a vehicle parked beside it.
  - F opens the menu: the shop's awning stripes, the seller's greeting, and the shelf.
  - The menu is the shop's folder read as stock (`shopMenu.ts`): one item per file, biggest first, at most 8. Each item is named by a seeded pick from what the trade sells ("Sourdough loaf", "Mint chip", "Atlas"), with the file it comes from and its size as its weight. The file name opens the file as a book.
  - "Take" (or keys 1–8) puts the item in the courier's bag. The courier then holds the latest item in the right hand, attached to the forearm bone. Esc or F closes the menu.
  - While the menu is open it has the keyboard, and the courier stands still. Esc is stopped in the capture phase, so it does not also open the pause menu.

## D-122: Coins, and money that goes round
- **Why:** the user wanted a proper currency. The courier earns coins by calling at houses and by selling the fruit they pick, and spends them at the shops: items go into a cart and are paid for at the counter.
- **Circulation (`economy.ts`, pure):**
  - **Houses pay the courier.** A delivered parcel pays `parcelFee` (12 + twice the house's tip). A call at any other door earns a tip (`houseTip`, 1–8 coins, growing with the file's size), at most once every 4 minutes per house.
  - **The courier pays the shops.** What goes in a shop's cart is paid for into that shop's till.
  - **Shops buy the courier's fruit.** A fruit stall or greengrocer pays the full price; any other shop pays half, at least 1 coin. A shop can only pay out what is in its till.
  - **Townsfolk fill the tills.** D-121's customers add one sale every 12 s, up to three times the till's starting float.
- **Prices come from the repository.**
  - An item costs `itemPrice` of the size of the file it is made from: 1–25 coins. Ice cream costs 0.6× and flower-barrow bouquets 0.8×.
  - A shop's till starts with a float of 20 plus half the value of its shelf.
  - Fruit prices:

    | Fruit | Price |
    |---|---|
    | apple, pear | 2 |
    | orange | 3 |
    | mango | 4 |
    | bunch of bananas | 6 |
    | coconut | 7 |
- **Parcels (`walk/wallet.ts` `nextParcels`):** when the basket is empty, three more parcels are loaded for houses further along a seeded tour of the town, so delivering is a steady job.
- **The wallet (`walk/wallet.ts`):** coins and picked fruit, starting at 10 coins. It is saved in the browser per repository (`repofable:wallet:<repo>`), so a town's savings are still there next visit. Each change is noted for the HUD.
- **The shop counter (`ui/ShopMenu.tsx`):**
  - **Buy tab:** each item shows its price. Add (or keys 1–8) puts it in the cart, with − to take one out. The cart shows the item count and total. Pay (or Enter) is disabled, with "N short", until the courier can afford it.
  - **Sell fruit tab:** each fruit in the basket shows this shop's offer, with Sell 1 and Sell all. When the till runs dry the seller says so.
  - The courier's coins and the shop's till are shown at the top. Tab switches between the tabs.
- **HUD (`ui/hud/CoinHud.tsx`):** under the location chip: coins, the fruit in the basket, and earnings and payments as they happen ("+24 Parcel delivered to blog.rst", "−19 Paid examples"), in green or red.
- **Sound:** `playCoin`, two bright pings, or three for a big sum.
