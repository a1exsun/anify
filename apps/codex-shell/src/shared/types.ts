import type { Usage } from "@openai/codex-sdk";

/** What the container tells the Worker about a failed turn. Only the code goes on to the player and the save. */
export type FailedTurnEvent = {
  type: "turn.failed";
  error: { message: string; reason?: string };
};

export type RunStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export type ThreadSelection = {
  id?: string;
  mode?: "continue" | "new";
};

export type ShellThreadKind = "character" | "gm";

export type SessionSnapshotPointer = {
  objectKey: string;
  relativeRolloutPath: string;
  codexThreadId: string;
  sourceRunId: string;
  sha256: string;
  byteLength: number;
  formatVersion: 1;
};

export type ShellThread = {
  uid: string;
  id: string;
  kind: ShellThreadKind;
  /** IDs, sorted and each once. */
  characters: string[];
  codexThreadId: string | null;
  sessionSnapshot: SessionSnapshotPointer | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicShellThread = Pick<ShellThread, "id" | "kind">;

/** Who speaks in a run: the GM, the characters, or both. */
export type Cast = { gm: boolean; characters: string[] };

export type ThreadRunRequest = {
  input: string;
  nsfwEnabled?: boolean;
  /** Replaces the model with fixed template replies. */
  debug?: boolean;
  /** The page of the player asks the player's own provider, whose key the server never gets. */
  ownModel?: boolean;
  thread?: ThreadSelection;
} & Cast;

export type CreateRunResponse = {
  runId: string;
  status: RunStatus;
  thread: PublicShellThread;
} & Cast;

export type PublicRunRecord = {
  runId: string;
  status: RunStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  thread: PublicShellThread;
  finalResponse: string | null;
  error: string | null;
} & Cast;

export type StoredRunRecord = {
  runId: string;
  uid: string;
  status: RunStatus;
  codexThreadId: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  thread: ShellThread;
  finalResponse: string | null;
  usage: Usage | null;
  error: string | null;
  input: string;
  idempotencyKey: string;
  nsfwEnabled: boolean;
  debug: boolean;
  ownModel: boolean;
  idempotencyFingerprint: string;
  createdNewThread: boolean;
  engineBearerToken: string | null;
  engineBearerExpiresAt: number | null;
};

export type RunProgress = {
  phase: "thinking" | "tool" | "searching" | "responding" | "finishing";
  state: "in_progress" | "completed" | "failed";
  tool?: string;
};

export type PublicRunEvent =
  | {
      type: "message.commentary";
      data: { version: 1; runId: string; messageId: string; text: string };
    }
  | {
      type: "run.progress";
      data: {
        version: 1;
        runId: string;
        progress: RunProgress;
      };
    }
  | {
      type: "message.delta";
      data: {
        version: 1;
        runId: string;
        messageId: string;
        delta: string;
      };
    }
  | {
      type: "run.started";
      data: {
        version: 1;
        runId: string;
        threadId: string;
        status: "running";
        startedAt: string;
      };
    }
  | {
      type: "message.completed";
      data: {
        version: 1;
        runId: string;
        messageId: string;
        text: string;
      };
    }
  | {
      type: "run.completed";
      data: {
        version: 1;
        runId: string;
        status: "completed";
        completedAt: string;
      };
    }
  | {
      type: "run.failed";
      data: {
        version: 1;
        runId: string;
        status: "failed";
        error: string;
        completedAt: string;
      };
    }
  | {
      type: "run.cancelled";
      data: {
        version: 1;
        runId: string;
        status: "cancelled";
        completedAt: string;
      };
    };

/** Asks the page of the player to put a question to their model. Never stored, so it has no number, and it is sent again to whoever connects before the answer. */
export type ModelAskedEvent = {
  type: "model.asked";
  data: { version: 1; runId: string; callId: string };
};

export type StoredRunEvent = {
  runId: string;
  seq: number;
  event: PublicRunEvent;
  createdAt: string;
};

type MessageRole = "user" | "assistant";

export type StoredMessage = {
  sequence: number;
  id: string;
  uid: string;
  runId: string;
  threadId: string;
  role: MessageRole;
  content: string;
  createdAt: string;
};

type PublicMessage = Omit<StoredMessage, "sequence" | "uid">;

export type MessagePage = {
  messages: PublicMessage[];
  nextCursor: string | null;
};

export type InternalRunRequest = {
  uid: string;
  runId: string;
  codexThreadId: string | null;
  input: string;
  nsfwEnabled: boolean;
  debug: boolean;
  ownModel: boolean;
  thread: ShellThread;
  anifyAuth: AnifyAuthContext;
  runTimeoutMs: number;
};

export type QueuedRunMessage = {
  version: 1;
  shard: string;
  runId: string;
};

export type SessionExportDescriptor = {
  relativeRolloutPath: string;
  codexThreadId: string;
  sha256: string;
  byteLength: number;
  gzipSha256: string;
  gzipByteLength: number;
  formatVersion: 1;
};

export type CompletedTurnState = {
  codexThreadId: string | null;
  finalMessageId: string | null;
  finalResponse: string;
  usage: Usage | null;
};

export type FirebaseUser = {
  uid: string;
  firebaseIdToken?: string;
  firebaseIdTokenExpiresAt: number;
};

export function castOf({ kind, characters }: Pick<ShellThread, "kind" | "characters">): Cast {
  return { gm: kind === "gm", characters };
}

export function toPublicShellThread(thread: ShellThread): PublicShellThread {
  return {
    id: thread.id,
    kind: thread.kind,
  };
}

export type AnifyAuthContext = {
  firebaseIdToken: string;
  uid: string;
};

export function toPublicRunRecord(record: StoredRunRecord): PublicRunRecord {
  return {
    runId: record.runId,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    completedAt: record.completedAt,
    ...castOf(record.thread),
    thread: toPublicShellThread(record.thread),
    finalResponse: record.finalResponse,
    error: record.error,
  };
}
