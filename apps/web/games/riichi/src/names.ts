// Names for tiles, yaku and draws produced by the rules library.
import type { Board } from "@kobalab/majiang-core";
import { say } from "./language.ts";

const DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
const SUITS: Record<string, string> = { m: "万", p: "筒", s: "索" };
const HONORS = ["", "东", "南", "西", "北", "白", "发", "中"];
const HONORS_EN = ["", "East", "South", "West", "North", "White", "Green", "Red"];
/** The wind of the seat `l`, counted from the dealer. */
export const windName = (l: number) => say(HONORS, HONORS_EN)[l + 1]!;

export const YAKU: Record<string, [zh: string, en: string]> = {
  "立直": ["立直", "Riichi"], "ダブル立直": ["两立直", "Double riichi"], "一発": ["一发", "Ippatsu"],
  "海底摸月": ["海底摸月", "Haitei (last draw)"], "河底撈魚": ["河底捞鱼", "Houtei (last discard)"], "嶺上開花": ["岭上开花", "Rinshan (after a kan)"],
  "槍槓": ["抢杠", "Chankan (robbed kan)"], "天和": ["天和", "Tenhou"], "地和": ["地和", "Chiihou"],
  "門前清自摸和": ["门前清自摸和", "Menzen tsumo"], "翻牌 白": ["役牌 白", "Yakuhai White"], "翻牌 發": ["役牌 发", "Yakuhai Green"],
  "翻牌 中": ["役牌 中", "Yakuhai Red"], "平和": ["平和", "Pinfu"], "断幺九": ["断幺九", "Tanyao"],
  "一盃口": ["一杯口", "Iipeikou"], "三色同順": ["三色同顺", "Sanshoku doujun"], "一気通貫": ["一气通贯", "Ittsuu"],
  "混全帯幺九": ["混全带幺九", "Chanta"], "七対子": ["七对子", "Chiitoitsu"], "対々和": ["对对和", "Toitoi"],
  "三暗刻": ["三暗刻", "Sanankou"], "三槓子": ["三杠子", "Sankantsu"], "三色同刻": ["三色同刻", "Sanshoku doukou"],
  "混老頭": ["混老头", "Honroutou"], "小三元": ["小三元", "Shousangen"], "混一色": ["混一色", "Honitsu"],
  "純全帯幺九": ["纯全带幺九", "Junchan"], "二盃口": ["二杯口", "Ryanpeikou"], "清一色": ["清一色", "Chinitsu"],
  "国士無双十三面": ["国士无双十三面", "Kokushi, 13 waits"], "国士無双": ["国士无双", "Kokushi musou"], "四暗刻単騎": ["四暗刻单骑", "Suuankou tanki"],
  "四暗刻": ["四暗刻", "Suuankou"], "大三元": ["大三元", "Daisangen"], "大四喜": ["大四喜", "Daisuushii"],
  "小四喜": ["小四喜", "Shousuushii"], "字一色": ["字一色", "Tsuuiisou"], "緑一色": ["绿一色", "Ryuuiisou"],
  "清老頭": ["清老头", "Chinroutou"], "四槓子": ["四杠子", "Suukantsu"], "純正九蓮宝燈": ["纯正九莲宝灯", "Junsei chuuren poutou"],
  "九蓮宝燈": ["九莲宝灯", "Chuuren poutou"], "ドラ": ["宝牌", "Dora"], "赤ドラ": ["赤宝牌", "Red dora"],
  "裏ドラ": ["里宝牌", "Ura dora"],
};
export const DRAWS: Record<string, [zh: string, en: string]> = {
  "荒牌平局": ["荒牌流局", "Exhaustive draw"], "流し満貫": ["流局满贯", "Nagashi mangan"], "九種九牌": ["九种九牌", "Nine terminals"],
  "四風連打": ["四风连打", "Four winds"], "四開槓": ["四杠散了", "Four kans"], "四家立直": ["四家立直", "Four riichi"],
  "三家和": ["三家和了", "Triple ron"],
};

export function tileName(p: string) {
  const suit = p[0]!, n = Number(p[1]);
  if (suit === "z") return say(HONORS, HONORS_EN)[n]!;
  return say(n === 0 ? `赤五${SUITS[suit]}` : `${DIGITS[n]}${SUITS[suit]}`, n === 0 ? `red 5${suit}` : `${n}${suit}`);
}

export function yakuName(name: string) {
  const wind = /^(場|自)風 (.)$/.exec(name);
  if (wind) {
    const at = ["東", "南", "西", "北"].indexOf(wind[2]!);
    return say(`${wind[1] === "場" ? "场" : "自"}风 ${windName(at)}`, `Yakuhai ${wind[1] === "場" ? "round" : "seat"} ${windName(at)}`);
  }
  return YAKU[name] ? say(...YAKU[name]) : name;
}

export const seatName = (board: Board, l: number) => board.player[board.player_id[l]!]!;

export const drawName = (name: string) => (DRAWS[name] ? say(...DRAWS[name]) : name);

export const meldTiles = (m: string) => m.match(/\d/g)!.map((n) => m[0]! + n);

export function meldKind(m: string) {
  if (/^[mpsz]\d{4}$/.test(m)) return say("暗杠", "Closed Kan");
  if (/\d{3}[+=-]\d$/.test(m)) return say("加杠", "Added Kan");
  if (/\d{4}/.test(m.replace(/[+=-]/g, ""))) return say("明杠", "Open Kan");
  return /^.(\d)\1\1/.test(m.replace(/0/g, "5").replace(/[+=-]/g, "")) ? say("碰", "Pon") : say("吃", "Chi");
}

export const roundName = ({ zhuangfeng, jushu }: { zhuangfeng: number; jushu: number }) => say(`${windName(zhuangfeng)}${DIGITS[jushu + 1]}局`, `${windName(zhuangfeng)} ${jushu + 1}`);

/** The hand of a match, with its counter. */
export const handName = (start: { zhuangfeng: number; jushu: number; changbang: number }) => say(`${roundName(start)} ${start.changbang} 本场`, `${roundName(start)}, ${start.changbang} honba`);

export function limitName({ fu = 0, fanshu = 0, damanguan }: { fu?: number; fanshu?: number; damanguan?: number }) {
  if (damanguan) return damanguan > 1 ? say(`${DIGITS[damanguan] || damanguan}倍役满`, `${damanguan}× yakuman`) : say("役满", "Yakuman");
  if (fanshu >= 13) return say("累计役满", "Counted yakuman");
  if (fanshu >= 11) return say("三倍满", "Sanbaiman");
  if (fanshu >= 8) return say("倍满", "Baiman");
  if (fanshu >= 6) return say("跳满", "Haneman");
  if (fanshu >= 5 || fu << (2 + fanshu) >= 2000) return say("满贯", "Mangan");
  return "";
}
