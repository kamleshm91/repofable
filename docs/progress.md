# RepoFable — Progress

Update this file at the end of every working session. A fresh Claude Code session should be able to read this file and know exactly where to continue.

## Current status
- **Current phase:** Phase 0 — Scaffolding (complete, awaiting "continue")
- **Status:** Done. Tagged `phase-0`.
- **Last updated:** 2026-12-21
- **Next step:** Start Phase 1 — Repo ingestion. Begin with `parseRepoUrl` plus tests in `src/lib/github/`.

## Phase checklist
- [x] Phase 0 — Scaffolding
- [ ] Phase 1 — Repo ingestion
- [ ] Phase 2 — Parsing
- [ ] Phase 3 — Layout engine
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

## In progress
Nothing.

## Blockers and open questions
- Audience: explorers/sharers (A) or onboarding developers (B)? Decide before Phase 8.
- Final project name and name availability (domain, GitHub org, existing products).
- Hosting and cache choice for deployment.

## Known issues
- `package.json`: `three` pinned to 0.187.0 and `@types/node` to ^22, because `postprocessing` peers on `three < 0.188` and vitest 5 needs `@types/node >= 22`. Revisit when upstream relaxes.
- `THREE.Clock` deprecation warning may appear in dev console. It comes from inside @react-three/fiber, not our code.
- Project name: user prompt says "Codeville", docs say "RepoFable" (D-001, Proposed). Using RepoFable.
- `next.config.ts` has `cacheComponents` and `partialPrefetching` on (from the template). Keep in mind for Phase 1 route handlers.

## Session log
| Date | Phase | Summary |
|---|---|---|
| 2026-12-21 | 0 | Scaffolded project, deps, scripts, folder structure, types mirror, client-only cube scene. All checks green. |
