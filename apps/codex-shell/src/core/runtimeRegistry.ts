import type { Usage } from "@openai/codex-sdk";
import type {
  MessagePage,
  PublicRunEvent,
  SessionSnapshotPointer,
  ShellThread,
  StoredMessage,
  StoredRunEvent,
  StoredRunRecord,
} from "../shared/types.js";

export type RunClaimResult =
  | { kind: "execute"; run: StoredRunRecord; event: StoredRunEvent }
  | { kind: "interrupted"; run: StoredRunRecord; event: StoredRunEvent }
  | { kind: "noop"; run: StoredRunRecord | null };

export type TerminalMutationResult = {
  run: StoredRunRecord;
  events: StoredRunEvent[];
};

export type CompletionMutationResult =
  | {
      kind: "committed";
      run: StoredRunRecord;
      events: StoredRunEvent[];
      previousSnapshot: SessionSnapshotPointer | null;
    }
  | { kind: "cancelled"; run: StoredRunRecord };

export type CompleteRunInput = {
  runId: string;
  codexThreadId: string;
  snapshot: SessionSnapshotPointer;
  finalResponse: string | null;
  usage: Usage | null;
  assistantMessages: Array<{ id: string; text: string }>;
  completedAt: string;
};

export interface RuntimeRegistry {
  ensureSchema(): void;
  getOrCreateInternalToken(randomToken: () => string): string;
  getThread(uid: string, threadId: string): ShellThread | null;
  listThreads(uid: string): ShellThread[];
  countActiveRuns(): number;
  listActiveRuns(uid: string): StoredRunRecord[];
  listUserSnapshotObjectKeys(uid: string): string[];
  purgeUserData(uid: string): void;
  getActiveRunForThread(uid: string, threadId: string): StoredRunRecord | null;
  getActiveNewRunForPluginContext(uid: string, pluginKey: string): StoredRunRecord | null;
  getRunByIdempotencyKey(uid: string, idempotencyKey: string): StoredRunRecord | null;
  createQueuedRun(record: StoredRunRecord, userMessage: Omit<StoredMessage, "sequence">): void;
  refreshQueuedRunToken(
    runId: string,
    engineBearerToken: string,
    engineBearerExpiresAt: number,
  ): StoredRunRecord | null;
  markRunEnqueued(runId: string, enqueuedAt: string): StoredRunRecord | null;
  claimQueuedRun(
    runId: string,
    hasInMemoryController: boolean,
    startedAt: string,
    minimumBearerExpiresAt: number,
  ): RunClaimResult;
  cancelRun(runId: string, completedAt: string): TerminalMutationResult | null;
  failRun(runId: string, errorCode: string, completedAt: string): TerminalMutationResult | null;
  completeRun(input: CompleteRunInput): CompletionMutationResult;
  getRun(runId: string): StoredRunRecord | null;
  appendEvent(runId: string, event: PublicRunEvent): StoredRunEvent;
  getEventsAfter(runId: string, seq: number): StoredRunEvent[];
  createMessage(message: Omit<StoredMessage, "sequence">): StoredMessage;
  listMessages(uid: string, threadId: string, limit: number, beforeSequence?: number): MessagePage;
}
