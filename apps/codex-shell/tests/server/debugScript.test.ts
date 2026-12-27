import { describe, expect, it } from "vitest";
import { debugReply, type DebugReply } from "../../src/server/debugScript.js";

/** A tool result as Codex hands it to the model. */
const output = (value: unknown) => `Wall time: 0.0137 seconds\nOutput:\n${JSON.stringify(value)}`;
const refusal = (text: string) => output([{ type: "text", text: `tool call error: ${text}` }]);
const cutOutput = (value: unknown, keep: number) => {
  const json = JSON.stringify(value);
  return `Wall time: 0.0137 seconds\nOutput:\nTotal output lines: 1\n\n${json.slice(0, keep)}…9000 tokens truncated…${json.slice(-20)}`;
};

const ADVENTURE = {
  sessionId: "session-1", areaId: "wilds", returnTownAreaId: "town", phase: "active", prologueStep: null,
  partyCharacterIds: ["lynn_tale"], gmThreadId: "gm:thread", startedAt: "2026-01-01T00:00:00.000Z", turnCount: 1, choices: ["甲", "乙", "丙"],
};
const begin = ({ adventure = {}, ...game }: { adventure?: object | null } & Record<string, unknown> = {}) => ({
  operation_id: "run-1", initialized: true, pending: false, turn: null,
  save: {
    schema_version: "anify-save-v3", uid: "user", slot: "GM", profile: { isInitialized: true, name: "测试", other: "" },
    game: {
      resumeCheckpoint: { revision: 7, stateNode: "adventure.await_choice" },
      currentAreaId: "wilds", adventure: adventure && { ...ADVENTURE, ...adventure }, version: 5, worldId: "anthromyth", language: "zh",
      dynamicQuests: { quests: [], activeQuestIds: [], completedQuestIds: [] }, battleState: null, ...game,
    },
    turn_log: [{ turn: 1, narration: "上一幕。" }],
  },
});
const rolled = (extra: object = {}) => ({
  operation_id: "run-1", adventure_session_id: "session-1", revision: 7, action: "调试：继续", ability: "感知（察觉）", dc: 12, modifier: 0,
  rolls: [15], kept_roll: 15, total: 15, margin: 3, outcome: "success", status: "resolved", actionKind: "general", ...extra,
});
const media = (kind: string) => ({ task_id: "task-1", kind, status: "running", summary: "摘要", prompt: "提示", url: null, error: null });
const committed = { committed: true, operation_id: "run-1" };

/** Plays one turn against fixed tool results and returns every step. */
function play(input: string, results: string[], characters: string[] = []) {
  const steps: DebugReply[] = [];
  for (let count = 0; count <= results.length; count += 1) steps.push(debugReply({ runId: "run-1", input, gm: characters.length === 0, characters }, results.slice(0, count)));
  const calls = steps.flatMap(({ call }) => call ? [call] : []);
  return { steps, names: calls.map(({ name }) => name), last: steps.at(-1)!, args: (name: string) => calls.findLast((call) => call.name === name)!.arguments as any };
}
const COMMIT = "anify_apply_gm_resolution";
const turn = (input: string, game: Parameters<typeof begin>[0] = {}) => play(input, [output(begin(game)), output(rolled()), output(committed)]);
const step = (effects: { picture?: string } & Record<string, unknown> = {}, hint?: string) => {
  const check = output(rolled({ prologueStep: { step: 2, of: 5, story: "门开了。", hint, effects } }));
  const picture = effects.picture ? [output(media("image"))] : [];
  return play("战斗", [output(begin({ adventure: { prologueStep: 1, turnCount: 2 } })), check, ...picture, output(committed)]);
};

describe("home chat", () => {
  it("answers one character with an action and remembers a fact", () => {
    const { names, last, args } = play("记住：我喜欢喝茶", [output({ operation_id: "run-1", initialized: false, pending: false, turn: null, save: null }),
      output({ character: "lynn", query: "", memories: [{ memory: "[秘密] 怕黑" }] }), output({ stored: true })], ["lynn"]);
    expect(names).toEqual(["anify_begin_operation", "anify_memory_search", "anify_memory_remember"]);
    expect(args("anify_memory_remember")).toEqual({ operation_id: "run-1", character: "lynn", memory: "我喜欢喝茶" });
    expect(last.text).toBe("[点头] 调试回复：这件事我记住了。我还记得：秘密 怕黑");
  });
});

