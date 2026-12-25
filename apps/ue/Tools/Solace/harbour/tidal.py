"""Coast material. One shared offshore swell; the moving breaker meets the sloped strand."""

import unreal as u
from level import DEST, material_asset, mel, assets, import_texture

# In the bathers' cove use the same metre phase in vertex and fragment stages.
# The local wave fades to the static sea level at all four boundaries of its grid.
FRONT = """
float2 shore = Position.xy * .01 - float2(71.5,77.);
float edge = smoothstep(0.,3.,min(17.-abs(shore.x-2.),8.-abs(shore.y)));
float swell = shore.y*1.49 + Seconds*1.34 + sin(shore.x*.73)*.42 + sin(shore.x*.271+Seconds*.53);
float height = .117*edge*sin(swell);
"""
SURGE = FRONT + """
return float3(0.,0.,height*100.);
"""

GLASS = FRONT + """
float2 pos = Position.xy*.01;
float3 a = Texture2DSample(Slope,SlopeSampler,pos*float2(.049,.062)+Seconds*float2(.014,.061)).rgb*2.-1.;
float3 b = Texture2DSample(Slope,SlopeSampler,pos.yx*float2(.163,.186)+Seconds*float2(.079,-.026)).grb*2.-1.;
float2 perturb = a.xy + .44*b.xy + float2(0.,.7*edge*cos(swell));
float3 n = normalize(float3(perturb*float2(.082,.116),1.));
float3 reflected = reflect(-Eye,n);
float v = saturate(dot(n,Eye));
float wave = a.z*.78 + b.z*.64;
float dist = length(Camera.xy*.01-pos);
float beach = min(smoothstep(-14.68,-13.19,shore.x),smoothstep(-18.95,-16.94,-shore.x));
float shallows = saturate((.98-shore.y*.067 + .084*wave)*beach);
float3 jade = lerp(float3(.014,.043,.084),float3(.036,.16,.198),shallows);
float fresnel = pow(1.-v,3.);
float lon=atan2(reflected.y,reflected.x)*.31830989+.5;
float lat=(1.5707963-asin(clamp(reflected.z,0.,1.)))*.561723;
float2 panorama=float2(frac(lon)*.9921875+.00390625,
    (step(1.,lon)+step(lon,-.00001)+lat*.984375+.0078125)*.5);
float3 sky=Texture2DSampleLevel(Dome,DomeSampler,panorama,1.8).rgb;
float3 body = lerp(jade,sky,.103+.572*fresnel)*(.902+.141*wave);
float align = saturate(dot(reflected,float3(-.079,.995,.064)));
float glint = (pow(align,120.)*.327+pow(align,802.)*1.81);
body += glint*float3(1,.613,.382);
// The two rows of boardwalk piles at x=+/-2.62, six metres between bents.
float bay = 1.-smoothstep(2.6,4.5,abs(shore.x+.34*wave));
float daub = 1.-smoothstep(.0,1.,abs(abs(shore.x)-2.62+.43*wave));
float shade = smoothstep(60.,71.,pos.y)*saturate((129.-pos.y)*.33) * (bay*.669+daub*.29);
body *= 1.-shade;
float foam = 1.-smoothstep(.063,.227,shore.y*.095+height+.096*wave);
float seam = sin(swell)*.84+wave*.47;
float white = max(foam,smoothstep(.71,1.23,seam)*saturate(1.-shore.y*.137));
float2 piles = float2(abs(shore.x)-2.62, frac((pos.y-62.)/6.+.5)*6.-3.);
float collar = (1.-smoothstep(.11,.42,length(piles)+wave*.164))*saturate((123.-pos.y)*.44)*saturate(pos.y-64.);
body = lerp(body,float3(.42,.513,.59),saturate(white*beach*edge + collar) * .897);
return lerp(body,float3(.234,.187,.237),smoothstep(39.,285.,dist));
"""


def ocean():
    mat = material_asset("MI_MeridianTide", u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    tex = import_texture("WindSea")
    tex.set_editor_property("srgb", False)
    tex.set_editor_property("compression_settings", u.TextureCompressionSettings.TC_MASKS)
    assert assets.save_loaded_asset(tex, only_if_is_dirty=False)
    nodes = {}
    for key, cls in [
        ("Position", u.MaterialExpressionWorldPosition),
        ("Seconds", u.MaterialExpressionTime),
        ("Eye", u.MaterialExpressionCameraVectorWS),
        ("Camera", u.MaterialExpressionCameraPositionWS),
        ("Slope", u.MaterialExpressionTextureObjectParameter),
        ("Dome", u.MaterialExpressionTextureObject),
    ]:
        nodes[key] = mel.create_material_expression(mat, cls, -904, (len(nodes) - 2) * 169)
    nodes["Dome"].set_editor_property("texture", assets.load_asset(DEST + "/T_SolaceVesper"))
    nodes["Slope"].set_editor_property("parameter_name", "WindSea")
    nodes["Slope"].set_editor_property("texture", tex)
    nodes["Slope"].set_editor_property("sampler_type", u.MaterialSamplerType.SAMPLERTYPE_MASKS)
    for i, (code, keys, channel) in enumerate(
        [
            (GLASS, list(nodes), u.MaterialProperty.MP_EMISSIVE_COLOR),
            (SURGE, ["Position", "Seconds"], u.MaterialProperty.MP_WORLD_POSITION_OFFSET),
        ]
    ):
        expr = mel.create_material_expression(mat, u.MaterialExpressionCustom, -468, -391 + 629 * i)
        pins = []
        for key in keys:
            pin = u.CustomInput()
            pin.set_editor_property("input_name", key)
            pins.append(pin)
        expr.set_editor_property("inputs", pins)
        expr.set_editor_property("code", code)
        expr.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
        for key in keys:
            assert mel.connect_material_expressions(nodes[key], "", expr, key)
        assert mel.connect_material_property(expr, "", channel)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat
