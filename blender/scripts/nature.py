"""Nature and props (M5): trees, bushes, flowers, rocks, lamp, well, bench, fence, stall, crates, fountain, signpost, haystack, windmill,
and four animals. Units follow the courier model (a person is 1.3 tall); the app scales every one by the same factor.
Foliage and wool use the wall slot (tinted per instance); everything else is fixed color."""
import json

import bmesh
import math
import os
import random
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import geo
from common.builder import Builder, ROOT, archive_and_export, inspect_glb, reset_scene
from common.palette import (GOLD, SLOT_ACCENT, SLOT_FIXED, SLOT_ROOF, SLOT_WALL, SOIL, STONE, STONE_DARK, WOOD, WOOD_DARK, WOOD_DEEP, FLOWERS, LEAF, LEAF_LIGHT, SOOT, grey, rgb)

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


# ---- fruit trees (D-118) -------------------------------------------------------------------
# The fruit itself is not in the model: the app hangs it (one instanced mesh per kind) so each fruit can be picked and grow back. So the
# canopy's lower half is one plain ellipsoid the app knows: centre FRUIT_C, half-widths FRUIT_A across and FRUIT_V up (keep these in
# step with FRUIT_CANOPY in src/world/fruit.ts). The crown's smaller blobs sit high, off the band where the fruit hangs.
FRUIT_C, FRUIT_A, FRUIT_V = 1.55, 0.95, 0.78
# Unlike the older kit (about a third of real size), these two are built at real size in meters (docs/scale.md): drawn at the kit's
# scale, then grown by REAL_SIZE as the last step. FRUIT_C/A/V and BANANA_HANG are in the drawn units; the app multiplies them by it.
REAL_SIZE = 2.6


def real_size(b):
    for bm in b.groups.values():
        bmesh.ops.scale(bm, vec=(REAL_SIZE, REAL_SIZE, REAL_SIZE), verts=bm.verts)
    return b


def fruit_tree(name, seed):
    b = Builder(name, seed)
    rng = random.Random(seed)
    cyl(b, SLOT_FIXED, TRUNK, (0, 0, 0), (0, 0, 0.12), 0.24, 0.16, 7)
    cyl(b, SLOT_FIXED, TRUNK, (0, 0, 0), (0, 0, 0.95), 0.15, 0.1, 7)
    # Three limbs fork out of the trunk into the canopy, the way an orchard tree is pruned open.
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.4
        cyl(b, SLOT_FIXED, TRUNK, (0, 0, 0.85), (math.cos(a) * 0.42, math.sin(a) * 0.42, 1.35), 0.08, 0.045, 6)
    ball(b, SLOT_WALL, grey(0.86), (0, 0, FRUIT_C), (FRUIT_A, FRUIT_A, FRUIT_V), 12, 8)
    for i in range(5):
        a = 2 * math.pi * i / 5 + rng.random() * 0.5
        s = 0.42 + 0.1 * rng.random()
        ball(b, SLOT_WALL, grey(0.95 + 0.05 * rng.random()), (math.cos(a) * 0.45, math.sin(a) * 0.45, FRUIT_C + 0.5 + 0.1 * rng.random()), (s, s, s * 0.85), 9, 6)
    ball(b, SLOT_WALL, grey(1.0), (0, 0, FRUIT_C + 0.72), (0.5, 0.5, 0.4), 9, 6)
    SOCK(b, "socket_base", (0, 0, 0))
    return real_size(b)


BANANA_LEAF = rgb("#6FB83E")
BANANA_RIB = rgb("#A8D46A")
BANANA_STEM = rgb("#7E9A3C")


def banana_leaf(b, a, lift, length, width):
    """One long paddle leaf: four flat panels along an arc that rises from the crown and droops at the tip, a paler midrib down it."""
    pts = []
    for k in range(5):
        t = k / 4
        reach = length * t
        z = 1.95 + lift * math.sin(t * math.pi * 0.9) - 0.55 * t * t
        pts.append((math.cos(a) * reach, math.sin(a) * reach, z))
    for k in range(4):
        p0, p1 = pts[k], pts[k + 1]
        w = width * (0.55 + 0.45 * math.sin((k + 0.5) / 4 * math.pi))
        b.add(SLOT_FIXED, BANANA_LEAF, lambda bm, p0=p0, p1=p1, w=w: geo.beam(bm, p0, p1, w, 0.018, (0, 0, 1)))
        if k < 3:
            b.add(SLOT_FIXED, BANANA_RIB, lambda bm, p0=p0, p1=p1: geo.beam(bm, (p0[0], p0[1], p0[2] + 0.012), (p1[0], p1[1], p1[2] + 0.012), 0.03, 0.012, (0, 0, 1)))


