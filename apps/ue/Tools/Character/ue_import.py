"""Import the placeholder character and write its definition asset. Run placeholder.py first.

    UnrealEditor-Cmd AnifyUE.uproject -run=pythonscript -script="$PWD/Tools/Character/ue_import.py" -unattended -nosplash

Delete Content/Characters/Placeholder before a repeat import: Interchange does not refresh renamed clips.
"""
import os

import unreal as u

ROOT = u.Paths.convert_relative_path_to_full(u.Paths.project_dir())
SOURCE = os.path.join(ROOT, "Intermediate", "Character", "SK_Placeholder.glb")
DEST = "/Game/Characters/Placeholder"
WALK_SPEED = 120.0  # cm/s, matches WALK_SPEED in placeholder.py.
COLORS = {"Body": (0.52, 0.55, 0.58), "Accent": (0.03, 0.16, 0.2)}
assets = u.EditorAssetLibrary
tools = u.AssetToolsHelpers.get_asset_tools()
mel = u.MaterialEditingLibrary


def material():
    mat = tools.create_asset("M_Placeholder", DEST, u.Material, u.MaterialFactoryNew())
    mat.set_editor_property("used_with_skeletal_mesh", True)
    color = mel.create_material_expression(mat, u.MaterialExpressionVectorParameter, -400, 0)
    color.set_editor_property("parameter_name", "Color")
    rough = mel.create_material_expression(mat, u.MaterialExpressionConstant, -400, 250)
    rough.set_editor_property("r", 0.7)
    assert mel.connect_material_property(color, "", u.MaterialProperty.MP_BASE_COLOR)
    assert mel.connect_material_property(rough, "", u.MaterialProperty.MP_ROUGHNESS)
    # The sample level has no skylight or GI, so a lit surface needs its own fill or its shaded side is black.
    normal = mel.create_material_expression(mat, u.MaterialExpressionVertexNormalWS, -650, 400)
    fill = mel.create_material_expression(mat, u.MaterialExpressionCustom, -400, 400)
    fill.set_editor_property("code", "return Color.rgb * (0.33 + 0.12 * Normal.z);")
    fill.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
    pins = []
    for pin in ("Color", "Normal"):
        entry = u.CustomInput()
        entry.set_editor_property("input_name", pin)
        pins.append(entry)
    fill.set_editor_property("inputs", pins)
    assert mel.connect_material_expressions(color, "", fill, "Color")
    assert mel.connect_material_expressions(normal, "", fill, "Normal")
    assert mel.connect_material_property(fill, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    instances = {}
    for slot, rgb in COLORS.items():
        mi = tools.create_asset(f"MI_Placeholder_{slot}", DEST, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew())
        mel.set_material_instance_parent(mi, mat)
        assert mel.set_material_instance_vector_parameter_value(mi, "Color", u.LinearColor(*rgb, 1))
        instances[slot] = mi
    return instances


def import_glb():
    pipeline = u.InterchangeGenericAssetsPipeline()
    pipeline.get_editor_property("common_meshes_properties").set_editor_property(
        "force_all_mesh_as_type", u.InterchangeForceMeshType.IFMT_SKELETAL_MESH)
    pipeline.get_editor_property("mesh_pipeline").set_editor_property("create_physics_asset", False)
    pipeline.get_editor_property("animation_pipeline").set_editor_property("import_custom_attribute", False)
    pipeline.get_editor_property("material_pipeline").set_editor_property("import_materials", False)
    params = u.ImportAssetParameters()
    params.is_automated = True
    params.replace_existing = True
    params.override_pipelines = [u.SoftObjectPath(pipeline.get_path_name())]
    manager = u.InterchangeManager.get_interchange_manager_scripted()
    found = manager.import_asset(DEST, u.InterchangeManager.create_source_data(SOURCE), params)
    assert found, f"import of {SOURCE} failed"
    mesh = next(a for a in found if isinstance(a, u.SkeletalMesh))
    clips = {next(k for k in ("Idle", "Walk") if k in a.get_name()): a for a in found if isinstance(a, u.AnimSequence)}
    names = {mesh: "SK_Placeholder", mesh.skeleton: "SKEL_Placeholder"} | {a: f"AS_Placeholder_{k}" for k, a in clips.items()}
    for item, name in names.items():
        if item.get_name() != name:
            assert assets.rename_asset(item.get_path_name(), f"{DEST}/{name}")
    return mesh, clips


def definition(mesh, clips):
    factory = u.DataAssetFactory()
    factory.set_editor_property("data_asset_class", u.AnifyCharacterDefinition)
    character = tools.create_asset("DA_Character_Placeholder", DEST, u.AnifyCharacterDefinition, factory)

    def clip(sequence, speed=0.0):
        entry = u.AnifyLocomotionClip()
        entry.set_editor_property("sequence", sequence)
        entry.set_editor_property("ground_speed", speed)
        return entry

    feet = []
    for side in "lr":
        foot = u.AnifyCharacterFoot()
        foot.set_editor_property("ankle", f"foot_{side}")
        foot.set_editor_property("ball", f"toe_{side}")
        feet.append(foot)
    for name, value in {
        "mesh": mesh,
        "feet": feet,
        "locomotion": {u.AnifyLocomotion.IDLE: clip(clips["Idle"]), u.AnifyLocomotion.WALK: clip(clips["Walk"], WALK_SPEED)},
        "walk_speed": WALK_SPEED,
        "run_speed": 200.0,
        "sprint_speed": 280.0,
        "crouch_speed": 90.0,
    }.items():
        character.set_editor_property(name, value)


assert os.path.isfile(SOURCE), f"missing {SOURCE}; run placeholder.py first"
assert not assets.does_directory_exist(DEST), f"delete {DEST} first"
looks = material()
mesh, clips = import_glb()
slots = []
for slot in mesh.materials:  # Iteration yields copies, so collect and write back.
    slot.set_editor_property("material_interface", looks[str(slot.get_editor_property("material_slot_name"))])
    slots.append(slot)
mesh.set_editor_property("materials", slots)
assert [s.get_editor_property("material_interface") for s in mesh.materials] == [looks[k] for k in ("Body", "Accent")]
definition(mesh, clips)
assert assets.save_directory(DEST, only_if_is_dirty=False)
u.log(f"placeholder: {sorted(assets.list_assets(DEST))} bounds={mesh.get_bounds()} length={ {k: a.get_play_length() for k, a in clips.items()} }")
