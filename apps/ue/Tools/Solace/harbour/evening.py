"""Rebuild only district lighting materials, leaving the apartment and controllers alone."""

from pathlib import Path
import sys
import unreal as u

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from level import assets, mel, material_asset, import_texture, DEST

# Units are metres above Cape Street. Compute the sub-layer position without
# hardware 3D textures. The planes crowd together where most of the lamps are.
AIR = """
float3 pos = Place*.01 + float3(0.,0.,35.64);
float2 uv = (pos.xy+float2(32.,96.))/192.;
float edge=smoothstep(.0,.024,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
float2 cell=clamp(uv,.0011,.9989);
float h=pos.z;
float slice=saturate((h-.4)/.65)+saturate((h-1.05)/.63)+saturate((h-1.68)/.57)
           +saturate((h-2.25)/.51)+saturate((h-2.76)/.40)+saturate((h-3.16)/.39)+saturate((h-3.55)/.40)
           +saturate((h-3.95)/.60)+saturate(h-4.55)+saturate((h-5.55)/1.41)
           +saturate((h-6.96)/2.04)+saturate((h-9.)/3.)+saturate((h-12.)/5.)
           +saturate((h-17.)/9.)+saturate((h-26.)/17.);
float2 lower=float2(fmod(floor(slice),4.),floor(slice*.25));
float2 upper=float2(fmod(ceil(slice),4.),floor(ceil(slice)*.25));
float3 a=Texture2DSampleLevel(Lights,LightsSampler,(cell+lower)*.25,0.).rgb;
float3 b=Texture2DSampleLevel(Lights,LightsSampler,(cell+upper)*.25,0.).rgb;
float3 volume=lerp(float3(0.,1.,0.),lerp(a,b,frac(slice)),edge);
float ambient=volume.g;
float warm=2.*volume.r*volume.r;
float3 diffuse=lerp(Pigment,dot(Pigment,float3(.25,.62,.13)).xxx,.22);
float lit=step(1.1,Fill);
float tint=1.-.51*volume.b;
float3 cool=lerp(float3(.128,.119,.147),float3(.174,.207,.311),ambient);
float3 lamps=warm*float3(1.34,.596,.233);
float3 bounced=diffuse*(cool*tint+lamps);
float3 glow=Pigment*float3(6.45,3.44,1.41)*lit;
float shade=(.128+.22*(1.-ambient)+warm*.132)*tint;
float3 reflection=0.;
float distanceM=DistanceCm*.01;
float setting=saturate(-Eye.y*.995+Eye.x*.10);
float3 air=lerp(float3(.206,.195,.285),float3(.838,.398,.256),pow(setting,6.));
float fog=min(.904,1.-exp2(-max(0.,distanceM-6.)*.0102));
float4 grain=Texture2DSample(Rain,RainSampler,float2(pos.x+pos.z*.37,pos.y+pos.z)*.129);
float wear=1.+(.31*grain.a+.21*grain.b-.26)*(1.-lit);
bounced*=wear;
"""
WINDOWS = """
// The upper windows occupy the first two rows of Crown. Other charts stay opaque.
float2 bay=TexCoord.xy*4.;
float bulb=Crown*step(bay.y,1.999)*step(fmod(bay.x,4.),1.999);
float pane=smoothstep(.045,.24,Pigment.g);
glow+=bulb*pane*float3(1.26,.601,.21)*(.27+Pigment.r);
"""
ROAD = """
float4 micro=Texture2DSample(Rain,RainSampler,pos.xy*.648);
float puddle=smoothstep(.49,.667,grain.b+.126*(micro.b-.5)+.086*(micro.a-.5));
float road=1.-smoothstep(-.104,-.025,h);
float paving=1.-smoothstep(.017,.12,abs(h));
float lawn=Piazza*step(TexCoord.x,.25)*step(.75,TexCoord.y);
float wet=saturate(road+paving*(.65-.49*(1.-ambient)))*(1.-lawn)*edge;
float2 slope=(micro.rg-.5)*.19+(grain.rg-.5)*.14;
float3 ray=reflect(-Eye,normalize(float3(slope*lerp(1.,.13,puddle),1.)));
float facing=1.-saturate(Eye.z);
float2 march=ray.xy/max(.039,ray.z)/192.;
float3 acc=0.;
float trans=1.;
static const float levels[16]={.4,1.05,1.68,2.25,2.76,3.16,3.55,3.95,4.55,5.55,6.96,9.,12.,17.,26.,43.};
[unroll] for(int i=0;i<16;i++){
    float2 sampleUV=uv+(levels[i]-h)*march;
    float2 grid=float2(i%4,i/4);
    float4 hit=Texture2DSampleLevel(Echo,EchoSampler,(clamp(sampleUV,.0011,.9989)+grid)*.25,0.);
    float inside=step(max(abs(sampleUV.x-.5),abs(sampleUV.y-.5)),.4989);
    float3 radiance=hit.rgb*hit.rgb*7.5;
    acc+=trans*inside*lerp(radiance,dot(radiance,float3(.25,.6,.15)).xxx,.18);
    trans*=1.-hit.a*inside;
}
float longitude=atan2(ray.y,ray.x)*.31830989+.5;
float latitude=(1.5707963-asin(clamp(ray.z,0.,1.)))*.561723;
float2 atlas=float2(frac(longitude)*.9921875+.00390625,
    (step(1.,longitude)+step(longitude,-.00001)+latitude*.984375+.0078125)*.5);
float3 sky=Texture2DSampleLevel(Dome,DomeSampler,atlas,1.65).rgb;
acc+=trans*sky*(1.26+pow(saturate(dot(ray,float3(-.078,.994,.064))),156.)*1.8);
float amount=wet*(.107+.893*puddle)*(.098+.636*pow(facing,3.9));
// Restore the bright streaks of the paired lamp globes. Wet aggregate
// has a broader specular lobe than the calm centre of a puddle.
reflection=amount*acc+wet*max(0.,acc.r-.75)*float3(.28,.135,.039);
float absorb=1.-wet*(.184+.415*puddle);
bounced*=absorb;
shade*=absorb;
"""
END = """
return float4(lerp(bounced+glow+reflection,air,fog),shade*(1.-fog)*wear);
"""