def banana(name, seed):
    """A banana plant (D-118): a stout green pseudostem, a crown of long arching leaves and the purple bud below where the bunch hangs.
    The bunch itself is the app's (it can be picked); it hangs from BANANA_HANG, kept in step with src/world/fruit.ts."""
    b = Builder(name, seed)
    rng = random.Random(seed)
    cyl(b, SLOT_FIXED, BANANA_STEM, (0, 0, 0), (0.02, 0, 1.0), 0.17, 0.14, 9)
    cyl(b, SLOT_FIXED, BANANA_STEM, (0.02, 0, 0.98), (0.05, 0, 1.95), 0.14, 0.1, 9)
    # Old leaf sheaths, browned, wrap the foot of the stem.
    for i in range(4):
        a = 2 * math.pi * i / 4 + 0.3
        cyl(b, SLOT_FIXED, rgb("#9C7A44"), (math.cos(a) * 0.12, math.sin(a) * 0.12, 0.0), (math.cos(a) * 0.15, math.sin(a) * 0.15, 0.5), 0.06, 0.03, 5)
    for i in range(7):
        a = 2 * math.pi * i / 7 + rng.random() * 0.3
        banana_leaf(b, a, 0.35 + 0.25 * rng.random(), 1.15 + 0.25 * rng.random(), 0.34)
    # The bunch's stalk arcs out of the crown and down past the bunch to the bud.
    cyl(b, SLOT_FIXED, BANANA_STEM, (0.05, 0, 1.9), (0.24, 0, 1.66), 0.035, 0.03, 6)
    cyl(b, SLOT_FIXED, BANANA_STEM, (0.24, 0, 1.66), (0.3, 0, 1.12), 0.028, 0.022, 6)
    ball(b, SLOT_FIXED, rgb("#7A2E4A"), (0.31, 0, 1.04), (0.065, 0.065, 0.11), 8, 6)
    SOCK(b, "socket_base", (0, 0, 0))
    return real_size(b)


# ---- the beach (D-120) -------------------------------------------------------------------------
PALM_BARK = rgb("#9A7A52")
PALM_RING = rgb("#7E5F3C")
PALM_LEAF = rgb("#5CB83F")
PALM_LEAF_HI = rgb("#86CC55")
SAND = rgb("#E6CC8E")
SAND_DARK = rgb("#D2B474")
WHITE = grey(0.96)
# Where the crown of the coconut palm sits (kit units, before REAL_SIZE): the app hangs its coconuts round it (src/world/fruit.ts).
PALM_TOP = (0.55, 0.0, 3.05)


def blade(bm, base, tip, width):
    """A leaflet: a flat pointed blade, faces both ways (it is seen from above and below)."""
    dx, dy = tip[0] - base[0], tip[1] - base[1]
    d = math.hypot(dx, dy) or 1.0
    ox, oy = -dy / d * width / 2, dx / d * width / 2
    a = bm.verts.new((base[0] + ox, base[1] + oy, base[2]))
    c = bm.verts.new((base[0] - ox, base[1] - oy, base[2]))
    m = bm.verts.new(((base[0] + tip[0]) / 2 + ox * 0.8, (base[1] + tip[1]) / 2 + oy * 0.8, (base[2] + tip[2]) / 2))
    n = bm.verts.new(((base[0] + tip[0]) / 2 - ox * 0.8, (base[1] + tip[1]) / 2 - oy * 0.8, (base[2] + tip[2]) / 2))
    t = bm.verts.new(tip)
    for f in ((a, m, n, c), (m, t, n)):
        bm.faces.new(f)
    a2, c2, m2, n2, t2 = (bm.verts.new(v.co) for v in (a, c, m, n, t))
    for f in ((c2, n2, m2, a2), (n2, t2, m2)):
        bm.faces.new(f)


def palm_frond(b, top, a, length, droop, rng):
    """A feather frond: a midrib arching out and down from the crown, leaflet pairs along it, shorter towards the tip."""
    n = 6
    pts = []
    for k in range(n + 1):
        t = k / n
        r = length * t
        pts.append((top[0] + math.cos(a) * r, top[1] + math.sin(a) * r, top[2] + 0.28 * math.sin(t * math.pi * 0.8) - droop * t * t))
    side = (-math.sin(a), math.cos(a), 0.0)
    for k in range(n):
        p0, p1 = pts[k], pts[k + 1]
        b.add(SLOT_FIXED, PALM_RING, lambda bm, p0=p0, p1=p1: geo.beam(bm, p0, p1, 0.025, 0.02, (0, 0, 1)))
        for u in (0.3, 0.8):
            mid = (p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u, p0[2] + (p1[2] - p0[2]) * u)
            leaf = 0.46 * (1 - (k / n) * 0.6)
            for s in (-1, 1):
                tip = (mid[0] + side[0] * s * leaf + (p1[0] - p0[0]) * 0.9, mid[1] + side[1] * s * leaf + (p1[1] - p0[1]) * 0.9, mid[2] - 0.07 - 0.03 * rng.random())
                col = PALM_LEAF if (k + (s > 0)) % 2 else PALM_LEAF_HI
                b.add(SLOT_FIXED, col, lambda bm, mid=mid, tip=tip: blade(bm, mid, tip, 0.12), closed=False)


