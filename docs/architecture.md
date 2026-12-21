# RepoFable — Architecture

## 1. Data flow
```
GitHub repo URL
   │
   ▼
[Next.js route handler]  src/app/api/repo
   ├─ parse URL, resolve default branch and commit SHA
   ├─ fetch git tree (one request, recursive)
   ├─ apply ignore rules and caps
   ├─ build RepoModel (folders, files, sizes, languages)
   └─ cache RepoModel by repo@sha
   │
   ▼
[Client]
   ├─ Layout engine (pure, deterministic)  → LayoutModel
   ├─ R3F scene renders LayoutModel
   ├─ zustand store holds focus, zoom level, selection
   └─ on entering a file:
        GET /api/file  → file contents (lazy, cached)
        parse with tree-sitter → symbols → interior + code panel
```

Key idea: the town is built from the cheap git tree (paths and sizes). Expensive data (file contents, symbols, history) is fetched lazily or enriched in the background.

## 2. Modules

### lib/github
- `parseRepoUrl(url)` → `{ owner, name, ref? }`
- `fetchTree(owner, name, ref)` → flat list of entries with path, type, size, sha
- `fetchFile(owner, name, sha, path)` → string content
- `ignore.ts` → ignore rules (see section 5)
- Rate-limit handling with typed errors (`RATE_LIMITED`, `NOT_FOUND`, `TOO_LARGE`, `PRIVATE_OR_MISSING`)

### lib/parser
- `initParser()` loads web-tree-sitter and grammars from `public/wasm`
- `parseFile(language, source)` → `SymbolNode[]` and `ImportRef[]`
- One extractor per language: `javascript.ts`, `typescript.ts`, `python.ts`
- Extractors are pure given a syntax tree, and covered by fixture tests

### lib/model
- `buildRepoModel(treeEntries, meta)` → `RepoModel` without symbols
- `attachSymbols(fileNode, symbols)` — used lazily
- Language detection from extension

### lib/layout
- `layoutRepo(repoModel, options)` → `LayoutModel`
- Uses `d3-hierarchy` squarified treemap for districts and lots
- Pure, deterministic, no DOM, no randomness except a seeded PRNG
- Output is plain JSON, safe to cache and test with snapshots

### lib/history
- Commit list, per-file first-commit date, change counts
- Produces `HistoryModel` and per-commit file sets for time travel

### world (React Three Fiber)
- `<Town />` root scene, `<Districts />`, `<Buildings />` (instanced), `<Roads />`, `<Decor />`
- `<Interior />` mounts only for the entered building
- `<CameraRig />` handles focus transitions
- `<Lighting />`, `<Sky />`, `<PostFX />`

### ui
- Landing page with URL input
- HUD: breadcrumb, search, zoom controls, time slider
- `<CodePanel />` side panel
- Loading and error states

### store (zustand)
- `useWorldStore`: `zoomLevel`, `focusId`, `hoverId`, `selectedSymbolId`, `timeIndex`, `quality`
- Selectors keep re-renders narrow. The scene reads from the store but never writes layout data into it.

## 3. API contract

`GET /api/repo?url=<github url>&ref=<optional>`
→ `200 { repo: RepoModel }` or `4xx/5xx { error: { code, message, retryAfterSeconds? } }`
The `X-RepoFable-Cache: hit|miss` response header says whether the model came from the cache. An explicit `ref` param wins over a `/tree/<ref>` in the URL.

Error codes: `INVALID_URL` 400, `INVALID_PARAM` 400, `NOT_FOUND` 404, `PRIVATE_OR_MISSING` 404, `RATE_LIMITED` 429, `TOO_LARGE` 413, `BINARY_FILE` 415, `UPSTREAM_ERROR` 502, `INTERNAL` 500.

`GET /api/file?repo=<repoId>&path=<path>`
→ `200 { path, language, content, truncated: boolean }`. `repoId` must be `github:owner/name@sha`. Content over 500 KB is cut and `truncated` is true. Files over GitHub's 1 MB contents limit return `TOO_LARGE`; binary files return `BINARY_FILE`.

`GET /api/history?repo=<repoId>` (Phase 10)
→ `200 { history: HistoryModel }`

Responses include the commit SHA so clients and caches key on immutable data.

## 4. Caching
- Key: `owner/name@sha`. A commit SHA is immutable, so entries never go stale.
- Branch-to-SHA lookups are cached briefly (a few minutes).
- Phase 1 to 6: file-system cache in `.cache/` (git-ignored).
- Later: swap in Redis, Vercel KV, or Postgres behind a small `Cache` interface. Keep the interface from day one.
- Client side: in-memory cache plus IndexedDB for parsed symbols (optional).

## 5. Ingestion rules
Ignore by default: `node_modules`, `.git`, `dist`, `build`, `.next`, `coverage`, `vendor`, lock files, minified files, binaries, images, fonts, and files over a size cap (default 500 KB for parsing; still shown as a building if code, but not parsed).

