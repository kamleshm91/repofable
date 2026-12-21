"""Nature and props (M5): trees, bushes, flowers, rocks, lamp, well, bench, fence, stall, crates, fountain, signpost, haystack, windmill,
and four animals. Units follow the courier model (a person is 1.3 tall); the app scales every one by the same factor.
Foliage and wool use the wall slot (tinted per instance); everything else is fixed color."""
import json
import math
import os
import random
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import geo
from common.builder import Builder, ROOT, archive_and_export, inspect_glb, reset_scene
from common.palette import (GOLD, SLOT_ACCENT, SLOT_FIXED, SLOT_ROOF, SLOT_WALL, SOIL, STONE, STONE_DARK, WOOD, WOOD_DARK, WOOD_DEEP, FLOWERS, LEAF, SOOT, grey, rgb)

TRUNK = rgb("#8A5A3A")
RZ = lambda deg: Matrix.Rotation(math.radians(deg), 4, "Z")
SOCK = lambda b, name, loc: b.socket(name, loc)


def cyl(b, slot, col, p0, p1, r0, r1=None, seg=8, **kw):
    b.add(slot, col, lambda bm: geo.cylinder(bm, p0, p1, r0, r1, seg=seg), **kw)


def ball(b, slot, col, c, r, u=8, v=5, **kw):
    b.add(slot, col, lambda bm: geo.sphere(bm, c, r, u, v), smooth=True, **kw)


def box(b, slot, col, c, s, **kw):
    b.add(slot, col, lambda bm: geo.cube(bm, c, s), bevel=kw.pop("bevel", 0.015), seg=1, smooth=True, **kw)


# ---- trees ----------------------------------------------------------------------------
def oak(name, seed, blobs, trunk_h, spread):
    b = Builder(name, seed)
    rng = random.Random(seed)
    cyl(b, SLOT_FIXED, TRUNK, (0, 0, 0), (0, 0, trunk_h), 0.17, 0.1, 7)
    cyl(b, SLOT_FIXED, TRUNK, (0, 0, 0), (0, 0, 0.12), 0.26, 0.17, 7)
    for i in range(blobs):
        a = 2 * math.pi * i / max(1, blobs - 1) + rng.random()
        r = spread * (0.0 if i == 0 else 0.55 + 0.3 * rng.random())
        z = trunk_h + 0.45 + (0.55 if i == 0 else 0.1 + 0.4 * rng.random())
        s = 0.62 + 0.25 * rng.random()
        ball(b, SLOT_WALL, grey(0.8 + 0.2 * min(1, (z - trunk_h) / 1.0)), (math.cos(a) * r, math.sin(a) * r, z), (s, s, s * 0.85), 9, 6)
    SOCK(b, "socket_base", (0, 0, 0))
    return b


def pine(name, seed, tiers, h):
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, TRUNK, (0, 0, 0), (0, 0, 0.5), 0.12, 0.09, 6)
    step = (h - 0.4) / tiers
    for i in range(tiers):
        r = 0.78 * (1 - i / (tiers + 0.6))
        z0 = 0.35 + i * step * 0.82
        cyl(b, SLOT_WALL, grey(0.72 + 0.28 * i / tiers), (0, 0, z0), (0, 0, z0 + step * 1.35), r, 0.0, 9, smooth=True)
    return b


def bush(name, seed, n):
    b = Builder(name, seed)
    rng = random.Random(seed)
    for i in range(n):
        a = 2 * math.pi * i / n
        r = 0.0 if i == 0 else 0.3
        ball(b, SLOT_WALL, grey(0.82 + 0.15 * rng.random()), (math.cos(a) * r, math.sin(a) * r, 0.28 + 0.1 * (i == 0)), (0.36, 0.36, 0.3), 8, 5)
    return b


def flowers(name, seed):
    b = Builder(name, seed)
    rng = random.Random(seed)
    cyl(b, SLOT_FIXED, SOIL, (0, 0, 0), (0, 0, 0.07), 0.62, 0.58, 10)
    for i in range(14):
        a = rng.random() * 6.28
        r = 0.5 * math.sqrt(rng.random())
        x, y = math.cos(a) * r, math.sin(a) * r
        cyl(b, SLOT_FIXED, LEAF, (x, y, 0.06), (x, y, 0.22), 0.012, seg=4)
        ball(b, SLOT_FIXED, FLOWERS[i % 4], (x, y, 0.25), 0.065, 6, 4)
    return b


