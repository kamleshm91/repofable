"""Small bmesh primitives. Blender axes: +X right, +Y back, -Y front, +Z up. The exporter turns -Y into glTF +Z."""
import math

import bmesh
from mathutils import Matrix, Vector

Z = Vector((0, 0, 1))


def frame(center, ax, ay, az):
    """4x4 matrix with the given basis vectors (their lengths are the scale)."""
    m = Matrix((ax, ay, az)).transposed().to_4x4()
    m.translation = Vector(center)
    return m


def cube(bm, center, size, rot=None):
    m = Matrix.Translation(center)
    if rot is not None:
        m = m @ rot.to_4x4()
    m = m @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def beam(bm, p0, p1, width, thick, normal):
    """Box from p0 to p1; `thick` goes along `normal`, `width` across."""
    p0, p1, normal = Vector(p0), Vector(p1), Vector(normal).normalized()
    f = p1 - p0
    length = f.length
    f = f / length
    side = f.cross(normal).normalized()
    nrm = side.cross(f).normalized()
    m = frame((p0 + p1) / 2, side * width, f * length, nrm * thick)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def slab(bm, center, ax, ay, az, size):
    """Oriented box: ax, ay, az are unit axes; size is the extent along each."""
    m = frame(center, Vector(ax) * size[0], Vector(ay) * size[1], Vector(az) * size[2])
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def prism(bm, pts, axis, a0, a1):
    """Extrude a 2D outline. axis 'x': pts are (y, z) and extrusion runs along x; axis 'y': pts are (x, z)."""
    def P(p, a):
        return Vector((a, p[0], p[1])) if axis == "x" else Vector((p[0], a, p[1]))

    v0 = [bm.verts.new(P(p, a0)) for p in pts]
    v1 = [bm.verts.new(P(p, a1)) for p in pts]
    bm.faces.new(v0)
    bm.faces.new(v1[::-1])
    n = len(pts)
    for i in range(n):
        bm.faces.new((v0[i], v0[(i + 1) % n], v1[(i + 1) % n], v1[i]))


def arch_outline(w, h, segs=6):
    """Round-top door outline, base on z=0, centered on x=0."""
    r = w / 2
    zc = h - r
    pts = [(-r, 0.0), (r, 0.0), (r, zc)]
    for i in range(1, segs):
        a = math.pi * i / segs
        pts.append((r * math.cos(a), zc + r * math.sin(a)))
    pts.append((-r, zc))
    return pts


def cylinder(bm, p0, p1, r0, r1=None, seg=8, caps=True):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    length = d.length
    q = d.normalized().to_track_quat("Z", "X")
    m = Matrix.Translation((p0 + p1) / 2) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((1, 1, length, 1))
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg,
                          radius1=r0, radius2=r0 if r1 is None else r1, depth=1.0, matrix=m)


def sphere(bm, center, radius, u=6, v=4):
    r = radius if isinstance(radius, (tuple, list)) else (radius,) * 3
    m = Matrix.Translation(center) @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0, matrix=m)


def orient(face, inside_point):
    """Make an open-mesh face point away from `inside_point`."""
    if face.normal.dot(face.calc_center_median() - Vector(inside_point)) < 0:
        face.normal_flip()
