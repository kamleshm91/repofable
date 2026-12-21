# RepoFable — Progress

Update this file at the end of every working session. A fresh Claude Code session should be able to read this file and know exactly where to continue.

## Current status
- **Current phase:** Phase 3 — Layout engine (complete, awaiting "continue")
- **Status:** Done. Tagged `phase-0` to `phase-3`.
- **Last updated:** 2026-12-21
- **Next step:** Start Phase 4 — Grey-box town. Begin with the landing page URL input that calls `/api/repo`, runs `layoutRepo` on the client and shows the scene (loading and error states).

## Phase checklist
- [x] Phase 0 — Scaffolding
- [x] Phase 1 — Repo ingestion
- [x] Phase 2 — Parsing
- [x] Phase 3 — Layout engine
- [ ] Phase 4 — Grey-box town
- [ ] Phase 5 — Navigation and zoom levels
- [ ] Phase 6 — Code inspection panel
- [ ] Phase 7 — Interiors
- [ ] Phase 8 — Stylized look (Pixar-inspired)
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
- Client-only scene: `src/ui/SceneLoader.tsx` (`next/dynamic`, `ssr: false`) loads `src/world/Scene.tsx` (ground, light, rotating cube).

- Phase 1: `src/lib/github/{url,errors,ignore,cache,api,loadRepo,loadFile,http,server}.ts`, `src/lib/model/{language,buildRepoModel,types}.ts`, `src/types/api.ts`, routes `src/app/api/repo/route.ts` and `src/app/api/file/route.ts`. 127 tests in `tests/lib/**` (URL parsing, ignore rules, builder invariants 1-3, cap, loaders with a fake GitHub API, error mapping, FsCache).
- Decision D-014 logged (cap algorithm, stats semantics, error codes); `data-model.md` and `architecture.md` updated to match.
- Phase 2: `src/lib/parser/{init,util,ecma,javascript,typescript,python,parseFile,types,index}.ts`, grammars in `public/wasm/` (+ README with provenance). 158 tests total; parser tests in `tests/lib/parser/` use hand-written expectations on `tests/fixtures/samples/*`. Decision D-015 logged.
- Verified in a real browser bundle (headless Chrome, throwaway page since removed): TS and Python parsed from `/wasm`.
- Phase 3: `src/lib/layout/{random,sort,color,style,entry,landmarks,layoutRepo,index}.ts`. 209 tests total; layout tests in `tests/lib/layout/` (determinism, invariants 4-6 with a runtime validator, style rules, edge cases, snapshots, 5,000-file timing). Fixture repos come from a seeded generator in `tests/fixtures/repos.ts`. Decision D-016 logged; `data-model.md` and `architecture.md` updated.
- Also checked on real cached repo models (vscode capped to 5,000 lots, flask, Hello-World): all validate; vscode lays out in about 160 ms.
- Phase 1 change found through this phase: the file cap now keeps entry-point candidates first (`src/lib/model/buildRepoModel.ts`, test added).

## In progress
Nothing.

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

## Session log
| Date | Phase | Summary |
|---|---|---|
| 2026-12-21 | 3 | Built layout engine: hash32/mulberry32, two-level treemap, style rules, landmarks, streets, fit loop. 209 tests; 5,000 files in about 30 ms; real repos validated. Cap now keeps entry points (D-016). |
| 2026-12-21 | 2 | Built parser: grammars in public/wasm, JS/TS/TSX/Python extractors, parseFile with fallbacks. 158 tests, 2,000-line parse about 10 ms, verified in a browser bundle (D-015). |
| 2026-12-21 | 1 | Built ingestion: URL parsing, ignore rules, model builder with cap, cache, Octokit adapter, /api/repo and /api/file. Live-verified on Hello-World, vuejs/core, microsoft/vscode, torvalds/linux. Fixed a cap bug found on vscode (D-014). |
| 2026-12-21 | 0 | Scaffolded project, deps, scripts, folder structure, types mirror, client-only cube scene. All checks green. |
