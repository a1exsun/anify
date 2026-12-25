import type {
  CompleteRunInput,
  CompletionMutationResult,
  RunClaimResult,
  RuntimeRegistry,
  TerminalMutationResult,
} from "../core/runtimeRegistry.js";
import type {
  MessagePage,
  PublicRunEvent,
  RunStatus,
  SessionSnapshotPointer,
  ShellThread,
  ShellThreadKind,
  StoredMessage,
  StoredRunEvent,
  StoredRunRecord,
} from "../shared/types.js";

type SqlStorage = {
  exec(query: string, ...bindings: unknown[]): {
    toArray(): Record<string, unknown>[];
  };
};

type TransactionalStorage = {
  sql: SqlStorage;
  transactionSync<T>(callback: () => T): T;
};

const SCHEMA_VERSION = 6;
const INTERNAL_TOKEN_KEY = "internal_control_token";

export class DurableObjectRuntimeRegistry implements RuntimeRegistry {
  private initialized = false;
  private readonly sql: SqlStorage;

  constructor(private readonly storage: TransactionalStorage) {
    this.sql = storage.sql;
  }

  ensureSchema(): void {
    if (this.initialized) {
      return;
    }

    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS shell_schema (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      )
    `);
    const version = Number(
      this.sql.exec("SELECT MAX(version) AS version FROM shell_schema").toArray()[0]?.version ?? 0,
    );
    if (![0, 4, 5, SCHEMA_VERSION].includes(version)) {
      throw new Error(`Unsupported Shell schema version ${version}.`);
    }

    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS shell_internal (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS threads (
        uid TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        thread_kind TEXT NOT NULL,
        plugin_key TEXT NOT NULL,
        codex_thread_id TEXT,
        session_snapshot_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (uid, thread_id)
      )
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS runs (
        run_id TEXT PRIMARY KEY,
        uid TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        thread_kind TEXT NOT NULL,
        plugin_key TEXT NOT NULL,
        plugins_json TEXT NOT NULL,
        skills_json TEXT NOT NULL,
        status TEXT NOT NULL,
        codex_thread_id TEXT,
        session_snapshot_json TEXT,
        input TEXT NOT NULL,
        nsfw_enabled INTEGER NOT NULL DEFAULT 0 CHECK (nsfw_enabled IN (0, 1)),
        debug INTEGER NOT NULL DEFAULT 0 CHECK (debug IN (0, 1)),
        idempotency_key TEXT NOT NULL,
        idempotency_fingerprint TEXT NOT NULL,
        created_new_thread INTEGER NOT NULL,
        enqueued_at TEXT,
        engine_bearer_token TEXT,
        engine_bearer_expires_at INTEGER,
        final_response TEXT,
        usage_json TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT,
        UNIQUE(uid, idempotency_key)
      )
    `);
    this.sql.exec(`
      CREATE INDEX IF NOT EXISTS idx_runs_uid_thread_status
      ON runs(uid, thread_id, status)
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS run_events (
        run_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        event_name TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (run_id, seq)
      )
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        message_id TEXT NOT NULL UNIQUE,
        uid TEXT NOT NULL,
        run_id TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `);
    this.sql.exec(`
      CREATE INDEX IF NOT EXISTS idx_messages_uid_thread_sequence
      ON messages(uid, thread_id, sequence DESC)
    `);
    if (version === 4 || version === 5) {
      this.storage.transactionSync(() => {
        if (version === 4) {
          this.sql.exec("ALTER TABLE runs ADD COLUMN nsfw_enabled INTEGER NOT NULL DEFAULT 0 CHECK (nsfw_enabled IN (0, 1))");
          this.sql.exec(
            "UPDATE runs SET idempotency_fingerprint = json_set(idempotency_fingerprint, '$.nsfwEnabled', json('false'))",
          );
        }
        this.sql.exec("ALTER TABLE runs ADD COLUMN debug INTEGER NOT NULL DEFAULT 0 CHECK (debug IN (0, 1))");
        this.sql.exec(
          "UPDATE runs SET idempotency_fingerprint = json_set(idempotency_fingerprint, '$.debug', json('false'))",
        );
        this.sql.exec("INSERT INTO shell_schema(version, applied_at) VALUES (?, ?)", SCHEMA_VERSION, new Date().toISOString());
      });
    } else if (version === 0) {
      this.sql.exec(
        "INSERT INTO shell_schema(version, applied_at) VALUES (?, ?)",
        SCHEMA_VERSION,
        new Date().toISOString(),
      );
    }
    this.initialized = true;
  }

  getOrCreateInternalToken(randomToken: () => string): string {
    return this.storage.transactionSync(() => {
      const existing = this.sql
        .exec("SELECT value FROM shell_internal WHERE key = ? LIMIT 1", INTERNAL_TOKEN_KEY)
        .toArray()[0]?.value;
      if (typeof existing === "string" && existing.length >= 32) {
        return existing;
      }
      const token = randomToken();
      this.sql.exec(
        "INSERT OR REPLACE INTO shell_internal(key, value) VALUES (?, ?)",
        INTERNAL_TOKEN_KEY,
        token,
      );
      return token;
    });
  }

  getThread(uid: string, threadId: string): ShellThread | null {
    return rowToThread(
      this.sql.exec("SELECT * FROM threads WHERE uid = ? AND thread_id = ? LIMIT 1", uid, threadId)
        .toArray()[0],
    );
  }

  listThreads(uid: string): ShellThread[] {
    return this.sql.exec("SELECT * FROM threads WHERE uid = ? ORDER BY updated_at DESC", uid)
      .toArray()
      .map(rowToThread)
      .filter((thread): thread is ShellThread => thread !== null);
  }

  countActiveRuns(): number {
    return Number(
      this.sql.exec("SELECT COUNT(*) AS count FROM runs WHERE status IN ('queued', 'running')")
        .toArray()[0]?.count ?? 0,
    );
  }

  listActiveRuns(uid: string): StoredRunRecord[] {
    return this.sql.exec(
      "SELECT * FROM runs WHERE uid = ? AND status IN ('queued', 'running') ORDER BY created_at ASC",
      uid,
    ).toArray().map(rowToRun).filter((run): run is StoredRunRecord => run !== null);
  }

  listUserSnapshotObjectKeys(uid: string): string[] {
    const rows = this.sql.exec(
      `
        SELECT session_snapshot_json FROM threads
        WHERE uid = ? AND session_snapshot_json IS NOT NULL
        UNION ALL
        SELECT session_snapshot_json FROM runs
        WHERE uid = ? AND session_snapshot_json IS NOT NULL
      `,
      uid,
      uid,
    ).toArray();
    return [...new Set(rows.flatMap((row) => {
      const snapshot = parseSnapshot(row.session_snapshot_json);
      return snapshot ? [snapshot.objectKey] : [];
    }))];
  }

  purgeUserData(uid: string): void {
    this.storage.transactionSync(() => {
      this.sql.exec(
        "DELETE FROM run_events WHERE run_id IN (SELECT run_id FROM runs WHERE uid = ?)",
        uid,
      );
      this.sql.exec("DELETE FROM messages WHERE uid = ?", uid);
      this.sql.exec("DELETE FROM runs WHERE uid = ?", uid);
      this.sql.exec("DELETE FROM threads WHERE uid = ?", uid);
    });
  }

  getActiveRunForThread(uid: string, threadId: string): StoredRunRecord | null {
    return rowToRun(this.sql.exec(
      "SELECT * FROM runs WHERE uid = ? AND thread_id = ? AND status IN ('queued', 'running') ORDER BY created_at DESC LIMIT 1",
      uid,
      threadId,
    ).toArray()[0]);
  }

  getRunByIdempotencyKey(uid: string, idempotencyKey: string): StoredRunRecord | null {
    return rowToRun(this.sql.exec(
      "SELECT * FROM runs WHERE uid = ? AND idempotency_key = ? LIMIT 1",
      uid,
      idempotencyKey,
    ).toArray()[0]);
  }

  getActiveNewRunForPluginContext(uid: string, pluginKey: string): StoredRunRecord | null {
    return rowToRun(this.sql.exec(
      "SELECT * FROM runs WHERE uid = ? AND plugin_key = ? AND created_new_thread = 1 AND status IN ('queued', 'running') ORDER BY created_at DESC LIMIT 1",
      uid,
      pluginKey,
    ).toArray()[0]);
  }

  createQueuedRun(record: StoredRunRecord, userMessage: Omit<StoredMessage, "sequence">): void {
    this.storage.transactionSync(() => {
      this.setThreadNoTransaction(record.thread);
      this.insertRunNoTransaction(record);
      this.createMessageNoTransaction(userMessage);
    });
  }

  refreshQueuedRunToken(
    runId: string,
    engineBearerToken: string,
    engineBearerExpiresAt: number,
  ): StoredRunRecord | null {
    this.sql.exec(
      `UPDATE runs SET engine_bearer_token = ?, engine_bearer_expires_at = ?, updated_at = ?
       WHERE run_id = ? AND status = 'queued'`,
      engineBearerToken,
      engineBearerExpiresAt,
      new Date().toISOString(),
      runId,
    );
    return this.getRun(runId);
  }

  markRunEnqueued(runId: string, enqueuedAt: string): StoredRunRecord | null {
    this.sql.exec(
      "UPDATE runs SET enqueued_at = ?, updated_at = ? WHERE run_id = ? AND status = 'queued'",
      enqueuedAt,
      enqueuedAt,
      runId,
    );
    return this.getRun(runId);
  }

  claimQueuedRun(
    runId: string,
    hasInMemoryController: boolean,
    startedAt: string,
    minimumBearerExpiresAt: number,
  ): RunClaimResult {
    return this.storage.transactionSync(() => {
      const run = this.getRun(runId);
      if (!run || isTerminal(run.status)) {
        return { kind: "noop", run };
      }
      if (run.status === "running") {
        if (hasInMemoryController) {
          return { kind: "noop", run };
        }
        this.updateTerminalNoTransaction(runId, "failed", "RUN_INTERRUPTED", startedAt);
        const event = this.appendEventNoTransaction(runId, {
          type: "run.failed",
          data: {
            version: 1,
            runId,
            status: "failed",
            error: "RUN_INTERRUPTED",
            completedAt: startedAt,
          },
        });
        return { kind: "interrupted", run: mustRun(this.getRun(runId)), event };
      }
      if (
        !run.engineBearerToken ||
        run.engineBearerExpiresAt === null ||
        run.engineBearerExpiresAt < minimumBearerExpiresAt
      ) {
        this.updateTerminalNoTransaction(runId, "failed", "RUN_AUTH_EXPIRED", startedAt);
        const event = this.appendEventNoTransaction(runId, {
          type: "run.failed",
          data: {
            version: 1,
            runId,
            status: "failed",
            error: "RUN_AUTH_EXPIRED",
            completedAt: startedAt,
          },
        });
        return { kind: "interrupted", run: mustRun(this.getRun(runId)), event };
      }
      this.sql.exec(
        "UPDATE runs SET status = 'running', updated_at = ? WHERE run_id = ? AND status = 'queued'",
        startedAt,
        runId,
      );
      const event = this.appendEventNoTransaction(runId, {
        type: "run.started",
        data: {
          version: 1,
          runId,
          threadId: run.thread.id,
          status: "running",
          startedAt,
        },
      });
      return { kind: "execute", run: mustRun(this.getRun(runId)), event };
    });
  }

  cancelRun(runId: string, completedAt: string): TerminalMutationResult | null {
    return this.storage.transactionSync(() => {
      const run = this.getRun(runId);
      if (!run || isTerminal(run.status)) {
        return run ? { run, events: [] } : null;
      }
      this.updateTerminalNoTransaction(runId, "cancelled", null, completedAt);
      const event = this.appendEventNoTransaction(runId, {
        type: "run.cancelled",
        data: { version: 1, runId, status: "cancelled", completedAt },
      });
      return { run: mustRun(this.getRun(runId)), events: [event] };
    });
  }

  failRun(runId: string, errorCode: string, completedAt: string): TerminalMutationResult | null {
    return this.storage.transactionSync(() => {
      const run = this.getRun(runId);
      if (!run || isTerminal(run.status)) {
        return run ? { run, events: [] } : null;
      }
      this.updateTerminalNoTransaction(runId, "failed", errorCode, completedAt);
      const event = this.appendEventNoTransaction(runId, {
        type: "run.failed",
        data: { version: 1, runId, status: "failed", error: errorCode, completedAt },
      });
      return { run: mustRun(this.getRun(runId)), events: [event] };
    });
  }

  completeRun(input: CompleteRunInput): CompletionMutationResult {
    return this.storage.transactionSync(() => {
      const run = this.getRun(input.runId);
      if (!run) {
        throw new Error("Run disappeared before completion commit.");
      }
      if (run.status === "cancelled") {
        return { kind: "cancelled", run };
      }
      if (run.status !== "running") {
        throw new Error("Run is not eligible for completion commit.");
      }
      const previousSnapshot = run.thread.sessionSnapshot;
      const thread: ShellThread = {
        ...run.thread,
        codexThreadId: input.codexThreadId,
        sessionSnapshot: input.snapshot,
        updatedAt: input.completedAt,
      };
      this.setThreadNoTransaction(thread);
      this.sql.exec(
        `
          UPDATE runs SET
            status = 'completed', codex_thread_id = ?, session_snapshot_json = ?,
            final_response = ?, usage_json = ?, error = NULL,
            engine_bearer_token = NULL, engine_bearer_expires_at = NULL,
            updated_at = ?, completed_at = ?
          WHERE run_id = ? AND status = 'running'
        `,
        input.codexThreadId,
        JSON.stringify(input.snapshot),
        input.finalResponse,
        input.usage ? JSON.stringify(input.usage) : null,
        input.completedAt,
        input.completedAt,
        input.runId,
      );
      const events: StoredRunEvent[] = [];
      for (const message of input.assistantMessages) {
        const event = this.appendEventNoTransaction(input.runId, {
          type: "message.completed",
          data: {
            version: 1,
            runId: input.runId,
            messageId: message.id,
            text: message.text,
          },
        });
        this.createMessageNoTransaction({
          id: `assistant:${input.runId}:${message.id}`,
          uid: run.uid,
          runId: input.runId,
          threadId: run.thread.id,
          role: "assistant",
          content: message.text,
          createdAt: event.createdAt,
        });
        events.push(event);
      }
      events.push(this.appendEventNoTransaction(input.runId, {
        type: "run.completed",
        data: {
          version: 1,
          runId: input.runId,
          status: "completed",
          completedAt: input.completedAt,
        },
      }));
      return {
        kind: "committed",
        run: mustRun(this.getRun(input.runId)),
        events,
        previousSnapshot,
      };
    });
  }

  getRun(runId: string): StoredRunRecord | null {
    return rowToRun(this.sql.exec("SELECT * FROM runs WHERE run_id = ? LIMIT 1", runId).toArray()[0]);
  }

  appendEvent(runId: string, event: PublicRunEvent): StoredRunEvent {
    return this.storage.transactionSync(() => this.appendEventNoTransaction(runId, event));
  }

  getEventsAfter(runId: string, seq: number): StoredRunEvent[] {
    return this.sql.exec(
      "SELECT * FROM run_events WHERE run_id = ? AND seq > ? ORDER BY seq ASC",
      runId,
      seq,
    ).toArray().map(rowToEvent).filter((event): event is StoredRunEvent => event !== null);
  }

  createMessage(message: Omit<StoredMessage, "sequence">): StoredMessage {
    return this.storage.transactionSync(() => this.createMessageNoTransaction(message));
  }

  listMessages(uid: string, threadId: string, limit: number, beforeSequence?: number): MessagePage {
    const rows = beforeSequence === undefined
      ? this.sql.exec(
        "SELECT * FROM messages WHERE uid = ? AND thread_id = ? ORDER BY sequence DESC LIMIT ?",
        uid,
        threadId,
        limit + 1,
      ).toArray()
      : this.sql.exec(
        "SELECT * FROM messages WHERE uid = ? AND thread_id = ? AND sequence < ? ORDER BY sequence DESC LIMIT ?",
        uid,
        threadId,
        beforeSequence,
        limit + 1,
      ).toArray();
    return messagePage(rows, limit);
  }

  private setThreadNoTransaction(thread: ShellThread): void {
    this.sql.exec(
      `
        INSERT INTO threads(
          uid, thread_id, thread_kind, plugin_key, codex_thread_id,
          session_snapshot_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(uid, thread_id) DO UPDATE SET
          thread_kind = excluded.thread_kind,
          plugin_key = excluded.plugin_key,
          codex_thread_id = excluded.codex_thread_id,
          session_snapshot_json = excluded.session_snapshot_json,
          updated_at = excluded.updated_at
      `,
      thread.uid,
      thread.id,
      thread.kind,
      thread.pluginKey,
      thread.codexThreadId,
      thread.sessionSnapshot ? JSON.stringify(thread.sessionSnapshot) : null,
      thread.createdAt,
      thread.updatedAt,
    );
  }

  private insertRunNoTransaction(record: StoredRunRecord): void {
    this.sql.exec(
      `
        INSERT INTO runs(
          run_id, uid, thread_id, thread_kind, plugin_key, plugins_json, skills_json, status,
          codex_thread_id, session_snapshot_json, input, nsfw_enabled, debug, idempotency_key, idempotency_fingerprint,
          created_new_thread, enqueued_at, engine_bearer_token, engine_bearer_expires_at,
          final_response, usage_json, error, created_at, updated_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      record.runId,
      record.uid,
      record.thread.id,
      record.thread.kind,
      record.pluginContext.key,
      JSON.stringify(record.pluginContext.plugins),
      JSON.stringify(record.pluginContext.skills),
      record.status,
      record.codexThreadId,
      record.thread.sessionSnapshot ? JSON.stringify(record.thread.sessionSnapshot) : null,
      record.input,
      record.nsfwEnabled ? 1 : 0,
      record.debug ? 1 : 0,
      record.idempotencyKey,
      record.idempotencyFingerprint,
      record.createdNewThread ? 1 : 0,
      record.enqueuedAt,
      record.engineBearerToken,
      record.engineBearerExpiresAt,
      record.finalResponse,
      record.usage ? JSON.stringify(record.usage) : null,
      record.error,
      record.createdAt,
      record.updatedAt,
      record.completedAt,
    );
  }

  private updateTerminalNoTransaction(
    runId: string,
    status: "failed" | "cancelled",
    errorCode: string | null,
    completedAt: string,
  ): void {
    this.sql.exec(
      `
        UPDATE runs SET status = ?, error = ?, engine_bearer_token = NULL,
          engine_bearer_expires_at = NULL,
          updated_at = ?, completed_at = ?
        WHERE run_id = ? AND status IN ('queued', 'running')
      `,
      status,
      errorCode,
      completedAt,
      completedAt,
      runId,
    );
  }

  private appendEventNoTransaction(runId: string, event: PublicRunEvent): StoredRunEvent {
    const seq = Number(this.sql.exec(
      "SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM run_events WHERE run_id = ?",
      runId,
    ).toArray()[0]?.next_seq ?? 1);
    const createdAt = new Date().toISOString();
    this.sql.exec(
      "INSERT INTO run_events(run_id, seq, event_name, data_json, created_at) VALUES (?, ?, ?, ?, ?)",
      runId,
      seq,
      event.type,
      JSON.stringify(event.data),
      createdAt,
    );
    return { runId, seq, event, createdAt };
  }

  private createMessageNoTransaction(message: Omit<StoredMessage, "sequence">): StoredMessage {
    this.sql.exec(
      `
        INSERT OR IGNORE INTO messages(message_id, uid, run_id, thread_id, role, content, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      message.id,
      message.uid,
      message.runId,
      message.threadId,
      message.role,
      message.content,
      message.createdAt,
    );
    const stored = rowToMessage(
      this.sql.exec("SELECT * FROM messages WHERE message_id = ? LIMIT 1", message.id).toArray()[0],
    );
    if (!stored) {
      throw new Error("Failed to persist message.");
    }
    return stored;
  }
}

