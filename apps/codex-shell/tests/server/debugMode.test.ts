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

// The pauses between the pieces of a fixed reply are for people who watch it.
vi.mock("node:timers/promises", async (original) => ({ ...await original<object>(), setTimeout: async () => {} }));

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
    const world = companionWorld("anthromyth", { campaignZero: true });
    world.enemies = [{
      id: "corrupted-forest-wolf", name: "Wolf", description: "A weak wolf.", level: 1, health: 1, abilities: [], drops: [], experience: 1, gold: 1,
      attributes: { perception: 1, agility: 1, strength: 1, intelligence: 1, charisma: 1 },
    }];
    const [key, value] = publishedWorld(world);
    engine = await startLocalEngine({ worlds: [{ key, value }] });
    home = await createCodexHome("anify-debug-mode-");
    vi.stubEnv("HOME", home);
    const config = serverConfigFromEnv({
      ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal", ANIFY_CODEX_HOME: home,
      ANIFY_ENGINE_MCP_URL: new URL("/mcp", engine.url).href,
      ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "MODEL_GATEWAY_URL_VALUE", ANIFY_CODEX_SHELL_MODEL: "MODEL_NAME_VALUE",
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
  const send = async (account: Account, threadId: string, input: string, plugins = ["anify-gm"]) => {
    const { archive, ...thread } = threads.get(threadId) ?? { codexThreadId: null, sessionSnapshot: null };
    if (archive) await snapshots.restoreSession(Readable.from([archive]), thread.sessionSnapshot);
    const uid = engine.uids[account];
    const pluginContext = createPluginContext(plugins);
    const seen = { text: "", commentary: [] as string[], updates: 0, error: undefined as string | undefined };
    for await (const event of runner.run({
      uid, anifyAuth: { uid, firebaseIdToken: engine.tokens[account] }, runId: `run-${runs += 1}`, codexThreadId: thread.codexThreadId,
      input, nsfwEnabled: false, debug: true, runTimeoutMs: 60_000, pluginContext,
      thread: { uid, id: threadId, kind: threadId.startsWith("gm:") ? "gm" : "character", pluginKey: pluginContext.key, ...thread, createdAt: "", updatedAt: "" },
    })) {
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
    expect(first.text).toMatch(/^\[SYSTEM_MESSAGE: .*调试回复：.*「圣谕之疑」.*\[CHOICES: /su);
    expect(first.updates).toBeGreaterThan(3);
    expect((await engine.save("C")).game.pendingQuestOffers).toMatchObject([{ id: "campaign-zero-oracle-doubt" }]);
    expect((await send("C", gm, "attack the guard")).text).toContain('[ITEM_GIVE: {"itemId":"original-oracle-decree-copy","quantity":1}]');
    for (let step = 3; step <= 6; step += 1) {
      const reply = await send("C", gm, "小心地继续");
      expect(reply.error).toBeUndefined();
      expect(reply.commentary).toHaveLength(step === 3 ? 0 : 1);
    }
    await send("C", gm, "走近");
    const session = (await engine.save("C")).game.adventure.sessionId;
    expect((await send("C", `gm:media:${session}:video`, "$anify-adventure-video")).text).toMatch(/\[ADVENTURE_MEDIA: \{.*"kind":"video","status":"running".*\}\]$/su);
    await send("C", gm, "看她");
    expect((await send("C", `gm:media:${session}:image`, "$anify-adventure-image")).text).toMatch(/\[ADVENTURE_MEDIA: \{.*"kind":"image","status":"running".*\}\]$/su);
    expect((await send("C", gm, "继续")).text).toMatch(/\[BATTLE: \{"enemyId":"corrupted-forest-wolf"\}\]$/u);
    expect((await send("C", gm, "@anify-GM")).text).toMatch(/\[BATTLE: \{"enemyId":"corrupted-forest-wolf"\}\]$/u);
    await win("C");
    expect((await send("C", gm, "战斗结束")).text).toMatch(/\[ADVENTURE_END: \{"outcome":"success",.*\}\]$/u);
    const finished = (await engine.save("C")).game;
    expect(finished).toMatchObject({ adventure: null, currentAreaId: "town", flags: { "campaign-zero-falling-star": true } });

    // The same account walks on into an ordinary adventure.
    await act("C", "explore.enter wilds");
    const trpg = "gm:ordinary";
    expect((await send("C", trpg, "@anify-GM")).text).toMatch(/\[CHOICES: \["给我道具","给我金币","给我任务"\]\]$/u);
    const gold = finished.player.gold;
    expect((await send("C", trpg, "给我道具")).text).toContain('[ITEM_GIVE: {"itemId":"debug-lantern","quantity":1}]');
    expect((await send("C", trpg, " 给我金币 ")).text).toMatch(/50 金币.*\[CHOICES: /su);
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
});
