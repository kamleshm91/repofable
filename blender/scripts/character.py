"""The courier: a small original character (big head, satchel, scarf, soft cap) with a rigid-skinned rig and looping animations.
Height 1.1 units (the app scales it). Faces -Y in Blender, which is +Z in glTF. Animations: idle walk run jump wave look sit interact."""
import math
import os
import sys
import types

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import geo
from common.builder import REPO, ROOT, bake_ao, reset_scene, shared_material
from common.palette import SLOT_ACCENT, SLOT_FIXED, rgb

SKIN = rgb("#F2C9A0")
TUNIC = rgb("#F2B63D")
TROUSER = rgb("#8F5E3C")
BOOT = rgb("#5A3A24")
CAP = rgb("#1FB5A8")
SCARF = rgb("#E8645A")
HAIR = rgb("#6B4429")
LEATHER = rgb("#B9835A")
GOLD = rgb("#E7B04A")
DARK = rgb("#2A1E18")
WHITE = rgb("#FFFFFF")
BLUSH = rgb("#F29A8A")

# bone name -> (head, tail, parent)
BONES = {
    "hips": ((0, 0, 0.42), (0, 0, 0.5), None),
    "torso": ((0, 0, 0.5), (0, 0, 0.72), "hips"),
    "head": ((0, 0, 0.72), (0, 0, 1.24), "torso"),
    "arm_up.L": ((0.2, 0, 0.67), (0.2, 0, 0.54), "torso"),
    "arm_lo.L": ((0.2, 0, 0.54), (0.2, 0, 0.42), "arm_up.L"),
    "arm_up.R": ((-0.2, 0, 0.67), (-0.2, 0, 0.54), "torso"),
    "arm_lo.R": ((-0.2, 0, 0.54), (-0.2, 0, 0.42), "arm_up.R"),
    "leg_up.L": ((0.09, 0, 0.42), (0.09, 0, 0.24), "hips"),
    "leg_lo.L": ((0.09, 0, 0.24), (0.09, 0, 0.0), "leg_up.L"),
    "leg_up.R": ((-0.09, 0, 0.42), (-0.09, 0, 0.24), "hips"),
    "leg_lo.R": ((-0.09, 0, 0.24), (-0.09, 0, 0.0), "leg_up.R"),
}


