// The fixed replies of a debug run. They replace only the model: Codex, Engine and the save work as usual,
// so every id, revision and die result comes from a tool result.

export type DebugTurn = { runId: string; input: string; plugins: string[] };
export type DebugReply = { text?: string; call?: { name: string; arguments: object }; waitMs?: number; fail?: true };

type Language = "zh" | "en";
type Phrase = "item" | "gold" | "quest" | "battle" | "end" | "fail" | "slow";
type Adventure = {
  sessionId: string;
  returnTownAreaId?: string | null;
  phase: string;
  campaignZero: boolean;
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
  memories: { memory: string }[];
  status: string;
  total: number;
  dc: number;
  ability: string;
  outcome: string;
  actionKind: string;
  campaignZeroStep?: { step: number };
};
type Script = Generator<DebugReply, DebugReply, ToolResult>;
/** What one turn adds to its commit and to the page. */
type Effect = { story: string; commit?: object; markers?: string[]; ends?: true };

/** @public The debug panel of apps/web sends them too. */
export const PHRASES: Record<Phrase, Record<Language, string>> = {
  item: { zh: "给我道具", en: "Give me an item" },
  gold: { zh: "给我金币", en: "Give me gold" },
  quest: { zh: "给我任务", en: "Give me a quest" },
  battle: { zh: "战斗", en: "Battle" },
  end: { zh: "结束冒险", en: "End the adventure" },
  fail: { zh: "模拟失败", en: "Simulate a failure" },
  slow: { zh: "模拟慢回复", en: "Simulate a slow reply" },
};
/** The choices of an ordinary adventure lead to every phrase within three turns, and to a battle in each. */
const CHOICE_ROUNDS: Phrase[][] = [["item", "battle", "slow"], ["gold", "battle", "fail"], ["quest", "battle", "end"]];
const SLOW_MS = 20_000;
const LABEL = { zh: "调试回复：", en: "Debug reply: " };
const CHARACTERS: Record<string, string> = { "anify-lynn": "Lynn", "anify-lyra": "Lyra", "anify-thera": "Thera" };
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
  for (const character of plugins.map((plugin) => CHARACTERS[plugin]).filter((name) => name !== undefined)) {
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
  const step = check.campaignZeroStep?.step;
  const card = marker("SYSTEM_MESSAGE", {
    tier: TIERS[check.outcome] ?? "failure",
    title: check.ability,
    description: zh ? `${check.total} 对 DC ${check.dc} — ${OUTCOMES[check.outcome]}。`
      : `${check.total} vs DC ${check.dc} — ${check.outcome.replace("_", " ")}.`,
  });
  // A recovered check may be a fight, which Engine then insists on. Campaign 0 fixes its fights from step 4 on.
  const mustFight = check.actionKind === "combat" && (step ?? 0) <= 3;
  const effect: Effect = mustFight || (!step && phrase === "battle") ? yield* battle(game)
    : step ? campaignStep(step, language) : ordinary(phrase, runId, game, adventure);

  if (step ? step >= 4 && step <= 6 : immersive) {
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
  const commit = (extra: object | undefined) => ({ operation_id, resolution: { type: "adventure", narrative, choices, ...extra } });
  if (step === 1 && !mustFight) {
    // Engine offers the quest of the prologue only once per save. A replay earns gold instead.
    const offered = yield* attempt("anify_apply_gm_resolution", commit(effect.commit));
    if (offered.error) yield* call("anify_apply_gm_resolution", commit({ gold: 30 }));
  } else {
    yield* call("anify_apply_gm_resolution", commit(effect.commit));
  }
  return { text: [card, narrative, ...(effect.markers ?? []), ...(effect.ends ? [] : [marker("CHOICES", choices)])].join("\n\n") };
}

function* battle({ worldId, currentAreaId, language }: Save["game"]): Generator<DebugReply, Effect, ToolResult> {
  const { active_area, enemies = [] } = yield* call("anify_get_context", { world_id: worldId, area_id: currentAreaId, language });
  const enemyId = active_area?.encounterEnemyIds[0] ?? enemies[0]?.id;
  if (!enemyId) return { story: language === "zh" ? "这个世界没有敌人，打不了。" : "This world has no enemy to fight." };
  return fight(enemyId, language);
}

function fight(enemyId: string, language: Language): Effect {
  return {
    story: language === "zh" ? "敌人出现，战斗开始。" : "An enemy appears and the battle begins.",
    commit: { battle: { enemyId } },
    markers: [marker("BATTLE", { enemyId })],
    ends: true,
  };
}

function ordinary(phrase: Phrase | undefined, runId: string, { dynamicQuests, language }: Save["game"], { returnTownAreaId }: Adventure): Effect {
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
  if (phrase === "end") {
    const flagsSet = (dynamicQuests?.quests ?? []).filter(({ id }) => id.startsWith("debug-")).map(({ id }) => `${id}-done`);
    return {
      story: zh ? "冒险到此结束。" : "The adventure ends here.",
      commit: { adventureEnd: { reason: "completed", flagsSet, ...(returnTownAreaId ? { destinationAreaId: returnTownAreaId } : {}) } },
      markers: [marker("ADVENTURE_END", { outcome: "success", flagsSet })],
      ends: true,
    };
  }
  return { story: zh ? "你继续向前走。" : "You go on." };
}

/** Each step delivers what Engine requires and ends with the hint of the published Campaign 0 prompt. */
function campaignStep(step: number, language: Language): Effect {
  const zh = language === "zh";
  switch (step) {
    case 1: return {
      story: zh ? "边境指令送出之前，援兵那一段被人删去了。莱拉来找你，加入了队伍。\n\n（提示：点击上方工具栏的任务图标，接受「圣谕之疑」。）"
        : "Someone cut the reinforcements clause from the border decree before it was sent on. Lyra comes looking for you and joins the party.\n\n(Tip: tap the Tasks icon in the top toolbar and accept \"Doubt in the Oracle\".)",
      commit: { questOffers: [{
        id: "campaign-zero-oracle-doubt", name: zh ? "圣谕之疑" : "Doubt in the Oracle", category: "main",
        description: zh ? "在真相被掩埋之前，查出是谁删改了边境指令。" : "Find out who cut the border decree before the truth is buried.",
        objectives: [{ id: "trace-the-decree", description: zh ? "追查是谁删改了边境指令" : "Trace who cut the border decree" }],
        rewards: [{ type: "exp", amount: 100 }, { type: "gold", amount: 100 }],
        completionConditions: [{ type: "flag_set", target: "campaign-zero-oracle-doubt-traced" }],
      }] },
    };
    case 2: return give("original-oracle-decree-copy", zh ? "你找到了指令的原始副本，援兵那一段还在上面。" : "You find a copy of the original decree, with the reinforcements clause still in it.",
      zh ? "原始圣谕指令副本" : "Original Oracle Decree Copy",
      zh ? "原始指令的抄本，保留着送往灵算阁的副本里没有的援兵那一段。" : "A transcript of the original decree, carrying the clause about the raiders' reinforcements that the copy sent to Arithane never contained.");
    case 3: return {
      story: zh ? "你收到 120 金币，和莱拉来到一扇封闭的大门前。\n\n（提示：点击左下角的「快捷功能」，选择「开启沉浸模式」。）"
        : "You receive 120 gold, and you and Lyra reach a sealed great door.\n\n(Tip: open Quick actions at the bottom left and choose \"Enable immersive mode\".)",
      commit: { gold: 120 },
    };
    case 4: return { story: zh ? "大门缠着锁链，挂着巨锁，爬满藤蔓和白百合。" : "Chains, a great lock, vines and white lilies cover the door.", commit: { showcase: "illustration" } };
    case 5: return { story: zh ? "大门缓缓打开，门后是一片星海，羽毛飘落。" : "The door slowly opens onto a sea of stars, feathers drifting down.", commit: { showcase: "illustration" } };
    case 6: return {
      story: zh ? "你们走进门内，星海远处有一个白光中的少女。\n\n（提示：点击左下角的 ✕ 关闭沉浸模式。）"
        : "You step through and see a girl in white light far off in the star sea.\n\n(Tip: tap ✕ at the bottom left to disable immersive mode.)",
      commit: { showcase: "illustration" },
    };
    case 7: return {
      story: zh ? "你穿过星海走到她面前。星光重现了指令被删去一段的经过，你认出那是大长老的印记。\n\n（提示：在「快捷功能」中选择「生成视频回忆」，留下这一刻。）"
        : "You cross the star sea and meet her. Its light replays the decree being cut, and you recognize the Grand Elder's seal.\n\n(Tip: choose \"Generate video memory\" in Quick actions to keep this moment.)",
      commit: { showcase: "video", flags: ["campaign-zero-oracle-doubt-traced"] },
    };
    case 8: return {
      story: zh ? "她转身看向你，说自己叫 Anify，加入了队伍。\n\n（提示：在「快捷功能」中选择「生成画册回忆」，留下她看向你的这一刻。）"
        : "She turns and looks at you. She says her name is Anify, and she joins the party.\n\n(Tip: choose \"Generate album memory\" in Quick actions to keep the moment she looks at you.)",
      commit: { showcase: "image" },
    };
    case 9: return {
      ...fight("corrupted-forest-wolf", language),
      story: zh ? "一头被腐化的野兽从星海边缘的黑暗中扑出，你、莱拉和自称 Anify 的少女一起迎战。"
        : "A corrupted beast claws out of the dark at the edge of the star sea. You, Lyra and the girl who calls herself Anify stand to fight it.",
    };
    default: {
      const flagsSet = ["campaign-zero-falling-star", "campaign-zero-oracle-doubt-traced"];
      return {
        story: zh ? "星海崩塌，你们三人化作坠星，落在观星殿的外围广场。你在档案室的书桌前惊醒，只记得那个自称 Anify 的少女。"
          : "The star sea gives way, and the three of you fall as a star onto the Stargazer Temple Plaza. You jolt awake at your desk in the archive and remember only the girl who called herself Anify.",
        commit: { adventureEnd: { reason: "completed", flagsSet } },
        markers: [marker("ADVENTURE_END", { outcome: "success", flagsSet })],
        ends: true,
      };
    }
  }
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