def coconut_palm(name, seed):
    """A coconut palm (D-120): a slim trunk curving up and out, ringed with leaf scars, a crown of nine feather fronds. The coconuts
    are the app's (they can be picked), hung round PALM_TOP. Built at real size like the other fruit trees."""
    b = Builder(name, seed)
    rng = random.Random(seed)
    n = 12
    prev = (0.0, 0.0, 0.0)
    for k in range(1, n + 1):
        t = k / n
        p = (PALM_TOP[0] * t * t, 0.0, PALM_TOP[2] * t - 0.08)
        r0 = 0.11 - 0.035 * (k - 1) / n
        cyl(b, SLOT_FIXED, PALM_BARK if k % 2 else PALM_RING, prev, p, r0 + 0.012, r0, 8)
        prev = p
    cyl(b, SLOT_FIXED, PALM_RING, (0, 0, 0), (0, 0, 0.1), 0.17, 0.12, 8)
    ball(b, SLOT_FIXED, PALM_RING, (PALM_TOP[0], 0, PALM_TOP[2] - 0.02), (0.11, 0.11, 0.1), 7, 5)
    for i in range(9):
        a = 2 * math.pi * i / 9 + rng.random() * 0.25
        palm_frond(b, PALM_TOP, a, 1.05 + 0.25 * rng.random(), 0.5 + 0.25 * rng.random(), rng)
    # Two young fronds standing up in the middle.
    for a in (0.6, 3.6):
        palm_frond(b, (PALM_TOP[0], 0, PALM_TOP[2] + 0.05), a, 0.55, 0.1, rng)
    SOCK(b, "socket_base", (0, 0, 0))
    return real_size(b)


def wedge_panels(b, c, r, h, n, colors, z0):
    """A parasol canopy: n triangular panels from the tip down to the rim, alternating colours (slots or fixed)."""
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = 2 * math.pi * (i + 1) / n
        slot, col = colors[i % len(colors)]

        def build(bm, a0=a0, a1=a1):
            tip = bm.verts.new((c[0], c[1], z0 + h))
            v0 = bm.verts.new((c[0] + math.cos(a0) * r, c[1] + math.sin(a0) * r, z0))
            v1 = bm.verts.new((c[0] + math.cos(a1) * r, c[1] + math.sin(a1) * r, z0))
            u0 = bm.verts.new((c[0] + math.cos(a0) * r, c[1] + math.sin(a0) * r, z0 - 0.025))
            u1 = bm.verts.new((c[0] + math.cos(a1) * r, c[1] + math.sin(a1) * r, z0 - 0.025))
            tip2 = bm.verts.new((c[0], c[1], z0 + h - 0.025))
            bm.faces.new((tip, v0, v1))
            bm.faces.new((tip2, u1, u0))
            bm.faces.new((v0, u0, u1, v1))
        b.add(slot, col, build, closed=False)


def beach_umbrella(name, seed):
    """A beach parasol with a towel spread in its shade (D-120): canopy panels in the accent tint and white, the towel in the wall tint
    with white stripes, a pair of flip-flops."""
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, WHITE, (0, 0, -0.05), (0.04, 0, 1.5), 0.022, 0.018, 6)
    wedge_panels(b, (0.04, 0, 0), 0.78, 0.28, 8, [(SLOT_ACCENT, grey(0.66)), (SLOT_FIXED, WHITE)], 1.28)
    ball(b, SLOT_FIXED, WHITE, (0.04, 0, 1.58), 0.03, 6, 4)
    box(b, SLOT_WALL, grey(0.8), (0.05, -0.15, 0.008), (0.5, 1.0, 0.016), bevel=0.004)
    for y in (-0.5, 0.2):
        box(b, SLOT_FIXED, WHITE, (0.05, y, 0.012), (0.5, 0.08, 0.017), bevel=0.003)
    for x in (0.42, 0.5):
        box(b, SLOT_FIXED, rgb("#3A7BD5"), (x, -0.62, 0.01), (0.07, 0.16, 0.02), bevel=0.008)
    return b


