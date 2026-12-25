import { describe, expect, it } from "vitest";
import { en } from "../../../web/src/i18n/resources/en.js";
import { zh } from "../../../web/src/i18n/resources/zh.js";
import { debugReply, type DebugReply } from "../../src/server/debugScript.js";

/** A tool result as Codex hands it to the model. */
const output = (value: unknown) => `Wall time: 0.0137 seconds\nOutput:\n${JSON.stringify(value)}`;
const refusal = (text: string) => output([{ type: "text", text: `tool call error: ${text}` }]);
const cutOutput = (value: unknown, keep: number) => {
  const json = JSON.stringify(value);
  return `Wall time: 0.0137 seconds\nOutput:\nTotal output lines: 1\n\n${json.slice(0, keep)}…9000 tokens truncated…${json.slice(-20)}`;
};

const ADVENTURE = {
  sessionId: "session-1", areaId: "wilds", returnTownAreaId: "town", phase: "active", campaignZero: false, showcase: 0,
  partyCharacterIds: ["lynn_tale"], gmThreadId: "gm:thread", startedAt: "2026-01-01T00:00:00.000Z", turnCount: 1, choices: ["甲", "乙", "丙"],
};
const begin = ({ adventure = {}, ...game }: { adventure?: object | null } & Record<string, unknown> = {}) => ({
  operation_id: "run-1", initialized: true, pending: false, turn: null,
  save: {
    schema_version: "anify-save-v2", uid: "user", slot: "GM", profile: { isInitialized: true, name: "测试", other: "" },
    game: {
      resumeCheckpoint: { revision: 7, stateNode: "adventure.await_choice", areaId: "wilds", updatedAt: "", lastCommandId: "gm:adventure" },
      currentAreaId: "wilds", adventure: adventure && { ...ADVENTURE, ...adventure }, version: 5, worldId: "anthromyth", language: "zh",
      dynamicQuests: { quests: [], activeQuestIds: [], completedQuestIds: [], trackedQuestId: null }, battleState: null, ...game,
    },
    gm_memory: [], party_memory: [], turn_log: [{ turn: 1, narration: "上一幕。" }],
  },
});
const rolled = (extra: object = {}) => ({
  operation_id: "run-1", adventure_session_id: "session-1", revision: 7, action: "调试：继续", ability: "感知（察觉）", dc: 12, modifier: 0,
  rolls: [15], kept_roll: 15, total: 15, margin: 3, outcome: "success", status: "resolved", actionKind: "general", ...extra,
});
const media = (kind: string) => ({ task_id: "task-1", kind, status: "running", summary: "摘要", prompt: "提示", url: null, error: null });
const committed = { committed: true, operation_id: "run-1" };

/** Plays one turn against fixed tool results and returns every step. */
function play(input: string, results: string[], plugins = ["anify-gm"]) {
  const steps: DebugReply[] = [];
  for (let count = 0; count <= results.length; count += 1) steps.push(debugReply({ runId: "run-1", input, plugins }, results.slice(0, count)));
  const calls = steps.flatMap(({ call }) => call ? [call] : []);
  return { steps, names: calls.map(({ name }) => name), last: steps.at(-1)!, args: (name: string) => calls.findLast((call) => call.name === name)!.arguments as any };
}
const COMMIT = "anify_apply_gm_resolution";
const turn = (input: string, game: Parameters<typeof begin>[0] = {}) => play(input, [output(begin(game)), output(rolled()), output(committed)]);
const step = (number: number, extra: object = {}, language = "zh") => {
  const check = output(rolled({ campaignZeroStep: { step: number, story: "", commit: "" }, ...extra }));
  const picture = number >= 4 && number <= 6 ? [output(media("image"))] : [];
  return play("任意输入", [output(begin({ adventure: { campaignZero: true, turnCount: number }, language })), check, ...picture, output(committed)]);
};

describe("home chat", () => {
  it("answers one character with an action and remembers a fact", () => {
    const { names, last, args } = play("记住：我喜欢喝茶", [output({ operation_id: "run-1", initialized: false, pending: false, turn: null, save: null }),
      output({ character: "Lynn", query: "", memories: [{ memory: "[秘密] 怕黑" }] }), output({ stored: true })], ["anify-lynn"]);
    expect(names).toEqual(["anify_begin_operation", "anify_memory_search", "anify_memory_remember"]);
    expect(args("anify_memory_remember")).toEqual({ operation_id: "run-1", character: "Lynn", memory: "我喜欢喝茶" });
    expect(last.text).toBe("[点头] 调试回复：这件事我记住了。我还记得：秘密 怕黑");
  });

  it("answers for every character of a group in the language of the player", () => {
    const { last } = play("hello", [output(begin()), output({ memories: [] }), output({ memories: [] })], ["anify-lynn", "anify-thera"]);
    expect(last.text).toBe("Lynn:\n[nods] Debug reply: I got your message.\n\nThera:\n[nods] Debug reply: I got your message.");
  });
});

