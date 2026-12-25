import type { ThreadEvent } from "@openai/codex-sdk";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  constantTimeTokenMatches,
  createServer,
  type CreateServerOptions,
} from "../../src/server/createServer.js";
import { CodexRunError, type CodexRunner } from "../../src/server/codexRunner.js";
import type { ServerConfig } from "../../src/server/config.js";
import {
  SessionSnapshotService,
  SnapshotError,
  type SnapshotRestoreDescriptor,
} from "../../src/server/sessionSnapshots.js";
import { annotateScenario } from "../helpers/scenario.js";

const INTERNAL_TOKEN = "internal-test-token-0123456789abcdef";
type PluginRuntimePort = NonNullable<CreateServerOptions["pluginRuntime"]>;

describe("createServer internal API", () => {
  it.each([["nsfwEnabled", undefined], ...["nsfwEnabled", "debug"].flatMap((mode) => [null, "true", 1].map((value) => [mode, value] as const))] as const)("rejects an invalid internal %s: %j", async (mode, value) => {
    const app = createServer({ config: testConfig(), runner: fakeRunner([]), pluginRuntime: fakePluginRuntime() });
    const response = await app.inject({
      method: "POST", url: "/internal/run-stream", headers: authHeaders(),
      payload: { ...internalRunPayload(), [mode]: value },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: `${mode} must be a boolean.` });
    await app.close();
  });

  it("accepts a configured ten-minute run and rejects requests above that server limit", async () => {
    const app = createServer({
      config: { ...testConfig(), runTimeoutMs: 600_000 },
      runner: fakeRunner([]),
      pluginRuntime: fakePluginRuntime(),
    });
    const accepted = await app.inject({
      method: "POST", url: "/internal/run-stream", headers: authHeaders(),
      payload: { ...internalRunPayload(), runTimeoutMs: 600_000 },
    });
    expect(accepted.statusCode).toBe(200);
    const rejected = await app.inject({
      method: "POST", url: "/internal/run-stream", headers: authHeaders(),
      payload: { ...internalRunPayload(), runTimeoutMs: 600_001 },
    });
    expect(rejected.statusCode).toBe(400);
    await app.close();
  });

  it("requires the per-shard control token uniformly", async () => {
    const app = createServer({ config: testConfig(), pluginRuntime: fakePluginRuntime(), logger: false });
    const missing = await app.inject({ method: "GET", url: "/internal/health" });
    const wrong = await app.inject({
      method: "GET",
      url: "/internal/ready",
      headers: { "x-anify-shell-internal-token": "wrong-token" },
    });
    expect(missing.statusCode).toBe(401);
    expect(wrong.statusCode).toBe(401);
    expect(missing.json()).toEqual({ error: "Unauthorized.", code: "INTERNAL_AUTH_REQUIRED" });
    await app.close();
  });

  it("[SERVER-INT-001] serves minimal readiness and streams redacted internal run events", async () => {
    await annotateScenario("SERVER-INT-001");
    const runner = fakeRunner([
      { type: "thread.started", thread_id: "019d0000-0000-7000-8000-000000000001" } as ThreadEvent,
      {
        type: "turn.completed",
        usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 },
      } as ThreadEvent,
    ]);
    const app = createServer({ config: testConfig(), runner, pluginRuntime: fakePluginRuntime(), logger: false });

    const health = await app.inject({ method: "GET", url: "/internal/health", headers: authHeaders() });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ ok: true });
    const ready = await app.inject({ method: "GET", url: "/internal/ready", headers: authHeaders() });
    expect(ready.json()).toEqual({ ok: true, availablePlugins: ["anify-gm", "anify-lynn"] });
    expect(ready.body).not.toContain("codexHome");
    expect(ready.body).not.toContain("ApiKey");

    const pluginContext = await app.inject({
      method: "POST",
      url: "/internal/plugin-context",
      headers: authHeaders(),
      payload: { plugins: ["anify-lynn", "anify-gm"] },
    });
    expect(pluginContext.statusCode).toBe(200);
    expect(pluginContext.json()).toEqual(gmLynnContext());

    const invalid = await app.inject({
      method: "POST",
      url: "/internal/run-stream",
      headers: authHeaders(),
      payload: { uid: "u1" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: "runId is required." });

    const streamed = await app.inject({
      method: "POST",
      url: "/internal/run-stream",
      headers: authHeaders(),
      payload: internalRunPayload(),
    });
    expect(streamed.statusCode).toBe(200);
    expect(streamed.body.trim().split("\n").map((line) => JSON.parse(line).type)).toEqual([
      "thread.started",
      "turn.completed",
    ]);

    const failureLogs: Array<Record<string, unknown>> = [];
    const failing = createServer({
      config: testConfig(),
      runner: throwingRunner(),
      pluginRuntime: fakePluginRuntime(),
      reportRunFailure: (entry) => failureLogs.push(entry),
      logger: false,
    });
    const failed = await failing.inject({
      method: "POST",
      url: "/internal/run-stream",
      headers: authHeaders(),
      payload: internalRunPayload(),
    });
    expect(JSON.parse(failed.body.trim())).toEqual({
      type: "turn.failed",
      error: { message: "RUN_EXECUTION_FAILED", reason: "runner failed with [REDACTED_KEY]" },
    });
    expect(failureLogs).toEqual([expect.objectContaining({
      code: "CODEX_RUN_FAILED",
      runId: "run-1",
      failureCode: "RUN_EXECUTION_FAILED",
      errorName: "Error",
      message: "runner failed with [REDACTED_KEY]",
    })]);
    expect(JSON.stringify(failureLogs)).not.toContain("sk-secret-value");

    const missingAuth = await app.inject({
      method: "POST",
      url: "/internal/run-stream",
      headers: authHeaders(),
      payload: { ...internalRunPayload("run-2"), anifyAuth: undefined },
    });
    expect(missingAuth.statusCode).toBe(401);
    await app.close();
    await failing.close();
  });

  it("rejects every malformed run request field before invoking Codex", async () => {
    const app = createServer({
      config: testConfig(),
      runner: fakeRunner([]),
      pluginRuntime: fakePluginRuntime(),
      logger: false,
    });

    const missingBody = await app.inject({
      method: "POST",
      url: "/internal/run-stream",
      headers: authHeaders(),
    });
    expect(missingBody.statusCode).toBe(400);
    expect(missingBody.json()).toEqual({ error: "Expected JSON body." });

    const cases: Array<[
      mutate: (body: Record<string, any>) => void,
      expected: string,
    ]> = [
      [(body) => { body.uid = ""; }, "uid is required."],
      [(body) => { body.runId = ""; }, "runId is required."],
      [(body) => { body.codexThreadId = 42; }, "codexThreadId must be a string or null."],
      [(body) => { body.thread = null; }, "thread is required."],
      [(body) => { body.thread.uid = ""; }, "thread.uid is required."],
      [(body) => { body.thread.id = ""; }, "thread.id is required."],
      [(body) => { body.thread.kind = "invalid"; }, "thread.kind must be character or gm."],
      [(body) => { body.thread.pluginKey = ""; }, "thread.pluginKey is required."],
      [(body) => { body.thread.uid = "u2"; }, "thread.uid must match uid."],
      [(body) => { body.thread.codexThreadId = 42; }, "thread.codexThreadId must be a string or null."],
      [(body) => { body.input = ""; }, "input is required."],
      [(body) => { body.pluginContext = null; }, "pluginContext is required."],
      [(body) => { body.pluginContext.key = ""; }, "pluginContext.key is required."],
      [(body) => { body.pluginContext.key = "anify-lynn"; }, "thread.pluginKey must match pluginContext.key."],
      [(body) => { body.pluginContext.plugins = []; }, "pluginContext.plugins is required."],
      [(body) => { body.pluginContext.plugins = [""]; }, "pluginContext.plugins must contain non-empty strings."],
      [(body) => { body.pluginContext.skills = []; }, "pluginContext.skills is required."],
      [(body) => { body.pluginContext.skills = [42]; }, "pluginContext.skills must contain non-empty strings."],
      [(body) => { body.anifyAuth = null; }, "anifyAuth must be an object."],
      [(body) => { body.anifyAuth.firebaseIdToken = ""; }, "anifyAuth.firebaseIdToken is required."],
      [(body) => { body.anifyAuth.uid = ""; }, "anifyAuth.uid is required."],
      [(body) => { body.anifyAuth.uid = "u2"; }, "anifyAuth.uid must match uid."],
      [(body) => { body.runTimeoutMs = testConfig().runTimeoutMs + 1; }, "runTimeoutMs is invalid."],
    ];

    for (const [mutate, expected] of cases) {
      const body = structuredClone(internalRunPayload()) as Record<string, any>;
      mutate(body);
      const response = await app.inject({
        method: "POST",
        url: "/internal/run-stream",
        headers: authHeaders(),
        payload: body,
      });
      expect(response.statusCode, expected).toBe(400);
      expect(response.json()).toEqual({ error: expected });
    }
    await app.close();
  });

  it("maps plugin and snapshot adapter failures to stable internal API errors", async () => {
    const snapshotBytes = Buffer.from("compressed");
    const descriptor = snapshotDescriptor(snapshotBytes.byteLength);
    let restored: { descriptor: SnapshotRestoreDescriptor; bytes: Buffer } | undefined;
    const snapshots = {
      async exportSession(codexThreadId: string) {
        if (codexThreadId === "019d0000-0000-7000-8000-000000000002") {
          throw new SnapshotError("SNAPSHOT_ROLLOUT_NOT_FOUND");
        }
        return {
          descriptor,
          stream: Readable.from(snapshotBytes),
          cleanup: async () => undefined,
        };
      },
      async restoreSession(input: Readable, received: SnapshotRestoreDescriptor) {
        const chunks: Buffer[] = [];
        for await (const chunk of input) chunks.push(Buffer.from(chunk));
        restored = { descriptor: received, bytes: Buffer.concat(chunks) };
      },
    } as SessionSnapshotService;
    const pluginRuntime: PluginRuntimePort = {
      inspectPluginState: () => ({ availablePlugins: [] }),
      resolvePluginContext: () => { throw new Error("Unsupported plugin selection."); },
    };
    const app = createServer({
      config: testConfig(),
      runner: fakeRunner([]),
      pluginRuntime,
      snapshots,
      logger: false,
    });

    const plugin = await app.inject({
      method: "POST",
      url: "/internal/plugin-context",
      headers: authHeaders(),
      payload: { plugins: ["unknown"] },
    });
    expect(plugin.statusCode).toBe(400);
    expect(plugin.json()).toEqual({ error: "Unsupported plugin selection." });

    const invalidExport = await app.inject({
      method: "POST",
      url: "/internal/sessions/export",
      headers: authHeaders(),
      payload: {},
    });
    expect(invalidExport.statusCode).toBe(400);
    expect(invalidExport.json()).toEqual({
      error: "Invalid snapshot request.",
      code: "SNAPSHOT_REQUEST_INVALID",
    });

    const exported = await app.inject({
      method: "POST",
      url: "/internal/sessions/export",
      headers: authHeaders(),
      payload: { codexThreadId: descriptor.codexThreadId },
    });
    expect(exported.statusCode).toBe(200);
    expect(exported.rawPayload).toEqual(snapshotBytes);
    expect(exported.headers["x-anify-codex-thread-id"]).toBe(descriptor.codexThreadId);

    const missing = await app.inject({
      method: "POST",
      url: "/internal/sessions/export",
      headers: authHeaders(),
      payload: { codexThreadId: "019d0000-0000-7000-8000-000000000002" },
    });
    expect(missing.statusCode).toBe(422);
    expect(missing.json()).toEqual({
      error: "Snapshot export failed.",
      code: "SNAPSHOT_ROLLOUT_NOT_FOUND",
    });

    const restoredResponse = await app.inject({
      method: "POST",
      url: "/internal/sessions/restore",
      headers: {
        ...authHeaders(),
        "content-type": "application/gzip",
        "content-length": String(snapshotBytes.byteLength),
        "x-anify-rollout-path": descriptor.relativeRolloutPath,
        "x-anify-codex-thread-id": descriptor.codexThreadId,
        "x-anify-sha256": descriptor.sha256,
        "x-anify-byte-length": String(descriptor.byteLength),
        "x-anify-gzip-sha256": descriptor.gzipSha256,
        "x-anify-snapshot-format": String(descriptor.formatVersion),
      },
      payload: snapshotBytes,
    });
    expect(restoredResponse.statusCode).toBe(204);
    expect(restored).toEqual({ descriptor, bytes: snapshotBytes });

    const invalidRestore = await app.inject({
      method: "POST",
      url: "/internal/sessions/restore",
      headers: {
        ...authHeaders(),
        "content-type": "application/gzip",
      },
      payload: snapshotBytes,
    });
    expect(invalidRestore.statusCode).toBe(422);
    expect(invalidRestore.json()).toEqual({
      error: "Snapshot restore failed.",
      code: "SNAPSHOT_DESCRIPTOR_INVALID",
    });
    await app.close();
  });

  it("cancels only through the explicit internal run cancellation endpoint", async () => {
    let observedSignal: AbortSignal | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const runner = {
      async *run(_request, signal) {
        observedSignal = signal;
        markStarted?.();
        await new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve(), { once: true }));
        throw new Error("runner cancelled with secret details");
      },
    } as CodexRunner;
    const failureLogs: Array<Record<string, unknown>> = [];
    const app = createServer({
      config: testConfig(),
      runner,
      pluginRuntime: fakePluginRuntime(),
      reportRunFailure: (entry) => failureLogs.push(entry),
      logger: false,
    });
    const missing = await app.inject({
      method: "POST",
      url: "/internal/runs/missing/cancel",
      headers: authHeaders(),
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: "Run not found." });
    const streamedPromise = app.inject({
      method: "POST",
      url: "/internal/run-stream",
      headers: authHeaders(),
      payload: internalRunPayload(),
    });
    await started;
    const cancelled = await app.inject({
      method: "POST",
      url: "/internal/runs/run-1/cancel",
      headers: authHeaders(),
    });
    const streamed = await streamedPromise;

    expect(cancelled.statusCode).toBe(202);
    expect(observedSignal?.aborted).toBe(true);
    expect(streamed.body).toContain("RUN_CANCELLED");
    expect(failureLogs).toEqual([expect.objectContaining({ failureCode: "RUN_CANCELLED" })]);
    await app.close();
  });

  it("preserves a redacted provider outage across later generic failure events", async () => {
    const failureLogs: Array<Record<string, unknown>> = [];
    const runner = {
      async *run() {
        yield {
          type: "error",
          error: {
            message: "unexpected status 502 Bad Gateway CODEX_API_KEY=sk-secret-value",
          },
        } as ThreadEvent;
        yield { type: "turn.failed" } as ThreadEvent;
        throw new Error("Codex Exec exited with code 1");
      },
    } as CodexRunner;
    const app = createServer({
      config: testConfig(),
      runner,
      pluginRuntime: fakePluginRuntime(),
      reportRunFailure: (entry) => failureLogs.push(entry),
      logger: false,
    });

    const response = await app.inject({
      method: "POST",
      url: "/internal/run-stream",
      headers: authHeaders(),
      payload: internalRunPayload(),
    });
    const events = response.body.trim().split("\n").map((line) => JSON.parse(line));

    expect(events).toHaveLength(3);
    expect(events.every((event) => event.error.message === "RUN_PROVIDER_UNAVAILABLE")).toBe(true);
    expect(response.body).not.toContain("provider.example");
    expect(response.body).not.toContain("sk-secret-value");
    expect(failureLogs).toHaveLength(2);
    expect(failureLogs[0]).toMatchObject({
      failureCode: "RUN_PROVIDER_UNAVAILABLE",
      message: "unexpected status 502 Bad Gateway CODEX_API_KEY=[REDACTED_KEY]",
    });
    expect(JSON.stringify(failureLogs)).not.toContain("sk-secret-value");
    await app.close();
  });

  it.each([
    [parseFailure("你是旅人的向导"), "invalid JSON"],
    [new Error("request to https://gateway.example/v1/chat?key=1 failed"), "request to [REDACTED_URL] failed"],
  ])("keeps unread text and addresses out of the failure reason", async (cause, reason) => {
    const failureLogs: Array<Record<string, unknown>> = [];
    const app = createServer({
      config: testConfig(),
      runner: { async *run() { throw new CodexRunError("RUN_EXECUTION_FAILED", cause); } } as unknown as CodexRunner,
      pluginRuntime: fakePluginRuntime(),
      reportRunFailure: (entry) => failureLogs.push(entry),
      logger: false,
    });
    const response = await app.inject({
      method: "POST",
      url: "/internal/run-stream",
      headers: authHeaders(),
      payload: internalRunPayload(),
    });
    expect(JSON.parse(response.body)).toEqual({ type: "turn.failed", error: { message: "RUN_EXECUTION_FAILED", reason } });
    expect(failureLogs).toEqual([expect.objectContaining({ message: reason })]);
    await app.close();
  });

  it("does not cancel a live run when a normal HTTP request body finishes", async () => {
    let observedSignal: AbortSignal | undefined;
    const runner = {
      async *run(_request, signal) {
        observedSignal = signal;
        await new Promise((resolve) => setTimeout(resolve, 25));
        yield {
          type: "turn.completed",
          usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 },
        } as ThreadEvent;
      },
    } as CodexRunner;
    const app = createServer({ config: testConfig(), runner, pluginRuntime: fakePluginRuntime(), logger: false });
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.server.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected Fastify to listen on a TCP port.");
    }

    const response = await fetch(`http://127.0.0.1:${address.port}/internal/run-stream`, {
      method: "POST",
      headers: {
        ...authHeaders(),
        "content-type": "application/json",
      },
      body: JSON.stringify(internalRunPayload()),
    });

    expect(response.status).toBe(200);
    expect((await response.text()).trim().split("\n").map((line) => JSON.parse(line).type)).toEqual([
      "turn.completed",
    ]);
    expect(observedSignal?.aborted).toBe(false);
    await app.close();
  });

  it("compares control tokens without exposing their shape", () => {
    expect(constantTimeTokenMatches(INTERNAL_TOKEN, INTERNAL_TOKEN)).toBe(true);
    expect(constantTimeTokenMatches(INTERNAL_TOKEN, `${INTERNAL_TOKEN}x`)).toBe(false);
    expect(constantTimeTokenMatches(INTERNAL_TOKEN, undefined)).toBe(false);
    expect(constantTimeTokenMatches(INTERNAL_TOKEN, [INTERNAL_TOKEN])).toBe(false);
  });
});