def beach_lounger(name, seed):
    """A wooden sun lounger (D-120): a slatted frame, the back raised, a striped cushion in the wall tint."""
    b = Builder(name, seed)
    for sx in (-0.2, 0.2):
        box(b, SLOT_FIXED, WOOD, (sx, 0.05, 0.2), (0.04, 0.8, 0.04), bevel=0.006)
        for y in (-0.3, 0.38):
            box(b, SLOT_FIXED, WOOD_DARK, (sx, y, 0.1), (0.04, 0.04, 0.2), bevel=0.005)
    for k in range(7):
        box(b, SLOT_FIXED, WOOD, (0, -0.3 + k * 0.1, 0.23), (0.44, 0.07, 0.02), bevel=0.004)
    # The back rises from a hinge at the head end, leaning back 40 degrees from upright; the cushion lies on its front.
    back = Matrix.Translation((0, -0.37, 0.4)) @ Matrix.Rotation(math.radians(40), 4, "X")
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (0, 0, 0), (0.44, 0.04, 0.4)), matrix=back, bevel=0.006, seg=1, smooth=True)
    for k in range(4):
        col = (SLOT_WALL, grey(0.8)) if k % 2 == 0 else (SLOT_FIXED, WHITE)
        b.add(col[0], col[1], lambda bm, k=k: geo.cube(bm, (0, -0.15 + k * 0.155, 0.26), (0.4, 0.155, 0.04)), bevel=0.012, seg=1, smooth=True)
    cushion = Matrix.Translation((0, -0.35, 0.415)) @ Matrix.Rotation(math.radians(40), 4, "X")
    b.add(SLOT_WALL, grey(0.8), lambda bm: geo.cube(bm, (0, 0, 0), (0.4, 0.035, 0.36)), matrix=cushion, bevel=0.012, seg=1, smooth=True)
    return b


def beach_hut(name, seed):
    """A bathing hut (D-120): a little cabin of upright planks in the wall tint with white trim, a pitched roof in the roof tint, a white
    door on a step, a round porthole window. Front is -Y (app +Z)."""
    b = Builder(name, seed)
    w, d, h = 1.0, 0.9, 1.25
    box(b, SLOT_FIXED, WOOD_DARK, (0, 0, 0.06), (w + 0.1, d + 0.1, 0.12), bevel=0.01)
    for k in range(9):
        x = -w / 2 + (k + 0.5) * (w / 9)
        box(b, SLOT_WALL, grey(0.9 if k % 2 else 0.8), (x, 0, 0.12 + h / 2), (w / 9 - 0.006, d, h), bevel=0.004)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(b, SLOT_FIXED, WHITE, (sx * w / 2, sy * d / 2, 0.12 + h / 2), (0.05, 0.05, h), bevel=0.006)
    # Gable roof.
    rise = 0.38
    for s in (-1, 1):
        m = Matrix.Translation((s * w / 4, 0, 0.12 + h + rise / 2)) @ Matrix.Rotation(math.atan2(rise, w / 2) * s, 4, "Y")
        b.add(SLOT_ROOF, grey(0.9), lambda bm: geo.cube(bm, (0, 0, 0), (math.hypot(w / 2, rise) + 0.1, d + 0.16, 0.05)), matrix=m, bevel=0.01, seg=1, smooth=True)
    b.add(SLOT_WALL, grey(0.85), lambda bm: geo.prism(bm, [(-w / 2, 0.12 + h), (w / 2, 0.12 + h), (0, 0.12 + h + rise)], "y", -d / 2 + 0.01, d / 2 - 0.01))
    box(b, SLOT_FIXED, WHITE, (0, -d / 2 - 0.01, 0.12 + h + 0.05), (w + 0.04, 0.03, 0.06), bevel=0.006)
    box(b, SLOT_FIXED, WHITE, (0, -d / 2 - 0.015, 0.62), (0.42, 0.03, 0.9), bevel=0.008)
    ball(b, SLOT_FIXED, GOLD, (0.14, -d / 2 - 0.04, 0.6), 0.025, 6, 4)
    cyl(b, SLOT_FIXED, WHITE, (0, -d / 2 - 0.01, 1.2), (0, -d / 2 - 0.04, 1.2), 0.09, seg=10)
    cyl(b, SLOT_FIXED, rgb("#2C4F6E"), (0, -d / 2 - 0.02, 1.2), (0, -d / 2 - 0.045, 1.2), 0.06, seg=10)
    box(b, SLOT_FIXED, WOOD, (0, -d / 2 - 0.16, 0.05), (0.5, 0.24, 0.06), bevel=0.008)
    return b


