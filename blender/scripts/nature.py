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
IRON = rgb("#2E3B34")
IRON_HI = rgb("#4A5A50")


def lamp(name, seed):
    """An old-town lamp post (D-113): a stepped base, a fluted post with collars, a ladder bar, and a four-paned lantern with a cap.
    Same footprint (0.28) and height (1.96) as before, the light still at 1.7."""
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, IRON, (0, 0, 0), (0, 0, 0.05), 0.135, 0.125, 10)
    cyl(b, SLOT_FIXED, IRON, (0, 0, 0.05), (0, 0, 0.2), 0.1, 0.07, 10)
    cyl(b, SLOT_FIXED, IRON_HI, (0, 0, 0.2), (0, 0, 0.24), 0.075, 0.075, 10)
    cyl(b, SLOT_FIXED, IRON, (0, 0, 0.24), (0, 0, 1.46), 0.04, 0.032, 8)
    for z in (0.62, 1.1):
        cyl(b, SLOT_FIXED, IRON_HI, (0, 0, z), (0, 0, z + 0.03), 0.052, 0.052, 10)
    # Ladder bar, and the cup the lantern sits in.
    cyl(b, SLOT_FIXED, IRON, (-0.13, 0, 1.4), (0.13, 0, 1.4), 0.014, seg=6)
    for x in (-0.13, 0.13):
        ball(b, SLOT_FIXED, IRON_HI, (x, 0, 1.4), 0.022, 6, 4)
    cyl(b, SLOT_FIXED, IRON, (0, 0, 1.46), (0, 0, 1.56), 0.05, 0.1, 8)
    # The lantern: glowing glass inside, four corner posts and top and bottom frames.
    box(b, SLOT_FIXED, GOLD, (0, 0, 1.7), (0.17, 0.17, 0.24))
    for x in (-0.095, 0.095):
        for y in (-0.095, 0.095):
            box(b, SLOT_FIXED, IRON, (x, y, 1.7), (0.025, 0.025, 0.28), bevel=0.004)
    box(b, SLOT_FIXED, IRON, (0, 0, 1.57), (0.22, 0.22, 0.03), bevel=0.006)
    box(b, SLOT_FIXED, IRON, (0, 0, 1.84), (0.25, 0.25, 0.035), bevel=0.008)
    cyl(b, SLOT_FIXED, IRON, (0, 0, 1.855), (0, 0, 1.92), 0.135, 0.03, 4)
    ball(b, SLOT_FIXED, IRON_HI, (0, 0, 1.935), 0.025, 6, 4)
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
    """A park bench (D-113): cast-iron ends with splayed legs and scrolled armrests, a seat of three slats and a tilted back of three.
    The same size as before (1.0 by 0.37, 0.75 tall) with the seat top at 0.41, so sitting on it still lines up. Front is -Y (app +Z)."""
    b = Builder(name, seed)
    tilt_back = Matrix.Rotation(math.radians(-12), 4, "X")
    for sx in (-0.45, 0.45):
        # Front leg, splayed forward; back leg rising into the back support; the rail joining them under the seat.
        b.add(SLOT_FIXED, IRON, lambda bm, sx=sx: geo.cube(bm, (0, 0, 0), (0.045, 0.05, 0.4)), matrix=Matrix.Translation((sx, -0.12, 0.19)) @ Matrix.Rotation(math.radians(8), 4, "X"), bevel=0.008, seg=1, smooth=True)
        b.add(SLOT_FIXED, IRON, lambda bm, sx=sx: geo.cube(bm, (0, 0, 0), (0.045, 0.05, 0.74)), matrix=Matrix.Translation((sx, 0.11, 0.37)) @ Matrix.Rotation(math.radians(-10), 4, "X"), bevel=0.008, seg=1, smooth=True)
        box(b, SLOT_FIXED, IRON, (sx, 0, 0.35), (0.04, 0.3, 0.04), bevel=0.006)
        # Armrest with a round end, on a curved support.
        box(b, SLOT_FIXED, IRON, (sx, -0.02, 0.57), (0.05, 0.3, 0.035), bevel=0.01)
        ball(b, SLOT_FIXED, IRON_HI, (sx, -0.17, 0.57), 0.03, 8, 5)
        cyl(b, SLOT_FIXED, IRON, (sx, -0.14, 0.36), (sx, -0.15, 0.56), 0.016, seg=6)
        # Feet.
        for y in (-0.15, 0.15):
            box(b, SLOT_FIXED, IRON_HI, (sx, y, 0.012), (0.07, 0.06, 0.024), bevel=0.006)
    for y in (-0.11, 0.0, 0.11):
        box(b, SLOT_FIXED, WOOD, (0, y, 0.39), (1.0, 0.095, 0.04), bevel=0.012)
    for z in (0.5, 0.6, 0.7):
        b.add(SLOT_FIXED, WOOD, lambda bm, z=z: geo.cube(bm, (0, 0, 0), (1.0, 0.03, 0.075)), matrix=Matrix.Translation((0, 0.13 + (z - 0.5) * 0.2, z)) @ tilt_back, bevel=0.012, seg=1, smooth=True)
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


