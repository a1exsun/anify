"""Import what the rooms loaded at run time need: their material, the door that leads to them, and the table for creating one.

Run door.py and bench.py in Blender first, then
UnrealEditor-Cmd AnifyUE.uproject -run=pythonscript -script=<this file> -AllowCommandletRendering
"""

import os

import unreal as u

DEST = "/Game/Rooms"
assets = u.EditorAssetLibrary
mel = u.MaterialEditingLibrary


def room_material():
    """Colour and glow of one glTF material, each a factor times a picture."""
    path = DEST + "/M_Room"
    mat = assets.load_asset(path) if assets.does_asset_exist(path) else \
        u.AssetToolsHelpers.get_asset_tools().create_asset("M_Room", DEST, u.Material, u.MaterialFactoryNew())
    mel.delete_all_material_expressions(mat)
    # Curtains and lamp shades are single sheets, and Blender marks every material double-sided.
    mat.set_editor_property("two_sided", True)
    # The pieces of a table game are drawn as instances. A packaged build cannot add this by itself.
    mat.set_editor_property("used_with_instanced_static_meshes", True)

    def node(kind, x, y, **props):
        made = mel.create_material_expression(mat, getattr(u, "MaterialExpression" + kind), x, y)
        for key, value in props.items():
            made.set_editor_property(key, value)
        return made

    def combine(kind, a, b, x, y):
        made = node(kind, x, y)
        assert mel.connect_material_expressions(a, "", made, "A")
        assert mel.connect_material_expressions(b, "", made, "B")
        return made

    def out(source, prop):
        assert mel.connect_material_property(source, "", getattr(u.MaterialProperty, "MP_" + prop))

    def scalar(name, y, value):
        return node("ScalarParameter", -500, y, parameter_name=name, default_value=value)

    def picture(name, factor, y, rgb):
        paint = node("TextureSampleParameter2D", -900, y, parameter_name=name,
                     texture=assets.load_asset("/Engine/EngineResources/WhiteSquareTexture"))
        tint = node("VectorParameter", -900, y + 250, parameter_name=factor, default_value=u.LinearColor(*rgb, 1))
        return combine("Multiply", paint, tint, -600, y)

    color = picture("Paint", "Color", 0, (1, 1, 1))
    out(color, "BASE_COLOR")
    # There is no bounced light on the phone tier: a share of the colour stands in for it, as in M_Solace.
    ambient = combine("Multiply", color, node("Constant", -500, 300, r=.45), -300, 200)
    out(combine("Add", ambient, picture("GlowPaint", "Glow", 500, (0, 0, 0)), -100, 200), "EMISSIVE_COLOR")
    out(scalar("Roughness", 600, .7), "ROUGHNESS")
    out(scalar("Metallic", 700, 0), "METALLIC")
    out(node("Constant", -500, 800, r=.25), "SPECULAR")
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)


def furniture(name):
    """The finishes are the apartment's own, so only the mesh is new. The importer makes one simple hull to bump into."""
    task = u.AssetImportTask()
    task.filename = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), "Intermediate", "Solace", "meshes", name + ".fbx")
    task.destination_path, task.destination_name = DEST, name
    task.replace_existing = task.automated = True
    options = u.FbxImportUI()
    options.import_mesh = True
    options.import_materials = options.import_textures = options.import_animations = False
    options.mesh_type_to_import = u.FBXImportType.FBXIT_STATIC_MESH
    data = options.static_mesh_import_data
    data.combine_meshes = True
    data.auto_generate_collision = True
    data.generate_lightmap_u_vs = False
    data.normal_import_method = u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS
    task.options = options
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    mesh = assets.load_asset(f"{DEST}/{name}")
    for i, slot in enumerate(mesh.get_editor_property("static_materials")):
        finish = assets.load_asset("/Game/Solace/" + str(slot.material_slot_name).split(".")[0])
        assert finish, slot.material_slot_name
        mesh.set_material(i, finish)
    assert assets.save_loaded_asset(mesh, only_if_is_dirty=False)


if __name__ == "__main__":
    room_material()
    for piece in ("SM_RoomDoor", "SM_SceneBench"):
        furniture(piece)