def sandcastle(name, seed):
    """A sandcastle (D-120): a keep and four corner towers with crenellations on a mound, a moat ring, a little flag in the accent tint,
    a bucket in the roof tint and a spade beside it."""
    b = Builder(name, seed)
    cyl(b, SLOT_FIXED, SAND_DARK, (0, 0, -0.02), (0, 0, 0.03), 0.62, 0.58, 16)
    cyl(b, SLOT_FIXED, SAND, (0, 0, 0), (0, 0, 0.12), 0.45, 0.4, 12)
    box(b, SLOT_FIXED, SAND, (0, 0, 0.22), (0.34, 0.34, 0.2), bevel=0.02)
    for sx in (-1, 1):
        for sy in (-1, 1):
            c = (sx * 0.2, sy * 0.2)
            cyl(b, SLOT_FIXED, SAND, (c[0], c[1], 0.1), (c[0], c[1], 0.42), 0.085, 0.075, 8)
            for k in range(4):
                a = k * math.pi / 2 + math.pi / 4
                box(b, SLOT_FIXED, SAND_DARK, (c[0] + math.cos(a) * 0.06, c[1] + math.sin(a) * 0.06, 0.44), (0.035, 0.035, 0.04), bevel=0.006)
    cyl(b, SLOT_FIXED, SAND, (0, 0, 0.3), (0, 0, 0.5), 0.1, 0.08, 8)
    cyl(b, SLOT_FIXED, WHITE, (0, 0, 0.5), (0, 0, 0.72), 0.008, seg=4)
    b.add(SLOT_ACCENT, grey(0.66), lambda bm: geo.prism(bm, [(0.0, 0.62), (0.0, 0.72), (0.12, 0.67)], "y", -0.004, 0.004))
    cyl(b, SLOT_ROOF, grey(0.85), (0.55, -0.3, 0), (0.55, -0.3, 0.16), 0.07, 0.09, 10)
    b.add(SLOT_FIXED, rgb("#E8E0D0"), lambda bm: geo.beam(bm, (0.55, -0.3, 0.16), (0.55, -0.22, 0.24), 0.006, 0.006, (1, 0, 0)))
    b.add(SLOT_FIXED, rgb("#2F8FD8"), lambda bm: geo.beam(bm, (-0.5, -0.35, 0.02), (-0.68, -0.1, 0.02), 0.02, 0.012, (0, 0, 1)))
    box(b, SLOT_FIXED, rgb("#2F8FD8"), (-0.47, -0.4, 0.02), (0.09, 0.1, 0.015), bevel=0.004)
    return b


def lifeguard_tower(name, seed):
    """A lifeguard's lookout (D-120): four splayed stilts with cross braces, a deck with a rail, a red and white hut with a sloped roof,
    a ladder to the front, a red cross on its side and a flag. Front is -Y (app +Z), towards the sea."""
    b = Builder(name, seed)
    deck = 1.25
    red = rgb("#D8342B")
    for sx in (-1, 1):
        for sy in (-1, 1):
            beam_ = (sx * 0.5, sy * 0.45, 0.0), (sx * 0.38, sy * 0.34, deck)
            b.add(SLOT_FIXED, WOOD_DARK, lambda bm, p=beam_: geo.beam(bm, p[0], p[1], 0.06, 0.06, (1, 0, 0)), bevel=0.006, seg=1)
        b.add(SLOT_FIXED, WOOD, lambda bm, sx=sx: geo.beam(bm, (sx * 0.47, -0.42, 0.25), (sx * 0.4, 0.37, 1.0), 0.03, 0.03, (1, 0, 0)))
        b.add(SLOT_FIXED, WOOD, lambda bm, sx=sx: geo.beam(bm, (sx * 0.47, 0.42, 0.25), (sx * 0.4, -0.37, 1.0), 0.03, 0.03, (1, 0, 0)))
    box(b, SLOT_FIXED, WOOD, (0, -0.1, deck), (0.95, 1.05, 0.06), bevel=0.01)
    for sx in (-1, 1):
        box(b, SLOT_FIXED, WHITE, (sx * 0.46, -0.45, deck + 0.22), (0.04, 0.04, 0.4), bevel=0.006)
    box(b, SLOT_FIXED, WHITE, (0, -0.45, deck + 0.4), (0.96, 0.04, 0.04), bevel=0.006)
    for k in range(5):
        x = -0.36 + k * 0.18
        box(b, SLOT_FIXED, red if k % 2 == 0 else WHITE, (x, 0.12, deck + 0.42), (0.18, 0.6, 0.78), bevel=0.006)
    m = Matrix.Translation((0, 0.12, deck + 0.86)) @ Matrix.Rotation(math.radians(10), 4, "X")
    b.add(SLOT_FIXED, red, lambda bm: geo.cube(bm, (0, 0, 0), (1.06, 0.82, 0.05)), matrix=m, bevel=0.01, seg=1, smooth=True)
    box(b, SLOT_FIXED, rgb("#2C4F6E"), (0, -0.19, deck + 0.55), (0.5, 0.02, 0.25), bevel=0.005)
    box(b, SLOT_FIXED, WHITE, (0.55, 0.12, deck + 0.45), (0.02, 0.28, 0.28), bevel=0.004)
    box(b, SLOT_FIXED, red, (0.565, 0.12, deck + 0.45), (0.01, 0.2, 0.06))
    box(b, SLOT_FIXED, red, (0.565, 0.12, deck + 0.45), (0.01, 0.06, 0.2))
    for sx in (-1, 1):
        b.add(SLOT_FIXED, WOOD, lambda bm, sx=sx: geo.beam(bm, (sx * 0.15, -1.05, 0.0), (sx * 0.15, -0.62, deck), 0.035, 0.035, (1, 0, 0)))
    for k in range(6):
        t = (k + 0.5) / 6
        box(b, SLOT_FIXED, WOOD_DARK, (0, -1.05 + 0.43 * t, deck * t), (0.3, 0.05, 0.025), bevel=0.004)
    cyl(b, SLOT_FIXED, WHITE, (0.4, 0.4, deck + 0.85), (0.4, 0.4, deck + 1.45), 0.012, seg=5)
    b.add(SLOT_FIXED, red, lambda bm: geo.prism(bm, [(0.4, deck + 1.28), (0.4, deck + 1.44), (0.68, deck + 1.36)], "y", 0.396, 0.404))
    return b


