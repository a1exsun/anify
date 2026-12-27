// Player-facing rules. test/rules-text.test.ts keeps the numbers in step with the engine configuration.
type Rules = [title: string, items: string[]][];
const RULES: Rules = [
  ["怎样获胜", [
    "四人轮流摸一张、打一张，先凑成四组面子加一对雀头者和牌。面子是三张连续的同花色数牌，或三张、四张相同的牌。七对子和国士无双是例外牌型。",
    "和牌必须至少有一个役。宝牌、赤宝牌和里宝牌只加番，不算役。没有役时不会出现和牌按钮。",
  ]],
  ["怎样出牌", [
    "轮到你时，先点一张手牌选中它，再按「出牌」。再点一下已选中的牌会直接打出。没轮到你时也可以先选牌，再点一下则取消选择。",
  ]],
  ["场次与终局", [
    "东风战共四局，从东一局到东四局，每人 25000 点起，以 30000 点为基准结算。",
    "庄家和牌或流局时听牌则连庄，并加一本场。中途流局也连庄。每本场令和牌者多得 300 点。",
    "东四局结束即终局，没有延长赛。东四局庄家连庄时，若已是第一且不低于 30000 点，也立即终局；中途流局除外。",
    "有人点数低于 0 时立即终局。未被取走的立直棒归第一名，同点时靠近首局庄家者名次在前。顺位分为 +20、+10、−10、−20，第一名另得全部基准差额。",
  ]],
  ["吃、碰、杠", [
    "只能吃上家的牌；碰和明杠可对任何一家。同一张牌的优先级是荣和、碰与杠、吃。",
    "禁止食替：吃碰之后不能立刻打出同一张牌，或能组成同一面子的另一端牌。",
    "暗杠立即翻开新宝牌；明杠和加杠在打出下一张牌或再次开杠时翻开。加杠可以被抢杠，暗杠不能。",
    "立直后只有不改变听牌种类时才能暗杠。",
  ]],
  ["立直与振听", [
    "门前清听牌、持有至少 1000 点、牌山至少剩 4 张时可以立直，并放出 1000 点。立直后除和牌与暗杠外自动打出摸到的牌。",
    "立直后一巡内无人鸣牌且和牌，加一发。立直者和牌时翻开里宝牌。",
    "自己打过任意一张所听的牌、或放过可和的牌之后处于振听，不能荣和，但仍可自摸。前者持续到改变听牌，后者持续到自己下一次打牌；立直后放过则持续到本局结束。",
  ]],
  ["计分", [
    "万、筒、索各有一张赤五，每张加一番。采用食断，即鸣牌后断幺九仍然有效。连风对子计 4 符，七对子固定 25 符。",
    "5 番为满贯，6 番跳满，8 番倍满，11 番三倍满，13 番累计役满。没有切上满贯，4 番 30 符按实际点数计算。",
    "役满可以复合。国士无双十三面、四暗刻单骑、大四喜、纯正九莲宝灯计两倍役满。大三元和大四喜有包牌责任。",
    "两家可以同时荣和，立直棒与本场归放铳者下家方向最近的一位。",
  ]],
  ["流局", [
    "牌河图例：变暗的是摸切，描橙边的是立直宣言牌，半透明的是已被鸣走的牌。",
    "牌山摸完为荒牌流局。未听牌者合计支付 3000 点，由听牌者平分；四家都听或都未听则不支付。",
    "牌河全为幺九牌且没有被人鸣走，流局时按满贯自摸收取，称为流局满贯，取代听牌费。",
    "中途流局：九种九牌、四风连打、四杠散了（非一人四杠）、四家立直、三家和了。",
  ]],
  ["电脑与牌谱", [
    "三名电脑只根据自己的手牌和桌面公开信息决策，看不到你的手牌或牌山。",
    "每局结束后可以逐步回放，并公开四家手牌。进行中的牌局不提供牌谱。牌谱只在内存中保留最近 40 局，刷新、返回、退出或再来一场后清除。",
  ]],
  ["开源许可", [
    "和牌、点数与行牌规则使用 @kobalab/majiang-core 1.4.1，版权归 Satoshi Kobayashi 所有，按 MIT 许可使用，许可全文保留在 game.js 开头。",
  ]],
];
export default RULES;

