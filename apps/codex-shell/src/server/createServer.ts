import { createHash, timingSafeEqual } from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import type { ThreadEvent } from "@openai/codex-sdk";
import { anifyLoginRequiredPayload } from "../shared/anifyAuth.js";
import type { PluginContext } from "../shared/pluginContext.js";
import type { FailedTurnEvent, InternalRunRequest } from "../shared/types.js";
import {
  CodexRunError,
  type CodexRunFailureCode,
  CodexRunner,
} from "./codexRunner.js";
import type { ServerConfig } from "./config.js";
import {
  inspectPluginState,
  type PluginRuntimeState,
  resolvePluginContext,
} from "./pluginBootstrap.js";
import {
  exportHeaders,
  nodeReadable,
  restoreDescriptorFromHeaders,
  SessionSnapshotService,
  SnapshotError,
} from "./sessionSnapshots.js";
import { TurnDrain } from "./turnDrain.js";

type PluginRuntimePort = {
  inspectPluginState(): PluginRuntimeState;
  resolvePluginContext(plugins: unknown): PluginContext;
};

export type CreateServerOptions = {
  config: ServerConfig;
  runner?: CodexRunner;
  pluginRuntime?: PluginRuntimePort;
  snapshots?: SessionSnapshotService;
  turns?: TurnDrain;
  reportRunFailure?: (entry: RunFailureLogEntry) => void;
  logger?: boolean;
};

type RunFailureLogEntry = {
  code: "CODEX_RUN_FAILED";
  runId: string;
  failureCode: CodexRunFailureCode;
  errorName: string;
  message: string;
};

export function createServer(options: CreateServerOptions): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 128 * 1024,
  });
  app.addContentTypeParser("application/gzip", (_request, payload, done) => done(null, payload));
  app.addHook("onRequest", async (request, reply) => {
    const supplied = request.headers["x-anify-shell-internal-token"];
    if (!constantTimeTokenMatches(options.config.internalToken, supplied)) {
      await reply.code(401).send({ error: "Unauthorized.", code: "INTERNAL_AUTH_REQUIRED" });
    }
  });

  const runner = options.runner ?? new CodexRunner({ config: options.config });
  const pluginRuntime = options.pluginRuntime ?? defaultPluginRuntime;
  const snapshots = options.snapshots ?? new SessionSnapshotService(
    options.config.codexHome,
    options.config.snapshotMaxBytes,
  );
  const reportRunFailure = options.reportRunFailure ?? defaultRunFailureReporter;
  const runControllers = new Map<string, AbortController>();
  const turns = options.turns ?? new TurnDrain();
  const refuseStopping = (reply: FastifyReply) =>
    reply.code(503).send({ error: "Shell container is stopping.", code: "SHELL_CONTAINER_STOPPING" });
  const beginRequest = (request: "restore" | "run" | "export", reply: FastifyReply): boolean => {
    if (!turns.begin(request)) {
      void refuseStopping(reply);
      return false;
    }
    reply.raw.once("close", () => turns.end());
    return true;
  };

  app.get("/internal/ready", async (_request, reply) => turns.stopping
    ? refuseStopping(reply)
    : { ok: true, ...pluginRuntime.inspectPluginState() });

  // Only for the previous Worker, which an active player keeps for up to an hour after a release.
  app.post<{ Body: { plugins?: unknown } }>("/internal/plugin-context", async (request, reply) => {
    try {
      return pluginRuntime.resolvePluginContext(request.body?.plugins);
    } catch (error) {
      await reply.code(400).send({ error: error instanceof Error ? error.message : "Invalid plugins." });
    }
  });

  app.post<{ Body: InternalRunRequest }>("/internal/run-stream", async (request, reply) => {
    const validationError = validateRunRequest(request.body, options.config.runTimeoutMs);
    if (validationError) {
      await reply.code(400).send({ error: validationError });
      return;
    }
    if (!request.body.anifyAuth) {
      await reply.code(401).send(anifyLoginRequiredPayload("Anify Firebase bearer required."));
      return;
    }
    if (!beginRequest("run", reply)) return reply;

    reply.raw.writeHead(200, {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-cache, no-transform",
    });
    const controller = new AbortController();
    const abortOnDisconnect = () => {
      if (!reply.raw.writableEnded) {
        controller.abort();
      }
    };
    reply.raw.once("close", abortOnDisconnect);
    runControllers.set(request.body.runId, controller);
    let observedFailureCode: CodexRunFailureCode | null = null;
    try {
      for await (const event of runner.run(request.body, controller.signal)) {
        if (event.type === "turn.failed" || event.type === "error") {
          const failure = failureFromSdkEvent(event);
          observedFailureCode = preferredFailureCode(observedFailureCode, failure.code);
          const entry = runFailureLog(request.body.runId, observedFailureCode, failure.error);
          if (failure.message) reportRunFailure(entry);
          writeNdjson(reply.raw, failedTurn(entry));
        } else {
          if (event.type === "turn.completed") turns.expect("export");
          writeNdjson(reply.raw, event);
        }
      }
      reply.raw.end();
    } catch (error) {
      const failureCode = preferredFailureCode(
        observedFailureCode,
        failureCodeFor(error, controller.signal.aborted),
      );
      const entry = runFailureLog(request.body.runId, failureCode, error);
      reportRunFailure(entry);
      if (!reply.raw.writableEnded) {
        writeNdjson(reply.raw, failedTurn(entry));
        reply.raw.end();
      }
    } finally {
      reply.raw.off("close", abortOnDisconnect);
      runControllers.delete(request.body.runId);
    }
  });

  app.post<{ Params: { runId: string } }>("/internal/runs/:runId/cancel", async (request, reply) => {
    const controller = runControllers.get(request.params.runId);
    if (!controller) {
      await reply.code(404).send({ error: "Run not found." });
      return;
    }
    controller.abort();
    await reply.code(202).send({ runId: request.params.runId, status: "cancelling" });
  });

  app.post<{ Body: { codexThreadId?: unknown } }>("/internal/sessions/export", async (request, reply) => {
    if (typeof request.body?.codexThreadId !== "string") {
      await reply.code(400).send({ error: "Invalid snapshot request.", code: "SNAPSHOT_REQUEST_INVALID" });
      return;
    }
    try {
      if (!beginRequest("export", reply)) return reply;
      const exported = await snapshots.exportSession(request.body.codexThreadId);
      for (const [name, value] of Object.entries(exportHeaders(exported.descriptor))) {
        reply.header(name, value);
      }
      reply.raw.once("close", () => void exported.cleanup());
      return reply.send(exported.stream);
    } catch (error) {
      const code = error instanceof SnapshotError ? error.code : "SNAPSHOT_EXPORT_FAILED";
      console.error(JSON.stringify({ code: "SNAPSHOT_EXPORT_FAILED", reason: code }));
      await reply.code(422).send({ error: "Snapshot export failed.", code });
    }
  });

  app.post("/internal/sessions/restore", async (request, reply) => {
    if (!beginRequest("restore", reply)) return reply;
    try {
      const descriptor = restoreDescriptorFromHeaders(request.headers);
      await snapshots.restoreSession(nodeReadable(request.body), descriptor);
      turns.expect("run");
      await reply.code(204).send();
    } catch (error) {
      const code = error instanceof SnapshotError ? error.code : "SNAPSHOT_RESTORE_FAILED";
      await reply.code(422).send({ error: "Snapshot restore failed.", code });
    }
  });

  return app;
}