describe("prologue", () => {
  it.each([["zh", zh], ["en", en]])("sends the player to buttons by the names Web gives them in %s", (language, texts) => {
    const { enableImmersiveMode, disableImmersiveMode, video, image } = texts.adventure.page.quickActions;
    for (const [number, button] of [[3, enableImmersiveMode], [6, disableImmersiveMode], [7, video], [8, image]] as const) {
      expect(step(number, {}, language).last.text.toLowerCase()).toContain(button.toLowerCase());
    }
  });

  it("presents the committed opening without a check", () => {
    const { names, last } = play("@anify-GM", [output(begin({ adventure: { campaignZero: true, gmThreadId: null } })), output({ resumed: true })]);
    expect(names).toEqual(["anify_begin_operation", "anify_start_adventure"]);
    expect(last.text).toBe('调试回复：当前的场景。\n\n上一幕。\n\n[CHOICES: ["甲","乙","丙"]]');
  });

  it.each([
    [1, { questOffers: [expect.objectContaining({ id: "campaign-zero-oracle-doubt" })] }, "[CHOICES: "],
    [2, { items: [expect.objectContaining({ itemId: "original-oracle-decree-copy", quantity: 1 })] }, '[ITEM_GIVE: {"itemId":"original-oracle-decree-copy","quantity":1}]'],
    [3, { gold: 120 }, "开启沉浸模式"],
    [4, { showcase: "illustration" }, "[CHOICES: "],
    [5, { showcase: "illustration" }, "[CHOICES: "],
    [6, { showcase: "illustration" }, "关闭沉浸模式"],
    [7, { showcase: "video", flags: ["campaign-zero-oracle-doubt-traced"] }, "生成视频回忆"],
    [8, { showcase: "image" }, "生成画册回忆"],
    [9, { battle: { enemyId: "corrupted-forest-wolf" }, choices: [] }, '[BATTLE: {"enemyId":"corrupted-forest-wolf"}]'],
    [10, { adventureEnd: { reason: "completed", flagsSet: ["campaign-zero-falling-star", "campaign-zero-oracle-doubt-traced"] }, choices: [] }, '[ADVENTURE_END: {"outcome":"success"'],
  ])("delivers step %i whatever the player says", (number, resolution, shown) => {
    const { args, last, steps, names } = step(number);
    expect(args("roll_check")).toMatchObject({ adventure_session_id: "session-1", revision: 7 });
    expect(args(COMMIT)).toMatchObject({ operation_id: "run-1", resolution: { type: "adventure", ...resolution } });
    expect(last.text).toMatch(/^\[SYSTEM_MESSAGE: \{"tier":"success_with_cost","title":"感知（察觉）","description":"15 对 DC 12 — 成功。"\}\]\n\n调试回复：/u);
    expect(last.text).toContain(shown);
    const door = number >= 4 && number <= 6;
    expect(names.includes("anify_generate_adventure_image")).toBe(door);
    if (door) expect(steps[2]).toMatchObject({ text: expect.stringMatching(/^\[SYSTEM_MESSAGE: .*\]$/u), call: { arguments: { operation_id: "run-1" } } });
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

  it("earns gold when Engine already knows the quest of step 1", () => {
    const { args } = play("继续", [output(begin({ adventure: { campaignZero: true } })), output(rolled({ campaignZeroStep: { step: 1 } })),
      refusal("Quest offer already exists"), output(committed)]);
    expect(args(COMMIT).resolution).toMatchObject({ gold: 30 });
    expect(args(COMMIT).resolution.questOffers).toBeUndefined();
  });
});

describe("ordinary adventure", () => {
  it("starts in the current area and commits an opening with three choices", () => {
    const { names, args, last } = play("@anify-GM", [output(begin({ adventure: null })), output({ started: true, adventure: { ...ADVENTURE, phase: "opening" } }), output(committed)]);
    expect(names).toEqual(["anify_begin_operation", "anify_start_adventure", COMMIT]);
    expect(args("anify_start_adventure")).toEqual({ operation_id: "run-1", session_intent: "new", area_id: "wilds" });
    expect(args(COMMIT).resolution).toEqual({ type: "adventure", narrative: "调试回复：新的冒险开始了。", choices: ["给我道具", "给我金币", "给我任务"] });
    expect(last.text).toContain('[CHOICES: ["给我道具","给我金币","给我任务"]]');
  });

  it("offers every phrase as a choice within three turns", () => {
    const offered = [0, 1, 2].flatMap((turnCount) => turn("走", { adventure: { turnCount } }).args(COMMIT).resolution.choices);
    expect(new Set(offered)).toEqual(new Set(["给我道具", "给我金币", "给我任务", "战斗", "模拟慢回复", "模拟失败", "结束冒险"]));
  });

  it.each([
    ["给我道具", "Give me an item", { items: [expect.objectContaining({ itemId: "debug-lantern" })] }, "[ITEM_GIVE: "],
    ["给我金币", "Give me gold", { gold: 50 }, "[CHOICES: "],
    ["给我任务", "Give me a quest", { questOffers: [expect.objectContaining({ id: "debug-run-1" })] }, "[CHOICES: "],
    ["结束冒险", "End the adventure", { adventureEnd: { reason: "completed", destinationAreaId: "town", flagsSet: ["debug-old-done"] }, choices: [] }, "[ADVENTURE_END: "],
  ])("answers %s and %s", (zh, en, resolution, shown) => {
    const dynamicQuests = { quests: [{ id: "debug-old" }, { id: "other" }] };
    for (const [input, language] of [[` ${zh} `, "zh"], [en, "en"]] as const) {
      const { args, last } = turn(input, { language, dynamicQuests });
      expect(args(COMMIT).resolution).toMatchObject(resolution);
      expect(last.text).toContain(shown);
      expect(last.text).toContain(language === "zh" ? "调试回复：" : "Debug reply: ");
    }
    // Only the whole phrase counts.
    expect(Object.keys(turn(`${zh}吧`).args(COMMIT).resolution)).toEqual(["type", "narrative", "choices"]);
  });

  it.each(["战斗", "Battle"])("starts a battle on %s with an enemy of the world", (input) => {
    const results = (enemies: object[]) => [output(begin()), output(rolled()), output({ world_id: "anthromyth", enemies }), output(committed)];
    const { args, last } = play(input, results([{ id: "slime", name: "Slime" }]));
    expect(args("anify_get_context")).toEqual({ world_id: "anthromyth", area_id: "wilds", language: "zh" });
    expect(args(COMMIT).resolution).toMatchObject({ battle: { enemyId: "slime" }, choices: [] });
    expect(last.text).toMatch(/\[BATTLE: \{"enemyId":"slime"\}\]$/u);
    expect(play(input, results([])).last.text).toContain("没有敌人");
  });

  it("fights when an interrupted run left a combat check behind, and uses its operation", () => {
    const { args } = play("走", [output(begin()), output(rolled({ status: "recovered", operation_id: "run-0", actionKind: "combat" })),
      output({ enemies: [{ id: "corrupted-forest-wolf" }] }), output(committed)]);
    expect(args(COMMIT)).toMatchObject({ operation_id: "run-0", resolution: { battle: { enemyId: "corrupted-forest-wolf" } } });
  });

  it("illustrates an immersive turn before its commit", () => {
    const { names, steps, args } = play('[ANIFY_IMMERSIVE_TURN: {"action":"给我金币"}]', [output(begin()), output(rolled()), output(media("image")), output(committed)]);
    expect(names).toEqual(["anify_begin_operation", "roll_check", "anify_generate_adventure_image", COMMIT]);
    expect(steps[2]!.text).toMatch(/^\[SYSTEM_MESSAGE: .*\]$/u);
    expect(args(COMMIT).resolution.gold).toBe(50);
  });

  it.each(["image", "video"])("submits the %s memory and shows its card", (kind) => {
    const { names, args, last } = play(`$anify-adventure-${kind}`, [output({ initialized: true, save: begin().save }), output(media(kind))]);
    expect(names).toEqual(["anify_save_get", `anify_generate_adventure_${kind}`]);
    expect(args(`anify_generate_adventure_${kind}`)).toEqual({ adventure_session_id: "session-1", summary: expect.any(String), prompt: `Debug ${kind} run-1` });
    expect(last.text).toContain(`[ADVENTURE_MEDIA: ${JSON.stringify(media(kind))}]`);
  });

  it("uses items through Engine without a check", () => {
    const potion = play('使用道具：{"itemId":"potion","name":"药水"}', [output(begin()), output({ result: { success: true } })]);
    expect(potion.args("anify_game_action")).toEqual({ operation_id: "run-1", command: "inventory.use potion" });
    const scroll = play('Use item: {"itemId":"return-scroll","name":"Return Scroll"}', [output(begin()), output({ result: { success: true } })]);
    expect(scroll.args("anify_game_action").command).toBe("adventure.return");
    expect(scroll.last.text).toContain('[ADVENTURE_END: {"outcome":"retreat","flagsSet":[]}]');
    expect(play('使用道具：{"itemId":"rock","name":"石头"}', [output(begin()), refusal("cannot use")]).last.text).toContain("用不了");
  });

  it("points back to a running battle", () => {
    const { last } = play("走", [output(begin({ resumeCheckpoint: { revision: 7, stateNode: "battle.await_action" }, battleState: { enemyId: "slime" } }))]);
    expect(last.text).toMatch(/\[BATTLE: \{"enemyId":"slime"\}\]$/u);
  });
});

describe("failures", () => {
  it.each([["模拟失败", "anify-gm"], ["Simulate a failure", "anify-lynn"], ['[ANIFY_IMMERSIVE_TURN: {"action":"模拟失败"}]', "anify-gm"]])("fails at once on %s", (input, plugin) => {
    expect(debugReply({ runId: "run-1", input, plugins: [plugin] }, [])).toEqual({ fail: true });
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