def rock(name, seed, n):
    b = Builder(name, seed)
    rng = random.Random(seed)
    for i in range(n):
        s = 0.34 - 0.07 * i
        ball(b, SLOT_FIXED, STONE if i % 2 == 0 else STONE_DARK, (0.3 * i * (1 if i % 2 else -1), 0.1 * i, s * 0.5), (s * (1 + 0.3 * rng.random()), s, s * 0.7), 7, 4, noise=0.05)
    return b


# ---- props ----------------------------------------------------------------------------
def lamp(name, seed):
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, grey(0.18), (0, 0, 0), (0, 0, 0.12), 0.12, 0.09, 8)
    cyl(b, SLOT_FIXED, grey(0.22), (0, 0, 0.1), (0, 0, 1.55), 0.035, 0.03, 6)
    box(b, SLOT_FIXED, GOLD, (0, 0, 1.7), (0.2, 0.2, 0.24))
    box(b, SLOT_FIXED, grey(0.2), (0, 0, 1.86), (0.27, 0.27, 0.05))
    cyl(b, SLOT_FIXED, grey(0.2), (0, 0, 1.88), (0, 0, 1.96), 0.14, 0.0, 4)
    SOCK(b, "socket_window_light", (0, 0, 1.7))
    return b


def well(name, seed):
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, STONE, (0, 0, 0), (0, 0, 0.5), 0.5, 0.5, 12, bevel=0.02)
    cyl(b, SLOT_FIXED, rgb("#4B8FB8"), (0, 0, 0.48), (0, 0, 0.52), 0.4, 0.4, 12)
    for s in (-1, 1):
        cyl(b, SLOT_FIXED, WOOD_DARK, (s * 0.46, 0, 0.45), (s * 0.46, 0, 1.3), 0.04, seg=5)
    cyl(b, SLOT_FIXED, WOOD, (-0.5, 0, 1.15), (0.5, 0, 1.15), 0.035, seg=5)
    b.add(SLOT_ROOF, grey(0.9), lambda bm: geo.prism(bm, [(-0.6, 1.3), (0.6, 1.3), (0, 1.75)], "x", -0.62, 0.62))
    return b


def bench(name, seed):
    b = Builder(name, seed)
    box(b, SLOT_FIXED, WOOD, (0, 0, 0.38), (1.0, 0.34, 0.06))
    box(b, SLOT_FIXED, WOOD, (0, 0.17, 0.6), (1.0, 0.05, 0.3))
    for sx in (-0.42, 0.42):
        box(b, SLOT_FIXED, grey(0.22), (sx, 0, 0.19), (0.06, 0.3, 0.38))
    return b


def fence(name, seed):
    b = Builder(name, seed)
    for x in (-0.5, 0.5):
        box(b, SLOT_FIXED, WOOD_DARK, (x, 0, 0.3), (0.07, 0.07, 0.6))
    for z in (0.22, 0.42):
        box(b, SLOT_FIXED, WOOD, (0, 0, z), (1.06, 0.04, 0.07))
    return b


def stall(name, seed):
    b = Builder(name, seed)
    for x in (-0.6, 0.6):
        for y in (-0.4, 0.4):
            cyl(b, SLOT_FIXED, WOOD_DARK, (x, y, 0), (x, y, 1.15), 0.04, seg=5)
    box(b, SLOT_FIXED, WOOD, (0, 0, 0.42), (1.3, 0.8, 0.06))
    box(b, SLOT_FIXED, WOOD_DARK, (0, -0.37, 0.21), (1.3, 0.04, 0.42))
    for i in range(6):  # striped awning, tilted forward
        x = -0.6 + 0.2 * i + 0.1
        box(b, SLOT_ACCENT if i % 2 == 0 else SLOT_FIXED, grey(1.0), (x, -0.05, 1.2 - 0.0), (0.2, 1.0, 0.04), bevel=0.0)
    for i, c in enumerate([rgb("#E0402C"), rgb("#FFC531"), rgb("#6AD07A")]):
        ball(b, SLOT_FIXED, c, (-0.35 + 0.35 * i, 0.0, 0.52), 0.1, 6, 4)
    return b


