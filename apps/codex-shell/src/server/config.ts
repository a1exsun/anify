import type { ModelReasoningEffort, SandboxMode, WebSearchMode } from "@openai/codex-sdk";
import { hasOiyGateway, isOiyGateway, oiyGateway, type OiyGateway } from "../shared/oiyGateway.js";
import { configuredRunTimeoutMs } from "../shared/runTimeout.js";

const MODEL_REASONING_EFFORTS = ["minimal", "low", "medium", "high", "xhigh"] as const;

export type ServerConfig = {
  host: string;
  port: number;
  firebaseProjectId: string;
  codexHome: string;
  runTimeoutMs: number;
  engineMcpUrl: string;
  internalToken: string;
  snapshotMaxBytes: number;
  model?: string;
  modelProvider?: string;
  modelProviderName?: string;
  modelProviderBaseUrl?: string;
  modelProviderRequiresOpenAiAuth?: boolean;
  modelProviderApiKey?: string;
  previewRouting?: boolean;
  modelGateway?: OiyGateway;
  oiyAdapter?: Required<Pick<ServerConfig, "modelProvider" | "modelProviderName" | "modelProviderBaseUrl" | "modelProviderApiKey">>;
  modelReasoningEffort?: ModelReasoningEffort;
  sandboxMode: SandboxMode;
  networkAccessEnabled: boolean;
  webSearchMode?: WebSearchMode;
};

export function serverConfigFromEnv(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const codexHome = env.ANIFY_CODEX_HOME?.trim() || "/home/codex/.codex";
  const config: ServerConfig = {
    host: env.HOST?.trim() || "0.0.0.0",
    port: positiveInteger(env.PORT, 28787, "PORT"),
    firebaseProjectId: requiredString(env.FIREBASE_PROJECT_ID, "FIREBASE_PROJECT_ID"),
    codexHome,
    runTimeoutMs: configuredRunTimeoutMs(env.ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS),
    engineMcpUrl: requiredString(env.ANIFY_ENGINE_MCP_URL, "ANIFY_ENGINE_MCP_URL"),
    internalToken: requiredString(
      env.ANIFY_CODEX_SHELL_INTERNAL_TOKEN,
      "ANIFY_CODEX_SHELL_INTERNAL_TOKEN",
    ),
    snapshotMaxBytes: positiveInteger(
      env.ANIFY_CODEX_SNAPSHOT_MAX_BYTES,
      16 * 1024 * 1024,
      "ANIFY_CODEX_SNAPSHOT_MAX_BYTES",
    ),
    sandboxMode: "danger-full-access" as SandboxMode,
    networkAccessEnabled: false,
    webSearchMode: "disabled" as WebSearchMode,
  };

  const model = optionalString(env.ANIFY_CODEX_SHELL_MODEL);
  if (model) {
    config.model = model;
  }
  const modelProviderBaseUrl = optionalString(env.ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL);
  if (modelProviderBaseUrl) {
    config.modelProviderBaseUrl = modelProviderBaseUrl;
    config.modelProvider = optionalString(env.ANIFY_CODEX_SHELL_MODEL_PROVIDER) || "OpenAI";
    config.modelProviderName = optionalString(env.ANIFY_CODEX_SHELL_MODEL_PROVIDER_NAME) || "OpenAI";
    config.modelProviderRequiresOpenAiAuth =
      optionalString(env.ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH) !== "0";
  }
  const reasoning = optionalString(env.ANIFY_CODEX_SHELL_REASONING);
  if (reasoning) {
    if (!isModelReasoningEffort(reasoning)) {
      throw new Error("ANIFY_CODEX_SHELL_REASONING is invalid.");
    }
    config.modelReasoningEffort = reasoning;
  }
  const gateway = isOiyGateway(env.ANIFY_CODEX_SHELL_MODEL_GATEWAY);
  if (env.ANIFY_PREVIEW_ROUTING === "1") {
    if (!gateway) throw new Error("Preview requires the Oiy gateway.");
    config.previewRouting = true;
    delete config.model;
    if (hasOiyGateway(env)) {
      config.modelGateway = oiyGateway(env);
      config.model = config.modelGateway.model;
    }
    delete config.modelProvider;
    delete config.modelProviderName;
    delete config.modelProviderBaseUrl;
    config.modelProviderRequiresOpenAiAuth = false;
  } else if (gateway) {
    throw new Error("The Oiy model gateway is Preview-only.");
  }
  return config;
}

function isModelReasoningEffort(value: string): value is ModelReasoningEffort {
  return MODEL_REASONING_EFFORTS.some((effort) => effort === value);
}

function optionalString(value: string | undefined): string | undefined {
  const cleaned = value?.trim();
  return cleaned ? cleaned : undefined;
}

function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

function requiredString(value: string | undefined, name: string): string {
  const cleaned = optionalString(value);
  if (!cleaned) {
    throw new Error(`${name} is required.`);
  }
  return cleaned;
}
