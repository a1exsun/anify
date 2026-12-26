import type { ThreadEvent } from "@openai/codex-sdk";
import type { FastifyInstance } from "fastify";
import { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  constantTimeTokenMatches,
  createServer,
  type CreateServerOptions,
} from "../../src/server/createServer.js";
import { CodexRunError, type CodexRunner } from "../../src/server/codexRunner.js";
import {
  exportHeaders,
  SessionSnapshotService,
  SnapshotError,
  type SnapshotRestoreDescriptor,
} from "../../src/server/sessionSnapshots.js";
import { TurnDrain } from "../../src/server/turnDrain.js";
import { serverConfig } from "../helpers/serverConfig.js";

const INTERNAL_TOKEN = serverConfig().internalToken;
const AUTH = { "x-anify-shell-internal-token": INTERNAL_TOKEN };
const THREAD_STARTED = { type: "thread.started", thread_id: "019d0000-0000-7000-8000-000000000001" } as ThreadEvent;
const TURN_COMPLETED = {
  type: "turn.completed",
  usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 },
} as ThreadEvent;

const apps: FastifyInstance[] = [];
afterEach(async () => { await Promise.all(apps.splice(0).map((app) => app.close())); });

describe("createServer internal API", () => {
  it("accepts a configured ten-minute run and rejects requests above that server limit", async () => {
    const { run } = start({ config: serverConfig({ runTimeoutMs: 600_000 }) });
    expect((await run({ runTimeoutMs: 600_000 })).statusCode).toBe(200);
    expect((await run({ runTimeoutMs: 600_001 })).statusCode).toBe(400);
  });

  it("requires the per-shard control token uniformly", async () => {
    const { app } = start();
    for (const headers of [{}, { "x-anify-shell-internal-token": "wrong-token" }]) {
      const response = await app.inject({ method: "GET", url: "/internal/ready", headers });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ code: "INTERNAL_AUTH_REQUIRED" });
    }
  });

  it("serves minimal readiness and streams internal run events", async () => {
    const { app, post, run } = start({ runner: fakeRunner(async function* () { yield THREAD_STARTED; yield TURN_COMPLETED; }) });

    const ready = await app.inject({ method: "GET", url: "/internal/ready", headers: AUTH });
    expect(ready.json()).toEqual({ ok: true, availablePlugins: ["anify-gm", "anify-lynn"] });
    expect((await post("plugin-context", { plugins: ["anify-gm"] })).json()).toEqual(pluginContext());

    const streamed = await run();
    expect(streamed.statusCode).toBe(200);
    expect(eventsOf(streamed)).toEqual([THREAD_STARTED, TURN_COMPLETED]);
    expect((await run({ anifyAuth: undefined })).statusCode).toBe(401);
  });

  it("rejects every malformed run request field before invoking Codex", async () => {
    const { run, post } = start({ runner: fakeRunner(() => { throw new Error("must not run"); }) });
    expect((await post("run-stream", undefined)).statusCode).toBe(400);

    for (const [field, ...values] of [
      ["uid", ""],
      ["runId", ""],
      ["codexThreadId", 42],
      ["thread", null],
      ["thread.uid", "", "u2"],
      ["thread.id", ""],
      ["thread.kind", "invalid"],
      ["thread.pluginKey", ""],
      ["thread.codexThreadId", 42],
      ["input", ""],
      ["nsfwEnabled", undefined, null, "true", 1],
      ["debug", null, "true", 1],
      ["pluginContext", null],
      ["pluginContext.key", "", "anify-lynn"],
      ["pluginContext.plugins", [], [""]],
      ["pluginContext.skills", [], [42]],
      ["anifyAuth", null],
      ["anifyAuth.firebaseIdToken", ""],
      ["anifyAuth.uid", "", "u2"],
    ] as Array<[string, ...unknown[]]>) {
      for (const value of values) {
        const body: Record<string, any> = internalRunPayload();
        const [outer, inner] = field.split(".") as [string, string?];
        if (inner) body[outer][inner] = value;
        else body[outer] = value;
        const response = await run(body);
        expect(response.statusCode, `${field}: ${JSON.stringify(value)}`).toBe(400);
        expect(response.json().error).toContain(field);
      }
    }
  });

  it("maps plugin and snapshot adapter failures to stable internal API errors", async () => {
    const snapshotBytes = Buffer.from("compressed");
    const descriptor = snapshotDescriptor(snapshotBytes.byteLength);
    let restored: { descriptor: SnapshotRestoreDescriptor; bytes: Buffer } | undefined;
    const { post } = start({
      pluginRuntime: {
        inspectPluginState: () => ({ availablePlugins: [] }),
        resolvePluginContext: () => { throw new Error("Unsupported plugin selection."); },
      },
      snapshots: {
        async exportSession(codexThreadId: string) {
          if (codexThreadId !== descriptor.codexThreadId) throw new SnapshotError("SNAPSHOT_ROLLOUT_NOT_FOUND");
          return { descriptor, stream: Readable.from(snapshotBytes), cleanup: async () => undefined };
        },
        async restoreSession(input: Readable, received: SnapshotRestoreDescriptor) {
          restored = { descriptor: received, bytes: Buffer.concat(await input.toArray()) };
        },
      } as SessionSnapshotService,
    });

    expect((await post("plugin-context", { plugins: ["unknown"] })).statusCode).toBe(400);

    const invalidExport = await post("sessions/export", {});
    expect(invalidExport.statusCode).toBe(400);
    expect(invalidExport.json()).toMatchObject({ code: "SNAPSHOT_REQUEST_INVALID" });

    const exported = await post("sessions/export", { codexThreadId: descriptor.codexThreadId });
    expect(exported.statusCode).toBe(200);
    expect(exported.rawPayload).toEqual(snapshotBytes);
    expect(exported.headers["x-anify-codex-thread-id"]).toBe(descriptor.codexThreadId);

    const missing = await post("sessions/export", { codexThreadId: "019d0000-0000-7000-8000-000000000002" });
    expect(missing.statusCode).toBe(422);
    expect(missing.json()).toMatchObject({ code: "SNAPSHOT_ROLLOUT_NOT_FOUND" });

    const gzip = { "content-type": "application/gzip" };
    const restore = await post("sessions/restore", snapshotBytes, {
      ...gzip,
      "content-length": String(snapshotBytes.byteLength),
      "x-anify-rollout-path": descriptor.relativeRolloutPath,
      "x-anify-codex-thread-id": descriptor.codexThreadId,
      "x-anify-sha256": descriptor.sha256,
      "x-anify-byte-length": String(descriptor.byteLength),
      "x-anify-gzip-sha256": descriptor.gzipSha256,
      "x-anify-snapshot-format": String(descriptor.formatVersion),
    });
    expect(restore.statusCode).toBe(204);
    expect(restored).toEqual({ descriptor, bytes: snapshotBytes });

    const invalidRestore = await post("sessions/restore", snapshotBytes, gzip);
    expect(invalidRestore.statusCode).toBe(422);
    expect(invalidRestore.json()).toMatchObject({ code: "SNAPSHOT_DESCRIPTOR_INVALID" });
  });

  it("cancels only through the explicit internal run cancellation endpoint", async () => {
    let observedSignal: AbortSignal | undefined;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const { post, run, failureLogs } = start({ runner: fakeRunner(async function* (_request, signal) {
      observedSignal = signal;
      markStarted();
      await new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve(), { once: true }));
      throw new Error("runner cancelled with secret details");
    }) });
    expect((await post("runs/missing/cancel")).statusCode).toBe(404);
    const streaming = run();
    await started;
    expect((await post("runs/run-1/cancel")).statusCode).toBe(202);

    expect((await streaming).body).toContain("RUN_CANCELLED");
    expect(observedSignal?.aborted).toBe(true);
    expect(failureLogs).toMatchObject([{ failureCode: "RUN_CANCELLED" }]);
  });

  it("preserves a redacted provider outage across later generic failure events", async () => {
    const { run, failureLogs } = start({ runner: fakeRunner(async function* () {
      yield {
        type: "error",
        error: { message: "unexpected status 502 Bad Gateway CODEX_API_KEY=sk-secret-value" },
      } as unknown as ThreadEvent;
      yield { type: "turn.failed" } as ThreadEvent;
      throw new Error("Codex Exec exited with code 1");
    }) });
    const response = await run();

    expect(eventsOf(response).map((event) => event.error.message)).toEqual(Array(3).fill("RUN_PROVIDER_UNAVAILABLE"));
    expect(failureLogs).toHaveLength(2);
    expect(failureLogs[0]).toMatchObject({
      failureCode: "RUN_PROVIDER_UNAVAILABLE",
      message: "unexpected status 502 Bad Gateway CODEX_API_KEY=[REDACTED_KEY]",
    });
    expect(response.body + JSON.stringify(failureLogs)).not.toContain("sk-secret-value");
  });

  it.each([
    [new Error("runner failed with sk-secret-value"), "runner failed with [REDACTED_KEY]"],
    [new CodexRunError("RUN_EXECUTION_FAILED", parseFailure("你是旅人的向导")), "invalid JSON"],
    [new CodexRunError("RUN_EXECUTION_FAILED", new Error("request to https://gateway.example/v1/chat?key=1 failed")), "request to [REDACTED_URL] failed"],
  ])("keeps keys, unread text and addresses out of the failure reason", async (error, reason) => {
    const { run, failureLogs } = start({ runner: fakeRunner(() => { throw error; }) });
    expect(eventsOf(await run())).toEqual([{ type: "turn.failed", error: { message: "RUN_EXECUTION_FAILED", reason } }]);
    expect(failureLogs).toMatchObject([{ code: "CODEX_RUN_FAILED", runId: "run-1", failureCode: "RUN_EXECUTION_FAILED", message: reason }]);
  });

  it("does not cancel a live run when a normal HTTP request body finishes", async () => {
    let observedSignal: AbortSignal | undefined;
    const { app } = start({ runner: fakeRunner(async function* (_request, signal) {
      observedSignal = signal;
      await new Promise((resolve) => setTimeout(resolve, 25));
      yield TURN_COMPLETED;
    }) });
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const response = await fetch(`${address}/internal/run-stream`, {
      method: "POST",
      headers: { ...AUTH, "content-type": "application/json" },
      body: JSON.stringify(internalRunPayload()),
    });

    expect(response.status).toBe(200);
    expect(JSON.parse(await response.text())).toEqual(TURN_COMPLETED);
    expect(observedSignal?.aborted).toBe(false);
  });

  it("stops Codex when the Shell that asked for the turn is gone", async () => {
    let observedSignal: AbortSignal | undefined;
    const { app } = start({ runner: fakeRunner(async function* (_request, signal) {
      observedSignal = signal;
      yield THREAD_STARTED;
      await new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve(), { once: true }));
    }) });
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const shell = new AbortController();
    const response = await fetch(`${address}/internal/run-stream`, {
      method: "POST",
      headers: { ...AUTH, "content-type": "application/json" },
      body: JSON.stringify(internalRunPayload()),
      signal: shell.signal,
    });
    expect(response.status).toBe(200);
    expect(observedSignal?.aborted).toBe(false);
    shell.abort();
    await vi.waitFor(() => expect(observedSignal?.aborted).toBe(true));
  });

  it("keeps a stopping container until the restored turn has run and its session is stored", async () => {
    const turns = new TurnDrain();
    const { app, post, run } = start({
      turns,
      runner: fakeRunner(async function* () { yield TURN_COMPLETED; }),
      snapshots: {
        restoreSession: async () => undefined,
        exportSession: async () => ({ descriptor: snapshotDescriptor(4), stream: Readable.from(["gzip"]), cleanup: async () => undefined }),
      } as unknown as SessionSnapshotService,
    });
    const restored = await app.inject({
      method: "POST", url: "/internal/sessions/restore", payload: "gzip",
      headers: { ...AUTH, ...exportHeaders(snapshotDescriptor(4)) },
    });
    expect(restored.statusCode).toBe(204);
    const drained = vi.fn();
    void turns.drained().then(drained);
    await delay(20);
    expect(drained).not.toHaveBeenCalled();
    expect((await run()).statusCode).toBe(200);
    await delay(20);
    expect(drained).not.toHaveBeenCalled();
    expect((await post("sessions/export", { codexThreadId: "thread" })).statusCode).toBe(200);
    await vi.waitFor(() => expect(drained).toHaveBeenCalled());
  });

  it("compares control tokens without exposing their shape", () => {
    expect(constantTimeTokenMatches(INTERNAL_TOKEN, INTERNAL_TOKEN)).toBe(true);
    expect(constantTimeTokenMatches(INTERNAL_TOKEN, `${INTERNAL_TOKEN}x`)).toBe(false);
    expect(constantTimeTokenMatches(INTERNAL_TOKEN, undefined)).toBe(false);
    expect(constantTimeTokenMatches(INTERNAL_TOKEN, [INTERNAL_TOKEN])).toBe(false);
  });
});