const defaultPluginRuntime: PluginRuntimePort = { inspectPluginState, resolvePluginContext };

export function constantTimeTokenMatches(expected: string, supplied: string | string[] | undefined): boolean {
  const candidate = typeof supplied === "string" ? supplied : "";
  const expectedDigest = createHash("sha256").update(expected).digest();
  const candidateDigest = createHash("sha256").update(candidate).digest();
  return timingSafeEqual(expectedDigest, candidateDigest) && candidate.length === expected.length;
}

function validateRunRequest(body: InternalRunRequest, maxRunTimeoutMs: number): string | null {
  if (!body || typeof body !== "object") return "Expected JSON body.";
  if (typeof body.uid !== "string" || body.uid.trim() === "") return "uid is required.";
  if (typeof body.runId !== "string" || body.runId.trim() === "") return "runId is required.";
  if (body.codexThreadId !== null && typeof body.codexThreadId !== "string") return "codexThreadId must be a string or null.";
  if (!body.thread || typeof body.thread !== "object") return "thread is required.";
  if (typeof body.thread.uid !== "string" || body.thread.uid.trim() === "") return "thread.uid is required.";
  if (typeof body.thread.id !== "string" || body.thread.id.trim() === "") return "thread.id is required.";
  if (body.thread.kind !== "character" && body.thread.kind !== "gm") return "thread.kind must be character or gm.";
  if (typeof body.thread.pluginKey !== "string" || body.thread.pluginKey.trim() === "") return "thread.pluginKey is required.";
  if (body.thread.uid !== body.uid) return "thread.uid must match uid.";
  if (body.thread.codexThreadId !== null && typeof body.thread.codexThreadId !== "string") return "thread.codexThreadId must be a string or null.";
  if (typeof body.input !== "string" || body.input.trim() === "") return "input is required.";
  if (typeof body.nsfwEnabled !== "boolean") return "nsfwEnabled must be a boolean.";
  if (body.debug !== undefined && typeof body.debug !== "boolean") return "debug must be a boolean.";
  if (!body.pluginContext || typeof body.pluginContext !== "object") return "pluginContext is required.";
  if (typeof body.pluginContext.key !== "string" || body.pluginContext.key.trim() === "") return "pluginContext.key is required.";
  if (body.thread.pluginKey !== body.pluginContext.key) return "thread.pluginKey must match pluginContext.key.";
  if (!Array.isArray(body.pluginContext.plugins) || body.pluginContext.plugins.length === 0) return "pluginContext.plugins is required.";
  if (!body.pluginContext.plugins.every((plugin) => typeof plugin === "string" && plugin.trim() !== "")) return "pluginContext.plugins must contain non-empty strings.";
  if (!Array.isArray(body.pluginContext.skills) || body.pluginContext.skills.length === 0) return "pluginContext.skills is required.";
  if (!body.pluginContext.skills.every((skill) => typeof skill === "string" && skill.trim() !== "")) return "pluginContext.skills must contain non-empty strings.";
  if (body.anifyAuth !== undefined) {
    if (!body.anifyAuth || typeof body.anifyAuth !== "object") return "anifyAuth must be an object.";
    if (typeof body.anifyAuth.firebaseIdToken !== "string" || body.anifyAuth.firebaseIdToken.trim() === "") return "anifyAuth.firebaseIdToken is required.";
    if (typeof body.anifyAuth.uid !== "string" || body.anifyAuth.uid.trim() === "") return "anifyAuth.uid is required.";
    if (body.anifyAuth.uid !== body.uid) return "anifyAuth.uid must match uid.";
  }
  if (!Number.isInteger(body.runTimeoutMs) || body.runTimeoutMs <= 0 || body.runTimeoutMs > maxRunTimeoutMs) {
    return "runTimeoutMs is invalid.";
  }
  return null;
}

