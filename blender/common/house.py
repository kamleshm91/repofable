"""Reusable house parts. Everything is built for a block centered on (0,0) in plan with its ridge along X, then moved by a matrix."""
import math

from mathutils import Matrix, Vector

from . import geo
from .palette import (FLOWERS, GLASS, GOLD, LEAF, LEAF_LIGHT, SLOT_ACCENT, SLOT_FIXED, SLOT_ROOF, SLOT_WALL,
                      SOIL, STONE, STONE_DARK, WOOD, WOOD_DARK, WOOD_DEEP, grey)

WALL_ALB = grey(0.96)


def roof_slope(b, M, R, r, d, n, u0, u1, Ls, stride, tooth=0.8, lift=0.05, thick=0.05, tail=0.06, span=None):
    """Rows of overlapping scalloped shingles on one roof plane.
    R ridge origin, r ridge direction, d down-slope, n outward normal; u along r, v along d."""
    rng = b.rng
    nrows = max(1, round(Ls / stride))
    st = Ls / nrows

    def P(u, v, dd):
        return R + r * u + d * v + n * dd

    for i in range(nrows):
        vb = Ls - i * st - tail
        vt = max(0.0, vb - st * 1.55)
        phase = (i % 2) * tooth / 2
        bottom = []
        t0, t1 = span(vt) if span else (u0, u1)
        a0, a1 = span(vb) if span else (u0, u1)
        a = a0 - phase - tooth
        while a < a1:
            w = tooth
            for fu, fv in ((0.07, 0), (0.17, tail), (0.83, tail), (0.93, 0)):
                u = min(max(a + fu * w, a0), a1)
                bottom.append((u, vb + fv))
            a += tooth
        clean = []
        for p in bottom:
            if not clean or abs(p[0] - clean[-1][0]) > 1e-4 or abs(p[1] - clean[-1][1]) > 1e-4:
                clean.append(p)
        g = 0.93 + 0.04 * rng.choice((-1, 0, 1)) + (0.03 if i % 2 else 0)

        def build(bm, clean=clean, vt=vt, vb=vb):
            top = [(t0, vt, 0.0), (t1, vt, 0.0)] + [(u, v, lift) for (u, v) in reversed(clean)]
            tv = [bm.verts.new(P(*p)) for p in top]
            bm.faces.new(tv)
            mid = P((t0 + t1) / 2, (vt + vb) / 2, -0.5)
            low = [bm.verts.new(P(u, v, lift - thick)) for (u, v) in reversed(clean)]
            # skirt along the scalloped lower edge and both ends
            up = tv[2:]
            for k in range(len(up) - 1):
                bm.faces.new((up[k], up[k + 1], low[k + 1], low[k]))
            bm.faces.new((tv[0], tv[1], bm.verts.new(P(t1, vt, -thick)), bm.verts.new(P(t0, vt, -thick))))
            bm.faces.new((tv[1], up[0], low[0], bm.verts.new(P(t1, vt, -thick))))
            bm.faces.new((up[-1], tv[0], bm.verts.new(P(t0, vt, -thick)), low[-1]))
            for f in bm.faces:
                geo.orient(f, mid)

        b.add(SLOT_ROOF, grey(g), build, matrix=M, closed=False)


