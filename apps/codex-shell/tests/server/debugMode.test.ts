import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { buffer } from "node:stream/consumers";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { serverConfigFromEnv } from "../../src/server/config.js";
import { CodexRunner } from "../../src/server/codexRunner.js";
import { SessionSnapshotService } from "../../src/server/sessionSnapshots.js";
import { createPluginContext } from "../../src/shared/pluginContext.js";
import { createCodexHome } from "../helpers/codexHome.js";

// The pauses between the pieces of a fixed reply are for people who watch it. The wait of a slow one gives time to stop it.
vi.mock("node:timers/promises", async (original) => {
  const real = await original<typeof import("node:timers/promises")>();
  return { ...real, setTimeout: async (ms: number, ...rest: []) => { if (ms > 1000) await real.setTimeout(ms, ...rest); } };
});
/** The model of a run that is to be stopped is slow once it has this many tool results. */
const slow = vi.hoisted(() => ({ after: null as number | null, stop: () => {}, results: [] as string[] }));
vi.mock("../../src/server/debugScript.js", async (original) => {
  const { debugReply } = await original<typeof import("../../src/server/debugScript.js")>();
  return { debugReply: ((turn, results) => {
    const reply = debugReply(turn, results);
    slow.results = results;
    if (results.length !== slow.after) return reply;
    slow.after = null;
    slow.stop();
    return { ...reply, waitMs: 20_000 };
  }) satisfies typeof debugReply };
});

const ENGINE = new URL("../../../engine/tests/helpers", import.meta.url).pathname;
const PLUGINS = ["anify-gm", "anify-lynn", "anify-lyra", "anify-thera"];
type Account = "A" | "C";