def crates(name, seed):
    b = Builder(name, seed)
    box(b, SLOT_FIXED, WOOD, (0, 0, 0.16), (0.34, 0.34, 0.32))
    box(b, SLOT_FIXED, WOOD, (0.36, 0.05, 0.13), (0.28, 0.28, 0.26))
    box(b, SLOT_FIXED, WOOD, (0.08, 0.02, 0.45), (0.26, 0.26, 0.26))
    cyl(b, SLOT_FIXED, WOOD_DARK, (-0.4, 0.1, 0), (-0.4, 0.1, 0.4), 0.17, 0.17, 10, smooth=True)
    cyl(b, SLOT_FIXED, grey(0.25), (-0.4, 0.1, 0.12), (-0.4, 0.1, 0.14), 0.175, seg=10)
    cyl(b, SLOT_FIXED, grey(0.25), (-0.4, 0.1, 0.27), (-0.4, 0.1, 0.29), 0.175, seg=10)
    return b


def fountain(name, seed):
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, STONE, (0, 0, 0), (0, 0, 0.35), 1.0, 0.95, 16, bevel=0.02)
    cyl(b, SLOT_FIXED, rgb("#6EC1E4"), (0, 0, 0.32), (0, 0, 0.37), 0.88, 0.88, 16)
    cyl(b, SLOT_FIXED, STONE_DARK, (0, 0, 0.3), (0, 0, 1.0), 0.14, 0.1, 10)
    cyl(b, SLOT_FIXED, STONE, (0, 0, 0.95), (0, 0, 1.05), 0.4, 0.4, 12)
    cyl(b, SLOT_FIXED, STONE_DARK, (0, 0, 1.0), (0, 0, 1.5), 0.07, 0.05, 8)
    ball(b, SLOT_FIXED, rgb("#BFE8F6"), (0, 0, 1.55), (0.12, 0.12, 0.18), 8, 5)
    return b


def signpost(name, seed):
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, WOOD_DARK, (0, 0, 0), (0, 0, 1.1), 0.045, seg=6)
    for i, y in enumerate((0.95, 0.72)):
        box(b, SLOT_ACCENT if i == 0 else SLOT_FIXED, grey(0.95) if i == 0 else WOOD, (0.22 * (1 if i == 0 else -1), -0.05, y), (0.5, 0.04, 0.16))
    return b


def haystack(name, seed):
    b = Builder(name, seed)
    ball(b, SLOT_FIXED, rgb("#E8C45A"), (0, 0, 0.35), (0.55, 0.55, 0.5), 10, 6)
    cyl(b, SLOT_FIXED, rgb("#D9B04A"), (0, 0, 0.0), (0, 0, 0.3), 0.55, 0.55, 10)
    return b


def windmill(name, seed):
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, STONE, (0, 0, 0), (0, 0, 0.3), 1.0, 0.95, 8)
    cyl(b, SLOT_WALL, grey(0.95), (0, 0, 0.3), (0, 0, 2.7), 0.9, 0.58, 8, bevel=0.02)
    cyl(b, SLOT_ROOF, grey(0.9), (0, 0, 2.7), (0, 0, 3.55), 0.72, 0.0, 8, smooth=True)
    cyl(b, SLOT_ROOF, grey(0.8), (0, 0, 2.68), (0, 0, 2.76), 0.74, 0.74, 8)
    box(b, SLOT_FIXED, WOOD_DARK, (0, -0.86, 0.75), (0.5, 0.06, 0.9))
    box(b, SLOT_FIXED, rgb("#A9D8EA"), (0, -0.66, 1.9), (0.3, 0.06, 0.34))
    cyl(b, SLOT_FIXED, WOOD_DARK, (0, -0.55, 2.35), (0, -0.85, 2.35), 0.09, seg=6)
    SOCK(b, "socket_hub", (0, -0.9, 2.35))
    SOCK(b, "socket_door", (0, -0.9, 0))
    return b


def windmill_blades(name, seed):
    b = Builder(name, seed)
    for k in range(4):
        m = RZ(0)
        ang = math.radians(90 * k + 20)
        M = Matrix.Rotation(ang, 4, "Y")  # blades turn in the XZ plane, facing -Y
        b.add(SLOT_FIXED, WOOD_DARK, lambda bm: geo.cube(bm, (0, 0, 0.95), (0.07, 0.05, 1.9)), matrix=M, bevel=0.01, seg=1)
        b.add(SLOT_FIXED, grey(0.95), lambda bm: geo.cube(bm, (0.17, -0.02, 1.15), (0.3, 0.02, 1.1)), matrix=M)
    ball(b, SLOT_FIXED, WOOD_DEEP, (0, 0, 0), 0.12, 8, 5)
    return b


