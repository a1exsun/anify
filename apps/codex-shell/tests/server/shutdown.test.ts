import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const HELPER = new URL("../../../engine/tests/helpers/local-engine.ts", import.meta.url).pathname;

// The real server process with the real Codex, stopped by the signal that a rollout of a new image sends.
describe.skipIf(!existsSync("../engine/node_modules"))("container process during a rollout", () => {
  let engine: any;
  let child: ChildProcess | undefined;
  let home: string;

  afterEach(async () => {
    child?.kill("SIGKILL");
    await engine?.dispose();
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  });

  it("finishes the slow turn in progress with its snapshot, refuses a new one, and then exits", async () => {
    home = await mkdtemp(join(tmpdir(), "anify-shutdown-"));
    engine = await (await import(HELPER)).startLocalEngine();
    const probe = createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const { port } = probe.address() as { port: number };
    await new Promise((resolve) => probe.close(resolve));
    child = spawn(process.execPath, ["--import", "tsx", "src/server/main.ts"], {
      stdio: ["ignore", "inherit", "inherit"],
      env: {
        PATH: process.env.PATH, HOME: home, HOST: "127.0.0.1", PORT: String(port), ANIFY_CODEX_HOME: home, FIREBASE_PROJECT_ID: "demo",
        ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal", ANIFY_ENGINE_MCP_URL: new URL("/mcp", engine.url).href,
        ANIFY_PREVIEW_ROUTING: "1", ANIFY_CODEX_SHELL_MODEL_GATEWAY: "oiy",
      },
    });
    const exited = once(child, "exit");
    const request = (path: string, body?: object) => fetch(`http://127.0.0.1:${port}/internal/${path}`, {
      method: body ? "POST" : "GET", headers: { "x-anify-shell-internal-token": "internal", "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    await expect.poll(() => request("health").then(({ status }) => status, () => 0), { timeout: 10_000 }).toBe(200);

    const uid = engine.uids.A;
    const turn = (runId: string) => ({
      uid, runId, codexThreadId: null, input: "模拟慢回复", nsfwEnabled: false, debug: true, runTimeoutMs: 60_000,
      anifyAuth: { uid, firebaseIdToken: engine.tokens.A },
      pluginContext: { key: "anify-lynn", plugins: ["anify-lynn"], skills: ["anify-lynn:anify-character-chat"] },
      thread: { uid, id: "character:anify-lynn", kind: "character", pluginKey: "anify-lynn", codexThreadId: null, sessionSnapshot: null, createdAt: "", updatedAt: "" },
    });
    const started = Date.now();
    const slow = await request("run-stream", turn("slow"));
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    child.kill("SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect((await request("run-stream", turn("late"))).status).toBe(503);

    const events = (await slow.text()).trim().split("\n").map((line) => JSON.parse(line));
    expect(Date.now() - started).toBeGreaterThan(20_000);
    expect(events.at(-1).type).toBe("turn.completed");
    expect(events.findLast(({ item }) => item?.type === "agent_message").item.text).toContain("调试回复：");

    // The turn counts only once the Shell has stored its snapshot, which it fetches after the reply.
    const exported = await request("sessions/export", { codexThreadId: events[0].thread_id });
    expect(exported.status).toBe(200);
    expect((await exported.arrayBuffer()).byteLength).toBeGreaterThan(0);
    expect(await exited).toEqual([0, null]);
  }, 60_000);
});
