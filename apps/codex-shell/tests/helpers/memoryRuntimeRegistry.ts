import type {
  CompleteRunInput,
  CompletionMutationResult,
  RunClaimResult,
  RuntimeRegistry,
  TerminalMutationResult,
} from "../../src/core/runtimeRegistry.js";
import type {
  MessagePage,
  PublicRunEvent,
  RunStatus,
  ShellThread,
  StoredMessage,
  StoredRunEvent,
  StoredRunRecord,
} from "../../src/shared/types.js";

const INTERNAL_TOKEN_KEY = "internal_control_token";

export class MemoryRuntimeRegistry implements RuntimeRegistry {
  private readonly internal = new Map<string, string>();
  private readonly threads = new Map<string, ShellThread>();
  private readonly runs = new Map<string, StoredRunRecord>();
  private readonly events = new Map<string, StoredRunEvent[]>();
  private readonly messages: StoredMessage[] = [];
  private nextMessageSequence = 1;

  ensureSchema(): void {}

  getOrCreateInternalToken(randomToken: () => string): string {
    const existing = this.internal.get(INTERNAL_TOKEN_KEY);
    if (existing) {
      return existing;
    }
    const token = randomToken();
    this.internal.set(INTERNAL_TOKEN_KEY, token);
    return token;
  }

  getThread(uid: string, threadId: string): ShellThread | null {
    return this.threads.get(threadMapKey(uid, threadId)) ?? null;
  }

