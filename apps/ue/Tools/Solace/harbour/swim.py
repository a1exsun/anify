"""Periodic vertex animation on the GPU for the pond, aquarium and hilltop."""

import unreal as u
from level import material_asset, mel, assets

SWIM = """
float id = floor(Packed.x);
float2 v = float2(frac(Packed.x),Packed.y) - .5;
float initial = id*2.4;
float school = floor(Pivot.x/600.);
// Concentric lanes: maintain separation while varying cadence around the pond.
float lane = floor(id*.25);
float dir = (school < 11.5 ? 1. : -1.) * (1.-2.*lane);
float2 radii = lerp(float2(2.36,1.434),float2(1.29,.716),lane);
float cycle = Seconds * .02617993878;
float t = id*1.570796327 + school*1.41 + lane*1.6
        + dir*(cycle*(11.+lane*5.+floor(frac(school*.271)*3.))+.103*sin(cycle*34.+id));
float2 centre = radii * float2(cos(t),sin(t));
float2 direction = normalize(dir*radii*float2(-sin(t),cos(t)));
float2 along = float2(-direction.y,direction.x);
float tail = saturate(.445-v.x*1.76);
float stroke = cycle*(516.+floor(id*2.3))+school*1.121+id*3.2;
float swish = sin(stroke + v.x*8.3)*(.006 + .072*tail*tail);
float2 before = float2(2.53,1.708)*float2(cos(initial),sin(initial));
float2 swim = centre - before + direction*v.x + along*(v.y+swish) - v;
return float3(swim, .034*sin(cycle*47.+id+school))*100.;
"""


GLIDE = """
// A pair of straights with tangent semicircles, to keep forward speed constant.
float id = floor(Packed.x*.5);
float2 v = Packed-float2(2.*id+1.,1.);
float t = Seconds*.02617993878;
float d = frac(t*(8./6.28318530718) + id*.25 + (Pivot.x>1300. ? .147 : 0.));
float h = 5.011;
float r = .435;
float len = h*2.+3.141592654*r;
float signY = d<.5 ? 1. : -1.;
float run = frac(d*2.) * len;
float a = max(0.,run-2.*h)/r;
float2 tangent = float2(-sin(a), cos(a))*signY;
float2 side = float2(-tangent.y,tangent.x);
float2 centre = float2(cos(a)*r,min(run-h,h) + sin(a)*r)*signY;
float2 before = float2(.51,5.534)*float2(cos(1.570796327*id),sin(1.570796327*id));
float phase = t*(76.+id*3.) + id*1.473;
float bow = sin(phase - abs(v.y)*2.+v.x*2.) * v.y*v.y * .89;
float tail = max(-v.x-.266,0.);
float wave = sin(phase*2.+v.x*4.) * tail*tail*.496;
float z = .328*sin(t*26.+id*1.391) + .163*cos(phase) + bow;
return float3(centre-before+tangent*v.x+side*(v.y+wave)-v, z)*100.;
"""


BREEZE = """
// The x-channel identifies a single bell and the y-channel is drop below its hanger.
float t = Seconds * .02617993878;
float row = floor(Packed.x / 11.);
float column = Packed.x - row * 11.;
float phase = .54*column + .273*row + Pivot.x*.001;
float gust = .118*sin(t*98.-phase) + .043*sin(t*162. + Packed.x);
float depth = Packed.y;
float ribbon = saturate((depth-.461)*1.8);
float twist = .067*ribbon*sin(t*215. + Packed.x*2.49 - depth*3.);
float2 offset = float2(gust+twist,.086*cos(t*83.+phase+depth*.69));
float rise = .5*dot(offset,offset);
return float3(offset, rise) * depth * 100.;
"""


