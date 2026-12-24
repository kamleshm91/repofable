# RepoFable — Progress

Update this file at the end of every working session. A fresh Claude Code session should be able to read this file and know exactly where to continue.

## Current status
- **Current phase:** Phase 12 — Polish and launch (code complete; deployment needs the owner; awaiting direction)
- **Status:** Done apart from the frame-rate targets. Tagged `phase-0` to `phase-8`. Phase 4's FPS target still needs a manual check (see Known issues).
- **Last updated:** 2026-12-21
- **Next step:** Before Phase 9, run `?stats=1&quality=medium` on a laptop with a GPU for a 1,000-file repo (target 60 fps) and `quality=low` for 3,000 files (target 30 fps), and tell me the numbers. Then Phase 9 — Living world (read `docs/phases.md`).

## Phase checklist
- [x] Phase 0 — Scaffolding
- [x] Phase 1 — Repo ingestion
- [x] Phase 2 — Parsing
- [x] Phase 3 — Layout engine
- [x] Phase 4 — Grey-box town
- [x] Phase 5 — Navigation and zoom levels
- [x] Phase 6 — Code inspection panel
- [x] Phase 7 — Interiors
- [x] Phase 8 — Stylized look (Pixar-inspired) — FPS targets unmeasured
- [ ] Phase 9 — Living world
- [ ] Phase 10 — Git history and time travel
- [ ] Phase 11 — Deep scan and dependency roads
- [ ] Phase 12 — Polish and launch

## Done
- Moved the Create Next App scaffold from `app/` to `src/app/`, `@/*` alias now maps to `src/*` (`tsconfig.json`).
- Installed all Phase 0 dependencies. `three` pinned to 0.187.0 (see Known issues).
- Scripts: `dev`, `build`, `lint`, `typecheck` (runs `next typegen` first), `test`. Covered by `tests/smoke.test.ts` (trivial).
- Folder skeleton per CLAUDE.md, `.env.example`, `.gitignore` (`.cache/`, `.env*` except `.env.example`), README.
- `src/types/*` mirrors `docs/data-model.md` (full types, not empty stubs).
- Phase 0 cube scene (`SceneLoader`, `Scene`) was replaced in Phase 4.

