// Draws the two pictures of the model and lets Blender build riichi.glb beside this file:
//   node apps/web/games/riichi-3d/model/make.ts [folder to keep the pictures in]
// BLENDER names another Blender than the installed one.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";

const riichi = path.join(import.meta.dirname, "../../riichi");
/** The model carries the drawn letters to every player, so they come from fonts under the Open Font License. The serif holds only the letters used here. */
const font = (name: string, file: string) => `@font-face { font-family: ${name}; font-weight: 700; src: url(data:font/woff2;base64,${readFileSync(file, "base64")}); }`;
const FONTS = `${font("Faces", path.join(import.meta.dirname, "fonts/NotoSerifSC-Bold-subset.woff2"))}
  ${font("Corners", fileURLToPath(import.meta.resolve("@fontsource/lato/files/lato-latin-700-normal.woff2")))}
  .glyph { font-family: Faces; } .corner { font-family: Corners; font-weight: 700; }`;
const pictures = process.argv[2] ?? mkdtempSync(path.join(tmpdir(), "riichi-3d-"));

/** The drawn faces of the web game without the outline of the card, one suit in a row, and on the right the colours and marks of the other pieces. */
async function drawTiles() {
  const { installTiles } = await import("/src/tiles.ts" as string);
  installTiles();
  const [high, wide] = [256, 256 / 1.35]; // a tile is 1.35 times as high as it is wide
  const cell = (x: number, y: number, w: number, h: number, box: string, body: string) =>
    `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${box}">${body}</svg>`;
  const faces = [..."mpsz"].flatMap((suit, row) => Array.from({ length: suit === "z" ? 7 : 10 }, (_, at) => {
    const symbol = document.getElementById(`t-${suit}${suit === "z" ? at + 1 : at}`)!.cloneNode(true) as Element;
    symbol.firstElementChild!.remove();
    return cell(at * wide, row * high, wide, high, "-1.9 -2.7 63.8 89.4", symbol.innerHTML);
  }));
  const back = document.querySelector("#t-back rect")!.getAttribute("fill")!;
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="1024" style="display:block;background:#fffaf0">${faces.join("")}
    <rect x="1904" width="144" height="128" fill="${back}"/><rect x="1904" y="256" width="144" height="256" fill="#b8322a"/>
    ${cell(1912, 384, 128, 128, "0 0 64 64", '<text class="glyph" x="32" y="49" font-size="48" font-weight="700" text-anchor="middle" fill="#fffaf0">莊</text>')}
    </svg>`;
}

/** What the room shows: the view and the scroll above, the weave of the mat beside them, eight boards of the floor below. */
function drawRoom() {
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const between = (a: number, b: number) => a + (b - a) * random();
  const cloud = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fff">
    <rect x="-60" y="-16" width="120" height="32" rx="16"/><circle cx="-24" cy="-20" r="24"/><circle cx="14" cy="-28" r="32"/><circle cx="42" cy="-12" r="19"/></g>`;
  const blossom = Array.from({ length: 90 }, () => {
    const angle = between(0, 6.3), away = Math.sqrt(random());
    return `<circle cx="${390 + Math.cos(angle) * away * 120}" cy="${165 + Math.sin(angle) * away * 78}" r="${between(9, 20)}" fill="${["#f7c9d4", "#fbdfe5", "#efb0c1"][Math.floor(between(0, 3))]}"/>`;
  }).join("");
  const boards = Array.from({ length: 8 }, (_, at) => {
    const tone = ["#e3c49a", "#dcb98c", "#e8cca5", "#d9b588", "#e5c8a0", "#dfbf94", "#ead0ab", "#dab98f"][at];
    return `<svg y="${512 + at * 64}" width="1024" height="64"><rect width="1024" height="64" fill="${tone}"/>${Array.from({ length: 9 }, () => {
      const y = between(0, 64);
      return `<path d="M0 ${y}C300 ${y + between(-9, 9)} 700 ${y + between(-9, 9)} 1024 ${y}" fill="none" stroke="#a97c4c" stroke-opacity="${between(0.08, 0.24)}" stroke-width="${between(1, 3)}"/>`;
    }).join("")}</svg>`;
  });
  const weave = Array.from({ length: 64 }, (_, at) => `<path d="M0 ${at * 8 + 4}H256" stroke="${at % 2 ? "#cdd0a0" : "#c3c794"}" stroke-width="8"/>`).join("");
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" style="display:block">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#79b6dd"/><stop offset="1" stop-color="#e2f1f3"/></linearGradient></defs>
    <svg width="512" height="512"><rect width="512" height="512" fill="url(#sky)"/>${cloud(130, 120, 0.9)}${cloud(300, 235, 0.6)}
      <path d="M0 370C90 270 170 290 250 350S420 280 512 330V512H0Z" fill="#a9cdbf"/><path d="M0 420C120 340 220 380 330 410S460 380 512 390V512H0Z" fill="#86b58f"/>
      <path d="M512 330C470 300 440 260 400 180" fill="none" stroke="#7a5646" stroke-width="15" stroke-linecap="round"/>${blossom}</svg>
    <svg x="512" width="256" height="512"><rect width="256" height="512" fill="#fbf4e4"/><circle cx="172" cy="120" r="40" fill="#d8604c"/>
      <path d="M0 330 70 210 118 280 160 232 256 350V400H0Z" fill="#8fa9a4"/><path d="M0 390C70 340 130 380 256 360V440H0Z" fill="#5f807a"/>
      <path d="M40 470H150M80 486H210" stroke="#8fa9a4" stroke-width="5" stroke-linecap="round"/>
      <path d="M52 150q14-14 24 0 10-14 24 0M96 184q9-9 16 0 7-9 16 0" fill="none" stroke="#1d2b3a" stroke-width="4" stroke-linecap="round"/></svg>
    <svg x="768" width="256" height="512">${weave}</svg>${boards.join("")}</svg>`;
}

async function save(page: Page, name: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.screenshot({ path: path.join(pictures, name) });
}

const browser = await chromium.launch({ args: ["--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.route("http://riichi.test/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><body>" });
    return route.fulfill({ contentType: "text/javascript", body: stripTypeScriptTypes(readFileSync(path.join(riichi, pathname), "utf8")) });
  });
  await page.goto("http://riichi.test/");
  await page.addStyleTag({ content: `body { margin: 0; } ${FONTS}` });
  await page.evaluate(drawTiles);
  await save(page, "tiles.png", 2048, 1024);
  await page.evaluate(drawRoom);
  await save(page, "room.png", 1024, 1024);
} finally {
  await browser.close();
}
execFileSync(process.env.BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender",
  ["--background", "--factory-startup", "--python-exit-code", "1", "--python", path.join(import.meta.dirname, "build.py"), "--", pictures], { stdio: "inherit" });
