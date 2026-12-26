import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import type { StoredRunRecord } from "../src/shared/types.js";
import { baseRun, createRegistry, TOKEN_EXPIRES_AT, userMessage } from "./helpers/registry.js";

describe("DurableObjectRuntimeRegistry", () => {
  it("persists one stable per-shard internal control token, also when the player deletes everything", () => {
    const registry = createRegistry();
    expect(registry.getOrCreateInternalToken(() => "a".repeat(64))).toBe("a".repeat(64));
    registry.purgeUserData("user-1");
    expect(registry.getOrCreateInternalToken(() => "b".repeat(64))).toBe("a".repeat(64));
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

  it("records one terminal failure", () => {
    const registry = createRegistry();
    registry.createQueuedRun(baseRun(), userMessage(baseRun()));

    const failed = registry.failRun("run-1", "CONTAINER_FAILED", "2026-01-01T00:00:02.000Z");

    expect(failed?.run).toMatchObject({
      status: "failed",
      error: "CONTAINER_FAILED",
      engineBearerToken: null,
      engineBearerExpiresAt: null,
      completedAt: "2026-01-01T00:00:02.000Z",
    });
    expect(failed?.events.map((event) => event.event.type)).toEqual(["run.failed"]);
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

  it.each(["older", "newer"])("starts empty from an %s schema version and keeps the internal token", (age) => {
    const database = new DatabaseSync(":memory:");
    const first = createRegistry(database);
    const token = first.getOrCreateInternalToken(() => "t".repeat(32));
    first.createQueuedRun(baseRun(), userMessage(baseRun()));
    database.exec("ALTER TABLE runs RENAME COLUMN debug TO other");
    database.exec(`UPDATE shell_schema SET version = version ${age === "older" ? "- 1" : "+ 1"}`);

    const reset = createRegistry(database);
    expect(reset.getRun("run-1")).toBeNull();
    expect(reset.listThreads("user-1")).toEqual([]);
    expect(reset.listMessages("user-1", "gm:anify-gm:default", 10).messages).toEqual([]);
    expect(reset.getOrCreateInternalToken(() => "n".repeat(32))).toBe(token);

    reset.createQueuedRun(baseRun(), userMessage(baseRun()));
    expect(createRegistry(database).getRun("run-1")).toMatchObject({ status: "queued" });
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
