"""Build the furnished Solace apartment. Reuse the project palette."""

import os
import sys

import unreal as u

DEST = "/Game/Solace"
MAP = DEST + "/Lvl_Solace"
ROOT = u.Paths.convert_relative_path_to_full(u.Paths.project_dir())
assets = u.EditorAssetLibrary
tools = u.AssetToolsHelpers.get_asset_tools()
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
actors = u.get_editor_subsystem(u.EditorActorSubsystem)


sys.path.insert(0, os.path.dirname(__file__))
from palette import MATERIALS, MODEL_TEXTURES, MODEL_DIR, REFLECTANCE
from reflections import PROBES, normal_axis
from plan import walls, furniture

mel = u.MaterialEditingLibrary
instances = {}


def material_asset(name, cls, factory):
    path = DEST + "/" + name
    return (
        assets.load_asset(path)
        if assets.does_asset_exist(path)
        else tools.create_asset(name, DEST, cls, factory())
    )


def finish_master(daylight=None, *, cloth=False):
    name = "M_SolaceUpholstery" if cloth else "M_SolaceDaylight" if daylight else "M_Solace"
    mat = material_asset(name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)

    def node(kind, x, y, **props):
        n = mel.create_material_expression(mat, getattr(u, "MaterialExpression" + kind), x, y)
        for k, v in props.items():
            n.set_editor_property(k, v)
        return n

    def product(a, b, x, y):
        n = node("Multiply", x, y)
        assert mel.connect_material_expressions(a, "", n, "A")
        assert mel.connect_material_expressions(b, "", n, "B")
        return n

    def scalar(name, x, y, value):
        return node("ScalarParameter", x, y, parameter_name=name, default_value=value)

    def out(n, prop):
        assert mel.connect_material_property(n, "", getattr(u.MaterialProperty, "MP_" + prop))

    uv = product(node("TextureCoordinate", -1400, 0), scalar("Tile", -1400, 180, 1), -1140, 0)
    paint = node(
        "TextureSampleParameter2D",
        -940,
        0,
        parameter_name="Paint",
        texture=assets.load_asset("/Game/Apartment/Textures/T_Default_D"),
    )
    assert mel.connect_material_expressions(uv, "", paint, "UVs")
    grain = node("LinearInterpolate", -665, -230)
    assert mel.connect_material_expressions(paint, "", grain, "A")
    average = node("Constant3Vector", -1020, -315, constant=u.LinearColor(0.139, 0.046, 0.016, 1))
    assert mel.connect_material_expressions(average, "", grain, "B")
    assert mel.connect_material_expressions(scalar("GrainBlend", -995, -500, 0), "", grain, "Alpha")
    color = product(
        grain,
        node("VectorParameter", -930, 350, parameter_name="Pigment", default_value=u.LinearColor(1, 1, 1, 1)),
        -620,
        0,
    )
    if cloth:
        chart = node("TextureCoordinate", -1450, 700, coordinate_index=1)
        gain = node("ComponentMask", -1220, 700, r=True, g=False, b=False, a=False)
        assert mel.connect_material_expressions(chart, "", gain, "")
        color = product(color, gain, -445, -100)
    elif daylight:
        chart = node("TextureCoordinate", -1450, 700, coordinate_index=1)
        irradiance = node("TextureSampleParameter2D", -1220, 700, parameter_name="Irradiance", texture=daylight,
                          sampler_type=u.MaterialSamplerType.SAMPLERTYPE_MASKS)
        assert mel.connect_material_expressions(chart, "", irradiance, "UVs")
        gain = product(irradiance, node("Constant", -1110, 1010, r=2.0), -875, 710)
        color = product(color, gain, -445, -100)
    out(color, "BASE_COLOR")
    out(product(color, scalar("Fill", -630, 260, 0.15), -360, 230), "EMISSIVE_COLOR")
    out(scalar("Roughness", -360, 450, 0.65), "ROUGHNESS")
    out(scalar("Metallic", -360, 620, 0), "METALLIC")
    out(scalar("Specular", -360, 810, 0.25), "SPECULAR")
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat


def finish(name):
    if name in instances:
        return instances[name]
    slot = name
    name = slot.removesuffix("_Day").removesuffix("_Fresco")
    spec = MATERIALS[name]
    mi = material_asset(slot, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew)
    parent = day_master if name != slot else master
    vertex_gain = name in ("MI_S9Loam", "MI_S9Meridian", "MI_S9Lagoon", "MI_S9Cordovan")
    mel.set_material_instance_parent(mi, cloth_master if vertex_gain else parent)
    mel.clear_all_material_instance_parameters(mi)
    if slot.endswith("_Fresco"):
        assert mel.set_material_instance_texture_parameter_value(mi, "Irradiance", fresco)
    rgb = spec.get("tint", (1, 1, 1))
    fill = 0.20
    if "glow" in spec:
        rgb = spec["glow"][:3]
        fill = spec["glow"][3]
    if name in ("MI_LibraryLining", "MI_DiningOak", "MI_OakFloor", "MI_CreamPlaster"):
        fill = spec["fill"]
    if name == "MI_ChandelierGlow":
        rgb, fill = (0.83, 0.91, 0.98), 0.82
    if name in ("MI_LampGlow", "MI_DownlightGlow"):
        rgb, fill = (0.92, 0.831, 0.672), 0.73 if name == "MI_DownlightGlow" else 0.54
    if name in ("MI_Walnut", "MI_WalnutDark"):
        rgb = (1.21, 1.36, 1.49) if name == "MI_Walnut" else (0.80, 0.89, 0.99)
    if name in ("MI_BedCushionSage", "MI_CurtainSage"):
        rgb = (0.43, 0.52, 0.44)
    if name in ("MI_KitchenSage", "MI_SageWall"):
        rgb = (0.52, 0.59, 0.51)
    reflectance = REFLECTANCE.get(slot, 1.0)
    if spec.get("two_sided"):
        overrides = mi.get_editor_property("base_property_overrides")
        overrides.set_editor_property("override_two_sided", True)
        overrides.set_editor_property("two_sided", True)
        mi.set_editor_property("base_property_overrides", overrides)
    assert mel.set_material_instance_vector_parameter_value(
        mi, "Pigment", u.LinearColor(*[reflectance * v**2.2 for v in rgb], 1)
    )
    finishes = {
        "MI_Walnut": 0.52, "MI_WalnutDark": 0.61,
        "MI_KitchenSage": 0.55, "MI_KitchenSteel": 0.47, "MI_Marble": 0.34,
        "MI_Brass": 0.43, "MI_KitchenRedEnamel": 0.46,
    }
    for key, value in {
        "Fill": fill,
        "GrainBlend": 0.16 if spec.get("tex") == "Walnut" else 0,
        "Tile": 2.4 if spec.get("tex") == "Walnut" else spec.get("tile", 1),
        "Roughness": finishes.get(name, spec.get("rough", 0.75)),
        "Metallic": spec.get("metal", 0),
    }.items():
        assert mel.set_material_instance_scalar_parameter_value(mi, key, float(value))
    if "tex" in spec:
        tex = finishes_textures.get(spec["tex"])
        if not tex:
            tex = assets.load_asset("/Game/Apartment/Textures/T_" + spec["tex"] + "_D")
        assert tex and mel.set_material_instance_texture_parameter_value(mi, "Paint", tex)
    mel.update_material_instance(mi)
    assert assets.save_loaded_asset(mi, only_if_is_dirty=False)
    instances[slot] = mi
    return mi


