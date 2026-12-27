// The fixed replies of a debug run. They replace only the model: Codex, Engine and the save work as usual,
// so every id, revision and die result comes from a tool result.

export type DebugTurn = { runId: string; input: string; plugins: string[] };
export type DebugReply = { text?: string; call?: { name: string; arguments: object }; waitMs?: number; fail?: true };

type Language = "zh" | "en";
type Phrase = "item" | "gold" | "quest" | "campaign" | "battle" | "end" | "fail" | "slow";
type Adventure = {
  sessionId: string;
  returnTownAreaId?: string | null;
  phase: string;
  gmThreadId: string | null;
  turnCount: number;
  choices: string[];
};
type Save = {
  game: {
    resumeCheckpoint: { revision: number; stateNode: string };
    currentAreaId: string;
    worldId: string;
    language: Language;
    adventure: Adventure | null;
    dynamicQuests?: { quests?: { id: string }[] };
    battleState?: { enemies?: { id: string }[] } | null;
  };
  turn_log?: { narration?: string }[] | undefined;
};
/** Only the fields the script reads. An error replaces them all. */
type ToolResult = {
  error?: string;
  operation_id: string;
  initialized: boolean;
  save: Save;
  enemies?: { id: string }[];
  active_area?: { encounterEnemyIds: string[] } | null;
  campaigns: { id: string }[];
  active_quests: { locationAreaId: string | null; missing: { completionFlagKey?: string }[] }[];
  campaign: {
    title: string; worldview: string; presetStory: string;
    presetCharacters: { name: string; summary: string }[];
    tasks: { title: string; objective: string; gmGuidance?: string }[];
  };
  memories: { memory: string }[];
  status: string;
  total: number;
  dc: number;
  ability: string;
  outcome: string;
  actionKind: string;
  prologueStep?: { story: string; hint?: string; effects: StepEffects };
};
/** What Engine carries out itself when it commits a step of the prologue. */
type StepEffects = { items?: { itemId: string; quantity: number }[]; flags?: string[]; picture?: string; battle?: { enemyId: string }; end?: true };
type Script = Generator<DebugReply, DebugReply, ToolResult>;
/** What one turn adds to its commit and to the page. */
type Effect = { story: string; commit?: object; markers?: string[]; ends?: true };

/** @public The debug panel of apps/web sends them too. */
export const PHRASES: Record<Phrase, Record<Language, string>> = {
  item: { zh: "给我道具", en: "Give me an item" },
  gold: { zh: "给我金币", en: "Give me gold" },
  quest: { zh: "给我任务", en: "Give me a quest" },
  campaign: { zh: "读战役", en: "Read the campaign" },
  battle: { zh: "战斗", en: "Battle" },
  end: { zh: "结束冒险", en: "End the adventure" },
  fail: { zh: "模拟失败", en: "Simulate a failure" },
  slow: { zh: "模拟慢回复", en: "Simulate a slow reply" },
};
/** The choices of an ordinary adventure lead to every phrase but the campaign within three turns, and to a battle in each. */
const CHOICE_ROUNDS: Phrase[][] = [["item", "battle", "slow"], ["gold", "battle", "fail"], ["quest", "battle", "end"]];
const SLOW_MS = 20_000;
const LABEL = { zh: "调试回复：", en: "Debug reply: " };
const TIERS: Record<string, string> = { critical_success: "critical_success", success: "success_with_cost" };
const OUTCOMES: Record<string, string> = { critical_success: "大成功", success: "成功", failure: "失败", critical_failure: "大失败" };

