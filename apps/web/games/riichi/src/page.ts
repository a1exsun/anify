import { say } from "./language.ts";

/** The words of static/index.html. test/english.test.ts finds any that are missing here. */
export const PAGE_EN: Record<string, string> = {
  "立直麻将": "Riichi Mahjong", "游戏菜单": "Game menu", "不鸣牌": "No calls", "规则": "Rules", "声音": "Sound", "返回探索": "Leave",
  "正在等待探索页开始游戏…": "Waiting for the page to start the game…",
  "一局东风，四家同席": "Riichi for four",
  "你与三位电脑对手打一场东风战。每人 25000 点起，东四局结束时点数最高者获胜。": "Play an east-only match against three computers. Everybody starts with 25000 points, and whoever has the most after East 4 wins.",
  "开始对局": "Start",
  "进度和牌谱只存在本页，刷新、返回或退出后会丢失。": "The match and its replays exist only on this page. They are gone when you reload or leave.",
  "牌桌": "Table", "行牌记录": "Match log", "可选行动": "Actions", "手牌": "Your hand", "出牌": "Discard",
  "继续": "Continue", "回放本局": "Replay this hand", "终局": "Match over", "再来一场": "Play again", "查看牌谱": "Replays",
  "牌谱回放": "Replay", "回放进度": "Replay position", "牌局": "Hand", "关闭回放": "Close replay", "回放控制": "Replay controls",
  "开头": "First", "上一步": "Back", "播放": "Play", "下一步": "Next", "结尾": "Last",
  "对局规则": "Rules", "关闭规则": "Close",
};

/** Puts the page, which is written in Chinese, into the language of the match. */
export function translatePage() {
  document.documentElement.lang = say("zh-CN", "en");
  const english = (text: string) => text.replace(/\S(.*\S)?/, (words) => say(words, PAGE_EN[words] ?? words));
  const texts = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) texts.currentNode.nodeValue = english(texts.currentNode.nodeValue!);
  for (const node of document.querySelectorAll("[aria-label]")) node.setAttribute("aria-label", english(node.getAttribute("aria-label")!));
}