- Phase 1: `src/lib/github/{url,errors,ignore,cache,api,loadRepo,loadFile,http,server}.ts`, `src/lib/model/{language,buildRepoModel,types}.ts`, `src/types/api.ts`, routes `src/app/api/repo/route.ts` and `src/app/api/file/route.ts`. 127 tests in `tests/lib/**` (URL parsing, ignore rules, builder invariants 1-3, cap, loaders with a fake GitHub API, error mapping, FsCache).
- Decision D-014 logged (cap algorithm, stats semantics, error codes); `data-model.md` and `architecture.md` updated to match.
- Phase 2: `src/lib/parser/{init,util,ecma,javascript,typescript,python,parseFile,types,index}.ts`, grammars in `public/wasm/` (+ README with provenance). 158 tests total; parser tests in `tests/lib/parser/` use hand-written expectations on `tests/fixtures/samples/*`. Decision D-015 logged.
- Verified in a real browser bundle (headless Chrome, throwaway page since removed): TS and Python parsed from `/wasm`.
- Phase 3: `src/lib/layout/{random,sort,color,style,entry,landmarks,layoutRepo,index}.ts`. 209 tests total; layout tests in `tests/lib/layout/` (determinism, invariants 4-6 with a runtime validator, style rules, edge cases, snapshots, 5,000-file timing). Fixture repos come from a seeded generator in `tests/fixtures/repos.ts`. Decision D-016 logged; `data-model.md` and `architecture.md` updated.
- Also checked on real cached repo models (vscode capped to 5,000 lots, flask, Hello-World): all validate; vscode lays out in about 160 ms.
- Phase 1 change found through this phase: the file cap now keeps entry-point candidates first (`src/lib/model/buildRepoModel.ts`, test added).
- Phase 4: landing page and state machine (`src/ui/{Explorer,Landing,Hud,Tooltip,TownLoader}.tsx`), client fetch with typed errors (`src/lib/client/fetchRepo.ts`), pure helpers (`src/world/{townIndex,instances,camera,labels,districtColors}.ts`), scene (`src/world/{Town,Ground,Buildings,Rig}.tsx`), store (`src/store/world.ts`). 234 tests. Query flags: `?repo=<url>` (reload and share reproduce the town), `?stats=1` (FPS meter), `?debug=1` (exposes `window.__renderStats` and `window.__layoutHash`). Decision D-017 logged.
- Phase 4 verified in headless Chrome (software WebGL): invalid URL and missing repo show alerts; flask town appears in about 3.4 s after page load (cached model); hovering a house shows the real file (checked `config.rst`, 29,006 bytes = 28.3 KB, against `/api/repo`); layout hash identical before and after reload; vscode (5,000 buildings) loads in about 2.7 s with 171 draw calls and 129k triangles; no page errors.
- Phase 5: pure modules `src/world/{navigation,framing,search}.ts` (focus targets, parent/breadcrumb, click-to-next-level, fade rules, camera poses, tween sampling, file/folder search); store gained `focus`, `nav`, `focusOn`, `goUp` (`src/store/world.ts`); `CameraRig` in `src/world/Rig.tsx`; UI `src/ui/Navigation.tsx` (breadcrumb, up button, search box, Esc). 252 tests. Decision D-018 logged.
- Phase 5 verified in headless Chrome on flask: click on ground focuses a district (breadcrumb `pallets/flask / tests`), repeat click goes one level deeper, double-click goes to the deepest, click on a house focuses it (`pallets/flask / docs / config.rst`), Esc x6 returns the camera exactly to the home pose, 25 rapid clicks and Escapes left finite camera values and camera y > 259, search `config.rst` + Enter flew to the house (target y 4.8), the root crumb flew back home, Esc inside the search box only clears it. Fading of unrelated districts seen in screenshots. No page errors.
- Phase 6: `src/lib/code/{inspect,highlight,inspection}.ts` (symbol list, GitHub links, Shiki tokens, load-and-parse), `src/lib/client/fetchFile.ts` (typed errors, `FileCache`), `src/ui/CodePanel.tsx`, store `selectSymbol`. 269 tests. Decision D-019 logged.
- Phase 6 verified in headless Chrome on flask: `src/flask/helpers.py` shows all 679 lines identical to `/api/file` (1,466 colored tokens, 22 symbols); clicking a symbol highlights exactly its lines (57-60 and 676-679) and scrolls them into view; the GitHub link pins the commit and `#L676-L679`; Esc closes; an `.html` file renders only DIV and SPAN elements with the markup as text; simulated BINARY_FILE shows a note with an Open on GitHub link; a simulated network failure shows an error and Try again loads the file; at 390 px width the panel fills the screen. No unexpected console errors.
- Phase 7: pure `src/world/interiorLayout.ts` (floors, rooms, props, boxes, hidden neighbours), `src/world/Interior.tsx` (one InstancedMesh for the whole interior, hover and click, labels), `src/lib/code/useInspection.ts` (shared load and parse), room focus target in `navigation.ts`/store, `frameInterior`/`frameRoom`, `PanelViewOffset` and tooltip for rooms. 285 tests. Decision D-020 logged.
- Phase 7 verified in headless Chrome on flask: `helpers.py` opens as a 4-floor dollhouse with 22 rooms and the panel says 22 symbols; hovering a room shows name, kind, lines and signature; clicking it focuses the room (breadcrumb `... / helpers.py / _CollectErrors`) and the panel highlights lines 654-679, the same as the room; Esc goes room, building, district and the interior disappears; clicking a symbol in the panel flies into its room. A synthetic 300-function file (served through an intercepted `/api/file`) gave 302 rooms on 39 floors, ready in 0.5 s, 59 draw calls, panel "302 symbols", and the last room is reachable from the panel. 50 enters and exits (twice, 100 cycles): three.js geometries 58 and textures 53 before and after, JS heap 32, 31 and 32 MB.
- Phase 12 (launch polish, D-026): landing legend and example cards, hints, `?` controls overlay, reduced motion, scene error boundary, empty state, rate limiting, cache fallback, security headers, optional analytics and feedback link, `docs/deploy.md`, README screenshots. 341 tests. Lighthouse on the production landing page: performance 100, accessibility 96 (the one failure, button contrast, was then fixed), best practices 100, SEO 100; FCP and LCP 0.8 s, TBT 10 ms. Scripted landing to source code in 7.4 s with a warm cache. Not done: deployment, shared cache, global rate limit, demo video.
- Phase 11 (deep scan, D-025): `/api/scan`, `src/lib/scan/{tar,resolveImports,deepScan,loadScan}.ts`, `src/lib/model/applyScan.ts`, `Dependencies.tsx`, `DependencyCard.tsx`; Deep scan button, tinted houses, arched links, show-all toggle. 337 tests. Verified live: scans of flask, vuejs/core and django, and in headless Chrome (towers grew taller from real symbol counts, card lists imports and importers, no console errors). Skipped: code-health overlay, monorepo package names.
- Phase 10 (history, D-024): `/api/history`, `src/lib/history/{derive,timeline,loadHistory}.ts`, `timeView.ts`, `Timeline.tsx`; slider, replay, commit toast, saplings, scaffolding, moss, share link (`t` and `f` in the address), PNG export. 327 tests. Verified in headless Chrome on flask with the real API: slider, play (reached commit 29 in 3 s at 2x), share link restored time and focus, PNG downloaded, no console errors. Not done: villagers, full-history layout, drawing deleted files.
- Phase 9 (living world, D-023): cobblestone roads, fountain, wells, flowerbeds, test-folder pines, animals on streets, chimney smoke, swaying trees, clouds, day and night toggle with glowing windows; `daynight.ts`, `life.ts`, `LifeLayer.tsx`, `Roads.tsx`. 318 tests. Verified in headless Chrome (day and night screenshots, no console errors; animation CPU 0.01 to 0.07 ms per frame). Skipped: saplings (Phase 10), curves, sound.
- Branch selection and the storybook look (D-022), done between Phase 8 and 9 on the owner's request: `/api/branches`, branch box on the landing page, HUD branch select, `?ref=`; kit v2 with timber trim, tiled roofs, castle tower and scenery pieces; `decor.ts` and `DecorLayer.tsx`; raised rounded slabs on a sand street base; roof color by language. 308 tests; verified in headless Chrome on flask and vscode (no console errors) and the branch switch against the real GitHub API.
- Phase 8: audience decided (D-013, primary A) and asset route chosen (D-021). Blender 5.3.1 installed with Homebrew; `tools/blender/build_kit.py` builds `public/models/kit.glb` (11 pieces, 30 KB, AO baked into vertex colors). World: `palette.ts`, `appearance.ts`, `pieces.ts`, `facade.ts`, `kit.ts`, `materials.ts`, `quality.ts`; `Buildings.tsx` rewritten (instanced pieces plus near-detail windows and doors); sky dome, warm key and cool fill light, fog, stone base and grass outskirts, SSAO and bloom by tier (`Town.tsx`, `Rig.tsx`); quality tiers with `?quality=`, a HUD select and a frame-rate governor. 300 tests. `postprocessing` added as a direct dependency (it was only a transitive one).
- Phase 8 verified in headless Chrome: flask and vscode render with the new look (screenshots read); windows and doors appear when zoomed in (873 windows and 75 doors for 75 houses); draw calls on `low` are 61 for flask and 164 for the 5,000-building vscode town (budget 300), 414k triangles for vscode; the governor, with no tier chosen, fell from high to medium to low under software rendering and then held 17 fps; a manual choice stays locked; no console errors. The Phase 1 to 7 tests pass unchanged.

## In progress
**Visual overhaul (D-027), seven steps from the owner, one commit each. All seven are done.** Done: 1 camera, 2 lot fill, 3 ground and water, 4 building models, 5 materials and light, 6 landmarks and decor, 7 UI fixes (screenshots in `docs/img/overhaul-*.png`). Not measured: frame rate on a real GPU (N8AO and the larger shadow work are new on `high`).

## Blockers and open questions
- Audience: explorers/sharers (A) or onboarding developers (B)? Decide before Phase 8.
- Final project name and name availability (domain, GitHub org, existing products).
- Hosting and cache choice for deployment.

