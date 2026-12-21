# RepoFable — Phases

Work one phase at a time, in order. Do not start a phase until the previous phase's "Done when" checks pass. After each phase, update `progress.md` and make a git commit tagged `phase-N`.

Each phase lists a goal, tasks, and a "Done when" checklist. Every phase also requires that `npm run typecheck`, `npm run lint`, and `npm run test` pass.

---

## Phase 0 — Scaffolding
**Goal:** a clean project that renders an empty 3D canvas.

Tasks
- Create the Next.js app (App Router, TypeScript strict, ESLint, Tailwind for UI).
- Install: `three`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `zustand`, `d3-hierarchy`, `@octokit/rest`, `web-tree-sitter`, `shiki`, and dev deps `vitest`, `@types/three`, `@types/d3-hierarchy`.
- Add scripts: `dev`, `build`, `lint`, `typecheck`, `test`.
- Create the folder structure from `CLAUDE.md`.
- Add `.env.example`, `.gitignore` (including `.cache/` and `.env.local`), and a short README.
- Add a client-only `<Scene />` (loaded with `next/dynamic`, `ssr: false`) rendering a ground plane, light, and a rotating cube.
- Copy `docs/*.md` types into `src/types` as empty stubs to fill in later.

Done when
- [ ] `npm run dev` shows the cube scene with no console errors.
- [ ] `npm run build`, `lint`, `typecheck`, and `test` all pass (one trivial test is fine).
- [ ] No SSR or hydration warnings from the 3D scene.

---

## Phase 1 — Repo ingestion
**Goal:** given a GitHub URL, return a clean `RepoModel` (folders and files, no symbols yet).

Tasks
- `parseRepoUrl` with strict validation and tests (https URLs, `.git` suffix, trailing slash, `/tree/branch`).
- Resolve default branch and commit SHA with Octokit.
- Fetch the recursive git tree in one request. Handle the `truncated` flag from GitHub.
- Implement ignore rules and the `MAX_FILES` cap from `architecture.md`, including synthetic collection folders.
- Detect language from extension. Mark entry-point candidates (`index`, `main`, `app`, `server`, `__main__`).
- `buildRepoModel` producing the schema in `data-model.md`, with the invariants tested.
- File-system `Cache` interface plus implementation keyed by `owner/name@sha`.
- `GET /api/repo` returning `RepoModel` or typed errors.
- `GET /api/file` returning file content lazily with size limits.
- Rate-limit and not-found handling with friendly messages.

Done when
- [ ] `GET /api/repo?url=...` works for a tiny repo, a medium repo (~500 files), and a large repo (cap applied, `truncated: true`).
- [ ] Second request for the same SHA is served from cache.
- [ ] Invariants 1 to 3 in `data-model.md` are covered by tests.
- [ ] Invalid URLs, missing repos, and rate limits return typed errors, not crashes.

---

## Phase 2 — Parsing
**Goal:** turn a file's source into symbols and imports.

Tasks
- Load web-tree-sitter and copy grammars (JavaScript, TypeScript, TSX, Python) into `public/wasm`.
- Write extractors that return `SymbolNode[]` and `ImportRef[]`: functions, arrow functions assigned to consts, classes, methods, React components (heuristic: capitalized function returning JSX), interfaces and types, Python functions, classes, and methods.
- Compute `loc`, `startLine`, `endLine`, `params`, `signature`, and leading doc comments.
- Fallback: on parse failure, return a single whole-file symbol and set `parseStatus: 'failed'`.
- Fixture files for each language with known expected output.
- Run parsing in the browser (worker if slow). Expose `parseFile(language, source)`.

Done when
- [ ] Fixture tests pass for all supported languages.
- [ ] Symbol ranges satisfy invariant 7.
- [ ] A 2,000-line file parses in under 200 ms, and a parse error never throws to the UI.

---

## Phase 3 — Layout engine
**Goal:** a pure, deterministic function from `RepoModel` to `LayoutModel`.

Tasks
- Implement `hash32`, a seeded PRNG, and stable sorting helpers.
- District placement using a squarified treemap (`d3-hierarchy`) with padding for streets.
- Lot placement inside each district, with footprint from file size (use a sqrt scale and clamp) and height from symbol count if known, else from size.
- Assign `BuildingStyle` (archetype, roof, floors, colors) from language, size, and seeded variation. Use placeholder colors for now.
- Place landmarks: town square at the center, town hall for the entry point file if one exists.
- Generate simple street segments along district edges.
- Snapshot tests on fixture repos.