def import_piece(part, resolve=finish, *, painted=False):
    task = u.AssetImportTask()
    name = "SM_Solace" + part
    task.filename = os.path.join(ROOT, "Intermediate", "Solace", "meshes", name + ".fbx")
    task.destination_path, task.destination_name = DEST, name
    task.replace_existing = task.automated = True
    opts = u.FbxImportUI()
    opts.import_mesh = True
    opts.import_materials = opts.import_textures = opts.import_animations = False
    opts.mesh_type_to_import = u.FBXImportType.FBXIT_STATIC_MESH
    data = opts.static_mesh_import_data
    data.combine_meshes = True
    if painted:
        data.vertex_color_import_option = u.VertexColorImportOption.REPLACE
    data.auto_generate_collision = data.generate_lightmap_u_vs = False
    data.normal_import_method = u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS
    task.options = opts
    tools.import_asset_tasks([task])
    mesh = assets.load_asset(f"{DEST}/{name}")
    slots = mesh.get_editor_property("static_materials")
    if part == "Dressing":
        channels = mesh.get_num_tex_coords(0)
        sections = mesh.get_num_sections(0)
        u.log(f"[daylight] Dressing: UV channels={channels}, sections={sections}, slots={[str(slot.material_slot_name) for slot in slots]}")
        assert channels == 2 and sections == 5
    if part in ("Shell", "Kitchen", "Lounge", "Dining", "Bedroom", "Entry", "Music", "Study"):
        channels = mesh.get_num_tex_coords(0)
        day = [str(slot.material_slot_name) for slot in slots
               if str(slot.material_slot_name).endswith(("_Day", "_Fresco"))]
        u.log(f"[daylight] {part}: UV channels={channels} slots={day}")
        assert channels == 2 and day
    for i, slot in enumerate(slots):
        mat = resolve(str(slot.material_slot_name).split(".")[0])
        assert mat, slot.material_slot_name
        mesh.set_material(i, mat)
    assert assets.save_loaded_asset(mesh, only_if_is_dirty=False)
    return mesh


def import_texture(label, clamp=False):
    texture_name = "T_Solace" + label
    task = u.AssetImportTask()
    if (MODEL_DIR / "Meridian" / (texture_name + ".png")).is_file():
        task.filename = str(MODEL_DIR / "Meridian" / (texture_name + ".png"))
    elif label in ("Far", "Near"):
        task.filename = str(MODEL_DIR / "Harbour" / (texture_name + ".png"))
    elif label in ("S9Hills", "S9Depot"):
        task.filename = str(MODEL_DIR / "Depot" / (texture_name + ".png"))
    elif label == "S9Fresco":
        task.filename = str(MODEL_DIR / "Fresco" / (texture_name + ".png"))
    elif label == "Quartersawn":
        task.filename = str(MODEL_DIR / "Oak" / (texture_name + ".png"))
    elif label in MODEL_TEXTURES:
        task.filename = str(MODEL_TEXTURES[label])
    else:
        task.filename = os.path.join(ROOT, "Intermediate", "Solace", texture_name + ".png")
    task.destination_path = DEST
    task.automated = task.replace_existing = True
    tools.import_asset_tasks([task])
    texture = assets.load_asset(DEST + "/" + texture_name)
    if label in ("Near", "S9Hills"):
        # Keep the original 2K artwork. Limit the west foreground and east horizon to 11 mips.
        texture.set_editor_property("max_texture_size", 1024)
    if clamp:
        texture.set_editor_property("address_x", u.TextureAddress.TA_CLAMP)
        texture.set_editor_property("address_y", u.TextureAddress.TA_CLAMP)
    assert assets.save_loaded_asset(texture, only_if_is_dirty=False)

    return texture


def import_gain(label):
    texture = import_texture(label, clamp=True)
    texture.set_editor_property("srgb", False)
    texture.set_editor_property("compression_settings", u.TextureCompressionSettings.TC_MASKS)
    assert assets.save_loaded_asset(texture, only_if_is_dirty=False)
    return texture


