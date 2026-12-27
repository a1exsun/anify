// What the player sees at each moment of a match. The match itself is the one of the flat game.
import type { Show, StageChoice, StagePanel, StageSeat } from "../../../src/game-host/stage.ts";
import { MAX_CHOICES } from "../../../src/game-host/stage.ts";
import { Majiang } from "../../riichi/src/engine.ts";
import { type Action, callOut, type Entry, finalResult, type Match, roundResult } from "../../riichi/src/match.ts";
import { say } from "../../riichi/src/language.ts";
import { splitHand } from "../../riichi/src/hand.ts";
import { meldKind, meldTiles, roundName, tileName, windName } from "../../riichi/src/names.ts";
import { prompt } from "../../riichi/src/prompt.ts";
import RULES, { RULES_EN } from "../../riichi/src/rules.ts";
import { Tiles } from "./layout.ts";

const MOVE = 240;

/** The sections of the flat game, with what is done in another way at the table. */
const HERE: Record<string, string[]> = {
  "How to discard": ["On your turn, tap a tile to raise it and tap it again to discard it. You can also raise one before your turn.", "Drag the table to look around."],
  "Computers": ["The three computers only know their own tiles and what lies open on the table.", "There is no replay here. When you leave, the match is gone."],
  "怎样出牌": ["轮到你时，点一张手牌让它抬起，再点一次就打出。没轮到你时也可以先选牌。", "拖动桌面可以转动视角。"],
  "电脑与牌谱": ["三名电脑只根据自己的手牌和桌面公开信息决策，看不到你的手牌或牌山。", "牌谱回放只在平面版里提供。离开后，这一场的进度不会保留。"],
};
const rulesText = () => say(RULES, RULES_EN).map(([title, items]) => `${say(`【${title}】`, title.toUpperCase())}\n${(HERE[title] ?? items.filter((item) => !item.startsWith("牌河图例"))).map((item) => `· ${item}`).join("\n")}`).join("\n\n");

export const welcome = (): StagePanel => say({ title: "一局东风，四家同席", text: "你与三位电脑对手打一场东风战。每人 25000 点起，东四局结束时点数最高者获胜。\n\n点一下手牌抬起，再点一次打出。离开后进度不会保留。" },
  { title: "Riichi for four", text: "Play an east-only match against three computers. Everybody starts with 25000 points, and whoever has the most after East 4 wins.\n\nTap a tile to raise it, and tap it again to discard it. When you leave, the match is gone." });
export const rulesPanel = (): StagePanel => ({ title: say("对局规则", "Rules"), text: rulesText() });

const names = (tiles: string[]) => tiles.map(tileName).join(" ");

/** The hand that won, which the panel covers on the table: the closed tiles, the winning one, and the melds. */
function handText(paistr: string) {
  const hand = Majiang.Shoupai.fromString(paistr);
  const { tiles, drawn } = splitHand(hand);
  return [names(tiles), ...(drawn ? [names([drawn])] : []), ...hand._fulou.map((meld) => `${meldKind(meld)} ${names(meldTiles(meld))}`)].join(say("｜", " | "));
}

export function roundPanel(match: Match): StagePanel {
  const { title, draw, wins, scores } = roundResult(match);
  const { model } = match.human;
  const ready = draw?.shoupai.flatMap((hand, l) => (hand ? [model.player[model.player_id[l]!]!] : [])) ?? [];
  const text = draw
    ? draw.name === "荒牌平局" ? ready.length ? say(`听牌：${ready.join("、")}`, `Waiting: ${ready.join(", ")}`) : say("四家均未听牌。", "Nobody was waiting.") : ""
    : wins.map((win) => [
      win.title,
      `${say("手牌：", "Hand: ")}${handText(win.hule.shoupai)}`,
      `${say("宝牌指示：", "Dora indicators: ")}${names(model.shan.baopai)}`,
      ...(win.hule.fubaopai ? [`${say("里宝牌指示：", "Ura dora indicators: ")}${names(win.hule.fubaopai)}`] : []),
      ...win.yaku.map((line) => line.join("　")), win.total,
    ].join("\n")).join("\n\n");
  return { title, text, table: scores };
}

export function finalPanel(match: Match): StagePanel {
  const { title, scores } = finalResult(match);
  return { title, table: scores };
}

const menu = (match: Match): StageChoice[] => [
  { id: "skip", label: say(`不鸣牌：${match.human.skipCalls ? "开" : "关"}`, `No calls: ${match.human.skipCalls ? "on" : "off"}`) },
  { id: "rules", label: say("规则", "Rules") },
];

/** Named after what it does, so that a late press never does something else. */
export const idOf = ({ reply }: Action) => `act ${reply ? Object.entries(reply)[0]?.join(" ") ?? "pass" : "riichi"}`;

const toChoice = (action: Action): StageChoice => {
  const { label, strong, tiles, pressed } = action;
  return {
    id: idOf(action),
    label: pressed ? say(`取消${label}`, `Cancel ${label}`) : tiles ? `${label} ${[...new Set(tiles)].map(tileName).join(say("", " "))}` : label,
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
      return `${say(`${windName(l)}家`, windName(l))} ${model.defen[id]}${model.shoupai[l]!.lizhi ? say(" 立直", " Riichi") : ""}`;
    };
    // The library allows more ways to answer than there are buttons. A win comes first and passing last.
    const actions = match.actions.map(toChoice);
    const choices = actions.length > MAX_CHOICES ? [...actions.slice(0, MAX_CHOICES - 1), actions.at(-1)!] : actions;
    const { changbang, lizhibang, shan: { paishu } } = model;
    const round = say(
      `${roundName(model)}${changbang ? ` ${changbang}本场` : ""}${lizhibang ? ` 供托${lizhibang}` : ""} 余${paishu}张 ${note(0)}`,
      `${roundName(model)}${changbang ? `, ${changbang} honba` : ""}${lizhibang ? `, sticks ${lizhibang}` : ""}, ${paishu} left. ${note(0)}`,
    );
    const hint = prompt(match.human, match.riichi, say("再点一次打出", "tap again to discard"));
    return {
      ms: MOVE,
      objects: this.#tiles.arrange(match),
      seats: [1, 2, 3].map((id, at) => ({ note: note(id), ...this.#say[at] })),
      // The longest hint names thirteen tiles, and then only the hint has room.
      status: round.length + hint.length < 80 ? `${round}${say("。", ". ")}${hint}` : hint,
      ...(over ?? { choices: choices.length ? choices : menu(match) }),
    };
  }
}