Done when
- [ ] Running layout twice on the same input gives identical JSON (test).
- [ ] No lot overlaps or lies outside its district (test over three fixture repos).
- [ ] Layout of a 5,000-file repo completes in under 500 ms.
- [ ] Layout output validates against the types in `data-model.md`.

---

## Phase 4 — Grey-box town
**Goal:** see the real repo as simple 3D boxes.

Tasks
- Landing page with URL input that calls `/api/repo`, runs layout on the client, and shows the scene. Include loading and error states.
- Render districts as flat colored ground tiles with text labels.
- Render buildings with `InstancedMesh` (one per archetype), colored per `BuildingStyle`.
- Camera with `MapControls` or `OrbitControls`, with distance and angle limits.
- Hover highlight and a tooltip showing name, size, and language.
- Simple sky color and directional light with soft shadow on the ground only.

Done when
- [ ] A pasted GitHub URL produces a town within a few seconds (cache hit is near-instant).
- [ ] 3,000+ buildings render at 60 fps on a mid-range laptop.
- [ ] Hover shows the correct file info.
- [ ] Reloading the same repo yields the same town layout.

---

## Phase 5 — Navigation and zoom levels
**Goal:** a smooth journey town → district → building → room.

Tasks
- Implement the `zoomLevel` state machine in zustand with `focusId`.
- `CameraRig` with eased, interruptible tweens to targets.
- Click to focus a district or building. Double-click or scroll-in to go deeper. `Esc` and a button to go up.
- Breadcrumb showing repo / folder / file / symbol, clickable.
- Search box (files first, symbols after Phase 6) that flies to the result.
- Fade or hide unrelated districts when focused to reduce clutter.

Done when
- [ ] Every transition is reversible and never leaves the camera stuck or under the ground.
- [ ] Breadcrumb and search both navigate correctly.
- [ ] Rapidly clicking around does not break state.

---

## Phase 6 — Code inspection panel
**Goal:** read the real source without leaving the town.

Tasks
- Side panel that opens when a file or symbol is selected.
- Fetch file content via `/api/file`, with caching and a loading state.
- Parse with the Phase 2 parser on entering a building, then attach symbols to the in-memory `FileNode`.
- Syntax highlighting with Shiki (or Monaco in read-only mode). Scroll to and highlight the selected symbol's line range.
- Show metadata: path, language, LOC, symbol list, signature, params, doc comment.
- Handle huge or binary files gracefully.
- Link to the file on GitHub at the exact commit and lines.

Done when
- [ ] Clicking a building shows the real file, and clicking a symbol scrolls to the right lines.
- [ ] The panel works on mobile widths (as an overlay).
- [ ] File content is never rendered as HTML.

---

## Phase 7 — Interiors
**Goal:** entering a building reveals floors and rooms built from real symbols.

Tasks
- Cutaway building view: a dollhouse-style section revealing floors (classes) and rooms (functions/methods).
- Procedural interior from templates: a room is a box with walls, floor, and a few props (desk, shelf, lamp, window). Room size reflects function length. Props reflect parameters or complexity in a simple, documented way.
- Click a room to focus and open its code in the panel.
- Mount interiors only for the entered building, and dispose everything on exit.
- Handle files with zero symbols (single "open room") and files with hundreds (paginate floors or scroll vertically).

Done when
- [ ] Entering and leaving 50 buildings in a row causes no memory growth (check dispose behavior).
- [ ] A file with 300 functions is still navigable and fast.
- [ ] Room count matches the symbol count shown in the panel.

---

## Phase 8 — Stylized look (Pixar-inspired)
**Goal:** replace boxes with charming, consistent models and lighting. Read `art-direction.md` first.

Tasks
- Decide the audience question in `design.md` section 8 and record it in `decisions.md`.
- Build the modular kit in Blender (walls, roofs, doors, windows, chimneys, porches, rounded corners). Export as GLB with baked ambient occlusion. Keep to the triangle budgets in `art-direction.md`.
- Load with `useGLTF`, assemble per `BuildingStyle`. Use instancing where pieces repeat.
- Toon or soft-shaded materials, warm key light, cool fill, soft shadows, subtle SSAO and bloom through postprocessing.
- Palette applied per archetype with seeded variation.
- Quality tiers (`high`, `medium`, `low`) and an automatic downgrade on low FPS.
- Re-test the three reference repos for readability. Cozy detail must not hide structure.

Done when
- [ ] The town reads clearly from the aerial view and looks cohesive.
- [ ] 60 fps on `medium` for a 1,000-file repo, and 30+ fps on `low` for 3,000 files.
- [ ] Asset budgets in `art-direction.md` are met.
- [ ] Layout and tests from earlier phases still pass untouched.

