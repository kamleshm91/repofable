# RepoFable — MVP Scope

The MVP is the smallest version that delivers the core promise: **paste a public GitHub URL, see your repo as a cozy 3D town, zoom down to a real function's source code.**

## In scope (v1)

**Input**
- Public GitHub repository URL (default branch or `/tree/<branch>`)

**Languages**
- JavaScript, TypeScript/TSX, Python (others shown as buildings without rooms)

**Town**
- Deterministic layout of folders as districts and files as houses
- Building size, height, and style driven by real data
- Town square and a town hall for the entry point
- Streets between districts
- Trees, wells, fences, and lamps with seeded or simple data rules
- A few wandering animals
- Day and night toggle

**Navigation**
- Four zoom levels: town, district, building, room
- Smooth camera transitions, breadcrumb, search, up-one-level
- Hover tooltips

**Code**
- Real source code in a side panel with syntax highlighting
- Jump to a function's line range
- Link to the file on GitHub at the exact commit

**Interiors**
- Procedural dollhouse interior generated on entry, with floors for classes and rooms for functions

**Look**
- Pixar-inspired stylized look with a modular kit, toon-leaning materials, and warm lighting
- Quality tiers with automatic fallback

**History (late MVP)**
- Time-travel slider with replay of commit history
- Share link and PNG snapshot

**Ops**
- Caching by commit SHA, rate limit handling, friendly errors
- Deployed demo with example repos

## Walk mode (core since D-028)
A small original courier character walks a streamed village: folders are neighborhoods, files are houses (doors lead inside), classes are floors, functions are rooms. Only the chunks near the player are rendered. Orbit/zoom navigation, search, the code panel and a map stay. Details: `phases.md` milestones M1 to M8.

## Out of scope (not in v1)
- Private repositories and OAuth
- User accounts, saved towns, and favorites
- Multiplayer or real-time collaboration
- AI features (explanations, summaries, chat)
- Editing code or committing changes
- Languages beyond JavaScript, TypeScript, and Python
- Other hosts (GitLab, Bitbucket) and local folder or ZIP upload
- Pull request and CI visualization
- Native mobile apps and VR
- Monetization and billing

## Stretch (only after v1 ships)
- Open PRs as buildings under inspection and CI status near the town hall
- Code-health overlay
- ZIP upload
- Additional themes (fantasy medieval, modern whimsical)
- Contributors as villagers
- Public gallery of towns

## Cut list (if time runs short)
Cut in this order: ambient sound, animals, day/night cycle, dependency roads (Phase 11), time-travel replay polish. Never cut: determinism, the four zoom levels, or the code panel.

## Success criteria
- A new visitor can go from landing page to reading a function in under one minute.
- A 1,000-file repo is smooth on a mid-range laptop.
- Someone wants to share a screenshot of their repo's town.