# The walk shader trots an animal by swinging its fixed-colour parts below z 0.2 from the hip at 0.2 (glbKit "quad"): legs, hooves and
# paws are fixed colour and stay under 0.2; coat (SLOT_WALL, the instance's tint) may reach lower without swinging. Nothing else that is
# fixed colour goes under 0.2. Fixed colours avoid pale blue and gold, which the shader lights up at night as glass and lanterns (D-114).
def eyes(b, xs, y, z, r, pupil=grey(0.08), white=grey(1.0)):
    for x in xs:
        ball(b, SLOT_FIXED, white, (x, y, z), r, 6, 4)
        ball(b, SLOT_FIXED, pupil, (x * 1.08, y - r * 0.55, z + r * 0.1), r * 0.62, 6, 4)


def hoofed_legs(b, xs, ys, top, r, leg, hoof):
    for x in xs:
        for y in ys:
            cyl(b, SLOT_FIXED, leg, (x, y, 0.035), (x, y, top), r * 0.85, r, 8)
            cyl(b, SLOT_FIXED, hoof, (x, y, 0.0), (x, y, 0.04), r * 1.15, r * 0.95, 8)


def sheep(name, seed):
    """A fluffy sheep (D-114): a fleece of wool puffs round a round body, puffs on the legs, a dark face with a woolly topknot, ears, eyes and a tail."""
    b = Builder(name, seed)
    rnd = random.Random(seed)
    hoofed_legs(b, (-0.1, 0.1), (-0.15, 0.15), 0.19, 0.028, grey(0.16), grey(0.07))
    ball(b, SLOT_WALL, grey(0.95), (0, 0.02, 0.32), (0.17, 0.26, 0.16), 10, 6)
    # Wool: puffs set over the top and sides of the body, each a little different.
    for k in range(18):
        a = (k / 18) * math.tau + rnd.uniform(-0.15, 0.15)
        up = rnd.uniform(0.15, 1.0)
        x = math.cos(a) * 0.15 * (1.1 - up * 0.5)
        y = 0.02 + math.sin(a) * 0.22
        z = 0.3 + up * 0.13
        ball(b, SLOT_WALL, grey(rnd.uniform(0.93, 1.0)), (x, y, z), rnd.uniform(0.065, 0.085), 7, 5)
    for x in (-0.1, 0.1):
        for y in (-0.15, 0.15):
            ball(b, SLOT_WALL, grey(0.97), (x, y, 0.22), 0.055, 6, 4)
    ball(b, SLOT_WALL, grey(1.0), (0, 0.29, 0.34), 0.055, 6, 4)
    # Face: long and dark, with a paler muzzle, ears out to the sides, and a woolly cap.
    ball(b, SLOT_FIXED, grey(0.16), (0, -0.3, 0.36), (0.07, 0.1, 0.08), 8, 5)
    ball(b, SLOT_FIXED, grey(0.24), (0, -0.37, 0.33), (0.05, 0.05, 0.048), 7, 5)
    for x in (-0.018, 0.018):
        ball(b, SLOT_FIXED, grey(0.05), (x, -0.415, 0.34), 0.009, 4, 3)
    ball(b, SLOT_WALL, grey(1.0), (0, -0.28, 0.43), (0.065, 0.06, 0.04), 7, 4)
    for s in (-1, 1):
        ball(b, SLOT_FIXED, grey(0.16), (s * 0.1, -0.27, 0.38), (0.055, 0.022, 0.025), 6, 3)
        ball(b, SLOT_FIXED, rgb("#C9807A"), (s * 0.1, -0.28, 0.381), (0.035, 0.012, 0.012), 5, 3)
    eyes(b, (-0.052, 0.052), -0.35, 0.385, 0.018)
    return b


