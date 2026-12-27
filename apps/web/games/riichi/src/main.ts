import type { Message } from "@kobalab/majiang-core";
import { connect } from "./bridge.ts";
import type { MatchRecord } from "./engine.ts";
import { boardAt, entryOf, replayRound } from "./engine.ts";
import type { Action, Entry } from "./match.ts";
import { callOut, describe, finalResult, Match, roundResult } from "./match.ts";
import { say, setLanguage } from "./language.ts";
import { handName, roundName, seatName, tileName } from "./names.ts";
import { translatePage } from "./page.ts";
import { Pacer } from "./pacer.ts";
import { prompt } from "./prompt.ts";
import RULES, { RULES_EN } from "./rules.ts";
import sound from "./sound.ts";
import { installTiles, tileImage } from "./tiles.ts";
import { createFelt, el, handView } from "./view.ts";

const REPLAY_DELAY = 700;
const SCREENS = ["waiting", "start", "table", "result", "final", "replay", "rules"] as const;
type Screen = typeof SCREENS[number];
interface Replay { record: MatchRecord; back: "result" | "final"; playing: boolean; log: Message[] | null; position: number }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);

const pacer = new Pacer();
let screen: Screen = "waiting";
let hostPaused = false;
let blocked = false;
let focusBeforeBlock: Element | null = null;
let beforeRules: Screen = "start";
// Exists from the first match on.
let match: Match;
let felt: ReturnType<typeof createFelt>, replayFelt: typeof felt;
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
  const seed = new URLSearchParams(location.search).get("seed") || undefined;
  match = new Match(pacer, { onEvent, onHand: renderConsole, onRoundEnd: showResult, onFinish: showFinal }, { seed, skipCalls: match?.human.skipCalls });
  replay = null;
  show("table");
  match.play();
}

function onEvent(event: Entry, player: number) {
  const [type, data] = event;
  const board = match.human.model;
  const seat = "l" in data ? data.l : -1;
  const mine = player === 0;

  if (type === "qipai") {
    $("log").replaceChildren();
    $("round-info").textContent = say(handName(board), roundName(board)); // the middle of the table shows the honba too, and English is longer
  }
  if (type !== "zimo" || mine) {
    $("log").append(el("li", { "data-event": type, "data-seat": player < 0 ? "" : player, "data-tile": "p" in data ? data.p.slice(0, 2) : "" },
      describe(board, event)));
    $("log").scrollTop = $("log").scrollHeight;
  }

  felt.render(board, { fresh: type === "dapai" ? seat : -1 });
  const call = callOut(event);
  if (call) felt.shout(player, call);
  if (type === "dapai") sound.play(call ? "riichi" : "discard");
  else if (type === "fulou" || type === "gang") sound.play("call");
  else if (type === "hule") sound.play("win");
  else if (type === "pingju") sound.play("over");
  else if (mine && type === "zimo") sound.play("draw");
  renderConsole();
  if (type === "hule" || type === "pingju") $("status").textContent = describe(board, event);
}

function renderConsole() {
  const { slots, selected, choosing } = match;
  $("hand").querySelectorAll("button").forEach((button, i) => {
    const slot = slots[i];
    button.hidden = !slot;
    if (!slot) return;
    button.setAttribute("aria-label", say(`手牌 ${i + 1}：${tileName(slot.p)}${slot.drawn ? "（刚摸到）" : ""}`, `Tile ${i + 1}: ${tileName(slot.p)}${slot.drawn ? " (just drawn)" : ""}`));
    button.setAttribute("aria-pressed", String(i === selected));
    button.dataset.tile = slot.p;
    button.disabled = choosing && !match.canDiscard(i);
    button.querySelector("use")!.setAttribute("href", `#t-${slot.p}`);
  });
  $("hand").classList.toggle("my-turn", choosing);
  button("discard").disabled = !match.canDiscard(selected);
  $("actions").replaceChildren(...match.actions.map(actionButton));
  $("status").textContent = prompt(match.human, match.riichi);
}

