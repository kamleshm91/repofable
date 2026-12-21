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

## Village rebuild (D-047) - resume here
- Current: **R0 and R1 done** (planner audit green on 20 / 500 / 3,000 files: 0 violations of all 9 checks; plan 71 / 384 / 2,043 ms, audit 12 / 205 / 2,241 ms, measured in node). **Next: R2** (road meshes, ground, water, plaza). The planner is NOT yet wired into the renderer: the app still shows the legacy layout. Order: R0 audit, R1 planner, R2 roads/ground/water, R3 lighting, R4 buildings, R5 nature/props, R6 life, R7 interiors/code panel, R8 polish.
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

## Session log
| Date | Phase | Summary |
|---|---|---|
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
