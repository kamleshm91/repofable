"""Townhouse, barn, hall, workshop, library, shop, cabin, tower (3 variants each) and the town hall landmark.
Every variant also exports a far LOD. Facade axes: models face -Y in Blender (+Z in glTF)."""
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import geo, house, parts
from common.builder import Builder, ROOT, archive_and_export, inspect_glb, reset_scene
from common.palette import (GOLD, SLOT_ACCENT, SLOT_FIXED, SLOT_ROOF, SLOT_WALL, STONE, STONE_DARK, WOOD, WOOD_DARK, WOOD_DEEP, grey, rgb)

RZ = lambda deg: Matrix.Rotation(math.radians(deg), 4, "Z")
HC = house.at


class Ctx:
    """Placement helpers for one house. `gf` = the gable faces the street (the block is turned a quarter circle)."""

    def __init__(self, b, W, D, floors, pitch, gf=False, hip=False, ovh=0.14, **kw):
        self.b, self.W, self.D, self.gf = b, W, D, gf
        self.H = 1.2 * floors
        self.R = RZ(-90) if gf else Matrix.Identity(4)
        self.has_chimney = False
        self.fw = D if gf else W  # width of the street-facing wall
        self.fd = W if gf else D  # depth of the house
        self.k = house.gable_block(b, self.R, W, D, self.H, pitch, ovh=ovh, roof=not hip, **kw)
        if hip:
            self.zr = parts.hip_roof(b, self.R, W, D, self.H, pitch, ovh=ovh)
        else:
            self.zr = self.k["zr"]

    def front(self, u, z, extra_rot=0.0):
        """Matrix for a feature on the street wall at lateral offset u and height z (builds facing -Y)."""
        if self.gf:
            return self.R @ HC(self.W / 2, u, z, 90 + extra_rot)
        return self.R @ HC(u, -self.D / 2, z, extra_rot)

    def side(self, sign, u, z):
        if self.gf:
            return self.R @ HC(u, sign * self.D / 2, z, 0 if sign < 0 else 180)
        return self.R @ HC(sign * self.W / 2, u, z, 90 if sign > 0 else -90)

    def world(self, x, y, z=0.0):
        """Point in house-local (pre-rotation) coordinates to world."""
        return self.R @ Vector((x, y, z))

    def sockets(self, door_u, chimney=None):
        fy = -(self.fd / 2) - 0.05
        self.b.socket("socket_door", (door_u, fy, 0.0), 0)
        self.b.socket("socket_sign", (door_u + 0.65 if door_u < 0.4 else door_u - 0.65, fy - 0.05, 1.1), 0)
        if not self.has_chimney:
            p = self.R @ Vector((0, 0, self.zr))
            self.b.socket("socket_chimney", (p.x, p.y, p.z))
        # window light: where the app can put a warm glow at dusk
        self.b.socket("socket_window_light", (0.0, fy - 0.1, 0.7 + (self.H - 1.2) * 0.5), 0)

    def chimney(self, x, y, top=None):
        top = top if top is not None else self.zr + 0.4
        t = house.chimney_stack(self.b, self.R, x, y, self.H, top)
        p = self.R @ Vector((x, y, t + 0.02))
        self.b.socket("socket_chimney", (p.x, p.y, p.z))
        self.has_chimney = True


def windows_row(c, z, us, **kw):
    for u in us:
        house.window(c.b, c.front(u, z), **kw)


# --------------------------------------------------------------------------------------------- townhouse
TOWNHOUSE = {
    "a": dict(fl=2, chim=True),
    "b": dict(fl=3, bal=True),
    "c": dict(fl=2, awn=True, W=3.2, D=2.4),
    "d": dict(fl=3, bay=True, W=2.6),
    "e": dict(fl=2, hip=True, W=3.0, D=2.6),
    "f": dict(fl=4, W=2.4, D=2.0, bal=True, two=True),
}


def railing(b, M, w, z):
    """A balcony: slab, rail and posts, in a front frame (-Y outward)."""
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (0, -0.28, z), (w, 0.5, 0.07)), matrix=M, bevel=0.02, seg=1, smooth=True)
    b.add(SLOT_FIXED, WOOD_DARK, lambda bm: geo.cube(bm, (0, -0.5, z + 0.3), (w, 0.04, 0.05)), matrix=M, bevel=0.01, seg=1)
    b.add(SLOT_FIXED, WOOD_DARK, lambda bm: [geo.cube(bm, (x, -0.5, z + 0.15), (0.04, 0.04, 0.3)) for x in (-w / 2 + 0.03, -w / 6, w / 6, w / 2 - 0.03)], matrix=M)
    for sx in (-1, 1):
        b.add(SLOT_FIXED, WOOD_DARK, lambda bm, sx=sx: geo.cube(bm, (sx * (w / 2 - 0.02), -0.28, z + 0.15), (0.04, 0.46, 0.04)), matrix=M)


def townhouse(name, seed, v):
    o = TOWNHOUSE[v]
    b = Builder(name, seed)
    fl = o["fl"]
    c = Ctx(b, o.get("W", 2.8), o.get("D", 2.2), fl, 44, gf=True, hip=o.get("hip", False))
    house.door(b, c.front(-0.5, 0.1))
    if o.get("bay"):
        b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cube(bm, (0, -0.22, 0.8), (0.95, 0.44, 0.95)), matrix=c.front(0.5, 0.0), bevel=0.03, seg=1, smooth=True)
        b.add(SLOT_ROOF, grey(0.9), lambda bm: geo.cube(bm, (0, -0.24, 1.32), (1.08, 0.52, 0.09)), matrix=c.front(0.5, 0.0), bevel=0.02, seg=1, smooth=True)
        house.window(b, c.front(0.5, 0.62) @ Matrix.Translation((0, -0.44, 0)), w=0.55, h=0.5, flowers=True)
    else:
        house.window(b, c.front(0.5, 0.72), w=0.5, h=0.5)
    for f in range(1, fl):
        windows_row(c, 0.72 + 1.2 * f, (-0.5, 0.5), flowers=(f == 1 and not o.get("bay")), w=0.5, h=0.5)
    if o.get("bal"):
        railing(b, c.front(0.0, 0.0), 1.5, 0.1 + 1.2 * (fl - 1) + 0.1)
    if o.get("awn"):
        parts.awning(b, c.front(0.5, 1.0), 1.1, depth=0.55, stripes=5)
        parts.prop_barrel(b, c.R, 1.2, -0.4)
    c.chimney(0.4 if o.get("chim", True) else -0.4, 0.0)
    if o.get("two"):
        house.chimney_stack(b, c.R, -0.4, 0.0, c.H, c.zr + 0.3)
    parts.steps(b, c.front(-0.5, 0.0), 0.8, n=2) if v in ("c", "e") else None
    c.sockets(-0.5)
    return b