def part(objs, bone, slot, albedo, build, smooth=True):
    bm = bmesh.new()
    build(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(bone)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(bone, me)
    bpy.context.scene.collection.objects.link(ob)
    vg = ob.vertex_groups.new(name=bone)
    vg.add(list(range(len(me.vertices))), 1.0, "REPLACE")
    n = len(me.vertices)
    me.attributes.new("_SLOT", "FLOAT", "POINT").data.foreach_set("value", [float(slot)] * n)
    me.attributes.new("alb", "FLOAT_COLOR", "POINT").data.foreach_set("color", [c for _ in range(n) for c in (*albedo, 1.0)])
    objs.append(ob)


def S(c, r, u=14, v=9):
    return lambda bm: geo.sphere(bm, c, r, u, v)


def build_parts():
    o = []
    # -- head: big, round, friendly
    part(o, "head", SLOT_FIXED, SKIN, S((0, 0, 0.98), (0.27, 0.25, 0.26), 20, 14))
    for sx in (-1, 1):  # eyes with highlights, blush, ears
        part(o, "head", SLOT_FIXED, DARK, S((sx * 0.1, -0.215, 1.0), (0.04, 0.025, 0.055), 10, 7))
        part(o, "head", SLOT_FIXED, WHITE, S((sx * 0.095, -0.235, 1.02), 0.014, 6, 4))
        part(o, "head", SLOT_FIXED, BLUSH, S((sx * 0.17, -0.19, 0.93), (0.045, 0.02, 0.03), 8, 5))
        part(o, "head", SLOT_FIXED, SKIN, S((sx * 0.265, 0, 0.97), (0.04, 0.03, 0.055), 8, 5))
        part(o, "head", SLOT_FIXED, HAIR, lambda bm, sx=sx: geo.cylinder(bm, (sx * 0.075, -0.225, 1.075), (sx * 0.14, -0.215, 1.1), 0.012, seg=5))
    part(o, "head", SLOT_FIXED, SKIN, S((0, -0.245, 0.95), (0.035, 0.035, 0.03), 8, 5))  # nose
    part(o, "head", SLOT_FIXED, DARK, lambda bm: geo.prism(bm, [(-0.05, 0.0), (-0.025, -0.022), (0.025, -0.022), (0.05, 0.0), (0.025, -0.012), (-0.025, -0.012)], "y", -0.246, -0.236), smooth=False)
    part(o, "head", SLOT_FIXED, HAIR, S((0, 0.06, 1.02), (0.265, 0.2, 0.2), 14, 8))  # hair under the cap
    # cap: soft dome with a short brim and a leaf feather
    part(o, "head", SLOT_ACCENT, CAP, S((0, -0.01, 1.13), (0.285, 0.275, 0.17), 18, 10))
    part(o, "head", SLOT_ACCENT, CAP, S((0, -0.235, 1.085), (0.19, 0.12, 0.03), 16, 6))
    part(o, "head", SLOT_FIXED, GOLD, S((0.0, -0.01, 1.3), 0.035, 8, 5))
    part(o, "head", SLOT_FIXED, rgb("#6AD07A"), lambda bm: geo.sphere(bm, (0.2, -0.05, 1.27), (0.015, 0.05, 0.13), 6, 5))
    # -- torso: rounded tunic, flared hem, belt, scarf, satchel strap
    part(o, "torso", SLOT_FIXED, TUNIC, S((0, 0, 0.58), (0.19, 0.155, 0.17), 16, 10))
    part(o, "hips", SLOT_FIXED, TUNIC, lambda bm: geo.cylinder(bm, (0, 0, 0.5), (0, 0, 0.36), 0.17, 0.21, seg=16))
    part(o, "hips", SLOT_FIXED, BOOT, lambda bm: geo.cylinder(bm, (0, 0, 0.465), (0, 0, 0.44), 0.19, 0.19, seg=16))
    part(o, "hips", SLOT_FIXED, GOLD, lambda bm: geo.cube(bm, (0, -0.19, 0.452), (0.05, 0.02, 0.035)))
    part(o, "torso", SLOT_ACCENT, SCARF, lambda bm: geo.cylinder(bm, (0, 0, 0.73), (0, 0, 0.67), 0.15, 0.17, seg=14))
    part(o, "torso", SLOT_ACCENT, SCARF, lambda bm: geo.beam(bm, (-0.07, 0.1, 0.72), (-0.12, 0.2, 0.52), 0.07, 0.025, (1, 0, 0)))
    part(o, "torso", SLOT_ACCENT, SCARF, S((0.11, -0.12, 0.7), 0.045, 8, 5))
    part(o, "torso", SLOT_FIXED, LEATHER, lambda bm: geo.beam(bm, (0.12, -0.15, 0.7), (-0.15, -0.02, 0.46), 0.05, 0.03, (0, -1, 0.5)))
    part(o, "hips", SLOT_FIXED, LEATHER, lambda bm: geo.cube(bm, (-0.2, 0.0, 0.4), (0.06, 0.2, 0.17)))
    part(o, "hips", SLOT_FIXED, GOLD, S((-0.235, -0.04, 0.43), 0.02, 6, 4))
    for i in range(3):  # rolled scrolls sticking out of the satchel
        part(o, "hips", SLOT_FIXED, rgb("#F6E3C4"), lambda bm, i=i: geo.cylinder(bm, (-0.2 + i * 0.01, 0.12 - i * 0.045, 0.5), (-0.17 + i * 0.01, 0.1 - i * 0.045, 0.58), 0.022, seg=6))
    # -- limbs
    for side, sx in (("L", 1), ("R", -1)):
        part(o, f"arm_up.{side}", SLOT_FIXED, TUNIC, lambda bm, sx=sx: geo.cylinder(bm, (sx * 0.2, 0, 0.67), (sx * 0.2, 0, 0.55), 0.06, 0.055, seg=10))
        part(o, f"arm_up.{side}", SLOT_FIXED, TUNIC, S((sx * 0.2, 0, 0.67), 0.065, 10, 7))
        part(o, f"arm_lo.{side}", SLOT_FIXED, TUNIC, lambda bm, sx=sx: geo.cylinder(bm, (sx * 0.2, 0, 0.55), (sx * 0.2, 0, 0.46), 0.055, 0.05, seg=10))
        part(o, f"arm_lo.{side}", SLOT_FIXED, SKIN, S((sx * 0.2, 0, 0.415), 0.052, 10, 7))
        part(o, f"leg_up.{side}", SLOT_FIXED, TROUSER, lambda bm, sx=sx: geo.cylinder(bm, (sx * 0.09, 0, 0.42), (sx * 0.09, 0, 0.25), 0.075, 0.068, seg=10))
        part(o, f"leg_lo.{side}", SLOT_FIXED, TROUSER, lambda bm, sx=sx: geo.cylinder(bm, (sx * 0.09, 0, 0.25), (sx * 0.09, 0, 0.1), 0.066, 0.06, seg=10))
        part(o, f"leg_lo.{side}", SLOT_FIXED, TROUSER, S((sx * 0.09, 0, 0.25), 0.068, 10, 7))
        part(o, f"leg_lo.{side}", SLOT_FIXED, BOOT, S((sx * 0.09, -0.025, 0.055), (0.08, 0.115, 0.06), 12, 8))
    return o


def build_rig():
    arm_data = bpy.data.armatures.new("courier_rig")
    rig = bpy.data.objects.new("courier", arm_data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (h, t, parent) in BONES.items():
        b = arm_data.edit_bones.new(name)
        b.head, b.tail = Vector(h), Vector(t)
        if parent:
            b.parent = arm_data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


# -- animation helpers --------------------------------------------------------------------------

def rot(pb, axis, deg):
    """Rotate a pose bone by `deg` about a world axis, expressed in the bone's rest frame (so it is independent of bone roll)."""
    m = pb.bone.matrix_local.to_3x3()
    r = Matrix.Rotation(math.radians(deg), 3, axis)
    return (m.inverted() @ r @ m).to_quaternion()


def compose(pb, rots):
    q = Quaternion((1, 0, 0, 0))
    for axis, deg in rots:
        q = q @ rot(pb, axis, deg)
    return q


def key(rig, frame, pose):
    """pose: bone -> list of (axis, deg) rotations, plus optional 'loc:<bone>' -> world offset Vector."""
    for name, pb in rig.pose.bones.items():
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = compose(pb, pose.get(name, []))
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        if name == "hips":
            off = pose.get("hips_loc", Vector((0, 0, 0)))
            pb.location = pb.bone.matrix_local.to_3x3().inverted() @ off
            pb.keyframe_insert("location", frame=frame)


FWD = "X"  # swing about world X; negative angle moves a limb forward (-Y)


def make_action(rig, name, frames, poses, loop=True):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = act
    for f, pose in poses:
        key(rig, f, pose)
    act.frame_range = (frames[0], frames[1])
    return act


def swing(f, amp):
    return -amp * f


def gait(rig, name, n, leg, knee, arm, elbow, bob, lean, run):
    poses = []
    for i in range(n + 1):
        ph = 2 * math.pi * i / n
        s = math.sin(ph)
        c = math.cos(ph)
        pose = {
            "leg_up.L": [(FWD, swing(s, leg))],
            "leg_up.R": [(FWD, swing(-s, leg))],
            # the knee folds most while the leg swings forward
            "leg_lo.L": [(FWD, knee * max(0.0, c) + (6 if run else 2))],
            "leg_lo.R": [(FWD, knee * max(0.0, -c) + (6 if run else 2))],
            "arm_up.L": [(FWD, swing(-s, arm)), ("Y", -6)],
            "arm_up.R": [(FWD, swing(s, arm)), ("Y", 6)],
            "arm_lo.L": [(FWD, -elbow - (10 * max(0, -s)))],
            "arm_lo.R": [(FWD, -elbow - (10 * max(0, s)))],
            "torso": [("Z", 5 * s * (1.6 if run else 1)), (FWD, -lean)],
            "head": [("Z", -4 * s), (FWD, lean * 0.6)],
            "hips": [("Z", -4 * s)],
            "hips_loc": Vector((0, 0, -bob * abs(c) + bob * 0.4)),
        }
        poses.append((1 + i, pose))
    return make_action(rig, name, (1, n + 1), poses)


def build_animations(rig):
    # idle: slow breathing, a little head tilt and sway
    poses = []
    for i in range(0, 61, 15):
        ph = 2 * math.pi * i / 60
        s = math.sin(ph)
        poses.append((1 + i, {
            "torso": [(FWD, 1.2 * s)], "head": [("Y", 3 * s), ("Z", 4 * math.sin(ph * 2 + 1))],
            "arm_up.L": [("Y", -4 - 1.5 * s)], "arm_up.R": [("Y", 4 + 1.5 * s)],
            "arm_lo.L": [(FWD, -6)], "arm_lo.R": [(FWD, -6)],
            "hips_loc": Vector((0, 0, 0.006 * s)),
        }))
    make_action(rig, "idle", (1, 61), poses)
    gait(rig, "walk", 24, 36, 44, 28, 14, 0.018, 3, False)
    gait(rig, "run", 16, 56, 74, 50, 80, 0.035, 14, True)
    # jump: crouch, launch, apex with arms up, tuck, land
    def jp(leg, knee, arm, tor, z, head=0):
        return {"leg_up.L": [(FWD, leg)], "leg_up.R": [(FWD, leg)], "leg_lo.L": [(FWD, knee)], "leg_lo.R": [(FWD, knee)],
                "arm_up.L": [(FWD, arm), ("Y", -20)], "arm_up.R": [(FWD, arm), ("Y", 20)], "torso": [(FWD, tor)], "head": [(FWD, head)],
                "hips_loc": Vector((0, 0, z))}
    make_action(rig, "jump", (1, 25), [
        (1, jp(0, 0, 0, 0, 0)), (6, jp(-50, 80, 30, -18, -0.12, 8)), (11, jp(-8, 18, -150, 6, 0.28, -6)),
        (17, jp(-35, 60, -120, -4, 0.16)), (22, jp(-45, 70, 20, -14, -0.08, 5)), (25, jp(0, 0, 0, 0, 0)),
    ])
    # wave: right arm out and up, forearm waggles
    w = []
    for i in range(0, 37, 3):
        s = math.sin(2 * math.pi * i / 18)
        w.append((1 + i, {"arm_up.R": [("Y", 150), (FWD, -10)], "arm_lo.R": [("Y", 20 * s + 12)], "head": [("Y", -8), ("Z", 6 * s)],
                          "torso": [("Z", -3)], "arm_up.L": [("Y", -5)], "hips_loc": Vector((0, 0, 0.004 * abs(s)))}))
    make_action(rig, "wave", (1, 37), w)
    # look around: head and torso turn left, pause, right, pause
    l = []
    for i, (hz, tz) in enumerate([(0, 0), (-55, -12), (-55, -12), (0, 0), (55, 12), (55, 12), (0, 0)]):
        l.append((1 + i * 10, {"head": [("Z", hz), (FWD, -4)], "torso": [("Z", tz)], "arm_lo.L": [(FWD, -8)], "arm_lo.R": [(FWD, -8)]}))
    make_action(rig, "look", (1, 61), l)
    # sit: thighs forward, shins down, hips lowered, hands on knees, slow breathing
    sit = []
    for i, s in enumerate([0, 1, 0]):
        sit.append((1 + i * 12, {
            "leg_up.L": [(FWD, -88), ("Y", -4)], "leg_up.R": [(FWD, -88), ("Y", 4)], "leg_lo.L": [(FWD, 88)], "leg_lo.R": [(FWD, 88)],
            "arm_up.L": [(FWD, -30), ("Y", -10)], "arm_up.R": [(FWD, -30), ("Y", 10)], "arm_lo.L": [(FWD, -40)], "arm_lo.R": [(FWD, -40)],
            "torso": [(FWD, 2 + s)], "head": [("Z", 3 * s)], "hips_loc": Vector((0, 0.02, -0.22 + 0.004 * s)),
        }))
    make_action(rig, "sit", (1, 25), sit)
    # interact: lean in, right arm reaches forward and pushes (a door), then returns
    def ip(reach, lean):
        return {"arm_up.R": [(FWD, -reach), ("Y", 10)], "arm_lo.R": [(FWD, -10 + reach * -0.25)], "torso": [(FWD, -lean), ("Z", -4 * lean / 10)],
                "head": [(FWD, lean * 0.4)], "leg_up.L": [(FWD, -lean)], "leg_up.R": [(FWD, lean * 0.6)], "hips_loc": Vector((0, -0.01 * lean / 10, 0))}
    make_action(rig, "interact", (1, 31), [(1, ip(0, 0)), (8, ip(85, 8)), (14, ip(95, 12)), (20, ip(85, 8)), (31, ip(0, 0))])
    rig.animation_data.action = bpy.data.actions["idle"]


def main(only=None, render=True):
    if only and "courier" not in only:
        return
    reset_scene()
    objs = build_parts()
    for ob in bpy.context.scene.objects:
        ob.select_set(False)
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    mesh = bpy.context.view_layer.objects.active
    mesh.name = "courier_mesh"
    mesh.data.name = "courier_mesh"
    mesh.data.materials.append(shared_material())
    bake_ao(mesh, 24, 0.35, 0.6)
    rig = build_rig()
    mesh.parent = rig
    md = mesh.modifiers.new("Armature", "ARMATURE")
    md.object = rig
    build_animations(rig)
    mesh.data.calc_loop_triangles()
    tris = len(mesh.data.loop_triangles)
    # export
    for o in bpy.context.scene.objects:
        o.select_set(False)
    rig.select_set(True)
    mesh.select_set(True)
    dest = os.path.join(ROOT, "exports", "courier.glb")
    import hashlib, shutil
    tmp = dest[:-4] + ".tmp.glb"
    bpy.ops.export_scene.gltf(filepath=tmp, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                              export_attributes=True, export_vertex_color="ACTIVE", export_skins=True, export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_optimize_animation_size=False,
                              export_frame_range=False, export_draco_mesh_compression_enable=False)
    if os.path.exists(dest) and hashlib.sha256(open(dest, "rb").read()).digest() != hashlib.sha256(open(tmp, "rb").read()).digest():
        os.makedirs(os.path.join(ROOT, "archive"), exist_ok=True)
        n = 1
        while os.path.exists(os.path.join(ROOT, "archive", f"courier.v{n}.glb")):
            n += 1
        shutil.move(dest, os.path.join(ROOT, "archive", f"courier.v{n}.glb"))
    if os.path.exists(tmp):
        os.replace(tmp, dest)
    os.makedirs(os.path.join(REPO, "public", "models"), exist_ok=True)
    shutil.copy(dest, os.path.join(REPO, "public", "models", "courier.glb"))
    print("ASSET courier tris=%d bytes=%d actions=%s" % (tris, os.path.getsize(dest), sorted(a.name for a in bpy.data.actions)))
    if render:
        from common.preview import render_views
        poses = [("idle", 1), ("walk", 4), ("run", 4), ("wave", 10), ("sit", 13), ("jump", 11)]
        for name, frame in poses:
            rig.animation_data.action = bpy.data.actions[name]
            bpy.context.scene.frame_set(frame)
            holder = types.SimpleNamespace(mesh=mesh, root=rig)
            render_views(holder, os.path.join(ROOT, "previews"), "courier-" + name, "#FFFFFF", "#FFFFFF", "#1FB5A8", res=(600, 600), only=["front34", "side"])


if __name__ == "__main__":
    main()