---

## Phase 9 — Living world
**Goal:** the town feels alive, and the life carries real meaning.

Tasks
- Roads and cobblestone paths from street segments, with curves where appropriate.
- Trees (mature modules), saplings (recent files), wells and fountains (shared utilities and squares), fences, lamps, flowerbeds, placed with seeded rules and `DecorPlacement`.
- Animals wandering on paths using simple steering. Limit counts by quality tier.
- Chimney smoke, swaying trees, water movement, drifting clouds.
- Day and night cycle with lit windows at night. Provide a toggle.
- Ambient sound (optional, off by default).

Done when
- [ ] Decor placement is deterministic and never overlaps buildings.
- [ ] Every data-driven decor item has a visible, documented rule in `art-direction.md`.
- [ ] Animation costs under 2 ms per frame on the `medium` tier.

---

## Phase 10 — Git history and time travel

> **Removed (D-040).** The commit-history feature, its slider and its visuals were taken out of the product; this section is kept as a record only.
**Goal:** watch the town grow.

Tasks
- `GET /api/history`: fetch commits (paginated, windowed to a sensible limit), derive `firstSeen`, `lastChanged`, `removedAt`, and per-file stats.
- Time slider and play/pause replay. Buildings appear as saplings, grow, and are removed as the slider moves.
- Wear and activity visuals: scaffolding for high churn, ivy and moss for old stable files, abandoned look for deleted or unused.
- Contributors as villagers (optional) and a commit info toast during replay.
- Share button: copy a link with repo and time position, and export a PNG snapshot of the current view.

Done when
- [ ] Scrubbing the slider updates the town with no layout jumps. Layout uses the full-history layout, and hidden buildings are simply not shown.
- [ ] Time-lapse replay of 500 commits runs smoothly.
- [ ] The shared link restores the same repo, time, and zoom focus.

---

## Phase 11 — Deep scan and dependency roads
**Goal:** show how modules relate.

Tasks
- Optional background "deep scan": download the repo tarball once server-side, stream through it, and extract `loc`, `symbolCount`, and `imports` for all supported files.
- Resolve relative imports to file paths. Ignore external packages (or show them as one "outside world" gate).
- Roads and bridges between buildings based on imports, with a toggle and highlight on hover or selection ("what does this depend on" and "what depends on this").
- Optional code-health overlay: large files, deep nesting, and churn hotspots.

Done when
- [ ] Selecting a file highlights its incoming and outgoing connections.
- [ ] Deep scan of a 2,000-file repo completes in a reasonable time and never blocks the UI.
- [ ] Town heights and floor counts update from real symbol counts after the scan, without breaking determinism for a given scan result.

---

## Phase 12 — Polish and launch
**Goal:** something strangers can use and enjoy.

Tasks
- Landing page with example repos (one-click demos) and a short explanation.
- Onboarding hints (first zoom, first room), keyboard shortcuts overlay, accessibility basics (focus order, reduced motion, labels).
- Performance pass: profile, reduce draw calls, compress textures (KTX2) and meshes (Draco or meshopt).
- Error and empty states everywhere. Clear messages for private repos and huge repos.
- Basic analytics (privacy-friendly) and a feedback link.
- Deploy (Vercel or similar), set `GITHUB_TOKEN`, add rate limiting and a persistent cache.
- Write the project README with screenshots and a short demo video or GIF.

Done when
- [ ] A new user can go from landing page to reading a function in under a minute.
- [ ] Lighthouse performance on the landing page is acceptable, and the scene loads progressively.
- [ ] Deployed, with the demo repos working.


## Walk-mode program (D-028)
Each milestone ends with typecheck, lint and tests green, measured numbers, and a commit.
- **M1 Streaming engine on grey boxes:** chunk index, rings with hysteresis, time-sliced loading, player capsule with collision, minimap, performance proof on a 3,000-file repo. Done when: chunk, ring and collision tests pass; rendered chunk count stays bounded as the player crosses a 3,000-file town.
- **M2 Character, camera and controls:** original courier, all animations, third-person camera with collision, keyboard, click-to-walk, gamepad, touch.
- **M3 Terrain, sky, water, roads, lighting, post-processing.**
- **M4 Building kit, town hall, landmarks:** 6+ variants per archetype, LODs, placed from layout data.
- **M5 Nature, props, village life, animals, ambient animation.**
- **M6 Interiors by doors, in-world code books, code panel, search-and-teleport.**
- **M7 Day and night, history wear, share links, quality tiers, mobile.**
- **M8 Polish pass** with screenshots at five spots, profiling, README screenshots.
