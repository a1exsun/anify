"""Street atlas for the portico. North up. Coordinates are shared with the street geometry."""

from paint import Art, Atlas
from poster_art import NAVY, MOON, TEAL, BLUE, RED, AMBER

SEA = "#90ccd5"
DUNE = "#f9cf90"
LAWN = "#a8cd95"
SHADOW = "#d3a477"
CEDAR = "#39776c"
WHITE = "#fff9e5"
INK = "#22314b"

DISTRICTS = [
    (32, -15, "麦田烘焙", "MATIN"),
    (30, 14, "咖啡屋", "MOOR"),
    (71, 0, "云帆公园", "SAIL PARK"),
    (110, 2, "钟楼站", "CLOCK STATION"),
    (146, -13, "海港邮政", "POST OFFICE"),
    (146, 0, "海鸥影院", "GULL CINEMA"),
    (146, 13, "白桦旅店", "BIRCH HOTEL"),
    (71, -49, "海风集市", "TIDE MARKET"),
    (71, -77, "茶庭", "TEA GARDEN"),
    (120, -56, "花鸟温室", "PALM HALL"),
    (143, -56, "市立图书馆", "LIBRARY"),
    (14, 58, "鲸歌馆", "WHALE HALL"),
    (61, 46, "冰淇淋屋", "MANGO"),
    (83, 46, "冲浪俱乐部", "TIDELINE"),
    (71, 81, "日光栈桥", "SUN PIER"),
    (71, 119, "南岬灯塔", "SOUTH LIGHT"),
    (120, 63, "晴空之环", "HALO"),
    (144, 53, "浪花游艺厅", "BREAKERS"),
]
CHANNEL = [
    (7, -14, "琴叶巷", "LYRE LANE"),
    (29, -43, "小橘缆车", "TRAM"),
    (5, -74, "灯笼山钟楼", "LANTERN BELL"),
    (-42, -55, "帆船码头", "MOORINGS"),
    (-81, -55, "帆船会", "SAIL CLUB"),
    (-31, 0, "西渡口", "WEST PIER"),
    (-151, -9, "白鹭岛", "EGRET ISLE"),
    (-160, 0, "风车磨坊", "MILL"),
    (-213, -27, "潮鸣大桥", "KESTREL"),
    (-244, 5, "听潮亭", "TIDE HARP"),
]


