import type { ThreadEvent } from "@openai/codex-sdk";
import { createHash } from "node:crypto";
import { vi } from "vitest";
import { CodexShellCore, type ShellCoreConfig } from "../../src/core/shellCore.js";
import { createPluginContext } from "../../src/shared/pluginContext.js";
import type { QueuedRunMessage } from "../../src/shared/types.js";
import { createRegistry } from "./registry.js";

type RouteHandler = (input: string, init?: RequestInit) => Promise<Response> | Response;

class FakeContainer {
  readonly calls: Array<{ input: string; init?: RequestInit }> = [];
  runEvents: ThreadEvent[] = defaultRunEvents();
  runResponseStatus = 200;
  runRawBody: string | null = null;
  readyResponse = Response.json({ ok: true, availablePlugins: availablePlugins() });
  private readonly handlers = new Map<string, RouteHandler>();

  setHandler(path: string, handler: RouteHandler): void {
    this.handlers.set(path, handler);
  }

  resetHandler(path: string): void {
    this.handlers.delete(path);
  }

  /** Leaves the next runs open until the test closes or breaks their stream, or the run is cancelled. */
  openRunStream() {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    let start!: () => void;
    const stream = {
      started: new Promise<void>((resolve) => { start = resolve; }),
      aborted: false,
      emit: (...events: ThreadEvent[]) => controller.enqueue(new TextEncoder().encode(events.map((event) => `${JSON.stringify(event)}\n`).join(""))),
      close: () => controller.close(),
      error: (error: Error) => controller.error(error),
    };
    this.setHandler("/internal/run-stream", (_input, init) => new Response(new ReadableStream<Uint8Array>({
      start(value) {
        controller = value;
        init?.signal?.addEventListener("abort", () => {
          stream.aborted = true;
          value.error(new Error("cancelled"));
        });
        start();
      },
    })));
    return stream;
  }

  async fetch(input: string, init?: RequestInit): Promise<Response> {
    this.calls.push({ input, init });
    const path = new URL(input).pathname;
    const handler = this.handlers.get(path);
    if (handler) return handler(input, init);
    if (path === "/internal/ready") return this.readyResponse.clone();
    if (path === "/internal/plugin-context") {
      try {
        const body = JSON.parse(String(init?.body ?? "{}"));
        return Response.json(createPluginContext(body.plugins, availablePlugins()));
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
      }
    }
    if (path === "/internal/run-stream") {
      return new Response(this.runRawBody ?? `${this.runEvents.map((event) => JSON.stringify(event)).join("\n")}\n`, {
        status: this.runResponseStatus,
        headers: { "content-type": "application/x-ndjson" },
      });
    }
    if (path === "/internal/sessions/export") {
      const request = JSON.parse(String(init?.body ?? "{}")) as { codexThreadId?: string };
      const codexThreadId = request.codexThreadId ?? "019d0000-0000-7000-8000-000000000001";
      const bytes = new TextEncoder().encode("fake-gzip");
      const hash = createHash("sha256").update(bytes).digest("hex");
      return new Response(bytes, {
        headers: {
          "content-type": "application/gzip",
          "content-length": String(bytes.byteLength),
          "x-anify-rollout-path": `sessions/2026/07/10/rollout-2026-07-10T00-00-00-${codexThreadId}.jsonl`,
          "x-anify-codex-thread-id": codexThreadId,
          "x-anify-sha256": "a".repeat(64),
          "x-anify-byte-length": "1024",
          "x-anify-gzip-sha256": hash,
          "x-anify-snapshot-format": "1",
        },
      });
    }
    if (path === "/internal/sessions/restore") return new Response(null, { status: 204 });
    if (path.endsWith("/cancel")) return Response.json({ status: "cancelling" }, { status: 202 });
    return new Response("not found", { status: 404 });
  }

  runPayloads(): unknown[] {
    return this.calls
      .filter((call) => new URL(call.input).pathname === "/internal/run-stream")
      .map((call) => JSON.parse(String(call.init?.body)));
  }

  countCalls(path: string): number {
    return this.calls.filter((call) => new URL(call.input).pathname === path).length;
  }
}

class FakeSnapshotBucket {
  private readonly objects = new Map<string, { bytes: Uint8Array; customMetadata: Record<string, string> }>();

  async head(key: string): Promise<R2Object | null> {
    const stored = this.objects.get(key);
    return stored ? fakeR2Object(key, stored) : null;
  }

  async get(key: string): Promise<R2ObjectBody | null> {
    const stored = this.objects.get(key);
    if (!stored) return null;
    return {
      ...fakeR2Object(key, stored),
      body: new Response(stored.bytes).body as ReadableStream,
      bodyUsed: false,
      arrayBuffer: async () => stored.bytes.buffer,
      bytes: async () => stored.bytes,
      text: async () => new TextDecoder().decode(stored.bytes),
      json: async <T>() => JSON.parse(new TextDecoder().decode(stored.bytes)) as T,
      blob: async () => new Blob([stored.bytes]),
    } as R2ObjectBody;
  }

  async put(key: string, value: ReadableStream | ArrayBuffer | ArrayBufferView | string | null | Blob, options?: R2PutOptions): Promise<R2Object | null> {
    if (this.objects.has(key) && options?.onlyIf) return null;
    const bytes = value instanceof ReadableStream
      ? new Uint8Array(await new Response(value).arrayBuffer())
      : typeof value === "string"
        ? new TextEncoder().encode(value)
        : value instanceof Blob
          ? new Uint8Array(await value.arrayBuffer())
          : value instanceof ArrayBuffer
            ? new Uint8Array(value)
            : value && ArrayBuffer.isView(value)
              ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
              : new Uint8Array();
    const stored = { bytes, customMetadata: options?.customMetadata ?? {} };
    this.objects.set(key, stored);
    return fakeR2Object(key, stored);
  }

