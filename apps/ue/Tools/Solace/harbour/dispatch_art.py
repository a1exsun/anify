"""The Post & Birch. Miniatures from the Solar Road prints and a set of local stamps."""

from math import sin
from PIL import Image
from paint import Art, Atlas
from poster_art import print_block, MOON, BLUE, RED, NAVY, TEAL, AMBER
from packet_art import egret


def plate():
    c = Atlas("Dispatch", 1024)
    for j in range(8):
        art = print_block(j).image.resize((128, 192), Image.Resampling.LANCZOS)
        c.place(f"Mini{j}", j * 128, 0, art, gap=4)
    for i, (bg, cc, cn, en) in enumerate(
        [
            (TEAL, MOON, "海  港  邮  政", "M E R I D I A N    P O S T"),
            (NAVY, AMBER, "白  桦  旅  店", "T H E    B I R C H"),
        ]
    ):
        a = Art(512, 192, bg)
        a.text(256, 72, cn, 69, cc, "cn")
        a.text(257, 144, en, 30, MOON, 4)
        a.draw.rounded_rectangle((7, 7, 505, 185), radius=12, outline=cc, width=3)
        c.place(["Mail", "Lobby"][i], 512 * i, 192, a)
    a = Art(512, 256, MOON)
    a.line([(208, 48), (208, 220)], RED, 4)
    for j in range(4):
        a.line([(239, 116 + 31 * j), (456, 116 + 31 * j)], BLUE, 2)
    a.text(99, 35, "PAR AVION", 26, BLUE, 3)
    for k in range(11):
        for y in (3, 239):
            a.line([(46 * k, y + 12), (46 * k + 12, y)], RED if k % 2 else BLUE, 10)
    a.draw.rectangle((391, 23, 465, 91), fill=RED)
    egret(a, 431, 54, 34, MOON)
    for h in range(3):
        a.line([(x, 39 + sin(x * 0.09) * 7 + 12 * h) for x in range(312, 450)], NAVY, 2)
    a.draw.ellipse((270, 14, 355, 99), outline=NAVY, width=3)
    a.text(313, 54, "01", 32, NAVY, 5)
    c.place("Back", 0, 384, a)
    for j, color in enumerate((TEAL, RED, NAVY, BLUE)):
        a = Art(128, 128, MOON)
        a.draw.rectangle((6, 6, 121, 121), fill=color)
        a.disc(44, 46, 26, AMBER)
        egret(a, 60, 62, 54, MOON)
        a.text(62, 103, "P M  •  " + str(10 * (j + 1)), 17, MOON, 4)
        c.place("Bird" + str(j), 512 + j * 128, 384, a, gap=3)
        a = Art(128, 128, NAVY)
        a.disc(64, 64, 61, AMBER)
        a.disc(64, 64, 57, NAVY)
        a.text(64, 61, str(203 + j * 101), 46, MOON, 4)
        c.place("Key" + str(j), 512 + j * 128, 512, a, gap=3)
    for j, (l1, l2) in enumerate(
        [("包  裹", "PARCELS"), ("信  件", "LETTERS"), ("前  台", "RECEPTION"), ("行  李", "LUGGAGE")]
    ):
        a = Art(256, 128, TEAL if j < 2 else RED)
        a.text(129, 38, l1, 48, MOON, "cn")
        a.text(129, 94, l2, 31, MOON, 3)
        c.place(str(j), 256 * j, 640, a)
    for j, title in enumerate(["FIRST  DAY  OF  ISSUE", "GUEST    REGISTER"]):
        a = Art(512, 256, MOON)
        a.text(256, 41, title, 33, RED, 4)
        for k in range(5):
            a.line([(29, 73 + 34 * k), (483, 73 + 34 * k)], TEAL, 2)
        if j:
            for k in range(4):
                a.line([(129 * k + 60, 84), (129 * k + 60, 212)], TEAL, 2)
        else:
            for k in range(4):
                a.disc(67 + 126 * k, 143, 54, [RED, BLUE, NAVY, TEAL][k])
                egret(a, 67 + 126 * k, 146, 44, MOON)
        c.place("Book" + str(j), 512 * j, 768, a)
    c.save()


if __name__ == "__main__":
    plate()
