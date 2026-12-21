"""Collects geometry into groups (one per material look), bevels, bakes AO into vertex colors, exports a GLB.

Vertex data in the GLB:
  COLOR_0  linear rgb = albedo * baked ambient occlusion
  _SLOT    0 fixed, 1 wall, 2 roof, 3 accent: three.js multiplies COLOR_0 by the building's own color for that slot.
           Wall and roof albedo are near-white greys so the tint reads true.
One shared material (vertex colors only, roughness 1, not metallic) serves every asset.
"""
import hashlib
import json
import math
import os
import random
import shutil
import struct

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(ROOT)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def shared_material():
    mat = bpy.data.materials.get("palette") or bpy.data.materials.new("palette")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    col = nt.nodes.new("ShaderNodeAttribute")
    col.attribute_name = "Col"
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Metallic"].default_value = 0.0
    nt.links.new(col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


class Builder:
    def __init__(self, name, seed=1):
        self.name = name
        self.rng = random.Random(seed)
        self.groups = {}
        self.sockets = []  # (name, location, rotation_z_degrees)

    # -- geometry collection -------------------------------------------------------------
    def add(self, slot, albedo, build, matrix=None, bevel=0.0, seg=2, smooth=False, noise=0.0, closed=True):
        """Run `build(bm)` on a scratch mesh, optionally transform it, and merge it into the matching group."""
        tmp = bmesh.new()
        build(tmp)
        if closed:
            bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
        if matrix is not None:
            bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        key = (slot, tuple(round(c, 4) for c in albedo), bevel, seg, smooth, noise)
        if key not in self.groups:
            self.groups[key] = bmesh.new()
        me = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me)
        self.groups[key].from_mesh(me)
        bpy.data.meshes.remove(me)
        tmp.free()

    def socket(self, name, location, rot_z=0.0):
        self.sockets.append((name, Vector(location), rot_z))

    # -- finishing -----------------------------------------------------------------------
    def finalize(self, ao_samples=20, ao_dist=0.7, ao_strength=0.55):
        mat = shared_material()
        objs = []
        dg = bpy.context.evaluated_depsgraph_get()
        nrng = random.Random(77)
        self.stats = {}
        for (slot, albedo, bevel, seg, smooth, noise), bm in self.groups.items():
            me = bpy.data.meshes.new("g")
            bm.to_mesh(me)
            bm.free()
            if smooth:
                for p in me.polygons:
                    p.use_smooth = True
            ob = bpy.data.objects.new("g", me)
            bpy.context.scene.collection.objects.link(ob)
            if bevel > 0:
                md = ob.modifiers.new("bevel", "BEVEL")
                md.width = bevel
                md.segments = seg
                md.limit_method = "ANGLE"
                md.angle_limit = math.radians(30)
            dg.update()
            ev = ob.evaluated_get(dg)
            me2 = bpy.data.meshes.new_from_object(ev)
            ob.modifiers.clear()
            ob.data = me2
            bpy.data.meshes.remove(me)
            n = len(me2.vertices)
            me2.calc_loop_triangles()
            k = "slot%d bevel%.3f" % (slot, bevel)
            self.stats[k] = self.stats.get(k, 0) + len(me2.loop_triangles)
            a_slot = me2.attributes.new("_SLOT", "FLOAT", "POINT")
            a_slot.data.foreach_set("value", [float(slot)] * n)
            a_alb = me2.attributes.new("alb", "FLOAT_COLOR", "POINT")
            flat = []
            for _ in range(n):
                j = 1.0 + (nrng.random() - 0.5) * 2 * noise if noise else 1.0
                flat += [albedo[0] * j, albedo[1] * j, albedo[2] * j, 1.0]
            a_alb.data.foreach_set("color", flat)
            objs.append(ob)
        for o in bpy.context.scene.objects:
            o.select_set(False)
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        mesh_ob = bpy.context.view_layer.objects.active
        mesh_ob.name = self.name + "_mesh"
        mesh_ob.data.name = self.name + "_mesh"
        mesh_ob.data.materials.append(mat)
        bake_ao(mesh_ob, ao_samples, ao_dist, ao_strength)
        # Root empty at the base center, mesh and sockets as children.
        root = bpy.data.objects.new(self.name, None)
        bpy.context.scene.collection.objects.link(root)
        mesh_ob.parent = root
        for name, loc, rz in self.sockets:
            e = bpy.data.objects.new(name, None)
            e.empty_display_type = "ARROWS"
            e.empty_display_size = 0.15
            bpy.context.scene.collection.objects.link(e)
            e.parent = root
            e.location = loc
            e.rotation_euler = (0, 0, math.radians(rz))
        self.root, self.mesh = root, mesh_ob
        return root

    def tri_count(self):
        me = self.mesh.data
        me.calc_loop_triangles()
        return len(me.loop_triangles)


