import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { debugReply } from "../../src/server/debugScript.js";
import { withDescendants } from "../helpers/serverProcess.js";
import { shellWorker } from "../../../../tools/local/workers/shell.js";

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url));
const HELPERS = join(ROOT, "apps/engine/tests/helpers");
const { Miniflare, convertV4MiniflareOptions, Response: RuntimeResponse } =
  createRequire(createRequire(import.meta.url).resolve("wrangler/package.json"))("miniflare");
const PROJECT = "demo-anify";

/** The server and every Codex below it. */
const shellProcesses = () => {
  const matching = spawnSync("pgrep", ["-f", "src/server/main\\.ts|codex app-server"], { encoding: "utf8" }).stdout.split("\n").map(Number);
  return withDescendants(process.pid).filter((pid) => matching.includes(pid));
};
const alive = (pids: number[]) => pids.filter((pid) => { try { return process.kill(pid, 0); } catch { return false; } });

// The Shell as `node --run dev` starts it, with its queue, its storage and the real Codex, against the Engine of this repository.
describe.skipIf(!existsSync("../engine/node_modules"))("the Shell of this machine", () => {
  let engine: any;
  let gateway: Server;
  let state: string;
  let worker: Awaited<ReturnType<typeof shellWorker>>;
  let runtime: any;
  let url: URL;
  let token: string;
  let jwk: object;
  const paths = new Set<string>();
  const refused: string[] = [];

  const start = async () => {
    const { port } = gateway.address() as AddressInfo;
    const origin = `http://localhost:${port}`;
    worker = await shellWorker({
      root: ROOT, state, projectId: PROJECT,
      origins: { web: origin, studio: origin, api: origin, ue: origin, games: origin },
    });
    const { close: _close, ...options } = worker;
    runtime = new Miniflare(convertV4MiniflareOptions({
      ...options, cf: false, host: "127.0.0.1", port: 0, resourcePersistencePath: join(state, "storage"),
      outboundService: ({ url }: { url: string }) => {
        if (url.includes("securetoken")) return RuntimeResponse.json({ keys: [jwk] });
        refused.push(url);
        return new RuntimeResponse(null, { status: 599 });
      },
    }));
    url = await runtime.ready;
  };
  const stop = async () => {
    await runtime.dispose();
    await worker.close();
  };

  beforeAll(async () => {
    const [{ startLocalEngine }, { companionWorld, publishedWorld }] = await Promise.all([
      import(`${HELPERS}/local-engine.ts`), import(`${HELPERS}/companion-worlds.ts`)]);
    const [key, value] = publishedWorld(companionWorld("anthromyth"));
    engine = await startLocalEngine({ worlds: [{ key, value }] });
    // Engine knows only its own signer, so this stands in for the gateway, which signs the tokens of all services.
    gateway = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      if (request.url!.startsWith("/shell/")) {
        const answer = await fetch(new URL(request.url!.slice("/shell".length), url), { method: "POST", body: Buffer.concat(chunks) });
        response.writeHead(answer.status, { "content-type": answer.headers.get("content-type") ?? "" });
        for await (const chunk of answer.body ?? []) response.write(chunk);
        return void response.end();
      }
      const path = request.url!.replace(/^\/engine/u, "");
      paths.add(request.url!);
      const { host: _host, connection: _connection, "content-length": _length, "transfer-encoding": _encoding, ...headers } = request.headers;
      const answer = await fetch(new URL(path, engine.url), {
        method: request.method!, headers: { ...headers, authorization: `Bearer ${engine.tokens.C}` } as Record<string, string>,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      });
      response.writeHead(answer.status, { "content-type": answer.headers.get("content-type") ?? "" });
      response.end(Buffer.from(await answer.arrayBuffer()));
    });
    gateway.listen(0);
    await once(gateway, "listening");

    const keys = await generateKeyPair("RS256");
    jwk = { ...await exportJWK(keys.publicKey), kid: "local", alg: "RS256", use: "sig" };
    token = await new SignJWT({ email: "player@example.com", email_verified: true }).setProtectedHeader({ alg: "RS256", kid: "local" })
      .setSubject(engine.uids.C).setIssuer(`https://securetoken.google.com/${PROJECT}`).setAudience(PROJECT)
      .setIssuedAt().setExpirationTime("1h").sign(keys.privateKey);
    state = await mkdtemp(join(tmpdir(), "anify-local-shell-"));
    await start();
  }, 60_000);

  afterAll(async () => {
    const processes = shellProcesses();
    await stop();
    await vi.waitFor(() => expect(alive(processes)).toEqual([]), 10_000);
    expect(refused).toEqual([]);
    gateway.close();
    await engine.dispose();
    await rm(state, { recursive: true, force: true, maxRetries: 5 });
  });

  const call = async (method: string, path: string, body?: object) => {
    const response = await fetch(new URL(path, url), {
      method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() as any };
  };
  const create = async (input: string, thread?: string, debug = true) => {
    const { status, body } = await call("POST", "/v1/runs", thread
      ? { input, gm: true, characters: [], thread: { id: thread }, debug } : { input, gm: false, characters: ["lynn"], debug });
    expect(status, JSON.stringify(body)).toBe(202);
    return body.runId as string;
  };
  const run = async (id: string) => (await call("GET", `/v1/runs/${id}`)).body;
  const settled = async (id: string) => {
    await expect.poll(async () => (await run(id)).status, { timeout: 40_000, interval: 100 }).toMatch(/completed|failed|cancelled/u);
    return run(id);
  };
  const send = async (...args: Parameters<typeof create>) => settled(await create(...args));
  const started = (id: string) => expect.poll(async () => (await run(id)).status, { timeout: 20_000, interval: 100 }).toBe("running");

  /** Plays the page of the player, whose model gives the fixed replies. Returns the questions it was asked. */
  const sendOwn = async (input: string, thread?: string) => {
    const gm = thread !== undefined;
    const created = await call("POST", "/v1/runs", { input, gm, characters: gm ? [] : ["lynn"], ...(gm ? { thread: { id: thread } } : {}), ownModel: true });
    expect(created.status).toBe(202);
    const { runId } = created.body;
    const events = await fetch(new URL(`/v1/runs/${runId}/events`, url), { headers: { authorization: `Bearer ${token}` } });
    const questions: string[] = [];
    let received = "";
    for await (const text of events.body!.pipeThrough(new TextDecoderStream())) {
      const parts = (received + text).split("\n\n");
      received = parts.pop()!;
      for (const part of parts) {
        if (!part.startsWith("event: model.asked")) continue;
        const { callId } = JSON.parse(part.split("data: ")[1]!);
        const path = `/v1/runs/${runId}/model/${callId}`;
        const { body } = await call("GET", path);
        questions.push(JSON.stringify(body));
        const results = body.messages.filter((message: any) => message.role === "tool" && message.tool_call_id.startsWith(`${runId}:`));
        const { text = "", call: tool, fail } = debugReply({ runId, input, gm, characters: gm ? [] : ["lynn"] }, results.map((message: any) => message.content));
        const answer = await fetch(new URL(path, url), {
          method: "POST", headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify(fail ? { failed: true } : {
            text, finish: tool ? "tool-calls" : "stop",
            calls: tool ? [{ id: `${runId}:${results.length + 1}`, name: `mcp__anify__${tool.name}`, arguments: JSON.stringify(tool.arguments) }] : [],
          }),
        });
        expect(answer.status).toBe(204);
      }
    }
    return { ...await run(runId), questions };
  };

  it("plays, stops, fails, waits and goes on after a restart", async () => {
    expect((await engine.request("C", "POST", "/api/v1/player/save", { name: "Tester", worldId: "anthromyth", language: "zh" })).status).toBe(200);
    expect((await call("GET", "/ready")).status).toBe(200);

    expect((await send("记住我喜欢茶")).finalResponse).toContain("调试回复：");
    expect((await send("你好")).finalResponse).toContain("调试回复：");

    // Without a model the page still gets an answer that says what to do, and the conversation stays usable.
    expect((await send("你好", undefined, false)).finalResponse).toContain("请先打开调试模式");

    const { active } = await (await engine.request("C", "GET", "/api/v1/player/companions")).json();
    expect((await engine.request("C", "POST", "/api/v1/player/action", { command: "explore.enter wilds", active })).status).toBe(200);
    const gm = "gm:local";
    expect((await send("@anify-GM", gm)).finalResponse).toContain("[CHOICES: ");
    expect((await send("给我道具", gm)).finalResponse).toContain("[ITEM_GIVE: ");
    expect((await send("模拟失败", gm)).status).toBe("failed");

    // The same conversations with the model of the player, and back.
    expect(await sendOwn("你好")).toMatchObject({ status: "completed", finalResponse: expect.stringContaining("调试回复：") });
    const own = await sendOwn("给我金币", gm);
    expect(own).toMatchObject({ status: "completed", finalResponse: expect.stringContaining("金币") });
    expect(own.questions.length).toBeGreaterThan(2);
    expect(await sendOwn("模拟失败", gm)).toMatchObject({ status: "failed", error: "RUN_PROVIDER_UNAVAILABLE", questions: [expect.any(String)] });
    expect((await send("给我道具", gm)).finalResponse).toContain("[ITEM_GIVE: ");

    const slow = await create("模拟慢回复", gm);
    await started(slow);
    expect((await call("POST", `/v1/runs/${slow}/cancel`)).body.status).toBe("cancelled");
    const waited = Date.now();
    expect((await send("模拟慢回复", gm)).status).toBe("completed");
    expect(Date.now() - waited).toBeGreaterThan(19_000);

    // Stopped in the middle of a turn, as Ctrl+C does.
    const interrupted = await create("模拟慢回复", gm);
    await started(interrupted);
    await expect.poll(() => shellProcesses().length).toBeGreaterThan(1);
    const processes = shellProcesses();
    await stop();
    await expect.poll(() => alive(processes), { timeout: 10_000 }).toEqual([]);
    await start();
    expect(await run(interrupted)).toMatchObject({ status: "failed" });
    expect((await call("GET", `/v1/messages?threadId=${gm}`)).body.messages.length).toBeGreaterThan(5);

    // A run that was still queued then gets a new message, as the queue of this machine has forgotten its first one.
    const queued = await create("模拟慢回复", gm);
    await started(queued);
    await stop();
    const directory = join(state, "storage/do/shell-CodexShell");
    const file = readdirSync(directory).find((name) => /^[0-9a-f]+\.sqlite$/u.test(name))!;
    const database = new DatabaseSync(join(directory, file));
    database.prepare("UPDATE runs SET status = 'queued', input = '给我金币' WHERE run_id = ?").run(queued);
    database.close();
    await start();
    expect(await settled(queued)).toMatchObject({ status: "completed", finalResponse: expect.stringContaining("金币") });

    expect((await send("结束冒险", gm)).finalResponse).toContain("[ADVENTURE_END: ");
    expect((await engine.save("C")).game.adventure).toBeNull();
    expect((await send("你好")).status).toBe("completed");

    expect([...paths].sort()).toEqual(["/engine/api/v1/personas/lynn", "/engine/api/v1/prompts/latest", "/engine/mcp"]);
  }, 150_000);
});
