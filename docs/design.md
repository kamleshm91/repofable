# RepoFable — Design

## 1. Vision
RepoFable makes a codebase feel like a place. A user pastes a GitHub URL and sees a small, living, Pixar-inspired 3D town. They can zoom into a neighborhood, enter a house, walk through its rooms and read the actual source code of any function, all without leaving the world.

The goal is not another developer tool with a 3D background. It is a cozy little world that happens to represent a codebase. People should want to explore it, and want to show it to others.

## 2. Principles
1. **The town is the data.** Size, color, position, wear, and activity all come from real repository data. No arbitrary decoration that implies something false.
2. **Charm over analysis.** Prioritize atmosphere and delight. Metrics are secondary and appear on demand.
3. **Readable at a glance.** Structure must be understandable from the aerial view. Cozy detail must never hide hierarchy.
4. **Stable mental map.** The same repo always produces the same town, so users learn their way around.
5. **Zoom is the main interaction.** One continuous journey from the whole town to a single function.
6. **Lazy by default.** Detail is generated and loaded only when needed.

## 3. Repo → town mapping
| Software concept | Town concept |
|---|---|
| Repository | The whole town |
| Root directory | Town square (well or fountain) |
| Top-level folders | Neighborhoods / districts |
| Nested folders | Streets and compounds |
| Files | Houses and buildings |
| Classes / components | Floors of a house |
| Functions / methods | Rooms |
| Variables and constants | Objects inside rooms |
| Imports | Paths between buildings |
| Dependencies (cross-module) | Bridges |
| Entry point (main/index/app) | Town hall |

Note: the original idea was folders = houses and files = floors. The proposed default here is folders = neighborhoods and files = houses, because a folder with 40 files would otherwise become an unreadable 40-floor tower. See `decisions.md`.

## 4. Visual encoding (all driven by real data)
| Data | Visual |
|---|---|
| File size (bytes or LOC) | Building footprint |
| Symbol count | Building height / floor count |
| Language / file type | Building archetype and palette |
| Folder depth | Street width and district tint |
| Last commit age | Wear: new = bright paint, old = ivy and moss |
| Commit frequency (churn) | Scaffolding and construction activity |
| Added recently | Sapling growing into a building |
| Deleted / unused file | Abandoned, boarded-up house |
| Stable, mature module | Tree beside the building |
| Shared utility module | Well in a central courtyard |
| Open PR | Building under inspection (flag or lantern) |
| Failed CI | Warning lamp around the town hall |
| New contributor | New villager arrives |

Items that need git or GitHub history (churn, age, PRs, CI) arrive in Phase 10 and later. Earlier phases use only size, structure, and language.

## 5. Zoom levels
1. **Town (aerial):** the full repo. Districts visible, buildings as simple shapes, labels only for districts.
2. **Neighborhood:** one district fills the view. Houses show file names and metadata on hover.
3. **Building:** a cutaway of one house. Floors for classes, rooms for functions.
4. **Room:** one function. Shows signature, parameters, callers, and the real source code in a side panel.

Camera transitions are animated and reversible. The breadcrumb always shows the current path (repo / folder / file / function) and lets the user jump back up.

## 6. Core interactions
- Orbit, pan, and zoom with mouse, trackpad, or touch.
- Click a district, house, or room to focus on it. Double-click or scroll to go deeper.
- Search box that flies the camera to a file or function.
- Side panel with the real code, syntax highlighted, scrolled to the function's line range.
- Hover tooltips with name, size, language, and last change.
- Breadcrumb navigation and an "up one level" button.
- Later: time-travel slider, walk mode, dependency highlighting, share-as-image.

## 7. Living world
The town should feel alive even when idle: smoke from chimneys, drifting clouds, wandering animals, swaying trees, flowing water, a day and night cycle. Life never changes structure. It only adds atmosphere on top of the real data.

## 8. Audience (open question — decide before Phase 8)
Two possible primary audiences lead to different priorities:
- **A. Explorers and sharers:** people who want a beautiful, shareable picture of their own repo. Prioritize charm, snapshots, and time-lapse.
- **B. Onboarding developers:** people trying to understand unfamiliar code. Prioritize search, dependency paths, and code health overlays.

Default for the MVP: build for A, keep B possible through search and the code panel. Record the final choice in `decisions.md`.

## 9. Retention hooks
RepoFable will not retain users through the town alone. The pull comes from history and discovery:
- Time travel: watch the town grow commit by commit.
- "Your repo through the years" replay.
- Shareable town snapshots and links.
- Hidden details to discover (an old abandoned house, the oldest tree, the busiest construction site).

## 10. Out of scope for now
Multiplayer, user accounts, AI features, editing code, private repositories, languages beyond JS/TS/Python, mobile-native app, monetization. See `mvp-scope.md`.


## 11. Walk mode (D-028)
Setting: storybook European countryside, with rolling hills, a winding river with stone and wooden bridges, a market plaza, a castle-like town hall tower for the entry file, and a distant hill and forest ring.
- The player is a small original courier with a satchel. They start at the town square at golden hour.
- Folder = neighborhood and street. Walking into a district is walking into a folder. File = house; a door leads inside. Class = floor (stairs). Function = room; its desk holds an open book showing the real code (also in the side panel).
- Overview tools: minimap, full map, search-and-teleport, folder breadcrumb as a floating signpost, aerial toggle.
- Position, rotation and time of day live in the URL.
- Life is quiet and local: animals, smoke, birds, villagers; simulated only in loaded chunks.
