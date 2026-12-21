"""
Builds the RepoFable building kit and exports it as one GLB.

Run:  blender --background --python tools/blender/build_kit.py -- public/models/kit.glb

Every piece is modelled in three.js axes (x right, y up, z toward the viewer) in a unit box, and
converted to Blender's Z-up space only when vertices are created; the glTF exporter converts back.
Pieces are scaled non-uniformly at runtime, so they are designed around the unit box:
  body        x,z in [-0.5, 0.5], y in [-0.5, 0.5]   (stands on the ground when y is shifted up by half its height)
  roof_*      x,z in [-0.5, 0.5], y in [0, 1]        (base on the body's top)
  chimney     x,z in [-0.5, 0.5], y in [0, 1]
  window,door x in [-0.5, 0.5], y in [0, 1] / [-0.5, 0.5], facing +z, a few hundredths deep
  awning, clock_tower: see the functions below

Ambient occlusion is baked into vertex colors by casting rays against the piece itself plus
stand-in occluders (the ground, the walls under a roof), then multiplied with the piece's own
base color. Everything is deterministic: same script, same bytes.
"""
import math
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

AO_SAMPLES = 32
AO_DISTANCE = 0.45
AO_STRENGTH = 0.5


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_color):
    h = hex_color.lstrip("#")
    return tuple(srgb_to_linear(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4))


def to_blender(x, y, z):
    # three.js (x, y, z) to Blender (x, -z, y): a rotation, so face winding is preserved.
    return (x, -z, y)