TREES = {"Alder", "BlossomHill", "Cherry", "Elm", "Kaede", "Maple", "Niwaki", "Plane", "Cypress", "Citrus"}


def surface(contact=None, *, canopy=False):
    name = "M_SolaceSprays" if canopy else "M_SolacePaved" if contact else "M_SolaceHarbour"
    mat = material_asset(name, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)

    def node(cls, x, y, **values):
        obj = mel.create_material_expression(mat, getattr(u, "MaterialExpression" + cls), x, y)
        for key, value in values.items():
            obj.set_editor_property(key, value)
        return obj

    def link(a, b, slot=""):
        assert mel.connect_material_expressions(a, "", b, slot), slot

    def output(n, name):
        assert mel.connect_material_property(n, "", getattr(u.MaterialProperty, "MP_" + name))

    def multiply(a, b, x, y):
        m = node("Multiply", x, y)
        link(a, m, "A")
        link(b, m, "B")
        return m

    def custom(code, params, x, y, kind):
        calc = node("Custom", x, y)
        pins = []
        for name in params:
            pin = u.CustomInput()
            pin.set_editor_property("input_name", name)
            pins.append(pin)
        calc.set_editor_property("inputs", pins)
        calc.set_editor_property("code", code)
        calc.set_editor_property("output_type", getattr(u.CustomMaterialOutputType, "CMOT_FLOAT" + str(kind)))
        for name, n in params.items():
            link(n, calc, name)
        return calc

    uv = node("TextureCoordinate", -2260, -880)
    paint = node(
        "TextureSampleParameter2D",
        -1940,
        -910,
        parameter_name="Chart",
        texture=assets.load_asset("/Game/Apartment/Textures/T_Default_D"),
    )
    link(uv, paint, "UVs")
    swatch = node("VertexColor", -2280, -475)
    base = multiply(paint, multiply(swatch, swatch, -1870, -453), -1520, -704)
    world = node("WorldPosition", -2320, -26)
    if contact:
        xy = custom("return (Place.xy-float2(6500.,0.))/17200.+.5;", {"Place": world}, -1970, -104, 2)
        ao = node(
            "TextureSample",
            -1520,
            -135,
            texture=contact,
            sampler_type=u.MaterialSamplerType.SAMPLERTYPE_ALPHA,
        )
        link(xy, ao, "UVs")
        gain = node("Multiply", -1250, -221, const_b=1.67)
        link(ao, gain, "A")
        base = multiply(base, gain, -989, -451)

    def texture(label, y, mask=True):
        tex = assets.load_asset(DEST + "/T_Solace" + label)
        assert tex, label
        return node(
            "TextureObject",
            -1120,
            y,
            texture=tex,
            sampler_type=(
                u.MaterialSamplerType.SAMPLERTYPE_MASKS if mask else u.MaterialSamplerType.SAMPLERTYPE_COLOR
            ),
        )

    if canopy:
        mat.set_editor_property("blend_mode", u.BlendMode.BLEND_MASKED)
        # Crown and leaf tips occupy the plain swatch. Oak remains solid at all distances.
        leaf = custom(
            """
        // Blend in object-independent planes so even steep facets keep the leaf scale.
        float3 p=Place*.0031;
        float3 weights=abs(cross(ddx(Place),ddy(Place)));
        weights/=max(max(weights.x,weights.y),max(.000001,weights.z));
        weights*=weights;
        weights*=weights;
        weights/=max(.000001,weights.x+weights.y+weights.z);
        float3 spray=weights.x*Texture2DSample(Leaves,LeavesSampler,p.yz).rgb
                    +weights.y*Texture2DSample(Leaves,LeavesSampler,p.zx).rgb
                    +weights.z*Texture2DSample(Leaves,LeavesSampler,p.xy).rgb;
        float isLeaf=step(max(abs(UV.x-.625),abs(UV.y-.375)),.125);
        return lerp(float4(1.,1.,1.,1.),float4((.43+spray.r*1.21)*float3(.87,.90,.86),.048+spray.g),isLeaf);
        """,
            {"Place": world, "UV": uv, "Leaves": texture("Sprays", -1560)},
            -860,
            -1230,
            4,
        )
        mask = node("ComponentMask", -490, -1160, r=False, g=False, b=False, a=True)
        link(leaf, mask)
        output(mask, "OPACITY_MASK")
        colour = node("ComponentMask", -1190, -670, r=True, g=True, b=True, a=False)
        link(leaf, colour)
        base = multiply(base, colour, -916, -526)
    inputs = dict(
        Place=world,
        TexCoord=uv,
        Pigment=base,
        Eye=node("CameraVectorWS", -1050, 163),
        DistanceCm=node("PixelDepth", -1050, 313),
        Fill=node("ScalarParameter", -1050, 496, parameter_name="Fill", default_value=0.54),
        Lights=texture("LanternLight", 689),
        Rain=texture("Rain", 972),
    )
    if contact:
        inputs.update(
            Echo=texture("StreetEcho", 1230),
            Dome=texture("Vesper", 1510, False),
            Piazza=node("ScalarParameter", -1050, 1850, parameter_name="Piazza"),
        )
    else:
        inputs.update(Crown=node("ScalarParameter", -1050, 1283, parameter_name="Crown"))
    result = custom(AIR + (ROAD if contact else WINDOWS) + END, inputs, -646, -186, 4)
    for rgb in (True, False):
        part = node("ComponentMask", -381, 301 if rgb else -165, r=rgb, g=rgb, b=rgb, a=not rgb)
        link(result, part)
        if rgb:
            output(part, "EMISSIVE_COLOR")
        else:
            output(multiply(base, part, -186, -258), "BASE_COLOR")
    for idx, (key, v) in enumerate((("Roughness", 0.76), ("Metallic", 0.0), ("Specular", 0.19))):
        output(
            node("ScalarParameter", -282, 568 + idx * 160, parameter_name=key, default_value=v), key.upper()
        )
    mel.recompile_material(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)
    return mat