## Known issues
- `package.json`: `three` pinned to 0.187.0 and `@types/node` to ^22, because `postprocessing` peers on `three < 0.188` and vitest 5 needs `@types/node >= 22`. Revisit when upstream relaxes.
- `THREE.Clock` deprecation warning may appear in dev console. It comes from inside @react-three/fiber, not our code.
- Rate-limit handling is verified by unit tests with simulated GitHub headers (`tests/lib/github/errors.test.ts`), not against a real rate-limited response.
- `src/lib/github/url.ts`: a folder link like `/tree/main/src` is read as ref `main/src` and returns NOT_FOUND, because refs can contain slashes.
- `src/lib/github/cache.ts`: FsCache has no size limit or eviction. vscode's model is 2.4 MB of JSON. Fine for dev; replace before deploy (Phase 12).
- No per-IP rate limiting on `/api/*` yet (architecture section 10). Scheduled for Phase 12.
- Ref-to-SHA lookups are cached for 5 minutes (`REF_TTL_MS` in `loadRepo.ts`), so a new push can take that long to show up.
- `src/lib/parser/ecma.ts`: `ImportRef.external` is a syntactic guess (see D-015). Python absolute imports of local modules show as external until Phase 11.
- Parser timing was measured in Node. Headless Chrome froze `performance.now()`, so browser timing is not measured. Check in the real UI from Phase 6.
- `src/lib/parser/`: nested functions, constants, overload signatures and abstract method signatures are not symbols. `complexity` is not computed.
- `tests/fixtures/samples/` is excluded from `tsc` and ESLint (`tsconfig.json`, `eslint.config.mjs`) because the files are deliberately incomplete source.
- `src/lib/layout/layoutRepo.ts`: about 10% of town ground is buildings (streets and yards take the rest). Towns for big repos are large (vscode 4,050 x 3,040 units). Tune street widths in Phase 4 or 8 if it feels sparse. Any layout change updates the snapshots in `tests/lib/layout/__snapshots__/`.
- `src/lib/layout/layoutRepo.ts`: a handful of buildings (6 of 5,000 in the largest fixture) are drawn at 40 to 50% of their intended area because squarified treemaps leave thin tiles. Collinear street segments of neighbouring districts are not merged.
- `src/lib/layout/landmarks.ts`: the square is the nearest free ground to the center, not the exact center.
- `decor` is always empty until Phase 9.
- Project name: user prompt says "Codeville", docs say "RepoFable" (D-001, Proposed). Using RepoFable.
- `next.config.ts` has `cacheComponents` and `partialPrefetching` on (from the template). Keep in mind for Phase 1 route handlers.

- FPS (Phase 4 "60 fps with 3,000+ buildings") is NOT measured. Software rendering in headless Chrome gives about 15 fps on a 227-file town, which says nothing about a GPU. Use `?stats=1` on real hardware. Draw calls are low (9 building meshes, 1 district mesh, about 150 label quads, which could be merged into one atlas later).
- Hydration warning seen only under Playwright: it injects `caret-color: transparent` into the autofocused input. Not present for real users.
- Hover highlight and tooltip use the per-instance id from R3F raycasting against 5,000 boxes; if hover feels slow on big towns in Phase 5, add a BVH or a spatial grid.
- Shadows cover only the area near the camera target, so a far-away aerial view shows few shadows by design.

- Phase 5 deviation: scrolling in does NOT change the zoom level (D-018). Levels change by click, double-click, search, breadcrumb, Esc and the up button. Scroll only zooms the camera.
- Phase 5: the "room" level and symbol search wait for Phases 6 and 7. Fading is instant, not animated. Camera flights were not timed in real time under software rendering.

- Phase 6: symbols are not attached to `FileNode` (see D-019), so the tooltip and floors still come from size only until Phase 7 decides otherwise. Files over 200 KB or 4,000 lines show without colors; over 10,000 lines only the first 10,000 render. The 500 KB server cap still applies (`truncated`).
- Phase 6: no real binary file was opened in the browser, because the ignore rules already drop images from the town. The binary path was checked with an intercepted response and the server side by unit tests.
- Phase 6: symbol search (searching function names) is not done; the search box still covers files and folders.

- Phase 7: the interior is a flat box-built model at real scale, placed over the entered house; houses it would cut through are hidden while it is open. In a very tall file (300 rooms is 125 units high) the way to reach a far floor is the panel's symbol list or zooming; panning only moves along the ground. Nothing like an elevator exists yet.
- Phase 7: only 40 rooms get a floor label (the biggest); every room is named by hover and the panel. Props follow simple rules from params, exports and doc comments (D-020), not complexity, which is not computed.
- Phase 7: software rendering gave 9.5 fps with the 300-room interior; this is not a GPU number. Check with `?stats=1` on real hardware.
- Phase 7: rooms for symbols in files whose symbols were not parsed (Markdown, JSON, other languages) are one open room.

- Phase 8: the two FPS targets (60 fps on medium for 1,000 files, 30+ on low for 3,000) are NOT measured. This machine only has software WebGL (about 6 to 18 fps), which says nothing about a GPU. Everything that should help is in place (instancing, tiers, governor), and `?stats=1` shows the number.
- Phase 8: `groupLotsByArchetype` in `src/world/instances.ts` is no longer used by the renderer (it is kept because its Phase 4 tests still describe it); `lotTransform` is also unused now. Remove both in a later cleanup if no one needs them.
- Phase 8: with post effects on (high and medium) `renderer.info` only reports the last pass, so draw-call counts must be read on the `low` tier.
- Phase 8: the sky is a daytime gradient only; day and night comes in Phase 9. The window glow color exists in the palette for that.
- Phase 8: SSAO settings were tuned by eye in software rendering; recheck them on a real GPU.

## Coastal-town program (P0 to P9, D-055) - resume here
- Current: **P0, P1 and P2 done; next P3 (lighting, sky, colour script, post, materials, and drawing the new plan in the scene).** P2 (D-059): HUD, pause menu, palette, photo mode, Playwright test `npm run test:e2e`; measured HUD area 3.5 percent at 1280x720 and 8.5 percent on a 390x844 phone (incl. touch stick). Screens: `docs/img/p2-*.png`. P2 gaps: the interaction prompt is a screen-space pill near the character, not projected onto the door (exempt from the clear-center rule); the free camera has no collision; photo mode has no supersampling and no path tracer; day-night and Esc/photo were checked in headless software GL only (no real-GPU frame rate); on the high tier the sun shadows still come out near black in photo mode (defect 6, P3); touch gestures (pinch, two-finger fly) are not implemented for the free camera; the walk start pose can put the camera inside a roof (scene issue, P3/P5).
- Earlier current (P1): **P0 and P1 done** P1 is DATA ONLY: the 3D app still draws the legacy layout, so none of the P1 fixes can be seen in the browser yet (wiring `planTown`, the terrain field and the garden pieces into the scene is the first job of P3/P4; an earlier wiring exists in git as `698e859`, reverted).
- P1 audit (`npm run audit:world` fixtures 20 / 500 / 3,000 files, `npm run audit:real` flask 227 / vue-core 701 / django capped at 5,000): **0 violations of all 16 checks on all six**. New checks: plot-fit, roof-overlap (OBB SAT with 0.5 m overhang), garden, fence, terrain (incl. splat). Mutation tests prove each check fires (`tests/lib/audit/p1checks.test.ts`). The real-repo run found a real bug (house pads varied 0.33 to 0.41 m on a 2 m grid; fixed with a 1 m grid). Measured in node: plan + terrain field 67 / 252 / 1,156 ms (20 / 500 / 3,000 files), audit 13 / 139 / 1,548 ms. 481 tests, typecheck and lint green.
- Pictures: `docs/baseline/` (P0 before-shots and defect table), debug PNGs in `.cache/audit/town-*.png` (plots, fences, garden pieces, gates).
- Known limits of P1 (harsh): (1) block interiors are empty: houses ring each block's four sides, so about half of the ground in the debug PNG of flask is bare; a second row of plots or interior alleys is needed. (2) Streets are a regular grid; alleys, switchbacks and shared courtyards for tiny folders are NOT built (stairs only). (3) Tiny repos get a 2 x 3 block grid with mostly empty land. (4) Heightfield is not yet rendered or chunked; 3,000 files = about 1.5 M splat cells (12 MB). (5) Gardens are ground pieces only: no sockets, no models. (6) Water, boats, lighthouse and pier exist only as `plan.coast` numbers. (7) Reference images were not supplied (`docs/reference/README.md`).
- Defect status (brief section 2): 1 roads, 2 overlapping houses, 3 fence and bed overlaps, 5 flat ground: fixed in the PLAN and audited, not yet visible. 4, 6, 7, 8, 9: open (P2 to P5). 10: config set, needs a dev-server restart.