def cow(name, seed):
    """A cow (D-114), at sheep size (the herd scales it up): a deep barrel with chest and hips, cream patches, white stockings and dark
    hooves, an udder, a neck with a bell on a collar, a broad head with a pink muzzle, ears out to the sides, short horns and a tufted tail."""
    b = Builder(name, seed)
    cream, leather, pink = rgb("#F4EFE6"), rgb("#4A2E1E"), rgb("#E9AFA0")
    hoofed_legs(b, (-0.095, 0.095), (-0.2, 0.2), 0.2, 0.032, cream, grey(0.1))
    # Thighs in the coat, from under the body down to the stockings.
    for x in (-0.095, 0.095):
        for y in (-0.2, 0.2):
            cyl(b, SLOT_WALL, grey(0.9), (x, y, 0.18), (x, y * 1.02, 0.32), 0.036, 0.05, 8)
    ball(b, SLOT_WALL, grey(0.9), (0, 0.02, 0.37), (0.16, 0.29, 0.14), 12, 7)
    ball(b, SLOT_WALL, grey(0.9), (0, -0.2, 0.38), (0.15, 0.13, 0.14), 10, 6)
    ball(b, SLOT_WALL, grey(0.9), (0, 0.22, 0.39), (0.15, 0.12, 0.13), 10, 6)
    for x in (-0.09, 0.09):
        ball(b, SLOT_WALL, grey(0.92), (x, 0.27, 0.48), 0.04, 6, 4)
    # Patches, set just proud of the hide.
    for (x, y, z, sx, sy, sz) in ((0.155, -0.06, 0.41, 0.02, 0.1, 0.07), (-0.15, 0.13, 0.36, 0.02, 0.09, 0.06), (0.14, 0.2, 0.34, 0.02, 0.06, 0.05),
                                  (-0.14, -0.17, 0.43, 0.02, 0.06, 0.05), (0.05, 0.08, 0.505, 0.07, 0.09, 0.012)):
        ball(b, SLOT_FIXED, cream, (x, y, z), (sx, sy, sz), 8, 5)
    # Udder, kept above the trot line.
    ball(b, SLOT_FIXED, pink, (0, 0.15, 0.255), (0.06, 0.06, 0.045), 8, 5)
    for x in (-0.025, 0.025):
        for y in (0.13, 0.17):
            cyl(b, SLOT_FIXED, pink, (x, y, 0.235), (x, y, 0.21), 0.008, 0.006, 5)
    # Neck, collar and bell.
    ball(b, SLOT_WALL, grey(0.9), (0, -0.31, 0.43), (0.1, 0.12, 0.12), 9, 6)
    ball(b, SLOT_WALL, grey(0.9), (0, -0.3, 0.33), (0.07, 0.07, 0.05), 7, 4)
    cyl(b, SLOT_FIXED, leather, (0, -0.33, 0.38), (0, -0.36, 0.38), 0.105, 0.105, 12)
    cyl(b, SLOT_FIXED, rgb("#8C7A4A"), (0, -0.37, 0.29), (0, -0.375, 0.25), 0.02, 0.035, 8)
    ball(b, SLOT_FIXED, grey(0.12), (0, -0.375, 0.245), 0.01, 4, 3)
    # Head: broad brow, the face narrowing to a big pink muzzle with nostrils.
    ball(b, SLOT_WALL, grey(0.9), (0, -0.42, 0.47), (0.085, 0.1, 0.09), 9, 6)
    ball(b, SLOT_FIXED, cream, (0, -0.47, 0.49), (0.04, 0.05, 0.06), 7, 4)
    ball(b, SLOT_FIXED, pink, (0, -0.52, 0.42), (0.072, 0.055, 0.058), 9, 6)
    for x in (-0.03, 0.03):
        ball(b, SLOT_FIXED, rgb("#6A3A34"), (x, -0.57, 0.43), (0.013, 0.008, 0.016), 5, 3)
    cyl(b, SLOT_FIXED, rgb("#6A3A34"), (-0.03, -0.572, 0.4), (0.03, -0.572, 0.4), 0.004, seg=4)
    eyes(b, (-0.075, 0.075), -0.46, 0.5, 0.02)
    for s in (-1, 1):
        ball(b, SLOT_WALL, grey(0.9), (s * 0.13, -0.4, 0.5), (0.06, 0.025, 0.032), 7, 4)
        ball(b, SLOT_FIXED, pink, (s * 0.135, -0.408, 0.5), (0.04, 0.012, 0.018), 6, 3)
        cyl(b, SLOT_FIXED, rgb("#EFE3C8"), (s * 0.055, -0.41, 0.54), (s * 0.1, -0.41, 0.585), 0.018, 0.009, 6)
        ball(b, SLOT_FIXED, grey(0.25), (s * 0.102, -0.41, 0.588), 0.009, 4, 3)
    ball(b, SLOT_WALL, grey(0.85), (0, -0.4, 0.56), (0.045, 0.04, 0.03), 6, 4)
    # Tail: a thin rope down the back with a dark tuft at the end.
    cyl(b, SLOT_WALL, grey(0.9), (0, 0.33, 0.47), (0, 0.38, 0.27), 0.014, 0.01, 6)
    ball(b, SLOT_FIXED, grey(0.14), (0, 0.385, 0.245), (0.025, 0.025, 0.045), 6, 4)
    return b


