import i18n from "@/i18n";
import { EMAIL_NOT_VERIFIED } from "@/lib/api-error";
import { getAuthToken } from "@/lib/auth/current-user";
import { fetchFromServer } from "@/lib/fetchFromServer";
import { useSettingsStore } from "@/stores/settingsStore";

import { decodeSseStream } from "./sse";
import { isCodexActiveRunConflict, isRetryableCodexShellStatus } from "./types";
import type {
  CodexMessageHistory,
  CodexRunRecord,
  CodexStreamEvent,
  CodexStreamEventType,
  CodexThreadList,
  CreateCodexRunRequest,
  CreateCodexRunResponse,
} from "./types";

const CODEX_API_BASE = "/api/codex";
// Covers Shell's maximum 14-minute turn, Queue overhead, and bearer-expiry margin.
const CODEX_RUN_MINIMUM_TOKEN_VALIDITY_MS = 15 * 60 * 1000;
const TERMINAL_RUN_STATUSES = new Set(["completed", "failed", "cancelled"]);
const CODEX_STREAM_EVENT_TYPES = new Set<string>([
  "run.started",
  "run.progress",
  "message.commentary",
  "message.delta",
  "message.completed",
  "run.completed",
  "run.failed",
  "run.cancelled",
] satisfies CodexStreamEventType[]);

export class CodexShellError extends Error {
  readonly status: number;

  /** What Shell writes about a refusal is not for players, so it is only the cause. */
  constructor(shellMessage: string, status: number) {
    super(i18n.t(status === 429
      ? "adventureEntry.error.shellBusy"
      : status === 413 ? "chatSystem.inputTooLong"
      : shellMessage === EMAIL_NOT_VERIFIED ? "common.globalApiError.emailNotVerified"
      : status >= 500 ? "common.globalApiError.server" : "common.globalApiError.client"), { cause: shellMessage });
    this.name = "CodexShellError";
    this.status = status;
  }
}

async function authorizedFetch(
  path: string,
  options: RequestInit = {},
  minimumTokenValidityMs?: number,
): Promise<Response> {
  const token = await getAuthToken({ minimumValidityMs: minimumTokenValidityMs });
  const headers = new Headers(options.headers);
  headers.set("authorization", `Bearer ${token}`);
  return fetchFromServer(`${CODEX_API_BASE}${path}`, { ...options, headers });
}

export async function warmCodexShell(token: string, signal: AbortSignal): Promise<void> {
  await fetch(`${CODEX_API_BASE}/ready`, {
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
    signal,
  });
}

async function readError(response: Response): Promise<string> {
  const payload = await response.clone().json().catch(() => null) as { error?: string; message?: string } | null;
  if (payload?.error) return payload.error;
  if (payload?.message) return payload.message;
  return (await response.text().catch(() => "")) || `codex-shell returned HTTP ${response.status}`;
}

async function expectJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new CodexShellError(await readError(response), response.status);
  return response.json() as Promise<T>;
}

export async function createCodexRun(
  request: Omit<CreateCodexRunRequest, "debug">,
  signal?: AbortSignal,
  idempotencyKey: string = crypto.randomUUID(),
): Promise<CreateCodexRunResponse> {
  const response = await authorizedFetch(
    "/v1/runs",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify({
        ...request,
        ...(useSettingsStore.getState().debugMode && { debug: true }),
      } satisfies CreateCodexRunRequest),
      signal,
    },
    CODEX_RUN_MINIMUM_TOKEN_VALIDITY_MS,
  );
  if (response.status === 409) {
    const conflict = await response.json().catch(() => null) as unknown;
    if (!isCodexActiveRunConflict(response.status, conflict)) {
      const errorPayload = conflict && typeof conflict === "object"
        ? conflict as { error?: unknown; message?: unknown }
        : null;
      const message = typeof errorPayload?.error === "string"
        ? errorPayload.error
        : typeof errorPayload?.message === "string"
          ? errorPayload.message
          : "codex-shell rejected the run request.";
      throw new CodexShellError(message, response.status);
    }
    return {
      runId: conflict.runId,
      status: conflict.status ?? "running",
      pluginContext: conflict.pluginContext,
      thread: conflict.thread,
      attached: true,
    };
  }

  return expectJson<CreateCodexRunResponse>(response);
}

export async function getCodexRun(runId: string, signal?: AbortSignal): Promise<CodexRunRecord> {
  return expectJson<CodexRunRecord>(await authorizedFetch(`/v1/runs/${encodeURIComponent(runId)}`, { signal }));
}