def board(west):
    a = Art(2048, 1024, SEA)
    r = a.draw.rectangle
    scale, ox, oy = (6.2, 1732, 603) if west else (4.16, 207, 458)

    def xy(x, y):
        return round(ox + scale * x), round(oy + scale * y)

    def block(x, y, u, v, c=MOON):
        r((*xy(x, y), *xy(u, v)), fill=c)

    def path(points, color=WHITE, w=10):
        a.line([xy(x, y) for x, y in points], color, w)

    def dot(x, y, rad, c):
        a.disc(*xy(x, y), rad, c)

    for y in range(40, 1024, 36):
        for x in range(y % 81, 2048, 96):
            a.line([(x, y), (x + 20, y)], "#abe0de", 3)
    block(-20, -84, 150, 57)
    block(-20, 34, 51, 83, LAWN)
    block(57, 57, 91, 79, DUNE)
    block(91, 34, 150, 84)
    block(57, -19, 107, 18, LAWN)
    block(54, -84, 151, -35, LAWN)
    block(-20, -84, 50, -35, LAWN)
    block(71 - 3, 57, 74, 111)
    block(60, 111, 83, 128)
    for y in (27, -27):
        block(-20, y - 4.5, 150, y + 4.5, SHADOW)
        path([(-20, y), (149, y)], WHITE, 3)
    for x in (46,):
        block(x - 5, -84, x + 5, 79, SHADOW)
        path([(x, -84), (x, 80)], WHITE, 3)
    path([(-19, -20), (150, -20)])
    path([(-19, 20), (150, 20)])
    path([(34, 0), (144, 0)])
    path([(71, -77), (71, 110)])
    for x in (14, 120):
        path([(x, -79), (x, 66)])
    block(-3, -17, 34, 18, SHADOW)
    block(22, -8, 34, 8, RED)
    path([(35, 0), (45, 0)], WHITE, 12)
    if west:
        block(-86, -62, -20, -49)
        block(-91, -65, -72, -43, SHADOW)
        for x in (-36, -51, -66):
            block(x, -49, x + 2, -24)
        path([(-80, -55), (-15, -55), (-15, 0), (-36, 0)], WHITE, 9)
        path([(30, -31), (30, -76), (5, -76)], WHITE, 22)
        path([(30, -43), (30, -74)], RED, 9)
        block(-130, -3, -111, 3)
        block(-38, -3, -20, 3)
        for j in range(16):
            block(-111 + 4.67 * j, -0.37, -109 + 4.67 * j, 0.37, NAVY)
        block(-174, -20, -128, 20)
        block(-165, -4, -155, 5, SHADOW)
        for i in range(6):
            for s in [-1, 1]:
                y = s * (5.3 + 1.662 * i)
                block(-153, y - 0.6, -137, y + 0.6, [RED, AMBER, LAWN][i % 3])
        block(-258, 2, -174, 7)
        block(-255, -2, -236, 11, SHADOW)
        block(-214, -1, -174, 1, WHITE)
        block(-225, -88, -210, 25, INK)
        block(-214, -88, -210, 25, WHITE)
        for j in range(14):
            path([(-219, -88 + j * 8), (-219, -85 + j * 8)], AMBER, 3)
        for y in [-64, -42, -20, 3]:
            path([(-226, y), (-215, y)], RED, 13)
        path(
            [(-130, 0), (-145, 0), (-145, -17.7), (-166, -17.7), (-166, -7), (-170, -7), (-170, 4), (-245, 4)],
            TEAL,
            7,
        )
        a.text(1231, 517, "渡  轮  /  S W I F T", 29, BLUE, "cn")
        a.arrow(1067, 517, 180, TEAL, 27)
        a.text(659, 265, "白 鹭 海 峡", 45, BLUE, "cn")
        a.text(658, 327, "E G R E T    S T R A I T", 29, BLUE, 4)
        a.line([(733, 441), (1167, 441)], BLUE, 2)
    else:
        block(92, -84, 99, 83, TEAL)
        for j in range(22):
            path([(95, -83 + j * 7.7), (95, -79 + j * 7.7)], WHITE, 4)
        block(106, -7, 134, 18, SHADOW)
        block(144, -19, 153, 19, SHADOW)
        for x in (55, 81):
            for y in [-62, -52, -42]:
                block(x, y, x + 7, y + 7, SHADOW)
        block(54, -73, 89, -65, SEA)
        path([(71, -76), (71, -64)], WHITE, 11)
        path([(107, -56), (147, -56)], WHITE, 13)
        dot(120, -56, 36, TEAL)
        block(137, -69, 149, -41, SHADOW)
        dot(72, 0, 38, WHITE)
        dot(72, 0, 28, SEA)
        block(1, 44, 26, 72, SHADOW)
        dot(120, 63, 67, RED)
        dot(120, 63, 61, MOON)
        for t in (44, 82):
            path([(115, t), (125, t)], RED, 10)
        block(136, 38, 150, 70, SHADOW)
        a.text(699, 859, "南    岸", 42, BLUE, "cn")
        a.text(697, 909, "S O U T H   B A Y", 23, BLUE, 4)
        a.text(199, 846, "西渡口", 36, NAVY, "cn")
        a.arrow(103, 848, 180, RED, 32)
    r((0, 0, 2047, 101), fill=NAVY)
    a.text(423, 50, "云 帆 港    /    P O R T   M E R I D I A N", 38, MOON, "cn")
    a.text(
        1334,
        50,
        "西  岸    /    W E S T   &   I S L E S" if west else "东  岸    /    E A S T   &   S O U T H",
        41,
        MOON,
        "cn",
    )
    a.arrow(1947, 64, -90, AMBER, 27)
    a.text(1994, 56, "N", 36, MOON, 4)
    if west:
        r((0, 752, 2047, 1023), fill=WHITE)
    else:
        r((916, 102, 2047, 1023), fill=WHITE)
    for i, (x, y, cn, en) in enumerate(CHANNEL if west else DISTRICTS):
        col = TEAL if i % 2 else NAVY
        if west:
            left = 66 + (i % 5) * 395
            top = 817 + 127 * (i // 5)
        else:
            left = 984 + 548 * (i // 9)
            top = 156 + 101 * (i % 9)
        for cx, cy in [xy(x, y), (left, top)]:
            a.disc(cx, cy, 24, WHITE)
            a.disc(cx, cy, 21, col)
            a.text(cx, cy, str(i + 1), 27, WHITE, 5)
        a.text(left + 44, top - 15, cn, 38, NAVY, "cn", "lm")
        a.text(left + 44, top + 24, en, 25, TEAL, 4, "lm")
    dot(36, 0, 23, WHITE)
    dot(36, 0, 17, RED)
    dot(36, 0, 7, MOON)
    x, y = xy(36, 0)
    a.line([(x, y + 17), (x, y + 69), (x - 126, y + 69)], RED, 4)
    r((x - 296, y + 43, x - 77, y + 96), fill=RED)
    a.text(x - 187, y + 69, "此处  /  HERE", 29, WHITE, "cn")
    return a


if __name__ == "__main__":
    atlas = Atlas("Compass")
    atlas.place("Harbour", 0, 0, board(True))
    atlas.place("Town", 0, 1024, board(False))
    atlas.save()