def rowboat(name, seed):
    """A rowing boat pulled up on the sand (D-120): a lofted hull, the wall tint below a white sheer strake, a wooden inside with two
    thwarts and a pair of oars laid across it."""
    b = Builder(name, seed)
    L, W, H = 1.5, 0.64, 0.34
    ST, RW = 9, 6

    def section(t, k):
        """Point k (0 to RW, port sheer to starboard sheer) of the cross-section at t (0 stern to 1 bow), scaled by k-independent `shrink`."""
        y = -L / 2 + L * t
        hw = W / 2 * max(0.06, math.sin(math.pi * (0.1 + 0.8 * t)) ** 0.6) * (0.92 if t < 0.5 else 1.0)
        rocker = 0.12 * (2 * t - 1) ** 4
        phi = -math.pi / 2 + math.pi * k / RW
        return (hw * math.sin(phi), y, rocker + (H - rocker) * (1 - math.cos(phi)) * 0.98)

    def loft(scale_in, flip, slot_of):
        for j in range(RW):
            groups = {}
            for i in range(ST):
                t0, t1 = i / ST, (i + 1) / ST
                quad = [section(t0, j), section(t1, j), section(t1, j + 1), section(t0, j + 1)]
                if scale_in:
                    quad = [(x * scale_in, y * (0.97 if scale_in else 1), z + 0.02) for x, y, z in quad]
                groups.setdefault(slot_of(j), []).append(quad[::-1] if flip else quad)
            for (slot, col), quads in groups.items():
                def build(bm, quads=quads):
                    for q in quads:
                        bm.faces.new([bm.verts.new(v) for v in q])
                b.add(slot, col, build, closed=False)

    top = lambda j: j == 0 or j == RW - 1
    loft(None, False, lambda j: (SLOT_FIXED, WHITE) if top(j) else (SLOT_WALL, grey(0.8)))
    loft(0.9, True, lambda j: (SLOT_FIXED, WOOD))
    for y in (-0.3, 0.18):
        box(b, SLOT_FIXED, WOOD_DARK, (0, y, 0.25), (W * 0.84, 0.11, 0.03), bevel=0.006)
    box(b, SLOT_FIXED, WOOD_DARK, (0, 0, -0.005), (0.06, L * 0.9, 0.04), bevel=0.008)
    for sgn in (-1, 1):
        b.add(SLOT_FIXED, WOOD, lambda bm, sgn=sgn: geo.beam(bm, (sgn * 0.05, -0.6, 0.3), (sgn * 0.12, 0.5, 0.3), 0.03, 0.03, (0, 0, 1)))
        b.add(SLOT_FIXED, WOOD, lambda bm, sgn=sgn: geo.beam(bm, (sgn * 0.12, 0.5, 0.3), (sgn * 0.13, 0.76, 0.3), 0.09, 0.015, (0, 0, 1)))
    return b


