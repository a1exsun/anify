import { hasOiyGateway, isOiyGateway, oiyGateway } from "../shared/oiyGateway.js";
import { configuredRunTimeoutMs } from "../shared/runTimeout.js";

/** The generated types know only what wrangler.jsonc sets. These are the secrets and the overrides of a local .env. */
export type WorkerEnv = Env & {
  ANIFY_CODEX_HOME?: string;
  ANIFY_CODEX_SHELL_MODEL_PROVIDER?: string;
  ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL?: string;
  ANIFY_CODEX_SHELL_MODEL_PROVIDER_NAME?: string;
  ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH?: string;
  ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS?: string;
  CODEX_API_KEY?: string;
  OIY_PREVIEW_API_KEY?: string;
};

export type WorkerConfig = {
  firebaseProjectId: string;
  maxConcurrency: number;
  runTimeoutMs: number;
  queueExecutionTimeoutMs: number;
  heartbeatIntervalMs: number;
  snapshotMaxBytes: number;
};

const INTERNAL_TOKEN_ENV = "ANIFY_CODEX_SHELL_INTERNAL_TOKEN";

const PREVIEW_DLQ_NAME = "anify-codex-shell-preview-runs-dlq";

const CONTAINER_ENV_ALLOWLIST = [
  "FIREBASE_PROJECT_ID",
  "ANIFY_CODEX_HOME",
  "ANIFY_CODEX_SHELL_MODEL",
  "ANIFY_CODEX_SHELL_MODEL_GATEWAY",
  "ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL",
  "ANIFY_CODEX_SHELL_REASONING",
  "ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS",
  "ANIFY_CODEX_SHELL_MODEL_PROVIDER",
  "ANIFY_CODEX_SHELL_MODEL_PROVIDER_NAME",
  "ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL",
  "ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH",
  "ANIFY_ENGINE_MCP_URL",
  "CODEX_API_KEY",
] as const;

export function workerConfigFromEnv(env: WorkerEnv): WorkerConfig {
  const firebaseProjectId = requiredString(env.FIREBASE_PROJECT_ID, "FIREBASE_PROJECT_ID");
  const runTimeoutMs = configuredRunTimeoutMs(env.ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS);
  return {
    firebaseProjectId,
    maxConcurrency: requiredPositiveInteger(
      env.CODEX_SHELL_MAX_CONCURRENCY,
      "CODEX_SHELL_MAX_CONCURRENCY",
    ),
    runTimeoutMs,
    queueExecutionTimeoutMs: runTimeoutMs + 30_000,
    heartbeatIntervalMs: 15_000,
    snapshotMaxBytes: optionalPositiveInteger(
      env.ANIFY_CODEX_SNAPSHOT_MAX_BYTES,
      16 * 1024 * 1024,
      "ANIFY_CODEX_SNAPSHOT_MAX_BYTES",
    ),
  };
}

export function collectContainerEnv(env: WorkerEnv, internalToken: string): Record<string, string> {
  assertStartable(env);
  const collected: Record<string, string> = {};
  const preview = isPreview(env);
  for (const key of CONTAINER_ENV_ALLOWLIST) {
    if (preview && (key === "CODEX_API_KEY" || key.startsWith("ANIFY_CODEX_SHELL_MODEL_PROVIDER"))) continue;
    const value = env[key];
    if (value !== undefined && value.trim() !== "") {
      collected[key] = value;
    }
  }
  if (preview) {
    collected.ANIFY_PREVIEW_ROUTING = "1";
  }
  collected.ANIFY_CODEX_HOME ||= "/home/codex/.codex";
  collected[INTERNAL_TOKEN_ENV] = internalToken;
  return collected;
}

export function isPreview(env: WorkerEnv): boolean {
  const preview = env.ANIFY_CODEX_RUN_DLQ_NAME === PREVIEW_DLQ_NAME;
  if (isOiyGateway(env.ANIFY_CODEX_SHELL_MODEL_GATEWAY) && !preview) {
    throw new Error("The Oiy model gateway is Preview-only.");
  }
  return preview;
}

export function previewKey(env: WorkerEnv): string {
  if (!isOiyGateway(env.ANIFY_CODEX_SHELL_MODEL_GATEWAY)) throw new Error("Preview requires the Oiy gateway.");
  return requiredString(env.OIY_PREVIEW_API_KEY, "OIY_PREVIEW_API_KEY");
}

/** Preview also starts without a model, for debug runs. Its other runs are refused when they are created. */
export function assertStartable(env: WorkerEnv): void {
  if (!isPreview(env) || hasOiyGateway(env)) assertModelProviderCredentials(env);
}

export function assertModelProviderCredentials(env: WorkerEnv): void {
  if (isPreview(env)) {
    previewKey(env);
    oiyGateway(env);
    return;
  }
  if (
    env.ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL !== undefined
    && env.ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL.trim() !== ""
    && env.ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH !== "0"
    && (env.CODEX_API_KEY === undefined || env.CODEX_API_KEY.trim() === "")
  ) {
    throw new Error("CODEX_API_KEY is required for the configured authenticated model provider.");
  }
}

export function allowedContainerHosts(env: WorkerEnv): string[] {
  return [
    ...(isPreview(env) ? (hasOiyGateway(env) ? [oiyGateway(env).host] : []) : [requiredModelProviderHost(env.ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL)]),
    requiredEngineHost(env.ANIFY_ENGINE_MCP_URL),
  ];
}

function requiredString(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} is required.`);
  }
  return value.trim();
}

function requiredPositiveInteger(value: unknown, name: string): number {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} is required.`);
  }
  return parsePositiveInteger(value, name);
}

function parsePositiveInteger(value: string, name: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

function optionalPositiveInteger(value: unknown, fallback: number, name: string): number {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  if (typeof value !== "string") {
    throw new Error(`${name} must be a string integer.`);
  }
  return parsePositiveInteger(value, name);
}

function requiredModelProviderHost(value: unknown): string {
  const name = "ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL";
  const raw = requiredString(value, name);
  const url = new URL(raw);
  const isHostedProvider = url.protocol === "https:" && !url.port;
  const isLocalProvider =
    url.protocol === "http:"
    && url.hostname === "host.docker.internal"
    && url.port === "8000";

  if (url.username || url.password || (!isHostedProvider && !isLocalProvider)) {
    throw new Error(
      `${name} must use standard HTTPS or the local dev endpoint http://host.docker.internal:8000.`,
    );
  }
  return url.hostname;
}

function requiredEngineHost(value: unknown): string {
  const name = "ANIFY_ENGINE_MCP_URL";
  const raw = requiredString(value, name);
  const url = new URL(raw);
  const isHostedEngine = url.protocol === "https:" && !url.port;
  const isLocalEngine =
    url.protocol === "http:"
    && url.hostname === "host.docker.internal"
    && url.port === "18787";

  if (url.username || url.password || (!isHostedEngine && !isLocalEngine)) {
    throw new Error(
      `${name} must use standard HTTPS or the local dev endpoint http://host.docker.internal:18787.`,
    );
  }
  return url.hostname;
}
