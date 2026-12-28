import { PublishedPrompts, promptSkill, renderPrompt, type RuntimePrompts } from "./publishedPrompts.js";
import type { CodexOptions, ThreadEvent, ThreadOptions, TurnOptions } from "@openai/codex-sdk";
import { CodexAppServer, type CodexAppServerOptions, type CodexClientPort } from "./codexAppServer.js";
import type { InternalRunRequest } from "../shared/types.js";
import type { ModelProvider, ServerConfig } from "./config.js";
import { startDebugModel } from "./debugModel.js";
import { asPrivate, startOwnModel, startWithoutPrivate, withoutMarks } from "./ownModel.js";
import { SessionSnapshotService } from "./sessionSnapshots.js";

export type { CodexClientPort } from "./codexAppServer.js";

export type CodexRunnerOptions = {
  config: ServerConfig;
  client?: CodexClientPort;
  loadPrompts?: (characters: string[], signal: AbortSignal) => Promise<RuntimePrompts>;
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

/** All that a character chat may do. Codex offers the model nothing else of Engine and refuses other calls, whatever the persona says. */
const CHARACTER_TOOLS = ["anify_prompt_get", "anify_begin_operation", "anify_memory_search", "anify_memory_remember"];

const SAFE_OS_ENV = ["PATH", "HOME", "TZ", "TMPDIR", "SSL_CERT_FILE", "SSL_CERT_DIR"] as const;

/** The skill that a message to the GM begins with, such as `$anify-adventure-image`. A character chat has only its own. */
function namedSkill({ thread, input }: InternalRunRequest): string | undefined {
  return thread.kind === "gm" ? /^\$(?:anify-gm:)?([a-z][a-z0-9-]*)(?:\s|$)/u.exec(input.trim())?.[1] : undefined;
}

export class CodexRunner {
  private readonly config: ServerConfig;
  private readonly client: CodexClientPort | undefined;
  private readonly loadPrompts: (characters: string[], signal: AbortSignal) => Promise<RuntimePrompts>;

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
    let runModel: Awaited<ReturnType<typeof startDebugModel>> | undefined;

    try {
      const prompts = await this.loadPrompts(request.thread.characters, controller.signal);
      const { modelGateway } = this.config;
      const start = request.debug ? startDebugModel : request.ownModel ? startOwnModel : undefined;
      // Others may have spoken in the earlier turns, or the author has closed the character since, and Codex sends those turns again.
      const mustForget = request.nsfwEnabled && !prompts.adult && request.codexThreadId !== null;
      runModel = start ? await start(request, modelGateway?.model) : mustForget && modelGateway ? await startWithoutPrivate({ runTimeoutMs: request.runTimeoutMs }, modelGateway) : undefined;
      const route = await this.routeFor(request, runModel);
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
      await runModel?.close();
    }
  }

  private async routeFor(
    request: InternalRunRequest,
    runModel?: { provider: ModelProvider; model: string },
  ): Promise<ModelRoute> {
    const config = this.config;
    const { thread, codexThreadId, uid } = request;
    const pointer = thread.sessionSnapshot;
    if (thread.uid !== uid || request.anifyAuth.uid !== uid || thread.codexThreadId !== codexThreadId ||
        (codexThreadId === null ? pointer != null : !codexThreadId || pointer?.codexThreadId !== codexThreadId)) {
      throw new Error("Invalid Preview session binding.");
    }
    const adapter = runModel?.provider ?? config.gatewayAdapter;
    const model = runModel?.model ?? config.modelGateway?.model;
    if (!adapter || !model) throw new Error("Missing Preview model adapter.");
    if (pointer) await new SessionSnapshotService(config.codexHome, config.snapshotMaxBytes).verifyGatewaySnapshot(pointer, model);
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
    const { kind, characters } = request.thread;
    return [
      render("host.revision", { revision: prompts.bundle.hash.slice(0, 12) }),
      render("host.turn", { characters: characters.join(", ") || "none", operationId: request.runId }),
      ...(kind === "gm" ? [render("host.gm", { threadId: request.thread.id })] : []),
      // Nobody to answer for it, or one character who is not open for R18, is enough to leave it out. Engine leaves it out where the installation has none.
      ...(request.nsfwEnabled && prompts.adult && !request.ownModel && prompts.bundle.documents.some(({ id }) => id === "host.adult") ? [asPrivate(`${render("host.adult")}\n\n${render("host.adult-who", { characters: characters.join(", ") })}`)] : []),
      withoutMarks(request.input),
    ].join("\n\n");
  }

  /**
   * The workflow and the personas, or neither for a media request, which brings its own skill. Codex takes them anew with every turn and sends them once with every question, also
   * after it has shortened the history. As part of the turns, every earlier turn would bring its own copy along.
   */
  private baseInstructions(request: InternalRunRequest, prompts: RuntimePrompts): string {
    const render = (id: string, variables: Record<string, string> = {}) => renderPrompt(prompts.bundle, id, variables);
    const { kind, characters } = request.thread;
    const voiced = characters.filter((character) => prompts.personas[character] !== undefined);
    // The GM goes on without the voices of the others. In a chat somebody would be missing.
    if (kind === "character" && voiced.length < characters.length) throw new Error("A character of this chat is not published any more.");
    return [
      render("host.base"),
      render("host.revision", { revision: prompts.bundle.hash.slice(0, 12) }),
      ...(namedSkill(request) ? [] : [
        promptSkill(prompts, kind === "gm").content,
        ...voiced.map((character) => render("host.persona", { character, persona: withoutMarks(prompts.personas[character]!) })),
      ]),
    ].join("\n\n");
  }

  private clientFor(request: InternalRunRequest, prompts: RuntimePrompts, config: ModelRoute): CodexClientPort {
    const baseInstructions = this.baseInstructions(request, prompts);
    if (this.client) {
      return this.client;
    }
    const named = namedSkill(request);
    const options: CodexAppServerOptions = {
      env: codexEnvFromConfig(config, process.env),
      config: codexConfigForRun(config, request),
      baseInstructions,
      skillInputs: named ? [promptSkill(prompts, true, named)] : [],
    };
    return new CodexAppServer(options);
  }
}

