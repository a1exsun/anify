"""UE editor pass. Keep the original room exports intact while iterating on the district."""

import json
from math import cos, sin, radians
import os
from pathlib import Path
import sys
import unreal as u

sys.path.insert(0, os.path.dirname(__file__))
from harbour import chord, mist
from harbour.evening import surface, install as dusk, TREES, trees
from level import (
    ROOT,
    DEST,
    MAP,
    actors,
    levels,
    assets,
    spawn,
    import_piece,
    import_texture,
    material_asset,
    mel,
)

MANIFEST = Path(ROOT) / "Intermediate" / "Solace" / "harbour"
FINISHES = {
    "Matte": (0.76, 0.0, 0.54, 0.19),
    "Metal": (0.37, 0.56, 0.47, 0.46),
    "Glow": (0.51, 0.0, 1.85, 0.08),
}


def glass():
    mat = material_asset("MI_MeridianPane", u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("blend_mode", u.BlendMode.BLEND_TRANSLUCENT)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    mat.set_editor_property("two_sided", True)
    tint = mel.create_material_expression(mat, u.MaterialExpressionCustom, -370, -150)
    tint.set_editor_property(
        "code",
        """
        float lon=atan2(R.y,R.x)*.31830989+.5;
        float lat=(1.5707963-asin(clamp(R.z,0.,1.)))*.561723;
        float2 panorama=float2(frac(lon)*.9921875+.00390625,
            (step(1.,lon)+step(lon,-.00001)+lat*.984375+.0078125)*.5);
        float3 light=Texture2DSampleLevel(Dome,DomeSampler,panorama,2.5).rgb;
        return lerp(float3(.069,.093,.124),light*.81,smoothstep(-.17,.32,R.z));
    """,
    )
    pins = []
    for field in ("R", "Dome"):
        pin = u.CustomInput()
        pin.set_editor_property("input_name", field)
        pins.append(pin)
    tint.set_editor_property("inputs", pins)
    tint.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
    ray = mel.create_material_expression(mat, u.MaterialExpressionReflectionVectorWS, -813, -278)
    dome = mel.create_material_expression(mat, u.MaterialExpressionTextureObject, -860, -503)
    dome.set_editor_property("texture", assets.load_asset(DEST + "/T_SolaceVesper"))
    assert mel.connect_material_expressions(ray, "", tint, "R")
    assert mel.connect_material_expressions(dome, "", tint, "Dome")
    assert mel.connect_material_property(tint, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    angle = mel.create_material_expression(mat, u.MaterialExpressionFresnel, -600, 80)
    angle.set_editor_property("exponent", 3.3)
    angle.set_editor_property("base_reflect_fraction", 0.145)
    scale = mel.create_material_expression(mat, u.MaterialExpressionMultiply, -300, 80)
    scale.set_editor_property("const_b", 0.46)
    assert mel.connect_material_expressions(angle, "", scale, "A")
    assert mel.connect_material_property(scale, "", u.MaterialProperty.MP_OPACITY)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat


def readout(texture, name):
    mat = material_asset(name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    delay = mel.create_material_expression(mat, u.MaterialExpressionScalarParameter, -960, 130)
    delay.set_editor_property("parameter_name", "FloorCell")
    delay.set_editor_property("use_custom_primitive_data", True)
    delay.set_editor_property("primitive_data_index", 0)
    zero = mel.create_material_expression(mat, u.MaterialExpressionConstant, -960, 360)
    offset = mel.create_material_expression(mat, u.MaterialExpressionAppendVector, -700, 155)
    assert mel.connect_material_expressions(delay, "", offset, "A")
    assert mel.connect_material_expressions(zero, "", offset, "B")
    uv = mel.create_material_expression(mat, u.MaterialExpressionTextureCoordinate, -690, -100)
    cell = mel.create_material_expression(mat, u.MaterialExpressionAdd, -500, 20)
    assert mel.connect_material_expressions(uv, "", cell, "A")
    assert mel.connect_material_expressions(offset, "", cell, "B")
    face = mel.create_material_expression(mat, u.MaterialExpressionTextureSample, -285, 0)
    face.set_editor_property("texture", texture)
    assert mel.connect_material_expressions(cell, "", face, "UVs")
    assert mel.connect_material_property(face, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat


def sky(texture):
    mat = material_asset("MI_NimbusSky", u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    image = mel.create_material_expression(mat, u.MaterialExpressionTextureSample, -526, 0)
    image.set_editor_property("texture", texture)
    light = mel.create_material_expression(mat, u.MaterialExpressionMultiply, -205, 0)
    light.set_editor_property("const_b", 1.32)
    assert mel.connect_material_expressions(image, "", light, "A")
    assert mel.connect_material_property(light, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat


def materials(charts, slots, refresh):
    dome = dusk() if refresh or "Nimbus" in charts else None
    parent = surface() if refresh else assets.load_asset(DEST + "/M_SolaceHarbour")
    result = {}
    for chart in charts:
        if chart == "Nimbus":
            result["MI_NimbusSky"] = sky(dome)
            continue
        tex = import_texture(chart, clamp=True)
        if chart == "Paper":
            from harbour.projection import projector

            result["MI_PaperPicture"] = projector(tex)
            continue
        if chart == "Meridian":
            result["MI_MeridianPane"] = glass()
        if chart in ("Meridian", "Surf"):
            name = f"MI_{chart}Readout"
            result[name] = readout(tex, name)
        for suffix, params in FINISHES.items():
            key = f"MI_{chart}{suffix}"
            if key not in slots:
                continue
            mat = material_asset(key, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew)
            mel.set_material_instance_parent(mat, parent)
            mel.clear_all_material_instance_parameters(mat)
            assert mel.set_material_instance_texture_parameter_value(mat, "Chart", tex)
            if key == "MI_CrownMatte":
                assert mel.set_material_instance_scalar_parameter_value(mat, "Crown", 1.0)
            for k, val in zip(("Roughness", "Metallic", "Fill", "Specular"), params):
                assert mel.set_material_instance_scalar_parameter_value(mat, k, float(val))
            mel.update_material_instance(mat)
            assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
            result[key] = mat
    return result


def paving(slots):
    """All horizontal ground receivers at the same elevation share a single light plate."""
    ao = import_texture("Dapple", clamp=True)
    ao.set_editor_property("srgb", False)
    ao.set_editor_property("compression_settings", u.TextureCompressionSettings.TC_ALPHA)
    assert assets.save_loaded_asset(ao, only_if_is_dirty=False)
    parent = surface(ao)
    result = {}
    for name in sorted(slots):
        chart = name[len("MI_") : -len("Paved")]
        mat = material_asset(name, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew)
        mel.set_material_instance_parent(mat, parent)
        mel.clear_all_material_instance_parameters(mat)
        assert mel.set_material_instance_texture_parameter_value(
            mat, "Chart", assets.load_asset(DEST + "/T_Solace" + chart)
        )
        if chart == "Piazza":
            assert mel.set_material_instance_scalar_parameter_value(mat, "Piazza", 1.0)
        mel.update_material_instance(mat)
        assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
        result[name] = mat
    return result


def cm(p):
    return tuple(v * 100 for v in p)


def install(record, mesh):
    cube = assets.load_asset("/Engine/BasicShapes/Cube")
    label = record["label"]
    tag = "Meridian_" + label

    def add(cls, name, p, pitch=0, yaw=0):
        actor = spawn(cls, name, cm(p), pitch, yaw)
        actor.set_editor_property("tags", [tag])
        actor.set_folder_path("Meridian/" + label)
        return actor

    for i, transform in enumerate(record["actors"]):
        offset = transform[:3]
        yaw, scale = transform[3:] or (0, 1)
        c, s = cos(radians(yaw)), sin(radians(yaw))

        def placed(p):
            x, y, z = p
            return [a * scale + b for a, b in zip((c * x - s * y, s * x + c * y, z), offset)]

        kind = u.MeridianKeys if label == "Strings" else u.StaticMeshActor
        visual = add(kind, f"{label}_{i}", offset, yaw=yaw)
        if label == "Strings":
            visual.set_editor_property("string_note", instrument("SC_Harp", chord.pluck))
        visual.set_actor_scale3d(u.Vector(scale, scale, scale))
        part = visual.static_mesh_component
        if label in ("PortLoop", "SunsetCoach", "ShortHand", "LongHand", "WindSails", "RunnerStone"):
            part.set_editor_property("mobility", u.ComponentMobility.MOVABLE)
        part.set_static_mesh(mesh)
        part.set_collision_profile_name("NoCollision")
        visual.set_actor_enable_collision(False)
        part.set_cast_shadow(record["shadow"])
        for j, (p, size, rot) in enumerate(record["solids"]):
            barrier = add(u.StaticMeshActor, f"Block_{label}_{i}_{j}", placed(p), rot[0], yaw + rot[1])
            barrier.set_actor_hidden_in_game(True)
            barrier.set_actor_scale3d(u.Vector(*(v * scale for v in size)))
            shape = barrier.static_mesh_component
            shape.set_static_mesh(cube)
            shape.set_visibility(False)
            shape.set_cast_shadow(False)
            shape.set_collision_profile_name("BlockAll")
        for j, (p, power, radius, rgb) in enumerate(record["lamps"]):
            lamp = add(u.PointLight, f"Glow_{label}_{i}_{j}", placed(p)).light_component
            lamp.set_editor_property("mobility", u.ComponentMobility.MOVABLE)
            lamp.set_intensity_units(u.LightUnits.LUMENS)
            lamp.set_intensity(power)
            lamp.set_light_color(u.LinearColor(*rgb, 1))
            lamp.set_attenuation_radius(radius * 100 * scale)
            lamp.set_source_radius(34)
            lamp.set_cast_shadows(False)
            lamp.set_editor_property("specular_scale", 0.14)


def transit(meshes):
    car = spawn(u.SolaceTransit, "Express")
    car.set_editor_property("tags", ["Meridian_Express"])
    for component in car.get_components_by_class(u.StaticMeshComponent):
        name = component.get_name()
        part = "LiftLeaf" if name.startswith(("Lift", "Lobby")) else name
        if name.startswith("Street"):
            part = "StreetLeaf"
        if part not in meshes:
            meshes[part] = assets.load_asset(DEST + "/SM_Solace" + part)
        assert meshes[part], part
        component.set_static_mesh(meshes[part])
        assert component.get_editor_property("static_mesh") == meshes[part]
        u.log("[meridian] " + name + " -> " + part)


WHEEL = {"HaloRim", "HaloLeaf", "HaloGate", "HaloBerry", "HaloLagoon", "HaloGold"}


CHIME = {"Cedar", "Braids"}


ROLLER = {"TideBall", "TideReadout", "TideMarker"}


INCLINE = {"Pippin", "PippinLeaf", "PeakLeaf"}


FERRY = {"Swift", "SwiftLeaf", "LandLeaf"}


def attraction(cls, name, position, keys, meshes):
    ride = spawn(cls, name, cm(position))
    ride.set_editor_property("tags", ["Meridian_" + name, "SolaceStreet"])
    for component in ride.get_components_by_class(u.StaticMeshComponent):
        key = component.get_name().partition("_")[0]
        assert key in keys, key
        if key not in meshes:
            meshes[key] = assets.load_asset(DEST + "/SM_Solace" + key)
        assert meshes[key], key
        component.set_static_mesh(meshes[key])
        assert component.get_editor_property("static_mesh") == meshes[key]
    return ride


def instrument(stem, render):
    target = MANIFEST.parent / (stem + ".wav")
    render(target)
    task = u.AssetImportTask()
    task.filename = str(target)
    task.destination_path = DEST
    task.automated = task.replace_existing = task.save = True
    task.factory = u.SoundFactory()
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    sound = assets.load_asset(DEST + "/" + stem)
    assert isinstance(sound, u.SoundWave), sound
    return sound


# Metres from mesh bounds centre at the Solace view-distance scale (1).
# Room contents behind deep reveals can retire before street furniture.
# Keep all facades, large vegetation, luminous signs and silhouettes.
DETAIL_RADIUS = {
    **dict.fromkeys(
        "Stalls Pinwheel Puffins SealPups Picture Exposure FieldCamera Treadle Wok Listening Folding Baskets Porter Salon".split(),
        24,
    ),
    **dict.fromkeys(
        "PostOffice BirchLobby RaceDay Trophy UmeHouse Wagashi PottersWheel ServiceYama Minute Fleur Cello Arco Rental Longboards Creamery Claw Drums DrumScreen Change Spyglass Roller SunLab RecordShop WashHouse SouthWind Chow Service ColdCase DryGoods Till Club Cashier Scullery BreadBin Bakehouse Barista TeaCakes TeaTable TeaBar TeaScreen Koi".split(),
        33,
    ),
    **dict.fromkeys(
        "WindStrips Salvia Coral Gliders Triumph Grist BookCafe Veranda Safety Lounger Picnic Vitrine Concierge Rose Divan Letters Palm Auditorium LobbyGull Pomelo Shoal Camellia CeladonStall Sundae LeftLuggage Pendulum".split(),
        43,
    ),
    **dict.fromkeys(
        "Cetacea HaloBeds Periodicals FolioStack Returns StudyHall Waiting Arrivals Daisy Violet TreeWell CityBike ParcelBike PostBag Petals".split(),
        55,
    ),
}


def zones():
    """Mark render groups explicitly. Elevators, stairs, sun and collision stay in the world."""
    for actor in actors.get_all_level_actors():
        if not isinstance(actor, (u.StaticMeshActor, u.PointLight, u.SpotLight)):
            continue
        if actor.get_editor_property("hidden"):
            continue
        tags = [str(t) for t in actor.tags]
        key = next((t[9:] for t in tags if t.startswith("Meridian_")), None)
        if key and isinstance(actor, u.StaticMeshActor):
            part = actor.static_mesh_component
            radius = DETAIL_RADIUS.get(key, 0) * 100
            if part.get_editor_property("ld_max_draw_distance") != radius:
                part.set_editor_property("ld_max_draw_distance", radius)
        if key in ("Stairwell", "Flight"):
            continue
        zone = "SolaceHome" if key in (None, "Landing") else "SolaceStreet"
        if (
            key is None
            and isinstance(actor, u.StaticMeshActor)
            and actor.get_actor_label()
            in {
                "Lounge",
                "Kitchen",
                "Dining",
                "Study",
                "Bedroom",
                "Dressing",
                "Wet",
                "Laundry",
                "Music",
                "Entry",
            }
        ):
            zone = "SolaceContents"
        groups = {"SolaceHome", "SolaceContents", "SolaceStreet"}
        if groups.intersection(tags) != {zone}:
            actor.set_editor_property("tags", [t for t in tags if t not in groups] + [zone])


def populate(*, selected=None, charts=None):
    records = [json.loads(path.read_text()) for path in sorted(MANIFEST.glob("*.json"))]
    assert records, "Export the harbour with Blender first"
    if selected is not None:
        records = [r for r in records if r["label"] in selected]
        assert not selected - {r["label"] for r in records} - {"HomeLeaf"}, selected
    make_lift = selected is None or any(
        key in selected for key in ("HomeLeaf", "Cabin", "LiftLeaf", "StreetLeaf")
    )
    tags = {"Meridian_" + r["label"] for r in records}
    if make_lift:
        tags.add("Meridian_Express")
    make_wheel = selected is None or bool(WHEEL.intersection(selected))
    if make_wheel:
        tags.add("Meridian_Halo")
    make_incline = selected is None or bool(INCLINE.intersection(selected))
    if make_incline:
        tags.add("Meridian_HillLine")
    make_ferry = selected is None or bool(FERRY.intersection(selected))
    if make_ferry:
        tags.add("Meridian_HarbourLine")
    make_chime = selected is None or bool(CHIME.intersection(selected))
    if make_chime:
        tags.add("Meridian_Bell")
    make_roller = selected is None or bool(ROLLER.intersection(selected))
    if make_roller:
        tags.add("Meridian_RollingTide")
    old = [a for a in actors.get_all_level_actors() if any(str(t) in tags for t in a.tags)]
    if old:
        assert actors.destroy_actors(old)
    if charts is None:
        charts = {key for record in records for key in record["charts"]}
    slots = {m for r in records for m in r["slots"]}
    finishes = materials(sorted(charts), slots, selected is None) if charts else {}

    if any(r["label"] == "Basin" for r in records):
        from harbour import water

        finishes.update(water.install())

    if any(r["label"] == "Ocean" for r in records):
        from harbour import tidal

        finishes["MI_MeridianTide"] = tidal.ocean()
    if any(r["label"] == "Stillwater" for r in records):
        from harbour import swim

        finishes["MI_MeridianRipple"] = swim.ripples()
    if any(r["label"] == "Koi" for r in records):
        from harbour import swim

        finishes["MI_MeridianCarp"] = swim.install()

    if any(r["label"] == "WindStrips" for r in records):
        from harbour import swim

        finishes["MI_MeridianBreeze"] = swim.install("Breeze", swim.BREEZE)

    if any(r["label"] == "Gliders" for r in records):
        from harbour import swim

        finishes["MI_MeridianRay"] = swim.install("Ray", swim.GLIDE)

    streets = {"Causeway", "Pavement", "Green", "Cape"}
    ground = {m for r in records for m in r["slots"] if m.endswith("Paved")}
    if any(r["label"] in streets for r in records):
        ground.add("MI_PiazzaPaved")
    if ground:
        finishes.update(paving(ground))

    if selected is None:
        finishes["MI_MeridianSprays"] = trees()

    def resolve(name):
        if label in TREES and name == "MI_MeridianMatte":
            name = "MI_MeridianSprays"
        if label in streets and name == "MI_PiazzaMatte":
            return finishes["MI_PiazzaPaved"]
        return finishes.get(name) or assets.load_asset(DEST + "/" + name)

    meshes = {}
    for r in records:
        label = r["label"]
        mesh = import_piece(label, resolve, painted=True)
        meshes[label] = mesh
        u.log(f"[meridian] {label} {mesh.get_num_sections(0)} sections, {len(r['actors'])} locations")
        install(r, mesh)
    if make_lift:
        if selected is None or "HomeLeaf" in selected:
            meshes["HomeLeaf"] = import_piece("HomeLeaf", resolve)
        transit(meshes)
    if make_wheel:
        # Axle position in the poured truss supports, 17.48 m above grade.
        attraction(u.SolaceWheel, "Halo", (120.5, 63.4, -35.64 + 17.48), WHEEL, meshes)
    if make_chime:
        bell = attraction(u.MeridianChime, "Bell", (6.683, -73.93, -22.964), CHIME, meshes)
        bell.set_editor_property("chord", instrument("SC_Lantern", chord.strike))
    if make_roller:
        attraction(u.MeridianRoller, "RollingTide", (145.04, 64.55, -35.64 + 0.023), ROLLER, meshes)
    if make_incline:
        attraction(u.MeridianIncline, "HillLine", (29.791, -41.62, -35.64 + 1.124), INCLINE, meshes)
    if make_ferry:
        attraction(u.MeridianFerry, "HarbourLine", (-37.11, 0, -35.64 - 0.696), FERRY, meshes)
    if selected is None:
        mist.install()
    zones()


if __name__ == "__main__":
    assert levels.load_level(MAP)
    parts = os.getenv("SOLACE_PARTS", "")
    charts = os.getenv("SOLACE_CHARTS", "")
    if parts:
        if os.environ.get("SOLACE_SURFACE") == "1":
            surface()
        populate(selected=set(parts.split(",")), charts=set(charts.split(",")) if charts else set())
    else:
        populate()
    assert levels.save_current_level()
    u.log("[meridian] saved")
