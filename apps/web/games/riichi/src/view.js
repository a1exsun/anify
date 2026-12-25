"use strict";
const { Majiang, isClosedKan } = require("./engine");
const { WINDS, tileName, meldTiles, meldKind } = require("./names");
const { tileImage } = require("./tiles");

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

/** Closed tiles in display order, with the freshly drawn tile split off. */
function splitHand(hand) {
  const text = hand.toString().split(",")[0].replace("*", "");
  const tiles = [];
  for (const group of text.match(/[mpsz]\d+|_/g) || []) {
    if (group === "_") tiles.push("_");
    else for (const n of group.slice(1)) tiles.push(group[0] + n);
  }
  const drawn = hand._zimo && hand._zimo.length <= 2 ? tiles.pop() : null;
  return { tiles, drawn };
}

function meldView(m) {
  const tiles = meldTiles(m);
  const claimed = m.match(/\d(?=[+=-])/);
  const claimedAt = claimed ? (m.slice(1, claimed.index).match(/\d/g) || []).length : -1;
  return el("span", { className: "meld", role: "img", ariaLabel: `${meldKind(m)} ${tiles.map(tileName).join(" ")}` },
    ...tiles.map((p, i) => tileImage(isClosedKan(m) && (i === 0 || i === 3) ? "_" : p,
      { decorative: true, className: i === claimedAt ? "claimed" : "" })));
}

function riverView(river, fresh) {
  return river._pai.map((raw, i) => {
    const flags = [
      raw.includes("_") && "drawn", raw.includes("*") && "riichi", /[+=-]$/.test(raw) && "taken",
      fresh && i === river._pai.length - 1 && "fresh",
    ].filter(Boolean).join(" ");
    return el("li", {}, tileImage(raw, { className: flags }));
  });
}

function createFelt(root, { open = false } = {}) {
  const parts = ["self", "right", "across", "left"].map((side) => {
    const zone = el("section", { className: `zone ${side}` });
    root.append(zone);
    return zone;
  });
  const centre = el("div", { className: "centre" });
  root.append(centre);

  return {
    render(board, { fresh = -1 } = {}) {
      for (let l = 0; l < 4; l++) {
        const id = board.player_id[l];
        const hand = board.shoupai[l];
        const { tiles, drawn } = splitHand(hand);
        const name = board.player[id];
        const zone = parts[id];
        const shown = open || (id !== 0 && hand._bingpai._ === 0);
        zone.classList.toggle("active", board.lunban === l);
        zone.setAttribute("aria-label", `${name}，${WINDS[l]}家，${board.defen[id]} 点`);
        zone.replaceChildren(
          el("header", {},
            el("b", { className: l === 0 ? "wind dealer" : "wind", title: l === 0 ? "庄家" : "" }, WINDS[l]),
            el("span", { className: "name" }, name),
            hand.lizhi ? el("em", {}, "立直") : null,
            id === 0 ? null : el("small", {}, `手牌 ${tiles.length + (drawn ? 1 : 0)}`),
            el("output", {}, String(board.defen[id]))),
          shown ? el("div", { className: "reveal", role: "group", ariaLabel: `${name}的手牌` },
            ...tiles.map((p) => tileImage(p)), drawn ? tileImage(drawn, { className: "just-drawn" }) : null) : "",
          hand._fulou.length ? el("div", { className: "melds" }, ...hand._fulou.map(meldView)) : "",
          el("ol", { className: "river", ariaLabel: `${name}的牌河` }, ...riverView(board.he[l], fresh === l)));
        if (!open) zone.scrollTop = zone.scrollHeight; // a very long river keeps its newest row in view
      }
      const dora = board.shan.baopai;
      centre.replaceChildren(
        el("div", { className: "dora", role: "group", ariaLabel: "宝牌指示牌" },
          el("span", {}, "宝牌指示"), ...dora.map((p) => tileImage(p))),
        el("p", { className: "counts" },
          el("span", {}, `余 ${board.shan.paishu} 张`), el("span", {}, `${board.changbang} 本场`), el("span", {}, `供托 ${board.lizhibang}`)));
    },
    /** Short call-out over a seat. */
    shout(id, text) {
      const bubble = el("strong", { className: "shout", ariaHidden: "true" }, text);
      bubble.addEventListener("animationend", () => bubble.remove());
      parts[id].append(bubble);
    },
  };
}

function handView(paistr) {
  const hand = Majiang.Shoupai.fromString(paistr);
  const { tiles, drawn } = splitHand(hand);
  return el("div", { className: "shown-hand" },
    ...tiles.map((p) => tileImage(p)), drawn ? tileImage(drawn, { className: "just-drawn" }) : null,
    ...hand._fulou.map(meldView));
}

module.exports = { el, splitHand, createFelt, handView };
