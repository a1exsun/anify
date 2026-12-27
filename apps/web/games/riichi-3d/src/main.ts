import type { StageChoice, StagePanel } from "../../../src/game-host/stage.ts";
import { Match, NAMES } from "../../riichi/src/match.ts";
import { Pacer } from "../../riichi/src/pacer.ts";
import { connect } from "../../stage.ts";
import riichi from "../model/riichi.glb";
import { finalPanel, idOf, roundPanel, RULES_PANEL, Shows, WELCOME } from "./shows.ts";

const START: StageChoice[] = [{ id: "begin", label: "开始对局", strong: true }, { id: "rules", label: "规则" }];
const CLOSE: StageChoice[] = [{ id: "close", label: "关闭规则", strong: true }];

const pacer = new Pacer();
const shows = new Shows();
let match: Match | undefined;
/** What covers the table, or nothing while it is played. */
let over: { panel: StagePanel; choices: StageChoice[] } | undefined = { panel: WELCOME, choices: START };
let reading = false;
let hostPaused = false;

function render() {
  pacer.setPaused(hostPaused || document.hidden || reading);
  const shown = reading ? { panel: RULES_PANEL, choices: CLOSE } : over;
  if (match) table.show(shows.table(match, shown));
  else if (shown) table.show(shows.empty(shown.panel, shown.choices));
}

function begin() {
  over = undefined;
  match = new Match(pacer, {
    onEvent: (entry, player) => { shows.hear(entry, player); render(); },
    onHand: render,
    onRoundEnd() {
      over = { panel: roundPanel(match!), choices: [{ id: "next", label: "继续", strong: true }] };
      render();
    },
    onFinish() {
      over = { panel: finalPanel(match!), choices: [{ id: "begin", label: "再来一场", strong: true }, { id: "leave", label: "离开" }] };
      render();
    },
  }, { skipCalls: match?.human.skipCalls });
  match.play();
}

function choose(id: string) {
  if (id === "begin") return begin();
  if (id === "leave") return table.exit();
  if (id === "next" && over) {
    over = undefined;
    return match?.nextRound();
  }
  if (id === "rules" || id === "close") reading = id === "rules";
  else if (id === "skip" && match) match.human.skipCalls = !match.human.skipCalls;
  else {
    const action = over || reading ? undefined : match?.actions.find((candidate) => idOf(candidate) === id);
    if (action) return match!.act(action);
  }
  render();
}

const table = connect({
  onStart() {
    table.stage({ model: riichi.buffer as ArrayBuffer, seats: NAMES.slice(1).map((name) => ({ name })) });
    render();
  },
  onPick(id) {
    const slot = over || reading ? undefined : shows.slotOf(id);
    if (slot !== undefined) match?.tap(slot);
  },
  onChoose: choose,
  onPause(paused) {
    hostPaused = paused;
    pacer.setPaused(hostPaused || document.hidden || reading);
  },
});
document.addEventListener("visibilitychange", () => pacer.setPaused(hostPaused || document.hidden || reading));
