import { PublishedPrompts, renderPrompt, selectedPromptSkills, type RuntimePrompts } from "./publishedPrompts.js";
import type { CodexOptions, ThreadEvent, ThreadOptions, TurnOptions } from "@openai/codex-sdk";
import { CodexAppServer, type CodexAppServerOptions, type CodexClientPort } from "./codexAppServer.js";
import type { AnifyAuthContext, InternalRunRequest } from "../shared/types.js";
import type { ModelProvider, ServerConfig } from "./config.js";
import { startDebugModel } from "./debugModel.js";
import { SessionSnapshotService } from "./sessionSnapshots.js";

export type { CodexClientPort } from "./codexAppServer.js";

export type CodexRunnerOptions = {
  config: ServerConfig;
  client?: CodexClientPort;
  loadPrompts?: (signal: AbortSignal) => Promise<RuntimePrompts>;
};

export type CodexRunFailureCode =
  | "RUN_TIMEOUT"
  | "RUN_CANCELLED"
  | "RUN_PROVIDER_UNAVAILABLE"
  | "RUN_EXECUTION_FAILED";

type ModelRoute = ServerConfig & ModelProvider & { model: string };

export class CodexRunError extends Error {
  constructor(readonly code: CodexRunFailureCode, cause?: unknown) {
    super(code, { cause });
    this.name = "CodexRunError";
  }
}

/** @internal Exported only for focused runtime configuration tests. */
export const ANIFY_ENGINE_BEARER_TOKEN_ENV = "ANIFY_ENGINE_BEARER_TOKEN";
/** @internal Exported only for focused runtime configuration tests. */
export const ANIFY_OPERATION_ID_ENV = "ANIFY_OPERATION_ID";
/** @internal Exported only for focused runtime configuration tests. */
export const ANIFY_GM_THREAD_ID_ENV = "ANIFY_GM_THREAD_ID";

/** @internal Exported only for focused runtime configuration tests. */
export const CODEX_RUNTIME_FEATURES = {
  shell_tool: false,
  unified_exec: false,
  multi_agent: false,
  goals: false,
  apps: false,
  remote_plugin: false,
  tool_suggest: false,
  image_generation: false,
  code_mode: false,
  skill_mcp_dependency_install: false,
} as const;

const SAFE_OS_ENV = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TZ",
  "TMPDIR",
  "TMP",
  "TEMP",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "NODE_EXTRA_CA_CERTS",
] as const;

function explicitSkillName(input: string): string | undefined {
  return /^\$([a-z][a-z0-9:-]*)(?:\s|$)/u.exec(input.trim())?.[1];
}

export class CodexRunner {
  private readonly config: ServerConfig;
  private readonly client: CodexClientPort | undefined;
  private readonly loadPrompts: (signal: AbortSignal) => Promise<RuntimePrompts>;

  constructor(options: CodexRunnerOptions) {
    this.config = options.config;
    this.client = options.client;
    const published = new PublishedPrompts(this.config.engineMcpUrl, this.config.codexHome);
    this.loadPrompts = options.loadPrompts ?? published.load.bind(published);
  }

  async *run(request: InternalRunRequest, signal?: AbortSignal): AsyncGenerator<ThreadEvent> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) {
      abort();
    } else {
      signal?.addEventListener("abort", abort, { once: true });
    }
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      abort();
    }, request.runTimeoutMs);
    let debugModel: Awaited<ReturnType<typeof startDebugModel>> | undefined;

    try {
      if (request.debug) debugModel = await startDebugModel(request, this.config.modelGateway?.model);
      const route = await this.routeFor(request, debugModel);
      const prompts = await this.loadPrompts(controller.signal);
      const client = this.clientFor(request, prompts, route);
      const threadOptions = { ...this.threadOptions(route), workingDirectory: prompts.root };
      const thread = request.codexThreadId ? client.resumeThread(request.codexThreadId, threadOptions) : client.startThread(threadOptions);
      const streamed = await thread.runStreamed(this.promptFor(request, prompts), this.turnOptions(controller.signal));
      for await (const event of streamed.events) {
        if (controller.signal.aborted) {
          throw new CodexRunError(timedOut ? "RUN_TIMEOUT" : "RUN_CANCELLED");
        }
        yield event;
      }
      if (controller.signal.aborted) {
        throw new CodexRunError(timedOut ? "RUN_TIMEOUT" : "RUN_CANCELLED");
      }
    } catch (error) {
      if (error instanceof CodexRunError) throw error;
      const code = timedOut
        ? "RUN_TIMEOUT"
        : signal?.aborted
          ? "RUN_CANCELLED"
          : "RUN_EXECUTION_FAILED";
      throw new CodexRunError(code, error);
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      await debugModel?.close();
    }
  }

  private async routeFor(
    request: InternalRunRequest,
    debugModel?: { provider: ModelProvider; model: string },
  ): Promise<ModelRoute> {
    const config = this.config;
    const { thread, codexThreadId, uid } = request;
    const pointer = thread.sessionSnapshot;
    if (thread.uid !== uid || request.anifyAuth.uid !== uid || thread.codexThreadId !== codexThreadId ||
        (codexThreadId === null ? pointer != null : !codexThreadId || pointer?.codexThreadId !== codexThreadId)) {
      throw new Error("Invalid Preview session binding.");
    }
    const adapter = debugModel?.provider ?? config.oiyAdapter;
    const model = debugModel?.model ?? config.modelGateway?.model;
    if (!adapter || !model) throw new Error("Missing Preview model adapter.");
    if (pointer) await new SessionSnapshotService(config.codexHome, config.snapshotMaxBytes).verifyOiySnapshot(pointer, model);
    return { ...config, ...adapter, model };
  }

  private threadOptions(config: ModelRoute): ThreadOptions {
    const options: ThreadOptions = {
      model: config.model,
      skipGitRepoCheck: true,
      approvalPolicy: "never",
    };
    const reasoning = config.modelReasoningEffort;
    if (reasoning) {
      options.modelReasoningEffort = reasoning;
    }
    const webSearchMode = config.webSearchMode;
    if (webSearchMode) {
      options.webSearchMode = webSearchMode;
    }
    return options;
  }

  private turnOptions(signal: AbortSignal): TurnOptions {
    return { signal };
  }

  private promptFor(request: InternalRunRequest, prompts: RuntimePrompts): string {
    const render = (id: string, variables: Record<string, string> = {}) => renderPrompt(prompts.bundle, id, variables);
    return [
      render("host.revision", { revision: String(prompts.bundle.revision) }),
      ...(explicitSkillName(request.input) ? [] : request.pluginContext.skills.map(skill => render("host.skill", { skill: skill.split(":").at(-1)! }))),
      render("host.turn", { plugins: request.pluginContext.plugins.join(", "), operationId: request.runId }),
      ...(request.pluginContext.plugins.includes("anify-gm") ? [render("host.gm", { threadId: request.thread.id })] : []),
      ...(request.nsfwEnabled ? [render("host.adult")] : []),
      request.input,
    ].join("\n\n");
  }

  private clientFor(request: InternalRunRequest, prompts: RuntimePrompts, config: ModelRoute): CodexClientPort {
    if (this.client) {
      return this.client;
    }
    const options: CodexAppServerOptions = {
      env: codexEnvFromConfig(config, process.env, request.anifyAuth, request.runId,
        request.thread.kind === "gm" ? request.thread.id : undefined),
      config: codexConfigForRun(config, request.thread.kind === "gm", request.debug),
      baseInstructions: renderPrompt(prompts.bundle, "host.base") + "\n" + renderPrompt(prompts.bundle, "host.revision", { revision: String(prompts.bundle.revision) }),
      skillInputs: selectedPromptSkills(prompts,
        explicitSkillName(request.input) ? [explicitSkillName(request.input)!] : [
          ...request.pluginContext.skills,
          ...(request.pluginContext.plugins.includes("anify-gm") ? request.pluginContext.plugins.filter(id => id !== "anify-gm").map(id => `${id}:${id}-persona`) : []),
        ], request.pluginContext.plugins),
    };
    return new CodexAppServer(options);
  }
}