def install(name="Carp", code=SWIM):
    mat = material_asset("MI_Meridian" + name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    mat.set_editor_property("two_sided", True)

    def node(kind, x, y):
        return mel.create_material_expression(mat, kind, x, y)

    stroke = node(u.MaterialExpressionCustom, -351, 118)
    pins = []
    inputs = [
        ("Packed", u.MaterialExpressionTextureCoordinate),
        ("Seconds", u.MaterialExpressionTime),
        ("Pivot", u.MaterialExpressionObjectPositionWS),
    ]
    for key, _ in inputs:
        pin = u.CustomInput()
        pin.set_editor_property("input_name", key)
        pins.append(pin)
    stroke.set_editor_property("inputs", pins)
    stroke.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
    stroke.set_editor_property("code", code)
    for i, (key, kind) in enumerate(inputs):
        expr = node(kind, -781, i * 164)
        if key == "Seconds":
            expr.set_editor_property("override_period", True)
            expr.set_editor_property("period", 240.0)
        assert mel.connect_material_expressions(expr, "", stroke, key)
    assert mel.connect_material_property(stroke, "", u.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    pigment = node(u.MaterialExpressionVertexColor, -720, -319)
    linear = node(u.MaterialExpressionMultiply, -480, -321)
    for pin in ("A", "B"):
        assert mel.connect_material_expressions(pigment, "", linear, pin)
    assert mel.connect_material_property(linear, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat


RIPPLE = """
float2 pos = Position.xy * .01 - float2(71.5,-68.84);
float2 d = pos;
float2 air = sin(float2(.62,-.32)*Seconds + d.xy * float2(5.,7.) + sin(d.yx*5.));
float l = sin(air.x*2.3 + d.y*23.+Seconds*.6) * cos(d.x*13.+air.y-Seconds*.84);
float rim = smoothstep(1.87,2.48,abs(pos.y));
float3 shade = lerp(float3(.055,.317,.266),float3(.024,.108,.136),rim);
// Trace one reflected ray against the two banks and the near bridge rail.
// Each elevation is stored from the water side with the actual Blender axes.
float3 ray = float3(-Eye.xy,abs(Eye.z));
ray.xy += (air+.25*l)*.022;
float dy = (5.141-sign(ray.y)*pos.y)/max(.001,abs(ray.y));
float dx = (abs(pos.x)-1.26) / max(.001,abs(ray.x));
float3 rail = float3(pos,.486) + dx*ray;
float3 bank = float3(pos,.486) + dy*ray;
bool bridge = (ray.x*pos.x < 0. && dx > 0. && dx < dy && abs(rail.y)<4.57 && rail.z<2.205);
float2 uv = float2(.5 + sign(ray.y)*bank.x/32., (10.-bank.z)*.03125);
uv = clamp(uv, .008, float2(.992,.3045)) + (ray.y>0.?float2(0.,.3125):float2(0.,0.));
float2 nearUV = float2(.25 + rail.y/24., .875 - rail.z/24.);
uv = bridge ? nearUV : uv;
half3 sheen = Texture2DSampleLevel(Banks,BanksSampler,uv,1.18).rgb;
float weight = .84 * pow(1.-saturate(ray.z),1.45);
return lerp(shade,sheen,weight) + .042*air.x + float3(.941,.93,.83)*smoothstep(.861,1.,l)*.414;
"""


def ripples():
    from level import import_texture

    mat = material_asset("MI_MeridianRipple", u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    mat.set_editor_property("blend_mode", u.BlendMode.BLEND_TRANSLUCENT)
    shader = mel.create_material_expression(mat, u.MaterialExpressionCustom, -412, -158)
    pins = []
    nodes = {}
    for key, cls in [
        ("Position", u.MaterialExpressionWorldPosition),
        ("Eye", u.MaterialExpressionCameraVectorWS),
        ("Seconds", u.MaterialExpressionTime),
        ("Banks", u.MaterialExpressionTextureObjectParameter),
    ]:
        pin = u.CustomInput()
        pin.set_editor_property("input_name", key)
        pins.append(pin)
        nodes[key] = mel.create_material_expression(mat, cls, -798, (len(pins) - 3) * 135)
    nodes["Banks"].set_editor_property("parameter_name", "Banks")
    nodes["Banks"].set_editor_property("texture", import_texture("Shoreline", clamp=True))
    shader.set_editor_property("inputs", pins)
    shader.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
    shader.set_editor_property("code", RIPPLE)
    for key, node in nodes.items():
        assert mel.connect_material_expressions(node, "", shader, key)
    assert mel.connect_material_property(shader, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    edge = mel.create_material_expression(mat, u.MaterialExpressionFresnel, -412, 214)
    edge.set_editor_property("exponent", 2.5)
    edge.set_editor_property("base_reflect_fraction", 0.32)
    assert mel.connect_material_property(edge, "", u.MaterialProperty.MP_OPACITY)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat
