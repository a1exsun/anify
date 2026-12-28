import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { answerStream, readModelAnswer } from "../../src/core/modelAnswer.js";
import { serverConfigFromEnv } from "../../src/server/config.js";
import { CodexRunner } from "../../src/server/codexRunner.js";
import { debugReply } from "../../src/server/debugScript.js";
import { startGatewayAdapter } from "../../src/server/gatewayAdapter.js";
import { PublishedPrompts } from "../../src/server/publishedPrompts.js";
import { SessionSnapshotService } from "../../src/server/sessionSnapshots.js";
import { modelGateway } from "../../src/shared/modelGateway.js";
import { createCodexHome } from "../helpers/codexHome.js";

const ENGINE = new URL("../../../engine/tests/helpers", import.meta.url).pathname;
const SETTINGS = { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example", ANIFY_CODEX_SHELL_MODEL: "gateway-model" };
const SUMMARY = "SUMMARY of the lamp";
const ADULT = "Text for adults only.";
/** The limit for the model of the player. Codex gets the same one from its settings here for the usual model, whose real one is above 240000. */
const LIMIT = 80_000;
type Chat = { messages: { role: string; content: string | null; tool_call_id?: string }[]; tools?: object[] };

// The real Codex shortens a long adventure, with fixed replies on both ways to a model. It needs the packages of apps/engine.
describe.skipIf(!existsSync("../engine/node_modules"))("a conversation that Codex shortens", () => {
  let engine: any;
  let home: string;
  let runner: CodexRunner;
  let snapshots: SessionSnapshotService;
  let closeAdapter: () => Promise<void>;
  let turn: { runId: string; input: string; gm: boolean; characters: string[] };
  let asked: { way: string; summary: boolean; tokens: number; system: string; history: string }[] = [];
  let results = new Map<string, string>();
  let runs = 0;

  /** The same model on both ways. It remembers the tool results of a turn, which a summary in the middle takes away. */
  const answer = (way: string, body: string) => {
    const { messages, tools = [] } = JSON.parse(body) as Chat;
    const question = { callId: randomUUID(), body: JSON.stringify({ messages, tools }) };
    const summary = tools.length === 0;
    asked.push({ way, summary, tokens: Buffer.byteLength(question.body) / 3, system: messages[0]!.content!, history: JSON.stringify(messages.slice(1)) });
    for (const { tool_call_id: id, content } of messages.slice(messages.findLastIndex(({ role }) => role === "user"))) if (id) results.set(id, content ?? "");
    const { text = "", call } = summary ? { text: SUMMARY } : debugReply(turn, [...results.values()]);
    const calls = call ? [{ name: `mcp__anify__${call.name}`, arguments: JSON.stringify(call.arguments) }] : [];
    const reply = readModelAnswer({ text, calls, finish: call ? "tool-calls" : "stop" })!;
    return new Response(answerStream(reply, question), { headers: { "content-type": "text/event-stream" } });
  };

  beforeAll(async () => {
    const [{ startLocalEngine }, { companionWorld, publishedWorld }] = await Promise.all([
      import(`${ENGINE}/local-engine.ts`), import(`${ENGINE}/companion-worlds.ts`)]);
    const [key, value] = publishedWorld(companionWorld("anthromyth"));
    engine = await startLocalEngine({ worlds: [{ key, value }] });
    home = await createCodexHome("anify-compaction-");
    vi.stubEnv("HOME", home);
    await writeFile(join(home, "config.toml"), `model_auto_compact_token_limit = ${LIMIT}\n`);
    const config = serverConfigFromEnv({
      ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal", ANIFY_CODEX_HOME: home, ANIFY_ENGINE_MCP_URL: new URL("/mcp", engine.url).href, ...SETTINGS,
    });
    const adapter = await startGatewayAdapter({
      gateway: modelGateway(SETTINGS), runTimeoutMs: 60_000, upstream: async (_url, init) => answer("gateway", String(init?.body)),
    });
    closeAdapter = adapter.close;
    const published = new PublishedPrompts(config.engineMcpUrl, home);
    runner = new CodexRunner({ config: { ...config, gatewayAdapter: adapter.provider }, loadPrompts: async (characters, signal) => {
      const { bundle, ...rest } = await published.load(characters, signal);
      const documents = bundle.documents.filter(({ id }) => id !== "host.adult")
        .map((document) => document.id === "gm-adventure" ? { ...document, content: `${document.content}\nRules of ${turn.runId}.` } : document);
      documents.push({ id: "host.adult", title: "", category: "host", content: ADULT, filePath: null, variables: [] });
      // As with a companion who is open for R18, whom this world does not have.
      return { ...rest, adult: true, bundle: { ...bundle, documents } };
    } });
    snapshots = new SessionSnapshotService(home, config.snapshotMaxBytes);
    const network = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) =>
      String(url).startsWith("http://phone.model/") ? answer("own", String(init?.body)) : network(url, init));
  }, 60_000);

  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await closeAdapter();
    await engine.dispose();
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  });

  it.each([["own", "gateway", "C"], ["gateway", "own", "A"]] as const)("goes on after it with the %s model, and then with the %s one", async (way, other, account) => {
    const uid = engine.uids[account];
    const earlier = runs;
    expect((await engine.request(account, "POST", "/api/v1/player/save", { name: "Tester", worldId: "anthromyth", language: "zh" })).status).toBe(200);
    const { active } = await (await engine.request(account, "GET", "/api/v1/player/companions")).json();
    expect((await engine.request(account, "POST", "/api/v1/player/action", { command: "explore.enter wilds", active })).status).toBe(200);

    let thread: { codexThreadId: string | null; sessionSnapshot: any } = { codexThreadId: null, sessionSnapshot: null };
    let archive: Buffer | undefined;
    /** One turn that begins with the stored session and stores it again, as the Shell does it. */
    const send = async (input: string, model: "own" | "gateway" = way) => {
      if (archive) await snapshots.restoreSession(Readable.from([archive]), thread.sessionSnapshot);
      turn = { runId: `run-${runs += 1}`, input, gm: true, characters: [] };
      asked = [];
      results = new Map();
      let text = "";
      let events = "";
      for await (const event of runner.run({
        uid, anifyAuth: { uid, firebaseIdToken: engine.tokens[account] }, runId: turn.runId, codexThreadId: thread.codexThreadId,
        input, nsfwEnabled: true, debug: false, ownModel: model === "own", runTimeoutMs: 60_000,
        thread: { uid, id: `gm:${way}`, kind: "gm", characters: [], ...thread, createdAt: "", updatedAt: "" },
      })) {
        events += JSON.stringify(event);
        if (event.type === "thread.started") thread.codexThreadId = event.thread_id;
        if (event.type === "item.completed" && event.item.type === "agent_message") text = event.item.text;
      }
      expect(events).toContain('"turn.completed"');
      // The player sees neither the summary nor anything else of it.
      expect(events).not.toContain("SUMMARY");
      expect(text).toContain("[CHOICES: ");
      for (const { way: asker, system, history } of asked) {
        expect(asker).toBe(model);
        // The rules of this turn, once, and none of an earlier one, also right after the history was shortened.
        expect((system + history).match(/Rules of run-\d+\./gu)).toEqual([`Rules of ${turn.runId}.`]);
        if (model === "own") expect(system + history).not.toContain(ADULT);
        else expect(history).toContain(ADULT);
      }
      const { stream, descriptor } = await snapshots.exportSession(thread.codexThreadId!);
      await rm(join(home, descriptor.relativeRolloutPath), { force: true });
      thread = { codexThreadId: thread.codexThreadId, sessionSnapshot: descriptor };
      archive = await buffer(stream);
      return asked;
    };

    await send("@anify-GM");
    let questions = await send("给我道具");
    let before = 0;
    for (let turns = 0; !questions.some(({ summary }) => summary); turns += 1) {
      expect(turns).toBeLessThan(12);
      before = questions.at(-1)!.tokens;
      questions = await send(`往前走${"。".repeat(9_000)}`);
    }
    expect(before).toBeLessThan(LIMIT);
    // The one for the summary has no tools and can be smaller than the one that was too large.
    expect(Math.max(...questions.map(({ tokens }) => tokens))).toBeGreaterThan(LIMIT);
    for (const model of [way, other, other] as const) {
      const after = await send("给我金币", model);
      expect(after[0]!.history).toContain(SUMMARY);
      expect(after[0]!.tokens).toBeLessThan(LIMIT);
      expect(after.some(({ summary }) => summary)).toBe(false);
    }
    expect((await engine.save(account)).game.adventure.turnCount).toBe(runs - earlier);
  }, 90_000);
});
