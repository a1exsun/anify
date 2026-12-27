import type { Shoupai } from "@kobalab/majiang-core";

/** Closed tiles in display order, with the freshly drawn tile split off. */
export function splitHand(hand: Shoupai) {
  const text = hand.toString().split(",")[0]!.replace("*", "");
  const tiles: string[] = [];
  for (const group of text.match(/[mpsz]\d+|_/g) || []) {
    if (group === "_") tiles.push("_");
    else for (const n of group.slice(1)) tiles.push(group[0]! + n);
  }
  const drawn = hand._zimo && hand._zimo.length <= 2 ? tiles.pop()! : null;
  return { tiles, drawn };
}
