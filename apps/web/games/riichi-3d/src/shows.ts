// What the player sees at each moment of a match. The match itself is the one of the flat game.
import type { Show, StageChoice, StagePanel, StageSeat } from "../../../src/game-host/stage.ts";
import { MAX_CHOICES } from "../../../src/game-host/stage.ts";
import { type Action, callOut, type Entry, finalResult, type Match, roundResult } from "../../riichi/src/match.ts";
import { roundName, tileName, WINDS } from "../../riichi/src/names.ts";
import { prompt } from "../../riichi/src/prompt.ts";
import RULES from "../../riichi/src/rules.ts";
import { Tiles } from "./layout.ts";

const MOVE = 240;

/** The sections of the flat game, with what is done in another way at the table. */
const HERE: Record<string, string[]> = {
  "怎样出牌": ["轮到你时，点一张手牌让它抬起，再点一次就打出。没轮到你时也可以先选牌。", "拖动桌面可以转动视角。"],
  "电脑与牌谱": ["三名电脑只根据自己的手牌和桌面公开信息决策，看不到你的手牌或牌山。", "牌谱回放只在平面版里提供。离开后，这一场的进度不会保留。"],
};
const rulesText = RULES.map(([title, items]) => `【${title}】\n${(HERE[title] ?? items.filter((item) => !item.startsWith("牌河图例"))).map((item) => `· ${item}`).join("\n")}`).join("\n\n");

export const WELCOME: StagePanel = { title: "一局东风，四家同席", text: "你与三位电脑对手打一场东风战。每人 25000 点起，东四局结束时点数最高者获胜。\n\n点一下手牌抬起，再点一次打出。离开后进度不会保留。" };
export const RULES_PANEL: StagePanel = { title: "对局规则", text: rulesText };

export function roundPanel(match: Match): StagePanel {
  const { title, draw, wins, scores } = roundResult(match);
  const { model } = match.human;
  const ready = draw?.shoupai.flatMap((hand, l) => (hand ? [model.player[model.player_id[l]!]!] : [])) ?? [];
  const text = draw
    ? draw.name === "荒牌平局" ? ready.length ? `听牌：${ready.join("、")}` : "四家均未听牌。" : ""
    : wins.map((win) => [win.title, ...win.yaku.map((line) => line.join("　")), win.total].join("\n")).join("\n\n");
  return { title, text, table: scores };
}

export function finalPanel(match: Match): StagePanel {
  const { title, scores } = finalResult(match);
  return { title, table: scores };
}

const menu = (match: Match): StageChoice[] => [
  { id: "skip", label: `不鸣牌：${match.human.skipCalls ? "开" : "关"}` },
  { id: "rules", label: "规则" },
];

/** Named after what it does, so that a late press never does something else. */
export const idOf = ({ reply }: Action) => `act ${reply ? Object.entries(reply)[0]?.join(" ") ?? "pass" : "riichi"}`;

const toChoice = (action: Action): StageChoice => {
  const { label, strong, tiles, pressed } = action;
  return {
    id: idOf(action),
    label: pressed ? `取消${label}` : tiles ? `${label} ${[...new Set(tiles)].map(tileName).join("")}` : label,
    ...(strong && { strong: true }),
    ...(tiles && { pieces: tiles }),
  };
};

export class Shows {
  #tiles = new Tiles();
  #say: StageSeat[] = [{}, {}, {}];

  /** A call stays over its seat until the next thing happens. */
  hear(entry: Entry, player: number) {
    if (entry[0] === "qipai") this.#tiles.clear();
    this.#say = [1, 2, 3].map((id) => (id === player && callOut(entry) ? { say: callOut(entry) } : {}));
  }

  /** The place in the hand of the tile with this ID. */
  slotOf(id: string) { return this.#tiles.slotOf(id); }

  empty(panel: StagePanel, choices: StageChoice[]): Show {
    return { ms: 0, objects: [], seats: [], status: "", choices, panel };
  }

  table(match: Match, over?: { panel: StagePanel; choices: StageChoice[] }): Show {
    const { model } = match.human;
    const note = (id: number) => {
      const l = model.player_id.indexOf(id);
      return `${WINDS[l]}家 ${model.defen[id]}${model.shoupai[l]!.lizhi ? " 立直" : ""}`;
    };
    // The library allows more ways to answer than there are buttons. A win comes first and passing last.
    const actions = match.actions.map(toChoice);
    const choices = actions.length > MAX_CHOICES ? [...actions.slice(0, MAX_CHOICES - 1), actions.at(-1)!] : actions;
    const round = `${roundName(model)}${model.changbang ? ` ${model.changbang}本场` : ""}${model.lizhibang ? ` 供托${model.lizhibang}` : ""} 余${model.shan.paishu}张 ${note(0)}`;
    const hint = prompt(match.human, match.riichi, "再点一次打出");
    return {
      ms: MOVE,
      objects: this.#tiles.arrange(match),
      seats: [1, 2, 3].map((id, at) => ({ note: note(id), ...this.#say[at] })),
      // The longest hint names thirteen tiles, and then only the hint has room.
      status: round.length + hint.length < 80 ? `${round}\n${hint}` : hint,
      ...(over ?? { choices: choices.length ? choices : menu(match) }),
    };
  }
}