/** The next step of a debug turn, from the results of the tools it has called so far. */
export function debugReply({ runId, input: sent, plugins }: DebugTurn, results: string[]): DebugReply {
  const immersive = /^\[ANIFY_IMMERSIVE_TURN: (\{.*\})\]$/su.exec(sent.trim());
  const input = (immersive ? (JSON.parse(immersive[1]!) as { action: string }).action : sent).trim();
  const phrase = (Object.keys(PHRASES) as Phrase[]).find((key) => Object.values(PHRASES[key]).includes(input));
  if (phrase === "fail") return { fail: true };

  const script = !plugins.includes("anify-gm") ? chat(input, plugins)
    : input.startsWith("$anify-adventure-") ? media(runId, input.startsWith("$anify-adventure-video") ? "video" : "image")
      : adventure(runId, input, phrase, immersive !== null);
  // The script is a pure function of the results, so every request simply plays it again up to the current step.
  let step = script.next();
  for (const result of results) step = script.next(parseToolResult(result));
  return phrase === "slow" && results.length === 0 ? { ...step.value, waitMs: SLOW_MS } : step.value;
}

function* chat(input: string, plugins: string[]): Script {
  const zh = /\p{Script=Han}/u.test(input);
  const { operation_id } = yield* call("anify_begin_operation");
  const wanted = /^(?:请?记住|(?:please )?remember(?: that)?\b)[\s:：,，]*(.+)$/isu.exec(input)?.[1]?.slice(0, 200);
  const replies: string[] = [];
  for (const plugin of plugins) {
    // The plugin of a character is named after it.
    const character = plugin.replace(/^anify-(.)/u, (_, first: string) => first.toUpperCase());
    const { memories } = yield* call("anify_memory_search", { character, query: input.slice(0, 200) });
    if (wanted) yield* call("anify_memory_remember", { operation_id, character, memory: wanted });
    // Square brackets would show as an action.
    const known = memories[0]?.memory.replace(/[[\]]/gu, "").slice(0, 80);
    const reply = zh
      ? `[点头] ${LABEL.zh}${wanted ? "这件事我记住了。" : "你的话我收到了。"}${known ? `我还记得：${known}` : ""}`
      : `[nods] ${LABEL.en}${wanted ? "I will remember that." : "I got your message."}${known ? ` I also remember: ${known}` : ""}`;
    replies.push(plugins.length > 1 ? `${character}:\n${reply}` : reply);
  }
  return { text: replies.join("\n\n") };
}

function* media(runId: string, kind: "image" | "video"): Script {
  const { save } = yield* call("anify_save_get");
  const { adventure, language } = save.game;
  if (adventure?.phase !== "active") return say(language, "没有进行中的冒险，生成不了回忆。", "There is no running adventure to make a memory of.");
  const video = kind === "video";
  const task = yield* call(`anify_generate_adventure_${kind}`, {
    adventure_session_id: adventure.sessionId,
    summary: language === "zh" ? `调试${video ? "视频" : "画册"}回忆` : `Debug ${video ? "video" : "album"} memory`,
    prompt: `Debug ${kind} ${runId}`,
  });
  return say(language, `${video ? "视频" : "画册"}回忆已提交。`, `The ${video ? "video" : "album"} memory is submitted.`, marker("ADVENTURE_MEDIA", task));
}

function* adventure(runId: string, input: string, phrase: Phrase | undefined, immersive: boolean): Script {
  const { operation_id, initialized, save } = yield* call("anify_begin_operation");
  if (!initialized) return { text: `${LABEL.zh}还没有存档。\n${LABEL.en}There is no save yet.` };
  const { game } = save;
  const { language } = game;

  const item = /^(?:使用道具：|Use item: )(\{.*\})$/su.exec(input);
  if (item) {
    const { itemId } = JSON.parse(item[1]!) as { itemId: string };
    const back = itemId === "return-scroll";
    const used = yield* attempt("anify_game_action", { operation_id, command: back ? "adventure.return" : `inventory.use ${itemId}` });
    if (used.error) return say(language, "这件道具现在用不了。", "This item cannot be used now.", ...choicesOf(game.adventure));
    if (back) return say(language, "回程卷轴带你回到了城镇。", "The Return Scroll brings you back to town.", marker("ADVENTURE_END", { outcome: "retreat", flagsSet: [] }));
    return say(language, "道具已使用。", "The item is used.", ...choicesOf(game.adventure));
  }

  if (!game.adventure) {
    const started = yield* attempt("anify_start_adventure", { operation_id, session_intent: "new", area_id: game.currentAreaId });
    if (started.error) return say(language, "这里不能开始冒险，请先进入一个冒险区域。", "No adventure can start here. Enter an adventure area first.");
    // The result holds only what the start changed.
    const { adventure } = started.save.game;
    if (adventure!.phase === "opening") return yield* opening(operation_id, language);
    return present({ ...save, turn_log: started.save.turn_log }, adventure!);
  }
  if (!game.adventure.gmThreadId) yield* call("anify_start_adventure", { operation_id, session_intent: "resume" });
  if (game.adventure.phase === "opening") return yield* opening(operation_id, language);
  if (game.resumeCheckpoint.stateNode.startsWith("battle")) {
    const enemy = game.battleState?.enemies?.[0];
    return say(language, "战斗还没有结束。", "The battle is not over yet.", ...(enemy ? [marker("BATTLE", { enemyId: enemy.id })] : []));
  }
  if (input === "@anify-GM") return present(save, game.adventure);
  return yield* playerTurn(runId, game, game.adventure, phrase, immersive);
}

