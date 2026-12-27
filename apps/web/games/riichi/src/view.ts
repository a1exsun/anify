import type { Board, He } from "@kobalab/majiang-core";
import { isClosedKan, Majiang } from "./engine.ts";
import { splitHand } from "./hand.ts";
import { say } from "./language.ts";
import { meldKind, meldTiles, tileName, windName } from "./names.ts";
import { tileImage } from "./tiles.ts";

type Child = Node | string | null;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in node) Object.assign(node, { [k]: v });
    else node.setAttribute(k, String(v));
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

function meldView(m: string) {
  const tiles = meldTiles(m);
  const claimed = m.match(/\d(?=[+=-])/);
  const claimedAt = claimed ? (m.slice(1, claimed.index!).match(/\d/g) || []).length : -1;
  return el("span", { className: "meld", role: "img", ariaLabel: `${meldKind(m)} ${tiles.map(tileName).join(" ")}` },
    ...tiles.map((p, i) => tileImage(isClosedKan(m) && (i === 0 || i === 3) ? "_" : p,
      { decorative: true, className: i === claimedAt ? "claimed" : "" })));
}

function riverView(river: He, fresh: boolean) {
  return river._pai.map((raw, i) => {
    const flags = [
      raw.includes("_") && "drawn", raw.includes("*") && "riichi", /[+=-]$/.test(raw) && "taken",
      fresh && i === river._pai.length - 1 && "fresh",
    ].filter(Boolean).join(" ");
    return el("li", {}, tileImage(raw, { className: flags }));
  });
}

export function createFelt(root: HTMLElement, { open = false } = {}) {
  const parts = ["self", "right", "across", "left"].map((side) => {
    const zone = el("section", { className: `zone ${side}` });
    root.append(zone);
    return zone;
  });
  const centre = el("div", { className: "centre" });
  root.append(centre);

  return {
    render(board: Board, { fresh = -1 } = {}) {
      for (let l = 0; l < 4; l++) {
        const id = board.player_id[l]!;
        const hand = board.shoupai[l]!;
        const { tiles, drawn } = splitHand(hand);
        const name = board.player[id]!;
        const zone = parts[id]!;
        const shown = open || (id !== 0 && hand._bingpai._ === 0);
        zone.classList.toggle("active", board.lunban === l);
        zone.setAttribute("aria-label", say(`${name}，${windName(l)}家，${board.defen[id]} 点`, `${name}, ${windName(l)}, ${board.defen[id]} points`));
        const laid = el("div", { className: "laid" },
          shown ? el("div", { className: "reveal", role: "group", ariaLabel: say(`${name}的手牌`, `Hand: ${name}`) },
            ...tiles.map((p) => tileImage(p)), drawn ? tileImage(drawn, { className: "just-drawn" }) : null) : null,
          hand._fulou.length ? el("div", { className: "melds" }, ...hand._fulou.map(meldView)) : null,
          el("ol", { className: "river", ariaLabel: say(`${name}的牌河`, `Discards: ${name}`) }, ...riverView(board.he[l]!, fresh === l)));
        zone.replaceChildren(
          el("header", {},
            el("b", { className: l === 0 ? "wind dealer" : "wind", title: l === 0 ? say("庄家", "Dealer") : "" }, windName(l)[0]!),
            el("span", { className: "name" }, name),
            hand.lizhi ? el("em", {}, say("立直", "Riichi")) : null,
            id === 0 ? null : el("small", { title: say("", "Tiles in hand") }, say("手牌 ", "×") + (tiles.length + (drawn ? 1 : 0))),
            el("output", {}, String(board.defen[id]))),
          laid);
        if (!open) laid.scrollTop = laid.scrollHeight; // a very long river keeps its newest row in view
      }
      const dora = board.shan.baopai;
      centre.replaceChildren(
        el("div", { className: "dora", role: "group", ariaLabel: say("宝牌指示牌", "Dora indicators") },
          el("span", {}, say("宝牌指示", "Dora indicator")), ...dora.map((p) => tileImage(p))),
        el("p", { className: "counts" },
          el("span", {}, say(`余 ${board.shan.paishu} 张`, `${board.shan.paishu} left`)), el("span", {}, say(`${board.changbang} 本场`, `${board.changbang} honba`)), el("span", {}, say(`供托 ${board.lizhibang}`, `Sticks ${board.lizhibang}`))));
    },
    /** Short call-out over a seat. */
    shout(id: number, text: string) {
      const bubble = el("strong", { className: "shout", ariaHidden: "true" }, text);
      bubble.addEventListener("animationend", () => bubble.remove());
      parts[id]!.append(bubble);
    },
  };
}

export function handView(paistr: string) {
  const hand = Majiang.Shoupai.fromString(paistr);
  const { tiles, drawn } = splitHand(hand);
  return el("div", { className: "shown-hand" },
    ...tiles.map((p) => tileImage(p)), drawn ? tileImage(drawn, { className: "just-drawn" }) : null,
    ...hand._fulou.map(meldView));
}
