"""Palette entries for the furniture meshes (same schema as palette.py)."""
MATERIALS = {
    # --- upholstery and textiles ---
    "MI_RugWool": dict(tint=(0.88, 0.87, 0.82), rough=1.0),
    "MI_RugBorder": dict(tint=(0.66, 0.71, 0.65), rough=1.0),
    "MI_RugFringe": dict(tint=(0.93, 0.91, 0.84), rough=0.95),
    # --- wood ---
    "MI_WalnutDark": dict(tint=(0.50, 0.44, 0.42), tex="Walnut", preview=(0.20, 0.12, 0.08), rough=1.0, tile=1.0),
    # --- plants and flowers ---
    "MI_PlantLeaf": dict(tint=(0.17, 0.36, 0.19), rough=0.42, two_sided=True),
    "MI_PlantLeafLight": dict(tint=(0.33, 0.50, 0.25), rough=0.45, two_sided=True),
    "MI_PlantStem": dict(tint=(0.34, 0.45, 0.22), rough=0.6),
    "MI_PotCeramic": dict(tint=(0.91, 0.89, 0.83), rough=0.22),
}