def beach_bits(name, seed):
    """Flotsam (D-120): a bleached driftwood log with a stub branch, a starfish, two shells and a pebble or two."""
    b = Builder(name, seed)
    drift = rgb("#C9B79C")
    b.add(SLOT_FIXED, drift, lambda bm: geo.cylinder(bm, (-0.55, 0.1, 0.06), (0.45, -0.05, 0.07), 0.07, 0.05, seg=7), smooth=True)
    b.add(SLOT_FIXED, drift, lambda bm: geo.cylinder(bm, (0.1, 0.03, 0.08), (0.25, 0.25, 0.14), 0.03, 0.018, seg=5), smooth=True)
    star = rgb("#E8743A")
    for k in range(5):
        a = k * 2 * math.pi / 5
        b.add(SLOT_FIXED, star, lambda bm, a=a: geo.beam(bm, (0.35, -0.35, 0.015), (0.35 + math.cos(a) * 0.11, -0.35 + math.sin(a) * 0.11, 0.01), 0.04, 0.02, (0, 0, 1)), bevel=0.006, seg=1, smooth=True)
    ball(b, SLOT_FIXED, star, (0.35, -0.35, 0.018), (0.035, 0.035, 0.015), 6, 3)
    ball(b, SLOT_FIXED, rgb("#F3E3D3"), (-0.25, -0.3, 0.02), (0.05, 0.04, 0.025), 7, 4)
    ball(b, SLOT_FIXED, rgb("#F0B9A8"), (-0.1, -0.42, 0.018), (0.035, 0.045, 0.02), 7, 4)
    for x, y in ((0.6, 0.05), (0.66, -0.08)):
        ball(b, SLOT_FIXED, grey(0.62), (x, y, 0.02), (0.04, 0.035, 0.025), 6, 3)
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


# ---- flowers (D-116) -----------------------------------------------------------------------
# A plant is kept light (a town has hundreds of beds): a stem, a leaf pair, five petals round a centre. Blooms in SLOT_ACCENT take the
# bed's own colour (the instance's accent); the rest are fixed. Centres are a warm brown, not yellow, which the night shader would light.
BLOOM_EYE = rgb("#B8642A")


def plant(b, x, y, h, col, slot=SLOT_FIXED, petal=0.045, rot=0.0):
    cyl(b, SLOT_FIXED, LEAF, (x, y, 0.06), (x, y, h), 0.009, 0.011, 3)
    for k in range(5):
        a = rot + k * math.tau / 5
        ball(b, slot, col, (x + math.cos(a) * petal * 0.8, y + math.sin(a) * petal * 0.8, h), (petal * 0.75, petal * 0.75, petal * 0.3), 4, 2)
    ball(b, SLOT_FIXED, BLOOM_EYE, (x, y, h + petal * 0.22), petal * 0.4, 4, 2)


