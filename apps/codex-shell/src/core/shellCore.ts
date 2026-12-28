import type { ThreadEvent } from "@openai/codex-sdk";
import { answerStream, readModelAnswer } from "./modelAnswer.js";
import { anifyLoginRequiredPayload } from "../shared/anifyAuth.js";
import { formatSseEvent, sseHeaders } from "../shared/sse.js";
import { progressForSdkEvent } from "../shared/runProgress.js";
import type {
  AnifyAuthContext,
  Cast,
  CompletedTurnState,
  CreateRunResponse,
  FailedTurnEvent,
  FirebaseUser,
  InternalRunRequest,
  PublicRunEvent,
  QueuedRunMessage,
  RunStatus,
  SessionExportDescriptor,
  SessionSnapshotPointer,
  ShellThread,
  StoredRunEvent,
  StoredRunRecord,
  ThreadRunRequest,
  ThreadSelection,
} from "../shared/types.js";
import { castOf, toPublicRunRecord, toPublicShellThread } from "../shared/types.js";
import { extraRunTimeMs } from "../shared/runTimeout.js";
import type { DurableObjectRuntimeRegistry } from "../worker/registry.js";

export type ShellCoreConfig = {
  firebaseProjectId: string;
  webOrigin: string;
  maxConcurrency: number;
  runTimeoutMs: number;
  queueExecutionTimeoutMs: number;
  heartbeatIntervalMs: number;
  snapshotMaxBytes: number;
};

type ShellCoreContainer = {
  fetch(input: string, init?: RequestInit): Promise<Response>;
};

type ShellCoreAuth = {
  verify(authorization: string | null, firebaseProjectId: string): Promise<FirebaseUser>;
};

type ShellCoreQueue = {
  send(message: QueuedRunMessage): Promise<unknown>;
};

type ShellCoreSnapshotBucket = Pick<R2Bucket, "head" | "get" | "put" | "delete">;

export type ShellCoreOptions = {
  registry: DurableObjectRuntimeRegistry;
  getConfig: () => ShellCoreConfig;
  /** Throws when no model is configured. Debug runs do not need one. */
  assertModelProvider: () => void;
  auth: ShellCoreAuth;
  container: ShellCoreContainer;
  queue: ShellCoreQueue;
  snapshots: ShellCoreSnapshotBucket;
  shardForUid(uid: string): Promise<string>;
  internalToken: string;
  /** Asks Engine, which alone knows the characters. */
  characterExists(id: string): Promise<boolean>;
  randomUUID?: () => string;
};

type Subscriber = {
  runId: string;
  writer: WritableStreamDefaultWriter<Uint8Array>;
  lastSeq: number;
  writeChain: Promise<void>;
  pendingBytes: number;
  heartbeat: ReturnType<typeof setInterval> | null;
  signal: AbortSignal;
  abortHandler: () => void;
  closed: boolean;
};

/** What the model of the player is asked. It exists only in memory: when the Worker restarts, the run has failed as well. */
type ModelQuestion = {
  runId: string;
  callId: string;
  body: string;
  /** Whether a page that is still here has read it. */
  taken: boolean;
  away: ReturnType<typeof setTimeout> | undefined;
  settle: (stream?: string) => void;
};

type UploadedSnapshot = {
  pointer: SessionSnapshotPointer;
  objectWasCreated: boolean;
};

type RunSettlement = {
  promise: Promise<void>;
  resolve: () => void;
};

const encoder = new TextEncoder();
// The ID of a published character or world is a module ID as in packages/module-contract. The other form is one that Studio lets somebody try out.
const TRIAL_ID = /^draft-[A-Za-z0-9_-]{32}-\d{1,9}$/u;
const CHARACTER_ID = /^(?!draft-)[a-z0-9][a-z0-9-]{1,39}$/u;
// Every persona is part of the turn, and the IDs are part of the thread ID.
const MAX_CHARACTERS = 8;
const DEFAULT_MESSAGE_LIMIT = 50;
const MAX_MESSAGE_LIMIT = 100;
const MAX_INPUT_BYTES = 32 * 1024;
const MAX_RUN_REQUEST_BYTES = 64 * 1024;
const MAX_MODEL_ANSWER_BYTES = 1024 * 1024;
/** Long enough to answer a message in another app. The container stays awake as long after a run anyway. */
const PHONE_AWAY_MS = 240_000;
/** A page that is here takes a question at once. One on a device without the connection of the player never does. */
const QUESTION_IGNORED_MS = 60_000;
const MAX_SSE_SUBSCRIBERS_PER_RUN = 8;
const MAX_SSE_PENDING_BYTES = 256 * 1024;
const MAX_NDJSON_LINE_BYTES = 2 * 1024 * 1024;
const MAX_ASSISTANT_MESSAGE_BYTES = 256 * 1024;
const BEARER_EXPIRY_MARGIN_MS = 30_000;
const INTERNAL_TOKEN_HEADER = "x-anify-shell-internal-token";
const SNAPSHOT_FORMAT_VERSION = 1;
/** Outlasts a cold start, which the library gives up after about 28 seconds. The time limit of the run begins only after the claim. */
const READY_TIMEOUT_MS = 30_000;

export class CodexShellCore {
  private readonly registry: DurableObjectRuntimeRegistry;
  private readonly subscribers = new Map<string, Set<Subscriber>>();
  private readonly runControllers = new Map<string, AbortController>();
  private readonly questions = new Map<string, ModelQuestion>();
  private readonly exportedRuns = new Set<string>();
  private readonly runSettlements = new Map<string, RunSettlement>();
  private readonly purgingUsers = new Set<string>();
  private readonly userPurgeTasks = new Map<string, Promise<void>>();
  private mutationTail: Promise<void> = Promise.resolve();

  constructor(private readonly options: ShellCoreOptions) {
    this.registry = options.registry;
    this.registry.failAbandonedRuns(new Date().toISOString());
  }

  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const config = this.options.getConfig();
      if (request.method === "GET" && url.pathname === "/ready") {
        await this.options.auth.verify(request.headers.get("authorization"), config.firebaseProjectId);
        const ready = await this.askContainerReady().catch(() => null);
        if (!ready?.ok) {
          return json({ error: "Shell container is unavailable.", code: "SHELL_NOT_READY" }, 503);
        }
        return json({ ok: true });
      }

      if (!url.pathname.startsWith("/v1/")) {
        return json({ error: "Not found." }, 404);
      }
      const user = await this.options.auth.verify(
        request.headers.get("authorization"),
        config.firebaseProjectId,
      );

      if (request.method === "POST" && url.pathname === "/v1/runs") {
        const body = sanitizeRunRequest(await readJson<unknown>(request, MAX_RUN_REQUEST_BYTES));
        const idempotencyKey = sanitizeIdempotencyKey(request.headers.get("idempotency-key"));
        // An adventure goes on without a member of the party whom nobody publishes any more.
        if (!body.gm) await Promise.all(body.characters.map(async (id) => {
          if (!await this.options.characterExists(id)) throw new HttpError(`No character has the ID '${id}'.`, 404, "CHARACTER_NOT_FOUND");
        }));
        return await this.serializeMutation(() => this.handleCreateRun(body, idempotencyKey, user, config));
      }
      if (request.method === "DELETE" && url.pathname === "/v1/user-data") {
        return await this.handlePurgeUserData(user);
      }
      if (request.method === "GET" && url.pathname === "/v1/messages") {
        return this.handleListMessages(user, url);
      }