# --------------------------------------------------------------------------------------------- barn
def barn(name, seed, variant):
    b = Builder(name, seed)
    c = Ctx(b, 4.4, 3.2, 1.6, 34, gf=True, ovh=0.2, trim=True, frame=False)
    # big double doors with cross bracing, hayloft door above
    dw, dh = 1.5, 1.35
    def doors(bm):
        for sx in (-1, 1):
            geo.cube(bm, (sx * dw / 4, -0.07, dh / 2 + 0.1), (dw / 2 - 0.02, 0.05, dh))
    b.add(SLOT_ACCENT, grey(0.9), doors, matrix=c.front(0, 0.0), bevel=0.02, seg=1, smooth=True)
    def braces(bm):
        for sx in (-1, 1):
            geo.beam(bm, (sx * dw / 4 - 0.35, -0.1, 0.2), (sx * dw / 4 + 0.35, -0.1, 1.4), 0.07, 0.03, (0, -1, 0))
            geo.beam(bm, (sx * dw / 4 + 0.35, -0.1, 0.2), (sx * dw / 4 - 0.35, -0.1, 1.4), 0.07, 0.03, (0, -1, 0))
    b.add(SLOT_FIXED, WOOD_DEEP, braces, matrix=c.front(0, 0.0))
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (0, -0.04, dh + 0.15), (dw + 0.2, 0.08, 0.1)), matrix=c.front(0, 0.0), bevel=0.02, seg=1, smooth=True)
    b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: geo.cube(bm, (0, -0.07, 1.78), (0.4, 0.05, 0.4)), matrix=c.front(0, 0.0))
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.beam(bm, (0, -0.1, 1.98), (0, -0.55, 1.98), 0.05, 0.05, (1, 0, 0)), matrix=c.front(0, 0.0))  # hoist beam
    if variant == "b":  # lean-to shed on the left
        k = house.gable_block(b, Matrix.Translation((0, 1.9, 0)) @ RZ(0) @ c.R @ Matrix.Identity(4), 1.6, 1.6, 0.9, 38, ovh=0.1, ovx=0.1, stride=0.4, frame=False, tooth=0.9, trim=False)
    if variant == "c":  # silo
        sx, sy = c.world(0, 0)[0] + 1.9, 0.9
        def silo(bm):
            geo.cylinder(bm, (sx, sy, 0), (sx, sy, 2.4), 0.55, seg=14)
        b.add(SLOT_WALL, grey(0.92), silo, smooth=True, noise=0.03)
        parts.cone_roof(b, Matrix.Identity(4), sx, sy, 2.4, 0.66, 0.65, rings=3, n=12)
        def bands(bm):
            for z in (0.5, 1.1, 1.7):
                geo.cylinder(bm, (sx, sy, z), (sx, sy, z + 0.04), 0.57, seg=14)
        b.add(SLOT_FIXED, WOOD_DEEP, bands, smooth=True)
    if variant == "d":  # two silos
        for k, sy in enumerate((0.9, -0.3)):
            sx = c.world(0, 0)[0] + 1.9
            b.add(SLOT_WALL, grey(0.92), lambda bm, sy=sy, sx=sx: geo.cylinder(bm, (sx, sy, 0), (sx, sy, 2.2 + 0.4 * k), 0.5, seg=14), smooth=True, noise=0.03)
            parts.cone_roof(b, Matrix.Identity(4), sx, sy, 2.2 + 0.4 * k, 0.6, 0.6, rings=3, n=12)
    if variant == "e":  # stable block: low lean-tos both sides with half doors
        for sx in (-1, 1):
            house.gable_block(b, Matrix.Translation((sx * 2.65, 0.3, 0)), 1.5, 1.5, 0.9, 36, ovh=0.1, ovx=0.1, stride=0.4, frame=False, tooth=0.9, trim=False)
            b.add(SLOT_FIXED, WOOD_DARK, lambda bm, sx=sx: geo.cube(bm, (sx * 2.65, -0.57, 0.4), (0.5, 0.05, 0.7)), bevel=0.02, seg=1, smooth=True)
    if variant == "f":  # cupola with a weathervane
        zr = c.zr
        b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cube(bm, (0, 0, zr + 0.05), (0.5, 0.5, 0.4)), bevel=0.03, seg=1, smooth=True)
        parts.pyramid_roof(b, Matrix.Identity(4), 0, 0, zr + 0.25, 0.38, 55, 0.1)
        b.add(SLOT_FIXED, GOLD, lambda bm: geo.cylinder(bm, (0, 0, zr + 0.7), (0, 0, zr + 1.0), 0.015, seg=4), smooth=True)
        b.add(SLOT_FIXED, GOLD, lambda bm: geo.cube(bm, (0.1, 0, zr + 0.95), (0.3, 0.02, 0.1)))
        b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: geo.cube(bm, (0, -1.0, 1.4), (0.6, 0.05, 0.6)), matrix=c.front(0, 0.0) @ Matrix.Translation((0, 0.0, 0.0)), bevel=0.02, seg=1)
    parts.prop_crate(b, c.R, 0.6, -2.0)
    parts.prop_crate(b, c.R, 0.9, -2.1, 0.2, 0.4)
    c.chimney(-1.2, 0.8, c.zr - 0.1) if False else None
    c.sockets(0.0)
    return b


