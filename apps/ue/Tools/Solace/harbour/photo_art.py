"""Contact sheet for Sunroom. Each print was photographed inside the running city."""

from pathlib import Path
import sys
from PIL import Image, ImageOps
from paint import Art, Atlas, ART
from reception_art import fibre

NEGATIVES = [
    ("maisonA/Side", "CAPE STREET"),
    ("localA/cab1", "THE LOCAL"),
    ("gardenA/Front", "MOON BRIDGE"),
    ("gullA/Fascia", "GULL CINEMA"),
    ("matinB/Bread", "FIRST BATCH"),
    ("moorB/Table", "AFTERNOON"),
    ("teaB/Koi0", "KOI"),
    ("harvestA/Camellia", "CAMELLIA"),
    ("marketA/Line", "LOOKING SOUTH"),
    ("pilotB/Basin", "SAIL PARK"),
    ("depotA/Hall", "CLOCK STATION"),
    ("gardenA/Grape", "WISTERIA"),
]
PAPER = "#fff4dc"
GOLD = "#f2ae43"
PINE = "#225454"
VIOLET = "#564582"
FIRE = "#b94025"
JET = "#212126"


def expose(folder):
    src = Image.new("RGB", (2048, 960))
    for k, (path, _) in enumerate(NEGATIVES):
        shot = Image.open(folder / (path + ".png")).convert("RGB")
        assert shot.size == (1440, 900)
        src.paste(
            shot.crop((80, 50, 1360, 850)).resize((512, 320), Image.Resampling.LANCZOS),
            ((k % 4) * 512, k // 4 * 320),
        )
    src.save(ART / "Negatives.jpg", quality=96, subsampling=0)


def printwork():
    chart = Atlas("Sunroom")
    negatives = Image.open(ART / "Negatives.jpg").convert("RGB")
    for k, (_, label) in enumerate(NEGATIVES):
        x, y = k % 4 * 512, k // 4 * 320
        chart.place("print" + str(k), x, y, negatives.crop((x, y, x + 512, y + 320)))
        a = Art(512, 64, PAPER)
        a.text(24, 28, "%02d" % (k + 1), 31, FIRE, 4, "lm")
        a.text(285, 28, label, 29, JET, 4)
        chart.place("caption" + str(k), x, 960 + k // 4 * 64, a)
    a = Art(1152, 256, JET)
    for k in range(16):
        for y in (14, 216):
            a.draw.rounded_rectangle((k * 72 + 12, y, k * 72 + 52, y + 24), 5, fill=GOLD)
    a.text(576, 88, "十   二   帧   海   港", 85, PAPER, "cn")
    a.text(576, 173, "TWELVE VIEWS OF PORT MERIDIAN", 47, GOLD, "book")
    chart.place("title", 0, 1152, fibre(a))
    camera_names = ["LUMEN", "PRO V", "APERTURE"]
    for i, name in enumerate(camera_names):
        a = Art(288, 128, JET)
        a.text(144, 59, name, 39, PAPER, 4)
        chart.place("brand" + str(i), 1152 + i * 288, 1152, a)
        a = Art(288, 128, PAPER)
        a.text(144, 59, ["45 mm", "72 mm", "24 mm"][i], 53, JET, 4)
        chart.place("glass" + str(i), 1152 + i * 288, 1280, a)
    for i, bg in enumerate((GOLD, PINE, FIRE, VIOLET)):
        a = Art(256, 320, bg)
        c = JET if i == 0 else PAPER
        a.text(128, 43, "S U N R O O M", 29, c, 4)
        a.text(128, 104, ("135", "120", "135", "135")[i], 66, c, 4)
        for j in range(3):
            a.line([(0, 142 + j * 17), (135, 142 + j * 17), (256, 111 + j * 17)], c, 10)
        a.text(128, 223, ("FINE", "CHROME", "COLOUR", "NIGHT")[i], 39, c, 4)
        a.text(128, 273, ["100", "200", "400", "800"][i], 47, c, 4)
        chart.place("roll" + str(i), i * 256, 1408, fibre(a))
    a = Art(1024, 320, PAPER)
    a.text(512, 98, "彩   色   冲   印", 126, FIRE, "cn")
    a.text(512, 237, "F I L M    •    P R I N T S    •    R E P A I R", 45, PINE, 4)
    chart.place("process", 1024, 1408, a)
    for i in range(4):
        a = Art(512, 320, JET)
        for j in range(6):
            for y in (6, 277):
                a.draw.rounded_rectangle((j * 85 + 14, y, j * 85 + 61, y + 27), 4, fill=PAPER)
        p = negatives.crop((512 * i, 0, 512 * (i + 1), 320)).resize((354, 221))
        a.image.paste(ImageOps.invert(p), (79, 49))
        chart.place("negative" + str(i), 512 * i, 1728, a)
    chart.save()


if __name__ == "__main__":
    if len(sys.argv) > 1:
        expose(Path(sys.argv[1]))
    printwork()
