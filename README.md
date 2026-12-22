# RepoFable

Turn a public GitHub repository into an explorable, Pixar-inspired 3D cartoon town.
Folders become neighborhoods, files become houses, classes become floors, functions become rooms.

![The town: districts, houses with language-colored roofs, trees, roads](docs/img/town.png)

| Landing | A house, its rooms and its code | Dependencies |
|---|---|---|
| ![Landing page](docs/img/landing.png) | ![Interior and code panel](docs/img/interior-and-code.png) | ![Import links](docs/img/dependencies.png) |

## Walk mode (`?walk=1`)

Walk through the town as a small courier instead of orbiting it: WASD to move, Shift to run, Space to jump, Q/E or drag to turn, `F` to enter a door or read a book, `V` for an aerial view, `H` wave, `C` sit. Search teleports you to a file's door; inside, every function is a room with a lectern whose book opens its source. Night, history and your position are kept in the address bar for sharing (`p`, `r`, `n=1`). `&models=box` falls back to the plain grey-box town; `&quality=high|medium|low` pins the tier.

| Plaza | Street at night | Aerial | Inside a file |
|---|---|---|---|
| ![Plaza](docs/img/walk-flask-plaza.png) | ![Night](docs/img/walk-flask-street-night.png) | ![Aerial](docs/img/walk-flask-aerial.png) | ![Interior](docs/img/walk-flask-interior.png) |

**Vehicles.** Carts, wagons, bikes, scooters, a stagecoach and the courier's trike roam the streets (`?vehicles=0` turns traffic off). Stand next to any of them, moving or parked, and press `F` to ride it (`W`/`S` throttle, `A`/`D` steer, Shift boost, `B` bell); the one you leave stays where you stopped. `F3` shows the traffic overlay.

**Harbor.** A walkable pier on the south shore with one moored boat per external package the repo imports (name on the hull, size by how many files use it; none appear until imports have been scanned), and sailboats, rowboats and a ferry sailing past.

| Market square | Aerial | Street | Dusk |
|---|---|---|---|
| ![Plaza](docs/screenshots/plaza.png) | ![Aerial](docs/screenshots/aerial.png) | ![Street](docs/screenshots/street-b.png) | ![Dusk](docs/screenshots/dusk-b.png) |

| Pier | Harbor from above | Night market | Riding a bicycle |
|---|---|---|---|
| ![Pier](docs/screenshots/pier.png) | ![Harbor](docs/screenshots/harbor-aerial.png) | ![Night](docs/screenshots/plaza-night.png) | ![Ride](docs/screenshots/ride-any.png) |

Measured in headless Chrome with software rendering on pallets/flask (`scripts/vshot.ts`, 1470x800): medium tier 210 to 219 draw calls and 1.77 to 1.78 million triangles per frame; low tier 108 draw calls and 0.54 million triangles. Frame rate is not measured here (software rasterizer): needs a manual check on real hardware, open `?walk=1&stats=1` to see yours. Look-dev notes and review rounds are in `docs/review/` and `docs/decisions.md` (D-063 to D-071).

## Getting started

```bash
cp .env.example .env.local   # add a GITHUB_TOKEN for decent API rate limits
npm install
npm run dev                  # http://localhost:3000
```

## Using it

Paste a public GitHub URL on the landing page. The address bar then holds `?repo=<url>`, so reloading or sharing the link rebuilds the same town.
Extra query flags: `&stats=1` shows an FPS meter, `&debug=1` exposes `window.__renderStats` (draw calls) and `window.__layoutHash`.

Press `?` in the town for the controls. First-time hints appear once and can be dismissed. With `prefers-reduced-motion` the camera jumps instead of flying and the animals, smoke, clouds and tree sway are off.

Navigation: click the ground to step into a district, double-click to jump to the deepest one, click a house to focus it. `Esc` or the ↑ button goes up, the breadcrumb jumps to any level, and `/` focuses the search box.

Clicking a house opens the source in a side panel (a full-screen overlay on phones): metadata, a symbol list that scrolls to and highlights the chosen lines, and links to the file or lines on GitHub at the exact commit.

Clicking a house also opens its inside: a dollhouse with a floor per class and a room per function or method. Hover a room for its details, click it to jump to its code, and press `Esc` to climb back out.

Branches: type a branch, tag or commit in the box next to the URL on the first page (branch names are suggested), or use the branch select in the top-left card to rebuild the town for another branch. `?ref=` in the address opens the same branch from a link.

Deep scan: the Deep scan button (top left) has the server read the whole source archive, so buildings get their real sizes and the files' imports become links. Select a file to see blue arches to what it imports and orange arches from what imports it, or tick Show all dependencies.


Graphics: `?quality=high|medium|low` picks a tier and locks it (otherwise it starts from the device and drops automatically if the frame rate stays under 30). The Quality select in the corner does the same.

The building kit in `public/models/kit.glb` is generated, not hand-made. To change it, edit `tools/blender/build_kit.py` and run `blender --background --python tools/blender/build_kit.py -- public/models/kit.glb` (Blender 4 or newer).

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | vitest |

## Docs

Planning docs live in [`docs/`](docs/). Start with `CLAUDE.md`, then `docs/progress.md`.

## Notes

`three` is pinned to 0.187.x because `postprocessing` (via `@react-three/postprocessing`) peers on `three < 0.188`.

## Deploying

See `docs/deploy.md` (environment variables, rate limits, cache, what a deployment needs). Optional settings: `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` (cookie-free analytics) and `NEXT_PUBLIC_FEEDBACK_URL` (feedback links).