function rowToRun(row: Record<string, unknown> | undefined): StoredRunRecord | null {
  if (!row) {
    return null;
  }
  const thread = rowToThread({
    uid: row.uid,
    thread_id: row.thread_id,
    thread_kind: row.thread_kind,
    plugin_key: row.plugin_key,
    codex_thread_id: row.codex_thread_id,
    session_snapshot_json: row.session_snapshot_json,
    created_at: row.created_at,
    updated_at: row.updated_at,
  });
  if (!thread) {
    return null;
  }
  return {
    runId: String(row.run_id),
    uid: String(row.uid),
    pluginContext: {
      key: String(row.plugin_key),
      plugins: parseJsonArray(row.plugins_json),
      skills: parseJsonArray(row.skills_json),
    },
    thread,
    status: row.status as RunStatus,
    codexThreadId: typeof row.codex_thread_id === "string" ? row.codex_thread_id : null,
    input: String(row.input),
    nsfwEnabled: Number(row.nsfw_enabled) === 1,
    debug: Number(row.debug) === 1,
    idempotencyKey: String(row.idempotency_key),
    idempotencyFingerprint: String(row.idempotency_fingerprint),
    createdNewThread: Number(row.created_new_thread) === 1,
    enqueuedAt: typeof row.enqueued_at === "string" ? row.enqueued_at : null,
    engineBearerToken: typeof row.engine_bearer_token === "string" ? row.engine_bearer_token : null,
    engineBearerExpiresAt: typeof row.engine_bearer_expires_at === "number"
      ? row.engine_bearer_expires_at
      : null,
    finalResponse: typeof row.final_response === "string" ? row.final_response : null,
    usage: typeof row.usage_json === "string" ? JSON.parse(row.usage_json) : null,
    error: typeof row.error === "string" ? row.error : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: typeof row.completed_at === "string" ? row.completed_at : null,
  };
}