## Village rebuild (D-047) - resume here
- Current: **R0, R1 and R2 done** (R2 below; R1 planner audit green on 20 / 500 / 3,000 files: 0 violations of all 9 checks; plan 71 / 384 / 2,043 ms, audit 12 / 205 / 2,241 ms, measured in node). **Next: R3** (lighting, sky, day/night, lamps and window lights). The planner is shown only at `?village=1&repo=<url>` (optionally `&cam=x,y,z,tx,ty,tz` for a fixed viewpoint, `window.__village.plan/stats` in the console); the default app and walk mode still use the legacy layout.
- R2 done: `src/world/village` (Terrain, Roads, River, Crossings, StreetDetails) over pure, tested geometry in `src/lib/village/meshes.ts`. CC0 Poly Haven textures (`python3 scripts/fetch-textures.py`, `LICENSES`): cobblestone main street and plaza, gravel lanes with wheel ruts, flagstone sidewalks, dirt door paths, meadow with two-scale sampling against tiling, mud verge ribbons that fade into the grass, stone curbs, gutters, drain grates, puddles, round junction patches, stone bridges (deck with sidewalks, parapets, abutments), stepping-stone fords, river with animated ripples and carved banks (valley carved on lookup by `groundHeight`, so banks stay sharp), plaza with paving rings and a fountain. Layer lifts and polygon offsets, no z-fighting seen in the 8 shots. Measured (software GL, flask, 227 houses): 30 to 53 draw calls, about 460k triangles, 25 textures, no console errors. FPS NOT measured (software rendering).
- R2 scores from the screenshots in `docs/img/r2-*.jpg` (harsh, 1 to 10): road quality 7, scale 8, overlap-free 9, believability 4 (placeholder boxes), lighting 4 (R3), density and life 2 (R5/R6), colour harmony 5 (meadow too saturated). Under 8 are expected until R3 to R6, except road quality: next pass should fix crisp wheel ruts, a visible per-vertex bank on the 2.5 m terrain mesh, and flat-looking gravel.
- R2 known gaps: textures are 20 MB of 1k JPG (KTX2 and meshopt come with the asset pass), terrain is one mesh (about 450k triangles, no chunking or LOD yet), plaza has only a fountain (stalls in R5), no leaves, no HDRI yet (R3), road splines are straight (organic curves not done), door paths are flat brown slabs. Order: R0 audit, R1 planner, R2 roads/ground/water, R3 lighting, R4 buildings, R5 nature/props, R6 life, R7 interiors/code panel, R8 polish.
- R0 baseline (legacy treemap layout, `npm run audit:legacy`, 20 / 500 / 3,000 files): building-building 1 / 103 / 775; building-road 0 / 20 / 127; prop-in-building 2 / 40 / 268; prop-on-road 19 / 70 / 217; in-water 0 (no water exists); door-unreachable 10 / 479 / 2,921; lamp-gap 5 / 65 / 319; model-scale 67 of 108 models (the kit is about a third of real size); district-buffer 3 / 3 / 6.
- R1 known limits (be harsh): the layout is a tree of thin streets, so only a small share of the ground is built (the debug PNG shows long bare trunks and big empty land); streets are axis-aligned (organic curves come from R2 splines inside the reserved corridors); no nav graph yet (roads are not split at crossings, the audit joins crossing streets itself); the model-scale audit covers planned footprints only, the 67 legacy GLBs fail until R4; no trees, props, people, animals or vehicles yet (R5, R6); the lamp rule is checked on geometry only, no light is rendered (R3); 3,000-file planning takes about 2 s in node, needs caching or a worker before wiring in.
- Tools: `npm run audit:world` (new planner; exits 1 on any violation), `npm run audit:legacy`, PNGs in `.cache/audit/`. Scale tests: `tests/lib/scale`. Audit tests: `tests/lib/audit`.

## Walk-mode program (D-028) - resume here
- Current: **M1 to M8 done; the walk-mode program is complete** (known gaps: D-032 to D-036). Next, if continued: real-device profiling, day cycle and post effects. Earlier: M3 mostly done (see D-031 for what was reused and what is missing: grass blades, flowers, clouds check, fireflies, puddles, god rays, depth of field, colour grading). **M4 is next**: replace the old box-built kit with the Blender kit (cottage a to c exist; hall, townhouse, barn, workshop, library, shop, cabin, tower, town hall, LODs and manifest `src/world/assets.ts` do not).
- M2 verified in headless Chrome (flask): walk, run, jump (y reaches 1.95), wave, sit, click-to-walk, no console errors. Gamepad and touch are unit-tested at the input layer only: needs manual check with a real pad and phone. Courier scored about 8/10 (charm, silhouette); the world around it is still grey boxes, so the character looks small next to 10-unit houses until M4.
- Blender: `blender/` holds cottage a (good), b and c (drafts: over triangle budget by the old limit, dormer and porch roofs crude). Character, other archetypes, terrain, nature, props, animals, interiors are NOT built yet. New budgets are in D-028.
- M1 measured (node, 3,000 and 5,000 file fixtures): layout 61 and 65 ms, chunk index 2.3 and 2.5 ms, collision index 2.6 and 2.1 ms, ring planning mean 0.02 ms and worst 2.3 ms per update, at most 144 chunks loaded while walking the whole town. In headless Chrome (software GL, flask and vscode): max chunk build 1.2 ms, no frame work above the 2 ms budget. Real-GPU fps and draw calls: needs manual check (`?walk=1&stats=1&debug=1`, then read `window.__walk.stats`).
- M1 gaps (logged, not hidden): no fade-in, no skyline ring, flat ground, walk collision covers buildings and the island edge only (decor is generated in the world layer, so trees, fences and wells are not footprints yet), orbit HUD buttons still show in walk mode, minimap has no full-screen toggle or teleport yet, quality tiers do not change ring sizes yet.
- Test tooling: Playwright is installed in a scratch dir, not the repo; launch chromium_headless_shell-1234 by `executablePath`.

