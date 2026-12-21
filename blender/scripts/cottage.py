"""Cottage: one storey, steep gable. Variants a (external stone chimney), b (dormer), c (porch + wing)."""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import geo, house
from common.builder import Builder, archive_and_export, inspect_glb, reset_scene
from common.palette import (SLOT_ACCENT, SLOT_FIXED, SLOT_ROOF, SLOT_WALL, STONE, STONE_DARK, WOOD, WOOD_DARK, grey)

VARIANTS = {
    "cottage-a": dict(seed=11, W=3.0, D=2.4, pitch=46, chimney="ext", door_x=-0.55, wins=[0.7], dormer=False, porch=False, wing=False,
                      preview=("#F6E3C4", "#E0402C", "#2F78E0")),
    "cottage-b": dict(seed=23, W=3.3, D=2.5, pitch=52, stride=0.4, tooth=0.9, chimney="ridge", door_x=0.0, wins=[-0.95, 0.95], dormer=True, porch=False, wing=False,
                      preview=("#F2C9C0", "#2F78E0", "#1FB5A8")),
    "cottage-c": dict(seed=37, W=3.2, D=2.4, pitch=42, stride=0.42, tooth=1.0, chimney="ridge", door_x=0.55, wins=[-0.35], dormer=False, porch=True, wing=True,
                      preview=("#F5DFA6", "#FF9A1F", "#6AD07A")),
    "cottage-d": dict(seed=51, W=2.6, D=2.6, pitch=58, chimney="ridge", door_x=-0.5, wins=[0.65], dormer=False, porch=True, wing=False,
                      preview=("#CFE3F2", "#9A4FBF", "#FF9A1F")),
    "cottage-e": dict(seed=63, W=3.7, D=2.3, pitch=40, stride=0.42, chimney="ext", door_x=0.0, wins=[-1.15, 1.15], dormer=False, porch=False, wing=False,
                      preview=("#D8EBC9", "#1FB5A8", "#E0402C")),
    "cottage-f": dict(seed=77, W=3.1, D=2.4, pitch=50, chimney="ridge", door_x=-0.6, wins=[0.7], dormer=True, porch=True, wing=False,
                      preview=("#F2C9C0", "#E0402C", "#2F78E0")),
}


def build_near(name, p):
    b = Builder(name, p["seed"])
    W, D, H = p["W"], p["D"], 1.2
    M0 = Matrix.Identity(4)
    k = house.gable_block(b, M0, W, D, H, p["pitch"], stride=p.get("stride", 0.36), tooth=p.get("tooth", 0.8))
    zr, th, cs, sn = k["zr"], k["th"], k["cs"], k["sn"]
    fy = -D / 2
    # front door and windows
    house.door(b, house.at(p["door_x"], fy, 0.1))
    for x in p["wins"]:
        house.window(b, house.at(x, fy, 0.72))
    # side windows
    house.window(b, house.at(W / 2, 0.0, 0.72, 90), flowers=False, shutters=False)
    if p["chimney"] != "ext" or True:
        house.window(b, house.at(-W / 2, 0.0, 0.72, -90), flowers=False, shutters=False) if not p["wing"] else None
    # chimney
    if p["chimney"] == "ext":
        cx = W / 2 + 0.2 + 0.26
        top = house.chimney_stack(b, M0, cx, 0, 0.0, zr + 0.25, 0.4, 0.55)
        b.socket("socket_chimney", (cx, 0, top + 0.02))
    else:
        cx = 0.9 if p["door_x"] <= 0 else -0.9
        top = house.chimney_stack(b, M0, cx, 0, H, zr + 0.42)
        b.socket("socket_chimney", (cx, 0, top + 0.02))
    # dormer on the front slope
    if p["dormer"]:
        dormer(b, p, k)
    if p["porch"]:
        porch(b, p, k)
    if p["wing"]:
        wing(b, p, k)
    b.socket("socket_door", (p["door_x"], fy - 0.05, 0.0), 0)
    b.socket("socket_sign", (p["door_x"] + 0.62 if not p["porch"] else p["door_x"] - 0.62, fy - 0.09, 1.1), 0)
    return b