def cart(name, seed):
    b = Builder(name, seed)
    box(b, SLOT_FIXED, WOOD, (0, 0, 0.42), (1.1, 0.6, 0.08))
    for s in (-1, 1):
        box(b, SLOT_FIXED, WOOD_DARK, (0, s * 0.3, 0.55), (1.1, 0.05, 0.28))
        cyl(b, SLOT_FIXED, WOOD_DEEP, (0, s * 0.36, 0.28), (0, s * 0.42, 0.28), 0.28, 0.28, 12)
    box(b, SLOT_FIXED, WOOD_DARK, (-0.55, 0, 0.55), (0.05, 0.6, 0.28))
    cyl(b, SLOT_FIXED, WOOD_DARK, (0.55, 0, 0.42), (1.2, 0, 0.5), 0.03, seg=5)
    return b


# ---- animals (head toward -Y) --------------------------------------------------------------
def legs(b, col, xs, ys, h, r=0.04):
    for x in xs:
        for y in ys:
            cyl(b, SLOT_FIXED, col, (x, y, 0), (x, y, h), r, r * 0.9, 6)


def sheep(name, seed):
    b = Builder(name, seed)
    legs(b, grey(0.12), (-0.11, 0.11), (-0.17, 0.17), 0.18)
    ball(b, SLOT_WALL, grey(1.0), (0, 0, 0.3), (0.2, 0.3, 0.2), 10, 6)
    ball(b, SLOT_WALL, grey(0.95), (0, 0.12, 0.38), (0.16, 0.18, 0.12), 8, 5)
    ball(b, SLOT_FIXED, grey(0.14), (0, -0.33, 0.33), (0.085, 0.1, 0.095), 8, 5)
    for s in (-1, 1):
        ball(b, SLOT_FIXED, grey(0.14), (s * 0.1, -0.31, 0.38), (0.05, 0.025, 0.03), 5, 3)
        ball(b, SLOT_FIXED, grey(1.0), (s * 0.03, -0.37, 0.36), 0.015, 4, 3)
    ball(b, SLOT_WALL, grey(1.0), (0, 0.3, 0.33), 0.06, 6, 4)
    return b


def dog(name, seed):
    b = Builder(name, seed)
    legs(b, rgb("#8A6A4A"), (-0.06, 0.06), (-0.14, 0.14), 0.17, 0.035)
    ball(b, SLOT_WALL, grey(0.9), (0, 0, 0.25), (0.11, 0.24, 0.11), 9, 6)
    ball(b, SLOT_WALL, grey(0.95), (0, -0.26, 0.37), (0.09, 0.1, 0.09), 8, 5)
    ball(b, SLOT_FIXED, rgb("#2B2018"), (0, -0.35, 0.35), (0.04, 0.04, 0.035), 6, 4)
    for s in (-1, 1):
        ball(b, SLOT_FIXED, rgb("#5C432B"), (s * 0.08, -0.26, 0.41), (0.03, 0.04, 0.07), 6, 4)
    cyl(b, SLOT_WALL, grey(0.85), (0, 0.22, 0.28), (0, 0.36, 0.42), 0.03, 0.02, 6)
    return b


def cat(name, seed):
    b = Builder(name, seed)
    legs(b, grey(0.2), (-0.045, 0.045), (-0.1, 0.1), 0.12, 0.03)
    ball(b, SLOT_WALL, grey(0.85), (0, 0, 0.18), (0.08, 0.17, 0.08), 9, 6)
    ball(b, SLOT_WALL, grey(0.9), (0, -0.18, 0.27), (0.075, 0.07, 0.07), 8, 5)
    for s in (-1, 1):
        cyl(b, SLOT_WALL, grey(0.85), (s * 0.05, -0.17, 0.3), (s * 0.06, -0.17, 0.38), 0.025, 0.0, 4)
        ball(b, SLOT_FIXED, rgb("#7BD65A"), (s * 0.03, -0.24, 0.28), 0.012, 4, 3)
    cyl(b, SLOT_WALL, grey(0.8), (0, 0.16, 0.18), (0, 0.3, 0.38), 0.022, 0.015, 6)
    return b


