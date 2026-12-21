"""Rebuilds every asset: blender -b -P blender/build_all.py   (optional: -- cottage-a to build only that asset name)"""
import os
import runpy
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# Order follows the asset groups in the brief; add each script here as it is approved.
SCRIPTS = ["cottage", "buildings", "nature", "character"]

for name in SCRIPTS:
    mod = runpy.run_path(os.path.join(HERE, "scripts", name + ".py"), run_name="not_main")
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    mod["main"](only=argv or None)