# --------------------------------------------------------------------------------------------- hall
def hall(name, seed, variant):
    b = Builder(name, seed)
    c = Ctx(b, 4.4, 3.0, 2, 38, ovh=0.2)
    house.door(b, c.front(0, 0.22), w=0.62, h=1.05)
    parts.steps(b, c.front(0, 0.0), 1.2, n=3)
    for u in (-1.4, -0.75, 0.75, 1.4):
        house.window(b, c.front(u, 0.75), w=0.42, h=0.5, shutters=True, flowers=False)
    for u in (-1.4, -0.7, 0.0, 0.7, 1.4):
        house.window(b, c.front(u, 1.95), w=0.4, h=0.5, flowers=False, shutters=(u != 0.0))
    zr = c.zr
    if variant in ("a", "b"):  # clock tower
        tw = 0.55
        zt = zr + 1.5
        def tower(bm):
            geo.cube(bm, (0, 0, (zr - 0.3 + zt) / 2), (tw * 2, tw * 2, zt - zr + 0.3))
        b.add(SLOT_WALL, house.WALL_ALB, tower, bevel=0.05, seg=1, smooth=True, noise=0.03)
        apex = parts.pyramid_roof(b, Matrix.Identity(4), 0, 0, zt, tw, 62, 0.14)
        for ang in (0, 90, 180, 270):
            M = RZ(ang) @ Matrix.Translation((0, -tw - 0.02, zt - 0.5))
            b.add(SLOT_FIXED, rgb("#FFF4DC"), lambda bm: geo.prism(bm, [(math.cos(a / 8 * 2 * math.pi) * 0.22, math.sin(a / 8 * 2 * math.pi) * 0.22) for a in range(8)], "y", -0.03, 0.02), matrix=M @ Matrix.Rotation(0, 4, "Z"), smooth=False)
            b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: (geo.beam(bm, (0, -0.04, 0), (0, -0.04, 0.16), 0.025, 0.02, (0, -1, 0)), geo.beam(bm, (0, -0.04, 0), (0.1, -0.04, 0), 0.025, 0.02, (0, -1, 0))), matrix=M)
        parts.flag(b, Matrix.Identity(4), 0, 0, apex, 0.5)
    if variant == "b":
        for sx in (-1, 1):
            house.gable_block(b, Matrix.Translation((sx * 3.15, 0.3, 0)), 1.9, 2.4, 1.2, 40, ovh=0.12, ovx=0.12, stride=0.4, frame=False, tooth=0.9, trim=False)
            house.window(b, HC(sx * 3.15, -0.9, 0.72), w=0.42, h=0.45, flowers=False)
    if variant == "c":  # columned porch and cupola
        parts.columns(b, Matrix.Identity(4), (-0.6, -0.2, 0.2, 0.6), -2.0, 0.0, 1.15)
        b.add(SLOT_FIXED, rgb("#EDE4D3"), lambda bm: geo.cube(bm, (0, -1.75, 1.22), (1.5, 0.75, 0.14)), bevel=0.03, seg=1, smooth=True)
        b.add(SLOT_FIXED, STONE, lambda bm: geo.cube(bm, (0, -1.75, 0.05), (1.5, 0.85, 0.1)), bevel=0.03, seg=1, smooth=True)
        def cup(bm):
            geo.cube(bm, (0, 0, zr + 0.2), (0.7, 0.7, 0.55))
        b.add(SLOT_WALL, house.WALL_ALB, cup, bevel=0.04, seg=1, smooth=True)
        parts.cone_roof(b, Matrix.Identity(4), 0, 0, zr + 0.45, 0.6, 0.75, rings=4, n=8)
    if variant == "d":  # a tower at each end
        for sx in (-1, 1):
            tx = sx * 2.0
            b.add(SLOT_WALL, house.WALL_ALB, lambda bm, tx=tx: geo.cube(bm, (tx, 0, (zr - 0.3 + zr + 0.9) / 2), (0.9, 0.9, 1.2 + 0.3)), bevel=0.04, seg=1, smooth=True, noise=0.03)
            parts.pyramid_roof(b, Matrix.Identity(4), tx, 0, zr + 0.9, 0.55, 60, 0.12)
    if variant == "e":  # big arched porch and a lantern
        b.add(SLOT_ROOF, grey(0.9), lambda bm: geo.cube(bm, (0, -2.15, 1.65), (1.9, 0.9, 0.1)), bevel=0.03, seg=1, smooth=True)
        parts.columns(b, Matrix.Identity(4), (-0.8, 0.8), -2.35, 0.0, 1.6)
    if variant == "f":  # a round turret on one corner
        tx, ty = -2.2, -1.5
        b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cylinder(bm, (tx, ty, 0), (tx, ty, zr + 0.3), 0.7, seg=14), smooth=True, noise=0.03)
        parts.cone_roof(b, Matrix.Identity(4), tx, ty, zr + 0.3, 0.9, 1.3, rings=5, n=12)
        house.window(b, HC(tx, ty - 0.68, 1.9, 0), w=0.32, h=0.5, flowers=False)
    c.chimney(1.4, 0.2) if variant != "a" else c.chimney(-1.5, 0.3)
    c.sockets(0.0)
    return b


