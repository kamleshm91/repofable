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
        self.colors = []  # linear rgb per face, in creation order (which is the polygon order)

    def v(self, x, y, z):
        return self.bm.verts.new(to_blender(x, y, z))

    def face(self, verts, color):
        f = self.bm.faces.new(verts)
        self.colors.append(hex_to_linear(color))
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


def make_body():
    """A box with softened edges (one bevel segment keeps it at 44 triangles)."""
    p = Piece("body")
    bmesh.ops.create_cube(p.bm, size=1.0)
    bmesh.ops.bevel(p.bm, geom=list(p.bm.edges), offset=0.045, segments=1, affect="EDGES")
    p.colors = [hex_to_linear(WHITE) for _ in p.bm.faces]
    return p, ["ground"]


def make_roof_gable():
    p = Piece("roof_gable")
    p.quad((-0.5, 0, 0.5), (0.5, 0, 0.5), (0.5, 1, 0), (-0.5, 1, 0), WHITE)  # front slope
    p.quad((0.5, 0, -0.5), (-0.5, 0, -0.5), (-0.5, 1, 0), (0.5, 1, 0), WHITE)  # back slope
    p.tri((0.5, 0, 0.5), (0.5, 0, -0.5), (0.5, 1, 0), CREAM)  # +x gable end
    p.tri((-0.5, 0, -0.5), (-0.5, 0, 0.5), (-0.5, 1, 0), CREAM)  # -x gable end
    p.quad((-0.5, 0, -0.5), (0.5, 0, -0.5), (0.5, 0, 0.5), (-0.5, 0, 0.5), WHITE)  # underside
    return p, ["walls"]


def make_roof_hip():
    p = Piece("roof_hip")
    k = 0.22  # half length of the ridge
    p.quad((-0.5, 0, 0.5), (0.5, 0, 0.5), (k, 1, 0), (-k, 1, 0), WHITE)
    p.quad((0.5, 0, -0.5), (-0.5, 0, -0.5), (-k, 1, 0), (k, 1, 0), WHITE)
    p.tri((0.5, 0, 0.5), (0.5, 0, -0.5), (k, 1, 0), WHITE)
    p.tri((-0.5, 0, -0.5), (-0.5, 0, 0.5), (-k, 1, 0), WHITE)
    p.quad((-0.5, 0, -0.5), (0.5, 0, -0.5), (0.5, 0, 0.5), (-0.5, 0, 0.5), WHITE)
    return p, ["walls"]


def make_roof_cone(sides=8):
    p = Piece("roof_cone")
    ring = [(0.5 * math.cos(2 * math.pi * i / sides), 0, 0.5 * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    apex = (0, 1, 0)
    for i in range(sides):
        a, b = ring[i], ring[(i + 1) % sides]
        p.tri(b, a, apex, WHITE)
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
        p.quad((x0, 0.6, 0.0), (x1, 0.6, 0.0), (x1, 0.0, 1.0), (x0, 0.0, 1.0), color)  # sloped cloth
        p.quad((x0, 0.0, 1.0), (x1, 0.0, 1.0), (x1, -0.12, 1.0), (x0, -0.12, 1.0), color)  # front valance
    p.tri((-0.5, 0.6, 0.0), (-0.5, 0.0, 1.0), (-0.5, 0.0, 0.0), CREAM)
    p.tri((0.5, 0.6, 0.0), (0.5, 0.0, 0.0), (0.5, 0.0, 1.0), CREAM)
    return p, []


def make_clock_tower():
    p = Piece("clock_tower")
    box(p, -0.5, 0.5, 0, 0.78, -0.5, 0.5, WHITE)
    # Pyramid cap.
    top = (0, 1.0, 0)
    c = [(-0.58, 0.78, -0.58), (0.58, 0.78, -0.58), (0.58, 0.78, 0.58), (-0.58, 0.78, 0.58)]
    p.tri(c[3], c[2], top, "#c8553d")
    p.tri(c[2], c[1], top, "#c8553d")
    p.tri(c[1], c[0], top, "#c8553d")
    p.tri(c[0], c[3], top, "#c8553d")
    # Clock face on the +z side.
    sides = 12
    cz = 0.5 + 0.02
    ring = [(0.3 * math.cos(2 * math.pi * i / sides), 0.5 + 0.3 * math.sin(2 * math.pi * i / sides), cz) for i in range(sides)]
    p.face([p.v(*pt) for pt in ring], "#fff4dc")
    return p, []


def finish(piece, occluders):
    """Bakes ambient occlusion into a vertex color layer and returns the Blender object."""
    bm = piece.bm
    # Windings are written outward by hand; recalculating could flip open shells (door, awning).
    bm.verts.index_update()
    bm.faces.index_update()
    bm.normal_update()
    ao_by_vert = ao_for(bm, occluders)

    mesh = bpy.data.meshes.new(piece.name)
    bm.to_mesh(mesh)
    # Corner colors: the face's base color times the vertex's occlusion.
    mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    layer = mesh.color_attributes["Col"]
    for poly in mesh.polygons:
        base = piece.colors[poly.index]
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


def ao_for(bm, occluder_names):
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
        result[v.index] = 1.0 - AO_STRENGTH * hits / AO_SAMPLES
    return result


def main():
    out = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "kit.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    builders = [make_body, make_roof_gable, make_roof_hip, make_roof_cone, make_roof_flat, make_roof_dome, make_chimney, make_window, make_door, make_awning, make_clock_tower]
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
