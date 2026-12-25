"""Wayfinding for Kestrel, the upper walk and route 17."""

from math import pi, sin, cos
from paint import Art, Atlas
from poster_art import RED, BLUE, NAVY, TURQUOISE, MOON, AMBER, TEAL, egret


def crest(a):
    a.disc(256, 256, 253, AMBER)
    a.disc(256, 256, 233, NAVY)
    a.disc(256, 256, 174, RED)
    egret(a, 246, 237, 156, MOON)
    for j in range(3):
        a.line([(x, 337 + j * 23 + 7 * sin(0.051 * x + 0.617 * j)) for x in range(98, 414)], TURQUOISE, 10)


def make():
    s = Atlas("Kestrel", 1024)
    a = Art(1024, 256, NAVY)
    a.draw.rectangle((6, 6, 1018, 249), outline=AMBER, width=8)
    a.text(512, 86, "潮   鸣   大   桥", 98, MOON, "cn")
    a.text(512, 185, "K E S T R E L     B R I D G E", 54, TURQUOISE, 4)
    s.place("Title", 0, 0, a)
    a = Art(512, 512, TEAL)
    crest(a)
    s.place("Brand", 0, 256, a)
    a = Art(512, 512, MOON)
    a.draw.rounded_rectangle((8, 8, 504, 504), radius=20, outline=TEAL, width=8)
    for j, (title, en) in enumerate([("桥上观景台", "UPPER  WALK"), ("听潮亭", "TIDE  HARP")]):
        y = 135 + 244 * j
        a.text(257, y - 31, title, 59, NAVY, "cn")
        a.text(257, y + 44, en, 35, TEAL, 4)
        a.arrow(70 if j else 442, y, -90, RED, 44)
    a.line([(52, 256), (460, 256)], AMBER, 6)
    s.place("Signs", 512, 256, a)
    a = Art(512, 128, "#151b22")
    a.text(75, 57, "17", 86, AMBER, 5)
    a.text(316, 42, "海 岬 环 线", 52, AMBER, "cn")
    a.text(316, 94, "PORT    LOOP", 35, MOON, 4)
    s.place("Route", 0, 768, a)
    a = Art(512, 128, TEAL)
    a.text(254, 64, "P O R T    T R A N S I T", 39, MOON, 4)
    s.place("Company", 512, 768, a)
    a = Art(1024, 128, NAVY)
    a.text(514, 61, "听 潮 亭     /     T I D E    H A R P", 63, AMBER, "cn")
    s.place("Strings", 0, 896, a)
    s.save()


if __name__ == "__main__":
    make()
