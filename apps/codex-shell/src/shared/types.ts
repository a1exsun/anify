import type { Usage } from "@openai/codex-sdk";
import type { PluginContext } from "./pluginContext.js";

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
  pluginKey: string;
  codexThreadId: string | null;
  sessionSnapshot: SessionSnapshotPointer | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicShellThread = Pick<ShellThread, "id" | "kind">;

export type PublicShellThreadListItem = PublicShellThread & {
  activeRunId: string | null;
  activeRunStatus: Extract<RunStatus, "queued" | "running"> | null;
};

export type PublicPluginContext = Pick<PluginContext, "key" | "plugins">;

export type ThreadRunRequest = {
  input: string;
  nsfwEnabled?: boolean;
  /** Replaces the model with fixed template replies. */
  debug?: boolean;
  plugins: string[];
  thread?: ThreadSelection;
};

export type CreateRunResponse = {
  runId: string;
  status: RunStatus;
  pluginContext: PublicPluginContext;
  thread: PublicShellThread;
};

export type PublicRunRecord = {
  runId: string;
  status: RunStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  pluginContext: PublicPluginContext;
  thread: PublicShellThread;
  finalResponse: string | null;
  error: string | null;
};

export type StoredRunRecord = {
  runId: string;
  uid: string;
  status: RunStatus;
  codexThreadId: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  pluginContext: PluginContext;
  thread: ShellThread;
  finalResponse: string | null;
  usage: Usage | null;
  error: string | null;
  input: string;
  idempotencyKey: string;
  nsfwEnabled: boolean;
  debug: boolean;
  idempotencyFingerprint: string;
  createdNewThread: boolean;
  enqueuedAt: string | null;
  engineBearerToken: string | null;
  engineBearerExpiresAt: number | null;
};

export type RunProgress = {
  phase: "thinking" | "tool" | "working" | "searching" | "responding" | "finishing";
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
  debug?: boolean;
  pluginContext: PluginContext;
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
  email?: string;
  firebaseIdToken?: string;
  firebaseIdTokenExpiresAt: number;
};

export function toPublicPluginContext(context: PluginContext): PublicPluginContext {
  return {
    key: context.key,
    plugins: context.plugins,
  };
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
  email?: string;
};

export function toPublicRunRecord(record: StoredRunRecord): PublicRunRecord {
  return {
    runId: record.runId,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    completedAt: record.completedAt,
    pluginContext: toPublicPluginContext(record.pluginContext),
    thread: toPublicShellThread(record.thread),
    finalResponse: record.finalResponse,
    error: record.error,
  };
}