describe("prologue", () => {
  const flags = ["seen"];
  it.each([
    ["nothing", {}, "[CHOICES: "],
    ["a quest, gold and a memory", { quest: { id: "page" }, gold: 5, memory: { kind: "video", asset: "/film.mp4" } }, "[CHOICES: "],
    ["items", { items: [{ itemId: "copy", quantity: 2, name: "抄本", description: "" }] }, '[ITEM_GIVE: {"itemId":"copy","quantity":2}]\n\n[CHOICES: '],
    ["a picture", { picture: "/door.svg", flags }, "[CHOICES: "],
    ["a battle", { battle: { enemyId: "crab" } }, '[BATTLE: {"enemyId":"crab"}]'],
    ["the end", { end: true, flags }, '[ADVENTURE_END: {"outcome":"success","flagsSet":["seen"]}]'],
  ])("tells the step of any world whatever the player says, and leaves %s to Engine", (_, effects, shown) => {
    const { args, last, steps, names } = step(effects, "（提示：往前走。）");
    const ends = "battle" in effects || "end" in effects;
    expect(args("roll_check")).toMatchObject({ adventure_session_id: "session-1", revision: 7 });
    expect(args(COMMIT)).toEqual({ operation_id: "run-1", resolution: {
      type: "adventure", narrative: "调试回复：门开了。\n\n（提示：往前走。）", choices: ends ? [] : ["小心地继续", "大胆地继续", "和同伴商量"],
    } });
    expect(last.text).toContain(`[SYSTEM_MESSAGE: {"tier":"success_with_cost","title":"感知（察觉）","description":"15 对 DC 12 — 成功。"}]\n\n调试回复：门开了。\n\n（提示：往前走。）\n\n${shown}`);
    expect(last.text!.includes("[CHOICES: ")).toBe(!ends);
    expect(names.includes("anify_generate_adventure_image")).toBe("picture" in effects);
    if ("picture" in effects) expect(steps[2]).toMatchObject({ text: expect.stringMatching(/^\[SYSTEM_MESSAGE: .*\]$/u), call: { arguments: { operation_id: "run-1" } } });
  });

  it("needs no hint", () => {
    expect(step().args(COMMIT).resolution.narrative).toBe("调试回复：门开了。");
  });

  it.each([
    ["critical_success", "大成功", "critical success"],
    ["success", "成功", "success"],
    ["failure", "失败", "failure"],
    ["critical_failure", "大失败", "critical failure"],
  ])("writes the check in the language of the save: %s", (outcome, zh, en) => {
    const card = (language: string) => {
      const { last } = play("go", [output(begin({ language })), output(rolled({ outcome })), output(committed)]);
      return JSON.parse(/^\[SYSTEM_MESSAGE: (.+)\]$/mu.exec(last.text!)![1]!).description;
    };
    expect(card("zh")).toBe(`15 对 DC 12 — ${zh}。`);
    expect(card("en")).toBe(`15 vs DC 12 — ${en}.`);
  });
});