function authHeaders() {
  return { "x-anify-shell-internal-token": INTERNAL_TOKEN };
}

function fakeRunner(events: ThreadEvent[]): CodexRunner {
  return { async *run() { yield* events; } } as CodexRunner;
}

function throwingRunner(): CodexRunner {
  return { async *run() { throw new Error("runner failed with sk-secret-value"); } } as CodexRunner;
}

function fakePluginRuntime(): PluginRuntimePort {
  return {
    inspectPluginState: () => ({ availablePlugins: ["anify-gm", "anify-lynn"] }),
    resolvePluginContext: (plugins) => Array.isArray(plugins) && plugins.includes("anify-lynn")
      ? gmLynnContext()
      : gmContext(),
  };
}

function testConfig(): ServerConfig {
  return {
    host: "127.0.0.1",
    port: 28787,
    firebaseProjectId: "demo-project",
    codexHome: "/tmp/codex",
    runTimeoutMs: 1_000,
    engineMcpUrl: "https://engine.test/mcp",
    internalToken: INTERNAL_TOKEN,
    snapshotMaxBytes: 16 * 1024 * 1024,
    sandboxMode: "read-only",
    networkAccessEnabled: false,
    webSearchMode: "disabled",
  };
}

function gmContext() {
  return { key: "anify-gm", plugins: ["anify-gm"], skills: ["anify-gm:anify-gm-adventure"] };
}