/** @internal Exported only for focused runtime configuration tests. */
export function codexEnvFromConfig(
  config: Pick<ModelRoute, "codexHome" | "modelProviderApiKey">,
  sourceEnv: NodeJS.ProcessEnv,
  anifyAuth: AnifyAuthContext,
  operationId?: string,
  gmThreadId?: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of SAFE_OS_ENV) {
    const value = sourceEnv[key];
    if (value !== undefined) {
      env[key] = value;
    }
  }
  env.CODEX_HOME = config.codexHome;
  env[ANIFY_ENGINE_BEARER_TOKEN_ENV] = anifyAuth.firebaseIdToken;
  if (operationId) {
    if (!/^[A-Za-z0-9._:-]{1,128}$/u.test(operationId)) {
      throw new Error("Invalid operation id.");
    }
    env[ANIFY_OPERATION_ID_ENV] = operationId;
  }
  if (gmThreadId !== undefined) {
    if (!/^gm:[A-Za-z0-9:._+-]{1,157}$/u.test(gmThreadId)) {
      throw new Error("Invalid GM thread id.");
    }
    env[ANIFY_GM_THREAD_ID_ENV] = gmThreadId;
  }

  env.CODEX_API_KEY = config.modelProviderApiKey;
  return env;
}

/** @internal Exported only for focused runtime configuration tests. */
export function codexConfigForRun(
  config: Pick<ModelRoute, "engineMcpUrl" | "modelReasoningEffort" | "modelProvider" | "modelProviderBaseUrl" | "modelProviderName">,
  hasGmThread = false,
  debug = false,
): NonNullable<CodexOptions["config"]> {
  const codexConfig: NonNullable<CodexOptions["config"]> = {
    features: {
      ...CODEX_RUNTIME_FEATURES,
      plugins: true,
    },
    // Both describe the files of the container, which the model cannot open.
    include_permissions_instructions: false,
    skills: { include_instructions: false },
  };
  if (config.modelReasoningEffort) {
    codexConfig.model_supports_reasoning_summaries = true;
  }
  // The fixed replies read ids from tool results, and Codex would cut the middle out of a longer one.
  if (debug) codexConfig.tool_output_token_limit = 20_000;
  codexConfig.mcp_servers = {
    anify: {
      bearer_token_env_var: ANIFY_ENGINE_BEARER_TOKEN_ENV,
      default_tools_approval_mode: "approve",
      ...(debug ? { http_headers: { "x-anify-debug": "1" } } : {}),
      env_http_headers: {
        "x-anify-operation-id": ANIFY_OPERATION_ID_ENV,
        ...(hasGmThread ? { "x-anify-gm-thread-id": ANIFY_GM_THREAD_ID_ENV } : {}),
      },
      url: config.engineMcpUrl,
    },
  };
  codexConfig.model_provider = config.modelProvider;
  codexConfig.model_providers = {
    [config.modelProvider]: {
      name: config.modelProviderName,
      base_url: config.modelProviderBaseUrl,
      env_key: "CODEX_API_KEY",
      wire_api: "responses",
      requires_openai_auth: false,
      request_max_retries: 0,
      stream_max_retries: 0,
      supports_websockets: false,
    },
  };
  return codexConfig;
}