def plants_in_rings(b, rings, rnd):
    """rings: (radius, count, height, colour, slot) from the middle out. Each ring a little turned from the last, each plant a little
    uneven, and a leafy mound under each ring so the soil is planted, not dotted."""
    for i, (r, n, h, col, slot) in enumerate(rings):
        for k in range(n):
            a = (k / n) * math.tau + i * 0.4
            hh = h * rnd.uniform(0.9, 1.08)
            plant(b, math.cos(a) * r, math.sin(a) * r, hh, col, slot, petal=0.05 if h > 0.2 else 0.042, rot=rnd.uniform(0, 1.2))
        leaves = max(1, n // 2)
        for k in range(leaves):
            a = (k / leaves) * math.tau + i * 0.4 + 0.3
            ball(b, SLOT_FIXED, LEAF if k % 2 else LEAF_LIGHT, (math.cos(a) * r, math.sin(a) * r, 0.08 + h * 0.25),
                 (0.07 + r * 0.12, 0.07 + r * 0.12, h * 0.3), 5, 3)


def flowers(name, seed):
    """A kyari (D-116): a round flower bed edged with a ring of tilted bricks, its soil heaped a little in the middle, planted in rings: a
    tall bloom in the middle, two rings of the bed's own colour round it, and low white flowers along the edge."""
    b = Builder(name, seed)
    rnd = random.Random(seed)
    n = 18
    for k in range(n):
        a = (k / n) * math.tau
        x, y = math.cos(a) * 0.57, math.sin(a) * 0.57
        b.add(SLOT_FIXED, rgb("#B5553A") if k % 2 == 0 else rgb("#9E4A33"), lambda bm: geo.cube(bm, (0, 0, 0), (0.19, 0.06, 0.11)),
              matrix=Matrix.Translation((x, y, 0.05)) @ Matrix.Rotation(a + math.pi / 2, 4, "Z") @ Matrix.Rotation(0.15, 4, "X"))
    cyl(b, SLOT_FIXED, SOIL, (0, 0, 0), (0, 0, 0.07), 0.55, 0.55, 14)
    ball(b, SLOT_FIXED, rgb("#5A3D29"), (0, 0, 0.07), (0.48, 0.48, 0.045), 8, 3)
    plants_in_rings(b, [(0.0, 1, 0.32, grey(0.66), SLOT_ACCENT), (0.16, 5, 0.27, grey(0.66), SLOT_ACCENT),
                        (0.31, 8, 0.21, grey(0.66), SLOT_ACCENT), (0.45, 11, 0.14, grey(0.97), SLOT_FIXED)], rnd)
    return b


def flower_clump(name, seed):
    """Flowers to plant out a big bed (D-116), with no edge of their own: a taller bloom in the bed's colour among six round it."""
    b = Builder(name, seed)
    rnd = random.Random(seed)
    plants_in_rings(b, [(0.0, 1, 0.32, grey(0.66), SLOT_ACCENT), (0.2, 6, 0.24, grey(0.66), SLOT_ACCENT)], rnd)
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


BENCH_SLAT = rgb("#C08A5C")
BENCH_FRAME = rgb("#7A4E30")
BOLT = rgb("#3A3A3A")


def bench(name, seed):
    """A wooden park bench (D-119). Four square legs that stand out at the corners (the front pair straight, the back pair raked back at
    the foot and running on up as the back posts), aprons under the seat, a low stretcher, a seat of four slats with gaps, a back of three
    slats leaning back, and armrests on short front posts. Seat top at 0.41 (sitting lines up with it), 1.0 long. Front is -Y (app +Z).
    The back's slats face the seat at y about 0.15, where a sitter's back rests (herd.ts SIT_BACK)."""
    b = Builder(name, seed)
    beam = lambda col, p0, p1, w, t, n=(1, 0, 0): b.add(SLOT_FIXED, col, lambda bm: geo.beam(bm, p0, p1, w, t, n), bevel=0.006, seg=1, smooth=True)
    for sx in (-0.44, 0.44):
        # Front leg, straight, up to the armrest; back leg raked back at the foot and on up as the back post.
        beam(BENCH_FRAME, (sx, -0.16, 0.0), (sx, -0.16, 0.6), 0.055, 0.055)
        beam(BENCH_FRAME, (sx, 0.2, 0.0), (sx, 0.15, 0.39), 0.055, 0.055)
        beam(BENCH_FRAME, (sx, 0.15, 0.39), (sx, 0.24, 0.8), 0.05, 0.05)
        # Side apron under the seat, and a low rail between the legs.
        box(b, SLOT_FIXED, BENCH_FRAME, (sx, -0.005, 0.345), (0.045, 0.34, 0.06), bevel=0.006)
        box(b, SLOT_FIXED, BENCH_FRAME, (sx, 0.01, 0.09), (0.04, 0.34, 0.035), bevel=0.005)
        # Armrest from the front leg to the back post, a little over the front.
        beam(BENCH_SLAT, (sx, -0.21, 0.615), (sx, 0.2, 0.635), 0.075, 0.03, (0, 0, 1))
        # Bolt heads where the seat and back slats meet the frame.
        for y, z in ((-0.16, 0.345), (0.15, 0.345), (0.19, 0.6)):
            ball(b, SLOT_FIXED, BOLT, (sx + (0.025 if sx > 0 else -0.025), y, z), 0.011, 5, 3)
    # Front and back aprons, and a stretcher low down between the side rails.
    box(b, SLOT_FIXED, BENCH_FRAME, (0, -0.16, 0.345), (0.84, 0.04, 0.05), bevel=0.006)
    box(b, SLOT_FIXED, BENCH_FRAME, (0, 0.15, 0.345), (0.84, 0.04, 0.05), bevel=0.006)
    box(b, SLOT_FIXED, BENCH_FRAME, (0, 0.01, 0.09), (0.84, 0.035, 0.03), bevel=0.005)
    # Seat: four slats with gaps, from the front edge back to the back posts.
    for i in range(4):
        y = -0.175 + i * 0.1
        box(b, SLOT_FIXED, BENCH_SLAT, (0, y, 0.393), (1.0, 0.085, 0.034), bevel=0.01)
    # Back: three slats on the front of the back posts, leaning back with them.
    lean = math.atan2(0.09, 0.41)
    for z in (0.5, 0.61, 0.72):
        y = 0.15 + (z - 0.39) * (0.09 / 0.41) - 0.035
        b.add(SLOT_FIXED, BENCH_SLAT, lambda bm: geo.cube(bm, (0, 0, 0), (1.0, 0.03, 0.08)), matrix=Matrix.Translation((0, y, z)) @ Matrix.Rotation(-lean, 4, "X"), bevel=0.01, seg=1, smooth=True)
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
ASSETS["flowers-b"] = (flower_clump, 341)
ASSETS["tree-fruit"] = (fruit_tree, 305)
ASSETS["tree-banana"] = (banana, 306)
ASSETS["tree-coconut"] = (coconut_palm, 307)
for nm, fn, sd in [("beach-umbrella", beach_umbrella, 395), ("beach-lounger", beach_lounger, 396), ("beach-hut", beach_hut, 397), ("sandcastle", sandcastle, 398),
                   ("lifeguard-tower", lifeguard_tower, 399), ("rowboat", rowboat, 400), ("beach-bits", beach_bits, 401)]:
    ASSETS[nm] = (fn, sd)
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