describe("ordinary adventure", () => {
  it("offers every phrase as a choice within three turns, and a battle in each", () => {
    const rounds: string[][] = [0, 1, 2].map((turnCount) => turn("走", { adventure: { turnCount } }).args(COMMIT).resolution.choices);
    for (const choices of rounds) expect(choices).toContain("战斗");
    expect(new Set(rounds.flat())).toEqual(new Set(["给我道具", "给我金币", "给我任务", "战斗", "模拟慢回复", "模拟失败", "结束冒险"]));
  });

  it.each([
    ["给我道具", "Give me an item", { items: [expect.objectContaining({ itemId: "debug-lantern" })] }, "[ITEM_GIVE: "],
    ["给我金币", "Give me gold", { gold: 50 }, "[CHOICES: "],
    ["给我任务", "Give me a quest", { questOffers: [expect.objectContaining({ id: "debug-run-1" })] }, "[CHOICES: "],
  ])("answers %s and %s", (zh, en, resolution, shown) => {
    for (const [input, language] of [[` ${zh} `, "zh"], [en, "en"]] as const) {
      const { args, last } = turn(input, { language });
      expect(args(COMMIT).resolution).toMatchObject(resolution);
      expect(last.text).toContain(shown);
      expect(last.text).toContain(language === "zh" ? "调试回复：" : "Debug reply: ");
    }
    expect(turn(zh).args("roll_check").action_kind).toBe("general");
    // Only the whole phrase counts.
    expect(Object.keys(turn(`${zh}吧`).args(COMMIT).resolution)).toEqual(["type", "narrative", "choices"]);
  });

  it.each([["结束冒险", "zh"], ["End the adventure", "en"]])("ends on %s with the flags of the debug quests and of the quests that wait here", (input, language) => {
    const dynamicQuests = { quests: [{ id: "debug-old" }, { id: "other" }] };
    const active_quests = [
      { locationAreaId: "wilds", missing: [{ type: "collect", target: "shell", count: 2 }, { completionFlagKey: "talked:odo" }] },
      { locationAreaId: null, missing: [{ completionFlagKey: "page-read" }] },
      { locationAreaId: "tower", missing: [{ completionFlagKey: "talked:mira" }] },
    ];
    const { args, last } = play(input, [output(begin({ language, dynamicQuests })), output(rolled()), output({ active_quests }), output(committed)]);
    const flagsSet = ["debug-old-done", "talked:odo", "page-read"];
    expect(args(COMMIT).resolution).toMatchObject({ adventureEnd: { reason: "completed", destinationAreaId: "town", flagsSet }, choices: [] });
    expect(last.text).toContain(`[ADVENTURE_END: ${JSON.stringify({ outcome: "success", flagsSet })}]`);
  });

  it.each(["战斗", "Battle"])("starts a battle on %s with the first enemy of the area, or else of the world", (input) => {
    const results = (enemies: object[], encounterEnemyIds: string[] = []) => [output(begin()), output(rolled()), output({ world_id: "anthromyth", active_area: { encounterEnemyIds }, enemies }), output(committed)];
    const { args, last } = play(input, results([{ id: "slime", name: "Slime" }]));
    expect(args("roll_check").action_kind).toBe("combat");
    expect(args("anify_get_context")).toEqual({ world_id: "anthromyth", area_id: "wilds", language: "zh" });
    expect(args(COMMIT).resolution).toMatchObject({ battle: { enemyId: "slime" }, choices: [] });
    expect(last.text).toMatch(/\[BATTLE: \{"enemyId":"slime"\}\]$/u);
    expect(play(input, results([{ id: "slime" }, { id: "crab" }], ["crab", "slime"])).args(COMMIT).resolution).toMatchObject({ battle: { enemyId: "crab" } });
    expect(play(input, results([])).last.text).toContain("没有敌人");
  });

  it("fights the enemy that Engine names instead of one too strong for the player", () => {
    const refused = refusal('Enemy "ogre" has level 9, and a player of level 1 would lose. Fight one of these instead: "crab" (level 2), "slime" (level 1).');
    const { args, last } = play("战斗", [output(begin()), output(rolled()), output({ enemies: [{ id: "ogre" }] }), refused, output(committed)]);
    expect(args(COMMIT).resolution).toMatchObject({ battle: { enemyId: "crab" }, choices: [] });
    expect(last.text).toMatch(/\[BATTLE: \{"enemyId":"crab"\}\]$/u);
  });

  it.each([["读战役", "zh"], ["Read the campaign", "en"]])("reads the open campaign on %s and shows all of it", (input, language) => {
    const campaign = {
      id: "lamp", title: "T1", worldview: "W2", presetStory: "S3", presetCharacters: [{ name: "N4", summary: "C5" }],
      tasks: [{ title: "T6", objective: "O7", gmGuidance: "G8" }],
    };
    const results = (campaigns: object[]) => [output(begin({ language })), output(rolled()), output({ campaigns }), ...(campaigns.length ? [output({ campaign })] : []), output(committed)];
    const { args, last } = play(input, results([{ id: "lamp" }, { id: "other" }]));
    expect(args("anify_get_context")).toEqual({ world_id: "anthromyth", language, campaign_id: "lamp" });
    const { narrative } = args(COMMIT).resolution;
    expect(narrative.match(/[A-Z]\d/gu)).toEqual(["T1", "W2", "S3", "N4", "C5", "T6", "O7", "G8"]);
    expect(last.text).toContain(narrative);
    expect(play(input, results([])).args("anify_get_context")).not.toHaveProperty("campaign_id");
  });

  it("names the enemy of the save while a battle runs", () => {
    const { last } = play("走", [output(begin({ resumeCheckpoint: { revision: 7, stateNode: "battle.await_action" }, battleState: { enemies: [{ id: "crab" }] } }))]);
    expect(last.text).toMatch(/\[BATTLE: \{"enemyId":"crab"\}\]$/u);
  });

  it("fights when an interrupted run left a combat check behind, and uses its operation", () => {
    const { args } = play("走", [output(begin()), output(rolled({ status: "recovered", operation_id: "run-0", actionKind: "combat" })),
      output({ enemies: [{ id: "corrupted-forest-wolf" }] }), output(committed)]);
    expect(args(COMMIT)).toMatchObject({ operation_id: "run-0", resolution: { battle: { enemyId: "corrupted-forest-wolf" } } });
  });

  it("uses items through Engine without a check", () => {
    const potion = play('使用道具：{"itemId":"potion","name":"药水"}', [output(begin()), output({ result: { success: true } })]);
    expect(potion.args("anify_game_action")).toEqual({ operation_id: "run-1", command: "inventory.use potion" });
    const scroll = play('Use item: {"itemId":"return-scroll","name":"Return Scroll"}', [output(begin()), output({ result: { success: true } })]);
    expect(scroll.args("anify_game_action").command).toBe("adventure.return");
    expect(scroll.last.text).toContain('[ADVENTURE_END: {"outcome":"retreat","flagsSet":[]}]');
    expect(play('使用道具：{"itemId":"rock","name":"石头"}', [output(begin()), refusal("cannot use")]).last.text).toContain("用不了");
  });
});