function* opening(operation_id: string, language: Language): Script {
  const narrative = LABEL[language] + (language === "zh" ? "新的冒险开始了。" : "A new adventure begins.");
  const choices = nextChoices(0, language);
  yield* call("anify_apply_gm_resolution", { operation_id, resolution: { type: "adventure", narrative, choices } });
  return { text: [narrative, marker("CHOICES", choices)].join("\n\n") };
}

function* playerTurn(runId: string, game: Save["game"], adventure: Adventure, phrase: Phrase | undefined, immersive: boolean): Script {
  const { language } = game;
  const zh = language === "zh";
  // Engine reads the English action to tell a fight, so the player's own words stay out of it.
  const check = yield* call("roll_check", {
    adventure_session_id: adventure.sessionId,
    revision: game.resumeCheckpoint.revision,
    action: zh ? "调试：继续" : "Debug: go on",
    ability: zh ? "感知（察觉）" : "Wisdom (Perception)",
    dc: 12,
    stakes: zh ? "没有代价。" : "None.",
  });
  // A check left by an interrupted run is recovered with its own operation.
  const { operation_id } = check;
  const step = check.prologueStep;
  const card = marker("SYSTEM_MESSAGE", {
    tier: TIERS[check.outcome] ?? "failure",
    title: check.ability,
    description: zh ? `${check.total} 对 DC ${check.dc} — ${OUTCOMES[check.outcome]}。`
      : `${check.total} vs DC ${check.dc} — ${check.outcome.replace("_", " ")}.`,
  });
  // A recovered check may be a fight, which Engine then insists on.
  let effect: Effect = step ? prologue(step)
    : check.actionKind === "combat" || phrase === "battle" ? yield* battle(game)
      : phrase === "campaign" ? yield* campaign(game)
        : phrase === "end" ? yield* end(game, adventure) : ordinary(phrase, runId, game);

  if (step ? step.effects.picture : immersive) {
    yield {
      text: card,
      call: { name: "anify_generate_adventure_image", arguments: {
        adventure_session_id: adventure.sessionId, operation_id, summary: effect.story.slice(0, 200), prompt: `Debug illustration ${operation_id}`,
      } },
    };
  }

  const narrative = LABEL[language] + effect.story;
  const choices = effect.ends ? [] : step
    ? zh ? ["小心地继续", "大胆地继续", "和同伴商量"] : ["Go on carefully", "Go on boldly", "Ask the others"]
    : nextChoices(adventure.turnCount, language);
  const commit = () => ({ operation_id, resolution: { type: "adventure", narrative, choices, ...effect.commit } });
  const { error } = yield* attempt("anify_apply_gm_resolution", commit());
  // An enemy too strong for the player comes back with the ones that are not.
  const weaker = error && /instead: "([^"]+)"/u.exec(error)?.[1];
  if (weaker) {
    effect = fight(weaker, language);
    yield* call("anify_apply_gm_resolution", commit());
  } else if (error) throw new Error(`anify_apply_gm_resolution: ${error}`);
  return { text: [card, narrative, ...(effect.markers ?? []), ...(effect.ends ? [] : [marker("CHOICES", choices)])].join("\n\n") };
}