function gmLynnContext() {
  return {
    key: "anify-gm+anify-lynn",
    plugins: ["anify-gm", "anify-lynn"],
    skills: [
      "anify-gm:anify-gm-adventure",
    ],
  };
}

function internalRunPayload(runId = "run-1") {
  return {
    uid: "u1",
    runId,
    codexThreadId: null,
    input: "hello",
    nsfwEnabled: false,
    pluginContext: gmContext(),
    thread: {
      uid: "u1",
      id: "gm:anify-gm:default",
      kind: "gm",
      pluginKey: "anify-gm",
      codexThreadId: null,
      sessionSnapshot: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    anifyAuth: { firebaseIdToken: "firebase-token", uid: "u1" },
    runTimeoutMs: 1_000,
  };
}

function snapshotDescriptor(gzipByteLength: number): SnapshotRestoreDescriptor {
  const codexThreadId = "019d0000-0000-7000-8000-000000000001";
  return {
    relativeRolloutPath: `sessions/2026/07/10/rollout-2026-07-10T00-00-00-${codexThreadId}.jsonl`,
    codexThreadId,
    sha256: "a".repeat(64),
    byteLength: 128,
    gzipSha256: "b".repeat(64),
    gzipByteLength,
    formatVersion: 1,
  };
}

function parseFailure(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    return error;
  }
}
