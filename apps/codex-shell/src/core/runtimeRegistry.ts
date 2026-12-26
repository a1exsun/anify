import type { Usage } from "@openai/codex-sdk";
import type {
  SessionSnapshotPointer,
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
  codexThreadId: string | null;
  snapshot: SessionSnapshotPointer | null;
  finalResponse: string | null;
  usage: Usage | null;
  assistantMessages: Array<{ id: string; text: string }>;
  completedAt: string;
};
