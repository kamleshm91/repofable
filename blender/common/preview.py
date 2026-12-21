"""Renders an asset from front-3/4, side, top and close-up with palette slots tinted, using a throwaway material."""
import math
import os

import bpy
from mathutils import Vector

from .palette import rgb


def _preview_material(wall, roof, accent):
    mat = bpy.data.materials.new("preview")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.9
    col = nt.nodes.new("ShaderNodeAttribute")
    col.attribute_name = "Col"
    slot = nt.nodes.new("ShaderNodeAttribute")
    slot.attribute_name = "_SLOT"
    prev = None
    for idx, tint in ((1, wall), (2, roof), (3, accent)):
        cmp_ = nt.nodes.new("ShaderNodeMath")
        cmp_.operation = "COMPARE"
        cmp_.inputs[1].default_value = idx
        cmp_.inputs[2].default_value = 0.1
        nt.links.new(slot.outputs["Fac"], cmp_.inputs[0])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MIX"
        mix.inputs["A"].default_value = (1, 1, 1, 1)
        mix.inputs["B"].default_value = (*tint, 1)
        if prev is not None:
            nt.links.new(prev.outputs["Result"], mix.inputs["A"])
        nt.links.new(cmp_.outputs["Value"], mix.inputs["Factor"])
        prev = mix
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs["Factor"].default_value = 1.0
    nt.links.new(col.outputs["Color"], mul.inputs["A"])
    nt.links.new(prev.outputs["Result"], mul.inputs["B"])
    nt.links.new(mul.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def render_views(builder, outdir, tag, wall="#F6E3C4", roof="#E0402C", accent="#2F78E0", res=(900, 720), views_override=None, only=None):
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    try:
        sc.render.engine = "BLENDER_EEVEE"
    except TypeError:
        sc.render.engine = "BLENDER_EEVEE_NEXT"
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Standard"
    sc.eevee.taa_render_samples = 48
    ob = builder.mesh
    for o in list(sc.objects):
        if o.name.startswith(("sun", "cam", "Circle")):
            bpy.data.objects.remove(o)
    ob.data.materials.clear()
    ob.data.materials.append(_preview_material(rgb(wall), rgb(roof), rgb(accent)))
    # grass island for context and contact shadow
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=6, fill_type="NGON")
    g = bpy.context.active_object
    gm = bpy.data.materials.new("grass")
    gm.diffuse_color = (*rgb("#7FD639"), 1)
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb("#7FD639"), 1)
    gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
    g.data.materials.append(gm)
    # world + sun
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (*rgb("#BFE6FF"), 1)
    bg.inputs["Strength"].default_value = 1.1
    sc.world = w
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.2
    sun.color = rgb("#FFE6B3")
    sun.angle = math.radians(6)
    so = bpy.data.objects.new("sun", sun)
    sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(50), math.radians(8), math.radians(-35))
    cam = bpy.data.cameras.new("cam")
    cam.lens = 50
    co = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(co)
    sc.camera = co
    # size of the asset
    pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    ctr = (lo + hi) / 2
    size = max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z)
    views = {
        "front34": (-35, 24, 2.6, ctr),
        "side": (-90, 8, 2.6, ctr),
        "top": (-20, 80, 2.4, ctr),
        "close": (-18, 12, 1.05, Vector((ctr.x - (hi.x - lo.x) * 0.1, lo.y, lo.z + (hi.z - lo.z) * 0.3))),
    }
    if views_override:
        views = views_override(lo, hi, ctr)
    if only:
        views = {k: v for k, v in views.items() if k in only}
    paths = []
    for name, (az, el, dist, tgt) in views.items():
        a, e = math.radians(az), math.radians(el)
        d = size * dist
        # azimuth 0 = looking from the front (-Y) toward +Y
        co.location = tgt + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * d
        direction = tgt - co.location
        co.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        p = os.path.join(outdir, f"{tag}-{name}.png")
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        paths.append(p)
    return paths