## Style + vehicles program (resume here)
- Brief: polish the walk world toward a Pixar feel without changing its identity (target `docs/reference/style-lock.png`, tag `style-lock-v1`), add vehicles. Milestones S0, V1, V2, S1 to S6 in order.
- Done: **S0** (lookdev.ts, baseline `docs/baseline/style`, `npm run audit:palette`, D-063) and **V1** (traffic, D-064). **V2** (rideable tricycle, D-065). Next: **S1** lighting, shadows, palette widening, window and lantern glow.
- Tools: `npx tsx scripts/shots.ts <dir>` (8 fixed shots), `scripts/style_stats.py`, `scripts/vshot.ts` (one shot plus vehicle debug numbers), `scripts/gallery.ts` (`/dev/vehicles` model gallery), F3 in walk mode (vehicle overlay), `npm run audit:palette`, `npm run audit:world` (now with vehicle routes).
- Software GL only: no fps numbers exist. Every fps claim is "needs manual check".

## Session log
| Date | Phase | Summary |
|---|---|---|
| 2026-12-22 | V2 | Rideable delivery tricycle (F, WASD arc steering, Shift boost, B bell, parcel basket, dust, tire tracks, auto-dismount), streaming rings and chunk budget scale with speed. 527 tests + 5 e2e. (D-065) |
| 2026-12-22 | S0, V1 | Style lock tag, `lookdev.ts` single source, baseline shots and stats, palette scanner (623 banned colors found at baseline). Vehicles: none existed; built routes, planner, simulator, 7 rounded vehicle models, pooling fleet, F3 overlay, audit check, unit and e2e tests. 517 tests + 4 e2e. (D-063, D-064) |
| 2026-12-21 | M3 | Walk world assembled: sky, light, N8AO and bloom, island, animated water with shore foam, hills and pine forest ring, skyline tower, roads, plaza, decor, life, kit buildings streamed by chunk rings; scenery collision; gait tuned to stride; PLAYER_SCALE 3.2. 389 tests. (D-031) |
| 2026-12-21 | M2 | Courier character (Blender, 11 bones, 8 clips, 4,008 tris, 295 KB), animation controller, keyboard, gamepad, touch stick, click-to-walk, jump, emotes, camera collision, FOV kick, dust puffs, synthesized footsteps (off by default). 383 tests. (D-030) |
| 2026-12-21 | M1 | Streaming engine on grey boxes: chunk index, rings with hysteresis, time-sliced loading, sliding collision, `?walk=1` scene with player, third-person camera, minimap and URL pose. 376 tests. (D-028, D-029) |
| 2026-12-21 | asset kit A (in progress) | Created `blender/` (scripts, common, previews, exports, archive, README, `build_all.py`). Cottage a/b/c built with far LODs, Draco GLBs with `COLOR_0` + `_SLOT`, sockets. Near tris 2338 / 3004 / 3528 (budget 3000; b and c over), far 76. Paused for review; no app integration yet. |
| 2026-12-21 | overhaul 7 | Readable History, Share link, Save PNG and search box under a dark OS theme (explicit text colors). 357 tests. (D-027) |
| 2026-12-21 | overhaul 6 | Entry tower with rainbow cone, bigger market square, groves instead of scattered trees, four plaza lamps, fixed inside-out stall and awning faces in the kit. 355 tests. (D-027) |
| 2026-12-21 | overhaul 5 | Smooth toon ramp, saturated palette, N8AO on high, shadows limited to the focus area. (D-027) |
| 2026-12-21 | overhaul 4 | Kit extended (dormer, porch), chunky gable-first roofs, seeded roof, wall and size variety, cross-gables, dormers and porches, `?models=box` grey-box fallback. 350 tests (D-027). |
| 2026-12-21 | overhaul 1-3 | Camera (FOV 25, locked 50 degree tilt, frames the main district), lot fill (70% of tile, min footprint, snapshots regenerated), grass ground with sand paths only, rounded island, water, fog to sky horizon. 350 tests (D-027). |
| 2026-12-21 | 8 | Decided audience A (D-013). Installed Blender, scripted an 11-piece GLB kit with baked AO, rebuilt buildings as instanced kit pieces with palette colors, near-detail windows and doors, sky, lights, SSAO and bloom, quality tiers with a frame-rate governor. 300 tests; draw calls 61 (flask) and 164 (vscode) on low; FPS targets need real hardware (D-021). |
| 2026-12-21 | 7 | Added interiors: dollhouse of floors (classes) and rooms (symbols) from real parse data, room focus level, room hover and click, camera framing, open room for files without symbols, pagination of big floors, dispose check over 100 cycles. 285 tests (D-020). |
| 2026-12-21 | 6 | Added code panel: fetch and parse on open, Shiki tokens rendered as React text, symbol list with scroll and line highlight, GitHub links, loading/error/binary states, mobile overlay. 269 tests; browser-verified on flask (D-019). |
| 2026-12-21 | 5 | Added focus state machine, eased interruptible camera flights, click and double-click focus, breadcrumb, Esc and up button, file and folder search, fading of unfocused districts. 252 tests; browser-verified on flask (D-018). |
| 2026-12-21 | 4 | Built grey-box town: landing, loading and error states, InstancedMesh buildings (9 archetypes), district tiles, labels, map controls with limits, hover tooltip, shadow rig, FPS and debug flags. 234 tests; browser-verified on flask and vscode (D-017). |
| 2026-12-21 | 3 | Built layout engine: hash32/mulberry32, two-level treemap, style rules, landmarks, streets, fit loop. 209 tests; 5,000 files in about 30 ms; real repos validated. Cap now keeps entry points (D-016). |
| 2026-12-21 | 2 | Built parser: grammars in public/wasm, JS/TS/TSX/Python extractors, parseFile with fallbacks. 158 tests, 2,000-line parse about 10 ms, verified in a browser bundle (D-015). |
| 2026-12-21 | 1 | Built ingestion: URL parsing, ignore rules, model builder with cap, cache, Octokit adapter, /api/repo and /api/file. Live-verified on Hello-World, vuejs/core, microsoft/vscode, torvalds/linux. Fixed a cap bug found on vscode (D-014). |
| 2026-12-21 | 0 | Scaffolded project, deps, scripts, folder structure, types mirror, client-only cube scene. All checks green. |
| 2026-12-21 | M4 | Blender kit: 8 archetypes x 3 variants + town hall (25 near and far GLBs, 868 to 6,446 tris near, 32 far), manifest `src/world/assets.ts`, instanced GLB renderer with per-lot wall/roof/accent tint, lot-fit scale, PLAYER_SCALE 2.4. 395 tests. Browser check (flask, software GL): 79 near lots, 236k kit triangles, no console errors; real-GPU fps and draw calls not measured. (D-032) |
| 2026-12-21 | M5 | Blender nature kit (26 GLBs), PropLayer (trees, pines, bushes, fences, lamps, stalls, well, fountain, flowerbeds, benches, crates, haystacks, carts, turning windmill), GLB animals (sheep, dog, cat, hen) with Herd, smoke from chimney sockets, cutaway material. 401 tests. Browser check (flask, software GL): plaza with stalls, sheep, hen and cat renders, no console errors; fps not measured. (D-033) |
| 2026-12-21 | M6 | Doors and prompts, walkable gallery interior per file (rooms, lecterns, books), books open the code panel on the symbol, search and breadcrumb teleport, aerial view toggle (V), interior camera rules. Browser check (flask): enter context_template.html and app.py (39 books), read a book, leave; search-teleport to app.py; no console errors. 406 tests. (D-034) |
| 2026-12-21 | M7 | Night glow on windows and lanterns, fireflies, history wear on GLB buildings, share link with night flag (pure parse/write, tested), quality-tier ring scale applied live, small-screen hint. Browser check (flask, software GL): shared night link renders with glowing windows; history slider mosses untouched houses; no console errors. 411 tests. (D-035) |
| 2026-12-21 | M8 | Screenshots (plaza, night street, aerial, interior) in docs/img and README; per-frame draw-call counter fixed (101 to 148 calls, 0.55 to 0.96 M triangles, software GL); shadow moire fixed; rocks placed; teleport arrival in reach of the door. 411 tests. (D-036) |
| 2026-12-21 | Extras | Signposts (one per top-level district, street verge, collision) and a Blender scaffold GLB drawn round hot houses under the history slider. 414 tests. Browser check (flask): 5 scaffolds at commit 41; signposts unit-tested only, not viewed. (D-038) |
| 2026-12-21 | Sky | Automatic day cycle (dawn, noon, dusk, night; HUD toggle), sky cloud banks, sun and moon, god rays on medium and high, hold R to look up. 420 tests. Browser check (flask, software GL): five hours of the day and a sky view; no console errors; ray cost and real-GPU fps not measured. (D-039) |
| 2026-12-21 | Cleanup | Removed commit history and time travel everywhere (UI, API, lib, types, store, address param, history visuals, scaffold asset); Share link and Save PNG moved to `ShareBar`. 411 tests. (D-040) |
| 2026-12-21 | Look | Depth of field (high) and a time-of-day colour grade with vignette (high and medium) in walk mode; god-ray composer fix. 412 tests. Browser check (flask, software GL, high): noon and dusk, no console warnings; GPU cost not measured. (D-041) |
| 2026-12-21 | Orbit | Orbit view now uses the Blender GLB houses, props, animals and smoke; grade and vignette there too; old kit building code removed. 412 tests (layout tests can time out when the machine is busy). (D-042) |
| 2026-12-21 | Walk fixes | Courier facing sign, cutaway sphere removed, interior doorway plugged, cobbled streets, street lamps and furniture, townspeople (4 villager GLBs). 417 tests. (D-043) |
| 2026-12-21 | Walk polish | Nested-folder roads de-duplicated, regular street furniture, district boards with folder names and an entering banner, mouse look (pointer lock, pitch, wheel zoom), sit/stand on benches. (D-044) Mouse capture not browser-tested (headless). |
| 2026-12-21 | Gaps | Ground labels hidden in walk, villager leg and arm swing (shader). Swing needs a manual look on a real GPU. (D-044 addendum) |
| 2026-12-21 | Market | Bigger market squares, stalls on the rim with street axes open, promenade ring for people, ground labels hidden in walk, villager limb swing. (D-045) |
| 2026-12-21 | Map | Full map (M) with click-to-set marker, teleport, world beam, minimap pin and distance chip. (D-046) |
| 2026-12-22 | P0, P1 | Baseline shots and defect table, creative direction, restored the skeleton-first planner and extended it: hill with plaza row and stairs, plots with side and back yards, garden grammar with Poisson scatter and closed boundary chains, stamped heightfield and 8-channel splat map, 5 new audit checks with mutation tests, `audit:real` on flask, vue-core and django. 0 violations on 6 repos. 481 tests. (D-055 to D-058) |
| 2026-12-22 | P2 | New game HUD (chip, round minimap, waypoint arrow, prompt, 10 s hint, idle fade), pause menu on Esc (repo info, deep scan, settings, controls, photo mode, share), "/" command palette, photo mode (free camera, DoF, hour slider, Save PNG after post), Esc priority chain, Playwright HUD layout test at 3 sizes. 482 tests + 3 e2e. (D-059) |
| 2026-12-22 | P3 | Look-dev scene `?town=1[&quality=low|medium|high&hour=H&cam=x,y,z,tx,ty,tz]` with colour script, CSM shadows, sky dome and PMREM, post chain (AO, god rays, bloom, AgX, LUT, vignette), procedural stucco/roof/terrain textures, lit windows and glowing lamps, placeholder sea (D-060). Shots `docs/img/p3-*.png` (software GL, so fps not measured). Known: far hill still shows faint shadow stripes, block interiors empty, scene not walkable yet. |
| 2026-12-22 | P4 | Water shader (depth colour, fresnel sky reflection, glitter, foam), beach sand fixed, pier, breakwater, lighthouse with sweeping beam, dependency boats from scanned imports (flask: 18 boats), `?scan=1` in the look-dev scene (D-061). Shots `docs/img/p4-*.png`. Known: night cream strip at the waterline, no boat labels, draw calls and fps not measured (software GL). |