function rowToThread(row: Record<string, unknown> | undefined): ShellThread | null {
  if (!row) {
    return null;
  }
  const kind = String(row.thread_kind);
  if (kind !== "character" && kind !== "gm") {
    return null;
  }
  return {
    uid: String(row.uid),
    id: String(row.thread_id),
    kind: kind as ShellThreadKind,
    pluginKey: String(row.plugin_key),
    codexThreadId: typeof row.codex_thread_id === "string" ? row.codex_thread_id : null,
    sessionSnapshot: parseSnapshot(row.session_snapshot_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function parseSnapshot(value: unknown): SessionSnapshotPointer | null {
  if (typeof value !== "string") {
    return null;
  }
  return JSON.parse(value) as SessionSnapshotPointer;
}

function parseJsonArray(value: unknown): string[] {
  return typeof value === "string" ? JSON.parse(value) as string[] : [];
}

function rowToEvent(row: Record<string, unknown>): StoredRunEvent | null {
  if (typeof row.event_name !== "string" || typeof row.data_json !== "string") {
    return null;
  }
  return {
    runId: String(row.run_id),
    seq: Number(row.seq),
    event: { type: row.event_name, data: JSON.parse(row.data_json) } as PublicRunEvent,
    createdAt: String(row.created_at),
  };
}

function rowToMessage(row: Record<string, unknown> | undefined): StoredMessage | null {
  if (!row || (row.role !== "user" && row.role !== "assistant")) {
    return null;
  }
  return {
    sequence: Number(row.sequence),
    id: String(row.message_id),
    uid: String(row.uid),
    runId: String(row.run_id),
    threadId: String(row.thread_id),
    role: row.role,
    content: String(row.content),
    createdAt: String(row.created_at),
  };
}

function messagePage(rows: Record<string, unknown>[], limit: number): MessagePage {
  const stored = rows.map(rowToMessage).filter((message): message is StoredMessage => message !== null);
  const hasMore = stored.length > limit;
  const page = stored.slice(0, limit);
  return {
    messages: page.reverse().map(toPublicMessage),
    nextCursor: hasMore && page.length > 0
      ? String(Math.min(...page.map((message) => message.sequence)))
      : null,
  };
}

function toPublicMessage(message: StoredMessage) {
  return {
    id: message.id,
    runId: message.runId,
    threadId: message.threadId,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
  };
}

function mustRun(run: StoredRunRecord | null): StoredRunRecord {
  if (!run) {
    throw new Error("Run disappeared during transaction.");
  }
  return run;
}

function isTerminal(status: RunStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}