# --------------------------------------------------------------------------------------------- workshop
def workshop(name, seed, variant):
    b = Builder(name, seed)
    c = Ctx(b, 3.6, 2.6, 1.0, 34 if variant != "c" else 40)
    house.door(b, c.front(-0.8, 0.1), w=0.55)
    house.window(b, c.front(0.55, 0.72), w=0.9, h=0.5, shutters=(variant != "b"), flowers=False)
    c.chimney(-1.1, 0.2, c.zr + 0.5)
    if variant == "c":
        c.chimney(1.1, 0.2, c.zr + 0.35) if False else None
    parts.awning(b, c.front(0.55, 1.0), 1.3, depth=0.55, stripes=5)
    parts.prop_barrel(b, c.R, 1.4, -1.6)
    parts.prop_barrel(b, c.R, 1.7, -1.5)
    parts.prop_crate(b, c.R, 1.0, -1.7)
    if variant == "b":  # lean-to with a wheel
        house.gable_block(b, Matrix.Translation((2.6, 0.1, 0)), 1.5, 1.8, 0.95, 38, ovh=0.1, ovx=0.1, stride=0.4, frame=False, tooth=0.9, trim=False)
        wcx = 2.6
        def wheel(bm):
            geo.cylinder(bm, (wcx, -1.0, 0.55), (wcx, -0.94, 0.55), 0.38, seg=12)
        b.add(SLOT_FIXED, WOOD_DARK, wheel, smooth=True)
    if variant == "c":  # a long bench with tools on the side
        b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (-1.2, -1.7, 0.3), (1.1, 0.4, 0.06)), bevel=0.02, seg=1, smooth=True)
        b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: [geo.cube(bm, (x, y, 0.14), (0.07, 0.07, 0.28)) for x in (-1.7, -0.7) for y in (-1.5, -1.9)], bevel=0.01, seg=1)
    if variant == "d":  # forge: a tall chimney and an anvil
        house.chimney_stack(b, c.R, 1.2, 0.2, c.H, c.zr + 1.2)
        b.add(SLOT_FIXED, grey(0.2), lambda bm: [geo.cube(bm, (-1.9, -1.4, 0.2), (0.3, 0.2, 0.4)), geo.cube(bm, (-1.9, -1.4, 0.45), (0.55, 0.22, 0.12))], bevel=0.015, seg=1)
    if variant == "e":  # open cart shed on the right
        house.gable_block(b, Matrix.Translation((2.5, 0.1, 0)), 1.5, 1.8, 0.95, 38, ovh=0.1, ovx=0.1, stride=0.4, frame=False, tooth=0.9, trim=False)
        b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (2.5, -0.6, 0.35), (0.9, 0.5, 0.1)), bevel=0.02, seg=1, smooth=True)
        for sx in (2.3, 2.7):
            b.add(SLOT_FIXED, WOOD_DEEP, lambda bm, sx=sx: geo.cylinder(bm, (sx, -0.9, 0.25), (sx, -0.85, 0.25), 0.26, seg=10), smooth=True)
    if variant == "f":  # hay loft door and hoist
        b.add(SLOT_ACCENT, grey(0.9), lambda bm: geo.cube(bm, (0, -0.07, 1.55), (0.5, 0.05, 0.5)), matrix=c.front(0, 0.0), bevel=0.02, seg=1)
        b.add(SLOT_FIXED, WOOD, lambda bm: geo.beam(bm, (0, -0.1, 1.9), (0, -0.55, 1.9), 0.05, 0.05, (1, 0, 0)), matrix=c.front(0, 0.0))
    c.sockets(-0.8)
    return b


# --------------------------------------------------------------------------------------------- library
def library(name, seed, variant):
    b = Builder(name, seed)
    c = Ctx(b, 3.8, 3.0, 2, 36, hip=True, ovh=0.2)
    house.door(b, c.front(0, 0.22), w=0.6, h=1.0)
    parts.steps(b, c.front(0, 0.0), 1.0, n=2)
    for u in (-1.2, 1.2):
        house.window(b, c.front(u, 0.8), w=0.5, h=0.62, flowers=False, shutters=False, round_top=True)
    for u in (-1.2, -0.4, 0.4, 1.2):
        house.window(b, c.front(u, 2.0), w=0.38, h=0.55, flowers=False, shutters=True)
    for sx in (-1, 1):
        house.window(b, c.side(sx, 0.0, 0.8), w=0.5, h=0.62, flowers=False, shutters=False)
    if variant == "a":
        parts.columns(b, Matrix.Identity(4), (-0.45, 0.45), -1.75, 0.0, 1.1)
        b.add(SLOT_FIXED, rgb("#EDE4D3"), lambda bm: geo.prism(bm, [(-0.7, 1.15), (0.7, 1.15), (0.0, 1.5)], "y", -2.0, -1.7), bevel=0.02, seg=1, smooth=True)
    if variant == "b":
        zr = c.zr
        b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cube(bm, (0, 0, zr + 0.05), (0.8, 0.8, 0.5)), bevel=0.04, seg=1, smooth=True)
        parts.cone_roof(b, Matrix.Identity(4), 0, 0, zr + 0.3, 0.7, 0.8, rings=4, n=10)
    if variant == "c":
        tx = 2.35
        b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cube(bm, (tx, -0.2, 1.5), (1.0, 1.0, 3.0)), bevel=0.05, seg=1, smooth=True, noise=0.03)
        parts.pyramid_roof(b, Matrix.Identity(4), tx, -0.2, 3.0, 0.5, 58, 0.15)
        house.window(b, HC(tx, -0.7, 2.2), w=0.3, h=0.5, flowers=False)
    if variant == "d":  # observatory dome
        zr = c.zr
        b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cylinder(bm, (0, 0, zr - 0.1), (0, 0, zr + 0.45), 0.6, seg=12), smooth=True)
        b.add(SLOT_ROOF, grey(0.9), lambda bm: geo.sphere(bm, (0, 0, zr + 0.45), (0.66, 0.66, 0.62), 12, 6), smooth=True)
        b.add(SLOT_FIXED, GOLD, lambda bm: geo.cube(bm, (0, -0.4, zr + 0.65), (0.08, 0.5, 0.5)), bevel=0.01, seg=1)
    if variant == "e":  # a wing on each side
        for sx in (-1, 1):
            b.add(SLOT_WALL, house.WALL_ALB, lambda bm, sx=sx: geo.cube(bm, (sx * 2.35, 0, 0.7), (0.9, 2.2, 1.4)), bevel=0.04, seg=1, smooth=True, noise=0.03)
            parts.pyramid_roof(b, Matrix.Identity(4), sx * 2.35, 0, 1.4, 0.55, 40, 0.12)
            house.window(b, HC(sx * 2.35, -1.12, 0.8), w=0.4, h=0.55, flowers=False, round_top=True)
    if variant == "f":  # bell tower on the front corner
        tx = -2.35
        b.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cube(bm, (tx, -0.2, 1.8), (0.9, 0.9, 3.6)), bevel=0.05, seg=1, smooth=True, noise=0.03)
        parts.pyramid_roof(b, Matrix.Identity(4), tx, -0.2, 3.6, 0.5, 66, 0.12)
        b.add(SLOT_FIXED, GOLD, lambda bm: geo.sphere(bm, (tx, -0.66, 3.2), (0.12, 0.05, 0.14), 8, 5))
        house.window(b, HC(tx, -0.66, 2.4), w=0.28, h=0.5, flowers=False)
    c.chimney(0.2, 0.3, c.zr + 0.45) if variant not in ("c", "d") else None
    c.sockets(0.0)
    return b