export async function cancelCodexRun(runId: string): Promise<void> {
  const response = await authorizedFetch(`/v1/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" });
  if (!response.ok && response.status !== 404) {
    throw new CodexShellError(await readError(response), response.status);
  }
}

export async function deleteCodexUserData(): Promise<void> {
  const response = await authorizedFetch("/v1/user-data", { method: "DELETE" });
  if (!response.ok) {
    throw new CodexShellError(await readError(response), response.status);
  }
}

export async function getCodexMessages(
  threadId: string,
  options: { cursor?: string; limit?: number; signal?: AbortSignal } = {},
): Promise<CodexMessageHistory> {
  const query = new URLSearchParams();
  if (options.cursor) query.set("cursor", options.cursor);
  if (options.limit) query.set("limit", String(options.limit));
  query.set("threadId", threadId);
  return expectJson<CodexMessageHistory>(await authorizedFetch(`/v1/messages?${query.toString()}`, {
    signal: options.signal,
  }));
}

export async function getCodexThreads(signal?: AbortSignal): Promise<CodexThreadList> {
  return expectJson<CodexThreadList>(await authorizedFetch("/v1/threads", { signal }));
}

function parseStreamEvent(eventName: string | undefined, data: string, id?: string): CodexStreamEvent {
  const payload = JSON.parse(data) as Omit<CodexStreamEvent, "type"> & { type?: string };
  const type = eventName ?? payload.type;
  if (!type) throw new Error("codex-shell SSE event is missing its event type.");
  if (!CODEX_STREAM_EVENT_TYPES.has(type)) {
    throw new Error(`codex-shell SSE event type '${type}' is outside the public protocol.`);
  }
  return {
    ...payload,
    type: type as CodexStreamEvent["type"],
    id: id ?? payload.id,
  };
}

function retryDelay(attempt: number): number {
  return Math.min(500 * 2 ** attempt, 5000);
}

function waitForRetry(attempt: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      globalThis.clearTimeout(timeout);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timeout = globalThis.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, retryDelay(attempt));
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function subscribeToCodexRun(
  runId: string,
  onEvent: (event: CodexStreamEvent) => void,
  signal?: AbortSignal,
): Promise<CodexRunRecord> {
  let lastEventId: string | undefined;
  let attempt = 0;
  let sawTurnCompleted = false;

  // Reconnect the replayable SSE stream and verify terminal state through the run resource.
  while (!signal?.aborted) {
    try {
      const headers = new Headers({ accept: "text/event-stream" });
      if (lastEventId) headers.set("last-event-id", lastEventId);
      const response = await authorizedFetch(`/v1/runs/${encodeURIComponent(runId)}/events`, { headers, signal });
      if (!response.ok || !response.body) {
        throw new CodexShellError(await readError(response), response.status);
      }

      for await (const frame of decodeSseStream(response.body)) {
        if (frame.id) lastEventId = frame.id;
        const parsed = parseStreamEvent(frame.event, frame.data, frame.id);
        onEvent(parsed);
        attempt = 0;
        if (parsed.type === "run.completed" || parsed.type === "run.failed" || parsed.type === "run.cancelled") {
          sawTurnCompleted = true;
        }
      }
      // Always verify final state via getCodexRun — SSE may have died before terminal event.
      const record = await getCodexRun(runId, signal);
      if (TERMINAL_RUN_STATUSES.has(record.status)) {
        // Synthesize a run.completed event so the UI knows to lock the message as final.
        if (!sawTurnCompleted) {
          onEvent({
            type: "run.completed",
            runId,
            text: record.finalResponse ?? "",
            id: "synthesized",
          });
        }
        return record;
      }
      await waitForRetry(attempt, signal);
      attempt += 1;
    } catch (error) {
      if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) throw error;
      console.error("[codex-shell] poll error", { runId, error, attempt });
      if (error instanceof CodexShellError && !isRetryableCodexShellStatus(error.status)) {
        // Run was lost (e.g. Durable Object restart). Synthesize a run.failed event so
        // the UI unblocks instead of looping forever.
        onEvent({
          type: "run.failed",
          runId,
          text: error.message,
          error: error.message,
          id: "synthesized",
        });
        throw error;
      }
      let record: CodexRunRecord | null = null;
      try {
        record = await getCodexRun(runId, signal);
      } catch (lookupError) {
        console.error("[codex-shell] getCodexRun lookup error", { runId, error: lookupError });
        if (
          lookupError instanceof CodexShellError
          && !isRetryableCodexShellStatus(lookupError.status)
        ) {
          // Run not found in shell — treat as run.failed.
          onEvent({
            type: "run.failed",
            runId,
            text: lookupError.message,
            error: lookupError.message,
            id: "synthesized",
          });
          throw lookupError;
        }
      }
      if (record && TERMINAL_RUN_STATUSES.has(record.status)) {
        if (!sawTurnCompleted) {
          onEvent({
            type: "run.completed",
            runId,
            text: record.finalResponse ?? "",
            id: "synthesized",
          });
        }
        return record;
      }
      await waitForRetry(attempt, signal);
      attempt += 1;
    }
  }

  throw new DOMException("Aborted", "AbortError");
}