/** The Worker logs the reason, which never leaves it. */
function failedTurn(entry: RunFailureLogEntry): FailedTurnEvent {
  return { type: "turn.failed", error: { message: entry.failureCode, reason: entry.message } };
}

function writeNdjson(stream: NodeJS.WritableStream, event: ThreadEvent): void {
  stream.write(`${JSON.stringify(event)}\n`);
}

function failureFromSdkEvent(
  event: ThreadEvent,
): { code: CodexRunFailureCode; error: unknown; message: string } {
  const error = (event as ThreadEvent & { error?: unknown }).error;
  const message = errorMessage(error);
  return {
    code: failureCodeFromMessage(message),
    error,
    message,
  };
}

function failureCodeFor(error: unknown, aborted: boolean): CodexRunFailureCode {
  if (error instanceof CodexRunError) return error.code;
  return aborted ? "RUN_CANCELLED" : "RUN_EXECUTION_FAILED";
}

function runFailureLog(
  runId: string,
  failureCode: CodexRunFailureCode,
  error: unknown,
): RunFailureLogEntry {
  return {
    code: "CODEX_RUN_FAILED",
    runId,
    failureCode,
    errorName: error instanceof Error ? error.name : "Error",
    message: redactErrorMessage(errorMessage(error)),
  };
}

function errorMessage(error: unknown): string {
  if (error === undefined || error === null) return "";
  if (error instanceof Error) {
    const cause = error.cause instanceof Error && error.cause.message.trim() ? error.cause : error;
    // JSON.parse quotes the text it could not read, which may be a prompt or a reply.
    return cause instanceof SyntaxError ? "invalid JSON" : cause.message;
  }
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(error);
}

function redactErrorMessage(message: string): string {
  return message
    .replace(/\bhttps?:\/\/\S+/giu, "[REDACTED_URL]")
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/gu, "[REDACTED_KEY]")
    .replace(/\bBearer\s+\S+/giu, "Bearer [REDACTED]")
    .replace(/\b(api[_-]?key|token|secret)\s*[=:]\s*\S+/giu, "$1=[REDACTED]")
    .slice(0, 512);
}

function isCodexRunFailureCode(value: string): value is CodexRunFailureCode {
  return value === "RUN_TIMEOUT"
    || value === "RUN_CANCELLED"
    || value === "RUN_PROVIDER_UNAVAILABLE"
    || value === "RUN_EXECUTION_FAILED";
}

function failureCodeFromMessage(message: string): CodexRunFailureCode {
  if (isCodexRunFailureCode(message)) return message;
  if (/\b(?:429|5\d\d)\b|bad gateway|service unavailable|upstream unavailable/iu.test(message)) {
    return "RUN_PROVIDER_UNAVAILABLE";
  }
  return "RUN_EXECUTION_FAILED";
}

function preferredFailureCode(
  current: CodexRunFailureCode | null,
  incoming: CodexRunFailureCode,
): CodexRunFailureCode {
  if (!current) return incoming;
  const priority: Record<CodexRunFailureCode, number> = {
    RUN_EXECUTION_FAILED: 0,
    RUN_PROVIDER_UNAVAILABLE: 1,
    RUN_TIMEOUT: 2,
    RUN_CANCELLED: 3,
  };
  return priority[incoming] > priority[current] ? incoming : current;
}

function defaultRunFailureReporter(entry: RunFailureLogEntry): void {
  console.error(JSON.stringify(entry));
}