  async delete(key: string | string[]): Promise<void> {
    for (const candidate of Array.isArray(key) ? key : [key]) this.objects.delete(candidate);
  }

  keys(): string[] {
    return [...this.objects.keys()];
  }

  tamperMetadata(key: string, changes: Record<string, string>): void {
    const stored = this.objects.get(key);
    if (!stored) throw new Error(`Snapshot ${key} not found.`);
    stored.customMetadata = { ...stored.customMetadata, ...changes };
  }
}

function fakeR2Object(
  key: string,
  stored: { bytes: Uint8Array; customMetadata: Record<string, string> },
): R2Object {
  return {
    key,
    version: "1",
    size: stored.bytes.byteLength,
    etag: "etag",
    httpEtag: '"etag"',
    checksums: {},
    uploaded: new Date(),
    customMetadata: stored.customMetadata,
    storageClass: "Standard",
    writeHttpMetadata() {},
  } as R2Object;
}

export function createCoreHarness({ assertModelProvider = () => undefined, ...overrides }: Partial<ShellCoreConfig> & { assertModelProvider?: () => void } = {}) {
  const registry = createRegistry();
  const container = new FakeContainer();
  const snapshots = new FakeSnapshotBucket();
  const pending: Promise<void>[] = [];
  const queued: QueuedRunMessage[] = [];
  let nextId = 1;
  let queueFailures = 0;
  let beforeEnqueueEnds: ((message: QueuedRunMessage) => Promise<void>) | undefined;
  let core: CodexShellCore;
  const config: ShellCoreConfig = {
    firebaseProjectId: "demo-project",
    maxConcurrency: 2,
    runTimeoutMs: 270_000,
    queueExecutionTimeoutMs: 300_000,
    heartbeatIntervalMs: 15_000,
    snapshotMaxBytes: 16 * 1024 * 1024,
    ...overrides,
  };
  core = new CodexShellCore({
    registry,
    getConfig: () => config,
    assertModelProvider,
    auth: {
      verify: async (authorization) => {
        if (!authorization?.startsWith("Bearer ")) {
          const error = new Error("Missing bearer token.") as Error & { statusCode: number };
          error.statusCode = 401;
          throw error;
        }
        const token = authorization.slice("Bearer ".length);
        return {
          uid: token,
          firebaseIdToken: token,
          firebaseIdTokenExpiresAt: Math.floor(Date.now() / 1000) + 3600,
        };
      },
    },
    container,
    queue: {
      send: async (message) => {
        if (queueFailures > 0) {
          queueFailures -= 1;
          throw new Error("simulated enqueue failure");
        }
        queued.push(message);
        const task = Promise.resolve().then(() => core.executeQueuedRun(message.runId));
        pending.push(task);
        await beforeEnqueueEnds?.(message);
      },
    },
    snapshots,
    shardForUid: async () => `user-${"a".repeat(64)}`,
    internalToken: "internal-test-token-0123456789abcdef",
    randomUUID: () => `run-${nextId++}`,
  });

  const drain = async () => { await Promise.allSettled(pending); };
  return {
    core,
    registry,
    container,
    snapshots,
    pending,
    queued,
    config,
    failNextEnqueues(count = 1) {
      queueFailures += count;
    },
    beforeEnqueueEnds(callback: (message: QueuedRunMessage) => Promise<void>) {
      beforeEnqueueEnds = callback;
    },
    drain,
    /** Sends a message and waits for the end of its run. */
    async send(body: unknown, uid?: string, idempotencyKey?: string) {
      const response = await core.fetch(jsonRequest("/v1/runs", body, uid, idempotencyKey));
      await drain();
      return response;
    },
  };
}

function availablePlugins(): string[] {
  return ["anify-gm", "anify-lynn", "anify-thera", "anify-lyra"];
}

export function runBody(input: string, plugins: string[] = ["anify-gm"]) {
  return { input, plugins };
}

export function jsonRequest(path: string, body: unknown, uid = "user-1", idempotencyKey = testIdempotencyKey(body)): Request {
  return new Request(`http://shell.test${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${uid}`,
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

export function authedGet(path: string, uid = "user-1", headers: HeadersInit = {}): Request {
  return new Request(`http://shell.test${path}`, {
    headers: { authorization: `Bearer ${uid}`, ...headers },
  });
}

export function authedDelete(path: string, uid = "user-1"): Request {
  return new Request(`http://shell.test${path}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${uid}` },
  });
}

export function defaultRunEvents(): ThreadEvent[] {
  return [
    { type: "thread.started", thread_id: "019d0000-0000-7000-8000-000000000001" } satisfies ThreadEvent,
    { type: "item.updated", item: { id: "message-1", type: "agent_message", text: "do" } } satisfies ThreadEvent,
    { type: "item.completed", item: { id: "message-1", type: "agent_message", text: "done" } } satisfies ThreadEvent,
    {
      type: "turn.completed",
      usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 2, reasoning_output_tokens: 0 },
    } satisfies ThreadEvent,
  ];
}

/** Silences console.error and returns the lines written since then. */
export function captureErrors() {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => {
    const lines = log.mock.calls.map(([line]) => JSON.parse(line as string));
    log.mockRestore();
    return lines;
  };
}

function testIdempotencyKey(body: unknown): string {
  const value = typeof body === "string" ? body : JSON.stringify(body);
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `test-${(hash >>> 0).toString(16)}`;
}