// The template model, the real Codex and the Engine of this repository. It needs the packages of apps/engine.
describe.skipIf(!existsSync("../engine/node_modules"))("a debug run without a configured model", () => {
  let engine: any;
  let home: string;
  let runner: CodexRunner;
  let snapshots: SessionSnapshotService;
  const requested = new Set<string>();
  const threads = new Map<string, any>();
  let runs = 0;

  beforeAll(async () => {
    const [{ startLocalEngine }, { companionWorld, publishedWorld }] = await Promise.all([
      import(`${ENGINE}/local-engine.ts`), import(`${ENGINE}/companion-worlds.ts`)]);
    const world = companionWorld("anthromyth", { prologue: true });
    world.enemies = [{
      id: "corrupted-forest-wolf", name: "Wolf", description: "A weak wolf.", level: 1, health: 1, abilities: [], drops: [], experience: 1, gold: 1,
      attributes: { perception: 1, agility: 1, strength: 1, intelligence: 1, charisma: 1 },
    }];
    const quest = {
      id: "cut-page", name: "Cut Page", description: "", category: "main", objectives: [], rewards: [],
      completionConditions: [{ type: "flag_set", target: "seen" }],
    };
    // Before the door, the film, the picture and the end of the synthetic prologue, and a battle in front of that end.
    world.world.prologue.steps.unshift(
      { story: "A page is cut.", hint: "(Tip: accept the task.)", effects: { quest } },
      { story: "A copy turns up.", effects: { items: [{ itemId: "dry-copy", quantity: 1, name: "Dry Copy", description: "" }], gold: 30, flags: ["seen"] } },
    );
    world.world.prologue.steps.splice(-1, 0, { story: "A wolf.", effects: { battle: { enemyId: "corrupted-forest-wolf" } } });
    // A new quest of the world begins by itself and ends with a flag that only the context names.
    world.quests = [{
      id: "ask-lynn", name: "Ask Lynn", description: "", category: "side", level: 1, location: "wilds", rewards: [],
      objectives: [{ id: "ask", description: "Ask Lynn", type: "talk", target: "lynn_tale", count: 1 }],
    }];
    world.campaigns = [{
      id: "lamp", title: "The Lamp", summary: "", worldview: "Fog fears light.", presetStory: "The oil is lost.", presetCharacters: [],
      tasks: [{ id: "oil", title: "The Oil", objective: "Find the oil.", locationAreaId: "wilds", completionFlagKey: "oil-found", gmGuidance: "A crab guards it." }],
    }];
    const [key, value] = publishedWorld(world);
    engine = await startLocalEngine({ worlds: [{ key, value }] });
    home = await createCodexHome("anify-debug-mode-");
    vi.stubEnv("HOME", home);
    const config = serverConfigFromEnv({
      ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal", ANIFY_CODEX_HOME: home,
      ANIFY_ENGINE_MCP_URL: new URL("/mcp", engine.url).href,
      ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "${MODEL_GATEWAY_URL}", ANIFY_CODEX_SHELL_MODEL: "${MODEL_NAME}",
    });
    runner = new CodexRunner({ config });
    snapshots = new SessionSnapshotService(home, config.snapshotMaxBytes);
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", (input: string | URL, init?: RequestInit) => {
      requested.add(new URL(input).origin);
      return realFetch(input, init);
    });
  }, 60_000);

  afterAll(async () => {
    // Neither the Shell nor Engine asked for anything outside this machine, and nothing was rendered.
    expect([...requested]).toEqual([engine.url.origin]);
    expect(engine.refused).toEqual([]);
    expect(engine.renders).toEqual([]);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await engine.dispose();
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  });

  /** One run in a conversation that Codex resumes from its snapshot, as the Shell does it. */
  const send = async (account: Account, threadId: string, input: string, plugins = ["anify-gm"], signal?: AbortSignal) => {
    const { archive, ...thread } = threads.get(threadId) ?? { codexThreadId: null, sessionSnapshot: null };
    if (archive) await snapshots.restoreSession(Readable.from([archive]), thread.sessionSnapshot);
    const uid = engine.uids[account];
    const pluginContext = createPluginContext(plugins);
    const seen = { text: "", commentary: [] as string[], updates: 0, error: undefined as string | undefined };
    for await (const event of runner.run({
      uid, anifyAuth: { uid, firebaseIdToken: engine.tokens[account] }, runId: `run-${runs += 1}`, codexThreadId: thread.codexThreadId,
      input, nsfwEnabled: false, debug: true, runTimeoutMs: 60_000, pluginContext,
      thread: { uid, id: threadId, kind: threadId.startsWith("gm:") ? "gm" : "character", pluginKey: pluginContext.key, ...thread, createdAt: "", updatedAt: "" },
    }, signal)) {
      if (event.type === "thread.started") thread.codexThreadId = event.thread_id;
      if (event.type === "turn.failed") seen.error = event.error.message;
      if (event.type === "item.updated") seen.updates += 1;
      if (event.type === "item.completed" && event.item.type === "agent_message") {
        if ((event.item as { phase?: string }).phase === "commentary") seen.commentary.push(event.item.text);
        else seen.text = event.item.text;
      }
    }
    if (seen.error) return seen;
    const { stream, descriptor } = await snapshots.exportSession(thread.codexThreadId);
    threads.set(threadId, { codexThreadId: thread.codexThreadId, sessionSnapshot: descriptor, archive: await buffer(stream) });
    return seen;
  };
  /** Stops a run whose model is slow after this many tool results. The Shell takes the next run at once, while this one still ends. */
  const stopped: Promise<unknown>[] = [];
  const stop = async (account: Account, threadId: string, input: string, after: number) => {
    const controller = new AbortController();
    await new Promise<void>((resolve) => {
      Object.assign(slow, { after, stop: () => { controller.abort(); resolve(); } });
      stopped.push(send(account, threadId, input, ["anify-gm"], controller.signal).then(() => "finished", (error: Error) => error.message));
    });
    return slow.results.map((result) => JSON.parse(result.slice(result.indexOf("{"))));
  };
  const create = async (account: Account, language: string) => {
    const response = await engine.request(account, "POST", "/api/v1/player/save", { name: "Tester", worldId: "anthromyth", language });
    expect(response.status, (await response.clone().text()).slice(0, 200)).toBe(200);
  };
  const act = async (account: Account, command: string) => {
    const { active } = await (await engine.request(account, "GET", "/api/v1/player/companions")).json();
    const response = await engine.request(account, "POST", "/api/v1/player/action", { command, active });
    expect(response.status, (await response.clone().text()).slice(0, 200)).toBe(200);
  };
  const win = async (account: Account) => {
    for (let round = 0; round < 40 && (await engine.save(account)).game.battleState; round += 1) await act(account, "battle.attack");
    expect((await engine.save(account)).game.battleState).toBeNull();
  };

  it("plays the prologue to its end and then an ordinary adventure", async () => {
    await create("C", "zh");
    expect((await engine.request("C", "POST", "/api/v1/player/prologue", { active: null })).status).toBe(200);
    const gm = "gm:prologue";
    const opening = await send("C", gm, "@anify-GM");
    expect(opening.text).toMatch(/^调试回复：.*The pre-authored opening.*\[CHOICES: \["Look","Listen","Wait"\]\]$/su);

    // A failure ends the run like a real one, keeps the save and leaves the conversation usable.
    const before = await engine.save("C");
    expect((await send("C", gm, "模拟失败")).error).toContain("503");
    expect(await engine.save("C")).toEqual(before);

    const first = await send("C", gm, "随便说点什么");
    expect(first.text).toMatch(/^\[SYSTEM_MESSAGE: .*调试回复：A page is cut\.\n\n\(Tip: accept the task\.\)\n\n\[CHOICES: /su);
    expect(first.updates).toBeGreaterThan(3);
    expect((await engine.save("C")).game.pendingQuestOffers).toMatchObject([{ id: "cut-page" }]);
    expect((await send("C", gm, "attack the guard")).text).toContain('[ITEM_GIVE: {"itemId":"dry-copy","quantity":1}]');
    for (const pictures of [1, 0]) {
      const reply = await send("C", gm, "小心地继续");
      expect(reply.error).toBeUndefined();
      expect(reply.commentary).toHaveLength(pictures);
    }
    const session = (await engine.save("C")).game.adventure.sessionId;
    expect((await send("C", `gm:media:${session}:video`, "$anify-adventure-video")).text).toMatch(/\[ADVENTURE_MEDIA: \{.*"kind":"video","status":"running".*\}\]$/su);
    await send("C", gm, "看她");
    expect((await send("C", `gm:media:${session}:image`, "$anify-adventure-image")).text).toMatch(/\[ADVENTURE_MEDIA: \{.*"kind":"image","status":"running".*\}\]$/su);
    expect((await send("C", gm, "继续")).text).toMatch(/\[BATTLE: \{"enemyId":"corrupted-forest-wolf"\}\]$/u);
    expect((await send("C", gm, "@anify-GM")).text).toMatch(/\[BATTLE: \{"enemyId":"corrupted-forest-wolf"\}\]$/u);
    await win("C");
    expect((await send("C", gm, "战斗结束")).text).toMatch(/\[ADVENTURE_END: \{"outcome":"success",.*\}\]$/u);
    const finished = (await engine.save("C")).game;
    expect(finished).toMatchObject({ adventure: null, currentAreaId: "town", flags: { seen: true } });

    // The same account walks on into an ordinary adventure.
    await act("C", "explore.enter wilds");
    const trpg = "gm:ordinary";
    expect((await send("C", trpg, "@anify-GM")).text).toMatch(/\[CHOICES: \["给我道具","战斗","模拟慢回复"\]\]$/u);
    const gold = finished.player.gold;
    expect((await send("C", trpg, "给我道具")).text).toContain('[ITEM_GIVE: {"itemId":"debug-lantern","quantity":1}]');
    expect((await send("C", trpg, " 给我金币 ")).text).toMatch(/50 金币.*\[CHOICES: /su);
    // What only the author and the GM know went from the published world through Engine and Codex to the model.
    expect((await send("C", trpg, "读战役")).text).toMatch(/The Lamp\n\nFog fears light\.\n\nThe oil is lost\.\n\nThe Oil\nFind the oil\.\nA crab guards it\./u);
    await send("C", trpg, "给我任务");
    const [offer] = (await engine.save("C")).game.pendingQuestOffers.filter(({ id }: { id: string }) => id.startsWith("debug-"));
    await act("C", `quest.offer-accept ${offer.id}`);
    const painted = await send("C", trpg, '[ANIFY_IMMERSIVE_TURN: {"action":"往前走"}]');
    expect(painted.commentary[0]).toMatch(/^\[SYSTEM_MESSAGE: /u);
    const ordinary = (await engine.save("C")).game.adventure.sessionId;
    expect((await send("C", `gm:media:${ordinary}:video`, "$anify-adventure-video")).text).toContain("ADVENTURE_MEDIA");
    expect((await send("C", trpg, '使用道具：{"itemId":"potion","name":"Potion"}')).error).toBeUndefined();
    expect((await send("C", trpg, "战斗")).text).toMatch(/\[BATTLE: /u);
    await win("C");
    expect((await send("C", trpg, "继续")).text).toMatch(/\[CHOICES: /u);
    expect((await send("C", trpg, "结束冒险")).text).toMatch(/\[ADVENTURE_END: /u);
    const end = (await engine.save("C")).game;
    expect(end).toMatchObject({ adventure: null, currentAreaId: "town", battleState: null });
    expect(end.player.gold).toBeGreaterThanOrEqual(gold + 60);
    expect(end.dynamicQuests.completedQuestIds).toContain(offer.id);
    expect(finished.quests.activeQuests).toEqual(["ask-lynn"]);
    expect(end.quests).toMatchObject({ activeQuests: [], completedQuests: ["ask-lynn"] });
    expect(end.inventory).toContainEqual(expect.objectContaining({ itemId: "debug-lantern", quantity: 1 }));
    const { tasks } = await (await engine.request("C", "GET", `/api/v1/adventure-media?adventure_session_id=${ordinary}`)).json();
    expect(tasks).toHaveLength(2);
  }, 120_000);

  it("remembers in private and answers for each character of a group", async () => {
    await create("A", "en");
    expect((await send("A", "character:anify-lynn", "remember that I like tea", ["anify-lynn"])).text).toMatch(/^\[nods\] Debug reply: I will remember/u);
    expect((await send("A", "character:anify-lynn", "what do I like: tea?", ["anify-lynn"])).text).toContain("I like tea");
    expect((await send("A", "character:anify-lynn+anify-lyra", "你好", ["anify-lynn", "anify-lyra"])).text).toMatch(/^Lynn:\n\[点头\] 调试回复：.*\n\nLyra:\n\[点头\] 调试回复：/su);
  }, 60_000);

  it("leaves a whole save wherever the player stops a turn, and goes on at once", async () => {
    // The account of the first test is past the prologue, whose steps leave no choice of what happens.
    await act("C", "explore.enter wilds");
    const gm = "gm:stopped";
    await send("C", gm, "@anify-GM");
    const game = async () => (await engine.save("C")).game;
    const before = await game();

    // Before the dice: nothing happened.
    await stop("C", gm, "Simulate a slow reply", 0);
    expect(await game()).toEqual(before);

    // After the dice: nothing happened yet, and the next turn takes the same dice instead of new ones.
    const roll = (await stop("C", gm, "Give me gold", 2))[1];
    expect(roll.total).toBeGreaterThan(0);
    expect((await game()).adventure).toEqual(before.adventure);
    const next = await send("C", gm, "Give me an item");
    expect(JSON.parse(slow.results[1]!.slice(slow.results[1]!.indexOf("{")))).toMatchObject({ operation_id: roll.operation_id, total: roll.total });
    expect(next.text).toContain(`${roll.total} 对 DC ${roll.dc}`);
    const after = await game();
    expect(after.adventure.turnCount).toBe(before.adventure.turnCount + 1);
    expect(after.player.gold).toBe(before.player.gold);

    // After the save: the whole turn counts, although its story was never told.
    await stop("C", gm, "Give me gold", 3);
    const paid = await game();
    expect(paid.adventure.turnCount).toBe(after.adventure.turnCount + 1);
    expect(paid.player.gold).toBeGreaterThan(after.player.gold);
    expect(paid.adventure.choices).toHaveLength(3);

    // A fight that has begun is played to its end, and the adventure goes on behind it.
    await stop("C", gm, "Battle", 4);
    expect(await game()).toMatchObject({ battleState: { turn: 1 }, resumeCheckpoint: { stateNode: expect.stringMatching(/^battle/u) } });
    await win("C");
    expect((await send("C", gm, "Go on")).text).toMatch(/\[CHOICES: /u);
    expect((await game()).adventure.turnCount).toBe(paid.adventure.turnCount + 2);
    expect(new Set(await Promise.all(stopped))).toEqual(new Set(["RUN_CANCELLED"]));
  }, 120_000);
});
