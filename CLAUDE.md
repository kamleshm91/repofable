# CLAUDE.md — RepoFable

## What this project is
RepoFable turns a public GitHub repository into an explorable, Pixar-inspired 3D cartoon town.
Folders become neighborhoods, files become houses, classes become floors, functions become rooms.
Users zoom from the whole town down to the real source code of a single function.

The town is not decoration. Every visual element must be driven by real repository data.

## Read before you work (in this order)
1. `docs/design.md` — vision, repo-to-town mapping, zoom levels
2. `docs/architecture.md` — data flow, modules, performance strategy
3. `docs/data-model.md` — TypeScript schemas. This is the source of truth for types.
4. `docs/phases.md` — the roadmap. Work ONE phase at a time.
5. `docs/progress.md` — where we are right now
6. `docs/art-direction.md` — only needed from Phase 8 onward
7. `docs/decisions.md` and `docs/mvp-scope.md` — check these when a scope or design question comes up

## Stack
- Next.js (App Router) + TypeScript (strict)
- three, @react-three/fiber, @react-three/drei, @react-three/postprocessing
- zustand (UI and camera state)
- d3-hierarchy (treemap layout)
- web-tree-sitter (WASM) for JavaScript, TypeScript/TSX and Python
- @octokit/rest for the GitHub API
- Shiki or Monaco for the code panel
- vitest for tests
- Blender → GLB for 3D assets (from Phase 8)

## Commands
These are set up in Phase 0. Keep these names stable.
- `npm run dev` — start the dev server
- `npm run build` — production build
- `npm run lint` — ESLint
- `npm run typecheck` — `tsc --noEmit`
- `npm run test` — vitest

## Folder structure
```
repofable/
├─ CLAUDE.md
├─ docs/                      # the planning docs
├─ .claude/commands/          # custom slash commands
├─ public/
│  ├─ models/                 # GLB assets
│  └─ wasm/                   # tree-sitter grammars
├─ src/
│  ├─ app/                    # routes, pages, api/ route handlers
│  ├─ lib/
│  │  ├─ github/              # fetching, URL parsing, ignore rules
│  │  ├─ parser/              # tree-sitter wrappers and extractors
│  │  ├─ model/               # build RepoModel
│  │  ├─ layout/              # deterministic layout engine
│  │  └─ history/             # commits, time travel data
│  ├─ world/                  # React Three Fiber scene components
│  ├─ ui/                     # panels, HUD, landing page
│  ├─ store/                  # zustand stores
│  └─ types/                  # shared types (mirrors docs/data-model.md)
├─ tests/                     # fixtures and tests
└─ .cache/                    # git-ignored repo cache
```

## Working rules
- Work on one phase at a time, in the order listed in `docs/phases.md`. Never start the next phase before the current phase's "Done when" checks pass.
- At the start of a session, read `docs/progress.md`. At the end of every working session, update it.
- Layout must be deterministic: the same repo at the same commit must always produce the same town. All randomness comes from a seeded PRNG keyed on file or folder path. Never use `Math.random()` in layout or world generation.
- The 3D scene is client-only. Load it with `next/dynamic` and `ssr: false`.
- Never instantiate a 3D object for every function in a repo. Interiors are generated only when the user enters a building.
- Use `InstancedMesh` for anything repeated at town scale.
- Keep layout and parsing logic pure and unit-tested. Rendering code stays thin.
- If the data model needs to change, update `docs/data-model.md` and `src/types` together, and note it in `docs/decisions.md`.
- Never commit secrets. The GitHub token lives in `.env.local` (`GITHUB_TOKEN`).
- Do not add features listed as out of scope in `docs/mvp-scope.md` without asking.

## Style
- TypeScript strict, no `any` unless justified with a comment.
- Small modules with one responsibility. Prefer named exports.
- Comments explain why, not what.

## Definition of done for any task
`npm run typecheck`, `npm run lint` and `npm run test` all pass, and the phase's "Done when" items for that task are demonstrably met.
