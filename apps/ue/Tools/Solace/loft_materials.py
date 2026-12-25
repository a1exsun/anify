"""Palette entries for the loft meshes (same schema as palette.py)."""
MATERIALS = {
    # --- bed ---
    "MI_BedSheet": dict(tint=(0.95, 0.94, 0.91), rough=1.0),
    "MI_BedDuvet": dict(tint=(0.91, 0.88, 0.81), rough=1.0, two_sided=True),
    "MI_BedDuvetLining": dict(tint=(0.56, 0.63, 0.55), rough=1.0, two_sided=True),
    "MI_BedHeadboard": dict(tint=(0.76, 0.70, 0.59), rough=1.0),
    "MI_BedThrow": dict(tint=(0.74, 0.55, 0.29), rough=1.0, two_sided=True),
    "MI_BedCushionSage": dict(tint=(0.33, 0.47, 0.40), rough=1.0),
    "MI_BedsideLampGlow": dict(tint=(1.0, 0.92, 0.78), glow=(1.0, 0.80, 0.55, 1.464), two_sided=True),
    "MI_BedBookGreen": dict(tint=(0.20, 0.33, 0.29), rough=0.7),
    # --- walk-in closet ---
    "MI_GarmentWhite": dict(tint=(0.90, 0.90, 0.87), rough=1.0),
    "MI_GarmentGrey": dict(tint=(0.47, 0.49, 0.52), rough=1.0),
    "MI_GarmentCharcoal": dict(tint=(0.11, 0.12, 0.14), rough=1.0),
    "MI_GarmentCamel": dict(tint=(0.64, 0.50, 0.35), rough=1.0),
    "MI_ClosetBoxRed": dict(tint=(0.60, 0.15, 0.14), rough=0.62),
    "MI_ClosetBoxDark": dict(tint=(0.15, 0.15, 0.17), rough=0.62),
    # --- bathroom / laundry ---
    "MI_BathApplianceDark": dict(tint=(0.035, 0.04, 0.045), rough=0.18),
    "MI_BathWicker": dict(tint=(0.66, 0.52, 0.34), rough=0.8),
    "MI_BathLiner": dict(tint=(0.82, 0.76, 0.64), rough=1.0, two_sided=True),
    "MI_BathTowel": dict(tint=(0.60, 0.69, 0.63), rough=1.0, two_sided=True),
    "MI_BathCotton": dict(tint=(0.94, 0.94, 0.92), rough=1.0),
    "MI_BathMirror": dict(tint=(0.92, 0.94, 0.95), rough=0.03, metal=1.0),
    "MI_BathBottleGreen": dict(tint=(0.15, 0.35, 0.26), rough=0.3),
    "MI_BathBottleAmber": dict(tint=(0.52, 0.31, 0.12), rough=0.25),
}