function* battle({ worldId, currentAreaId, language }: Save["game"]): Generator<DebugReply, Effect, ToolResult> {
  const { active_area, enemies = [] } = yield* call("anify_get_context", { world_id: worldId, area_id: currentAreaId, language });
  const enemyId = active_area?.encounterEnemyIds[0] ?? enemies[0]?.id;
  if (!enemyId) return { story: language === "zh" ? "这个世界没有敌人，打不了。" : "This world has no enemy to fight." };
  return fight(enemyId, language);
}

/** Shows everything the GM can read about the campaign, because a check needs to see that it arrived. */
function* campaign({ worldId, currentAreaId, language }: Save["game"]): Generator<DebugReply, Effect, ToolResult> {
  const { campaigns: [open] } = yield* call("anify_get_context", { world_id: worldId, area_id: currentAreaId, language });
  if (!open) return { story: language === "zh" ? "现在没有能接的战役。" : "No campaign is open now." };
  const { campaign: { title, worldview, presetStory, presetCharacters, tasks } } = yield* call("anify_get_context", { world_id: worldId, language, campaign_id: open.id });
  return { story: [
    title, worldview, presetStory,
    ...presetCharacters.map(({ name, summary }) => `${name}: ${summary}`),
    ...tasks.map((task) => [task.title, task.objective, task.gmGuidance].filter(Boolean).join("\n")),
  ].join("\n\n") };
}

/** Also completes the debug quests, and the quests of the world that wait here for a flag of the GM. */
function* end({ worldId, currentAreaId, language, dynamicQuests }: Save["game"], { returnTownAreaId }: Adventure): Generator<DebugReply, Effect, ToolResult> {
  const { active_quests = [] } = yield* call("anify_get_context", { world_id: worldId, area_id: currentAreaId, language });
  const flagsSet = [...new Set([
    ...(dynamicQuests?.quests ?? []).filter(({ id }) => id.startsWith("debug-")).map(({ id }) => `${id}-done`),
    ...active_quests.filter(({ locationAreaId }) => locationAreaId === null || locationAreaId === currentAreaId)
      .flatMap(({ missing }) => missing.flatMap(({ completionFlagKey }) => completionFlagKey ?? [])),
  ])];
  return {
    story: language === "zh" ? "冒险到此结束。" : "The adventure ends here.",
    commit: { adventureEnd: { reason: "completed", flagsSet, ...(returnTownAreaId ? { destinationAreaId: returnTownAreaId } : {}) } },
    markers: [marker("ADVENTURE_END", { outcome: "success", flagsSet })],
    ends: true,
  };
}

function fight(enemyId: string, language: Language): Effect {
  return {
    story: language === "zh" ? "敌人出现，战斗开始。" : "An enemy appears and the battle begins.",
    commit: { battle: { enemyId } },
    markers: [marker("BATTLE", { enemyId })],
    ends: true,
  };
}

function ordinary(phrase: Phrase | undefined, runId: string, { language }: Save["game"]): Effect {
  const zh = language === "zh";
  if (phrase === "item") {
    return give("debug-lantern", zh ? "给你一盏调试提灯。" : "Here is a debug lantern.",
      zh ? "调试提灯" : "Debug Lantern", zh ? "调试模式发的道具。" : "An item from debug mode.");
  }
  if (phrase === "gold") return { story: zh ? "给你 50 金币。" : "Here are 50 gold.", commit: { gold: 50 } };
  if (phrase === "quest") {
    const id = `debug-${runId}`;
    return {
      story: zh ? "给你一个任务，请在任务面板接受。冒险结束时它会完成。" : "Here is a quest. Accept it in the task panel. It completes when the adventure ends.",
      commit: { questOffers: [{
        id, name: zh ? "调试任务" : "Debug Quest", description: zh ? "结束这次冒险。" : "End this adventure.", category: "side",
        objectives: [{ id: "finish", description: zh ? "结束这次冒险" : "End this adventure" }],
        rewards: [{ type: "gold", amount: 10 }],
        completionConditions: [{ type: "flag_set", target: `${id}-done` }],
      }] },
    };
  }
  return { story: zh ? "你继续向前走。" : "You go on." };
}

