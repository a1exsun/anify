// Chinese names for tiles, yaku and draws produced by the rules library.
import type { Board } from "@kobalab/majiang-core";

const DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
const SUITS: Record<string, string> = { m: "万", p: "筒", s: "索" };
const HONORS = ["", "东", "南", "西", "北", "白", "发", "中"];
export const WINDS = ["东", "南", "西", "北"];

export const YAKU: Record<string, string> = {
  "立直": "立直", "ダブル立直": "两立直", "一発": "一发", "海底摸月": "海底摸月", "河底撈魚": "河底捞鱼",
  "嶺上開花": "岭上开花", "槍槓": "抢杠", "天和": "天和", "地和": "地和", "門前清自摸和": "门前清自摸和",
  "翻牌 白": "役牌 白", "翻牌 發": "役牌 发", "翻牌 中": "役牌 中", "平和": "平和", "断幺九": "断幺九",
  "一盃口": "一杯口", "三色同順": "三色同顺", "一気通貫": "一气通贯", "混全帯幺九": "混全带幺九",
  "七対子": "七对子", "対々和": "对对和", "三暗刻": "三暗刻", "三槓子": "三杠子", "三色同刻": "三色同刻",
  "混老頭": "混老头", "小三元": "小三元", "混一色": "混一色", "純全帯幺九": "纯全带幺九", "二盃口": "二杯口",
  "清一色": "清一色", "国士無双十三面": "国士无双十三面", "国士無双": "国士无双", "四暗刻単騎": "四暗刻单骑",
  "四暗刻": "四暗刻", "大三元": "大三元", "大四喜": "大四喜", "小四喜": "小四喜", "字一色": "字一色",
  "緑一色": "绿一色", "清老頭": "清老头", "四槓子": "四杠子", "純正九蓮宝燈": "纯正九莲宝灯",
  "九蓮宝燈": "九莲宝灯", "ドラ": "宝牌", "赤ドラ": "赤宝牌", "裏ドラ": "里宝牌",
};
export const DRAWS: Record<string, string> = {
  "荒牌平局": "荒牌流局", "流し満貫": "流局满贯", "九種九牌": "九种九牌", "四風連打": "四风连打",
  "四開槓": "四杠散了", "四家立直": "四家立直", "三家和": "三家和了",
};

export function tileName(p: string) {
  const suit = p[0]!, n = Number(p[1]);
  if (suit === "z") return HONORS[n]!;
  return n === 0 ? `赤五${SUITS[suit]}` : `${DIGITS[n]}${SUITS[suit]}`;
}

export function yakuName(name: string) {
  const wind = /^(場|自)風 (.)$/.exec(name);
  if (wind) return `${wind[1] === "場" ? "场" : "自"}风 ${wind[2] === "東" ? "东" : wind[2]}`;
  return YAKU[name] || name;
}

export const seatName = (board: Board, l: number) => board.player[board.player_id[l]!]!;

export const drawName = (name: string) => DRAWS[name] || name;

export const meldTiles = (m: string) => m.match(/\d/g)!.map((n) => m[0]! + n);

export function meldKind(m: string) {
  if (/^[mpsz]\d{4}$/.test(m)) return "暗杠";
  if (/\d{3}[+=-]\d$/.test(m)) return "加杠";
  if (/\d{4}/.test(m.replace(/[+=-]/g, ""))) return "明杠";
  return /^.(\d)\1\1/.test(m.replace(/0/g, "5").replace(/[+=-]/g, "")) ? "碰" : "吃";
}

export const roundName = ({ zhuangfeng, jushu }: { zhuangfeng: number; jushu: number }) => `${WINDS[zhuangfeng]}${DIGITS[jushu + 1]}局`;

export function limitName({ fu = 0, fanshu = 0, damanguan }: { fu?: number; fanshu?: number; damanguan?: number }) {
  if (damanguan) return damanguan > 1 ? `${DIGITS[damanguan] || damanguan}倍役满` : "役满";
  if (fanshu >= 13) return "累计役满";
  if (fanshu >= 11) return "三倍满";
  if (fanshu >= 8) return "倍满";
  if (fanshu >= 6) return "跳满";
  if (fanshu >= 5 || fu << (2 + fanshu) >= 2000) return "满贯";
  return "";
}