def bake_ao(ob, samples, max_dist, strength):
    me = ob.data
    me.calc_loop_triangles()
    verts = [v.co.copy() for v in me.vertices]
    tris = [tuple(t.vertices) for t in me.loop_triangles]
    # Stand-in ground at z=0 so the lowest bricks darken against the grass.
    g = len(verts)
    verts += [Vector((-30, -30, 0)), Vector((30, -30, 0)), Vector((30, 30, 0)), Vector((-30, 30, 0))]
    tris += [(g, g + 1, g + 2), (g, g + 2, g + 3)]
    bvh = BVHTree.FromPolygons(verts, tris, epsilon=0.0)
    rng = random.Random(4242)
    dirs = []
    for _ in range(samples):  # cosine-weighted hemisphere around +Z
        u, v = rng.random(), rng.random()
        r = math.sqrt(u)
        a = 2 * math.pi * v
        dirs.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - u)))))
    cache = {}
    alb = me.attributes["alb"].data
    colors = []
    normals = me.corner_normals
    for li, loop in enumerate(me.loops):
        vi = loop.vertex_index
        n = Vector(normals[li].vector).normalized()
        key = (vi, round(n.x, 2), round(n.y, 2), round(n.z, 2))
        if key not in cache:
            t = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
            b = n.cross(t)
            rot = (vi * 2.399963) % (2 * math.pi)
            cr, sr = math.cos(rot), math.sin(rot)
            origin = verts[vi] + n * 0.012
            occ = 0.0
            for d in dirs:
                dx, dy = d.x * cr - d.y * sr, d.x * sr + d.y * cr
                wd = t * dx + b * dy + n * d.z
                hit = bvh.ray_cast(origin, wd, max_dist)
                if hit[0] is not None:
                    occ += 1.0 - hit[3] / max_dist
            cache[key] = max(0.0, 1.0 - strength * occ / samples)
        ao = cache[key]
        c = alb[vi].color
        colors += [c[0] * ao, c[1] * ao, c[2] * ao, 1.0]
    attr = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    attr.data.foreach_set("color", colors)
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = list(me.color_attributes).index(attr)
    me.attributes.remove(me.attributes["alb"])


def archive_and_export(builder, out_name, draco=True):
    """Writes blender/exports/<name>.glb, copies to public/models/. A different previous export goes to blender/archive/ first."""
    os.makedirs(os.path.join(ROOT, "exports"), exist_ok=True)
    dest = os.path.join(ROOT, "exports", out_name + ".glb")
    tmp = dest[:-4] + ".tmp.glb"
    for o in bpy.context.scene.objects:
        o.select_set(False)
    builder.root.select_set(True)
    for c in builder.root.children:
        c.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=tmp, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_attributes=True, export_vertex_color="ACTIVE", export_normals=True, export_texcoords=False,
        export_materials="EXPORT", export_cameras=False, export_lights=False, export_animations=False,
        export_draco_mesh_compression_enable=draco, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14, export_draco_normal_quantization=10,
        export_draco_color_quantization=10, export_draco_generic_quantization=8,
    )
    if os.path.exists(dest):
        if _sha(dest) != _sha(tmp):
            arch = os.path.join(ROOT, "archive")
            os.makedirs(arch, exist_ok=True)
            n = 1
            while os.path.exists(os.path.join(arch, f"{out_name}.v{n}.glb")):
                n += 1
            shutil.move(dest, os.path.join(arch, f"{out_name}.v{n}.glb"))
        else:
            os.remove(tmp)
            tmp = None
    if tmp:
        os.replace(tmp, dest)
    pub = os.path.join(REPO, "public", "models")
    os.makedirs(pub, exist_ok=True)
    shutil.copy(dest, os.path.join(pub, out_name + ".glb"))
    return dest


def _sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def inspect_glb(path):
    """Returns (json, size_bytes) from a GLB so build scripts can assert on attributes and sockets."""
    with open(path, "rb") as f:
        data = f.read()
    ln = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20:20 + ln]), len(data)