def install():
    for name in ("LanternLight", "Rain", "StreetEcho", "Sprays"):
        tex = import_texture(name, clamp=name not in {"Rain", "Sprays"})
        if name in {"Rain", "Sprays"}:
            tex.set_editor_property("address_x", u.TextureAddress.TA_WRAP)
            tex.set_editor_property("address_y", u.TextureAddress.TA_WRAP)
        tex.set_editor_property("srgb", False)
        tex.set_editor_property("compression_settings", u.TextureCompressionSettings.TC_MASKS)
        assert assets.save_loaded_asset(tex, only_if_is_dirty=False)
    return import_texture("Vesper", clamp=True)


def trees():
    mat = surface(canopy=True)
    mi = material_asset("MI_MeridianSprays", u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew)
    mel.set_material_instance_parent(mi, mat)
    assert mel.set_material_instance_texture_parameter_value(
        mi, "Chart", assets.load_asset(DEST + "/T_SolaceMeridian")
    )
    mel.update_material_instance(mi)
    assert assets.save_loaded_asset(mi, only_if_is_dirty=False)
    return mi


def mark(mat, key):
    assert mel.set_material_instance_scalar_parameter_value(mat, key, 1.0)
    mel.update_material_instance(mat)
    assert assets.save_loaded_asset(mat, only_if_is_dirty=False)


if __name__ == "__main__":
    from city import sky, glass
    from level import levels, MAP
    from harbour import mist

    assert levels.load_level(MAP)
    sky(install())
    glass()
    surface()
    surface(assets.load_asset(DEST + "/T_SolaceDapple"))
    mark(assets.load_asset(DEST + "/MI_CrownMatte"), "Crown")
    mark(assets.load_asset(DEST + "/MI_PiazzaPaved"), "Piazza")
    foliage = trees()
    for key in sorted(TREES):
        mesh = assets.load_asset(DEST + "/SM_Solace" + key)
        assert len(mesh.get_editor_property("static_materials")) == 1
        mesh.set_material(0, foliage)
        assert assets.save_loaded_asset(mesh, only_if_is_dirty=False)
    from harbour import tidal

    tidal.ocean()
    mist.install()
    assert levels.save_current_level()
    u.log("[meridian] dusk ready")
