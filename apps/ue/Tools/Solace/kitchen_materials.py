"""Palette entries for the kitchen meshes (same schema as palette.py)."""
MATERIALS = {
    "MI_KitchenSage": dict(fill=.44, tint=(0.37, 0.53, 0.42), rough=0.42),             # satin paint: cabinets, hood, entry door
    "MI_KitchenSteel": dict(tint=(0.70, 0.71, 0.72), rough=0.36, metal=1.0),
    "MI_KitchenBlackGlass": dict(tint=(0.015, 0.016, 0.02), rough=0.06),
    "MI_KitchenRedEnamel": dict(tint=(0.70, 0.11, 0.08), rough=0.22),
    "MI_KitchenMustardEnamel": dict(tint=(0.80, 0.62, 0.20), rough=0.25),
    "MI_KitchenTealEnamel": dict(tint=(0.10, 0.28, 0.27), rough=0.25),
    "MI_KitchenGlow": dict(tint=(1, 1, 1), glow=(1.0, 0.90, 0.72, 2.928)),     # hood + under-cabinet strips (tag KitchenLight)
}
