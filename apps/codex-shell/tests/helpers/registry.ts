import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { StoredRunRecord } from "../../src/shared/types.js";
import { DurableObjectRuntimeRegistry } from "../../src/worker/registry.js";

export const TOKEN_EXPIRES_AT = 4_102_444_800;

/** The registry of the product on an SQLite database in memory. */
export function createRegistry(database = new DatabaseSync(":memory:")): DurableObjectRuntimeRegistry {
  const storage = {
    sql: {
      exec(query: string, ...bindings: unknown[]) {
        const statement = database.prepare(query);
        const rows = statement.all(...bindings as SQLInputValue[]) as Record<string, unknown>[];
        return { toArray: () => rows };
      },
    },
    transactionSync<T>(callback: () => T): T {
      database.exec("BEGIN IMMEDIATE");
      try {
        const result = callback();
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const registry = new DurableObjectRuntimeRegistry(storage);
  registry.ensureSchema();
  return registry;
}

export function baseRun(overrides: Partial<StoredRunRecord> = {}): StoredRunRecord {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    runId: "run-1",
    uid: "user-1",
    pluginContext: {
      key: "anify-gm",
      plugins: ["anify-gm"],
      skills: ["anify-gm:anify-gm-adventure"],
    },
    thread: {
      uid: "user-1",
      id: "gm:anify-gm:default",
      kind: "gm",
      pluginKey: "anify-gm",
      codexThreadId: null,
      sessionSnapshot: null,
      createdAt: now,
      updatedAt: now,
    },
    status: "queued",
    codexThreadId: null,
    input: "hello",
    nsfwEnabled: false,
    debug: false,
    idempotencyKey: "base-run",
    idempotencyFingerprint: "base-run",
    createdNewThread: false,
    enqueuedAt: null,
    engineBearerToken: "firebase-token",
    engineBearerExpiresAt: TOKEN_EXPIRES_AT,
    finalResponse: null,
    usage: null,
    error: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    ...overrides,
  };
}

export function userMessage(run: StoredRunRecord) {
  return {
    id: `user:${run.runId}`,
    uid: run.uid,
    runId: run.runId,
    threadId: run.thread.id,
    role: "user" as const,
    content: run.input,
    createdAt: run.createdAt,
  };
}
