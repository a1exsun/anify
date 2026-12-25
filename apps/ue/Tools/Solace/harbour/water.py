"""Shared moving water materials for the district, evaluated only on the water itself."""

import unreal as u
from level import material_asset, mel, assets

JET = """
float along = 1.0 - p.y;
float speed = along * 54.0 - Seconds * 48.0;
float edge = sin(p.x * 6.283185);
float column = abs(edge);
float drops = sin(speed + sin(32.0 * along + p.x * 6.28));
float spec = smoothstep(0.65,1.0, drops);
return float3(.29,.57,.65) + .42 * column + .72 * spec;
"""

POOL = """
float2 q = p - .5;
float r = length(q);
float2 slope = float2(sin(q.y * 54.0 + Seconds), cos(q.x * 73.0 - Seconds * 1.4));
float2 distorted = q * 79.0 + 1.25*slope;
float2 highlights = sin(distorted + .95 * sin(distorted.yx * .76 + Seconds * .78));
float wave = sin(r*142.0 - Seconds*3.6 + slope.x);
float caustic = smoothstep(.49,.94,highlights.x * highlights.y);
float edge = smoothstep(.375,.492,r);
float foam = smoothstep(.52,.99,wave) * smoothstep(.43,.494,r);
float3 basin = lerp(float3(.058,.35,.38),float3(.043,.215,.28), edge);
return basin + float3(.74,.93,1.)*(.22 * caustic + .063 * wave + .32 * foam);
"""


def create(key, code, alpha):
    name = "MI_Meridian" + key
    mat = material_asset(name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    mat.set_editor_property("two_sided", True)
    mat.set_editor_property("blend_mode", u.BlendMode.BLEND_TRANSLUCENT)
    uv = mel.create_material_expression(mat, u.MaterialExpressionTextureCoordinate, -700, -280)
    seconds = mel.create_material_expression(mat, u.MaterialExpressionTime, -700, -110)
    calculation = mel.create_material_expression(mat, u.MaterialExpressionCustom, -365, -112)
    pins = []
    for label in ("UV", "Seconds"):
        arg = u.CustomInput()
        arg.set_editor_property("input_name", label)
        pins.append(arg)
    calculation.set_editor_property("inputs", pins)
    calculation.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
    calculation.set_editor_property("code", "float2 p = UV;\n" + code)
    assert mel.connect_material_expressions(uv, "", calculation, "UV")
    assert mel.connect_material_expressions(seconds, "", calculation, "Seconds")
    assert mel.connect_material_property(calculation, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    opacity = mel.create_material_expression(mat, u.MaterialExpressionConstant, -265, 150)
    opacity.set_editor_property("r", alpha)
    assert mel.connect_material_property(opacity, "", u.MaterialProperty.MP_OPACITY)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat


def install():
    return {"MI_MeridianPool": create("Pool", POOL, 0.81), "MI_MeridianJet": create("Jet", JET, 0.72)}