Caps: if a repo exceeds `MAX_FILES` (default 5000), keep the largest files per folder and add a synthetic "collection" building per folder representing the rest. Mark `stats.truncated = true`. Never fail silently. See D-014 for the exact algorithm.

Oversized files: code over the parse cap is kept as an unparsed building (`skipped_large`); non-code over the cap is dropped.

Repos over a hard limit (default 50,000 tree entries), or whose tree GitHub itself truncated, return `TOO_LARGE`.

## 6. Determinism
- Treemap input is sorted by path before layout.
- Per-node seed = `hash32(path)` (for example FNV-1a). A small PRNG (mulberry32) is seeded from it.
- Visual variation (colors, roof, proportions, decor positions) comes only from these seeds plus real data.
- A snapshot test lays out a fixture repo twice and asserts identical output.

### Layout algorithm (Phase 3, see D-016)
1. Every folder becomes a district. A folder's own files (and its synthetic "+N more" collection) form one *block* that is a leaf next to its sub-folders.
2. A squarified treemap (`d3-hierarchy`) places districts and blocks. Gaps between siblings are streets (8, 6, 4.5, then 3.5 units by depth).
3. A second treemap places the lots inside each block. Each building is centered in its tile and shrunk to fit, so containment and non-overlap hold by construction.
4. A fit loop measures how much buildings had to shrink. It grows the whole town if shrinking is widespread, and boosts only starved blocks otherwise.
5. Streets run along district edges (not the town's outer edge). The square sits on the free ground nearest the center. The town hall is the shallowest entry-point file.

## 7. Rendering and performance
- Town scale: `InstancedMesh` per building archetype. Target 5,000 buildings at 60 fps on a mid laptop.
- Level of detail: three tiers. Far = simple instances. Near = detailed model for visible districts only. Entered = full model plus interior.
- Interiors are generated on entry from a few room templates. Details (desk, shelf, lamp) vary by symbol data. Dispose all geometries, materials, and textures on exit.
- Frustum culling on, shadows only for the focused area, baked ambient occlusion in the GLB assets.
- Frame budget guard: if average FPS drops under 40, the store lowers `quality` (fewer shadows, no postprocessing, fewer animals).
- Avoid React re-renders in the frame loop. Use refs and `useFrame` for animation.

## 8. Camera and navigation
- Zoom levels are a state machine: `town → district → building → room`, with transitions in both directions.
- Camera moves are eased, interruptible tweens to a target position, look-at, and distance.
- Orbit limits per level so users cannot get lost under the terrain.
- Keyboard: `Esc` goes up one level, `/` focuses search.

## 9. Parsing notes
- web-tree-sitter runs in the browser for lazily-entered files, so no server compute is needed for symbols. The server only delivers file text.
- Grammar `.wasm` files are copied into `public/wasm` at build time.
- Parsing must never block the main thread for long. Move to a Web Worker if a file takes over 50 ms.
- If parsing fails, fall back to a single "room" per file and show the raw source.
- Measured parse time for a 2,000-line file is about 10 ms, so no worker is used (see D-015). Revisit if a profile in the real UI says otherwise.

## 10. Security and limits
- Only public repositories in the MVP.
- Validate the URL strictly, allowing only `github.com/{owner}/{repo}`.
- The GitHub token is server-side only. Never expose it to the client.
- Basic per-IP rate limiting on API routes.
- File contents are treated as untrusted text. Render with a syntax highlighter, never as HTML.

## 11. Testing
- Unit tests (vitest): URL parsing, ignore rules, model building, layout determinism, extractors.
- Fixtures: a small fake repo in `tests/fixtures`, and recorded GitHub API responses.
- Snapshot tests for layout JSON.
- Manual visual checks per phase on three repos of different shapes: a tiny one (~20 files), a medium one (~500), and a large one (~3,000).

## 12. Environment variables
```
GITHUB_TOKEN=            # required for decent rate limits
CACHE_DIR=.cache         # optional
MAX_FILES=5000           # optional
```


## 13. Streamed world (D-028)
- Layout stays whole-repo and cheap (data only). Only rendering is streamed.
- `src/world/stream/`: a pure chunk grid (`chunkIndex.ts`, 32 x 32 unit cells holding lots, districts, roads, decor, landmarks), ring selection with hysteresis (`rings.ts`: ring 0-1 near, ring 2 mid, ring 3 far, beyond that the skyline), a time-sliced job queue (`scheduler.ts`, strict ms budget per frame), and collision footprints (`collision.ts`: building rectangles, fences, water edges; circle-vs-rectangle sliding).
- Rendering per chunk uses one InstancedMesh per asset type, pooled; chunk disposal frees geometries, materials and textures it owns. Shared materials. Fade-in on load.
- Animals and NPCs simulate only inside loaded chunks.
- State in zustand: player pose, quality tier, time of day; URL carries `p` (x,z), `r` (rotation) and `tod`.
- Determinism is unchanged: no `Math.random()` in layout or world generation.
