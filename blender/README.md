# Blender asset kit

Rebuild everything (Blender 5.x, headless):

    blender -b -P blender/build_all.py

One asset only: `blender -b -P blender/build_all.py -- cottage-a`

- `scripts/` one bpy script per asset family; `common/` shared helpers (geometry, builder, AO bake, preview).
- `exports/` GLB source of truth (Draco). Copied to `public/models/`. A changed export moves the old one to `archive/`.
- `previews/` renders (front-3/4, side, top, close) with the slot colors tinted.

GLB conventions: Y up, 1 unit = 1 world unit, pivot at base center, front faces +Z, empties `socket_door`, `socket_chimney`, `socket_sign`.
Vertex data: `COLOR_0` = albedo x baked AO; `_SLOT` = 0 fixed, 1 wall, 2 roof, 3 accent (multiply COLOR_0 by the building's color for that slot).
One shared vertex-color material, roughness 1, metallic 0. Randomness is seeded per asset, so rebuilds are byte-stable.
Far LODs are exported as `<name>-far.glb`.

## Buildings (M4)
`blender/scripts/buildings.py` builds townhouse, barn, hall, workshop, library, shop, cabin, tower (variants a to c) and `town-hall`, each as `<name>.glb` plus `<name>-far.glb`. Rebuild one: `blender -b -P blender/scripts/buildings.py -- barn-a`. The client manifest is `src/world/assets.ts` (regenerate it from the printed `ASSET` lines when sizes change).