/** @internal Exported only for focused runtime configuration tests. */
export function codexEnvFromConfig(
  config: Pick<ModelRoute, "codexHome" | "modelProviderApiKey">,
  sourceEnv: NodeJS.ProcessEnv,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of SAFE_OS_ENV) {
    const value = sourceEnv[key];
    if (value !== undefined) {
      env[key] = value;
    }
  }
  env.CODEX_HOME = config.codexHome;
  env.CODEX_API_KEY = config.modelProviderApiKey;
  return env;
}

/** @internal Exported only for focused runtime configuration tests. */
export function codexConfigForRun(
  config: Pick<ModelRoute, "engineMcpUrl" | "modelReasoningEffort" | "modelProvider" | "modelProviderBaseUrl" | "modelProviderName">,
  { anifyAuth, runId, thread, debug, ownModel, runTimeoutMs }: Pick<InternalRunRequest, "anifyAuth" | "runId" | "debug" | "ownModel" | "runTimeoutMs"> & { thread: Pick<InternalRunRequest["thread"], "id" | "kind" | "characters"> },
): NonNullable<CodexOptions["config"]> {
  if (!/^[A-Za-z0-9._:-]{1,128}$/u.test(runId)) throw new Error("Invalid operation id.");
  if (thread.kind === "gm" && !/^gm:[A-Za-z0-9:._+-]{1,157}$/u.test(thread.id)) throw new Error("Invalid GM thread id.");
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
  // Codex would cut the middle out of a longer tool result, such as the text of a campaign.
  codexConfig.tool_output_token_limit = 20_000;
  // Codex takes an unknown model for a large one and would shorten only at 244800 tokens, more than many models of players can read.
  if (ownModel) codexConfig.model_auto_compact_token_limit = 80_000;
  codexConfig.mcp_servers = {
    anify: {
      default_tools_approval_mode: "approve",
      // Without Engine the turn fails, because the model would tell a story that nobody saves.
      required: true,
      ...(thread.kind === "character" ? { enabled_tools: CHARACTER_TOOLS } : {}),
      http_headers: {
        authorization: `Bearer ${anifyAuth.firebaseIdToken}`,
        "x-anify-operation-id": runId,
        ...(thread.kind === "gm" ? { "x-anify-gm-thread-id": thread.id } : {}),
        // Engine opens only the memories of these. It opens all without the header, so a GM alone says so too.
        "x-anify-characters": thread.characters.join(",") || "(none)",
        ...(debug ? { "x-anify-debug": "1" } : {}),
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
      // The page sends a reply in one piece, and Codex would give up after five silent minutes.
      ...(ownModel ? { stream_idle_timeout_ms: runTimeoutMs } : {}),
    },
  };
  return codexConfig;
}