def cap_roof(b, R, d, n, ctr, y0, y1, Ls):
    """Small roofs (dormer, porch): one rounded slab with two shingle-course ridges, cheaper and cleaner than real rows."""
    b.add(SLOT_ROOF, grey(0.93), lambda bm: geo.slab(bm, ctr, (0, 1, 0), d, n, (y1 - y0, Ls, 0.07)), bevel=0.025, seg=1, smooth=True)
    def courses(bm):
        for f in (0.38, 0.7):
            geo.slab(bm, R + d * (Ls * f) + n * 0.005 + Vector((0, (y0 + y1) / 2, 0)), (0, 1, 0), d, n, (y1 - y0 - 0.04, 0.035, 0.03))
    b.add(SLOT_ROOF, grey(0.78), courses)
    b.add(SLOT_FIXED, WOOD_DARK, lambda bm: geo.slab(bm, R + d * (Ls - 0.02) + n * (-0.03) + Vector((0, (y0 + y1) / 2, 0)), (0, 1, 0), d, n, (y1 - y0, 0.05, 0.09)))


def dormer(b, p, k):
    zr, th, W, D = k["zr"], k["th"], k["W"], k["D"]
    xd, w = 0.0 if p["door_x"] != 0 else 0.0, 0.85
    yf = -0.95
    zroof = lambda y: zr - abs(y) * th
    zt = zroof(yf) + 0.55
    pitch = 42
    apex = zt + (w / 2 + 0.06) * math.tan(math.radians(pitch))
    ymeet = -(zr - apex) / th
    zb = zroof(yf) - 0.2
    outline = [(-w / 2, zb), (w / 2, zb), (w / 2, zt), (0, zt + (w / 2) * math.tan(math.radians(pitch))), (-w / 2, zt)]
    b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.prism(bm, outline, "y", yf, ymeet + 0.15), bevel=0.03, seg=1, smooth=True, noise=0.025)
    cs2, sn2 = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    ap = zt + (w / 2) * math.tan(math.radians(pitch))
    Ls = (w / 2 + 0.1) / cs2
    for s in (-1, 1):
        d = Vector((s * cs2, 0, -sn2))
        n = Vector((s * sn2, 0, cs2))
        R = Vector((0, 0, ap + 0.01))
        # roof runs along Y from just past the front wall back into the main roof
        y0, y1 = yf - 0.12, ymeet + 0.1
        ctr = R + d * (Ls / 2) + n * (-0.03) + Vector((0, (y0 + y1) / 2, 0))
        cap_roof(b, R, d, n, ctr, y0, y1, Ls)
    b.add(SLOT_ROOF, grey(0.78), lambda bm: geo.cylinder(bm, (0, y0 - 0.02, ap + 0.03), (0, y1, ap + 0.03), 0.07, seg=6), smooth=True)
    # window in the dormer face
    house.window(b, house.at(0, yf, zt - 0.3), w=0.34, h=0.36, flowers=False, shutters=False)


def porch(b, p, k):
    D, H = k["D"], k["H"]
    x = p["door_x"]
    fy = -D / 2
    pw, pd = 1.25, 0.8
    floor = lambda bm: geo.cube(bm, (x, fy - pd / 2 - 0.05, 0.06), (pw + 0.1, pd + 0.1, 0.12))
    b.add(SLOT_FIXED, STONE, floor, bevel=0.035, seg=2, smooth=True, noise=0.04)
    zt = 1.12
    def posts(bm):
        for sx in (-1, 1):
            geo.cube(bm, (x + sx * (pw / 2 - 0.06), fy - pd + 0.04, zt / 2 + 0.06), (0.1, 0.1, zt))
        geo.cube(bm, (x, fy - pd + 0.04, zt + 0.02), (pw, 0.1, 0.1))
    b.add(SLOT_FIXED, WOOD, posts, bevel=0.02, seg=1, smooth=True)
    pitch = 38
    cs2, sn2 = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    ap = zt + 0.03 + (pw / 2 + 0.1) * math.tan(math.radians(pitch))
    Ls = (pw / 2 + 0.1) / cs2
    y0, y1 = fy - pd - 0.12, fy + 0.0
    for s in (-1, 1):
        d = Vector((s * cs2, 0, -sn2))
        n = Vector((s * sn2, 0, cs2))
        R = Vector((x, 0, ap))
        ctr = R + d * (Ls / 2) + n * (-0.03) + Vector((0, (y0 + y1) / 2, 0))
        cap_roof(b, R, d, n, ctr, y0, y1, Ls)
    b.add(SLOT_ROOF, grey(0.78), lambda bm: geo.cylinder(bm, (x, y0 - 0.02, ap + 0.03), (x, y1, ap + 0.03), 0.07, seg=6), smooth=True)
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.prism(bm, [(-pw / 2 - 0.05, zt + 0.07), (pw / 2 + 0.05, zt + 0.07), (0, ap - 0.04)], "y", y0 + 0.04, y0 + 0.1), matrix=Matrix.Translation((x, 0, 0)), bevel=0.012, seg=1, smooth=True)