| S1 | Palette widening, district signatures, rim/bounce light (D-066) | done |
| S2 | Painterly ground, soil verges, smooth foliage, plot fences with gates (D-067) | done; review round 1 + garden fill pending |
| S3 | Facade shader, far-LOD windows, hall clock, island grass (D-068) | done except curtains/glass reflection (Blender) |
| S4 | Chibi villagers, butterflies/birds/petals, white smoke, plaza string lights (D-069) | done; new animals not added |
| D-070 | User feedback: roomy streets, one lawn, orderly market, ride any vehicle | done |
| S5 | Pier, dependency boats, cruising boats with wakes (D-071) | done; deep-scan data needed for real dependency boats; coast props not added |
| S6 | 16-spot review, scores, perf numbers, README screenshots (D-072) | done; fps needs manual check; two criteria at 7 |

## Town-life program (D-091 onward) - resume here
The user's list, worked one at a time. Rule: nothing tuned for one repo. Check every change on several repos with `npm run census` (fixtures plus every cached model).

| # | Item | Status |
|---|---|---|
| 1 | Better-balanced population (D-091) | done |
| 2 | Zebras and lights for walkers (D-092) | done |
| 3 | Errands: to imports, neighbours, stalls (D-093) | done |
| 4 | Turning circles at dead ends (D-095) | done |
| - | Cross-repo pass: residents per house, lights and ring stalls by town size, even furniture, monuments spread, big-town speed (D-096) | done |
| 5 | Street names, name boards, house numbers (D-097) | done |
| - | Market square in a field of its own near the centre, streets round it (D-098) | done |
| 6 | Lay-bys and car parks (D-099) | done |
| - | Day mode by default (D-100) | done |
| - | Game-style town map: zoom, pan, landmarks, nearby places, street route on both maps, rotating radar; road graph joins fixed (D-101) | done |
| - | Courts: big folders get lanes, front gardens and a green; map declutter; compact fit loop (D-102) | done |
| - | Garden walks: a stone path from every door to the street, in 3D and on the map (D-103) | done |
| - | Closer over-the-shoulder third-person camera; first-person view; V cycles views (D-104) | done |
| - | Vehicles change hands: the courier rides in their own clothes, displaced drivers walk off, townspeople borrow and re-park vehicles (D-105) | done |
| - | Feeding the animals: F near a hungry animal, it stops, eats and walks on (D-106) | done |
| - | Fed animals follow the courier in their footsteps for a minute, then walk home to their path (D-107) | done |
| - | The town square fills its field in a shape of its own: stalls along its edges, an open, planted middle with paths, beds and a statue (D-108) | done |
| - | Furnished interiors, files read as a full-screen book, a street round the square's block, code text fixed in dark mode (D-109) | done |
| - | Watering the flowers: F by a flowerbed, it blooms (D-110) | done |
| - | Several squares: a bigger town gets up to three neighbourhood squares, each with its folder's stalls (D-111) | done |
| - | Fountains run: jet, spill and ripples on every fountain (D-112) | done |
| - | Fewer, 3D butterflies at flower beds; detailed bench, lamp, folder sign, street-name posts and scooter (D-113) | done |
| - | Every creature upgraded like the butterflies: fireflies, gulls, sheep, dogs, cats, hens, cart horses and donkeys; cows get their own model (D-114) | done |
| - | Falling petals are cupped 3D petals that tumble, not flat bow-ties (D-115) | done |
| - | The square laid out like a planned garden; flowers planted in kyaris everywhere (D-116) | done |
| 7 | Coach line on the ring road | next |
| 8 | Daily rhythm | todo |
| 9 | Street character by data | todo |
| 10 | Moving sellers and audiences | todo |
| 11 | Smoother junctions | todo |

