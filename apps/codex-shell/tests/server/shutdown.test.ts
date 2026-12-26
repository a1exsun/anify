import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCodexHome } from "../helpers/codexHome.js";

const HELPER = new URL("../../../engine/tests/helpers/local-engine.ts", import.meta.url).pathname;

// The server refuses port 0, so this makes it listen there all the same and say which port the system gave it.
// A port that a test looks up and frees can be taken by another test before the server listens.
const ANY_PORT = `data:text/javascript,${encodeURIComponent(`
  import { Server } from "node:net";
  const { listen } = Server.prototype;
  Server.prototype.listen = function ({ host }) {
    return listen.call(this, { host, port: 0 }, () => process.send(this.address().port));
  };
`)}`;

const withDescendants = (pid: number): number[] =>
  [pid, ...spawnSync("pgrep", ["-P", String(pid)], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).flatMap((child) => withDescendants(Number(child)))];

// The real server process with the real Codex, stopped by the signal that a rollout of a new image sends.
describe.skipIf(!existsSync("../engine/node_modules"))("container process during a rollout", () => {
  let engine: any;
  const cleanups: (() => Promise<void>)[] = [];

  beforeAll(async () => {
    engine = await (await import(HELPER)).startLocalEngine();
  }, 60_000);
  afterAll(async () => {
    await Promise.all(cleanups.map((cleanup) => cleanup()));
    await engine.dispose();
  });

  const start = async () => {
    const home = await createCodexHome("anify-shutdown-");
    const child = spawn(process.execPath, ["--import", ANY_PORT, "--import", import.meta.resolve("tsx"), "src/server/main.ts"], {
      // The leader of its own process group, as in the container.
      detached: true,
      stdio: ["ignore", "inherit", "inherit", "ipc"],
      env: {
        PATH: process.env.PATH, HOME: home, HOST: "127.0.0.1", ANIFY_CODEX_HOME: home,
        ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal", ANIFY_ENGINE_MCP_URL: new URL("/mcp", engine.url).href,
        ANIFY_PREVIEW_ROUTING: "1", ANIFY_CODEX_SHELL_MODEL_GATEWAY: "oiy",
      },
    });
    cleanups.push(async () => {
      child.kill("SIGKILL");
      await rm(home, { recursive: true, force: true, maxRetries: 5 });
    });
    const exited = once(child, "exit");
    const [port] = await once(child, "message");
    const request = (path: string, body?: object) => fetch(`http://127.0.0.1:${port}/internal/${path}`, {
      method: body ? "POST" : "GET", headers: { "x-anify-shell-internal-token": "internal", "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    await expect.poll(() => request("ready").then(({ status }) => status, () => 0), { timeout: 10_000 }).toBe(200);

    const uid = engine.uids.A;
    const turn = (runId: string, input: string) => ({
      uid, runId, codexThreadId: null, input, nsfwEnabled: false, debug: true, runTimeoutMs: 60_000,
      anifyAuth: { uid, firebaseIdToken: engine.tokens.A },
      pluginContext: { key: "anify-lynn", plugins: ["anify-lynn"], skills: ["anify-lynn:anify-character-chat"] },
      thread: { uid, id: "character:anify-lynn", kind: "character", pluginKey: "anify-lynn", codexThreadId: null, sessionSnapshot: null, createdAt: "", updatedAt: "" },
    });
    /** The Shell counts a turn only once it has stored the snapshot, which it fetches after the reply. */
    const expectWholeTurn = async (reply: string) => {
      const events = reply.trim().split("\n").map((line) => JSON.parse(line));
      expect(events.at(-1).type).toBe("turn.completed");
      expect(events.findLast(({ item }) => item?.type === "agent_message").item.text).toContain("调试回复：");
      const exported = await request("sessions/export", { codexThreadId: events[0].thread_id });
      expect(exported.status).toBe(200);
      expect((await exported.arrayBuffer()).byteLength).toBeGreaterThan(0);
      expect(await exited).toEqual([0, null]);
    };
    return { pid: child.pid!, request, turn, expectWholeTurn };
  };

  it.concurrent("finishes the slow turn in progress with its snapshot, refuses a new one, and then exits", async () => {
    const { pid, request, turn, expectWholeTurn } = await start();
    const started = Date.now();
    const slow = await request("run-stream", turn("slow", "模拟慢回复"));
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    process.kill(pid, "SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect((await request("ready")).status).toBe(503);
    expect((await request("run-stream", turn("late", "你好"))).status).toBe(503);

    const reply = await slow.text();
    expect(Date.now() - started).toBeGreaterThan(20_000);
    await expectWholeTurn(reply);
  }, 60_000);

  it.concurrent.each([
    ["is signalled twice", (pid: number) => { process.kill(pid, "SIGTERM"); setTimeout(() => process.kill(pid, "SIGTERM"), 100); }],
    ["is signalled together with its process group", (pid: number) => process.kill(-pid, "SIGTERM")],
    ["and every process below it are signalled one by one", (pid: number) => {
      const pids = withDescendants(pid);
      expect(pids.length).toBeGreaterThan(1);
      // Passes over the short-lived helpers of Codex that have already ended.
      spawnSync("kill", ["-TERM", ...pids.map(String)]);
    }],
  ])("finishes the turn in progress when it %s", async (_name, stop) => {
    const { pid, request, turn, expectWholeTurn } = await start();
    const { body } = await request("run-stream", turn("quick", "你好"));
    let reply = "";
    for await (const chunk of body!.pipeThrough(new TextDecoderStream())) {
      if (!reply.includes("turn.started") && (reply + chunk).includes("turn.started")) stop(pid);
      reply += chunk;
    }
    await expectWholeTurn(reply);
  }, 30_000);
});
