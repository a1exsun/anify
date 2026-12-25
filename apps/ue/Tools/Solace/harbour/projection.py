"""A silent twenty-second loop on one opaque surface, without a video decoder."""

import unreal as u
from level import material_asset, mel, assets

FILM = """
float2 screen = clamp((FrameUV*2048.-8.5)/float2(2031.,1007.),0.,1.);
float phase = frac(Seconds/20.);
float cycle = phase*6.2831853;
// Hold for two seconds at the title, then track the boat to the right.
float drift = .5-.5*cos(cycle);
float2 bg = screen*float2(.926,.942)+float2(.063*drift+.004,.029);
float swell = sin(bg.x*24.+cycle*7.+bg.y*9.);
float wave = sin(bg.x*76.+cycle*14.+bg.y*117.)*.35+swell;
float water = smoothstep(.642,.679,bg.y);
bg.x += .004*wave*water;
bg.y += .0034*wave*water;
float3 sky = Texture2DSample(Paint,PaintSampler,float2(bg.x,bg.y*.5)).rgb;
float glow = saturate(1.-abs(bg.x-.671)*8.);
sky += float3(.52,.25,.087)*water*glow*step(.963, sin(bg.y*541.+bg.x*12.+wave*1.9));
// Lighthouse and eye-height line across the water.
float2 tower = (screen-float2(.921-.24*drift,.41))/float2(.232,.634)+.5;
float4 farBank = Texture2DSample(Paint,PaintSampler,(float2(668.,524.)+float2(344.,480.)*saturate(tower))/1024.);
sky = lerp(sky,farBank.rgb,farBank.a);
float sweep = pow(saturate(cos(cycle*4.)),16.);
sky += sweep*float3(1.,.35,.064)*saturate(1.-12.*length(tower-float2(.44,.196)));
// Small wave phase offset produces a second independent roll component.
float t = phase*1.55-.279;
float2 p = (screen-float2(t,.798+.021*sin(cycle*6.)+.006*sin(cycle*13.)))*float2(2.,1.);
float a = .065*sin(cycle*5.)+.041*cos(cycle*7.);
float2 pos = float2(p.x*cos(a)-p.y*sin(a),p.x*sin(a)+p.y*cos(a))/float2(.648,.335)+.5;
float4 craft = Texture2DSample(Paint,PaintSampler,(float2(4.,524.)+float2(376.,200.)*saturate(pos))/1024.);
float wake = smoothstep(.01,.21,-p.x)*(1.-smoothstep(.18,.62,-p.x));
sky += float3(.43,.52,.43)*wake*(1.-smoothstep(.003,.011,abs(p.y-.106-wave*.013)));
sky = lerp(sky,craft.rgb,craft.a);
for(int i=0; i<3; i++){
    float2 gull = (screen-float2(1.139-frac(phase+float(i)*.047)*1.28,.142+.047*float(i)+.021*cos(cycle*4.+float(i))))/float2(.086,.09);
    gull.y -= abs(gull.x)*(.38+.46*sin(cycle*18.+float(i)));
    float2 wing = saturate(gull+.5);
    float4 bird = Texture2DSample(Paint,PaintSampler,(float2(404.,532.)+wing*float2(232.,144.))/1024.);
    sky = lerp(sky,bird.rgb,bird.a);
}
float2 label = saturate((screen-float2(.5,.461))/float2(.616,.476)+.5);
float4 title = Texture2DSample(Paint,PaintSampler,(float2(12.,764.)+float2(632.,248.)*label)/1024.);
float cover = 1.-smoothstep(.043,.138,min(phase,1.-phase));
sky = lerp(sky,lerp(float3(.023,.051,.113),title.rgb,title.a),cover);
return (.98-.3*dot(screen-.5,screen-.5))*sky*1.37;
"""


def projector(texture):
    mat = material_asset("MI_PaperPicture", u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    shader = mel.create_material_expression(mat, u.MaterialExpressionCustom, -338, 0)
    nodes = {}
    pins = []
    for name, kind in [
        ("FrameUV", u.MaterialExpressionTextureCoordinate),
        ("Seconds", u.MaterialExpressionTime),
        ("Paint", u.MaterialExpressionTextureObjectParameter),
    ]:
        pin = u.CustomInput()
        pin.set_editor_property("input_name", name)
        pins.append(pin)
        nodes[name] = mel.create_material_expression(mat, kind, -736, 134 * len(pins))
    nodes["Paint"].set_editor_property("parameter_name", "Emulsion")
    nodes["Paint"].set_editor_property("texture", texture)
    shader.set_editor_property("inputs", pins)
    shader.set_editor_property("output_type", u.CustomMaterialOutputType.CMOT_FLOAT3)
    shader.set_editor_property("code", FILM)
    for key, node in nodes.items():
        assert mel.connect_material_expressions(node, "", shader, key)
    assert mel.connect_material_property(shader, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat
