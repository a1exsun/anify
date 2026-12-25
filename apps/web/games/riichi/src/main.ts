import type { Board, Events, Message } from "@kobalab/majiang-core";
import { Cpu } from "./ai.ts";
import { connect } from "./bridge.ts";
import type { MatchRecord, Reply } from "./engine.ts";
import { boardAt, entryOf, Human, randomSeed, replayRound, Table } from "./engine.ts";
import { drawName, limitName, meldKind, meldTiles, roundName, tileName, yakuName } from "./names.ts";
import { Pacer } from "./pacer.ts";
import RULES from "./rules.ts";
import sound from "./sound.ts";
import { installTiles, tileImage } from "./tiles.ts";
import { createFelt, el, handView, splitHand } from "./view.ts";

const NAMES = ["你", "听竹", "松涛", "云栖"];
const DELAY: Partial<Record<keyof Events, number>> = { qipai: 700, zimo: 260, gangzimo: 320, dapai: 420, fulou: 750, gang: 750, hule: 1700, pingju: 1300 };
const REPLAY_DELAY = 700;
const SCREENS = ["waiting", "start", "table", "result", "final", "replay", "rules"] as const;
type Screen = typeof SCREENS[number];
/** The board shows a tile and the value that discards it; a drawn tile has its own value. */
type Slot = { p: string; value: string; drawn?: boolean } | null;
interface Replay { record: MatchRecord; back: "result" | "final"; playing: boolean; log: Message[] | null; position: number }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);

const pacer = new Pacer();
let screen: Screen = "waiting";
let hostPaused = false;
let blocked = false;
let focusBeforeBlock: Element | null = null;
let beforeRules: Screen = "start";
// These two exist from the first match on.
let table: Table;
let human: Human;
let felt: ReturnType<typeof createFelt>, replayFelt: typeof felt;
let stepDelay = 0;
let selected = -1;
let riichi = false;
let slots: Slot[] = [];
let replay: Replay | null = null;

function show(name: Screen, focus?: string) {
  screen = name;
  for (const id of SCREENS) $(id).hidden = id !== name;
  $("skip-calls").hidden = name !== "table";
  if (focus) $(focus).focus();
  updatePause();
}

/** A hidden page and a host pause are independent reasons; either one freezes pacing, input, animation and sound. */
function updatePause() {
  const block = document.hidden || hostPaused;
  pacer.setPaused(block || screen === "rules");
  if (block === blocked) return;
  blocked = block;
  if (block) focusBeforeBlock = document.activeElement;
  document.body.inert = block;
  document.body.classList.toggle("paused", block);
  if (!block && focusBeforeBlock instanceof HTMLElement) focusBeforeBlock.focus();
  sound.pause(block);
}

// ---------- live match ----------

function begin() {
  sound.unlock();
  // ?seed= reproduces a match for testing; otherwise the wall is random and stays secret until the match ends.
  const seed = new URLSearchParams(location.search).get("seed") || randomSeed();
  const skipCalls = human ? human.skipCalls : false;
  human = new Human(onEvent);
  human.skipCalls = skipCalls;
  table = new Table([human, new Cpu(), new Cpu(), new Cpu()], { seed, names: NAMES });
  replay = null;
  show("table");
  pacer.after(0, advance);
}

function advance() {
  stepDelay = 0;
  if (table.step()) pacer.after(stepDelay, advance);
  else if (table.finished) showFinal();
  else if (table.roundEnded) showResult();
}

const seatName = (board: Board, l: number) => board.player[board.player_id[l]!]!;

/** One line of table talk for an event, from what `board` shows. */
function describe(board: Board, [type, data]: ReturnType<typeof entryOf>) {
  const who = "l" in data ? seatName(board, data.l) : "";
  switch (type) {
    case "qipai": return `${roundName(data)}开始，${seatName(board, 0)}坐庄`;
    case "zimo": case "gangzimo":
      return `${who} ${type === "zimo" ? "摸牌" : "摸岭上牌"}${data.p ? ` ${tileName(data.p)}` : ""}`;
    case "dapai": return `${who} ${data.p.includes("*") ? "立直，" : ""}打出 ${tileName(data.p)}${data.p.includes("_") ? "（摸切）" : ""}`;
    case "fulou": case "gang": return `${who} ${meldKind(data.m)} ${meldTiles(data.m).map(tileName).join(" ")}`;
    case "kaigang": return `翻开宝牌指示牌 ${tileName(data.baopai)}`;
    case "hule": return data.baojia == null ? `${who} 自摸和牌` : `${who} 荣和 ${seatName(board, data.baojia)}`;
    case "pingju": return drawName(data.name);
    default: return "";
  }
}

/** Receives only the messages the engine masks for the human seat. */
function onEvent(msg: Message) {
  const event = entryOf(msg);
  const [type, data] = event;
  if (type === "kaiju" || type === "jieju") return;
  const board = human.model;
  const seat = "l" in data ? data.l : -1;
  const player = board.player_id[seat] ?? -1;
  const mine = seat === human._menfeng;
  stepDelay = Math.max(stepDelay, DELAY[type] || 0);

  if (type === "qipai") {
    $("log").replaceChildren();
    $("round-info").textContent = `${roundName(board)} ${board.changbang} 本场`;
    selected = -1;
  }
  if (type !== "zimo" || mine) {
    $("log").append(el("li", { "data-event": type, "data-seat": player < 0 ? "" : player, "data-tile": "p" in data ? data.p.slice(0, 2) : "" },
      describe(board, event)));
    $("log").scrollTop = $("log").scrollHeight;
  }

  felt.render(board, { fresh: type === "dapai" ? seat : -1 });
  if (type === "dapai") {
    if (data.p.includes("*")) { felt.shout(player, "立直"); sound.play("riichi"); } else sound.play("discard");
  } else if (type === "fulou" || type === "gang") {
    felt.shout(player, meldKind(data.m).slice(-1));
    sound.play("call");
  } else if (type === "hule") {
    felt.shout(player, data.baojia == null ? "自摸" : "荣");
    sound.play("win");
  } else if (type === "pingju") sound.play("over");
  else if (mine && type === "zimo") sound.play("draw");
  riichi = false;
  renderConsole();
  if (type === "hule" || type === "pingju") $("status").textContent = describe(board, event);
}

function canDiscard(slot: Slot | undefined): slot is NonNullable<Slot> {
  const options = human.options;
  if (!options || !options.turn || !slot) return false;
  return (riichi ? options.lizhi : options.dapai).includes(slot.value);
}

function renderConsole() {
  const { tiles, drawn } = splitHand(human.shoupai);
  const next: Slot[] = tiles.map((p) => ({ p, value: p }));
  while (next.length < 13) next.push(null);
  next.push(drawn ? { p: drawn, value: `${drawn}_`, drawn: true } : null);
  // Keep a tile picked in advance unless the hand around it changed.
  const picked = next[selected];
  if (!picked || picked.value !== slots[selected]?.value) selected = -1;
  slots = next;
  if (human.options && human.options.turn && selected >= 0 && !canDiscard(slots[selected])) selected = -1;

  const choosing = !!(human.options && human.options.turn);
  $("hand").querySelectorAll("button").forEach((button, i) => {
    const slot = slots[i];
    button.hidden = !slot;
    if (!slot) return;
    button.setAttribute("aria-label", `手牌 ${i + 1}：${tileName(slot.p)}${slot.drawn ? "（刚摸到）" : ""}`);
    button.setAttribute("aria-pressed", String(i === selected));
    button.dataset.tile = slot.p;
    button.disabled = choosing && !canDiscard(slot);
    button.querySelector("use")!.setAttribute("href", `#t-${slot.p}`);
  });
  $("hand").classList.toggle("my-turn", choosing);
  button("discard").disabled = !canDiscard(slots[selected]);
  renderActions();
  renderStatus();
}

