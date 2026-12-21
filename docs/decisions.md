# Codeville — Decisions

Short records of choices and the reasons behind them, so they do not get re-debated. Add new entries at the bottom. If a decision is reversed, add a new entry instead of editing the old one.

Format: **ID — Title** · Status · Context · Decision · Consequences

---

**D-001 — Project name "Codeville"** · Proposed
Context: The name came from a brainstorming chat and is a working title, not a researched brand.
Decision: Use "Codeville" as the working name.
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

**D-013 — Audience (A: explorers/sharers or B: onboarding developers)** · Open
Decision: Pending. Default to A, keep B possible through search and the code panel. Decide before Phase 8.
