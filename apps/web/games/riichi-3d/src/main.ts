import type { StageChoice, StagePanel } from "../../../src/game-host/stage.ts";
import { say, setLanguage } from "../../riichi/src/language.ts";
import { Match, playerNames } from "../../riichi/src/match.ts";
import { Pacer } from "../../riichi/src/pacer.ts";
import { connect } from "../../stage.ts";
import riichi from "../model/riichi.glb";
import { finalPanel, idOf, roundPanel, rulesPanel, Shows, welcome } from "./shows.ts";


const pacer = new Pacer();
const shows = new Shows();
let match: Match | undefined;
/** What covers the table, or nothing while it is played. */
let over: { panel: StagePanel; choices: StageChoice[] } | undefined;
let reading = false;
let hostPaused = false;

function render() {
  pacer.setPaused(hostPaused || document.hidden || reading);
  const shown = reading ? { panel: rulesPanel(), choices: [{ id: "close", label: say("关闭规则", "Close"), strong: true as const }] } : over;
  if (match) table.show(shows.table(match, shown));
  else if (shown) table.show(shows.empty(shown.panel, shown.choices));
}

function begin() {
  over = undefined;
  match = new Match(pacer, {
    onEvent: (entry, player) => { shows.hear(entry, player); render(); },
    onHand: render,
    onRoundEnd() {
      over = { panel: roundPanel(match!), choices: [{ id: "next", label: say("继续", "Continue"), strong: true }] };
      render();
    },
    onFinish() {
      over = { panel: finalPanel(match!), choices: [{ id: "begin", label: say("再来一场", "Play again"), strong: true }, { id: "leave", label: say("离开", "Leave") }] };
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
  onStart(language) {
    setLanguage(language);
    over = { panel: welcome(), choices: [{ id: "begin", label: say("开始对局", "Start"), strong: true }, { id: "rules", label: say("规则", "Rules") }] };
    table.stage({ model: riichi.buffer as ArrayBuffer, seats: playerNames().slice(1).map((name) => ({ name })) });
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