interface ActionStyle { strong?: boolean; tiles?: string[]; pressed?: boolean }

function action(label: string, run: () => void, { strong = false, tiles = [], pressed }: ActionStyle = {}) {
  const button = el("button", { type: "button", className: strong ? "strong" : "", onclick: run },
    label, ...tiles.map((p) => tileImage(p, { decorative: true })));
  button.setAttribute("aria-label", [label, ...tiles.map(tileName)].join(" "));
  if (pressed != null) button.setAttribute("aria-pressed", String(pressed));
  return button;
}

function renderActions() {
  const options = human.options;
  const list: HTMLElement[] = [];
  if (options) {
    const meld = (m: string) => action(meldKind(m), () => respond(options.turn ? { gang: m } : { fulou: m }), { tiles: meldTiles(m) });
    if (options.hule) list.push(action(options.turn ? "自摸" : "荣和", () => respond({ hule: "-" }), { strong: true }));
    if (options.turn) {
      if (options.lizhi.length) list.push(action("立直", () => { riichi = !riichi; renderConsole(); }, { strong: true, pressed: riichi }));
      list.push(...options.gang.map(meld));
      if (options.daopai) list.push(action("九种九牌流局", () => respond({ daopai: "-" })));
    } else {
      list.push(...[...options.gang, ...options.peng, ...options.chi].map(meld));
      list.push(action("过", () => respond({})));
    }
  }
  $("actions").replaceChildren(...list);
}

function renderStatus() {
  const options = human.options;
  const waits = human.hulepai || [];
  const hint = waits.length ? ` 听 ${waits.map(tileName).join("、")}${human.furiten ? "，振听中不能荣和" : ""}。` : "";
  let text;
  if (!options) {
    const turn = human.model.lunban;
    text = turn < 0 ? "正在发牌。" : turn === human._menfeng ? "你已行动，等待其他人。" : `等待${seatName(human.model, turn)}。`;
  } else if (options.turn) {
    text = riichi ? "立直：请选择亮起的牌，再按「出牌」。" : "轮到你出牌：选一张手牌，再按「出牌」。";
  } else {
    text = `${seatName(human.model, options.from)}${human.model.lunban === options.from ? "打出" : ""} ${tileName(options.tile)}，是否回应？`;
  }
  $("status").textContent = text + hint;
}

function respond(reply: Reply) {
  if (!human.respond(reply)) return;
  riichi = false;
  renderConsole();
  pacer.after(0, advance);
}

function discardSelected() {
  const slot = slots[selected];
  if (canDiscard(slot)) respond({ dapai: slot.value + (riichi ? "*" : "") });
}

// ---------- results ----------

const signed = (n: number) => (n > 0 ? `+${n}` : String(n).replace("-", "−"));