/** In the same order. The table puts its own words in the place of "How to discard" and "Computers", so what only the flat page has stands there. */
export const RULES_EN: Rules = [
  ["How to win", [
    "Four players draw and discard in turn. The first to hold four sets and a pair wins. A set is three tiles in sequence of one suit, or three or four equal tiles. Seven pairs and kokushi musou are exceptions.",
    "A win needs at least one yaku. Dora, red dora and ura dora add han but are no yaku. Without a yaku there is no button to win.",
  ]],
  ["How to discard", [
    "On your turn, tap a tile to choose it, then press Discard. A second tap on the chosen tile discards it at once. You can also choose one before your turn, and a second tap then lets it go.",
    "In the discards, a darker tile was discarded as drawn, an orange edge marks the riichi tile, and a faint tile was called by somebody.",
  ]],
  ["Match and ending", [
    "An east-only match of four hands. Everybody starts with 25000 points, and the target is 30000.",
    "The dealer stays after winning, or after a draw while waiting, and adds a honba. An abortive draw also keeps the dealer. Each honba is worth 300 points to the winner.",
    "The match ends after East 4 without extra hands. In East 4 it also ends when the dealer would stay but leads with 30000 or more, except after an abortive draw.",
    "It ends at once when somebody falls below 0. Riichi sticks left over go to first place, and of equal scores the one closest to the first dealer ranks higher. Placement adds +20, +10, −10 and −20, and first place also takes the rest of the points below the target.",
  ]],
  ["Chi, pon and kan", [
    "Chi only takes the discard of the player to your left. Pon and kan take it from anybody. Ron comes before pon and kan, and those before chi.",
    "After chi or pon you may not discard the same tile, or the other end of the same sequence.",
    "A closed kan turns a new dora at once, other kans at the next discard or kan. An added kan can be robbed.",
    "After riichi a closed kan is allowed only if the waits stay the same.",
  ]],
  ["Riichi and furiten", [
    "Riichi needs a closed waiting hand, 1000 points and 4 tiles left in the wall. It costs 1000 points, and from then on drawn tiles are discarded for you.",
    "A win within one turn of riichi without a call adds ippatsu. A win after riichi turns the ura dora.",
    "You are furiten, and cannot win by ron, if you discarded one of your waits or passed a win. The first lasts until the waits change, the second until your next discard, or for the whole hand after riichi. Tsumo is always allowed.",
  ]],
  ["Scoring", [
    "Each suit has one red five, worth one han. Tanyao counts with open sets. A pair of double wind is 4 fu, seven pairs are 25 fu.",
    "Mangan is 5 han, haneman 6, baiman 8, sanbaiman 11 and counted yakuman 13. 4 han 30 fu is not rounded up.",
    "Yakuman add up. Kokushi with 13 waits, suuankou tanki, daisuushii and junsei chuuren are double. Whoever feeds the last set of daisangen or daisuushii pays for it.",
    "Two players can win on one discard. Sticks and honba go to the one next in turn.",
  ]],
  ["Draws", [
    "When the wall is empty, those not waiting pay 3000 points in total to those who are.",
    "Whoever discarded only terminals and honors, and had none called, scores a mangan instead (nagashi mangan).",
    "Abortive draws: nine terminals, four winds, four kans by several players, four riichi, triple ron.",
  ]],
  ["Computers", [
    "The three computers only know their own tiles and what lies open on the table. They never see your hand or the wall.",
    "After each hand you can replay it step by step with all four hands open. A hand in play has no replay. The page keeps the last 40 hands, until you reload, leave or play again.",
  ]],
  ["Open source", [
    "Wins, points and turns come from @kobalab/majiang-core 1.4.1, © Satoshi Kobayashi, MIT license. The full license is at the start of game.js.",
  ]],
];