- 2026-12-23: D-096 and D-097 committed. 655 tests, lint, typecheck, `audit:world` and e2e (6/6) pass. Two heavy fixture tests (huge layout, large light poles) got an explicit 20 s timeout: about 2 s alone, but they passed 5 s when the suite ran with other load on the machine.
- 2026-12-23 (later): D-098 and D-099 committed. 672 tests, lint, typecheck, `audit:world` and e2e (6/6) pass. Layout snapshots changed (the market field).
- 2026-12-23 (map): D-100 and D-101 committed. 688 tests, lint, typecheck, `audit:world` and e2e (6/6, the HUD test now opens the map, routes to a nearby place, checks the route pill and clears it) pass. Map checked on flask, vscode and a phone viewport. Map frame time on a real GPU: needs manual check (the town layer is cached per view).
- Shots: `CAM=pitch,zoom` (a raised view, e.g. `CAM=1.25,1.9`) and `PAD=carpark` or `PAD=layby` with `scripts/vshot.ts`.
- Shots: `BOARD=1` or `BOARD=plaque` with `scripts/vshot.ts` stands by the nearest name board or house number. fps: needs manual check.
- 2026-12-23 (courts): D-102 done, not yet committed. 700 tests, lint, typecheck and `audit:world` pass. The 5,000-file layout takes about 175 ms alone (budget 500); under heavy machine load (load average 46 from a system process) heavy tests can time out in the full parallel suite and pass alone. Checked in the browser on kamleshm91/repofable: lanes with footpaths and names ("10 Little Models Court"), a green with its tree ring, benches and flower beds, the map with greens and a decluttered overview. fps: needs manual check. e2e 6/6 pass. Also checked in the browser on vuejs/core (map).
- 2026-12-23 (garden walks): D-103 done, not yet committed. 706 tests, lint, typecheck and `audit:world` pass. The 5,000-file layout perf test can fail in the full parallel suite under machine load and passes alone; D-103 does not touch layout. Checked in the browser on pallets/flask: a stone walk from a door to the ring road footpath, and the zoomed map with walks from every house in view. fps: needs manual check.
- 2026-12-23 (camera): D-104 done, not yet committed. 710 tests, lint, typecheck and e2e 6/6 pass. Checked in the browser on pallets/flask in third and first person. fps and the feel of mouse look: needs manual check.
- 2026-12-23 (vehicles change hands): D-105 done, not yet committed. 717 tests, lint and typecheck pass. Checked in the browser on pallets/flask: 3 borrows from the market car park in 40 s; taking a scooter left its driver on foot, who borrowed a parked vehicle. Also fixed a pre-existing junction-choice crash in the simulator (negative index from a signed shift).
- 2026-12-23 (feeding): D-106 done, not yet committed. 721 tests, lint and typecheck pass. Checked in the browser on pallets/flask: F beside a goat, it stopped, ate from a pile of hay, a heart rose, `feeding.count` 1.
- Next candidates from the same brief that fit the rules: bent or jogged lanes (keeping the 0/π door rule), a footpath across each green, and district character from folder role (tests, docs, assets), which is town-life item 9.
- 2026-12-23 (branches): D-104 to D-106 had been committed on `courts-and-garden-walks` (unpushed); that branch was merged into master as PR #3. They now sit on `camera-vehicles-feeding`, made from the updated master. `courts-and-garden-walks` is back at its pushed commit.
- 2026-12-23 (following): D-107 done, not yet committed. 724 tests, lint and typecheck pass; the 5,000-file layout perf test went 3 ms over budget once under load and passed alone. Checked in the browser on pallets/flask: a fed animal kept its place behind the courier along their line of walk, and walked back to its path when its time was up (`end` set about 10 s later). Headless frames are slow, so the feel of the pace needs a manual check on a real GPU.
- 2026-12-23 (square): D-108 done, not yet committed (on `camera-vehicles-feeding`). 735 tests, lint, typecheck and `audit:world` pass. The 5,000-file layout perf test takes 169–185 ms alone. In the full parallel suite, at load average 8 to 12, it ran 447–586 ms and failed the 500 ms budget; it was already borderline earlier (503 ms). Checked in the browser on pallets/flask and microsoft/vscode, from above and from inside. fps: needs manual check.
- 2026-12-23 (house, book, watering): D-109 and D-110 done, not yet committed (on `camera-vehicles-feeding`, with D-108). 738 tests, lint and typecheck pass; layout snapshots updated for the square's streets. Checked in the browser on pallets/flask: the square has a street on every side, a bed was watered (`watering.count` 1) and bloomed, `cli.py` opened at a furnished room, its book opened at the function's page (4 – 5 of 48), the contents page lists all 39 symbols, and Esc closes the book. fps: needs manual check.
- 2026-12-23 (book keys): Esc in the book used to release the mouse and leave the game running behind it. Now the book releases the mouse as it opens, takes every key, and keeps the courier still. Esc, F or Q close it; F and the button capture the mouse again. Checked on flask: holding W as the book opened did not move the courier, Esc closed the book without opening the pause menu, and F opened and closed it.
- 2026-12-23 (squares): D-111 done, not yet committed (on `camera-vehicles-feeding`). 752 tests, lint, typecheck and `audit:world` pass; layout snapshots updated. The 5,000-file layout takes about 195 ms alone. Checked in the browser: pallets/flask has the Market square and Tests Square (stalls static, templates, test_apps, type_check; benches round its fountain; a street on every side). microsoft/vscode has the Market square plus Cli, Extensions and Platform Squares, all on the map. fps with four squares: needs manual check.
- 2026-12-23 (fountains): D-112 done, not yet committed. Checked in the browser on pallets/flask: the Market square's fountain and the docs fountain at a crossroads both run. fps: needs manual check.
- 2026-12-23 (detail): D-108 to D-112 committed as fe7a0e6 on branch plaza-book-squares-fountains and pushed. D-113 done, not yet committed. Rebuilt the bench, lamp and district-sign GLBs. Checked in the browser on pallets/flask: the bench, lamp, butterflies at a flower bed, folder sign, street-name posts and a parked scooter. The 5,000-file layout timing test fails under full-suite load but passes alone. fps: needs manual check.
- 2026-12-23 (creatures): D-114 done, not yet committed (with D-113). Rebuilt the sheep, dog, cat and chicken GLBs and added cow.glb. Checked the Blender previews of all five, and in the browser on pallets/flask: cows in their paddock, a firefly at dusk, and a donkey cart side-on. The horse was only seen in shade. fps: needs manual check.
- 2026-12-23 (petals): D-115 done, not yet committed. Checked in the browser on pallets/flask, where the falling petals show as cupped shapes. The user reverted a trial that turned the fountain, watering-can water and feeding hearts into streaks, a water sheet and 3D hearts, so those stay as D-112, D-110 and D-106 left them.
- 2026-12-23 (garden square): D-116 done, not yet committed. Checked in the browser on pallets/flask (sculpture and flower kyari facing across the fountain, two tree beds facing on the other diagonal) and microsoft/vscode (main square four beds; neighbourhood squares two or four, always in pairs). fps: needs manual check.
- 2026-12-23 (strolls, seats, cows, fences, fruit): D-117 and D-118 done, not yet committed (with D-116). 771 tests, lint, typecheck and `audit:world` pass, the 5,000-file timing test included (serial run).
  - New tests: `tests/world/{strolls,fences,fruit}.test.ts`.
  - New GLBs: `tree-fruit` and `tree-banana`, both at real size.
  - Checked in the browser on pallets/flask: strollers curve round the fountain; two people sat on a bench, then one stood and walked off; cows graze slowly; the paddock has its border; a mango tree said "Pick a mango", and the mango was picked, came back green and could be picked again; a banana grove stands on the beach beside the pier.
  - On microsoft/vscode: 254 fruit trees and 45 banana plants. Its groves stand on the town terrain's own wide promenade beach.
  - fps with the fruit layer: needs manual check.
