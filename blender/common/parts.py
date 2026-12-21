"""More building parts: hip roofs, cone roofs, crenellations, awnings, columns, log walls, steps, flags, props."""
import math

import bmesh
from mathutils import Matrix, Vector

from . import geo
from .house import WALL_ALB, at, roof_slope
from .palette import (GOLD, SLOT_ACCENT, SLOT_FIXED, SLOT_ROOF, SLOT_WALL, SOIL, STONE, STONE_DARK, WOOD, WOOD_DARK,
                      WOOD_DEEP, grey, rgb)


def hip_roof(b, M, W, D, zbase, pitch_deg, ovh=0.16, stride=0.36, tooth=0.8):
    """Four-sided hip roof over a W x D (W >= D) footprint whose walls end at zbase. Returns the ridge height."""
    cs, sn = math.cos(math.radians(pitch_deg)), math.sin(math.radians(pitch_deg))
    th = math.tan(math.radians(pitch_deg))
    RL = max(0.0, W - D)
    zr = zbase + (D / 2) * th + 0.06
    Ls = (D / 2 + ovh) / cs
    ze = zr - Ls * sn
    hx, hy = W / 2 + ovh, D / 2 + ovh

    def deck(bm):
        e = [bm.verts.new(v) for v in ((-hx, -hy, ze), (hx, -hy, ze), (hx, hy, ze), (-hx, hy, ze))]
        t0 = bm.verts.new((-RL / 2, 0, zr - 0.07))
        t1 = bm.verts.new((RL / 2, 0, zr - 0.07)) if RL > 0.01 else t0
        bm.faces.new(e[::-1])
        bm.faces.new((e[0], e[1], t1, t0))
        bm.faces.new((e[2], e[3], t0, t1))
        bm.faces.new((e[1], e[2], t1))
        bm.faces.new((e[3], e[0], t0))
    b.add(SLOT_ROOF, grey(0.75), deck, matrix=M)
    for s in (-1, 1):  # long sides
        d = Vector((0, s * cs, -sn))
        n = Vector((0, s * sn, cs))
        roof_slope(b, M, Vector((0, 0, zr)), Vector((1, 0, 0)), d, n, -hx, hx, Ls, stride, tooth=tooth,
                   span=lambda v: (-(RL / 2 + v * cs), RL / 2 + v * cs))
    for s in (-1, 1):  # hip ends
        d = Vector((s * cs, 0, -sn))
        n = Vector((s * sn, 0, cs))
        roof_slope(b, M, Vector((s * RL / 2, 0, zr)), Vector((0, 1, 0)), d, n, -hy, hy, Ls, stride, tooth=tooth,
                   span=lambda v: (-(v * cs), v * cs))
    b.add(SLOT_ROOF, grey(0.8), lambda bm: geo.cylinder(bm, (-RL / 2 - 0.02, 0, zr + 0.02), (RL / 2 + 0.02, 0, zr + 0.02), 0.09, seg=6), matrix=M, smooth=True)
    return zr


def pyramid_roof(b, M, cx, cy, z0, half, pitch_deg, ovh=0.12):
    """Square pyramid roof (towers, cupolas). Returns the apex height."""
    h = (half + ovh) * math.tan(math.radians(pitch_deg))
    hw = half + ovh
    def build(bm):
        e = [bm.verts.new(v) for v in ((cx - hw, cy - hw, z0), (cx + hw, cy - hw, z0), (cx + hw, cy + hw, z0), (cx - hw, cy + hw, z0))]
        a = bm.verts.new((cx, cy, z0 + h))
        bm.faces.new(e[::-1])
        for i in range(4):
            bm.faces.new((e[i], e[(i + 1) % 4], a))
    b.add(SLOT_ROOF, grey(0.9), build, matrix=M, bevel=0.02, seg=1, smooth=False)
    return z0 + h