def glass(label, center, sign, depth, bounds, roughness):
    """Box-project reflected rays into the room, then sample one filtered hemisphere."""
    texture = import_texture(label, clamp=True)
    name = "M_Solace" + label
    mat = material_asset(name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    shader = mel.create_material_expression(mat, u.MaterialExpressionCustom, -270, 0)
    pins = []
    sources = {}
    sky = label in ("West", "Breakfast", "Library", "Bay")
    for key, kind in [
        ("UV", u.MaterialExpressionTextureCoordinate),
        ("EyeDir", u.MaterialExpressionCameraVectorWS),
        ("Probe", u.MaterialExpressionTextureObjectParameter),
        ("Rough", u.MaterialExpressionScalarParameter),
        *([(p, u.MaterialExpressionTextureObjectParameter) for p in ("Distant", "Nearby")] if sky else []),
    ]:
        pin = u.CustomInput()
        pin.set_editor_property("input_name", key)
        pins.append(pin)
        sources[key] = mel.create_material_expression(mat, kind, -630, 160 * len(pins))
    sources["Probe"].set_editor_property("parameter_name", "Interior")
    sources["Probe"].set_editor_property("texture", texture)
    sources["Rough"].set_editor_property("parameter_name", "Roughness")
    sources["Rough"].set_editor_property("default_value", roughness)
    if sky:
        for param, image in (east_skyline if label == "Bay" else skyline).items():
            sources[param].set_editor_property("parameter_name", param)
            sources[param].set_editor_property("texture", image)
    shader.set_editor_property("inputs", pins)
    shader.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
    # Vertical faces use the in-plane horizontal coordinate and 1-Z in metres.
    axis = normal_axis(label)
    normal, tangent = ("y", "x") if axis else ("x", "y")
    y, z = center[1-axis], center[2]
    code = f"""
float2 P = float2(UV.x, 1.0 - UV.y);
float3 R = float3(max(.001, EyeDir.{normal} * {sign}.0), -EyeDir.{tangent}z);
float2 edge = lerp(float2({bounds[0]}, 0), float2({bounds[1]}, 2.9), step(0.0, R.yz));
float2 span = abs(edge - P) / max(abs(R.yz), .0001);
float t = min({depth} / R.x, min(span.x, span.y));
float3 H = float3(0, P - float2({y}, {z})) + t * R;
"""
    if label in ("Mirror", "Pearl"):
        code += """
float2 spanUV = float2(H.x + abs(H.y), max(H.x, abs(H.y)) + abs(H.z));
float2 uvProbe = .5 + .5 * float2(H.y, -H.z) / max(spanUV, .0001);
"""
    else:
        code += """
H /= max(.0001, dot(abs(H), float3(1,1,1)));
float2 uvProbe = .5 + .5 * float2(H.y-H.z, -H.y-H.z);
"""
    mip = "0." if label == "Pearl" else ".28 + 4.1 * Rough"
    code += f"""
float3 bounce = Texture2DSampleLevel(Probe, ProbeSampler, uvProbe, {mip}).rgb;
float grazing = 1 - saturate(R.x);
float edgeLight = grazing * grazing * (1.0 - Rough);
"""
    if label in ("Mirror", "Pearl"):
        code += "return float3(.022,.028,.031) + bounce * (1.04 - Rough + .12 * edgeLight);"
    elif label == "Display":
        code += "return float3(.009,.016,.021) + bounce * (.082 + .24 * edgeLight);"
    elif label == "Oven":
        code += "return float3(.005,.007,.009) + bounce * (.12 + .32 * edgeLight);"
    elif sky:
        # Position is expressed in the window plane, so the X origin
        # cancels. Both banks use +Y toward the south in source metres.
        origin_y, radius = (4.925, 32.) if label == "Bay" else (3., 24.)
        code += f"""
float3 D = -EyeDir;
D.x *= {-sign}.0;
float3 O = float3(0.0, P.x - {origin_y}, P.y - 1.60);
float A = max(dot(D.xy,D.xy), .000001);
float B = dot(O.xy,D.xy);
float T = (sqrt(B*B + A*({radius*radius} - dot(O.xy,O.xy))) - B)/A;
float3 Q = O + T*D;
float2 farUV = .5 + float2(atan2(D.y,D.x), -atan2(D.z,length(D.xy)))*.318309886;
float2 nearUV = .5 + float2(atan2(Q.y,Q.x), -atan2(Q.z,length(Q.xy)))*.318309886;
float3 skyColor = Texture2DSample(Distant, DistantSampler, farUV).rgb;
// Aerial perspective belongs to the distant shore, not the trees outside.
skyColor = lerp(skyColor, float3(.77, .88, 1.), .12);
float4 city = Texture2DSample(Nearby, NearbySampler, nearUV);
float3 outside = lerp(skyColor, city.rgb, city.a);
"""
        if label == "West":
            code += """
float blinds = smoothstep(2.22,2.42,P.y) * (.5 + .5*cos(91.06 * (P.y - 2.234)));
outside *= 1.0 - .10*blinds;
"""
        code += """
return lerp(outside, bounce, .10 + .32*edgeLight);
"""
    shader.set_editor_property("code", code)
    for key, node in sources.items():
        assert mel.connect_material_expressions(node, "", shader, key)
    assert mel.connect_material_property(shader, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    instances[name] = mat


def privacy_glass():
    """Diffuse privacy glazing behind the headboard, shelves and bath."""
    name = "M_SolacePrivacy"
    mat = material_asset(name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    shader = mel.create_material_expression(mat, u.MaterialExpressionCustom, -260, 0)
    pin = u.CustomInput()
    pin.set_editor_property("input_name", "UV")
    shader.set_editor_property("inputs", [pin])
    shader.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
    shader.set_editor_property("code", """
float z = 1.0 - UV.y;
float glow = smoothstep(.06, 2.55, z + .12 * cos(1.85 * UV.x));
float rib = 1 - .054 * abs(frac(UV.x * 37.0) - .5);
return rib * lerp(float3(.24,.34,.36), float3(.68,.75,.79), glow);
""")
    uv = mel.create_material_expression(mat, u.MaterialExpressionTextureCoordinate, -500, 0)
    assert mel.connect_material_expressions(uv, "", shader, "UV")
    assert mel.connect_material_property(shader, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    instances[name] = mat


def contact_atlas():
    tex = import_texture("Occlusion", clamp=True)
    tex.set_editor_property("srgb", False)
    tex.set_editor_property("compression_settings", u.TextureCompressionSettings.TC_GRAYSCALE)
    assert assets.save_loaded_asset(tex, only_if_is_dirty=False)
    name = "M_SolaceOcclusion"
    mat = material_asset(name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("blend_mode", u.BlendMode.BLEND_TRANSLUCENT)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    sample = mel.create_material_expression(mat, u.MaterialExpressionTextureSample, -300, 0)
    sample.set_editor_property("texture", tex)
    sample.set_editor_property("sampler_type", u.MaterialSamplerType.SAMPLERTYPE_LINEAR_GRAYSCALE)
    assert mel.connect_material_property(sample, "R", u.MaterialProperty.MP_OPACITY)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    instances[name] = mat


def contact_material():
    name = "M_SolaceContact"
    mat = material_asset(name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("blend_mode", u.BlendMode.BLEND_TRANSLUCENT)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    uv = mel.create_material_expression(mat, u.MaterialExpressionTextureCoordinate, -500, 0)
    custom = mel.create_material_expression(mat, u.MaterialExpressionCustom, -260, 0)
    # Slot zero is an offset so existing static furniture keeps its .39 opacity.
    delta = mel.create_material_expression(mat, u.MaterialExpressionScalarParameter, -500, 160)
    delta.set_editor_property("parameter_name", "ContactOpacityOffset")
    delta.set_editor_property("use_custom_primitive_data", True)
    delta.set_editor_property("primitive_data_index", 0)
    pins = []
    for label in ("UV", "OpacityOffset"):
        pin = u.CustomInput()
        pin.set_editor_property("input_name", label)
        pins.append(pin)
    custom.set_editor_property("inputs", pins)
    custom.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT1)
    custom.set_editor_property(
        "code",
        """
float2 p = UV - 0.5;
return (0.39 + OpacityOffset) * exp(-dot(p,p)*18);""",
    )
    assert mel.connect_material_expressions(uv, "", custom, "UV")
    assert mel.connect_material_expressions(delta, "", custom, "OpacityOffset")
    assert mel.connect_material_property(custom, "", u.MaterialProperty.MP_OPACITY)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat


def spawn(cls, label, loc=(0, 0, 0), pitch=0, yaw=0):
    actor = actors.spawn_actor_from_class(cls, u.Vector(*loc), u.Rotator(roll=0, pitch=pitch, yaw=yaw))
    actor.set_actor_label(label)
    return actor


def grade():
    """Fixed exposure and restrained bloom through the engine's own tonemapper."""
    volume = spawn(u.PostProcessVolume, "Grade")
    volume.set_editor_property("unbound", True)
    settings = volume.settings
    for key, value in {
        "auto_exposure_method": u.AutoExposureMethod.AEM_MANUAL,
        "auto_exposure_bias": 0.0,
        "auto_exposure_apply_physical_camera_exposure": False,
        "bloom_intensity": 0.3,
        "bloom_threshold": 0.8,
        "ambient_occlusion_intensity": 0.35,
        "vignette_intensity": 0.0,
        "motion_blur_amount": 0.0,
    }.items():
        settings.set_editor_property("override_" + key, True)
        settings.set_editor_property(key, value)
    volume.set_editor_property("settings", settings)


def build():
    if assets.does_asset_exist(MAP):
        assert levels.load_level(MAP)
        actors.destroy_actors(actors.get_all_level_actors())
    else:
        assert levels.new_level(MAP)
    world = u.get_editor_subsystem(u.UnrealEditorSubsystem).get_editor_world()
    world.get_world_settings().set_editor_property("default_game_mode", u.AnifySuiteMode)
    spawn(u.PlayerStart, "Visitor", (134, 121, 94), yaw=-164)
    # One continuous floor and simple solid envelopes. Chair legs, slats and
    # textile folds cannot catch the player or let them walk under a worktop.
    cube = assets.load_asset("/Engine/BasicShapes/Cube")

    def solid(label, a, b, c, d, h=2.9, base=0):
        actor = spawn(u.StaticMeshActor, "Solid_" + label, ((a + c) * 50, (b + d) * 50, base * 100 + h * 50))
        actor.set_actor_hidden_in_game(True)
        actor.set_actor_scale3d(u.Vector(c - a, d - b, h))
        mesh = actor.static_mesh_component
        mesh.set_static_mesh(cube)
        mesh.set_visibility(False)
        mesh.set_cast_shadow(False)
        mesh.set_collision_profile_name("BlockAll")

    solid("Floor", -3.6, -2.5, 15, 14.74, 0.12, -0.12)
    solid("Ceiling", -3.6, -2.5, 15, 14.74, 0.12, 2.9)
    for i, bounds in enumerate(walls):
        solid(str(i), *bounds)
    for label, bounds in furniture.items():
        solid(label, *bounds)

    shade = contact_material()
    instances["M_SolaceContact"] = shade
    contact_atlas()
    privacy_glass()
    for label, spec in PROBES.items():
        glass(label, *spec)
    for part in (
        "Contacts",
        "Occlusion",
        "Shell",
        "Lounge",
        "Kitchen",
        "Light",
        "Dining",
        "Study",
        "Bedroom",
        "Dressing",
        "Wet",
        "Laundry",
        "Music",
        "Entry",
    ):
        comp = spawn(u.StaticMeshActor, part).static_mesh_component
        comp.set_static_mesh(import_piece(part))
        comp.set_collision_profile_name("NoCollision")
        comp.get_owner().set_actor_enable_collision(False)
        comp.set_cast_shadow(part not in ("Light", "Contacts", "Occlusion"))

    def contact_plane(label, x, y, z, w, d, opacity=None):
        contact = spawn(u.StaticMeshActor, label, (x, y, z))
        comp = contact.static_mesh_component
        if opacity is not None:
            comp.set_default_custom_primitive_data_float(0, opacity - .39)
            contact.tags = [u.Name("Suite" + label)]
            comp.set_editor_property("mobility", u.ComponentMobility.MOVABLE)
        contact.set_actor_scale3d(u.Vector(w, d, 1))
        comp.set_static_mesh(assets.load_asset("/Engine/BasicShapes/Plane"))
        comp.set_material(0, shade)
        comp.set_collision_profile_name("NoCollision")
        contact.set_actor_enable_collision(False)
        comp.set_cast_shadow(False)

    for label in ("LeftFoot", "RightFoot"):
        contact_plane(label, 0, 0, 0.4, .2326, .1635, opacity=.628)
    contact_plane("Body", 0, 0, 0.3, 1.12, 1.065, opacity=.105)
    for key, (a, b, c, d, _) in furniture.items():
        if key in ("gallery", "bay", "washer", "sink", "linen", "basins", "tub", "wc", "towels", "shower"):
            continue
        if b >= 8.46 or a >= 3.66:
            contact_plane("Shade_" + key, (a + c) * 50, (b + d) * 50, 2.1, (c - a) * 1.56, (d - b) * 1.56)
    sun = spawn(u.DirectionalLight, "Day", (0, 0, 500), -23, -17).light_component
    sun.set_editor_property("mobility", u.ComponentMobility.MOVABLE)
    sun.set_light_color(u.LinearColor(1, 0.9, 0.76, 1))
    sun.set_intensity(1.62)
    for label, loc, power, radius, color in [
        ("Window", (-235, 0, 165), 161, 720, (0.86, 0.94, 1)),
        ("Pendant", (-110, -80, 191), 4, 339, (1, 0.86, 0.69)),
        ("Counter", (220, -29, 183), 21, 378, (1, 0.90, 0.75)),
        ("Hob", (125, -94, 175), 24, 366, (1, 0.90, 0.75)),
        ("Lobby", (247, 153, 232), 17, 250, (1, 0.75, 0.49)),
        ("Table", (33, 543, 194), 24, 341, (1, 0.83, 0.65)),
        ("Buffet", (48, 679, 131), 51, 293, (1, 0.89, 0.73)),
        ("Dining", (-262, 571, 138), 132, 540, (0.88, 0.95, 1)),
        ("Books", (-264, 1178, 137), 123, 538, (0.89, 0.96, 1)),
        ("Desk", (14, 981, 241), 76, 686, (1, 0.85, 0.67)),
        ("Piano", (565, -66, 165), 84, 385, (1, 0.84, 0.61)),
        ("Music", (776, 98, 168), 138, 346, (1, 0.92, 0.82)),
        ("Entrance", (1367, 68, 241), 45, 372, (1, 0.83, 0.68)),
        ("EntryFill", (1371, 106, 151), 87, 448, (1, 0.94, 0.83)),
        ("Utility", (1084, -36, 252), 64, 358, (1, 0.96, 0.88)),
        ("UtilityFill", (1061, -49, 144), 32, 251, (1, 0.92, 0.81)),
        ("Keys", (1087, 208, 152), 98, 267, (1, 0.86, 0.7)),
        ("Gallery", (725, 468, 148), 129, 407, (1, 0.87, 0.68)),
        ("Bay", (1210, 492, 144), 23, 507, (0.89, 0.96, 1)),
        ("Vanity", (536, 872, 164), 147, 394, (1, 0.84, 0.67)),
        ("Bed", (680, 1128, 164), 82, 471, (1, 0.86, 0.72)),
        ("Chaise", (813, 1306, 152), 42, 437, (0.91, 0.95, 1)),
        ("Nightstand", (525, 1367, 123), 16, 252, (1, 0.85, 0.63)),
        ("Robes", (1227, 806, 152), 125, 405, (1, 0.91, 0.78)),
        ("Bath", (1178, 1114, 161), 103, 343, (1, 0.92, 0.79)),
        ("Rain", (1319, 1293, 158), 113, 373, (0.89, 0.96, 1)),
        ("Sidelight", (1049, 1451, 152), 9, 279, (0.86, 0.95, 1)),
    ]:
        if label in ("Counter", "Hob", "Utility", "Table", "Entrance", "Pendant", "Sidelight", "Lobby", "Desk", "Bay"):
            # Aim the fixture at its work surface, away from the ceiling.
            pitch, yaw = {
                "Counter": (-10, -103), "Hob": (-12, 3),
                "Utility": (-51, -90), "Table": (-90, 0), "Entrance": (-68, -75),
                "Pendant": (-41, -90), "Sidelight": (-32, -21),
                # The hall console is 28 degrees off axis. The coffee machine
                # behind the partition is 54 degrees away and must stay outside.
                "Lobby": (-90, 0),
                # Cross the writing surface toward the model ship, keeping
                # the lamp clear of the ceiling above the visitor.
                "Desk": (-20, 90),
                # Confine the bay light to the seat, clear of the wardrobe behind the partition.
                "Bay": (0, 0),
            }[label]
            light = spawn(u.SpotLight, label, loc, pitch, yaw).light_component
            inner = {"Counter": 59, "Hob": 59, "Desk": 29, "Bay": 13}
            light.set_inner_cone_angle(inner.get(label, 23))
            outer = {"Counter": 80, "Hob": 80, "Lobby": 44, "Desk": 58, "Bay": 32}
            light.set_outer_cone_angle(outer.get(label, 71))
        else:
            light = spawn(u.PointLight, label, loc).light_component
        light.set_editor_property("mobility", u.ComponentMobility.MOVABLE)
        light.set_intensity_units(u.LightUnits.LUMENS)
        light.set_intensity(power)
        light.set_light_color(u.LinearColor(*color, 1))
        light.set_attenuation_radius(radius)
        local = label in (
            "Counter", "Hob", "Window", "Pendant", "Gallery", "Bed", "Chaise", "Bay", "Keys", "Entrance", "EntryFill",
            "Bath", "Rain", "Sidelight",
            "Dining", "Table", "Buffet", "Desk", "Books", "Utility", "UtilityFill", "Piano", "Music", "Vanity", "Nightstand",
            "Robes",
        )
        light.set_source_radius(52 if label == "Desk" else 32 if local else 13)
        light.set_cast_shadows(False)
        # Grazing the upper rail produces a white disc on the underside of the shelf.
        specular = .025 if label == "Desk" else 0.09 if local else 0.16
        light.set_editor_property("specular_scale", 0.018 if label in ("Counter", "Hob", "Robes") else specular)
    grade()
    from city import populate
    populate()
    assert levels.save_current_level()


def import_surfaces():
    """The plain, marble and tile paints of surfaces.py."""
    for name in ("T_Default_D", "T_Marble_D", "T_WallTile_D"):
        task = u.AssetImportTask()
        task.filename = os.path.join(ROOT, "Intermediate", "Solace", "Surfaces", name + ".png")
        task.destination_path = "/Game/Apartment/Textures"
        task.automated = task.replace_existing = task.save = True
        tools.import_asset_tasks([task])
        assert task.get_editor_property("imported_object_paths"), task.filename


if __name__ == "__main__":
    import_surfaces()
    skyline = {"Distant": import_texture("Far", clamp=True), "Nearby": import_texture("Near", clamp=True)}
    east_skyline = {"Distant": import_texture("S9Hills", clamp=True), "Nearby": import_texture("S9Depot", clamp=True)}
    finishes_textures = {
        **{name: import_texture(name, clamp=True) for name in MODEL_TEXTURES},
        "Quartersawn": import_texture("Quartersawn"),
        "Quartz": import_texture("Quartz"),
        "Walnut": import_texture("Veneer"),
        "Prints": import_texture("Prints"),
    }
    fresco = import_gain("S9Fresco")
    day_master = finish_master(import_gain("Daylight"))
    cloth_master = finish_master(cloth=True)
    master = finish_master()
    build()
