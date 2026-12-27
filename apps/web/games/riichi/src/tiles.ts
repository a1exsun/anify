// Original tile artwork drawn as SVG symbols; each tile is defined once and reused with <use>.
import { say } from "./language.ts";
import { tileName } from "./names.ts";

const NS = "http://www.w3.org/2000/svg";

type Attributes = Record<string, string | number>;

function svg(tag: string, attrs: Attributes = {}, ...children: (Node | string)[]) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  node.append(...children);
  return node;
}

const INK = "#1d2b3a", RED = "#b8322a", GREEN = "#1f7a55", BLUE = "#23599a";
const text = (value: string, x: number, y: number, size: number, fill: string, extra: Attributes = {}) => svg("text", {
  x, y, "font-size": size, fill, "text-anchor": "middle", "font-weight": 700, class: "glyph", ...extra,
}, value);

// Dot centres on a 60x84 face.
type Points = Record<number, [x: number, y: number][]>;
const PIPS: Points = {
  1: [[30, 46]], 2: [[30, 28], [30, 62]], 3: [[16, 26], [30, 45], [44, 64]],
  4: [[19, 30], [41, 30], [19, 61], [41, 61]], 5: [[17, 28], [43, 28], [30, 45], [17, 63], [43, 63]],
  6: [[20, 25], [40, 25], [20, 46], [40, 46], [20, 67], [40, 67]],
  7: [[14, 21], [30, 27], [46, 33], [20, 50], [40, 50], [20, 69], [40, 69]],
  8: [[20, 20], [40, 20], [20, 37], [40, 37], [20, 54], [40, 54], [20, 71], [40, 71]],
  9: [[14, 24], [30, 24], [46, 24], [14, 46], [30, 46], [46, 46], [14, 68], [30, 68], [46, 68]],
};

function pin(n: number, red: boolean) {
  const r = n === 1 ? 19 : n === 2 ? 13 : n <= 4 ? 10.5 : n <= 6 ? 9 : n === 8 ? 7.6 : 7.2;
  return PIPS[n]!.flatMap(([x, y], i) => {
    const color = red ? RED : [BLUE, GREEN, RED][n === 1 ? 2 : i % (n === 4 || n === 8 ? 2 : 3)]!;
    return [
      svg("circle", { cx: x, cy: y, r, fill: color }),
      svg("circle", { cx: x, cy: y, r: r * 0.66, fill: "none", stroke: "#fffaf0", "stroke-width": r * 0.16 }),
      svg("circle", { cx: x, cy: y, r: r * 0.28, fill: "#fffaf0" }),
    ];
  });
}

const STALKS: Points = {
  2: [[30, 28], [30, 62]], 3: [[30, 27], [17, 62], [43, 62]], 4: PIPS[4]!,
  5: [[16, 28], [44, 28], [30, 45], [16, 63], [44, 63]],
  6: [[14, 30], [30, 30], [46, 30], [14, 62], [30, 62], [46, 62]],
  7: [[30, 21], [14, 45], [30, 45], [46, 45], [14, 69], [30, 69], [46, 69]],
  8: [[12, 30], [24, 30], [36, 30], [48, 30], [12, 62], [24, 62], [36, 62], [48, 62]],
  9: [[14, 22], [30, 22], [46, 22], [14, 45], [30, 45], [46, 45], [14, 68], [30, 68], [46, 68]],
};

function sou(n: number, red: boolean) {
  if (n === 1) {
    // A single sprouting bamboo shoot.
    return [
      svg("path", { d: "M30 74V40", stroke: GREEN, "stroke-width": 6, "stroke-linecap": "round" }),
      svg("path", { d: "M30 45C10 43 9 27 12 18c13 4 20 12 18 27Z", fill: GREEN }),
      svg("path", { d: "M30 52c18-1 21-15 19-25-12 2-20 10-19 25Z", fill: BLUE }),
      svg("path", { d: "M30 42c-6-11-4-20 1-28 6 8 6 18-1 28Z", fill: RED }),
      svg("path", { d: "M24 58h12M24 68h12", stroke: "#fffaf0", "stroke-width": 2 }),
    ];
  }
  const h = n <= 6 || n === 8 ? 26 : 19, w = n <= 5 ? 8 : 6.6;
  return STALKS[n]!.flatMap(([x, y], i) => {
    const color = red || (n === 7 && i === 0) || (n === 5 && i === 2) || (n === 9 && i % 3 === 1) ? RED : i % 2 && n !== 8 ? BLUE : GREEN;
    return [
      svg("rect", { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: w / 2, fill: color }),
      svg("path", { d: `M${x - w / 2} ${y}h${w}`, stroke: "#fffaf0", "stroke-width": 2 }),
    ];
  });
}

function face(p: string) {
  const s = p[0], red = p[1] === "0", n = red ? 5 : Number(p[1]);
  if (s === "z") {
    if (n === 5) return [svg("rect", { x: 13, y: 18, width: 34, height: 50, rx: 5, fill: "none", stroke: BLUE, "stroke-width": 3 }),
      svg("rect", { x: 19, y: 24, width: 22, height: 38, rx: 3, fill: "none", stroke: BLUE, "stroke-width": 1.2 })];
    return [text(["", "東", "南", "西", "北", "", "發", "中"][n]!, 30, 60, 46, n === 7 ? RED : n === 6 ? GREEN : INK)];
  }
  const corner = text(String(n), 8.5, 15, 14, red ? RED : "#6b6252", { class: "corner" });
  const mark = red ? [svg("path", { d: "M51 4l2 4.2 4.6.6-3.4 3.1.9 4.6-4.1-2.3-4.1 2.3.9-4.6-3.4-3.1 4.6-.6Z", fill: RED })] : [];
  const body = s === "m"
    ? [text(" 一二三四五六七八九"[n]!, 30, 42, 31, red ? RED : INK), text("萬", 30, 75, 29, RED)]
    : s === "p" ? pin(n, red) : sou(n, red);
  return [...body, corner, ...mark];
}

export function installTiles() {
  const defs = svg("svg", { width: 0, height: 0, "aria-hidden": "true", class: "tile-defs", focusable: "false" });
  for (const s of "mpsz") {
    for (let n = s === "z" ? 1 : 0; n <= (s === "z" ? 7 : 9); n++) {
      defs.append(svg("symbol", { id: `t-${s}${n}`, viewBox: "0 0 60 84" },
        svg("rect", { x: 0.75, y: 0.75, width: 58.5, height: 82.5, rx: 7, fill: "#fffaf0", stroke: "#c9b88f", "stroke-width": 1.5 }),
        ...face(s + n)));
    }
  }
  defs.append(svg("symbol", { id: "t-back", viewBox: "0 0 60 84" },
    svg("rect", { x: 0.75, y: 0.75, width: 58.5, height: 82.5, rx: 7, fill: "#c8713f", stroke: "#8c4724", "stroke-width": 1.5 }),
    svg("path", { d: "M30 16 46 42 30 68 14 42Z", fill: "none", stroke: "#f3c9a1", "stroke-width": 2.5 }),
    svg("circle", { cx: 30, cy: 42, r: 5, fill: "#f3c9a1" })));
  document.body.prepend(defs);
}

/** A tile image. Decorative when its name is already spoken by the surrounding control. */
export function tileImage(p: string, { decorative = false, className = "" } = {}) {
  const back = p === "_";
  const node = svg("svg", { viewBox: "0 0 60 84", class: `tile ${className}`.trim(), focusable: "false" },
    svg("use", { href: back ? "#t-back" : `#t-${p.slice(0, 2)}` }));
  if (decorative) node.setAttribute("aria-hidden", "true");
  else {
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", back ? say("暗牌", "Face-down tile") : tileName(p));
  }
  return node;
}