function scoreTable(rows: [name: string, ...cells: (string | number)[]][], heads: string[]) {
  return el("table", {},
    el("thead", {}, el("tr", {}, ...heads.map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, ...rows.map(([name, ...cells]) => el("tr", {}, el("th", { scope: "row" }, name), ...cells.map((c) => el("td", {}, String(c)))))));
}

function winView(win: Events["hule"], nameAt: (l: number) => string, board: Board) {
  const { hupai = [], fu, fanshu, damanguan, defen } = win;
  const limit = limitName(win);
  const total = damanguan ? limit : `${fanshu} 番 ${fu} 符${limit ? ` ${limit}` : ""}`;
  const indicators = (label: string, tiles: string[]) => el("p", { className: "dora" }, el("span", {}, label), ...tiles.map((p) => tileImage(p)));
  return el("article", { className: "win" },
    el("h3", {}, win.baojia == null ? `${nameAt(win.l)} 自摸` : `${nameAt(win.l)} 荣和，${nameAt(win.baojia)} 放铳`),
    handView(win.shoupai),
    el("div", { className: "indicators" }, indicators("宝牌指示", board.shan.baopai), win.fubaopai ? indicators("里宝牌指示", win.fubaopai) : null),
    el("ul", { className: "yaku" }, ...hupai.map((h) => el("li", {},
      el("span", {}, yakuName(h.name)), el("b", {}, typeof h.fanshu === "number" ? `${h.fanshu} 番` : h.fanshu.length > 1 ? "两倍役满" : "役满")))),
    el("p", { className: "total" }, `${total}，${defen} 点`));
}

function showResult() {
  const record = table.record();
  const { start, result } = record.rounds[record.rounds.length - 1]!;
  const board = human.model;
  const nameAt = (l: number) => seatName(board, l);
  const draw = result.events[0]!.pingju;
  const body = draw
    ? draw.shoupai.map((hand, l) => (hand ? el("article", { className: "win" }, el("h3", {}, nameAt(l)), handView(hand)) : null)).filter((view) => view !== null)
    : result.events.map((e) => winView(e.hule!, nameAt, board));
  if (draw && draw.name === "荒牌平局") body.unshift(el("p", {}, body.length ? "以下玩家听牌：" : "四家均未听牌。"));
  $("result-title").textContent = `${roundName(start)} ${start.changbang} 本场：${draw ? drawName(draw.name) : "和牌"}`;
  $("result-body").replaceChildren(...body, scoreTable(
    NAMES.map((name, id) => [name, start.defen[id]!, signed(result.defen[id]! - start.defen[id]!), result.defen[id]!]),
    ["玩家", "局前", "增减", "局后"]));
  show("result", "result-title");
}

function showFinal() {
  const final = table.record().final!;
  const order = [0, 1, 2, 3].sort((a, b) => final.rank[a]! - final.rank[b]!);
  $("final-title").textContent = `终局：你是第 ${final.rank[0]} 名`;
  $("final-body").replaceChildren(scoreTable(
    order.map((id) => [`${final.rank[id]}. ${NAMES[id]}`, final.defen[id]!, signed(Number(final.point[id]))]), ["名次", "点数", "终局得分"]));
  $("round-info").textContent = "";
  show("final", "final-title");
}

// ---------- replay of finished hands ----------

function openReplay(index: number, back: Replay["back"]) {
  const record = table.record();
  $("replay-round").replaceChildren(...record.rounds.map((r, i) => el("option", { value: i }, `${roundName(r.start)} ${r.start.changbang} 本场`)));
  replay = { record, back, playing: false, log: null, position: 1 };
  loadReplay(index < 0 ? record.rounds.length - 1 : index);
  show("replay", "replay-play");
}

function loadReplay(index: number) {
  const current = replay!;
  pacer.clear();
  $<HTMLSelectElement>("replay-round").value = String(index);
  try {
    current.log = replayRound(current.record, index);
  } catch {
    current.log = null;
    $("replay-status").textContent = "这局牌谱校验失败，无法回放。";
    return;
  }
  $<HTMLInputElement>("replay-position").max = String(current.log.length);
  seek(1);
}

function seek(position: number) {
  if (!replay?.log) return;
  replay.position = Math.min(Math.max(position, 1), replay.log.length);
  const event = entryOf(replay.log[replay.position - 1]!);
  const board = boardAt(replay.record, replay.log, replay.position);
  replayFelt.render(board, { fresh: event[0] === "dapai" ? event[1].l : -1 });
  const text = `第 ${replay.position} / ${replay.log.length} 步：${describe(board, event)}`;
  $("replay-status").textContent = text;
  $<HTMLInputElement>("replay-position").value = String(replay.position);
  $("replay-position").setAttribute("aria-valuetext", text);
  button("replay-prev").disabled = button("replay-first").disabled = replay.position === 1;
  button("replay-next").disabled = button("replay-last").disabled = replay.position === replay.log.length;
  if (replay.position === replay.log.length) setPlaying(false);
}

function setPlaying(playing: boolean) {
  if (!replay) return;
  replay.playing = playing && !!replay.log;
  $("replay-play").textContent = replay.playing ? "暂停" : "播放";
  if (!replay.playing) return pacer.clear();
  if (replay.position === replay.log?.length) seekFromStart();
  pacer.after(REPLAY_DELAY, playNext);
}

function seekFromStart() {
  seek(1);
  replay!.playing = true;
}

function playNext() {
  if (!replay) return;
  seek(replay.position + 1);
  if (replay.playing) pacer.after(REPLAY_DELAY, playNext);
}

function manualSeek(position: number) {
  setPlaying(false);
  seek(position);
}

// ---------- wiring ----------

function destroy() {
  pacer.clear();
  sound.close();
  replay = null;
}

function wire(host: ReturnType<typeof connect>) {
  const on = (id: string, run: () => void) => $(id).addEventListener("click", run);
  on("begin", begin);
  on("again", begin);
  on("discard", discardSelected);
  on("continue", () => { table.nextRound(); show("table"); pacer.after(0, advance); });
  on("review", () => openReplay(-1, "result"));
  on("review-match", () => openReplay(0, "final"));
  on("replay-first", () => manualSeek(1));
  on("replay-prev", () => manualSeek(replay!.position - 1));
  on("replay-next", () => manualSeek(replay!.position + 1));
  on("replay-last", () => manualSeek(replay!.log!.length));
  on("replay-play", () => setPlaying(!replay!.playing));
  on("replay-close", () => { const { back } = replay!; setPlaying(false); replay = null; show(back, `${back}-title`); });
  $("replay-position").addEventListener("input", () => manualSeek(Number($<HTMLInputElement>("replay-position").value)));
  $("replay-round").addEventListener("change", () => { setPlaying(false); loadReplay(Number($<HTMLSelectElement>("replay-round").value)); });
  on("open-rules", () => { if (screen !== "rules") { beforeRules = screen; show("rules", "rules-title"); } });
  on("close-rules", () => show(beforeRules, "open-rules"));
  on("sound", () => { sound.unlock(); $("sound").setAttribute("aria-pressed", String(sound.toggle())); });
  on("skip-calls", () => { human.skipCalls = !human.skipCalls; $("skip-calls").setAttribute("aria-pressed", String(human.skipCalls)); });
  on("exit", () => host.requestExit());
  // Backs up `inert` on browsers that lack it.
  for (const type of ["click", "input", "change", "keydown", "pointerdown"]) {
    document.addEventListener(type, (e) => { if (blocked) { e.preventDefault(); e.stopPropagation(); } }, true);
  }
  document.addEventListener("visibilitychange", updatePause);
  window.addEventListener("pagehide", (e) => { if (!e.persisted) destroy(); });
}

function build() {
  installTiles();
  felt = createFelt($("felt"));
  replayFelt = createFelt($("replay-felt"), { open: true });
  $("start-tiles").append(...["z1", "m1", "p0", "s1", "z6"].map((p) => tileImage(p, { decorative: true })));
  $("rules-body").append(...RULES.map(([title, items]) => el("section", {}, el("h3", {}, title), el("ul", {}, ...items.map((t) => el("li", {}, t))))));
  for (let i = 0; i < 14; i++) {
    const button = el("button", { type: "button", hidden: true, "data-slot": i + 1 }, tileImage("_", { decorative: true }));
    button.addEventListener("click", () => {
      if (selected === i && canDiscard(slots[i])) return discardSelected();
      selected = selected === i ? -1 : i;
      renderConsole();
    });
    $("hand").append(button);
  }
}

build();
const host = connect({
  onStart() {
    for (const id of ["open-rules", "sound"]) $(id).hidden = false;
    $("exit").hidden = window.parent === window;
    show("start");
  },
  onPause(paused) {
    hostPaused = paused;
    updatePause();
  },
});
document.body.classList.toggle("embedded", host.embedded);
wire(host);
