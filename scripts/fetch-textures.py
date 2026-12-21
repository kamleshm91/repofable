#!/usr/bin/env python3
"""Downloads the CC0 Poly Haven texture sets the village uses (1k JPG: diffuse, GL normal, roughness). Run: python3 scripts/fetch-textures.py"""
import json, os, urllib.request
opener = urllib.request.build_opener()
opener.addheaders = [('User-Agent', 'asset-fetch/1.0')]
urllib.request.install_opener(opener)
SETS = {
  "cobble_main": "cobblestone_floor_04",
  "cobble_plaza": "cobblestone_square",
  "gravel_lane": "gravel_floor_02",
  "flagstone": "large_sandstone_blocks_01",
  "grass": "leafy_grass",
  "mud": "brown_mud_leaves_01",
  "riverbed": "coast_sand_rocks_02",
  "path": "dirt",
}
out = os.path.join(os.path.dirname(__file__), "..", "public", "textures")
os.makedirs(out, exist_ok=True)
lic = []
for name, pid in SETS.items():
    files = json.load(urllib.request.urlopen(f"https://api.polyhaven.com/files/{pid}"))
    for key, suffix in (("Diffuse", "diff"), ("nor_gl", "nor"), ("Rough", "rough")):
        url = files[key]["1k"]["jpg"]["url"]
        dest = os.path.join(out, f"{name}_{suffix}.jpg")
        if not os.path.exists(dest):
            urllib.request.urlretrieve(url, dest)
    lic.append(f"- public/textures/{name}_*.jpg: Poly Haven '{pid}', CC0 (https://polyhaven.com/a/{pid})")
open(os.path.join(out, "SOURCES.md"), "w").write("# Texture sources (all CC0)\n\n" + "\n".join(lic) + "\n")
print("\n".join(lic))
