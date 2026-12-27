type CodexPluginId = string;

export interface CodexThreadRef {
  id?: string;
  mode?: "continue" | "new";
}

export interface CodexThread {
  id: string;
  kind?: "character" | "gm";
}

export interface CodexThreadListItem extends CodexThread {
  activeRunStatus: "queued" | "running" | null;
}

export interface CodexThreadList {
  threads: CodexThreadListItem[];
}

export interface CreateCodexRunRequest {
  input: string;
  nsfwEnabled?: boolean;
  debug?: boolean;
  plugins: CodexPluginId[];
  thread?: CodexThreadRef;
}

interface CodexPluginContext {
}

export interface CreateCodexRunResponse {
  runId: string;
  status: string;
  pluginContext?: CodexPluginContext;
  thread?: CodexThread;
  attached?: boolean;
}

export interface CodexActiveRunConflict {
  runId: string;
  status?: string;
  pluginContext?: CodexPluginContext;
  thread?: CodexThread;
}

export function isCodexActiveRunConflict(
  status: number,
  payload: unknown,
): payload is CodexActiveRunConflict {
  if (status !== 409 || !payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const conflict = payload as Record<string, unknown>;
  return conflict.code === "THREAD_RUN_ACTIVE"
    && typeof conflict.runId === "string"
    && conflict.runId.trim().length > 0;
}

export function isRetryableCodexShellStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

export interface CodexRunRecord {
  runId: string;
  status: string;
  finalResponse?: string | null;
  error?: string | null;
  thread?: CodexThread;
}

export interface CodexHistoryMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  runId?: string;
}

export interface CodexMessageHistory {
  messages: CodexHistoryMessage[];
  nextCursor?: string | null;
}

export type CodexStreamEventType =
  | "run.started"
  | "run.progress"
  | "message.commentary"
  | "message.delta"
  | "message.completed"
  | "run.completed"
  | "run.failed"
  | "run.cancelled";

export interface CodexStreamEvent {
  type: CodexStreamEventType;
  id?: string;
  runId?: string;
  messageId?: string;
  text?: string;
  delta?: string;
  startedAt?: string;
  progress?: CodexRunProgress;
  message?: string;
  error?: string | { message?: string };
}

export interface CodexRunProgress {
  phase: "preparing" | "queued" | "thinking" | "tool" | "working" | "searching" | "responding" | "finishing";
  state: "in_progress" | "completed" | "failed";
  tool?: string;
}

export interface CodexSseFrame {
  id?: string;
  event?: string;
  data: string;
}
