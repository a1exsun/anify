import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import type { StoredRunRecord } from "../src/shared/types.js";
import { baseRun, createRegistry, TOKEN_EXPIRES_AT, userMessage } from "./helpers/registry.js";

describe("DurableObjectRuntimeRegistry", () => {
  it.each([false, true])("retains the queued modes %s when claiming a run", (mode) => {
    const registry = createRegistry();
    const run = baseRun({ nsfwEnabled: mode, debug: !mode });
    registry.createQueuedRun(run, userMessage(run));
    expect(registry.getRun("run-1")).toMatchObject({ nsfwEnabled: mode, debug: !mode });
    registry.claimQueuedRun("run-1", false, "2026-01-01T00:00:01.000Z", TOKEN_EXPIRES_AT);
    expect(registry.getRun("run-1")).toMatchObject({ nsfwEnabled: mode, debug: !mode });
  });

  it("persists one stable per-shard internal control token", () => {
    const registry = createRegistry();
    expect(registry.getOrCreateInternalToken(() => "a".repeat(64))).toBe("a".repeat(64));
    expect(registry.getOrCreateInternalToken(() => "b".repeat(64))).toBe("a".repeat(64));
  });

  it("atomically creates a queued run with its thread and user message", () => {
    const registry = createRegistry();
    const run = baseRun();
    registry.createQueuedRun(run, userMessage(run));

    expect(registry.getThread("user-1", "gm:anify-gm:default")).toMatchObject({
      codexThreadId: null,
      sessionSnapshot: null,
    });
    expect(registry.getRunByIdempotencyKey("user-1", "base-run")?.runId).toBe("run-1");
    expect(registry.countActiveRuns()).toBe(1);
    expect(registry.listMessages("user-1", "gm:anify-gm:default", 10).messages).toMatchObject([
      { role: "user", content: "hello" },
    ]);
  });

  it("rolls back every queued-run write when the idempotency key already exists", () => {
    const registry = createRegistry();
    const original = runAt("run-1", "gm:anify-gm:default", "2026-01-01T00:00:00.000Z");
    registry.createQueuedRun(original, userMessage(original));
    const duplicate = {
      ...runAt("run-2", "gm:anify-gm:default", "2026-01-01T00:00:01.000Z"),
      idempotencyKey: original.idempotencyKey,
    };

    expect(() => registry.createQueuedRun(duplicate, userMessage(duplicate))).toThrow();

    expect(registry.getRun("run-2")).toBeNull();
    expect(registry.getThread("user-1", "gm:anify-gm:default")?.updatedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(registry.listMessages("user-1", "gm:anify-gm:default", 10).messages.map((message) => message.id))
      .toEqual(["user:run-1"]);
  });

  it("selects the newest active run and lists updated threads newest first", () => {
    const registry = createRegistry();
    const earlier = runAt("run-1", "gm:anify-gm:default", "2026-01-01T00:00:00.000Z");
    const later = runAt("run-2", "gm:second", "2026-01-01T00:00:01.000Z");
    const latest = runAt("run-3", "gm:anify-gm:default", "2026-01-01T00:00:02.000Z");
    for (const run of [earlier, later, latest]) {
      registry.createQueuedRun(run, userMessage(run));
    }

    expect(registry.listThreads("user-1").map((thread) => thread.id)).toEqual([
      "gm:anify-gm:default",
      "gm:second",
    ]);
    expect(registry.getActiveRunForThread("user-1", "gm:anify-gm:default")?.runId).toBe("run-3");
    expect(registry.getActiveNewRunForPluginContext("user-1", "anify-gm")?.runId).toBe("run-3");

    registry.failRun("run-3", "TEST_FAILURE", "2026-01-01T00:00:03.000Z");
    expect(registry.getActiveRunForThread("user-1", "gm:anify-gm:default")?.runId).toBe("run-1");
    expect(registry.getActiveNewRunForPluginContext("user-1", "anify-gm")?.runId).toBe("run-2");
  });

  it("marks a queued run as enqueued and records one terminal failure", () => {
    const registry = createRegistry();
    registry.createQueuedRun(baseRun(), userMessage(baseRun()));

    expect(registry.markRunEnqueued("missing", "2026-01-01T00:00:01.000Z")).toBeNull();
    expect(registry.markRunEnqueued("run-1", "2026-01-01T00:00:01.000Z")).toMatchObject({
      enqueuedAt: "2026-01-01T00:00:01.000Z",
      updatedAt: "2026-01-01T00:00:01.000Z",
    });
    const failed = registry.failRun("run-1", "CONTAINER_FAILED", "2026-01-01T00:00:02.000Z");

    expect(failed?.run).toMatchObject({
      status: "failed",
      error: "CONTAINER_FAILED",
      engineBearerToken: null,
      engineBearerExpiresAt: null,
      completedAt: "2026-01-01T00:00:02.000Z",
    });
    expect(failed?.events.map((event) => event.event.type)).toEqual(["run.failed"]);
    expect(registry.markRunEnqueued("run-1", "2026-01-01T00:00:03.000Z")?.enqueuedAt)
      .toBe("2026-01-01T00:00:01.000Z");
    expect(registry.failRun("run-1", "SECOND_FAILURE", "2026-01-01T00:00:04.000Z")?.events)
      .toEqual([]);
  });

  it("creates idempotent messages with stable cursor pagination", () => {
    const registry = createRegistry();
    const first = { ...runAt("run-1", "gm:anify-gm:default", "2026-01-01T00:00:01.000Z"), input: "first" };
    const second = { ...runAt("run-2", "gm:anify-gm:default", "2026-01-01T00:00:02.000Z"), input: "second" };
    const repeated = runAt("run-3", "gm:anify-gm:default", "2026-01-01T00:00:03.000Z");

    registry.createQueuedRun(first, userMessage(first));
    registry.createQueuedRun(second, userMessage(second));
    registry.createQueuedRun(repeated, { ...userMessage(first), content: "must-not-replace" });

    const latest = registry.listMessages("user-1", "gm:anify-gm:default", 1);
    expect(latest).toMatchObject({
      messages: [{ id: "user:run-2", content: "second" }],
      nextCursor: "2",
    });
    expect(registry.listMessages("user-1", "gm:anify-gm:default", 1, Number(latest.nextCursor)).messages)
      .toMatchObject([{ id: "user:run-1", content: "first" }]);
  });

  it("claims at most once in one isolate and fails closed for a stale running run", () => {
    const registry = createRegistry();
    registry.createQueuedRun(baseRun(), userMessage(baseRun()));

    const claimed = registry.claimQueuedRun("run-1", false, "2026-01-01T00:00:01.000Z", TOKEN_EXPIRES_AT);
    expect(claimed.kind).toBe("execute");
    expect(registry.getRun("run-1")?.status).toBe("running");
    expect(registry.claimQueuedRun("run-1", true, "2026-01-01T00:00:02.000Z", TOKEN_EXPIRES_AT).kind).toBe("noop");

    const interrupted = registry.claimQueuedRun("run-1", false, "2026-01-01T00:00:03.000Z", TOKEN_EXPIRES_AT);
    expect(interrupted.kind).toBe("interrupted");
    expect(registry.getRun("run-1")).toMatchObject({
      status: "failed",
      error: "RUN_INTERRUPTED",
      engineBearerToken: null,
    });
    expect(registry.getEventsAfter("run-1", 0).map((event) => event.event.type)).toEqual([
      "run.started",
      "run.failed",
    ]);
  });

  it("requires the queued bearer expiry to cover the complete execution envelope", () => {
    const exact = createRegistry();
    exact.createQueuedRun(baseRun(), userMessage(baseRun()));
    expect(exact.claimQueuedRun("run-1", false, "2026-01-01T00:00:01.000Z", TOKEN_EXPIRES_AT).kind)
      .toBe("execute");

    const short = createRegistry();
    short.createQueuedRun(baseRun({ engineBearerExpiresAt: TOKEN_EXPIRES_AT - 1 }), userMessage(baseRun()));
    const rejected = short.claimQueuedRun("run-1", false, "2026-01-01T00:00:01.000Z", TOKEN_EXPIRES_AT);
    expect(rejected.kind).toBe("interrupted");
    expect(short.getRun("run-1")).toMatchObject({
      status: "failed",
      error: "RUN_AUTH_EXPIRED",
      engineBearerToken: null,
      engineBearerExpiresAt: null,
    });
  });

  it("refreshes both the token and its verified expiry only while queued", () => {
    const registry = createRegistry();
    registry.createQueuedRun(baseRun({ engineBearerExpiresAt: 1 }), userMessage(baseRun()));

    registry.refreshQueuedRunToken("run-1", "fresh-token", TOKEN_EXPIRES_AT);
    expect(registry.getRun("run-1")).toMatchObject({
      engineBearerToken: "fresh-token",
      engineBearerExpiresAt: TOKEN_EXPIRES_AT,
    });
    expect(registry.claimQueuedRun("run-1", false, "2026-01-01T00:00:01.000Z", TOKEN_EXPIRES_AT).kind)
      .toBe("execute");
    registry.refreshQueuedRunToken("run-1", "too-late", TOKEN_EXPIRES_AT + 1);
    expect(registry.getRun("run-1")?.engineBearerToken).toBe("fresh-token");
  });

  it("commits snapshot pointer, messages, and completion events together", () => {
    const registry = createRegistry();
    const run = baseRun();
    registry.createQueuedRun(run, userMessage(run));
    registry.claimQueuedRun(run.runId, false, "2026-01-01T00:00:01.000Z", TOKEN_EXPIRES_AT);
    const snapshot = {
      objectKey: "session-snapshots/hash.jsonl.gz",
      relativeRolloutPath: "sessions/2026/01/01/rollout-2026-01-01T00-00-00-019d0000-0000-7000-8000-000000000001.jsonl",
      codexThreadId: "019d0000-0000-7000-8000-000000000001",
      sourceRunId: run.runId,
      sha256: "a".repeat(64),
      byteLength: 100,
      formatVersion: 1 as const,
    };
    const result = registry.completeRun({
      runId: run.runId,
      codexThreadId: snapshot.codexThreadId,
      snapshot,
      finalResponse: "done",
      usage: null,
      assistantMessages: [{ id: "message-1", text: "done" }],
      completedAt: "2026-01-01T00:00:02.000Z",
    });

    expect(result.kind).toBe("committed");
    expect(registry.getRun(run.runId)).toMatchObject({
      status: "completed",
      engineBearerToken: null,
      thread: { sessionSnapshot: snapshot },
    });
    expect(registry.getEventsAfter(run.runId, 0).map((event) => event.event.type)).toEqual([
      "run.started",
      "message.completed",
      "run.completed",
    ]);
    expect(registry.listMessages("user-1", "gm:anify-gm:default", 10).messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
    ]);
  });

  it("completes a run without a stored session", () => {
    const registry = createRegistry();
    const run = baseRun();
    registry.createQueuedRun(run, userMessage(run));
    registry.claimQueuedRun(run.runId, false, "2026-01-01T00:00:01.000Z", TOKEN_EXPIRES_AT);
    registry.completeRun({
      runId: run.runId, codexThreadId: null, snapshot: null, finalResponse: "done", usage: null,
      assistantMessages: [{ id: "message-1", text: "done" }], completedAt: "2026-01-01T00:00:02.000Z",
    });

    expect(registry.getRun(run.runId)).toMatchObject({ status: "completed", codexThreadId: null, thread: { sessionSnapshot: null } });
    expect(registry.listUserSnapshotObjectKeys(run.uid)).toEqual([]);
  });

  it("cancellation wins the snapshot commit race and clears the bearer", () => {
    const registry = createRegistry();
    const run = baseRun();
    registry.createQueuedRun(run, userMessage(run));
    registry.claimQueuedRun(run.runId, false, "2026-01-01T00:00:01.000Z", TOKEN_EXPIRES_AT);
    registry.cancelRun(run.runId, "2026-01-01T00:00:02.000Z");

    expect(registry.getRun(run.runId)).toMatchObject({
      status: "cancelled",
      engineBearerToken: null,
      thread: { sessionSnapshot: null },
    });
  });

  it("purges one user's threads, runs, events, messages, and snapshot pointers", () => {
    const registry = createRegistry();
    const internalToken = registry.getOrCreateInternalToken(() => "a".repeat(64));
    const completedRun = baseRun();
    registry.createQueuedRun(completedRun, userMessage(completedRun));
    registry.claimQueuedRun(
      completedRun.runId,
      false,
      "2026-01-01T00:00:01.000Z",
      TOKEN_EXPIRES_AT,
    );
    const snapshot = {
      objectKey: "session-snapshots/user-1.jsonl.gz",
      relativeRolloutPath: "sessions/2026/01/01/user-1.jsonl",
      codexThreadId: "019d0000-0000-7000-8000-000000000001",
      sourceRunId: completedRun.runId,
      sha256: "a".repeat(64),
      byteLength: 100,
      formatVersion: 1 as const,
    };
    registry.completeRun({
      runId: completedRun.runId,
      codexThreadId: snapshot.codexThreadId,
      snapshot,
      finalResponse: "done",
      usage: null,
      assistantMessages: [{ id: "assistant-1", text: "done" }],
      completedAt: "2026-01-01T00:00:02.000Z",
    });
    const activeRun = runAt("run-2", "gm:second", "2026-01-01T00:00:03.000Z");
    registry.createQueuedRun(activeRun, userMessage(activeRun));

    const retainedBase = runAt("run-other", "gm:other", "2026-01-01T00:00:04.000Z");
    const retainedRun = {
      ...retainedBase,
      uid: "user-2",
      thread: { ...retainedBase.thread, uid: "user-2" },
    };
    registry.createQueuedRun(retainedRun, userMessage(retainedRun));

    expect(registry.listActiveRuns("user-1").map((run) => run.runId)).toEqual(["run-2"]);
    expect(registry.listUserSnapshotObjectKeys("user-1")).toEqual([snapshot.objectKey]);

    registry.purgeUserData("user-1");

    expect(registry.listThreads("user-1")).toEqual([]);
    expect(registry.getRun("run-1")).toBeNull();
    expect(registry.getRun("run-2")).toBeNull();
    expect(registry.getEventsAfter("run-1", 0)).toEqual([]);
    expect(registry.listMessages("user-1", "gm:anify-gm:default", 10).messages).toEqual([]);
    expect(registry.getRun("run-other")).toMatchObject({ uid: "user-2", status: "queued" });
    expect(registry.listThreads("user-2").map((thread) => thread.id)).toEqual(["gm:other"]);
    expect(registry.listMessages("user-2", "gm:other", 10).messages).toHaveLength(1);
    expect(registry.getOrCreateInternalToken(() => "b".repeat(64))).toBe(internalToken);
  });

  it("appends and replays events after a sequence id", () => {
    const registry = createRegistry();
    registry.appendEvent("run-1", {
      type: "run.started",
      data: {
        version: 1,
        runId: "run-1",
        threadId: "gm:anify-gm:default",
        status: "running",
        startedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    registry.appendEvent("run-1", {
      type: "message.completed",
      data: { version: 1, runId: "run-1", messageId: "message-1", text: "hello" },
    });
    expect(registry.getEventsAfter("run-1", 1)).toMatchObject([
      { seq: 2, event: { type: "message.completed" } },
    ]);
  });
});

describe("DurableObjectRuntimeRegistry schema", () => {
  it("preserves current-schema records when a new registry instance starts", () => {
    const database = new DatabaseSync(":memory:");
    const first = createRegistry(database);
    first.createQueuedRun(baseRun({ nsfwEnabled: true, debug: true }), userMessage(baseRun()));

    const restarted = createRegistry(database);

    expect(restarted.getRun("run-1")).toMatchObject({
      uid: "user-1",
      status: "queued",
      nsfwEnabled: true,
      debug: true,
    });
    expect(restarted.listMessages("user-1", "gm:anify-gm:default", 10).messages).toMatchObject([
      { role: "user", content: "hello" },
    ]);
    database.close();
  });

  it.each([4, 5])("upgrades schema version %s without losing queued runs, messages, or idempotency", (version) => {
    const database = new DatabaseSync(":memory:");
    const first = createRegistry(database);
    const oldFingerprint = { input: "hello", pluginKey: "anify-gm", thread: null, ...(version === 5 ? { nsfwEnabled: false } : {}) };
    const run = baseRun({ idempotencyFingerprint: JSON.stringify(oldFingerprint) });
    first.createQueuedRun(run, userMessage(run));
    database.exec("ALTER TABLE runs DROP COLUMN debug");
    if (version === 4) database.exec("ALTER TABLE runs DROP COLUMN nsfw_enabled");
    database.prepare("UPDATE shell_schema SET version = ?").run(version);

    const upgraded = createRegistry(database);
    expect(upgraded.getRun("run-1")).toMatchObject({
      status: "queued", nsfwEnabled: false, debug: false,
      idempotencyFingerprint: JSON.stringify({ ...oldFingerprint, nsfwEnabled: false, debug: false }),
    });
    expect(upgraded.listMessages("user-1", "gm:anify-gm:default", 10).messages[0]?.content).toBe("hello");
    expect(createRegistry(database).getRun("run-1")).toEqual(upgraded.getRun("run-1"));
    database.close();
  });

  it.each([3, 7])("rejects schema version %s without deleting existing data", (version) => {
    const database = new DatabaseSync(":memory:");
    database.exec(`
      CREATE TABLE shell_schema (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
      CREATE TABLE preserved_data (value TEXT NOT NULL);
      INSERT INTO preserved_data(value) VALUES ('keep-me');
    `);
    database.prepare("INSERT INTO shell_schema(version, applied_at) VALUES (?, ?)")
      .run(version, "2026-01-01T00:00:00.000Z");

    expect(() => createRegistry(database)).toThrow(`Unsupported Shell schema version ${version}.`);
    expect(database.prepare("SELECT value FROM preserved_data").get()).toEqual({ value: "keep-me" });
    database.close();
  });
});

function runAt(runId: string, threadId: string, timestamp: string): StoredRunRecord {
  const base = baseRun();
  return baseRun({
    runId,
    createdNewThread: true,
    idempotencyKey: `request-${runId}`,
    idempotencyFingerprint: `fingerprint-${runId}`,
    createdAt: timestamp,
    updatedAt: timestamp,
    thread: {
      ...base.thread,
      id: threadId,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  });
}