def gable_block(b, M, W, D, H, pitch_deg, ovh=0.14, ovx=0.2, stride=0.36, door=True, name="main", frame=True, tooth=0.8, roof=True, walls=True, trim=True):
    """Foundation, bulging walls, timber, deck, shingles, barge boards, ridge cap. Returns key heights."""
    th = math.tan(math.radians(pitch_deg))
    cs, sn = math.cos(math.radians(pitch_deg)), math.sin(math.radians(pitch_deg))
    td = 0.07
    zr = H + (D / 2) * th + 0.06  # ridge height
    rng = b.rng

    # stone foundation
    b.add(SLOT_FIXED, STONE, lambda bm: geo.cube(bm, (0, 0, 0.11), (W + 0.1, D + 0.1, 0.22)), matrix=M,
          bevel=0.04, seg=1, smooth=True, noise=0.05)
    walls_on = walls
    # walls: subdivided box, bulged a little and jittered so nothing is a perfect box
    def walls(bm):
        geo.cube(bm, (0, 0, H / 2), (W, D, H))
        import bmesh
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2 if frame else 1, use_grid_fill=True)
        for v in bm.verts:
            t = 1 - (2 * v.co.z / H - 1) ** 2
            v.co.x *= 1 + 0.012 * t
            v.co.y *= 1 + 0.02 * t
            v.co += Vector(((rng.random() - 0.5) * 0.012, (rng.random() - 0.5) * 0.012, (rng.random() - 0.5) * 0.008))
    if walls_on:
        b.add(SLOT_WALL, WALL_ALB, walls, matrix=M, bevel=0.06, seg=1, smooth=True, noise=0.025)
    # gable triangles (wall color) under the roof
    apex = zr - 0.12
    if roof:
      b.add(SLOT_WALL, WALL_ALB,
            lambda bm: geo.prism(bm, [(-D / 2, H - 0.02), (D / 2, H - 0.02), (0, apex)], "x", -W / 2 + 0.01, W / 2 - 0.01),
            matrix=M, bevel=0.03, seg=1, smooth=True, noise=0.025)

    # timber: corner posts, top plates, sill band, gable king post and braces
    def posts(bm):
        for sx in (-1, 1):
            for sy in (-1, 1):
                geo.cube(bm, (sx * W / 2, sy * D / 2, H / 2 + 0.02), (0.13, 0.13, H - 0.02))
    if trim:
        b.add(SLOT_FIXED, WOOD, posts, matrix=M, bevel=0.03, seg=1, smooth=True)

    def plates(bm):
        for sy in (-1, 1):
            geo.cube(bm, (0, sy * D / 2, H - 0.07), (W + 0.12, 0.11, 0.13))
        for sx in (-1, 1):
            geo.cube(bm, (sx * W / 2, 0, H - 0.07), (0.11, D + 0.12, 0.13))
    if frame and trim:
        b.add(SLOT_FIXED, WOOD, plates, matrix=M)

    def gable_frame(bm):
        for sx in (-1, 1):
            x = sx * (W / 2 + 0.005)
            nrm = (sx, 0, 0)
            geo.beam(bm, (x, 0, H - 0.01), (x, 0, apex - 0.02), 0.1, 0.07, nrm)
            for sy in (-1, 1):
                geo.beam(bm, (x, sy * (D / 2 - 0.06), H - 0.01), (x, sy * 0.1, H + (apex - H) * 0.6), 0.08, 0.06, nrm)
    if frame and roof and trim:
        b.add(SLOT_FIXED, WOOD_DARK, gable_frame, matrix=M)

    # roof deck (two thick slabs) and shingle rows
    for s in ((-1, 1) if roof else ()):
        d = Vector((0, s * cs, -sn))
        n = Vector((0, s * sn, cs))
        R = Vector((0, 0, zr))
        Ls = (D / 2 + ovh) / cs
        ctr = R + d * (Ls / 2) + n * (-td / 2)
        b.add(SLOT_ROOF, grey(0.75),
              lambda bm, ctr=ctr, d=d, n=n, Ls=Ls: geo.slab(bm, ctr, (1, 0, 0), d, n, (W + 2 * ovx, Ls, td)),
              matrix=M)
        roof_slope(b, M, R, Vector((1, 0, 0)), d, n, -(W / 2 + ovx), W / 2 + ovx, Ls, stride, tooth=tooth)
        # eave fascia and barge boards
        def fascia(bm, R=R, d=d, n=n, Ls=Ls):
            geo.slab(bm, R + d * (Ls - 0.03) + n * (-0.04), (1, 0, 0), d, n, (W + 2 * ovx + 0.04, 0.05, 0.1))
            for sx in (-1, 1):
                geo.slab(bm, R + d * (Ls / 2) + n * 0.04 + Vector((sx * (W / 2 + ovx), 0, 0)), (1, 0, 0), d, n,
                         (0.05, Ls + 0.02, 0.11))
        b.add(SLOT_FIXED, WOOD_DARK, fascia, matrix=M)
    # ridge cap
    if roof:
      b.add(SLOT_ROOF, grey(0.78),
          lambda bm: geo.cylinder(bm, (-(W / 2 + ovx) - 0.02, 0, zr + 0.02), (W / 2 + ovx + 0.02, 0, zr + 0.02), 0.1, seg=6),
          matrix=M, smooth=True)
    return dict(zr=zr, apex=apex, th=th, cs=cs, sn=sn, H=H, W=W, D=D)


# -- openings and small details (built facing -Y at the origin, placed by matrix) ----------------------

def at(x, y, z, rot_z=0.0):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot_z), 4, "Z")