- 2026-12-24 (bench and sitting): D-119 done, not yet committed (with D-116 to D-118). Rebuilt bench.glb; the D-113 bench is archived as `blender/archive/bench.v2.glb`. 771 tests, lint, typecheck and `audit:world` pass. Checked in the browser on pallets/flask, side-on and from the front: sitters' thighs are level, their feet are on the ground and their backs rest on the backrest.
- 2026-12-24 (beach): committed and pushed D-116 to D-119 as 054adab. Then D-120 (the beach, coconut palms, eight beach models), not yet committed.
  - Typecheck, lint, the full serial suite and `audit:world` pass.
  - Browser, pallets/flask: two rows of palms, parasols with loungers, huts, a lifeguard tower, sandcastles and boats. Under a palm, "Shake down a coconut" put a coconut in the basket.
  - fps with the fuller beach: needs a manual check. At high quality the large fixture has about 640 beach items, 237 of them palms.
- 2026-12-24 (shops): D-121, working shops, not yet committed (with D-120).
  - Typecheck, lint, the full serial suite (783 tests, including the new `tests/world/shops.test.ts`) and `audit:world` pass.
  - Browser, pallets/flask: 74 shops (10 stalls, 46 kiosks, 9 ice-cream carts, 9 flower barrows).
    - "Shop at .devcontainer" opened the pottery stall's menu of its two files.
    - The docs bookshop kiosk listed quickstart.rst, config.rst, api.rst and more as books. Keys 1 and 2 put two items in the bag, and Esc closed the menu without opening the pause menu.
    - 78 of 164 townspeople buy something somewhere. Customers carry loaves and bags in front of them, and the courier holds the latest item in the right hand.
  - Not yet seen up close in the browser: a customer facing the counter while buying.
- 2026-12-24 (coins): D-122, coins and currency circulation, not yet committed (with D-120 and D-121).
  - Typecheck, lint, the full serial suite (788 tests, including the new `tests/world/economy.test.ts`) and `audit:world` pass.
  - Browser, pallets/flask: started with 10 coins.
    - Delivered the parcel for blog.rst: +24.
    - Left the house, picked 6 pears and sold them at the examples fruit stall: +12, and the till went down from 55 to 43.
    - Put apples and pears in the cart: 19 coins. Paid with Enter: 27 left, and 2 items in the bag.
  - Not checked yet: the next round of parcels after all three are delivered, and the wallet surviving a page reload.