/** Tells the step in the words of the world. Engine adds its effects, so the commit names none. */
function prologue({ story, hint, effects: { items = [], flags = [], battle, end } }: NonNullable<ToolResult["prologueStep"]>): Effect {
  return {
    story: [story, hint].filter(Boolean).join("\n\n"),
    markers: [
      ...items.map(({ itemId, quantity }) => marker("ITEM_GIVE", { itemId, quantity })),
      ...(battle ? [marker("BATTLE", battle)] : []),
      ...(end ? [marker("ADVENTURE_END", { outcome: "success", flagsSet: flags })] : []),
    ],
    ...(battle || end ? { ends: true } : {}),
  };
}

function give(itemId: string, story: string, name: string, description: string): Effect {
  return { story, commit: { items: [{ itemId, quantity: 1, name, description }] }, markers: [marker("ITEM_GIVE", { itemId, quantity: 1 })] };
}

/** Shows the committed scene again without advancing the game. */
function present(save: Save, adventure: Adventure): DebugReply {
  // A long save reaches the model shortened, without its turn log.
  const narration = save.turn_log?.at(-1)?.narration;
  return say(save.game.language, `当前的场景。${narration ? `\n\n${narration}` : ""}`, `The current scene.${narration ? `\n\n${narration}` : ""}`, ...choicesOf(adventure));
}

function nextChoices(turnCount: number, language: Language): string[] {
  return CHOICE_ROUNDS[turnCount % CHOICE_ROUNDS.length]!.map((phrase) => PHRASES[phrase][language]);
}

function choicesOf(adventure: Adventure | null): string[] {
  return adventure?.choices.length === 3 ? [marker("CHOICES", adventure.choices)] : [];
}

function say(language: Language, zh: string, en: string, ...markers: string[]): DebugReply {
  return { text: [LABEL[language] + (language === "zh" ? zh : en), ...markers].join("\n\n") };
}

function marker(type: string, payload: object): string {
  return `[${type}: ${JSON.stringify(payload)}]`;
}

function* attempt(name: string, args: object = {}): Generator<DebugReply, ToolResult, ToolResult> {
  return yield { call: { name, arguments: args } };
}

function* call(name: string, args: object = {}): Generator<DebugReply, ToolResult, ToolResult> {
  const result = yield* attempt(name, args);
  if (result.error) throw new Error(`${name}: ${result.error}`);
  return result;
}

/** Codex puts a header before a tool result, cuts the middle out of a long one and turns a refused call into text. */
function parseToolResult(output: string): ToolResult {
  const json = output.slice(output.indexOf("Output:\n") + "Output:\n".length);
  const cut = json.search(/…\d+ \w+ truncated…/u);
  const value = JSON.parse(cut < 0 ? json : closeJson(json.slice(json.indexOf("{"), cut))) as unknown;
  if (Array.isArray(value)) return { error: (value[0] as { text: string }).text } as ToolResult;
  const { error, ...fields } = value as { error?: { message?: string } | string | null } & Omit<ToolResult, "error">;
  // A media task carries its own null error, which its marker repeats.
  return (error && typeof error === "object" ? { ...fields, error: error.message ?? "refused" } : value) as ToolResult;
}

/** Ends cut JSON after its last complete value, so that the fields before the cut stay readable. */
function closeJson(json: string): string {
  const open: string[] = [];
  let complete = "";
  let quoted = false;
  for (let index = 0; index < json.length; index += 1) {
    const char = json[index]!;
    if (quoted) {
      if (char === "\\") index += 1;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{" || char === "[") open.push(char === "{" ? "}" : "]");
    else if (char === "}" || char === "]") open.pop();
    else if (char === ",") complete = json.slice(0, index) + [...open].reverse().join("");
  }
  return complete;
}