class Piece:
    """A mesh under construction, in three.js coordinates."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        # Linear rgb per face, keyed by the face itself: bmesh reuses freed slots, so creation order is not polygon order.
        self.face_colors = {}

    def v(self, x, y, z):
        return self.bm.verts.new(to_blender(x, y, z))

    def face(self, verts, color):
        f = self.bm.faces.new(verts)
        self.face_colors[f] = hex_to_linear(color)
        return f

    def quad(self, a, b, c, d, color):
        return self.face([self.v(*a), self.v(*b), self.v(*c), self.v(*d)], color)

    def tri(self, a, b, c, color):
        return self.face([self.v(*a), self.v(*b), self.v(*c)], color)


def box(piece, x0, x1, y0, y1, z0, z1, color, bottom=True):
    """Adds an axis-aligned box (faces outward)."""
    p = piece
    p.quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), color)  # +z
    p.quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), color)  # -z
    p.quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), color)  # +x
    p.quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), color)  # -x
    p.quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), color)  # +y
    if bottom:
        p.quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), color)  # -y


WHITE = "#ffffff"
WOOD = "#b9835a"
GLASS = "#8fc9e6"
CREAM = "#f3ead8"
TIMBER = "#6f4a2e"
STONE = "#b4a898"


def make_body():
    """A softly bevelled box with timber framing: stone plinth, four corner posts and an eave beam.

    The trim sits a hair proud of the walls and is baked in dark wood and stone colors; the instance
    tint (a cream plaster) only lightens the walls, so the frame always reads as a darker timber.
    """
    p = Piece("body")
    bmesh.ops.create_cube(p.bm, size=1.0)
    bmesh.ops.bevel(p.bm, geom=list(p.bm.edges), offset=0.045, segments=1, affect="EDGES")
    for f in p.bm.faces:
        p.face_colors[f] = hex_to_linear(WHITE)
    e = 0.014  # how far the trim stands out of the wall
    post = 0.075
    for sx in (-1, 1):
        for sz in (-1, 1):
            x0, x1 = (-0.5 - e, -0.5 + post) if sx < 0 else (0.5 - post, 0.5 + e)
            z0, z1 = (-0.5 - e, -0.5 + post) if sz < 0 else (0.5 - post, 0.5 + e)
            box(p, x0, x1, -0.5, 0.5, z0, z1, TIMBER)
    box(p, -0.5 - e, 0.5 + e, -0.5, -0.5 + 0.07, -0.5 - e, 0.5 + e, STONE)  # plinth
    box(p, -0.5 - e, 0.5 + e, 0.5 - 0.09, 0.5, -0.5 - e, 0.5 + e, TIMBER)  # eave beam
    return p, ["ground"]


ROWS = 4
COLS = 3


def tile_shade(row, col):
    """Alternating courses with staggered columns, so a slope reads as laid tiles instead of one flat color."""
    shade = (1.0, 0.9, 0.96)[(row * 2 + col + (row % 2)) % 3]
    return "#" + "".join(f"{round(255 * shade):02x}" for _ in range(3))


def tiled_slope(p, bl, br, tr, tl):
    """A quad split into ROWS x COLS tiles; corners are bottom-left, bottom-right, top-right, top-left."""
    def lerp(a, b, t):
        return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

    for r in range(ROWS):
        t0, t1 = r / ROWS, (r + 1) / ROWS
        lo_l, lo_r = lerp(bl, tl, t0), lerp(br, tr, t0)
        hi_l, hi_r = lerp(bl, tl, t1), lerp(br, tr, t1)
        for c in range(COLS):
            u0, u1 = c / COLS, (c + 1) / COLS
            p.quad(lerp(lo_l, lo_r, u0), lerp(lo_l, lo_r, u1), lerp(hi_l, hi_r, u1), lerp(hi_l, hi_r, u0), tile_shade(r, c))


def make_roof_gable():
    p = Piece("roof_gable")
    tiled_slope(p, (-0.5, 0, 0.5), (0.5, 0, 0.5), (0.5, 1, 0), (-0.5, 1, 0))  # front slope
    tiled_slope(p, (0.5, 0, -0.5), (-0.5, 0, -0.5), (-0.5, 1, 0), (0.5, 1, 0))  # back slope
    p.tri((0.5, 0, 0.5), (0.5, 0, -0.5), (0.5, 1, 0), CREAM)  # +x gable end
    p.tri((-0.5, 0, -0.5), (-0.5, 0, 0.5), (-0.5, 1, 0), CREAM)  # -x gable end
    p.quad((-0.5, 0, -0.5), (0.5, 0, -0.5), (0.5, 0, 0.5), (-0.5, 0, 0.5), WHITE)  # underside
    return p, ["walls"]


def make_roof_hip():
    p = Piece("roof_hip")
    k = 0.22  # half length of the ridge
    tiled_slope(p, (-0.5, 0, 0.5), (0.5, 0, 0.5), (k, 1, 0), (-k, 1, 0))
    tiled_slope(p, (0.5, 0, -0.5), (-0.5, 0, -0.5), (-k, 1, 0), (k, 1, 0))
    p.tri((0.5, 0, 0.5), (0.5, 0, -0.5), (k, 1, 0), "#e6e6e6")
    p.tri((-0.5, 0, -0.5), (-0.5, 0, 0.5), (-k, 1, 0), "#e6e6e6")
    p.quad((-0.5, 0, -0.5), (0.5, 0, -0.5), (0.5, 0, 0.5), (-0.5, 0, 0.5), WHITE)
    return p, ["walls"]


def make_roof_cone(sides=8):
    p = Piece("roof_cone")
    ring = [(0.5 * math.cos(2 * math.pi * i / sides), 0, 0.5 * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    apex = (0, 1, 0)
    for i in range(sides):
        a, b = ring[i], ring[(i + 1) % sides]
        p.tri(b, a, apex, WHITE if i % 2 == 0 else "#e6e6e6")
    p.face([p.v(*pt) for pt in reversed(ring)], WHITE)
    return p, ["walls"]


def make_roof_flat():
    p = Piece("roof_flat")
    # A low parapet: outer slab with a recessed center. Height 1 maps to the parapet height at runtime.
    t = 0.12
    box(p, -0.5, 0.5, 0, 1, -0.5, -0.5 + t, WHITE)
    box(p, -0.5, 0.5, 0, 1, 0.5 - t, 0.5, WHITE)
    box(p, -0.5, -0.5 + t, 0, 1, -0.5 + t, 0.5 - t, WHITE)
    box(p, 0.5 - t, 0.5, 0, 1, -0.5 + t, 0.5 - t, WHITE)
    box(p, -0.5 + t, 0.5 - t, 0, 0.35, -0.5 + t, 0.5 - t, CREAM)  # the roof floor, lower than the rim
    return p, ["walls"]


def make_roof_dome(rings=3, sides=8):
    p = Piece("roof_dome")
    pts = []
    for r in range(rings + 1):
        a = (math.pi / 2) * r / rings
        pts.append((0.5 * math.cos(a), math.sin(a)))
    grid = []
    for ring, (radius, y) in enumerate(pts):
        row = [(radius * math.cos(2 * math.pi * i / sides), y, radius * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
        grid.append(row)
    for ring in range(rings):
        for i in range(sides):
            j = (i + 1) % sides
            a, b = grid[ring][i], grid[ring][j]
            c, d = grid[ring + 1][j], grid[ring + 1][i]
            if ring == rings - 1:
                p.tri(b, a, (0, 1, 0), WHITE)
            else:
                p.quad(b, a, d, c, WHITE)
    p.face([p.v(*pt) for pt in reversed(grid[0])], WHITE)
    return p, ["walls"]


def make_dormer():
    """A small window box (walls only; the town adds a roof_gable over it so it takes the roof color). Front face at z=0, running back to z=-1 into the roof slope it sits on."""
    p = Piece("dormer")
    box(p, -0.5, 0.5, 0, 0.55, -1, 0, WHITE, bottom=False)
    box(p, -0.3, 0.3, 0.1, 0.46, 0, 0.03, GLASS, bottom=False)  # window
    box(p, -0.03, 0.03, 0.1, 0.46, 0.03, 0.05, WHITE, bottom=False)  # mullion
    return p, []


def make_porch():
    """A front porch without its roof: stone step, two timber posts and a beam. Runs from the wall (z=0) out to z=1; the town adds a roof_gable on the beam at y=0.72."""
    p = Piece("porch")
    box(p, -0.5, 0.5, 0, 0.05, 0, 1, STONE)
    for sx in (-1, 1):
        box(p, sx * 0.44 - 0.04, sx * 0.44 + 0.04, 0.05, 0.7, 0.88, 0.96, TIMBER)
    box(p, -0.5, 0.5, 0.66, 0.72, 0, 1.0, TIMBER, bottom=True)  # beam under the canopy
    return p, []


def make_chimney():
    p = Piece("chimney")
    box(p, -0.35, 0.35, 0, 0.85, -0.35, 0.35, "#9c8f84")
    box(p, -0.5, 0.5, 0.85, 1.0, -0.5, 0.5, "#7d7168")  # cap
    return p, ["walls"]


def make_window():
    p = Piece("window")
    d = 0.1
    box(p, -0.5, 0.5, 0, 1, 0, d, WHITE, bottom=False)  # frame block
    # Glass pane sits slightly proud of the frame, so it reads as a different surface.
    box(p, -0.34, 0.34, 0.14, 0.86, d, d + 0.03, GLASS, bottom=False)
    box(p, -0.03, 0.03, 0.14, 0.86, d + 0.03, d + 0.05, WHITE, bottom=False)  # mullion
    return p, []


def make_door(arc_segments=6):
    p = Piece("door")
    d = 0.1
    pts = [(-0.5, 0), (0.5, 0)]
    for i in range(arc_segments + 1):
        a = math.pi * i / arc_segments
        pts.append((0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)))
    # Front face fan from the base middle, then a back face and a rim, all flat colored.
    front = [(x, y, d) for x, y in pts]
    back = [(x, y, 0) for x, y in pts]
    center_front = (0, 0.45, d)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        p.tri(center_front, front[i], front[j], WOOD)
        p.quad(back[i], back[j], front[j], front[i], "#8f5e3c")
    return p, []


def make_awning(stripes=6):
    p = Piece("awning")
    for i in range(stripes):
        x0 = -0.5 + i / stripes
        x1 = -0.5 + (i + 1) / stripes
        color = WHITE if i % 2 == 0 else CREAM
        # Wound so the faces point up and out (the first version faced down and was culled from above).
        p.quad((x0, 0.0, 1.0), (x1, 0.0, 1.0), (x1, 0.6, 0.0), (x0, 0.6, 0.0), color)  # sloped cloth
        p.quad((x0, -0.12, 1.0), (x1, -0.12, 1.0), (x1, 0.0, 1.0), (x0, 0.0, 1.0), color)  # front valance
    p.tri((-0.5, 0.6, 0.0), (-0.5, 0.0, 0.0), (-0.5, 0.0, 1.0), CREAM)
    p.tri((0.5, 0.6, 0.0), (0.5, 0.0, 1.0), (0.5, 0.0, 0.0), CREAM)
    return p, []


RAINBOW = ["#e5484d", "#f29e38", "#f5d142", "#6ad07a", "#4a90e2", "#8e5a8c"]


def make_castle_tower(sides=12):
    """A round stone tower with battlements and a rainbow cone roof, after the reference town's keep."""
    p = Piece("castle_tower")

    def ring(radius, y):
        return [(radius * math.cos(2 * math.pi * i / sides), y, radius * math.sin(2 * math.pi * i / sides)) for i in range(sides)]

    base, top = ring(0.5, 0.0), ring(0.5, 0.6)
    for i in range(sides):
        j = (i + 1) % sides
        p.quad(base[j], base[i], top[i], top[j], "#f1e6d0" if i % 2 == 0 else "#e8dcc4")
    # Battlements: a merlon on every other side of the rim.
    for i in range(0, sides, 2):
        a = 2 * math.pi * (i + 0.5) / sides
        cx, cz = 0.5 * math.cos(a), 0.5 * math.sin(a)
        box(p, cx - 0.07, cx + 0.07, 0.6, 0.72, cz - 0.07, cz + 0.07, "#c9bdaa")
    # Rainbow cone: one color per sector, six bands around the roof.
    eave = ring(0.56, 0.62)
    apex = (0, 1.0, 0)
    for i in range(sides):
        j = (i + 1) % sides
        p.tri(eave[j], eave[i], apex, RAINBOW[(i * len(RAINBOW)) // sides])
    p.face([p.v(*pt) for pt in reversed(eave)], "#8f7a66")
    # A flag pole and pennant on the apex.
    box(p, -0.012, 0.012, 1.0, 1.1, -0.012, 0.012, "#7d7168")
    p.tri((0.0, 1.1, 0.0), (0.0, 1.04, 0.0), (0.18, 1.07, 0.0), "#e5484d")
    p.tri((0.0, 1.04, 0.0), (0.0, 1.1, 0.0), (0.18, 1.07, 0.0), "#e5484d")
    return p, []


def add_ico(p, center, radii, color, subdivisions=2):
    """An icosphere stretched to `radii`, shaded a little lighter toward the top so foliage has volume before lights are applied."""
    from mathutils import Matrix

    cx, cy, cz = center
    m = Matrix.Translation(Vector(to_blender(cx, cy, cz))) @ Matrix.Diagonal(Vector((radii[0], radii[2], radii[1], 1.0)))
    made = bmesh.ops.create_icosphere(p.bm, subdivisions=subdivisions, radius=1.0, matrix=m)
    faces = {f for v in made["verts"] for f in v.link_faces}
    base = hex_to_linear(color)
    for f in faces:
        f.normal_update()
        shade = 0.82 + 0.18 * max(0.0, f.normal.z)  # Blender z is up
        p.face_colors[f] = tuple(c * shade for c in base)


def prism(p, cx, cz, radius, y0, y1, color, sides=6):
    ring0 = [(cx + radius * math.cos(2 * math.pi * i / sides), y0, cz + radius * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    ring1 = [(x, y1, z) for x, _, z in ring0]
    for i in range(sides):
        j = (i + 1) % sides
        p.quad(ring0[j], ring0[i], ring1[i], ring1[j], color)
    p.face([p.v(*pt) for pt in reversed(ring1)][::-1], color)


def cone(p, cx, cz, radius, y0, y1, color, sides=8):
    ring = [(cx + radius * math.cos(2 * math.pi * i / sides), y0, cz + radius * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    for i in range(sides):
        j = (i + 1) % sides
        p.tri(ring[j], ring[i], (cx, y1, cz), color if i % 2 == 0 else "#e6e6e6")
    p.face([p.v(*pt) for pt in reversed(ring)], color)


BARK = "#5a3a22"


def make_tree_round():
    p = Piece("tree_round")
    prism(p, 0, 0, 0.07, 0, 0.45, BARK)
    add_ico(p, (0, 0.68, 0), (0.5, 0.34, 0.5), WHITE)
    return p, ["ground"]


def make_tree_pine():
    p = Piece("tree_pine")
    prism(p, 0, 0, 0.06, 0, 0.22, BARK)
    cone(p, 0, 0, 0.5, 0.14, 0.56, WHITE)
    cone(p, 0, 0, 0.4, 0.4, 0.8, WHITE)
    cone(p, 0, 0, 0.28, 0.64, 1.0, WHITE)
    return p, ["ground"]


def make_bush():
    p = Piece("bush")
    add_ico(p, (0, 0.32, 0), (0.5, 0.32, 0.5), WHITE)
    return p, ["ground"]


def make_fence():
    p = Piece("fence")
    for x in (-0.45, 0.45):
        box(p, x - 0.035, x + 0.035, 0, 0.55, -0.035, 0.035, "#a87650")
    for y0 in (0.14, 0.34):
        box(p, -0.5, 0.5, y0, y0 + 0.08, -0.02, 0.02, "#c99a6b")
    return p, ["ground"]


def make_lamp():
    p = Piece("lamp")
    prism(p, 0, 0, 0.045, 0, 0.82, "#4a4f57")
    box(p, -0.11, 0.11, 0.82, 1.0, -0.11, 0.11, "#fff1c9")  # lantern
    box(p, -0.15, 0.15, 1.0, 1.05, -0.15, 0.15, "#4a4f57")  # cap
    return p, ["ground"]


def make_stall(stripes=6):
    p = Piece("stall")
    box(p, -0.5, 0.5, 0, 0.42, -0.28, 0.28, "#b9835a")  # counter
    for x in (-0.47, 0.47):
        for z in (-0.25, 0.25):
            box(p, x - 0.03, x + 0.03, 0.42, 0.88, z - 0.03, z + 0.03, "#8f5e3c")
    for i in range(stripes):
        x0, x1 = -0.54 + 1.08 * i / stripes, -0.54 + 1.08 * (i + 1) / stripes
        color = "#e5484d" if i % 2 == 0 else "#fff4dc"
        # Wound so the canopy faces up and the valance faces front (they used to face down and back, and were culled).
        p.quad((x0, 0.78, 0.38), (x1, 0.78, 0.38), (x1, 0.92, -0.3), (x0, 0.92, -0.3), color)
        p.quad((x0, 0.7, 0.38), (x1, 0.7, 0.38), (x1, 0.78, 0.38), (x0, 0.78, 0.38), color)
    return p, ["ground"]


def make_well():
    p = Piece("well")
    prism(p, 0, 0, 0.42, 0, 0.35, "#b4a898", sides=10)  # stone ring
    prism(p, 0, 0, 0.3, 0.35, 0.36, "#4fa8d1", sides=10)  # water
    for x in (-0.38, 0.38):
        box(p, x - 0.04, x + 0.04, 0.35, 0.95, -0.04, 0.04, "#8f5e3c")
    # a little gable roof over the well
    p.quad((-0.5, 0.9, 0.3), (0.5, 0.9, 0.3), (0.5, 1.15, 0), (-0.5, 1.15, 0), "#d94f3a")
    p.quad((0.5, 0.9, -0.3), (-0.5, 0.9, -0.3), (-0.5, 1.15, 0), (0.5, 1.15, 0), "#c24330")
    return p, ["ground"]


def make_fountain():
    p = Piece("fountain")
    prism(p, 0, 0, 0.5, 0, 0.18, "#cfc4b2", sides=14)  # basin wall
    prism(p, 0, 0, 0.42, 0.18, 0.2, "#6ec6e8", sides=14)  # water, scaled in y at runtime to ripple
    prism(p, 0, 0, 0.07, 0.18, 0.62, "#cfc4b2", sides=8)  # column
    prism(p, 0, 0, 0.2, 0.62, 0.68, "#cfc4b2", sides=10)  # upper bowl
    add_ico(p, (0, 0.78, 0), (0.1, 0.12, 0.1), "#bfe6ff", subdivisions=1)  # spout
    return p, ["ground"]


def make_flowerbed():
    p = Piece("flowerbed")
    box(p, -0.5, 0.5, 0, 0.14, -0.5, 0.5, "#8f5e3c")
    box(p, -0.44, 0.44, 0.1, 0.16, -0.44, 0.44, "#5a3a22")
    colors = ["#e5484d", "#f5d142", "#ffffff", "#e58fc8"]
    for i in range(3):
        for j in range(3):
            add_ico(p, (-0.3 + 0.3 * i, 0.22, -0.3 + 0.3 * j), (0.09, 0.09, 0.09), colors[(i * 3 + j) % 4], subdivisions=1)
    return p, ["ground"]


def make_animal():
    """A small four-legged creature facing +z; tinted per instance (white sheep, brown dog, tan goat...)."""
    p = Piece("animal")
    box(p, -0.2, 0.2, 0.28, 0.62, -0.42, 0.3, WHITE)  # body
    box(p, -0.14, 0.14, 0.4, 0.7, 0.28, 0.52, WHITE)  # head
    box(p, -0.1, 0.1, 0.38, 0.5, 0.5, 0.58, "#e8d8c4")  # snout
    for x in (-0.14, 0.14):
        for z in (-0.34, 0.2):
            box(p, x - 0.04, x + 0.04, 0.0, 0.28, z - 0.04, z + 0.04, "#6b5a4a")
    return p, ["ground"]


def make_cloud():
    p = Piece("cloud")
    for cx, cy, r in ((-0.22, 0.45, 0.28), (0.05, 0.55, 0.36), (0.3, 0.42, 0.26), (0.0, 0.38, 0.3)):
        add_ico(p, (cx, cy, 0), (r, r * 0.7, r * 0.9), WHITE, subdivisions=1)
    return p, []


def make_scaffold():
    """A wooden frame of poles, rails and a plank deck around a unit box, for houses under heavy change."""
    p = Piece("scaffold")
    pole, plank = "#b07a4c", "#d3a56f"
    for sx in (-0.5, 0.5):
        for sz in (-0.5, 0.5):
            box(p, sx - 0.02, sx + 0.02, -0.5, 0.52, sz - 0.02, sz + 0.02, pole)
    for y in (-0.12, 0.26):
        for sz in (-0.5, 0.5):
            box(p, -0.5, 0.5, y, y + 0.025, sz - 0.015, sz + 0.015, plank)
        for sx in (-0.5, 0.5):
            box(p, sx - 0.015, sx + 0.015, y, y + 0.025, -0.5, 0.5, plank)
    return p, []


def finish(piece, occluders):
    """Bakes ambient occlusion into a vertex color layer and returns the Blender object."""
    bm = piece.bm
    # Windings are written outward by hand; recalculating could flip open shells (door, awning).
    bm.verts.index_update()
    bm.faces.index_update()
    bm.normal_update()
    colors = [piece.face_colors[f] for f in bm.faces]
    # The body's wall corners sit inside its own trim, so a full-strength bake would turn plaster grey.
    ao_by_vert = ao_for(bm, occluders, 0.12 if piece.name == "body" else AO_STRENGTH)

    mesh = bpy.data.meshes.new(piece.name)
    bm.to_mesh(mesh)
    # Corner colors: the face's base color times the vertex's occlusion.
    mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    layer = mesh.color_attributes["Col"]
    for poly in mesh.polygons:
        base = colors[poly.index]
        for loop_index in poly.loop_indices:
            ao = ao_by_vert[mesh.loops[loop_index].vertex_index]
            layer.data[loop_index].color = (base[0] * ao, base[1] * ao, base[2] * ao, 1.0)
    bm.free()
    obj = bpy.data.objects.new(piece.name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def hemisphere_directions(n):
    """Fixed Fibonacci directions on the +z hemisphere, so the bake is deterministic."""
    out = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        z = (i + 0.5) / n
        r = math.sqrt(max(0.0, 1 - z * z))
        a = golden * i
        out.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    return out


def occluder_triangles(names):
    """Stand-in geometry that blocks rays but is not exported: the ground, or the walls a roof sits on."""
    boxes = []
    for name in names:
        if name == "walls":
            boxes.append((-0.46, 0.46, -1.0, 0.0, -0.46, 0.46))
        elif name == "ground":
            boxes.append((-3.0, 3.0, -0.52, -0.5 - 0.0005, -3.0, 3.0))
    verts, tris = [], []
    for x0, x1, y0, y1, z0, z1 in boxes:
        base = len(verts)
        verts.extend(Vector(to_blender(x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1))
        for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            tris.append((base + q[0], base + q[1], base + q[2]))
            tris.append((base + q[0], base + q[2], base + q[3]))
    return verts, tris


def ao_for(bm, occluder_names, strength=AO_STRENGTH):
    """Per-vertex occlusion in [1 - AO_STRENGTH, 1]: share of hemisphere rays blocked within AO_DISTANCE."""
    bm.verts.index_update()
    bm.verts.ensure_lookup_table()
    verts = [v.co.copy() for v in bm.verts]
    tris = []
    for f in bm.faces:
        idx = [v.index for v in f.verts]
        for i in range(1, len(idx) - 1):  # fan-triangulate n-gons
            tris.append((idx[0], idx[i], idx[i + 1]))
    extra_v, extra_t = occluder_triangles(occluder_names)
    offset = len(verts)
    tree = BVHTree.FromPolygons(verts + extra_v, tris + [(a + offset, b + offset, c + offset) for a, b, c in extra_t])

    dirs = hemisphere_directions(AO_SAMPLES)
    result = {}
    for v in bm.verts:
        n = v.normal.normalized()
        if n.length < 0.5:
            result[v.index] = 1.0
            continue
        # A frame with n as "up", so the fixed directions point away from the surface.
        t = Vector((1, 0, 0)) if abs(n.x) < 0.9 else Vector((0, 1, 0))
        b = n.cross(t).normalized()
        t = b.cross(n).normalized()
        origin = v.co + n * 0.002
        hits = sum(1 for d in dirs if tree.ray_cast(origin, t * d.x + b * d.y + n * d.z, AO_DISTANCE)[0] is not None)
        result[v.index] = 1.0 - strength * hits / AO_SAMPLES
    return result


def main():
    out = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "kit.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    builders = [make_body, make_roof_gable, make_roof_hip, make_roof_cone, make_roof_flat, make_roof_dome, make_chimney, make_window, make_door, make_dormer, make_porch, make_awning, make_castle_tower, make_tree_round, make_tree_pine, make_bush, make_fence, make_lamp, make_stall, make_well, make_fountain, make_flowerbed, make_animal, make_cloud, make_scaffold]
    for build in builders:
        piece, occluders = build()
        finish(piece, occluders)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="NONE",
        export_vertex_color="ACTIVE",
        export_normals=True,
        export_texcoords=False,
        export_cameras=False,
        export_lights=False,
    )
    print("kit written to", out)


main()