def chicken(name, seed):
    b = Builder(name, seed)
    legs(b, rgb("#F0A030"), (-0.03, 0.03), (0,), 0.1, 0.012)
    ball(b, SLOT_WALL, grey(1.0), (0, 0, 0.2), (0.1, 0.13, 0.1), 9, 6)
    ball(b, SLOT_WALL, grey(1.0), (0, -0.1, 0.32), (0.055, 0.055, 0.06), 7, 5)
    cyl(b, SLOT_FIXED, rgb("#F0A030"), (0, -0.15, 0.31), (0, -0.2, 0.3), 0.02, 0.0, 4)
    ball(b, SLOT_FIXED, rgb("#E0402C"), (0, -0.1, 0.38), (0.015, 0.03, 0.03), 5, 3)
    b.add(SLOT_WALL, grey(0.9), lambda bm: geo.prism(bm, [(0.05, 0.2), (0.17, 0.3), (0.12, 0.2)], "x", -0.03, 0.03))
    return b


def villager(name, seed, hat="cap"):
    """A townsperson about 1.3 units tall, like the courier. Shirt takes the wall tint, hat or hood the roof tint, trousers the accent tint."""
    b = Builder(name, seed)
    skin, shoe, hair = rgb("#F0C9A0"), rgb("#4A3322"), rgb("#4B3524")
    for s in (-1, 1):
        cyl(b, SLOT_ACCENT, grey(0.85), (s * 0.07, 0, 0.08), (s * 0.07, 0, 0.55), 0.065, 0.06, 8)
        ball(b, SLOT_FIXED, shoe, (s * 0.07, -0.03, 0.05), (0.075, 0.11, 0.06), 7, 4)
    ball(b, SLOT_WALL, grey(1.0), (0, 0, 0.8), (0.19, 0.13, 0.27), 10, 6)
    cyl(b, SLOT_FIXED, rgb("#5A3B22"), (0, 0, 0.62), (0, 0, 0.67), 0.2, 0.2, 10)
    for s in (-1, 1):
        cyl(b, SLOT_WALL, grey(0.95), (s * 0.2, 0, 0.98), (s * 0.27, -0.04, 0.68), 0.055, 0.05, 6)
        ball(b, SLOT_FIXED, skin, (s * 0.27, -0.045, 0.64), 0.05, 6, 4)
    cyl(b, SLOT_FIXED, skin, (0, 0, 1.0), (0, 0, 1.08), 0.05, 0.05, 6)
    ball(b, SLOT_FIXED, skin, (0, 0, 1.2), (0.15, 0.14, 0.15), 10, 7)
    for s in (-1, 1):
        ball(b, SLOT_FIXED, rgb("#1D1612"), (s * 0.055, -0.125, 1.22), (0.022, 0.014, 0.03), 5, 3)
        ball(b, SLOT_FIXED, rgb("#F0A59A"), (s * 0.095, -0.115, 1.16), 0.025, 5, 3)
    ball(b, SLOT_FIXED, rgb("#E8B58A"), (0, -0.145, 1.17), 0.022, 5, 3)
    if hat == "cap":
        ball(b, SLOT_ROOF, grey(1.0), (0, 0.01, 1.3), (0.16, 0.16, 0.1), 9, 5)
        cyl(b, SLOT_ROOF, grey(0.9), (0, -0.1, 1.27), (0, -0.2, 1.26), 0.09, 0.08, 8)
    elif hat == "wide":
        cyl(b, SLOT_ROOF, grey(0.95), (0, 0, 1.3), (0, 0, 1.33), 0.27, 0.27, 12)
        cyl(b, SLOT_ROOF, grey(1.0), (0, 0, 1.32), (0, 0, 1.48), 0.14, 0.1, 10)
    elif hat == "bun":
        ball(b, SLOT_FIXED, hair, (0, 0.02, 1.27), (0.16, 0.16, 0.1), 9, 5)
        ball(b, SLOT_FIXED, hair, (0, 0.1, 1.36), 0.07, 6, 4)
        cyl(b, SLOT_ACCENT, grey(1.0), (0, 0, 0.96), (0, 0, 1.0), 0.13, 0.13, 8)
    else:  # hood
        ball(b, SLOT_ROOF, grey(1.0), (0, 0.05, 1.22), (0.18, 0.18, 0.18), 10, 6)
        cyl(b, SLOT_ROOF, grey(0.95), (0, 0, 0.95), (0, 0, 1.03), 0.16, 0.17, 10)
    return b