def wing(b, p, k):
    W, D = k["W"], k["D"]
    W2, D2, H2 = 1.5, 1.7, 0.98
    cx = -W / 2 - W2 / 2 + 0.05
    cy = 0.25
    M = Matrix.Translation((cx, cy, 0))
    k2 = house.gable_block(b, M, W2, D2, H2, 50, ovh=0.14, ovx=0.12, stride=0.4, frame=False, tooth=0.9)
    house.window(b, house.at(cx - 0.1, cy - D2 / 2, 0.62), w=0.42, h=0.4, flowers=False)
    house.window(b, house.at(cx - W2 / 2, cy, 0.62, -90), w=0.4, h=0.4, flowers=False)


def build_far(name, p):
    """<= 150 triangles: plain walls, roof, chimney, door."""
    b = Builder(name + "-far", p["seed"])
    W, D, H = p["W"], p["D"], 1.2
    th = math.tan(math.radians(p["pitch"]))
    zr = H + (D / 2) * th
    ov = 0.2
    b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cube(bm, (0, 0, H / 2), (W, D, H)))
    b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.prism(bm, [(-D / 2, H), (D / 2, H), (0, zr)], "x", -W / 2, W / 2))
    cs, sn = math.cos(math.radians(p["pitch"])), math.sin(math.radians(p["pitch"]))
    for s in (-1, 1):
        d = Vector((0, s * cs, -sn)); n = Vector((0, s * sn, cs))
        Ls = (D / 2 + ov) / cs
        R = Vector((0, 0, zr + 0.04))
        b.add(SLOT_ROOF, grey(0.9), lambda bm, d=d, n=n, Ls=Ls, R=R: geo.slab(bm, R + d * Ls / 2 - n * 0.04, (1, 0, 0), d, n, (W + 0.4, Ls, 0.08)))
    cx = (W / 2 + 0.3) if p["chimney"] == "ext" else (0.9 if p["door_x"] <= 0 else -0.9)
    b.add(SLOT_FIXED, STONE, lambda bm: geo.cube(bm, (cx, 0, (zr + 0.4) / 2), (0.4, 0.4, zr + 0.4)))
    b.add(SLOT_ACCENT, grey(0.9), lambda bm: geo.prism(bm, geo.arch_outline(0.45, 0.85, 3), "y", -D / 2 - 0.03, -D / 2 + 0.02),
          matrix=Matrix.Translation((p["door_x"], 0, 0)))
    b.finalize(ao_samples=12)
    return b


def main(only=None, render=True):
    from common.preview import render_views
    report = []
    for name, p in VARIANTS.items():
        if only and name not in only:
            continue
        reset_scene()
        b = build_near(name, p)
        b.finalize()
        tris = b.tri_count()
        print('STATS', name, sorted(b.stats.items()))
        path = archive_and_export(b, name)
        j, size = inspect_glb(path)
        names = [n["name"] for n in j["nodes"]]
        assert all(s in names for s in ("socket_door", "socket_chimney", "socket_sign")), names
        prim = j["meshes"][0]["primitives"][0]["attributes"]
        assert "COLOR_0" in prim and "_SLOT" in prim, prim
        if render:
            render_views(b, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "previews"), name, *p["preview"])
        reset_scene()
        fb = build_far(name, p)
        ftris = fb.tri_count()
        fpath = archive_and_export(fb, name + "-far")
        report.append((name, tris, ftris, size, os.path.getsize(fpath)))
    for r in report:
        print("ASSET %s near=%d far=%d near_bytes=%d far_bytes=%d" % r)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    main(only=argv or None)
