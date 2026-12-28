import { env as workerEnv } from "cloudflare:workers";
import { Container, ContainerProxy, getContainer, type StopParams } from "@cloudflare/containers";
import { Hono } from "hono";
import { CodexShellCore, configurationErrorResponse } from "./core/shellCore.js";
import { anifyLoginRequiredPayload } from "./shared/anifyAuth.js";
import { PERSONAS_PATH } from "./shared/enginePaths.js";
import { PHONE_HOST } from "./shared/modelGateway.js";
import type { QueuedRunMessage } from "./shared/types.js";
import {
  allowedContainerHosts,
  assertModelProviderCredentials,
  assertStartable,
  collectContainerEnv,
  workerConfigFromEnv,
  type WorkerEnv,
} from "./worker/env.js";
import { verifyFirebaseAuthorizationHeader } from "./worker/firebaseJwt.js";
import { engineEgress } from "./worker/engineEgress.js";
import { phoneEgress } from "./worker/phoneEgress.js";
import { modelEgress } from "./worker/modelEgress.js";
import { DurableObjectRuntimeRegistry } from "./worker/registry.js";

export { ContainerProxy };

export class CodexShell extends Container<WorkerEnv> {
  defaultPort = 28787;
  sleepAfter = "4m";
  enableInternet = false;
  interceptHttps = true;
  allowedHosts: string[];
  private readonly core: CodexShellCore;

  constructor(ctx: DurableObjectState<Record<string, never>>, env: WorkerEnv) {
    super(ctx, env);
    const registry = new DurableObjectRuntimeRegistry(ctx.storage);
    const internalToken = registry.getOrCreateInternalToken(randomControlToken);
    this.envVars = collectContainerEnv(env, internalToken);
    this.allowedHosts = allowedContainerHosts(env);
    this.core = new CodexShellCore({
      registry,
      getConfig: () => workerConfigFromEnv(env),
      assertModelProvider: () => assertModelProviderCredentials(env),
      auth: { verify: verifyFirebaseAuthorizationHeader },
      container: { fetch: (input, init) => this.containerFetch(input, init) },
      queue: env.CODEX_RUN_QUEUE,
      snapshots: env.CODEX_SESSION_SNAPSHOTS,
      shardForUid: userShardFromUid,
      characterExists: async (id) =>
        (await env.ENGINE_PROMPTS.fetch(new URL(PERSONAS_PATH + id, env.ANIFY_ENGINE_MCP_URL), { method: "HEAD" })).status !== 404,
      internalToken,
    });
  }

  override fetch(request: Request): Promise<Response> {
    return this.core.fetch(request);
  }

  async executeQueuedRun(runId: string): Promise<void> {
    await this.core.executeQueuedRun(runId);
  }

  async failExhaustedRun(runId: string): Promise<void> {
    await this.core.failExhaustedRun(runId);
  }

  /** Called only by the egress of this container, so no address of the public API leads here. */
  async askPhone(runId: string, chat: string): Promise<Response> {
    return this.core.askPhone(runId, chat);
  }

  override onStart() {
    console.log(JSON.stringify({ code: "CODEX_SHELL_CONTAINER_STARTED" }));
  }

  override async onStop({ exitCode, reason }: StopParams) {
    console.log(JSON.stringify({ code: "CODEX_SHELL_CONTAINER_STOPPED", exitCode, reason }));
    await this.core.interruptActiveRuns();
  }

  override onError() {
    console.error(JSON.stringify({ code: "CODEX_SHELL_CONTAINER_ERROR" }));
  }
}

// Assigned here because a static class field would bypass the Container setter that registers handlers.
// It needs the environment while loading, so a malformed address of the gateway or of Engine stops the Worker from starting.
CodexShell.outboundByHost = { ...engineEgress(workerEnv), ...modelEgress(workerEnv), [PHONE_HOST]: phoneEgress };

const app = new Hono<{ Bindings: WorkerEnv }>();

app.get("/", (c) => c.text(
  "Available endpoints:\n" +
    "GET /health - Check the shell Worker\n" +
    "GET /ready - Start and check the authenticated user's shell container\n" +
    "POST /v1/runs - Queue a Codex run\n" +
    "DELETE /v1/user-data - Delete the authenticated user's shell data\n" +
    "GET /v1/runs/<RUN_ID> - Read run status\n" +
    "GET /v1/runs/<RUN_ID>/events - Stream public run events\n" +
    "GET /v1/runs/<RUN_ID>/model/<CALL_ID> - Read a question for the model of the player\n" +
    "POST /v1/runs/<RUN_ID>/model/<CALL_ID> - Answer it\n" +
    "GET /v1/messages?threadId=<THREAD_ID> - Read conversation history",
));
app.get("/health", (c) => c.json({ ok: true }));
app.all("*", async (c) => {
  let shard: string;
  try {
    shard = await verifiedUserShard(
      c.req.raw.headers.get("authorization"),
      c.env.FIREBASE_PROJECT_ID,
    );
  } catch {
    return c.json(anifyLoginRequiredPayload(c.env.WEB_ORIGIN, "Anify Firebase login required."), 401);
  }
  try {
    assertStartable(c.env);
  } catch (error) {
    return configurationErrorResponse(error);
  }
  return getContainer(c.env.CODEX_SHELL, shard).fetch(c.req.raw);
});

const worker = {
  fetch: app.fetch,
  async queue(batch: MessageBatch<QueuedRunMessage>, env: WorkerEnv): Promise<void> {
    const isDeadLetterDelivery = batch.queue === env.ANIFY_CODEX_RUN_DLQ_NAME;
    for (const message of batch.messages) {
      if (!isQueuedRunMessage(message.body)) {
        console.error(JSON.stringify({ code: "INVALID_QUEUE_MESSAGE" }));
        message.ack();
        continue;
      }
      try {
        const container = getContainer(env.CODEX_SHELL, message.body.shard);
        if (isDeadLetterDelivery) {
          await container.failExhaustedRun(message.body.runId);
        } else {
          await container.executeQueuedRun(message.body.runId);
        }
        message.ack();
      } catch {
        console.error(JSON.stringify({
          code: isDeadLetterDelivery ? "DLQ_RUN_RPC_FAILED" : "QUEUE_RUN_RPC_FAILED",
          runId: message.body.runId,
          attempt: message.attempts,
        }));
        message.retry({
          delaySeconds: isDeadLetterDelivery
            ? 60
            : Math.min(5 * (2 ** Math.max(0, message.attempts - 1)), 300),
        });
      }
    }
  },
} satisfies ExportedHandler<WorkerEnv, QueuedRunMessage>;

type RoutingVerifier = typeof verifyFirebaseAuthorizationHeader;

export async function verifiedUserShard(
  authorization: string | null,
  firebaseProjectId: string,
  verify: RoutingVerifier = verifyFirebaseAuthorizationHeader,
): Promise<string> {
  const user = await verify(authorization, firebaseProjectId);
  return userShardFromUid(user.uid);
}

export async function userShardFromUid(uid: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid));
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `user-${hex}`;
}

function randomControlToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isQueuedRunMessage(value: unknown): value is QueuedRunMessage {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const raw = value as Record<string, unknown>;
  return Object.keys(raw).length === 3 &&
    raw.version === 1 &&
    typeof raw.shard === "string" && /^user-[a-f0-9]{64}$/u.test(raw.shard) &&
    typeof raw.runId === "string" && /^[A-Za-z0-9._:-]{1,128}$/u.test(raw.runId);
}

export default worker;