def cone_roof(b, M, cx, cy, z0, r0, height, rings=9, n=14, colors=None, slot=SLOT_ROOF, tail=0.09, lift=0.045):
    """A scaled cone roof: rings of overlapping scalloped bands from the eave up. `colors` cycles a palette (fixed slot)."""
    step = height / rings
    def rad(h):
        return max(0.0, r0 * (1 - h / height))
    for i in range(rings):
        hb = i * step + tail
        ht = min(height, hb + step * 1.55)
        col = colors[i % len(colors)] if colors else grey(0.88 + 0.06 * (i % 2))
        def build(bm, hb=hb, ht=ht):
            top, bot = [], []
            for k in range(n):
                for sub in range(2):
                    a = 2 * math.pi * (k + sub * 0.5) / n
                    ca, sa = math.cos(a), math.sin(a)
                    rt = rad(ht)
                    top.append(bm.verts.new((cx + ca * rt, cy + sa * rt, z0 + ht)))
                    # notch (higher) at sub 0, tooth tip (lower, further out) at sub 1
                    hh = hb if sub == 0 else hb - tail
                    rb = rad(hh) + lift
                    bot.append(bm.verts.new((cx + ca * rb, cy + sa * rb, z0 + hh)))
            m = len(top)
            for k in range(m):
                f = bm.faces.new((top[k], top[(k + 1) % m], bot[(k + 1) % m], bot[k]))
                geo.orient(f, (cx, cy, z0 + (hb + ht) / 2 - 0.0))  # away from the axis... fixed below
            # faces must point away from the axis, not from a point on it: flip any that point inward
            for f in bm.faces:
                c = f.calc_center_median()
                outward = Vector((c.x - cx, c.y - cy, 0))
                if f.normal.dot(outward) < 0:
                    f.normal_flip()
        b.add(SLOT_FIXED if colors else slot, col, build, matrix=M, closed=False)
    top_h = height
    apex = lambda bm: geo.cylinder(bm, (cx, cy, z0 + top_h - 0.05), (cx, cy, z0 + top_h + 0.35), 0.05, 0.0, seg=6)
    b.add(SLOT_FIXED, GOLD, apex, matrix=M, smooth=True)
    return z0 + height


def crenellations(b, M, cx, cy, z, r, count=12, h=0.28, w=0.3, color=STONE):
    def build(bm):
        for k in range(count):
            a = 2 * math.pi * k / count
            c = Vector((cx + math.cos(a) * r, cy + math.sin(a) * r, z + h / 2))
            t = Vector((-math.sin(a), math.cos(a), 0))
            rr = Vector((math.cos(a), math.sin(a), 0))
            geo.slab(bm, c, t, rr, (0, 0, 1), (w, 0.2, h))
    b.add(SLOT_FIXED, color, build, matrix=M, bevel=0.025, seg=1, smooth=True, noise=0.05)


def awning(b, M, w, depth=0.55, stripes=6, drop=0.28):
    """Striped awning facing -Y at the origin: sloped canvas of alternating accent/cream strips, with a scalloped valance."""
    cw = w / stripes
    for i in range(stripes):
        x0 = -w / 2 + i * cw
        def strip(bm, x0=x0):
            v = [bm.verts.new(p) for p in ((x0, 0.0, 0.0), (x0 + cw, 0.0, 0.0), (x0 + cw, -depth, -drop), (x0, -depth, -drop))]
            bm.faces.new(v)
            t = [bm.verts.new(p) for p in ((x0, 0.0, -0.02), (x0 + cw, 0.0, -0.02), (x0 + cw, -depth, -drop - 0.02), (x0, -depth, -drop - 0.02))]
            bm.faces.new(t[::-1])
            for k in range(4):
                bm.faces.new((v[k], v[(k + 1) % 4], t[(k + 1) % 4], t[k]))
        if i % 2 == 0:
            b.add(SLOT_ACCENT, grey(0.92), strip, matrix=M)
        else:
            b.add(SLOT_FIXED, rgb("#FFF4DC"), strip, matrix=M)
    b.add(SLOT_FIXED, WOOD_DARK, lambda bm: geo.cube(bm, (0, -depth - 0.02, -drop - 0.03), (w, 0.04, 0.05)), matrix=M)


def columns(b, M, xs, y, z0, z1, r=0.075):
    def build(bm):
        for x in xs:
            geo.cylinder(bm, (x, y, z0), (x, y, z1), r, seg=10)
            geo.cube(bm, (x, y, z0 + 0.04), (r * 2.8, r * 2.8, 0.08))
            geo.cube(bm, (x, y, z1 - 0.04), (r * 2.8, r * 2.8, 0.08))
    b.add(SLOT_FIXED, rgb("#EDE4D3"), build, matrix=M, bevel=0.012, seg=1, smooth=True)