def dog(name, seed):
    """A dog (D-114): a deep chest and a tucked waist, legs with white socks, a cream blaze, a head with a tan muzzle, a black nose and a
    pink tongue, floppy ears, a red collar with a tag, and a tail curling up."""
    b = Builder(name, seed)
    brown, tan = rgb("#8A6A4A"), rgb("#D8B48C")
    for x in (-0.055, 0.055):
        for y in (-0.14, 0.14):
            cyl(b, SLOT_FIXED, brown, (x, y, 0.03), (x, y, 0.19), 0.028, 0.032, 8)
            ball(b, SLOT_FIXED, grey(0.95), (x, y - 0.012, 0.022), (0.034, 0.044, 0.024), 6, 4)
    ball(b, SLOT_WALL, grey(0.9), (0, 0.0, 0.26), (0.095, 0.2, 0.09), 9, 6)
    ball(b, SLOT_WALL, grey(0.9), (0, -0.13, 0.28), (0.098, 0.1, 0.1), 9, 6)
    ball(b, SLOT_WALL, grey(0.9), (0, 0.13, 0.26), (0.09, 0.09, 0.09), 9, 6)
    ball(b, SLOT_FIXED, rgb("#F1E4CF"), (0, -0.2, 0.25), (0.055, 0.04, 0.07), 7, 4)
    cyl(b, SLOT_WALL, grey(0.9), (0, -0.17, 0.3), (0, -0.24, 0.37), 0.065, 0.058, 8)
    cyl(b, SLOT_FIXED, rgb("#C8352C"), (0, -0.205, 0.335), (0, -0.225, 0.355), 0.068, 0.068, 10)
    ball(b, SLOT_FIXED, grey(0.8), (0, -0.25, 0.315), 0.014, 5, 3)
    ball(b, SLOT_WALL, grey(0.95), (0, -0.27, 0.4), (0.082, 0.085, 0.08), 9, 6)
    ball(b, SLOT_FIXED, tan, (0, -0.34, 0.375), (0.05, 0.06, 0.04), 7, 5)
    ball(b, SLOT_FIXED, rgb("#1E1612"), (0, -0.4, 0.385), (0.022, 0.016, 0.017), 6, 4)
    box(b, SLOT_FIXED, rgb("#E77A86"), (0.012, -0.37, 0.338), (0.024, 0.035, 0.008), bevel=0.004)
    eyes(b, (-0.042, 0.042), -0.325, 0.425, 0.016)
    for s in (-1, 1):
        ball(b, SLOT_FIXED, rgb("#5C432B"), (s * 0.08, -0.255, 0.4), (0.026, 0.045, 0.07), 6, 4)
    cyl(b, SLOT_WALL, grey(0.9), (0, 0.19, 0.29), (0, 0.27, 0.36), 0.026, 0.022, 6)
    cyl(b, SLOT_WALL, grey(0.9), (0, 0.27, 0.36), (0, 0.26, 0.44), 0.022, 0.016, 6)
    ball(b, SLOT_FIXED, rgb("#F1E4CF"), (0, 0.26, 0.45), 0.02, 5, 3)
    return b


