"""Generate the placeholder character: a plain mannequin, its skeleton, and in-place idle and walk clips.

    Blender --background --factory-startup --python-exit-code 1 --python Tools/Character/placeholder.py

Writes Intermediate/Character/SK_Placeholder.glb. Tools/Character/ue_import.py brings it into the project.
Metres, Z up, facing -Y, soles at the origin.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "Intermediate", "Character", "SK_Placeholder.glb")
FPS = 30
WALK_FRAMES = 27
WALK_SPEED = 1.2  # m/s. ue_import.py writes the same value as the clip's GroundSpeed.
STANCE = 0.56  # Share of the cycle each foot spends on the ground.
FORWARD = Vector((0, -1, 0))

# name: (parent, head, tail)
BONES = {
    "root": (None, (0, 0, 0), (0, 0, 0.1)),
    "hips": ("root", (0, 0, 0.92), (0, 0, 1.04)),
    "spine": ("hips", (0, 0, 1.04), (0, 0, 1.2)),
    "chest": ("spine", (0, 0, 1.2), (0, 0, 1.43)),
    "neck": ("chest", (0, 0, 1.43), (0, 0, 1.5)),
    "head": ("neck", (0, 0, 1.5), (0, 0, 1.7)),
}
for side, x in (("l", 1), ("r", -1)):
    BONES |= {
        f"upper_arm_{side}": ("chest", (0.19 * x, 0, 1.385), (0.235 * x, 0, 1.12)),
        f"lower_arm_{side}": (f"upper_arm_{side}", (0.235 * x, 0, 1.12), (0.265 * x, 0, 0.88)),
        f"hand_{side}": (f"lower_arm_{side}", (0.265 * x, 0, 0.88), (0.275 * x, 0, 0.76)),
        f"thigh_{side}": ("hips", (0.095 * x, 0, 0.9), (0.095 * x, 0, 0.49)),
        f"shin_{side}": (f"thigh_{side}", (0.095 * x, 0, 0.49), (0.095 * x, 0, 0.08)),
        f"foot_{side}": (f"shin_{side}", (0.095 * x, 0, 0.08), (0.095 * x, -0.12, 0.025)),
        f"toe_{side}": (f"foot_{side}", (0.095 * x, -0.12, 0.025), (0.095 * x, -0.18, 0.025)),
    }


def capsule(bm, bone, a, b, ra, rb, squash=1.0, accent=False):
    """A tapered capsule from a to b, rigidly skinned to one bone."""
    a, b = Vector(a), Vector(b)
    turn = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
    segments, rings = 24, 8
    layer = bm.verts.layers.deform.verify()
    group = list(BONES).index(bone)
    length = (b - a).length
    profile = [(ra * math.sin(t), -ra * math.cos(t)) for t in (math.pi / 2 * i / rings for i in range(1, rings + 1))]
    profile += [(rb * math.cos(t), length + rb * math.sin(t)) for t in (math.pi / 2 * i / rings for i in range(rings))]
    place = Matrix.Translation(a) @ turn

    def vert(r, angle, z):
        v = bm.verts.new(place @ Vector((r * math.cos(angle), r * math.sin(angle) * squash, z)))
        v[layer][group] = 1
        return v

    loops = [[vert(r, math.tau * i / segments, z) for i in range(segments)] for r, z in profile]
    bottom, top = vert(0, 0, -ra), vert(0, 0, length + rb)
    faces = []
    for low, high in zip(loops, loops[1:]):
        faces += [(low[i - 1], low[i], high[i], high[i - 1]) for i in range(segments)]
    faces += [(bottom, loops[0][i], loops[0][i - 1]) for i in range(segments)]
    faces += [(top, loops[-1][i - 1], loops[-1][i]) for i in range(segments)]
    for f in faces:
        face = bm.faces.new(f)
        face.smooth = True
        face.material_index = int(accent)


def body():
    bm = bmesh.new()
    capsule(bm, "hips", (-0.055, 0, 0.94), (0.055, 0, 0.94), 0.105, 0.105, 0.95)
    capsule(bm, "spine", (0, 0, 1.03), (0, 0, 1.2), 0.105, 0.115, 0.85)
    capsule(bm, "chest", (0, 0, 1.24), (0, 0, 1.31), 0.145, 0.15, 0.8)
    capsule(bm, "chest", (-0.15, 0, 1.38), (0.15, 0, 1.38), 0.06, 0.06)
    capsule(bm, "neck", (0, 0, 1.42), (0, 0, 1.52), 0.048, 0.046)
    capsule(bm, "head", (0, 0, 1.57), (0, 0, 1.6), 0.092, 0.1)
    capsule(bm, "head", (-0.05, -0.062, 1.6), (0.05, -0.062, 1.6), 0.036, 0.036, accent=True)  # Visor: shows the facing.
    for side in "lr":
        head = lambda name: Vector(BONES[f"{name}_{side}"][1])
        tail = lambda name: Vector(BONES[f"{name}_{side}"][2])
        capsule(bm, f"upper_arm_{side}", head("upper_arm"), tail("upper_arm"), 0.056, 0.042)
        capsule(bm, f"lower_arm_{side}", head("lower_arm"), tail("lower_arm"), 0.042, 0.032)
        capsule(bm, f"hand_{side}", head("hand").lerp(tail("hand"), 0.3), tail("hand"), 0.036, 0.03, 0.8)
        capsule(bm, f"thigh_{side}", head("thigh"), tail("thigh"), 0.082, 0.058)
        capsule(bm, f"shin_{side}", head("shin"), tail("shin"), 0.058, 0.042)
        x = head("foot").x
        capsule(bm, f"foot_{side}", (x, 0.03, 0.045), (x, -0.1, 0.035), 0.045, 0.035)
        capsule(bm, f"toe_{side}", (x, -0.12, 0.034), (x, -0.165, 0.03), 0.034, 0.03)
    mesh = bpy.data.meshes.new("SK_Placeholder")
    bm.to_mesh(mesh)
    bm.free()
    for name in ("Body", "Accent"):
        mesh.materials.append(bpy.data.materials.new(name))
    return mesh


def armature():
    data = bpy.data.armatures.new("Armature")
    rig = bpy.data.objects.new("Armature", data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, head, tail) in BONES.items():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        bone.parent = data.edit_bones[parent] if parent else None
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh = bpy.data.objects.new("SK_Placeholder", body())
    bpy.context.collection.objects.link(mesh)
    for name in BONES:
        mesh.vertex_groups.new(name=name)
    mesh.parent = rig
    mesh.modifiers.new("Armature", "ARMATURE").object = rig
    return rig


def pitch(degrees):
    """Swing about the left-right axis. Positive moves a hanging limb forward."""
    return Matrix.Rotation(math.radians(-degrees), 3, "X")


def smooth(t):
    t = min(max(t, 0), 1)
    return t * t * (3 - 2 * t)


def key(rig, frame, hips, turns, feet):
    """Key every bone. turns: model-space rotation by bone. feet: (ball position, heel raise in degrees) by side."""
    rest = {name: rig.data.bones[name].matrix_local for name in BONES}
    pose = {}
    for name, (parent, head, _) in BONES.items():
        origin = Vector(head)
        if name == "hips":
            origin += hips
        elif parent:
            origin = pose[parent] @ rest[parent].inverted() @ origin
        turn = turns.get(name)
        side = name[-1]
        if name.startswith(("thigh", "shin", "foot")):
            ball, raised = feet[side]
            foot = Matrix.Rotation(math.radians(raised), 3, "X")
            ankle = ball + foot @ (Vector(BONES[f"foot_{side}"][1]) - Vector(BONES[f"toe_{side}"][1]))
            hip = origin if name.startswith("thigh") else pose[f"thigh_{side}"].translation
            reach = ankle - hip
            bone = 0.41  # Thigh and shin share one length.
            assert reach.length < 2 * bone, f"frame {frame}: leg {side} overreaches"
            knee = hip + reach / 2 + math.sqrt(bone**2 - (reach.length / 2) ** 2) * reach.cross(Vector((1, 0, 0))).normalized()
            if (knee - hip - reach / 2).dot(FORWARD) < 0:
                knee = hip + reach - (knee - hip)
            down = Vector((0, 0, -1))
            turn = {
                "thigh": lambda: down.rotation_difference(knee - hip).to_matrix(),
                "shin": lambda: down.rotation_difference(ankle - knee).to_matrix(),
                "foot": lambda: foot,
            }[name[:-2]]()
        turn = turn or Matrix.Identity(3)
        pose[name] = Matrix.Translation(origin) @ (turn @ rest[name].to_3x3()).to_4x4()
        bone = rig.data.bones[name]
        args = {"parent_matrix": pose[parent], "parent_matrix_local": rest[parent]} if parent else {}
        posed = rig.pose.bones[name]
        posed.matrix_basis = bone.convert_local_to_pose(pose[name], rest[name], invert=True, **args)
        posed.keyframe_insert("rotation_quaternion", frame=frame)
        posed.keyframe_insert("location", frame=frame)


def clip(rig, name, frames, sample):
    action = bpy.data.actions.new(name)
    rig.animation_data_create().action = action
    for frame in range(frames + 1):
        key(rig, frame, *sample(frame / frames))
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, action)
    rig.animation_data.action = None


def rest_ball(side):
    return Vector(BONES[f"toe_{side}"][1])


def idle(t):
    breath = 0.5 - 0.5 * math.cos(math.tau * t)
    sway = math.sin(math.tau * t)
    lean = Matrix.Rotation(math.radians(0.7 * sway), 3, "Y")
    arms = {f"{part}_{side}": pitch(degrees + 1.5 * breath) for side in "lr"
            for part, degrees in (("upper_arm", 1), ("lower_arm", 9), ("hand", 11))}
    return (
        Vector((0.006 * sway, 0, -0.012 - 0.004 * breath)),
        {"spine": lean, "chest": lean @ pitch(-1.2 * breath), "neck": pitch(1), "head": pitch(0.8 * breath)} | arms,
        {side: (rest_ball(side), 0) for side in "lr"},
    )


def walk(t):
    stride = WALK_SPEED * WALK_FRAMES / FPS
    span = stride * STANCE
    feet, turns = {}, {}
    for side, offset in (("l", 0), ("r", 0.5)):
        phase = (t + offset) % 1
        if phase < STANCE:
            u = phase / STANCE
            travel, lift, heel = span * (0.5 - u), 0, 34 * smooth((u - 0.55) / 0.45)
        else:
            u = (phase - STANCE) / (1 - STANCE)
            travel, lift = span * (smooth(u) - 0.5), 0.055 * math.sin(math.pi * u) ** 2
            heel = 34 * (1 - smooth(u * 1.25))
        # The ball sits ahead of the hip at rest, so centre the stride on the hip.
        feet[side] = (rest_ball(side) + FORWARD * (travel - 0.07) + Vector((0, 0, lift)), heel)
        swing = -math.cos(math.tau * (t + offset))  # Each arm opposes the leg on its own side.
        turns |= {f"upper_arm_{side}": pitch(17 * swing), f"lower_arm_{side}": pitch(17 * swing + 16 + 6 * swing),
                  f"hand_{side}": pitch(17 * swing + 20 + 6 * swing)}
    twist = math.cos(math.tau * t)
    yaw = lambda degrees: Matrix.Rotation(math.radians(degrees * twist), 3, "Z")
    turns |= {"hips": yaw(-4), "spine": yaw(0) @ pitch(-1.5), "chest": yaw(5) @ pitch(-2.5), "neck": yaw(2), "head": yaw(0)}
    bob = math.cos(2 * math.tau * t)
    return Vector((0, 0, -0.028 - 0.012 * bob)), turns, feet


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.render.fps = FPS
rig = armature()
for bone in rig.pose.bones:
    bone.rotation_mode = "QUATERNION"
clip(rig, "Idle", 4 * FPS, idle)
clip(rig, "Walk", WALK_FRAMES, walk)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_animation_mode="NLA_TRACKS",
                          export_force_sampling=True, export_yup=True)
print(f"wrote {OUT}")
