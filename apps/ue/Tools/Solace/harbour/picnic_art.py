"""Two curbside kitchens on Ocean Parade."""

from math import sin, cos, pi
from paint import Art, Atlas

PAPER = "#fff0ce"
DARK = "#122e41"
YOLK = "#ffbf24"
INK = ["#ac3323", "#047374"]
LIME = "#aada5b"


def decal(a, x, y, r, j):
    a.disc(x, y, r, INK[j])
    a.disc(x, y, r * 0.96, PAPER)
    if j:
        a.disc(x, y, r * 0.78, YOLK)
        for i in range(8):
            t = i * pi / 4
            a.line([(x + q * r * cos(t), y + q * r * sin(t)) for q in [-0.77, 0.77]], PAPER, round(r * 0.086))
        a.disc(x, y, r * 0.19, PAPER)
        for i in [-1, 1]:
            a.draw.polygon(
                [
                    (x, y - r * 0.5),
                    (x + i * r * 0.25, y - r * 0.91),
                    (x + i * r * 0.69, y - r * 0.964),
                    (x + i * r * 0.47, y - r * 0.597),
                ],
                INK[j],
            )
    else:
        a.draw.polygon([(x - r * 0.25, y), (x - r * 0.785, y - r * 0.446), (x - r * 0.785, y + r * 0.446)], INK[j])
        a.draw.ellipse((x - r * 0.474, y - r * 0.447, x + r * 0.783, y + r * 0.447), INK[j])
        a.disc(x + r * 0.49, y - r * 0.102, r * 0.122, PAPER)
        for i in [0, 1, 2]:
            t = x + r * (0.179 - i * 0.164)
            a.line([(t, y - r * 0.25), (t - r * 0.087, y), (t, y + r * 0.25)], YOLK, round(r * 0.056))


def make():
    s = Atlas("Picnic", 1024)
    for i in (0, 1):
        x = 512 * i
        a = Art(512, 512, PAPER)
        a.draw.rounded_rectangle((8, 8, 504, 504), 23, outline=INK[i], width=9)
        a.text(256, 65, ["海 岬 炸 鱼", "青 柠 小 站"][i], 53, INK[i], "cn")
        for j, (name, cost) in enumerate(
            [
                [("Fish & chips", "14"), ("Fish roll", "9"), ("Fries", "6"), ("Tartare", "2")],
                [("Lime soda", "7"), ("Mandarin", "9"), ("Fruit cup", "8"), ("Extra lime", "2")],
            ][i]
        ):
            t = 149 + j * 74
            a.text(49, t, name, 43, DARK, 4, "lm")
            a.text(466, t, cost, 43, INK[i], 5, "rm")
            a.line([(49, t + 36), (466, t + 36)], YOLK, 4)
        a.text(256, 450, "O C E A N    P A R A D E", 30, INK[i], 4)
        s.place("Cart" + str(i), x, 0, a)
        a = Art(512, 128, INK[i])
        a.text(255, 62, ["Fish & Chips", "Citrus Bar"][i], 73, PAPER, 5)
        s.place("Kitchen" + str(i), x, 512, a)
        a = Art(256, 256, PAPER)
        decal(a, 128, 128, 125, i)
        s.place("Seal" + str(i), x, 640, a)
        a = Art(256, 128, "#ffcb42")
        a.draw.rectangle((4, 4, 252, 124), outline=DARK, width=7)
        a.text(128, 60, ["OP 802", "OP 657"][i], 53, DARK, 5)
        s.place("Tag" + str(i), x + 256, 640, a)
        a = Art(256, 128, PAPER)
        a.text(128, 61, ["鮮", "柚"][i], 90, INK[i], "cn")
        s.place("Name" + str(i), x + 256, 768, a)
        a = Art(512, 128, PAPER)
        a.text(256, 58, ["FRESH   CATCH", "SQUEEZED   HERE"][i], 48, INK[i], 5)
        s.place("Rail" + str(i), x, 896, a)
    s.save()


if __name__ == "__main__":
    make()
