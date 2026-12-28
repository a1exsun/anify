import i18n from "@/i18n";
import { EMAIL_NOT_VERIFIED } from "@/lib/api-error";
import { playsWithOwnModel } from "@/create/connection";
import { getAuthToken, getCurrentAuthUser } from "@/lib/auth/current-user";
import { fetchFromServer } from "@/lib/fetchFromServer";
import { useSettingsStore } from "@/stores/settingsStore";

import { decodeSseStream } from "./sse";
import type { ModelAnswer, ModelQuestion } from "./question";
import { isCodexActiveRunConflict, isRetryableCodexShellStatus } from "./types";
import type {
  CodexMessageHistory,
  CodexRunRecord,
  CodexStreamEvent,
  CodexStreamEventType,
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
  "model.asked",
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
  request: Omit<CreateCodexRunRequest, "debug" | "ownModel">,
  signal?: AbortSignal,
  idempotencyKey: string = crypto.randomUUID(),
): Promise<CreateCodexRunResponse> {
  const uid = getCurrentAuthUser()?.uid;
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
        // The fixed replies ask nobody.
        ...(useSettingsStore.getState().debugMode ? { debug: true } : uid && playsWithOwnModel(uid) && { ownModel: true }),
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
      thread: conflict.thread,
      attached: true,
    };
  }

  return expectJson<CreateCodexRunResponse>(response);
}

export async function getCodexRun(runId: string, signal?: AbortSignal): Promise<CodexRunRecord> {
  return expectJson<CodexRunRecord>(await authorizedFetch(`/v1/runs/${encodeURIComponent(runId)}`, { signal }));
}

/** Shell may refuse this, because a run can end before the request arrives. */
export async function cancelCodexRun(runId: string): Promise<void> {
  const response = await authorizedFetch(`/v1/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" });
  if (response.status >= 500) throw new CodexShellError(await readError(response), response.status);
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

/** Until Shell answers, because the question or the answer that the player paid for must not get lost with the connection. */
async function insist(path: string, options: RequestInit, signal: AbortSignal): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await authorizedFetch(path, { ...options, signal });
      if (!isRetryableCodexShellStatus(response.status)) return response;
    } catch (error) {
      if (signal.aborted) throw error;
    }
    await waitForRetry(attempt, signal);
  }
}

const questionPath = (runId: string, callId: string) => `/v1/runs/${encodeURIComponent(runId)}/model/${encodeURIComponent(callId)}`;

/** Null when somebody else has answered or the run has ended. */
export async function getModelQuestion(runId: string, callId: string, signal: AbortSignal): Promise<ModelQuestion | null> {
  const response = await insist(questionPath(runId, callId), {}, signal);
  if (response.status === 404 || response.status === 409) return null;
  return expectJson<ModelQuestion>(response);
}

/** Whether Shell took this answer, not one of another page. */
export async function answerModelQuestion(runId: string, callId: string, answer: ModelAnswer, signal: AbortSignal): Promise<boolean> {
  const send = (body: ModelAnswer) => insist(questionPath(runId, callId), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, signal);
  const { status } = await send(answer);
  // Shell takes no such answer, so the run must not wait for another.
  if (status === 400 || status === 413) await send({ failed: true });
  return status === 204;
}

export async function subscribeToCodexRun(
  runId: string,
  onEvent: (event: CodexStreamEvent) => void,
  signal?: AbortSignal,
): Promise<CodexRunRecord> {
  let lastEventId: string | undefined;
  let attempt = 0;
  /** Shell refuses to show a run it no longer has; any other failure may pass. */
  const throwUnlessTransient = (error: unknown) => {
    if (signal?.aborted || (error instanceof CodexShellError && !isRetryableCodexShellStatus(error.status))) throw error;
    console.error("[codex-shell] poll error", { runId, error, attempt });
  };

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
        onEvent(parseStreamEvent(frame.event, frame.data, frame.id));
        attempt = 0;
      }
    } catch (error) {
      throwUnlessTransient(error);
    }
    try {
      // The stream may have ended early or never opened, so only the run says how it ended.
      const record = await getCodexRun(runId, signal);
      if (TERMINAL_RUN_STATUSES.has(record.status)) return record;
    } catch (error) {
      throwUnlessTransient(error);
    }
    await waitForRetry(attempt, signal);
    attempt += 1;
  }

  throw new DOMException("Aborted", "AbortError");
}
