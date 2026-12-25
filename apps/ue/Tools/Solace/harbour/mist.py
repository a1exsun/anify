"""One depth-tested additive sheet for light scattered in front of the lamp housings."""

import unreal as u
from level import material_asset, mel, assets, actors, import_piece, spawn

FACE = """
float2 quad=(Coord-.5)*200.;
float3 center=Place-float3(quad,0.);
float3 view=normalize(Camera-center);
float3 side=normalize(float3(-view.y,view.x,.00001));
float3 up=cross(view,side);
float radius=1.10+min(.52,length(Camera-center)*.00024);
return (side*quad.x+up*quad.y)*radius+view*24.-float3(quad,0.);
"""

GLARE = """
float2 p=Coord*2.-1.;
float r2=dot(p,p);
float core=.25*exp2(-36.*r2);
float spread=.084*exp2(-6.8*r2);
float fade=smoothstep(44.,180.,DepthCm)*(1.-smoothstep(2600.,8700.,DepthCm));
return float3(1.,.509,.142)*(core+spread)*fade*(1.-smoothstep(.58,1.,r2));
"""


def install():
    mat = material_asset("MI_MeridianMist", u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("blend_mode", u.BlendMode.BLEND_ADDITIVE)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    mat.set_editor_property("two_sided", True)
    uv = mel.create_material_expression(mat, u.MaterialExpressionTextureCoordinate, -930, -516)
    world = mel.create_material_expression(mat, u.MaterialExpressionWorldPosition, -930, -140)
    eye = mel.create_material_expression(mat, u.MaterialExpressionCameraPositionWS, -930, 90)
    depth = mel.create_material_expression(mat, u.MaterialExpressionPixelDepth, -930, 320)
    for y, code, params, output in [
        (-410, FACE, dict(Coord=uv, Place=world, Camera=eye), u.MaterialProperty.MP_WORLD_POSITION_OFFSET),
        (192, GLARE, dict(Coord=uv, DepthCm=depth), u.MaterialProperty.MP_EMISSIVE_COLOR),
    ]:
        custom = mel.create_material_expression(mat, u.MaterialExpressionCustom, -543, y)
        pins = []
        for key in params:
            pin = u.CustomInput()
            pin.set_editor_property("input_name", key)
            pins.append(pin)
        custom.set_editor_property("inputs", pins)
        custom.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
        custom.set_editor_property("code", code)
        for key, expr in params.items():
            assert mel.connect_material_expressions(expr, "", custom, key)
        assert mel.connect_material_property(custom, "", output)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    mesh = import_piece("Mist", lambda key: mat)
    existing = [a for a in actors.get_all_level_actors() if a.actor_has_tag("Meridian_Mist")]
    assert len(existing) <= 1
    actor = existing[0] if existing else spawn(u.StaticMeshActor, "Mist", (0, 0, 0))
    actor.set_editor_property("tags", ["Meridian_Mist", "SolaceStreet"])
    actor.set_folder_path("Meridian/Mist")
    part = actor.static_mesh_component
    part.set_static_mesh(mesh)
    part.set_cast_shadow(False)
    part.set_collision_profile_name("NoCollision")
    actor.set_actor_enable_collision(False)
    return actor