function actionButton(action: Action) {
  const { label, strong = false, tiles = [], pressed } = action;
  const button = el("button", { type: "button", className: strong ? "strong" : "", onclick: () => match.act(action) },
    label, ...tiles.map((p) => tileImage(p, { decorative: true })));
  button.setAttribute("aria-label", [label, ...tiles.map(tileName)].join(" "));
  if (pressed != null) button.setAttribute("aria-pressed", String(pressed));
  return button;
}

// ---------- results ----------

function scoreTable([heads, ...rows]: string[][]) {
  return el("table", {},
    el("thead", {}, el("tr", {}, ...heads!.map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, ...rows.map(([name, ...cells]) => el("tr", {}, el("th", { scope: "row" }, name!), ...cells.map((c) => el("td", {}, c))))));
}

function winView({ hule: win, title, yaku, total }: ReturnType<typeof roundResult>["wins"][number]) {
  const indicators = (label: string, tiles: string[]) => el("p", { className: "dora" }, el("span", {}, label), ...tiles.map((p) => tileImage(p)));
  return el("article", { className: "win" },
    el("h3", {}, title),
    handView(win.shoupai),
    el("div", { className: "indicators" }, indicators(say("宝牌指示", "Dora indicator"), match.human.model.shan.baopai), win.fubaopai ? indicators(say("里宝牌指示", "Ura indicator"), win.fubaopai) : null),
    el("ul", { className: "yaku" }, ...yaku.map(([name, worth]) => el("li", {}, el("span", {}, name), el("b", {}, worth)))),
    el("p", { className: "total" }, total));
}

function showResult() {
  const { title, draw, wins, scores } = roundResult(match);
  const body = draw
    ? draw.shoupai.map((hand, l) => (hand ? el("article", { className: "win" }, el("h3", {}, seatName(match.human.model, l)), handView(hand)) : null)).filter((view) => view !== null)
    : wins.map(winView);
  if (draw && draw.name === "荒牌平局") body.unshift(el("p", {}, body.length ? say("以下玩家听牌：", "Waiting:") : say("四家均未听牌。", "Nobody was waiting.")));
  $("result-title").textContent = title;
  $("result-body").replaceChildren(...body, scoreTable(scores));
  show("result", "result-title");
}

function showFinal() {
  const { title, scores } = finalResult(match);
  $("final-title").textContent = title;
  $("final-body").replaceChildren(scoreTable(scores));
  $("round-info").textContent = "";
  show("final", "final-title");
}

// ---------- replay of finished hands ----------

function openReplay(index: number, back: Replay["back"]) {
  const record = match.table.record();
  $("replay-round").replaceChildren(...record.rounds.map((r, i) => el("option", { value: i }, handName(r.start))));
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
    $("replay-status").textContent = say("这局牌谱校验失败，无法回放。", "The record of this hand is damaged and cannot be replayed.");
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
  const text = `${say(`第 ${replay.position} / ${replay.log.length} 步：`, `Step ${replay.position} of ${replay.log.length}: `)}${describe(board, event)}`;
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
  $("replay-play").textContent = replay.playing ? say("暂停", "Pause") : say("播放", "Play");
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
  on("discard", () => match.discard());
  on("continue", () => { show("table"); match.nextRound(); });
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
  on("skip-calls", () => { const { human } = match; human.skipCalls = !human.skipCalls; $("skip-calls").setAttribute("aria-pressed", String(human.skipCalls)); });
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
  for (let i = 0; i < 14; i++) {
    const button = el("button", { type: "button", hidden: true, "data-slot": i + 1 }, tileImage("_", { decorative: true }));
    button.addEventListener("click", () => match.tap(i));
    $("hand").append(button);
  }
}

build();
const host = connect({
  onStart(language) {
    setLanguage(language);
    translatePage();
    $("rules-body").append(...say(RULES, RULES_EN).map(([title, items]) => el("section", {}, el("h3", {}, title), el("ul", {}, ...items.map((t) => el("li", {}, t))))));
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