  listThreads(uid: string): ShellThread[] {
    return [...this.threads.values()]
      .filter((thread) => thread.uid === uid)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  countActiveRuns(): number {
    return [...this.runs.values()].filter((run) => run.status === "queued" || run.status === "running").length;
  }

  listActiveRuns(uid: string): StoredRunRecord[] {
    return [...this.runs.values()]
      .filter((run) => run.uid === uid && (run.status === "queued" || run.status === "running"))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  listUserSnapshotObjectKeys(uid: string): string[] {
    const objectKeys = new Set<string>();
    for (const thread of this.threads.values()) {
      if (thread.uid === uid && thread.sessionSnapshot) {
        objectKeys.add(thread.sessionSnapshot.objectKey);
      }
    }
    for (const run of this.runs.values()) {
      if (run.uid === uid && run.thread.sessionSnapshot) {
        objectKeys.add(run.thread.sessionSnapshot.objectKey);
      }
    }
    return [...objectKeys];
  }

  purgeUserData(uid: string): void {
    const runIds = new Set(
      [...this.runs.values()].filter((run) => run.uid === uid).map((run) => run.runId),
    );
    for (const runId of runIds) {
      this.events.delete(runId);
      this.runs.delete(runId);
    }
    for (const [key, thread] of this.threads) {
      if (thread.uid === uid) {
        this.threads.delete(key);
      }
    }
    for (let index = this.messages.length - 1; index >= 0; index -= 1) {
      if (this.messages[index]?.uid === uid) {
        this.messages.splice(index, 1);
      }
    }
  }

  getActiveRunForThread(uid: string, threadId: string): StoredRunRecord | null {
    return this.newestRun((run) =>
      run.uid === uid && run.thread.id === threadId && (run.status === "queued" || run.status === "running")
    );
  }

  getRunByIdempotencyKey(uid: string, idempotencyKey: string): StoredRunRecord | null {
    return [...this.runs.values()].find((run) => run.uid === uid && run.idempotencyKey === idempotencyKey) ?? null;
  }

  getActiveNewRunForPluginContext(uid: string, pluginKey: string): StoredRunRecord | null {
    return this.newestRun((run) =>
      run.uid === uid && run.pluginContext.key === pluginKey && run.createdNewThread &&
      (run.status === "queued" || run.status === "running")
    );
  }

  createQueuedRun(record: StoredRunRecord, userMessage: Omit<StoredMessage, "sequence">): void {
    if (
      this.runs.has(record.runId)
      || [...this.runs.values()].some((run) =>
        run.uid === record.uid && run.idempotencyKey === record.idempotencyKey
      )
    ) {
      throw new Error("Run id and per-user idempotency key must be unique.");
    }
    this.threads.set(threadMapKey(record.thread.uid, record.thread.id), record.thread);
    this.runs.set(record.runId, structuredClone(record));
    this.createMessage(userMessage);
  }

  refreshQueuedRunToken(
    runId: string,
    engineBearerToken: string,
    engineBearerExpiresAt: number,
  ): StoredRunRecord | null {
    const run = this.runs.get(runId);
    if (run?.status === "queued") {
      this.runs.set(runId, {
        ...run,
        engineBearerToken,
        engineBearerExpiresAt,
        updatedAt: new Date().toISOString(),
      });
    }
    return this.getRun(runId);
  }

  markRunEnqueued(runId: string, enqueuedAt: string): StoredRunRecord | null {
    const run = this.runs.get(runId);
    if (run?.status === "queued") {
      this.runs.set(runId, { ...run, enqueuedAt, updatedAt: enqueuedAt });
    }
    return this.getRun(runId);
  }

  claimQueuedRun(
    runId: string,
    hasInMemoryController: boolean,
    startedAt: string,
    minimumBearerExpiresAt: number,
  ): RunClaimResult {
    const run = this.runs.get(runId);
    if (!run || isTerminal(run.status)) {
      return { kind: "noop", run: run ?? null };
    }
    if (run.status === "running") {
      if (hasInMemoryController) {
        return { kind: "noop", run };
      }
      const failed = this.setTerminal(run, "failed", "RUN_INTERRUPTED", startedAt);
      const event = this.appendEvent(runId, {
        type: "run.failed",
        data: { version: 1, runId, status: "failed", error: "RUN_INTERRUPTED", completedAt: startedAt },
      });
      return { kind: "interrupted", run: failed, event };
    }
    if (
      !run.engineBearerToken ||
      run.engineBearerExpiresAt === null ||
      run.engineBearerExpiresAt < minimumBearerExpiresAt
    ) {
      const failed = this.setTerminal(run, "failed", "RUN_AUTH_EXPIRED", startedAt);
      const event = this.appendEvent(runId, {
        type: "run.failed",
        data: { version: 1, runId, status: "failed", error: "RUN_AUTH_EXPIRED", completedAt: startedAt },
      });
      return { kind: "interrupted", run: failed, event };
    }
    const running = { ...run, status: "running" as const, updatedAt: startedAt };
    this.runs.set(runId, running);
    const event = this.appendEvent(runId, {
      type: "run.started",
      data: { version: 1, runId, threadId: run.thread.id, status: "running", startedAt },
    });
    return { kind: "execute", run: running, event };
  }

  cancelRun(runId: string, completedAt: string): TerminalMutationResult | null {
    const run = this.runs.get(runId);
    if (!run) {
      return null;
    }
    if (isTerminal(run.status)) {
      return { run, events: [] };
    }
    const cancelled = this.setTerminal(run, "cancelled", null, completedAt);
    return {
      run: cancelled,
      events: [this.appendEvent(runId, {
        type: "run.cancelled",
        data: { version: 1, runId, status: "cancelled", completedAt },
      })],
    };
  }

  failRun(runId: string, errorCode: string, completedAt: string): TerminalMutationResult | null {
    const run = this.runs.get(runId);
    if (!run) {
      return null;
    }
    if (isTerminal(run.status)) {
      return { run, events: [] };
    }
    const failed = this.setTerminal(run, "failed", errorCode, completedAt);
    return {
      run: failed,
      events: [this.appendEvent(runId, {
        type: "run.failed",
        data: { version: 1, runId, status: "failed", error: errorCode, completedAt },
      })],
    };
  }

  completeRun(input: CompleteRunInput): CompletionMutationResult {
    const run = this.runs.get(input.runId);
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
    this.threads.set(threadMapKey(thread.uid, thread.id), thread);
    const completed: StoredRunRecord = {
      ...run,
      status: "completed",
      codexThreadId: input.codexThreadId,
      thread,
      finalResponse: input.finalResponse,
      usage: input.usage,
      error: null,
      engineBearerToken: null,
      engineBearerExpiresAt: null,
      updatedAt: input.completedAt,
      completedAt: input.completedAt,
    };
    this.runs.set(input.runId, completed);
    const events: StoredRunEvent[] = [];
    for (const message of input.assistantMessages) {
      const event = this.appendEvent(input.runId, {
        type: "message.completed",
        data: { version: 1, runId: input.runId, messageId: message.id, text: message.text },
      });
      this.createMessage({
        id: `assistant:${input.runId}:${message.id}`,
        uid: run.uid,
        runId: input.runId,
        threadId: thread.id,
        role: "assistant",
        content: message.text,
        createdAt: event.createdAt,
      });
      events.push(event);
    }
    events.push(this.appendEvent(input.runId, {
      type: "run.completed",
      data: { version: 1, runId: input.runId, status: "completed", completedAt: input.completedAt },
    }));
    return { kind: "committed", run: completed, events, previousSnapshot };
  }

  getRun(runId: string): StoredRunRecord | null {
    return this.runs.get(runId) ?? null;
  }

  appendEvent(runId: string, event: PublicRunEvent): StoredRunEvent {
    const list = this.events.get(runId) ?? [];
    const stored = { runId, seq: list.length + 1, event, createdAt: new Date().toISOString() };
    list.push(stored);
    this.events.set(runId, list);
    return stored;
  }

  getEventsAfter(runId: string, seq: number): StoredRunEvent[] {
    return (this.events.get(runId) ?? []).filter((event) => event.seq > seq);
  }

  private createMessage(message: Omit<StoredMessage, "sequence">): StoredMessage {
    const existing = this.messages.find((candidate) => candidate.id === message.id);
    if (existing) {
      return existing;
    }
    const stored = { ...message, sequence: this.nextMessageSequence++ };
    this.messages.push(stored);
    return stored;
  }

  listMessages(uid: string, threadId: string, limit: number, beforeSequence?: number): MessagePage {
    const rows = this.messages.filter((message) =>
      message.uid === uid && message.threadId === threadId &&
      (beforeSequence === undefined || message.sequence < beforeSequence)
    ).sort((a, b) => b.sequence - a.sequence);
    const page = rows.slice(0, limit);
    return {
      messages: page.slice().reverse().map(toPublicMessage),
      nextCursor: rows.length > limit && page.length > 0
        ? String(Math.min(...page.map((message) => message.sequence)))
        : null,
    };
  }

  private setTerminal(
    run: StoredRunRecord,
    status: "failed" | "cancelled",
    error: string | null,
    completedAt: string,
  ): StoredRunRecord {
    const terminal = {
      ...run,
      status,
      error,
      engineBearerToken: null,
      engineBearerExpiresAt: null,
      updatedAt: completedAt,
      completedAt,
    };
    this.runs.set(run.runId, terminal);
    return terminal;
  }

  private newestRun(predicate: (run: StoredRunRecord) => boolean): StoredRunRecord | null {
    return [...this.runs.values()]
      .filter(predicate)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  }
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

function isTerminal(status: RunStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

function threadMapKey(uid: string, threadId: string): string {
  return `${uid}\0${threadId}`;
}