def door(b, M, w=0.5, h=0.92):
    """Round-top door in a timber arch, recessed, with planks, a handle and a stone step."""
    fr = geo.arch_outline(w + 0.2, h + 0.1, 7)
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.prism(bm, fr, "y", -0.075, 0.03), matrix=M, bevel=0.03, seg=1, smooth=True)
    arch = geo.arch_outline(w, h, 7)
    b.add(SLOT_ACCENT, grey(0.9), lambda bm: geo.prism(bm, arch, "y", -0.1, -0.02), matrix=M, bevel=0.012, seg=1, smooth=True)

    def planks(bm):
        for x in (-w / 6, w / 6):
            geo.cube(bm, (x, -0.104, h * 0.42), (0.022, 0.014, h * 0.78))
        geo.cube(bm, (0, -0.104, h * 0.3), (w * 0.95, 0.014, 0.025))
    b.add(SLOT_FIXED, WOOD_DEEP, planks, matrix=M)
    b.add(SLOT_FIXED, GOLD, lambda bm: geo.sphere(bm, (w * 0.3, -0.125, h * 0.45), 0.03, 5, 3), matrix=M)
    b.add(SLOT_FIXED, STONE, lambda bm: geo.cube(bm, (0, -0.2, 0.05), (w + 0.5, 0.42, 0.1)), matrix=M, bevel=0.035, seg=2, smooth=True, noise=0.04)


def window(b, M, w=0.56, h=0.52, flowers=True, shutters=True, round_top=False):
    rng = b.rng
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (0, -0.012, 0), (w + 0.14, 0.09, h + 0.14)), matrix=M, bevel=0.025, seg=1, smooth=True)
    b.add(SLOT_FIXED, GLASS, lambda bm: geo.cube(bm, (0, -0.075, 0), (w, 0.03, h)), matrix=M)

    def mullions(bm):
        geo.cube(bm, (0, -0.095, 0), (0.035, 0.03, h))
        geo.cube(bm, (0, -0.095, 0), (w, 0.03, 0.035))
    b.add(SLOT_FIXED, WOOD, mullions, matrix=M)
    b.add(SLOT_FIXED, WOOD, lambda bm: geo.cube(bm, (0, -0.1, -h / 2 - 0.09), (w + 0.26, 0.16, 0.05)), matrix=M)
    if shutters:
        def sh(bm):
            for sx in (-1, 1):
                geo.cube(bm, (sx * (w / 2 + 0.2), -0.065, 0), (0.22, 0.04, h + 0.1))
        b.add(SLOT_ACCENT, grey(0.9), sh, matrix=M)
    if flowers:
        zb = -h / 2 - 0.2
        b.add(SLOT_FIXED, WOOD_DARK, lambda bm: geo.cube(bm, (0, -0.14, zb), (w + 0.1, 0.17, 0.14)), matrix=M)
        b.add(SLOT_FIXED, LEAF, lambda bm: geo.sphere(bm, (0, -0.14, zb + 0.1), ((w + 0.06) / 2, 0.1, 0.08), 7, 3), matrix=M, smooth=True)
        for k in range(3):
            col = rng_choice(b)
            x = (k - 1) * (w / 3.4)
            b.add(SLOT_FIXED, col, lambda bm, x=x: geo.sphere(bm, (x, -0.17, zb + 0.2), 0.045, 5, 3), matrix=M, smooth=True)


def rng_choice(b):
    return b.rng.choice(FLOWERS)


def chimney_stack(b, M, x, y, z0, z1, wx=0.42, wy=0.42):
    b.add(SLOT_FIXED, STONE, lambda bm: geo.cube(bm, (x, y, (z0 + z1) / 2), (wx, wy, z1 - z0)), matrix=M, bevel=0.04, seg=2, smooth=True, noise=0.06)
    def courses(bm):
        for i in range(1, 5):
            z = z0 + (z1 - z0) * i / 5
            geo.cube(bm, (x, y, z), (wx + 0.04, wy + 0.04, 0.025))
    b.add(SLOT_FIXED, STONE_DARK, courses, matrix=M)
    b.add(SLOT_FIXED, STONE_DARK, lambda bm: geo.cube(bm, (x, y, z1 + 0.04), (wx + 0.1, wy + 0.1, 0.09)), matrix=M, bevel=0.025, seg=1, smooth=True)
    b.add(SLOT_FIXED, (0.02, 0.018, 0.016), lambda bm: geo.cube(bm, (x, y, z1 + 0.085), (wx - 0.1, wy - 0.1, 0.02)), matrix=M)
    return z1 + 0.09