# --------------------------------------------------------------------------------------------- shop
def shop(name, seed, variant):
    b = Builder(name, seed)
    c = Ctx(b, 3.2, 2.4, 2, 40)
    house.door(b, c.front(-0.8, 0.1), w=0.55)
    # big shop window with a sill and a striped awning
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (0.3, -0.03, 0.62), (1.3, 0.11, 0.85)), matrix=c.front(0, 0.0) @ Matrix.Translation((0, -1.2, 0)) @ Matrix.Translation((0, 1.2, 0)), bevel=0.02, seg=1, smooth=True)
    b.add(SLOT_FIXED, rgb("#A9D8EA"), lambda bm: geo.cube(bm, (0.3, -0.075, 0.65), (1.15, 0.03, 0.68)), matrix=c.front(0, 0.0))
    parts.awning(b, c.front(0.3, 1.2), 1.5, depth=0.6, stripes=6 if variant != "b" else 4)
    for u in (-0.8, 0.0, 0.8):
        house.window(b, c.front(u, 1.95), w=0.45, h=0.5, flowers=(variant == "a"), shutters=True)
    parts.prop_sign(b, c.front(0, 0.0), -1.25, 0, 1.2)
    parts.prop_crate(b, c.R, 0.9, -1.55)
    parts.prop_barrel(b, c.R, 1.3, -1.5)
    if variant == "c":
        b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (0.2, -1.45, 2.38), (1.8, 0.4, 0.07)), matrix=c.R, bevel=0.02, seg=1, smooth=True)
    if variant == "d":  # second awning over the upper windows and a lamp
        parts.awning(b, c.front(0.0, 2.35), 1.7, depth=0.4, stripes=6)
        b.add(SLOT_FIXED, grey(0.2), lambda bm: geo.cylinder(bm, (-1.6, -1.2, 0), (-1.6, -1.2, 1.3), 0.03, seg=5), matrix=c.R)
        b.add(SLOT_FIXED, GOLD, lambda bm: geo.cube(bm, (-1.6, -1.2, 1.4), (0.14, 0.14, 0.18)), matrix=c.R)
    if variant == "e":  # flagpole and barrels
        b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: geo.cylinder(bm, (0, 0, 2.3), (0, -0.7, 3.0), 0.03, seg=5), matrix=c.front(1.0, 0.0))
        parts.flag(b, c.front(1.0, 0.0) @ Matrix.Translation((0, -0.7, 2.7)), 0, 0, 0.3, 0.6)
        parts.prop_barrel(b, c.R, 1.6, -1.4)
        parts.prop_barrel(b, c.R, 1.9, -1.2)
    if variant == "f":  # bakery: wide second chimney and a sack stack
        house.chimney_stack(b, c.R, -1.1, 0.2, c.H, c.zr + 0.9)
        for k in range(3):
            b.add(SLOT_FIXED, rgb("#E9DCC0"), lambda bm, k=k: geo.sphere(bm, (1.5 + 0.25 * (k % 2), -1.5 + 0.1 * k, 0.12 + 0.22 * (k // 2)), (0.2, 0.15, 0.13), 8, 5), matrix=c.R, smooth=True)
    c.chimney(1.1, 0.2)
    c.sockets(-0.8)
    return b


# --------------------------------------------------------------------------------------------- cabin
CABIN = {
    "a": dict(),
    "b": dict(porch=True, pile=True),
    "c": dict(W=3.5, D=2.5, pitch=40, nosteps=True, pile=True, win2=True),
    "d": dict(W=2.5, D=2.5, pitch=64, porch=True),
    "e": dict(W=4.0, D=2.0, pitch=46, win2=True, doorx=0.0),
    "f": dict(fl=1.7, W=2.8, D=2.4, pitch=48, balcony=True),
}


def cabin(name, seed, variant):
    o = CABIN[variant]
    b = Builder(name, seed)
    W, D = o.get("W", 2.8), o.get("D", 2.2)
    fl = o.get("fl", 1.0)
    c = Ctx(b, W, D, fl, o.get("pitch", 50), walls=False, trim=False, frame=False)
    parts.log_wall_box(b, c.R, W, D, 1.2 * fl, rows=int(6 * fl))
    dx = o.get("doorx", -0.4)
    house.door(b, c.front(dx, 0.12), w=0.5, h=0.9)
    wx = 0.6 if dx < 0.3 else -0.8
    house.window(b, c.front(wx, 0.72), w=0.45, h=0.45, flowers=False, shutters=True)
    if o.get("win2"):
        house.window(b, c.front(-wx if dx == 0.0 else 0.0 if dx < 0 else -0.9, 0.72), w=0.45, h=0.45, flowers=False, shutters=True) if dx == 0.0 else house.window(b, c.front(1.15, 0.72), w=0.4, h=0.45, flowers=False, shutters=True)
    if fl > 1.2:
        house.window(b, c.front(0.0, 1.55), w=0.45, h=0.45, flowers=True, shutters=True)
        railing(b, c.front(0.0, 0.0), 1.2, 1.38)
    house.window(b, c.side(1, 0.0, 0.72), w=0.45, h=0.45, flowers=False, shutters=False)
    if not o.get("nosteps"):
        parts.steps(b, c.front(dx, 0.0), 0.8, n=2)
    c.chimney(-W / 2 + 0.4, 0.1, c.zr + 0.3)
    if o.get("pile"):
        for i in range(3):
            for j in range(3 - i):
                x = W / 2 + 0.6
                y = -0.3 + j * 0.2 + i * 0.1
                z = 0.09 + i * 0.17
                b.add(SLOT_FIXED, WOOD if (i + j) % 2 else WOOD_DARK, lambda bm, y=y, z=z: geo.cylinder(bm, (x - 0.35, y, z), (x + 0.35, y, z), 0.085, seg=6), smooth=True)
    if o.get("porch"):
        parts.columns(b, Matrix.Identity(4), (dx - 0.5, dx + 0.5), -D / 2 - 0.4, 0.0, 1.0, r=0.06)
        b.add(SLOT_ROOF, grey(0.9), lambda bm: geo.cube(bm, (dx, -D / 2 - 0.35, 1.08), (1.4, 0.8, 0.07)), bevel=0.02, seg=1, smooth=True)
    c.sockets(dx)
    return b


# --------------------------------------------------------------------------------------------- tower
def tower(name, seed, variant):
    b = Builder(name, seed)
    floors = {"a": 4, "b": 5, "c": 4, "d": 4, "e": 5, "f": 4}[variant]
    H = 1.2 * floors
    r = {"a": 1.25, "b": 1.25, "c": 1.05, "d": 1.1, "e": 1.0, "f": 1.05}[variant]
    if variant == "c" or variant == "f":  # square tower with a pyramid roof (c) or battlements (f)
        s = 1.0
        b.add(SLOT_FIXED, STONE, lambda bm: geo.cube(bm, (0, 0, H / 2), (2 * s + 0.4, 2 * s + 0.4, H)), bevel=0.08, seg=2, smooth=True, noise=0.07)
        if variant == "c":
            parts.pyramid_roof(b, Matrix.Identity(4), 0, 0, H, s + 0.2, 64, 0.2)
        else:
            b.add(SLOT_FIXED, STONE_DARK, lambda bm: geo.cube(bm, (0, 0, H + 0.05), (2 * s + 0.7, 2 * s + 0.7, 0.14)), bevel=0.03, seg=1)
            for ix in (-1, 0, 1):
                for iy in (-1, 1):
                    for (px, py) in ((ix * 0.8, iy * (s + 0.3)), (iy * (s + 0.3), ix * 0.8)):
                        b.add(SLOT_FIXED, STONE_DARK, lambda bm, px=px, py=py: geo.cube(bm, (px, py, H + 0.3), (0.4, 0.2, 0.4)), bevel=0.02, seg=1)
            parts.flag(b, Matrix.Identity(4), 0, 0, H + 0.1, 0.9)
        fd = s + 0.2
    else:
        def wall(bm):
            geo.cylinder(bm, (0, 0, 0), (0, 0, H), r, seg=18)
        b.add(SLOT_FIXED, STONE, wall, smooth=True, noise=0.07)
        def bandsb(bm):
            for k in range(1, floors * 2):
                geo.cylinder(bm, (0, 0, k * 0.6), (0, 0, k * 0.6 + 0.04), r + 0.03, seg=18)
        b.add(SLOT_FIXED, STONE_DARK, bandsb, smooth=True)
        parts.crenellations(b, Matrix.Identity(4), 0, 0, H, r - 0.06, 9, 0.25, 0.3) if variant == "b" else None
        if variant == "d":  # wooden lookout: wider timber platform under a hip cap
            b.add(SLOT_FIXED, WOOD_DARK, lambda bm: geo.cylinder(bm, (0, 0, H), (0, 0, H + 0.14), r + 0.35, seg=12), smooth=True)
            b.add(SLOT_FIXED, WOOD, lambda bm: [geo.cylinder(bm, (math.cos(a) * (r + 0.25), math.sin(a) * (r + 0.25), H + 0.14), (math.cos(a) * (r + 0.25), math.sin(a) * (r + 0.25), H + 1.1), 0.05, seg=5) for a in [k * math.pi / 3 for k in range(6)]], smooth=True)
            parts.cone_roof(b, Matrix.Identity(4), 0, 0, H + 1.05, r + 0.5, 1.0, rings=5, n=6)
        elif variant == "e":  # lighthouse: banded, with a glowing lantern room
            b.add(SLOT_FIXED, GOLD, lambda bm: geo.cylinder(bm, (0, 0, H + 0.1), (0, 0, H + 0.75), r * 0.55, seg=12), smooth=True)
            b.add(SLOT_FIXED, STONE_DARK, lambda bm: geo.cylinder(bm, (0, 0, H), (0, 0, H + 0.1), r + 0.2, seg=18), smooth=True)
            parts.cone_roof(b, Matrix.Identity(4), 0, 0, H + 0.7, r * 0.7, 0.8, rings=4, n=12)
        elif variant == "a":
            b.add(SLOT_FIXED, STONE_DARK, lambda bm: geo.cylinder(bm, (0, 0, H), (0, 0, H + 0.12), r + 0.18, seg=18), smooth=True)
            parts.cone_roof(b, Matrix.Identity(4), 0, 0, H + 0.1, r + 0.3, 2.0, rings=8, n=14)
        else:
            b.add(SLOT_FIXED, STONE_DARK, lambda bm: geo.cylinder(bm, (0, 0, H), (0, 0, H + 0.1), r + 0.12, seg=18), smooth=True)
            parts.cone_roof(b, Matrix.Identity(4), 0, 0, H + 0.1, r * 0.8, 1.7, rings=7, n=12) if variant == "b" else None
        fd = r
    # door, arrow slits and windows facing the front
    house.door(b, HC(0, -fd, 0.0) @ Matrix.Identity(4), w=0.55, h=0.9)
    for f in range(1, floors):
        z = 0.65 + 1.2 * f
        house.window(b, HC(0, -fd + (0.02 if variant not in ("c", "f") else 0), z), w=0.32, h=0.5, flowers=(f == 1), shutters=(f % 2 == 0))
    for a in (60, 120, 240, 300):
        rad = math.radians(a)
        if variant not in ("c", "f"):
            house.window(b, HC(math.cos(rad) * r, math.sin(rad) * r, 1.2, a - 90 + 180) , w=0.2, h=0.5, flowers=False, shutters=False)
    if variant == "b":  # balcony ring with a flag
        parts.flag(b, Matrix.Identity(4), 0, 0, H + 1.7 + 0.1, 0.8)
    parts.steps(b, HC(0, -fd + 0.0, 0.0), 0.9, n=2) if variant not in ("c", "f") else None
    b.socket("socket_door", (0, -fd - 0.1, 0.0))
    b.socket("socket_sign", (0.7, -fd - 0.1, 1.1))
    b.socket("socket_chimney", (0, 0, H + (1.2 if variant in ("d", "e") else 2.3)))
    b.socket("socket_window_light", (0, -fd - 0.1, 1.9))
    return b


# --------------------------------------------------------------------------------------------- town hall
def town_hall(name, seed):
    b = Builder(name, seed)
    R, H = 2.5, 5.4
    I = Matrix.Identity(4)
    b.add(SLOT_FIXED, STONE_DARK, lambda bm: geo.cylinder(bm, (0, 0, 0), (0, 0, 0.5), R + 0.25, seg=24), smooth=True, noise=0.06)
    b.add(SLOT_FIXED, STONE, lambda bm: geo.cylinder(bm, (0, 0, 0.4), (0, 0, H), R, seg=24), smooth=True, noise=0.08)
    def courses(bm):
        for k in range(1, 11):
            geo.cylinder(bm, (0, 0, 0.5 + k * 0.45), (0, 0, 0.5 + k * 0.45 + 0.035), R + 0.025, seg=24)
    b.add(SLOT_FIXED, STONE_DARK, courses, smooth=True)
    b.add(SLOT_FIXED, STONE_DARK, lambda bm: geo.cylinder(bm, (0, 0, H - 0.05), (0, 0, H + 0.22), R + 0.28, seg=24), smooth=True, noise=0.05)
    parts.crenellations(b, I, 0, 0, H + 0.2, R + 0.12, 14, 0.38, 0.42)
    # tall colorful cone roof rising from a drum above the battlements
    b.add(SLOT_FIXED, STONE, lambda bm: geo.cylinder(bm, (0, 0, H), (0, 0, H + 1.6), R - 0.55, seg=20), smooth=True, noise=0.06)
    rainbow = [rgb(h) for h in ("#E0402C", "#FF9A1F", "#FFCC1F", "#1FB5A8", "#2F78E0", "#9A4FBF")]
    apex = parts.cone_roof(b, I, 0, 0, H + 1.5, R + 0.1, 4.2, rings=14, n=20, colors=rainbow)
    parts.flag(b, I, 0, 0, apex + 0.3, 1.0, color=rgb("#E0402C"))
    # four corner turrets with cone roofs and pennants
    for k in range(4):
        a = math.radians(45 + 90 * k)
        tx, ty = math.cos(a) * (R + 0.15), math.sin(a) * (R + 0.15)
        b.add(SLOT_FIXED, STONE, lambda bm, tx=tx, ty=ty: geo.cylinder(bm, (tx, ty, 0.3), (tx, ty, H + 0.9), 0.5, seg=14), smooth=True, noise=0.07)
        b.add(SLOT_FIXED, STONE_DARK, lambda bm, tx=tx, ty=ty: geo.cylinder(bm, (tx, ty, H + 0.8), (tx, ty, H + 0.95), 0.62, seg=14), smooth=True)
        top = parts.cone_roof(b, I, tx, ty, H + 0.9, 0.68, 1.5, rings=6, n=10, colors=[rainbow[(k + 1) % 6], rainbow[(k + 3) % 6]])
        parts.flag(b, I, tx, ty, top + 0.2, 0.55, color=rainbow[(k + 4) % 6], face=1 if k % 2 == 0 else -1)
    # entrance: arched double door with iron bands, stone steps, side lanterns
    fy = -R - 0.02
    FD = HC(0, fy, 0.0)
    arch = geo.arch_outline(1.5, 2.3, 10)
    b.add(SLOT_FIXED, STONE_DARK, lambda bm: geo.prism(bm, geo.arch_outline(1.9, 2.55, 10), "y", -0.22, 0.1), matrix=FD, bevel=0.04, seg=1, smooth=True)
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.prism(bm, arch, "y", -0.26, -0.02), matrix=FD, bevel=0.025, seg=1, smooth=True)
    def iron(bm):
        for z in (0.5, 1.2, 1.9):
            geo.cube(bm, (0, -0.28, z), (1.46, 0.03, 0.07))
        geo.cube(bm, (0, -0.28, 1.0), (0.03, 0.03, 2.0))
    b.add(SLOT_FIXED, rgb("#3A302B"), iron, matrix=FD)
    b.add(SLOT_FIXED, GOLD, lambda bm: (geo.sphere(bm, (-0.2, -0.3, 1.0), 0.05, 6, 4), geo.sphere(bm, (0.2, -0.3, 1.0), 0.05, 6, 4)), matrix=FD)
    for i in range(5):
        w = 2.4 + i * 0.28
        b.add(SLOT_FIXED, STONE, lambda bm, i=i, w=w: geo.cube(bm, (0, -0.15 - (4 - i) * 0.0 - i * 0.0 - (i) * 0.0, 0.0), (0.0, 0.0, 0.0)), matrix=FD) if False else None
    parts.steps(b, FD, 2.4, n=4, depth=0.3, rise=0.12)
    for sx in (-1.45, 1.45):
        b.add(SLOT_FIXED, rgb("#3A302B"), lambda bm, sx=sx: geo.cylinder(bm, (sx, -0.1, 1.3), (sx, -0.1, 1.75), 0.1, seg=6), matrix=FD)
        b.add(SLOT_FIXED, rgb("#FFE9A8"), lambda bm, sx=sx: geo.sphere(bm, (sx, -0.1, 1.4), 0.07, 6, 4), matrix=FD)
    # windows on two levels around the keep
    for k, a in enumerate((-50, 50, 130, 230, 310, 180)):
        rad = math.radians(a)
        for z in (2.2, 3.6):
            house.window(b, HC(math.sin(rad) * R, -math.cos(rad) * R, z, a), w=0.36, h=0.6, flowers=False, shutters=(k % 2 == 0))
    b.socket("socket_door", (0, fy - 0.5, 0.0))
    b.socket("socket_sign", (1.6, fy - 0.3, 2.4))
    b.socket("socket_chimney", (0, 0, apex))
    b.socket("socket_window_light", (0, fy - 0.2, 3.0))
    return b


# --------------------------------------------------------------------------------------------- far LOD
def far_lod(near):
    """Silhouette from the near model's own bounding box: stone/wall block plus a pyramid-ish roof. <= 300 triangles."""
    return None


ASSETS = {}
for i, v in enumerate("abcdef"):
    ASSETS[f"townhouse-{v}"] = (lambda n, s, v=v: townhouse(n, s, v), 100 + i, dict(wall="#CFE3F2", roof="#2F78E0", accent="#E0402C"))
for v, sd in zip("abcdef", (110, 111, 112, 113, 114, 115)):
    ASSETS[f"barn-{v}"] = (lambda n, s, v=v: barn(n, s, v), sd, dict(wall="#F6E3C4", roof="#A8582E", accent="#E0402C"))
    ASSETS[f"hall-{v}"] = (lambda n, s, v=v: hall(n, s, v), sd + 10, dict(wall="#F5DFA6", roof="#2F78E0", accent="#9A4FBF"))
    ASSETS[f"workshop-{v}"] = (lambda n, s, v=v: workshop(n, s, v), sd + 20, dict(wall="#D8EBC9", roof="#1FB5A8", accent="#FF9A1F"))
    ASSETS[f"library-{v}"] = (lambda n, s, v=v: library(n, s, v), sd + 30, dict(wall="#E8F1F8", roof="#9A4FBF", accent="#2F78E0"))
    ASSETS[f"shop-{v}"] = (lambda n, s, v=v: shop(n, s, v), sd + 40, dict(wall="#F2C9C0", roof="#E0402C", accent="#1FB5A8"))
    ASSETS[f"cabin-{v}"] = (lambda n, s, v=v: cabin(n, s, v), sd + 50, dict(wall="#E8C99A", roof="#8F5E3C", accent="#6AD07A"))
    ASSETS[f"tower-{v}"] = (lambda n, s, v=v: tower(n, s, v), sd + 60, dict(wall="#D9CFC1", roof="#E0402C", accent="#FFCC1F"))
ASSETS["town-hall"] = (lambda n, s: town_hall(n, s), 200, dict(wall="#D9CFC1", roof="#E0402C", accent="#2F78E0"))


def far_from(near_builder_fn, name, seed):
    """Far LOD: re-run the near builder's footprint into plain boxes using the near mesh bounds."""
    pass


def main(only=None, render=True):
    from common.preview import render_views
    for name, (fn, seed, pal) in ASSETS.items():
        if only and name not in only:
            continue
        reset_scene()
        b = fn(name, seed)
        b.finalize()
        tris = b.tri_count()
        # footprint and height from the evaluated mesh (Blender Z up): feeds the manifest
        me = b.mesh.data
        xs = [v.co.x for v in me.vertices]
        ys = [v.co.y for v in me.vertices]
        zs = [v.co.z for v in me.vertices]
        info = dict(name=name, tris=tris, minx=min(xs), maxx=max(xs), miny=min(ys), maxy=max(ys), height=max(zs))
        path = archive_and_export(b, name)
        j, size = inspect_glb(path)
        names = [n["name"] for n in j["nodes"]]
        assert all(s in names for s in ("socket_door", "socket_chimney", "socket_sign")), (name, names)
        info["bytes"] = size
        info["sockets"] = sorted(n for n in names if n.startswith("socket_"))
        if render:
            render_views(b, os.path.join(ROOT, "previews"), name, pal["wall"], pal["roof"], pal["accent"], only=["front34", "side"] if name != "town-hall" else ["front34", "side", "top", "close"])
        # far LOD from the bounding box
        reset_scene()
        fb = Builder(name + "-far", seed)
        w = info["maxx"] - info["minx"]
        d = info["maxy"] - info["miny"]
        h = info["height"]
        cx, cy = (info["maxx"] + info["minx"]) / 2, (info["maxy"] + info["miny"]) / 2
        wall_h = min(h * 0.55, 1.2 * max(1, round(h / 3)))
        fb.add(SLOT_WALL, house.WALL_ALB, lambda bm: geo.cube(bm, (cx, cy, wall_h / 2), (w * 0.86, d * 0.86, wall_h)))
        # roof: gable along the longer axis
        if w >= d:
            fb.add(SLOT_ROOF, grey(0.9), lambda bm: geo.prism(bm, [(cy - d * 0.5, wall_h), (cy + d * 0.5, wall_h), (cy, h * 0.9)], "x", cx - w * 0.5, cx + w * 0.5))
        else:
            fb.add(SLOT_ROOF, grey(0.9), lambda bm: geo.prism(bm, [(cx - w * 0.5, wall_h), (cx + w * 0.5, wall_h), (cx, h * 0.9)], "y", cy - d * 0.5, cy + d * 0.5))
        fb.add(SLOT_FIXED, STONE, lambda bm: geo.cube(bm, (cx + w * 0.3, cy, h * 0.45), (w * 0.12, w * 0.12, h * 0.9)))
        fb.socket("socket_door", (0, info["miny"], 0))
        fb.socket("socket_chimney", (cx + w * 0.3, cy, h))
        fb.socket("socket_sign", (0, info["miny"], 1.1))
        fb.finalize(ao_samples=8)
        info["far_tris"] = fb.tri_count()
        fpath = archive_and_export(fb, name + "-far")
        info["far_bytes"] = os.path.getsize(fpath)
        print("ASSET " + json.dumps(info))


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    main(only=argv or None)
