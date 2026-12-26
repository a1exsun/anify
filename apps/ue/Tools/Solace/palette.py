"""Material palette shared by the Blender preview and the UE importer (pure data, no bpy/unreal).

name -> dict(
    tint=(r, g, b)      sRGB albedo multiplier (default white)
    tex="Set"           texture set T_<Set>_D (default: flat white, roughness 1)
    fill=0.0           share of albedo lit by flat mood colour instead of local light falloff
    rough=1.0           surface roughness
    metal=0.0
    tile=1.0            UV repeats per metre
    glow=(r, g, b, k)   sRGB emissive colour and intensity
    two_sided=False
    preview=(r, g, b)   Blender preview colour for textured materials (ignored by UE)
)
"""
import colorsys
import json
from pathlib import Path

from furniture_materials import MATERIALS as _FURNITURE
from kitchen_materials import MATERIALS as _KITCHEN
from loft_materials import MATERIALS as _LOFT

MATERIALS = {
    # --- architecture ---
    "MI_SageWall": dict(fill=0.56, tint=(0.36, 0.53, 0.40), rough=0.80),
    "MI_CreamPlaster": dict(fill=0.35, tint=(0.92, 0.89, 0.82), rough=0.82),
    "MI_OakFloor": dict(fill=0.74, tint=(1.04, 0.96, 0.86), tex="Quartersawn", preview=(0.74, 0.60, 0.44), rough=0.68, tile=0.5),
    "MI_Walnut": dict(fill=0.26, tex="Walnut", preview=(0.40, 0.25, 0.15), rough=0.72, tile=1.0),
    "MI_WallTile": dict(fill=0.86, tex="WallTile", rough=0.72, tile=0.8),
    "MI_HobRing": dict(tint=(0.156, 0.164, 0.171), rough=0.54, metal=0.16),
    "MI_DiningOak": dict(tex="Walnut", tint=(1.15, 1.29, 1.39), rough=0.72, fill=0.51),
    "MI_LibraryLining": dict(tex="Walnut", tint=(0.93, 1.08, 1.16), rough=0.79, fill=0.46),
    "MI_SolacePrint": dict(tex="Prints", rough=0.84, preview=(0.68, 0.62, 0.46)),
    "MI_UtilityStone": dict(tex="Quartz", tint=(0.76, 0.80, 0.79), rough=0.68, tile=0.83),
    "MI_Quartz": dict(tex="Quartz", rough=0.67, tile=0.83, preview=(0.84, 0.82, 0.78)),
    "MI_Marble": dict(fill=0.36, tex="Marble", rough=0.38, tile=0.6),
    "MI_CurtainSage": dict(tint=(0.29, 0.44, 0.35), rough=0.95, two_sided=True),
    # --- shared hardware and lamps ---
    "MI_Brass": dict(tint=(0.86, 0.66, 0.30), rough=0.28, metal=1.0),
    "MI_BlackMetal": dict(tint=(0.03, 0.03, 0.035), rough=0.35, metal=0.6),
    "MI_WhiteEnamel": dict(fill=0.55, tint=(0.93, 0.93, 0.91), rough=0.25),
    "MI_DownlightGlow": dict(tint=(1, 1, 1), glow=(1.0, 0.93, 0.80, 5.124)),
    "MI_ChandelierGlow": dict(tint=(1, 1, 1), glow=(1.0, 0.96, 0.90, 1.83)),
    "MI_LampGlow": dict(tint=(1, 1, 1), glow=(1.0, 0.86, 0.62, 2.196)),
    **_FURNITURE,
    **_KITCHEN,
    **_LOFT,
}

def anime_grade(rgb):
    h, s, v = colorsys.rgb_to_hsv(*rgb)
    # Roll off bright paint before light accumulation. White lacquer must retain
    # headroom for the bright pass as well as direct light.
    v = max(v, .06) ** .92
    return colorsys.hsv_to_rgb(h, min(1, s * 1.12), v - .68 * max(v - .56, 0))


for spec in MATERIALS.values():
    spec["tint"] = anime_grade(spec.get("tint", (1, 1, 1)))


MODEL_DIR = Path(__file__).with_name("Models")
# A shared atlas is stored once alongside its originating collection.
atlases = {}
for path in sorted(MODEL_DIR.glob("*/T_Solace*.png")):
    label = path.stem.removeprefix("T_Solace")
    assert label not in atlases, path
    atlases[label] = path
for manifest in sorted(MODEL_DIR.glob("*/materials.json")):
    for name, spec in json.loads(manifest.read_text()).items():
        assert name.startswith("MI_S9") and name not in MATERIALS, name
        MATERIALS[name] = spec
        if "tex" in spec:
            assert spec["tex"] in atlases, (name, spec["tex"])
MODEL_TEXTURES = {spec["tex"]: atlases[spec["tex"]] for name, spec in MATERIALS.items()
                  if name.startswith("MI_S9") and "tex" in spec}


# These pale surfaces approach white in the fixed exposure.
# Scale linear albedo before lighting so the stone veins and weave remain visible.
# The coffee table ornaments use the same paint without the daylight chart.
REFLECTANCE = {
    "MI_S9Shoal_Day": .66,
    "MI_S9Kiln_Day": .69,
    "MI_S9BistroGlaze": .63,
}