describe("failures", () => {
  it.each([["模拟失败", true], ["Simulate a failure", false], ['[ANIFY_IMMERSIVE_TURN: {"action":"模拟失败"}]', true]])("fails at once on %s", (input, gm) => {
    expect(debugReply({ runId: "run-1", input, gm, characters: ["lynn"] }, [])).toEqual({ fail: true });
  });

  it("waits once on a slow reply and then plays the turn", () => {
    const { steps, last } = turn("模拟慢回复");
    expect(steps.map(({ waitMs }) => waitMs)).toEqual([20_000, undefined, undefined, undefined]);
    expect(last.text).toContain("[CHOICES: ");
  });

  it("stops on a refused tool call instead of hiding it", () => {
    expect(() => play("走", [output(begin()), refusal("Shell GM thread does not match")])).toThrow("roll_check: tool call error: Shell GM thread does not match");
    expect(() => play("走", [output(begin()), output(rolled()), output({ committed: false, error: { code: "GM_CHECK_REQUIRED", message: "No check." } })])).toThrow("No check.");
  });

  it("reads the start of a result that Codex cut in the middle", () => {
    const long = begin();
    long.save.turn_log = [{ turn: 1, narration: "很长，\"引号\" {括号}".repeat(500) }];
    const keep = JSON.stringify(long).indexOf("很长") + 100;
    expect(play("@anify-GM", [cutOutput(long, keep)]).last.text).toBe('调试回复：当前的场景。\n\n[CHOICES: ["甲","乙","丙"]]');
  });
});