def steps(b, M, w, n=3, depth=0.22, rise=0.1, y0=0.0):
    def build(bm):
        for i in range(n):
            geo.cube(bm, (0, y0 - depth * (i + 0.5) * 1.0 - 0.0, rise * (n - i) / 2), (w + 0.1 * (n - i) * 0.4, depth * (i + 1) * 0.0 + depth, rise * (n - i)))
    b.add(SLOT_FIXED, STONE, build, matrix=M, bevel=0.025, seg=1, smooth=True, noise=0.05)


def flag(b, M, x, y, z, height=0.9, color=None, face=1):
    b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: geo.cylinder(bm, (x, y, z), (x, y, z + height), 0.018, seg=5), matrix=M)
    def cloth(bm):
        pts = [(0, 0), (0.42, -0.04), (0.4, -0.3), (0, -0.3)]
        v = [bm.verts.new((x + face * px, y, z + height + py)) for px, py in pts]
        bm.faces.new(v)
        w = [bm.verts.new((x + face * px, y + 0.01, z + height + py)) for px, py in pts]
        bm.faces.new(w[::-1])
        for k in range(4):
            bm.faces.new((v[k], v[(k + 1) % 4], w[(k + 1) % 4], w[k]))
    b.add(SLOT_ACCENT if color is None else SLOT_FIXED, grey(0.92) if color is None else color, cloth, matrix=M)


def log_wall_box(b, M, W, D, H, rows=6, r=0.1):
    """Horizontal logs stacked into a cabin box; the ends overhang at the corners like notched logs."""
    step = H / rows
    def build(bm):
        for i in range(rows):
            z = step * (i + 0.5)
            alt = (i % 2) * 0.5
            geo.cylinder(bm, (-W / 2 - 0.1, -D / 2 + 0.0, z), (W / 2 + 0.1, -D / 2 + 0.0, z), r, seg=8)
            geo.cylinder(bm, (-W / 2 - 0.1, D / 2, z), (W / 2 + 0.1, D / 2, z), r, seg=8)
            geo.cylinder(bm, (-W / 2, -D / 2 - 0.1, z + step * 0.0), (-W / 2, D / 2 + 0.1, z), r, seg=8)
            geo.cylinder(bm, (W / 2, -D / 2 - 0.1, z), (W / 2, D / 2 + 0.1, z), r, seg=8)
    for i in range(2):
        b.add(SLOT_WALL, grey(0.95 - i * 0.05), build if i == 0 else (lambda bm: None), matrix=M, smooth=True, noise=0.03)
    b.add(SLOT_WALL, grey(0.9), lambda bm: geo.cube(bm, (0, 0, H / 2), (W - 0.1, D - 0.1, H)), matrix=M)


def prop_barrel(b, M, x, y):
    def build(bm):
        geo.cylinder(bm, (x, y, 0.0), (x, y, 0.34), 0.13, seg=10)
        geo.sphere(bm, (x, y, 0.17), (0.15, 0.15, 0.2), 10, 6)
    b.add(SLOT_FIXED, WOOD, build, matrix=M, smooth=True)
    b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: geo.cylinder(bm, (x, y, 0.11), (x, y, 0.13), 0.152, seg=10), matrix=M)
    b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: geo.cylinder(bm, (x, y, 0.23), (x, y, 0.25), 0.152, seg=10), matrix=M)


def prop_crate(b, M, x, y, s=0.26, rot=0.0):
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (0, 0, s / 2), (s, s, s)), matrix=M @ Matrix.Translation((x, y, 0)) @ Matrix.Rotation(rot, 4, "Z"), bevel=0.02, seg=1, smooth=True)


def prop_sign(b, M, x, y, z):
    """Hanging signboard on a bracket, facing -Y. The board is an accent-slot blank the app can write on."""
    b.add(SLOT_FIXED, WOOD_DARK, lambda bm: geo.cube(bm, (x - 0.22, y, z + 0.17), (0.5, 0.03, 0.03)), matrix=M)
    b.add(SLOT_ACCENT, grey(0.9), lambda bm: geo.cube(bm, (x - 0.3, y - 0.02, z), (0.34, 0.04, 0.22)), matrix=M, bevel=0.015, seg=1, smooth=True)
    b.add(SLOT_FIXED, WOOD_DEEP, lambda bm: (geo.cylinder(bm, (x - 0.42, y, z + 0.16), (x - 0.42, y, z + 0.1), 0.006, seg=4), geo.cylinder(bm, (x - 0.18, y, z + 0.16), (x - 0.18, y, z + 0.1), 0.006, seg=4)), matrix=M)