      const runMatch = url.pathname.match(/^\/v1\/runs\/([^/]+)$/u);
      if (request.method === "GET" && runMatch?.[1]) {
        return this.handleGetRun(runMatch[1], user);
      }
      const cancelMatch = url.pathname.match(/^\/v1\/runs\/([^/]+)\/cancel$/u);
      if (request.method === "POST" && cancelMatch?.[1]) {
        return await this.handleCancelRun(cancelMatch[1], user);
      }
      const eventsMatch = url.pathname.match(/^\/v1\/runs\/([^/]+)\/events$/u);
      if (request.method === "GET" && eventsMatch?.[1]) {
        return this.handleRunEvents(request, eventsMatch[1], user, config);
      }
      const modelMatch = url.pathname.match(/^\/v1\/runs\/([^/]+)\/model\/([^/]+)$/u);
      if ((request.method === "GET" || request.method === "POST") && modelMatch?.[1] && modelMatch[2]) {
        return await this.handleModelQuestion(request, modelMatch[1], modelMatch[2], user);
      }
      return json({ error: "Not found." }, 404);
    } catch (error) {
      return errorResponse(error, () => this.options.getConfig().webOrigin);
    }
  }

  async executeQueuedRun(runId: string): Promise<void> {
    if (await this.serializeMutation(() => this.registry.getRun(runId)?.status) === "queued") {
      await this.assertContainerReady(runId);
    }
    let controller: AbortController | null = null;
    const config = this.options.getConfig();
    const extraMs = extraRunTimeMs({ ownModel: this.registry.getRun(runId)?.ownModel ?? false }, config.runTimeoutMs);
    const timeoutMs = config.queueExecutionTimeoutMs + extraMs;
    const startedAt = new Date();
    const minimumBearerExpiresAt = Math.ceil(
      (startedAt.getTime() + timeoutMs + BEARER_EXPIRY_MARGIN_MS) / 1000,
    );
    const claim = await this.serializeMutation(() => {
      const claimed = this.registry.claimQueuedRun(
        runId,
        this.runControllers.has(runId),
        startedAt.toISOString(),
        minimumBearerExpiresAt,
      );
      if (claimed.kind === "execute") {
        controller = new AbortController();
        this.runControllers.set(runId, controller);
        this.runSettlements.set(runId, createRunSettlement());
      }
      return claimed;
    });
    if (claim.kind === "noop") {
      return;
    }
    this.broadcast(claim.event);
    if (claim.kind === "interrupted") {
      this.closeSubscribers(runId);
      return;
    }

    const activeController = controller as AbortController | null;
    if (!activeController) {
      throw new Error("Run controller was not initialized.");
    }
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      activeController.abort();
    }, timeoutMs);

    try {
      await this.executeClaimedRun(claim.run, activeController.signal);
    } catch (error) {
      const code = timedOut ? "RUN_TIMEOUT" : runErrorCode(activeController.signal.reason instanceof RunExecutionError ? activeController.signal.reason : error);
      const result = await this.serializeMutation(() =>
        this.registry.failRun(runId, code, new Date().toISOString())
      );
      for (const event of result?.events ?? []) {
        this.broadcast(event);
      }
    } finally {
      clearTimeout(timeout);
      // Closes an answer of the container that a failed run left unread.
      activeController.abort();
      this.questions.get(runId)?.settle();
      this.exportedRuns.delete(runId);
      const settlement = this.runSettlements.get(runId);
      await this.serializeMutation(() => {
        if (this.runControllers.get(runId) === activeController) {
          this.runControllers.delete(runId);
        }
      });
      this.closeSubscribers(runId);
      if (settlement && this.runSettlements.get(runId) === settlement) {
        this.runSettlements.delete(runId);
        settlement.resolve();
      }
    }
  }

  /** Comes before the claim: a run that is still queued can be delivered again when the container is stopping or not there yet. */
  private async assertContainerReady(runId: string): Promise<void> {
    const { ok, status, answer } = await this.askContainerReady();
    if (ok) return;
    console.warn(JSON.stringify({ code: "RUN_CONTAINER_NOT_READY", runId, status, reason: answer.slice(0, 100) }));
    throw new Error("Shell container is not ready.");
  }

  /** Reads the whole answer within the time limit, because the container does not sleep while a request is open. */
  private async askContainerReady(): Promise<{ ok: boolean; status: number; answer: string }> {
    const response = await this.internalFetch("http://container/internal/ready", { signal: AbortSignal.timeout(READY_TIMEOUT_MS) });
    return { ok: response.ok, status: response.status, answer: await response.text() };
  }

  async interruptActiveRuns(): Promise<void> {
    const executions = [...this.runControllers.entries()];
    for (const [runId, controller] of executions) {
      // A stopping container exits once it has sent the snapshot, while the run is still being stored.
      if (this.exportedRuns.has(runId)) continue;
      const result = await this.serializeMutation(() =>
        this.registry.failRun(runId, "RUN_INTERRUPTED", new Date().toISOString())
      );
      for (const event of result?.events ?? []) this.broadcast(event);
      controller.abort();
      this.closeSubscribers(runId);
    }
  }

  async failExhaustedRun(runId: string): Promise<void> {
    const result = await this.serializeMutation(() => {
      const run = this.registry.getRun(runId);
      if (!run || isTerminal(run.status)) {
        return null;
      }
      if (run.status === "running" && this.runControllers.has(runId)) {
        return null;
      }
      return this.registry.failRun(runId, "RUN_QUEUE_EXHAUSTED", new Date().toISOString());
    });
    for (const event of result?.events ?? []) {
      this.broadcast(event);
    }
    if (result?.events.length) {
      this.closeSubscribers(runId);
    }
  }

  private async executeClaimedRun(run: StoredRunRecord, signal: AbortSignal): Promise<void> {
    if (run.codexThreadId && !run.thread.sessionSnapshot) {
      throw new RunExecutionError("SESSION_SNAPSHOT_MISSING");
    }
    if (run.thread.sessionSnapshot) {
      await this.restoreSnapshot(run.runId, run.thread.sessionSnapshot, signal);
    }

    const turn: CompletedTurnState = {
      codexThreadId: null,
      finalMessageId: null,
      finalResponse: "",
      usage: null,
    };
    const configuredMs = this.options.getConfig().runTimeoutMs;
    const runTimeoutMs = configuredMs + extraRunTimeMs(run, configuredMs);
    const payload: InternalRunRequest = {
      uid: run.uid,
      runId: run.runId,
      codexThreadId: run.codexThreadId,
      input: run.input,
      nsfwEnabled: run.nsfwEnabled,
      debug: run.debug,
      ownModel: run.ownModel,
      thread: run.thread,
      anifyAuth: authContextForRun(run),
      runTimeoutMs,
    };
    const response = await this.internalFetch("http://container/internal/run-stream", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
    if (!response.ok || !response.body) {
      logRefusedRequest(run.runId, "RUN_EXECUTION_FAILED", response.status);
      throw new RunExecutionError("RUN_EXECUTION_FAILED");
    }

    let terminalStatus: "completed" | "failed" | null = null;
    // Stays when the stream is cut off before the container tells how the turn ended.
    let terminalFailureCode = "RUN_INTERRUPTED";
    let failureReason: string | undefined;
    try {
      for await (const event of readNdjson(response.body)) {
        if (this.registry.getRun(run.runId)?.status === "cancelled") {
          return;
        }
        const delta = this.applySdkEvent(event, turn, run.runId);
        if (delta) {
          const stored = await this.serializeMutation(() =>
            this.registry.getRun(run.runId)?.status === "running"
              ? this.registry.appendEvent(run.runId, delta)
              : null,
          );
          if (stored) this.broadcast(stored);
        }
        if (event.type === "turn.completed") {
          terminalStatus = "completed";
          turn.usage = event.usage;
        } else if (event.type === "turn.failed" || event.type === "error") {
          terminalStatus = "failed";
          terminalFailureCode = failureCodeFromEvent(event);
          // The first reason is the cause; later ones only report that the turn stopped.
          failureReason ||= (event as Partial<FailedTurnEvent>).error?.reason;
        }
      }
    } catch (error) {
      if (!(error instanceof StreamBrokenError) || signal.aborted || terminalStatus === "completed") throw error;
      failureReason ||= error.message;
    }
    if (this.registry.getRun(run.runId)?.status === "cancelled") {
      return;
    }
    if (terminalStatus !== "completed") {
      console.error(JSON.stringify({
        code: "CODEX_RUN_FAILED",
        runId: run.runId,
        failureCode: terminalFailureCode,
        reason: failureReason,
      }));
      throw new RunExecutionError(terminalFailureCode);
    }
    const codexThreadId = turn.codexThreadId ?? run.codexThreadId;
    if (!codexThreadId) {
      throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
    }
    if (encoder.encode(turn.finalResponse).byteLength > MAX_ASSISTANT_MESSAGE_BYTES) {
      throw new RunExecutionError("RUN_OUTPUT_LIMIT");
    }

    // Engine has saved the turn and the player has read it, so a session that cannot be stored does not fail the run.
    // The thread keeps its last stored session, in which the model does not know this turn.
    const uploaded = await this.exportAndUploadSnapshot(run, codexThreadId, signal).catch((error: unknown) => {
      if (signal.aborted) throw error;
      console.error(JSON.stringify({ code: "SESSION_SNAPSHOT_NOT_STORED", runId: run.runId, failureCode: runErrorCode(error) }));
      return null;
    });
    const completedAt = new Date().toISOString();
    const committed = await this.serializeMutation(() => this.registry.completeRun({
      runId: run.runId,
      codexThreadId: uploaded ? codexThreadId : run.codexThreadId,
      snapshot: uploaded ? uploaded.pointer : run.thread.sessionSnapshot,
      finalResponse: turn.finalResponse || null,
      usage: turn.usage,
      assistantMessages: turn.finalMessageId
        ? [{ id: turn.finalMessageId, text: turn.finalResponse }]
        : [],
      completedAt,
    }));
    if (committed.kind === "cancelled") {
      if (uploaded?.objectWasCreated) {
        await this.deleteSnapshot(uploaded.pointer.objectKey);
      }
      return;
    }
    for (const event of committed.events) {
      this.broadcast(event);
    }
    if (
      uploaded &&
      committed.previousSnapshot &&
      committed.previousSnapshot.objectKey !== uploaded.pointer.objectKey
    ) {
      await this.deleteSnapshot(committed.previousSnapshot.objectKey);
    }
  }

  private async handleCreateRun(
    body: ThreadRunRequest,
    idempotencyKey: string,
    user: FirebaseUser,
    config: ShellCoreConfig,
  ): Promise<Response> {
    if (this.purgingUsers.has(user.uid)) {
      return json({
        error: "User data purge is in progress.",
        code: "USER_DATA_PURGE_IN_PROGRESS",
      }, 409);
    }
    const threadSelection = sanitizeThreadSelection(body.thread);
    const nsfwEnabled = body.nsfwEnabled ?? false;
    const debug = body.debug ?? false;
    const ownModel = body.ownModel ?? false;
    const fingerprint = createIdempotencyFingerprint(body.input, body, { nsfwEnabled, debug, ownModel }, threadSelection);
    const auth = anifyAuthContextFromUser(user);
    if (!auth) {
      return json(anifyLoginRequiredPayload(config.webOrigin, "Anify Firebase login required."), 401);
    }

    if (!debug && !ownModel) {
      try {
        this.options.assertModelProvider();
      } catch (error) {
        return configurationErrorResponse(error);
      }
    }

    const existing = this.registry.getRunByIdempotencyKey(user.uid, idempotencyKey);
    if (existing) {
      if (existing.idempotencyFingerprint !== fingerprint) {
        return json({
          error: "Idempotency-Key was already used for a different request.",
          code: "IDEMPOTENCY_KEY_REUSED",
          runId: existing.runId,
        }, 409);
      }
      return json(toCreateRunResponse(existing), 202);
    }

    if (threadSelection?.mode === "new" && body.gm) {
      const activeNewRun = this.registry.getActiveNewRun(user.uid, body.characters);
      if (activeNewRun) {
        return activeRunResponse(activeNewRun);
      }
    }
    const thread = this.resolveThread(user.uid, body, threadSelection);
    const activeRun = this.registry.getActiveRunForThread(user.uid, thread.id);
    if (activeRun) {
      return activeRunResponse(activeRun);
    }
    if (this.registry.countActiveRuns() >= config.maxConcurrency) {
      return json({
        error: "Codex shell is at per-user concurrency capacity.",
        code: "RUN_CAPACITY_REACHED",
      }, 429);
    }

    const now = new Date().toISOString();
    const runId = this.options.randomUUID?.() ?? crypto.randomUUID();
    const run: StoredRunRecord = {
      runId,
      uid: user.uid,
      thread,
      status: "queued",
      codexThreadId: thread.codexThreadId,
      input: body.input,
      nsfwEnabled,
      debug,
      ownModel,
      idempotencyKey,
      idempotencyFingerprint: fingerprint,
      createdNewThread: threadSelection?.mode === "new",
      engineBearerToken: auth.firebaseIdToken,
      engineBearerExpiresAt: user.firebaseIdTokenExpiresAt,
      finalResponse: null,
      usage: null,
      error: null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };
    // Published before it is stored, so that no stored run can be without a message. A delivery that comes first waits
    // for this mutation; one whose run was never stored finds nothing to do.
    try {
      await this.options.queue.send({ version: 1, shard: await this.options.shardForUid(user.uid), runId });
    } catch {
      return json({ error: "Run enqueue failed.", code: "RUN_ENQUEUE_FAILED" }, 503);
    }
    this.registry.createQueuedRun(run, {
      id: `user:${runId}`,
      uid: user.uid,
      runId,
      threadId: thread.id,
      role: "user",
      content: body.input,
      createdAt: now,
    });
    return json(toCreateRunResponse(run), 202);
  }

  private async handlePurgeUserData(user: FirebaseUser): Promise<Response> {
    let task = this.userPurgeTasks.get(user.uid);
    if (!task) {
      task = this.purgeUserData(user.uid);
      this.userPurgeTasks.set(user.uid, task);
    }
    try {
      await task;
    } finally {
      if (this.userPurgeTasks.get(user.uid) === task) {
        this.userPurgeTasks.delete(user.uid);
      }
    }
    return new Response(null, { status: 204 });
  }

  private async purgeUserData(uid: string): Promise<void> {
    this.purgingUsers.add(uid);
    try {
      const cancellations = await this.serializeMutation(() =>
        this.registry.listActiveRuns(uid).map((run) => {
          const result = this.registry.cancelRun(run.runId, new Date().toISOString());
          return {
            runId: run.runId,
            events: result?.events ?? [],
            controller: this.runControllers.get(run.runId),
            settlement: this.runSettlements.get(run.runId)?.promise,
          };
        })
      );

      const containerCancellations: Promise<unknown>[] = [];
      for (const cancellation of cancellations) {
        for (const event of cancellation.events) {
          this.broadcast(event);
        }
        cancellation.controller?.abort();
        containerCancellations.push(this.cancelInContainer(cancellation.runId));
        this.closeSubscribers(cancellation.runId);
      }

      await Promise.all([
        ...containerCancellations,
        ...cancellations.flatMap((cancellation) =>
          cancellation.settlement ? [cancellation.settlement] : []
        ),
      ]);

      const snapshotObjectKeys = await this.serializeMutation(() =>
        this.registry.listUserSnapshotObjectKeys(uid)
      );
      for (const objectKey of snapshotObjectKeys) {
        await this.options.snapshots.delete(objectKey);
      }
      await this.serializeMutation(() => this.registry.purgeUserData(uid));
    } finally {
      this.purgingUsers.delete(uid);
    }
  }

  private resolveThread(uid: string, { gm, characters }: Cast, selection?: ThreadSelection): ShellThread {
    const kind = gm ? "gm" : "character";
    const now = new Date().toISOString();
    let threadId: string;
    if (kind === "character") {
      threadId = `character:${characters.join("+")}`;
      // What is said in an adventure with a character stays out of the chat at home.
      const world = selection?.id?.startsWith(`${threadId}:`) && selection.id.slice(threadId.length + 1);
      if (world && (CHARACTER_ID.test(world) || TRIAL_ID.test(world))) threadId = `${threadId}:${world}`;
      if (selection?.mode === "new" || (selection?.id && selection.id !== threadId)) {
        throw new HttpError("The thread of a character chat follows from its characters.", 400);
      }
    } else if (selection?.mode === "new") {
      threadId = `gm:${this.options.randomUUID?.() ?? crypto.randomUUID()}`;
    } else if (selection?.id) {
      threadId = normalizeThreadId(selection.id);
      if (!threadId.startsWith("gm:")) {
        throw new HttpError("GM thread.id must start with gm:.", 400);
      }
    } else {
      threadId = ["gm", ...characters, "default"].join(":");
    }

    const existing = this.registry.getThread(uid, threadId);
    // The party of an adventure may change, for example with a new version of its world.
    if (existing) return { ...existing, characters };
    return {
      uid,
      id: threadId,
      kind,
      characters,
      codexThreadId: null,
      sessionSnapshot: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  private async handleCancelRun(runId: string, user: FirebaseUser): Promise<Response> {
    const initial = this.registry.getRun(runId);
    if (!initial || initial.uid !== user.uid) {
      return json({ error: "Run not found." }, 404);
    }
    const result = await this.serializeMutation(() =>
      this.registry.cancelRun(runId, new Date().toISOString())
    );
    if (!result) {
      return json({ error: "Run not found." }, 404);
    }
    for (const event of result.events) {
      this.broadcast(event);
    }
    const controller = this.runControllers.get(runId);
    controller?.abort();
    if (controller) {
      await this.cancelInContainer(runId);
    }
    if (result.events.length > 0) {
      this.closeSubscribers(runId);
    }
    return json(toPublicRunRecord(result.run));
  }

  private handleListMessages(user: FirebaseUser, url: URL): Response {
    const threadId = url.searchParams.get("threadId");
    if (!threadId) {
      return json({ error: "threadId is required." }, 400);
    }
    const normalizedThreadId = normalizeThreadId(threadId);
    if (!this.registry.getThread(user.uid, normalizedThreadId)) {
      return json({ messages: [], nextCursor: null });
    }
    return json(this.registry.listMessages(
      user.uid,
      normalizedThreadId,
      parseMessageLimit(url.searchParams.get("limit")),
      parseMessageCursor(url.searchParams.get("cursor")),
    ));
  }

  private handleGetRun(runId: string, user: FirebaseUser): Response {
    const run = this.registry.getRun(runId);
    if (!run || run.uid !== user.uid) {
      return json({ error: "Run not found." }, 404);
    }
    return json(toPublicRunRecord(run));
  }

  private handleRunEvents(
    request: Request,
    runId: string,
    user: FirebaseUser,
    config: ShellCoreConfig,
  ): Response {
    const run = this.registry.getRun(runId);
    if (!run || run.uid !== user.uid) {
      return json({ error: "Run not found." }, 404);
    }
    if (!isTerminal(run.status) && (this.subscribers.get(runId)?.size ?? 0) >= MAX_SSE_SUBSCRIBERS_PER_RUN) {
      return json({
        error: "Run event subscriber limit reached.",
        code: "SSE_SUBSCRIBER_LIMIT",
      }, 429);
    }
    const afterSeq = parseLastEventId(request.headers.get("last-event-id"));
    const stream = new TransformStream<Uint8Array, Uint8Array>();
    const subscriber: Subscriber = {
      runId,
      writer: stream.writable.getWriter(),
      lastSeq: afterSeq,
      writeChain: Promise.resolve(),
      pendingBytes: 0,
      heartbeat: null,
      signal: request.signal,
      abortHandler: () => undefined,
      closed: false,
    };
    subscriber.abortHandler = () => this.removeSubscriber(subscriber);
    const replay = this.registry.getEventsAfter(runId, afterSeq);
    subscriber.lastSeq = replay.at(-1)?.seq ?? afterSeq;
    // Not counted as pending: the limit is for a reader that is too slow for new events, and a long reply is above it.
    subscriber.writeChain = subscriber.writer
      .write(encoder.encode([": connected\n\n", ...replay.map(({ seq, event }) => formatSseEvent(seq, event))].join("")))
      .catch(() => this.removeSubscriber(subscriber));
    const latestRun = this.registry.getRun(runId);
    if (!latestRun || isTerminal(latestRun.status)) {
      this.closeSubscriber(subscriber);
    } else {
      let set = this.subscribers.get(runId);
      if (!set) {
        set = new Set();
        this.subscribers.set(runId, set);
      }
      set.add(subscriber);
      request.signal.addEventListener("abort", subscriber.abortHandler, { once: true });
      subscriber.heartbeat = setInterval(() => this.enqueueChunk(subscriber, ": heartbeat\n\n"), config.heartbeatIntervalMs);
      if (request.signal.aborted) {
        this.removeSubscriber(subscriber);
      }
      const question = this.questions.get(runId);
      if (question) {
        this.enqueueChunk(subscriber, askedEvent(question));
        this.watchForPhone(question);
      }
    }
    return new Response(stream.readable, { status: 200, headers: sseHeaders() });
  }

  /**
   * Takes a Chat Completions request of the container and answers with a stream that stays open until a page of the
   * player has sent the reply. It sends a sign of life meanwhile, because Node gives up on a silent one after five minutes.
   */
  askPhone(runId: string, chat: string): Response {
    if (!this.runControllers.has(runId) || !this.registry.getRun(runId)?.ownModel) return new Response(null, { status: 404 });
    const { messages, tools = [] } = JSON.parse(chat) as { messages: unknown[]; tools?: unknown[] };
    this.questions.get(runId)?.settle();
    let stop: () => void;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const send = (text: string) => controller.enqueue(encoder.encode(text));
        const heartbeat = setInterval(() => send(": waiting\n\n"), this.options.getConfig().heartbeatIntervalMs);
        const question: ModelQuestion = {
          runId, callId: crypto.randomUUID(), body: JSON.stringify({ messages, tools }), taken: false, away: undefined,
          settle: (stream) => {
            stop();
            if (stream) send(stream);
            controller.close();
          },
        };
        stop = () => {
          clearInterval(heartbeat);
          clearTimeout(question.away);
          if (this.questions.get(runId) === question) this.questions.delete(runId);
        };
        this.questions.set(runId, question);
        send(": waiting\n\n");
        for (const subscriber of this.subscribers.get(runId) ?? []) this.enqueueChunk(subscriber, askedEvent(question));
        this.watchForPhone(question);
      },
      cancel: () => stop(),
    });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  }

  /** Called whenever a question comes or is read, and when a page comes or the last one leaves. Without a page nobody would ever answer. */
  private watchForPhone(question: ModelQuestion): void {
    clearTimeout(question.away);
    const here = this.subscribers.has(question.runId);
    question.taken &&= here;
    if (question.taken) return;
    question.away = setTimeout(
      () => this.runControllers.get(question.runId)?.abort(new RunExecutionError("RUN_PHONE_AWAY")),
      here ? QUESTION_IGNORED_MS : PHONE_AWAY_MS,
    );
  }

  private async handleModelQuestion(request: Request, runId: string, callId: string, user: FirebaseUser): Promise<Response> {
    if (this.registry.getRun(runId)?.uid !== user.uid) return json({ error: "Run not found." }, 404);
    const answer = request.method === "POST" ? readModelAnswer(await readJson<unknown>(request, MAX_MODEL_ANSWER_BYTES)) : undefined;
    if (answer === null) throw new HttpError("The answer of the model has a wrong form.", 400);
    // Looked up only now, because another page may have answered while this one was still sending.
    const question = this.questions.get(runId);
    if (question?.callId !== callId) {
      return json({ error: "This question has been answered or is gone.", code: "MODEL_CALL_ANSWERED" }, 409);
    }
    if (!answer) {
      question.taken = true;
      this.watchForPhone(question);
      return new Response(question.body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
    }
    question.settle(answerStream(answer, question));
    return new Response(null, { status: 204 });
  }

  private applySdkEvent(event: ThreadEvent, turn: CompletedTurnState, runId: string): PublicRunEvent | null {
    if ((event.type === "item.started" || event.type === "item.updated" || event.type === "item.completed")
      && event.item.type === "agent_message" && "phase" in event.item && event.item.phase === "commentary") {
      if (encoder.encode(event.item.text).byteLength > MAX_ASSISTANT_MESSAGE_BYTES) throw new RunExecutionError("RUN_OUTPUT_LIMIT");
      return event.type === "item.completed"
        ? { type: "message.commentary", data: { version: 1, runId, messageId: event.item.id, text: event.item.text } }
        : null;
    }
    const progress = progressForSdkEvent(event);
    if (progress) return { type: "run.progress", data: { version: 1, runId, progress } };
    if (event.type === "thread.started") {
      turn.codexThreadId = event.thread_id;
      return null;
    }
    if (event.type === "item.updated" && event.item.type === "agent_message") {
      const previous = turn.finalMessageId === event.item.id ? turn.finalResponse : "";
      if (!event.item.text.startsWith(previous)) throw new RunExecutionError("RUN_EXECUTION_FAILED");
      if (encoder.encode(event.item.text).byteLength > MAX_ASSISTANT_MESSAGE_BYTES) throw new RunExecutionError("RUN_OUTPUT_LIMIT");
      const delta = event.item.text.slice(previous.length);
      turn.finalMessageId = event.item.id;
      turn.finalResponse = event.item.text;
      return delta ? { type: "message.delta", data: { version: 1, runId, messageId: event.item.id, delta } } : null;
    }
    if (event.type === "item.completed" && event.item.type === "agent_message") {
      turn.finalMessageId = event.item.id;
      turn.finalResponse = event.item.text;
    }
    return null;
  }

  private async restoreSnapshot(runId: string, pointer: SessionSnapshotPointer, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      throw new RunExecutionError("RUN_CANCELLED");
    }
    const object = await this.options.snapshots.get(pointer.objectKey);
    if (!object?.body) {
      throw new RunExecutionError("SESSION_SNAPSHOT_UNAVAILABLE");
    }
    const metadata = object.customMetadata ?? {};
    validateStoredSnapshot(pointer, object, metadata);
    const response = await this.internalFetch("http://container/internal/sessions/restore", {
      method: "POST",
      headers: snapshotRestoreHeaders(pointer, object, metadata),
      body: object.body,
      signal,
    });
    if (!response.ok) {
      logRefusedRequest(runId, "SESSION_SNAPSHOT_INVALID", response.status);
      throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
    }
  }

  private async exportAndUploadSnapshot(
    run: StoredRunRecord,
    codexThreadId: string,
    signal: AbortSignal,
  ): Promise<UploadedSnapshot> {
    if (signal.aborted) {
      throw new RunExecutionError("RUN_CANCELLED");
    }
    const response = await this.internalFetch("http://container/internal/sessions/export", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ codexThreadId }),
      signal,
    });
    this.exportedRuns.add(run.runId);
    if (!response.ok || !response.body) {
      throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
    }
    const descriptor = parseExportDescriptor(response.headers, this.options.getConfig().snapshotMaxBytes);
    if (descriptor.codexThreadId !== codexThreadId) {
      throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
    }
    const objectKey = await snapshotObjectKey(run, codexThreadId);
    const pointer: SessionSnapshotPointer = {
      objectKey,
      relativeRolloutPath: descriptor.relativeRolloutPath,
      codexThreadId,
      sourceRunId: run.runId,
      sha256: descriptor.sha256,
      byteLength: descriptor.byteLength,
      formatVersion: SNAPSHOT_FORMAT_VERSION,
    };
    const metadata = snapshotObjectMetadata(pointer, descriptor);
    const existing = await this.options.snapshots.head(objectKey);
    if (existing) {
      validateExistingSnapshot(existing, metadata, descriptor);
      await response.body.cancel().catch(() => undefined);
      return { pointer, objectWasCreated: false };
    }

    const { body, completion } = fixedLengthBody(response.body, descriptor.gzipByteLength);
    const putPromise = this.options.snapshots.put(objectKey, body, {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: "application/gzip", contentEncoding: "gzip" },
      customMetadata: metadata,
      sha256: descriptor.gzipSha256,
    });
    const [stored] = await Promise.all([putPromise, completion]);
    if (!stored) {
      const raced = await this.options.snapshots.head(objectKey);
      if (!raced) {
        throw new RunExecutionError("SESSION_SNAPSHOT_STORE_FAILED");
      }
      validateExistingSnapshot(raced, metadata, descriptor);
      return { pointer, objectWasCreated: false };
    }
    validateExistingSnapshot(stored, metadata, descriptor);
    return { pointer, objectWasCreated: true };
  }

  private async deleteSnapshot(objectKey: string): Promise<void> {
    await this.options.snapshots.delete(objectKey).catch(() => undefined);
  }

  private async cancelInContainer(runId: string): Promise<void> {
    await this.internalFetch(`http://container/internal/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" })
      .then((response) => response.text())
      .catch(() => undefined);
  }

  /**
   * Read every answer to its end: the container library counts a request as open until then, and the container
   * does not sleep meanwhile. A refusal is read here, because callers look only at its status.
   */
  private async internalFetch(input: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set(INTERNAL_TOKEN_HEADER, this.options.internalToken);
    const response = await this.options.container.fetch(input, { ...init, headers });
    return response.ok ? response : new Response(await response.text(), response);
  }

  private broadcast(event: StoredRunEvent): void {
    const set = this.subscribers.get(event.runId);
    if (!set) {
      return;
    }
    for (const subscriber of set) {
      this.enqueueEvent(subscriber, event);
    }
  }

  private enqueueEvent(subscriber: Subscriber, stored: StoredRunEvent): void {
    if (stored.seq <= subscriber.lastSeq || subscriber.closed) {
      return;
    }
    subscriber.lastSeq = stored.seq;
    this.enqueueChunk(subscriber, formatSseEvent(stored.seq, stored.event));
  }

  private enqueueChunk(subscriber: Subscriber, chunk: string): void {
    if (subscriber.closed) {
      return;
    }
    const encoded = encoder.encode(chunk);
    if (subscriber.pendingBytes + encoded.byteLength > MAX_SSE_PENDING_BYTES) {
      this.removeSubscriber(subscriber);
      return;
    }
    subscriber.pendingBytes += encoded.byteLength;
    subscriber.writeChain = subscriber.writeChain
      .then(() => subscriber.writer.write(encoded))
      .then(
        () => {
          subscriber.pendingBytes -= encoded.byteLength;
        },
        () => {
          subscriber.pendingBytes -= encoded.byteLength;
          this.removeSubscriber(subscriber);
        },
      );
  }

  private closeSubscribers(runId: string): void {
    const set = this.subscribers.get(runId);
    if (!set) {
      return;
    }
    this.subscribers.delete(runId);
    for (const subscriber of set) {
      this.closeSubscriber(subscriber);
    }
  }

  private closeSubscriber(subscriber: Subscriber): void {
    if (subscriber.closed) {
      return;
    }
    this.detachSubscriber(subscriber);
    subscriber.closed = true;
    subscriber.writeChain.then(() => subscriber.writer.close()).catch(() => undefined);
  }

  private removeSubscriber(subscriber: Subscriber): void {
    if (subscriber.closed) {
      return;
    }
    this.detachSubscriber(subscriber);
    subscriber.closed = true;
    subscriber.writer.abort().catch(() => undefined);
  }

  private detachSubscriber(subscriber: Subscriber): void {
    if (subscriber.heartbeat) {
      clearInterval(subscriber.heartbeat);
      subscriber.heartbeat = null;
    }
    subscriber.signal.removeEventListener("abort", subscriber.abortHandler);
    const set = this.subscribers.get(subscriber.runId);
    set?.delete(subscriber);
    if (set?.size === 0) {
      this.subscribers.delete(subscriber.runId);
      const question = this.questions.get(subscriber.runId);
      if (question) this.watchForPhone(question);
    }
  }

  private serializeMutation<T>(operation: () => Promise<T> | T): Promise<T> {
    const result = this.mutationTail.then(operation, operation);
    this.mutationTail = result.then(() => undefined, () => undefined);
    return result;
  }
}

function askedEvent({ runId, callId }: ModelQuestion): string {
  return formatSseEvent(null, { type: "model.asked", data: { version: 1, runId, callId } });
}

async function readJson<T>(request: Request, maxBytes = MAX_RUN_REQUEST_BYTES): Promise<T> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/u.test(declaredLength) && Number(declaredLength) > maxBytes) {
    throw new HttpError("Request body is too large.", 413, "REQUEST_BODY_TOO_LARGE");
  }
  if (!request.body) {
    throw new HttpError("Invalid JSON body.", 400);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new HttpError("Request body is too large.", 413, "REQUEST_BODY_TOO_LARGE");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError("Invalid JSON body.", 400);
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    throw new HttpError("Invalid JSON body.", 400);
  }
}

/** @internal Exported only for focused parser contract tests. */
export async function* readNdjson(stream: ReadableStream<Uint8Array>): AsyncGenerator<ThreadEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let pendingLineBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read().catch((error: unknown) => {
        throw new StreamBrokenError(error instanceof Error ? error.message : String(error));
      });
      if (done) {
        break;
      }
      pendingLineBytes = measureNdjsonLineBytes(value, pendingLineBytes);
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          yield JSON.parse(trimmed) as ThreadEvent;
        }
      }
    }
    buffer += decoder.decode();
    const remaining = buffer.trim();
    if (remaining) {
      yield JSON.parse(remaining) as ThreadEvent;
    }
  } catch (error) {
    await reader.cancel(error).catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function measureNdjsonLineBytes(chunk: Uint8Array, pendingLineBytes: number): number {
  let segmentStart = 0;
  for (let index = 0; index < chunk.byteLength; index += 1) {
    if (chunk[index] !== 0x0a) {
      continue;
    }
    if (pendingLineBytes + index - segmentStart > MAX_NDJSON_LINE_BYTES) {
      throw new RunExecutionError("RUN_OUTPUT_LIMIT");
    }
    pendingLineBytes = 0;
    segmentStart = index + 1;
  }
  pendingLineBytes += chunk.byteLength - segmentStart;
  if (pendingLineBytes > MAX_NDJSON_LINE_BYTES) {
    throw new RunExecutionError("RUN_OUTPUT_LIMIT");
  }
  return pendingLineBytes;
}

export function configurationErrorResponse(error: unknown): Response {
  const message = error instanceof Error ? error.message : "Codex Shell model provider is not configured.";
  console.error(JSON.stringify({ code: "SHELL_CONFIGURATION_ERROR", message }));
  return json({ code: "SHELL_CONFIGURATION_ERROR", error: message }, 503);
}

function sanitizeRunRequest(value: unknown): ThreadRunRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError("Expected a JSON object.", 400);
  }
  const raw = value as Record<string, unknown>;
  const unknownFields = Object.keys(raw).filter((key) => !["input", "gm", "characters", "thread", "nsfwEnabled", "debug", "ownModel"].includes(key));
  if (unknownFields.length > 0) {
    throw new HttpError(`Unknown run field '${unknownFields[0]}'.`, 400);
  }
  if (typeof raw.input !== "string" || raw.input.trim() === "") {
    throw new HttpError("input must be a non-empty string.", 400);
  }
  if (encoder.encode(raw.input).byteLength > MAX_INPUT_BYTES) {
    throw new HttpError(`input must not exceed ${MAX_INPUT_BYTES} UTF-8 bytes.`, 413);
  }
  const request: ThreadRunRequest = { input: raw.input, ...sanitizeCast(raw) };
  for (const key of ["nsfwEnabled", "debug", "ownModel"] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    if (typeof value !== "boolean") {
      throw new HttpError(`${key} must be a boolean.`, 400);
    }
    request[key] = value;
  }
  if (request.debug && request.ownModel) throw new HttpError("debug and ownModel cannot be combined.", 400);
  if (request.characters.some((id) => TRIAL_ID.test(id))) request.nsfwEnabled = false;
  if (raw.thread !== undefined) {
    const thread = sanitizeThreadSelection(raw.thread);
    if (thread) {
      request.thread = thread;
    }
  }
  return request;
}

function sanitizeCast({ gm, characters }: Record<string, unknown>): Cast {
  if (typeof gm !== "boolean") {
    throw new HttpError("gm must be a boolean.", 400);
  }
  if (!Array.isArray(characters) || characters.length > MAX_CHARACTERS
    || !characters.every((id) => typeof id === "string" && (CHARACTER_ID.test(id) || TRIAL_ID.test(id))) || new Set(characters).size !== characters.length) {
    throw new HttpError(`characters must be an array of at most ${MAX_CHARACTERS} different IDs of 2 to 40 lowercase letters, numbers and dashes, or IDs for trying a character out.`, 400);
  }
  // Nobody has reviewed its text. A GM reaches the save and paid pictures, and a group the memories of the others, which a GM reads later.
  if ((gm || characters.length > 1) && characters.some((id) => TRIAL_ID.test(id))) {
    throw new HttpError("A character that is not published yet speaks only alone.", 400);
  }
  if (!gm && characters.length === 0) {
    throw new HttpError("A run needs the GM or a character.", 400);
  }
  return { gm, characters: (characters as string[]).sort() };
}

function sanitizeIdempotencyKey(value: string | null): string {
  if (!value) {
    throw new HttpError("Idempotency-Key header is required.", 400);
  }
  const key = value.trim();
  if (!/^[A-Za-z0-9._:-]{1,128}$/u.test(key)) {
    throw new HttpError("Idempotency-Key must be 1-128 letters, numbers, dot, underscore, colon, or dash.", 400);
  }
  return key;
}

function sanitizeThreadSelection(selection: unknown): ThreadSelection | undefined {
  if (selection === undefined || selection === null) {
    return undefined;
  }
  if (typeof selection !== "object" || Array.isArray(selection)) {
    throw new HttpError("thread must be an object.", 400);
  }
  const raw = selection as Record<string, unknown>;
  const unknownFields = Object.keys(raw).filter((key) => key !== "id" && key !== "mode");
  if (unknownFields.length > 0) {
    throw new HttpError(`Unknown thread field '${unknownFields[0]}'.`, 400);
  }
  const sanitized: ThreadSelection = {};
  if (raw.id !== undefined) {
    if (typeof raw.id !== "string") {
      throw new HttpError("thread.id must be a string.", 400);
    }
    sanitized.id = normalizeThreadId(raw.id);
  }
  if (raw.mode !== undefined) {
    if (raw.mode !== "continue" && raw.mode !== "new") {
      throw new HttpError("thread.mode must be continue or new.", 400);
    }
    sanitized.mode = raw.mode;
  }
  if (sanitized.mode === "new" && sanitized.id !== undefined) {
    throw new HttpError("thread.id cannot be combined with thread.mode=new.", 400);
  }
  return sanitized;
}

function createIdempotencyFingerprint(input: string, { gm, characters }: Cast, modes: { nsfwEnabled: boolean; debug: boolean; ownModel: boolean }, selection?: ThreadSelection): string {
  const thread = selection?.mode === "new" ? { mode: "new" as const } : selection?.id ? { id: selection.id } : null;
  return JSON.stringify({ input, gm, characters, thread, ...modes });
}

function normalizeThreadId(value: string): string {
  const id = value.trim();
  if (!id) {
    throw new HttpError("thread.id must be a non-empty string.", 400);
  }
  if (!/^[a-zA-Z0-9:._+-]{1,400}$/u.test(id)) {
    throw new HttpError("thread.id may only contain letters, numbers, colon, dot, underscore, plus, or dash.", 400);
  }
  return id;
}

function parseMessageLimit(value: string | null): number {
  if (value === null) {
    return DEFAULT_MESSAGE_LIMIT;
  }
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_MESSAGE_LIMIT) {
    throw new HttpError(`limit must be an integer from 1 to ${MAX_MESSAGE_LIMIT}.`, 400);
  }
  return limit;
}

function parseMessageCursor(value: string | null): number | undefined {
  if (value === null) {
    return undefined;
  }
  const cursor = Number(value);
  if (!Number.isSafeInteger(cursor) || cursor < 1) {
    throw new HttpError("cursor is invalid.", 400);
  }
  return cursor;
}

function parseLastEventId(value: string | null): number {
  if (value === null || value === "") {
    return 0;
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 0) {
    throw new HttpError("Last-Event-ID must be a non-negative integer.", 400);
  }
  return id;
}

function toCreateRunResponse(run: StoredRunRecord): CreateRunResponse {
  return {
    runId: run.runId,
    status: run.status,
    ...castOf(run.thread),
    thread: toPublicShellThread(run.thread),
  };
}

function activeRunResponse(run: StoredRunRecord): Response {
  return json({
    error: "A run is already active for this thread.",
    code: "THREAD_RUN_ACTIVE",
    runId: run.runId,
    status: run.status,
    ...castOf(run.thread),
    thread: toPublicShellThread(run.thread),
  }, 409);
}

function anifyAuthContextFromUser(user: FirebaseUser): AnifyAuthContext | undefined {
  if (!user.firebaseIdToken) {
    return undefined;
  }
  return { firebaseIdToken: user.firebaseIdToken, uid: user.uid };
}

function authContextForRun(run: StoredRunRecord): AnifyAuthContext {
  if (!run.engineBearerToken) {
    throw new RunExecutionError("RUN_AUTH_EXPIRED");
  }
  return { firebaseIdToken: run.engineBearerToken, uid: run.uid };
}

async function snapshotObjectKey(run: StoredRunRecord, codexThreadId: string): Promise<string> {
  const identity = [run.uid, run.thread.id, codexThreadId, run.runId].join("\n");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(identity));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `session-snapshots/${hex}.jsonl.gz`;
}

function parseExportDescriptor(headers: Headers, maxBytes: number): SessionExportDescriptor {
  const relativeRolloutPath = requiredHeader(headers, "x-anify-rollout-path");
  const codexThreadId = requiredHeader(headers, "x-anify-codex-thread-id");
  const sha256 = requiredSha256(headers, "x-anify-sha256");
  const gzipSha256 = requiredSha256(headers, "x-anify-gzip-sha256");
  const byteLength = requiredLength(headers, "x-anify-byte-length", maxBytes);
  const gzipByteLength = requiredLength(headers, "content-length", maxBytes + 1024 * 1024);
  const formatVersion = Number(requiredHeader(headers, "x-anify-snapshot-format"));
  if (formatVersion !== SNAPSHOT_FORMAT_VERSION) {
    throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
  }
  return {
    relativeRolloutPath,
    codexThreadId,
    sha256,
    byteLength,
    gzipSha256,
    gzipByteLength,
    formatVersion,
  };
}

function snapshotObjectMetadata(
  pointer: SessionSnapshotPointer,
  descriptor: SessionExportDescriptor,
): Record<string, string> {
  return {
    relativeRolloutPath: pointer.relativeRolloutPath,
    codexThreadId: pointer.codexThreadId,
    sourceRunId: pointer.sourceRunId,
    sha256: pointer.sha256,
    byteLength: String(pointer.byteLength),
    formatVersion: String(pointer.formatVersion),
    gzipSha256: descriptor.gzipSha256,
    gzipByteLength: String(descriptor.gzipByteLength),
  };
}

function validateExistingSnapshot(
  object: R2Object,
  expected: Record<string, string>,
  descriptor: SessionExportDescriptor,
): void {
  if (object.size !== descriptor.gzipByteLength || !metadataEquals(object.customMetadata, expected)) {
    throw new RunExecutionError("SESSION_SNAPSHOT_CONFLICT");
  }
}

function validateStoredSnapshot(
  pointer: SessionSnapshotPointer,
  object: R2Object,
  metadata: Record<string, string>,
): void {
  const expected = {
    relativeRolloutPath: pointer.relativeRolloutPath,
    codexThreadId: pointer.codexThreadId,
    sourceRunId: pointer.sourceRunId,
    sha256: pointer.sha256,
    byteLength: String(pointer.byteLength),
    formatVersion: String(pointer.formatVersion),
  };
  for (const [key, value] of Object.entries(expected)) {
    if (metadata[key] !== value) {
      throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
    }
  }
  if (!/^[a-f0-9]{64}$/u.test(metadata.gzipSha256 ?? "")) {
    throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
  }
  if (Number(metadata.gzipByteLength) !== object.size || object.size <= 0) {
    throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
  }
}

function snapshotRestoreHeaders(
  pointer: SessionSnapshotPointer,
  object: R2Object,
  metadata: Record<string, string>,
): Headers {
  const headers = new Headers({
    "content-type": "application/gzip",
    "content-length": String(object.size),
    "x-anify-rollout-path": pointer.relativeRolloutPath,
    "x-anify-codex-thread-id": pointer.codexThreadId,
    "x-anify-sha256": pointer.sha256,
    "x-anify-byte-length": String(pointer.byteLength),
    "x-anify-gzip-sha256": metadata.gzipSha256 ?? "",
    "x-anify-snapshot-format": String(pointer.formatVersion),
  });
  return headers;
}

function metadataEquals(actual: Record<string, string> | undefined, expected: Record<string, string>): boolean {
  if (!actual || Object.keys(actual).length !== Object.keys(expected).length) {
    return false;
  }
  return Object.entries(expected).every(([key, value]) => actual[key] === value);
}

function fixedLengthBody(
  source: ReadableStream,
  length: number,
): { body: ReadableStream; completion: Promise<void> } {
  const FixedLength = (globalThis as typeof globalThis & {
    FixedLengthStream?: new (expectedLength: number) => {
      readable: ReadableStream;
      writable: WritableStream;
    };
  }).FixedLengthStream;
  if (!FixedLength) {
    return { body: source, completion: Promise.resolve() };
  }
  const fixed = new FixedLength(length);
  return { body: fixed.readable, completion: pumpReadable(source, fixed.writable) };
}

async function pumpReadable(source: ReadableStream, destination: WritableStream): Promise<void> {
  const reader = source.getReader();
  const writer = destination.getWriter();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      await writer.write(value);
    }
    await writer.close();
  } catch (error) {
    await Promise.allSettled([reader.cancel(error), writer.abort(error)]);
    throw error;
  } finally {
    reader.releaseLock();
    writer.releaseLock();
  }
}

function requiredHeader(headers: Headers, name: string): string {
  const value = headers.get(name)?.trim();
  if (!value) {
    throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
  }
  return value;
}

function requiredSha256(headers: Headers, name: string): string {
  const value = requiredHeader(headers, name).toLowerCase();
  if (!/^[a-f0-9]{64}$/u.test(value)) {
    throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
  }
  return value;
}

function requiredLength(headers: Headers, name: string, max: number): number {
  const value = Number(requiredHeader(headers, name));
  if (!Number.isSafeInteger(value) || value <= 0 || value > max) {
    throw new RunExecutionError("SESSION_SNAPSHOT_INVALID");
  }
  return value;
}

function runErrorCode(error: unknown): string {
  if (error instanceof RunExecutionError) {
    return error.code === "RUN_CANCELLED" ? "RUN_EXECUTION_FAILED" : error.code;
  }
  return "RUN_EXECUTION_FAILED";
}

function createRunSettlement(): RunSettlement {
  let resolve!: () => void;
  const promise = new Promise<void>((settled) => {
    resolve = settled;
  });
  return { promise, resolve };
}

function failureCodeFromEvent(event: ThreadEvent): string {
  const error = (event as ThreadEvent & { error?: unknown }).error;
  const message = error && typeof error === "object" && "message" in error
    ? (error as { message?: unknown }).message
    : null;
  return message === "RUN_TIMEOUT"
    || message === "RUN_CANCELLED"
    || message === "RUN_PROVIDER_UNAVAILABLE"
    || message === "RUN_EXECUTION_FAILED"
    ? message
    : "RUN_EXECUTION_FAILED";
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function errorResponse(error: unknown, webOrigin: () => string): Response {
  if (error instanceof HttpError || isStatusError(error)) {
    if (error.statusCode === 401) {
      return json(anifyLoginRequiredPayload(webOrigin(), "Anify Firebase login required."), 401);
    }
    return json({
      error: error.message,
      ...(error instanceof HttpError && error.code ? { code: error.code } : {}),
    }, error.statusCode);
  }
  return json({ error: "Internal server error.", code: "INTERNAL_ERROR" }, 500);
}

class HttpError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode: number, readonly code?: string) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
  }
}

/** The connection to the container broke, unlike an answer that cannot be read. */
class StreamBrokenError extends Error {}

function logRefusedRequest(runId: string, failureCode: string, status: number): void {
  console.error(JSON.stringify({ code: "CODEX_RUN_FAILED", runId, failureCode, status }));
}

class RunExecutionError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "RunExecutionError";
  }
}

function isStatusError(error: unknown): error is Error & { statusCode: number } {
  return error instanceof Error && Number.isInteger((error as { statusCode?: unknown }).statusCode);
}

function isTerminal(status: RunStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}