function start(options: Partial<CreateServerOptions> = {}) {
  const failureLogs: object[] = [];
  const app = createServer({
    config: serverConfig(),
    runner: fakeRunner(async function* () {}),
    pluginRuntime: {
      inspectPluginState: () => ({ availablePlugins: ["anify-gm", "anify-lynn"] }),
      resolvePluginContext: pluginContext,
    },
    reportRunFailure: (entry) => failureLogs.push(entry),
    ...options,
  });
  apps.push(app);
  const post = (path: string, payload?: object, headers: Record<string, string> = {}) =>
    app.inject({ method: "POST", url: `/internal/${path}`, headers: { ...AUTH, ...headers }, ...(payload ? { payload } : {}) });
  const run = (overrides: object = {}) => post("run-stream", { ...internalRunPayload(), ...overrides });
  return { app, post, run, failureLogs };
}

function fakeRunner(run: CodexRunner["run"]): CodexRunner {
  return { run } as CodexRunner;
}

const eventsOf = ({ body }: { body: string }) => body.trim().split("\n").map((line) => JSON.parse(line));

const pluginContext = () => ({ key: "anify-gm", plugins: ["anify-gm"], skills: ["anify-gm:anify-gm-adventure"] });

function internalRunPayload() {
  return {
    uid: "u1",
    runId: "run-1",
    codexThreadId: null,
    input: "hello",
    nsfwEnabled: false,
    pluginContext: pluginContext(),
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
    runTimeoutMs: serverConfig().runTimeoutMs,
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