def cat(name, seed):
    """A cat (D-114): a long body over slim legs with white paws, a white bib and muzzle, round cheeks, pointed ears pink inside,
    green eyes with slit pupils, a pink nose, whiskers, and a tail that rises and curls over at the tip."""
    b = Builder(name, seed)
    for x in (-0.04, 0.04):
        for y in (-0.095, 0.095):
            cyl(b, SLOT_FIXED, grey(0.2), (x, y, 0.02), (x, y, 0.125), 0.02, 0.024, 6)
            ball(b, SLOT_FIXED, grey(0.95), (x, y - 0.008, 0.016), (0.024, 0.03, 0.016), 6, 4)
    ball(b, SLOT_WALL, grey(0.85), (0, 0.0, 0.18), (0.072, 0.15, 0.07), 9, 6)
    ball(b, SLOT_WALL, grey(0.85), (0, 0.09, 0.175), (0.072, 0.07, 0.07), 8, 5)
    ball(b, SLOT_WALL, grey(0.85), (0, -0.09, 0.19), (0.066, 0.07, 0.072), 8, 5)
    ball(b, SLOT_FIXED, grey(0.96), (0, -0.145, 0.18), (0.045, 0.03, 0.055), 7, 4)
    ball(b, SLOT_WALL, grey(0.9), (0, -0.18, 0.27), (0.072, 0.066, 0.064), 9, 6)
    for s in (-1, 1):
        ball(b, SLOT_WALL, grey(0.9), (s * 0.035, -0.215, 0.25), 0.036, 6, 4)
        cyl(b, SLOT_WALL, grey(0.85), (s * 0.045, -0.17, 0.31), (s * 0.06, -0.17, 0.365), 0.028, 0.0, 4)
        cyl(b, SLOT_FIXED, rgb("#E9A3A8"), (s * 0.045, -0.182, 0.315), (s * 0.057, -0.182, 0.362), 0.016, 0.0, 4)
        ball(b, SLOT_FIXED, rgb("#7BD65A"), (s * 0.032, -0.235, 0.283), (0.016, 0.01, 0.014), 6, 4)
        ball(b, SLOT_FIXED, grey(0.05), (s * 0.032, -0.243, 0.283), (0.004, 0.004, 0.012), 4, 3)
        for dz in (-0.006, 0.006):
            cyl(b, SLOT_FIXED, grey(0.97), (s * 0.03, -0.255, 0.252 + dz), (s * 0.095, -0.262, 0.256 + dz * 2.2), 0.0025, seg=3)
    ball(b, SLOT_FIXED, grey(0.96), (0, -0.237, 0.252), (0.036, 0.022, 0.024), 6, 4)
    ball(b, SLOT_FIXED, rgb("#E07A86"), (0, -0.252, 0.268), (0.011, 0.006, 0.008), 4, 3)
    cyl(b, SLOT_WALL, grey(0.8), (0, 0.15, 0.18), (0, 0.24, 0.29), 0.02, 0.017, 6)
    cyl(b, SLOT_WALL, grey(0.8), (0, 0.24, 0.29), (0, 0.24, 0.35), 0.017, 0.014, 6)
    cyl(b, SLOT_WALL, grey(0.8), (0, 0.24, 0.35), (0, 0.21, 0.375), 0.014, 0.011, 6)
    return b