def district_sign(name, seed):
    """A welcome board between two posts, with a little roof. The folder name is laid on its front face (the +Z side in the app) at runtime."""
    b = Builder(name, seed)
    for x in (-0.78, 0.78):
        cyl(b, SLOT_FIXED, WOOD_DARK, (x, 0, 0), (x, 0, 1.45), 0.06, 0.055, 6)
        ball(b, SLOT_FIXED, WOOD_DEEP, (x, 0, 1.47), 0.075, 6, 4)
    box(b, SLOT_FIXED, WOOD, (0, -0.02, 0.98), (1.7, 0.09, 0.56), bevel=0.02)
    box(b, SLOT_ACCENT, grey(0.95), (0, -0.02, 1.3), (1.84, 0.13, 0.07), bevel=0.015)
    box(b, SLOT_ACCENT, grey(0.95), (0, -0.02, 0.66), (1.84, 0.13, 0.07), bevel=0.015)
    for x in (-0.78, 0.78):
        box(b, SLOT_FIXED, WOOD_DARK, (x, -0.06, 0.98), (0.12, 0.12, 0.7), bevel=0.01)
    return b


ASSETS = {}
for i, (bl, th, sp) in enumerate([(5, 0.7, 0.45), (7, 0.9, 0.55), (4, 0.55, 0.4)]):
    v = "abc"[i]
    ASSETS[f"tree-oak-{v}"] = (lambda n, s, bl=bl, th=th, sp=sp: oak(n, s, bl, th, sp), 300 + i)
ASSETS["tree-pine-a"] = (lambda n, s: pine(n, s, 4, 2.6), 320)
ASSETS["tree-pine-b"] = (lambda n, s: pine(n, s, 5, 3.4), 321)
ASSETS["bush-a"] = (lambda n, s: bush(n, s, 4), 330)
ASSETS["bush-b"] = (lambda n, s: bush(n, s, 6), 331)
ASSETS["flowers-a"] = (flowers, 340)
ASSETS["rock-a"] = (lambda n, s: rock(n, s, 1), 350)
ASSETS["rock-b"] = (lambda n, s: rock(n, s, 3), 351)
for nm, fn, sd in [("lamp", lamp, 360), ("well", well, 361), ("bench", bench, 362), ("fence", fence, 363), ("stall", stall, 364), ("crates", crates, 365),
                   ("fountain", fountain, 366), ("signpost", signpost, 367), ("haystack", haystack, 368), ("windmill", windmill, 369),
                   ("windmill-blades", windmill_blades, 370), ("cart", cart, 371), ("district-sign", district_sign, 394), ("villager-a", lambda n, s: villager(n, s, "cap"), 390), ("villager-b", lambda n, s: villager(n, s, "wide"), 391), ("villager-c", lambda n, s: villager(n, s, "bun"), 392), ("villager-d", lambda n, s: villager(n, s, "hood"), 393), ("sheep", sheep, 380), ("dog", dog, 381), ("cat", cat, 382), ("chicken", chicken, 383)]:
    ASSETS[nm] = (fn, sd)
PREVIEW = dict(wall="#5FB04A", roof="#C9553B", accent="#E0402C")


def main(only=None, render=True):
    from common.preview import render_views
    for name, (fn, seed) in ASSETS.items():
        if only and name not in only:
            continue
        reset_scene()
        b = fn(name, seed)
        b.finalize(ao_samples=12)
        me = b.mesh.data
        xs = [v.co.x for v in me.vertices]
        ys = [v.co.y for v in me.vertices]
        zs = [v.co.z for v in me.vertices]
        path = archive_and_export(b, name)
        j, size = inspect_glb(path)
        info = dict(name=name, tris=b.tri_count(), w=max(xs) - min(xs), d=max(ys) - min(ys), h=max(zs), bytes=size)
        if render:
            render_views(b, os.path.join(ROOT, "previews"), name, PREVIEW["wall"], PREVIEW["roof"], PREVIEW["accent"], only=["front34", "side"])
        print("ASSET " + json.dumps(info))


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    main(only=argv or None)