def chicken(name, seed):
    """A hen (D-114): a plump body and breast, folded wings, a fan of tail feathers, a red comb of three lobes and a wattle, an orange
    beak, round eyes, and orange legs with three toes."""
    b = Builder(name, seed)
    orange = rgb("#F0A030")
    for x in (-0.03, 0.03):
        cyl(b, SLOT_FIXED, orange, (x, 0, 0.015), (x, 0.005, 0.13), 0.011, 0.014, 5)
        for a in (-0.5, 0.0, 0.5):
            box(b, SLOT_FIXED, orange, (x + math.sin(a) * 0.022, -math.cos(a) * 0.022, 0.006), (0.009, 0.05, 0.01), matrix=None)
        box(b, SLOT_FIXED, orange, (x, 0.018, 0.006), (0.008, 0.03, 0.01))
    ball(b, SLOT_WALL, grey(1.0), (0, 0.01, 0.2), (0.095, 0.12, 0.09), 9, 6)
    ball(b, SLOT_WALL, grey(1.0), (0, -0.065, 0.22), (0.08, 0.07, 0.08), 8, 5)
    for s in (-1, 1):
        ball(b, SLOT_WALL, grey(0.86), (s * 0.085, 0.02, 0.225), (0.025, 0.085, 0.055), 7, 4)
    for k, a in enumerate((-0.35, 0.0, 0.35)):
        b.add(SLOT_WALL, grey(0.9 - k * 0.03), lambda bm, a=a: geo.prism(bm, [(0.05, 0.22), (0.19, 0.36), (0.13, 0.2)], "x", -0.012, 0.012),
              matrix=Matrix.Rotation(a * 0.5, 4, "Z"))
    ball(b, SLOT_WALL, grey(1.0), (0, -0.1, 0.32), (0.052, 0.054, 0.058), 8, 5)
    cyl(b, SLOT_FIXED, orange, (0, -0.15, 0.315), (0, -0.2, 0.305), 0.018, 0.0, 5)
    for k, (y, z) in enumerate(((-0.13, 0.372), (-0.1, 0.385), (-0.07, 0.375))):
        ball(b, SLOT_FIXED, rgb("#E0402C"), (0, y, z), (0.012, 0.018, 0.022 - k * 0.002), 5, 3)
    ball(b, SLOT_FIXED, rgb("#E0402C"), (0, -0.145, 0.28), (0.011, 0.011, 0.022), 5, 3)
    eyes(b, (-0.04, 0.04), -0.125, 0.335, 0.011)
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
    """A neighbourhood's welcome board (D-113): squared posts on stone footings with capped tops, the board between painted rails,
    corner brackets, an arched crest, and a window box of flowers at its foot. The folder name is laid on the board's front face (+Z in
    the app) at runtime, so the board keeps its place and size (1.7 by 0.56 at 0.98); the whole stays 1.84 wide and 1.55 tall."""
    b = Builder(name, seed)
    for x in (-0.78, 0.78):
        box(b, SLOT_FIXED, STONE, (x, 0, 0.07), (0.2, 0.18, 0.14), bevel=0.02)
        box(b, SLOT_FIXED, WOOD_DARK, (x, 0, 0.78), (0.1, 0.1, 1.3), bevel=0.012)
        box(b, SLOT_FIXED, WOOD_DEEP, (x, 0, 1.44), (0.14, 0.14, 0.04), bevel=0.01)
        cyl(b, SLOT_FIXED, WOOD_DEEP, (x, 0, 1.46), (x, 0, 1.52), 0.09, 0.0, 4)
        ball(b, SLOT_ACCENT, grey(0.95), (x, 0, 1.53), 0.03, 6, 4)
        # Brackets in the board's corners.
        for z, a in ((0.74, 45), (1.22, -45)):
            b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: geo.cube(bm, (0, 0, 0), (0.16, 0.05, 0.04)), matrix=Matrix.Translation((x - math.copysign(0.1, x), -0.05, z)) @ Matrix.Rotation(math.radians(a * math.copysign(1, x)), 4, "Y"), bevel=0.008, seg=1, smooth=True)
    box(b, SLOT_FIXED, WOOD, (0, -0.02, 0.98), (1.7, 0.09, 0.56), bevel=0.02)
    box(b, SLOT_ACCENT, grey(0.95), (0, -0.02, 1.3), (1.84, 0.13, 0.07), bevel=0.015)
    box(b, SLOT_ACCENT, grey(0.95), (0, -0.02, 0.66), (1.84, 0.13, 0.07), bevel=0.015)
    # The crest: an arch of the accent colour above the top rail.
    b.add(SLOT_ACCENT, grey(0.95), lambda bm: geo.prism(bm, [(-0.42, 1.335), (0.42, 1.335), (0.3, 1.41), (0.0, 1.45), (-0.3, 1.41)], "y", -0.065, 0.025))
    # A window box of flowers at the foot of the board.
    box(b, SLOT_FIXED, WOOD_DARK, (0, -0.02, 0.27), (1.1, 0.16, 0.14), bevel=0.015)
    box(b, SLOT_FIXED, SOIL, (0, -0.02, 0.345), (1.04, 0.12, 0.02), bevel=0.004)
    rnd = random.Random(seed)
    for i in range(9):
        x = -0.46 + i * 0.115
        ball(b, SLOT_FIXED, LEAF, (x, -0.02 + rnd.uniform(-0.03, 0.03), 0.38), 0.05, 6, 4)
        ball(b, SLOT_FIXED, FLOWERS[i % len(FLOWERS)], (x + rnd.uniform(-0.02, 0.02), -0.04, 0.43 + rnd.uniform(0, 0.03)), 0.032, 6, 4)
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
                   ("windmill-blades", windmill_blades, 370), ("cart", cart, 371), ("district-sign", district_sign, 394), ("villager-a", lambda n, s: villager(n, s, "cap"), 390), ("villager-b", lambda n, s: villager(n, s, "wide"), 391), ("villager-c", lambda n, s: villager(n, s, "bun"), 392), ("villager-d", lambda n, s: villager(n, s, "hood"), 393), ("sheep", sheep, 380), ("cow", cow, 384), ("dog", dog, 381), ("cat", cat, 382), ("chicken", chicken, 383)]:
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
