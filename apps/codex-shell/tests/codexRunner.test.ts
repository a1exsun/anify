import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ThreadEvent } from "@openai/codex-sdk";
import { CodexAppServer, type CodexAppServerOptions } from "../src/server/codexAppServer.js";
import {
  CODEX_RUNTIME_FEATURES,
  CodexRunner,
  codexConfigForRun,
  codexEnvFromConfig,
  type CodexClientPort,
} from "../src/server/codexRunner.js";
import type { RuntimePrompts } from "../src/server/publishedPrompts.js";
import hostPrompts from "../../engine/prompts/documents.json" with { type: "json" };
import { SessionSnapshotService } from "../src/server/sessionSnapshots.js";
import type { ShellThreadKind } from "../src/shared/types.js";
import { serverConfig } from "./helpers/serverConfig.js";

const ADULT_PLACEHOLDER = "Placeholder. The real text is only in the KV of an installation.";
const loadPrompts = async (): Promise<RuntimePrompts> => ({
  root: "/tmp/prompts", bundle: { hash: "0".repeat(64), documents: hostPrompts }, personas: { lynn: "I am Lynn.", lyra: "I am Lyra." },
});

const PROVIDER = { modelProvider: "gateway", modelProviderName: "Model gateway", modelProviderBaseUrl: "http://127.0.0.1:1/v1", modelProviderApiKey: "sk-test" };
const config = serverConfig({ gatewayAdapter: PROVIDER, modelGateway: { origin: "https://gateway.example", model: "gateway-model" } as never });
beforeEach(() => { vi.spyOn(SessionSnapshotService.prototype, "verifyGatewaySnapshot").mockResolvedValue(); });

describe("CodexRunner", () => {
  it("passes the login, the operation and the GM thread to Engine as headers of this run", () => {
    const request = { ...baseRequest(null), thread: { id: "gm:adventure-1", kind: "gm" as const, characters: ["lynn"] } };
    const headers = (changes: object) => {
      const { mcp_servers } = codexConfigForRun({ ...config, ...PROVIDER }, { ...request, ...changes });
      return (mcp_servers as { anify: { http_headers: object } }).anify.http_headers;
    };
    const common = { authorization: "Bearer test-token", "x-anify-operation-id": "run-1" };
    expect(headers({})).toEqual({ ...common, "x-anify-gm-thread-id": "gm:adventure-1", "x-anify-characters": "lynn" });
    expect(headers({ thread: { ...request.thread, characters: [] } })).toMatchObject({ "x-anify-characters": "(none)" });
    expect(headers({ thread: { id: "character:lynn+lyra", kind: "character", characters: ["lynn", "lyra"] }, debug: true })).toEqual({ ...common, "x-anify-characters": "lynn,lyra", "x-anify-debug": "1" });
    for (const id of ["character:lynn", "gm:bad id", "gm:" + "x".repeat(158)]) {
      expect(() => headers({ thread: { id, kind: "gm", characters: [] } })).toThrow("Invalid GM thread id");
    }
    expect(() => headers({ runId: "bad id" })).toThrow("Invalid operation id");
  });
  it.each([
    ["gm", ["lynn"]],
    ["character", ["lynn"]],
    ["character", ["lynn", "lyra"]],
  ] as [ShellThreadKind, string[]][])("reloads current mode instructions for every enabled %s conversation turn with %s", async (kind, characters) => {
    const { calls, prompts, send } = fakeCodex();
    const request = {
      ...baseRequest(null),
      nsfwEnabled: true,
    };
    request.thread = { ...request.thread, kind, characters };
    await send(request);
    const resumed = baseRequest("existing-thread");
    await send({ ...resumed, nsfwEnabled: true, thread: { ...resumed.thread, kind, characters } });
    await send({ ...request, nsfwEnabled: false });

    expect(prompts[0]).toContain(ADULT_PLACEHOLDER);
    expect(prompts[0]).toMatch(/hello$/u);
    expect(prompts[1]).toContain(ADULT_PLACEHOLDER);
    expect(prompts[2]).not.toContain(ADULT_PLACEHOLDER);
    expect(calls).toEqual(["start", "resume:existing-thread", "start"]);
  });

  it("lets the GM go on without the voice of a character whom Engine does not know, but no chat", async () => {
    const { prompts, send } = fakeCodex();
    const request = baseRequest(null);
    await send({ ...request, thread: { ...request.thread, kind: "gm", characters: ["lynn", "nobody"] } });
    expect(prompts[0]).toContain("I am Lynn.");
    expect(prompts[0]!.match(/<persona>/gu)).toHaveLength(1);
    await expect(send({ ...request, thread: { ...request.thread, kind: "character", characters: ["lynn", "nobody"] } })).rejects.toThrow("RUN_EXECUTION_FAILED");
  });

  it("never gives the private instructions to the model of the player", async () => {
    const { prompts, send } = fakeCodex();
    await send({ ...baseRequest(null), nsfwEnabled: true });
    await send({ ...baseRequest(null), nsfwEnabled: true, ownModel: true });
    expect(prompts[0]).toContain(`<anify-private>${ADULT_PLACEHOLDER}</anify-private>`);
    expect(prompts[1]).not.toContain(ADULT_PLACEHOLDER);
  });

  it("runs without the adult instructions while the installation has no text for them", async () => {
    const { bundle, ...rest } = await loadPrompts();
    const documents = bundle.documents.filter(({ id }) => id !== "host.adult");
    const { prompts, send } = fakeCodex(async () => ({ ...rest, bundle: { ...bundle, documents } }));
    await send({ ...baseRequest(null), nsfwEnabled: true });
    expect(prompts[0]).toMatch(/hello$/u);
    expect(prompts[0]).not.toContain(ADULT_PLACEHOLDER);
  });

  it("supplies the current operation identity on every resumed turn", async () => {
    const { prompts, send } = fakeCodex();
    await send({ ...baseRequest("same-thread"), runId: "current-run-one" });
    await send({ ...baseRequest("same-thread"), runId: "current-run-two" });
    expect(prompts[0]).toContain("Anify current run operation id: current-run-one");
    expect(prompts[1]).toContain("Anify current run operation id: current-run-two");
    expect(prompts[1]).not.toContain("current-run-one");
  });

  it("reports the runner timeout as a stable failure code", async () => {
    const runner = new CodexRunner({ loadPrompts, config, client: abortingClient() });
    const request = { ...baseRequest(null), runTimeoutMs: 5 };

    await expect(drainRun(runner, request)).rejects.toMatchObject({
      name: "CodexRunError",
      code: "RUN_TIMEOUT",
    });
  });

  it("gives Codex only the key of the model adapter and no other secret", async () => {
    const env = codexEnvFromConfig(
      { codexHome: "/tmp/codex", modelProviderApiKey: "sk-test" },
      {
        PATH: "/bin",
        CODEX_API_KEY: "sk-from-the-container",
        ANIFY_ENGINE_BEARER_TOKEN: "stale-engine-token",
        ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "control-secret",
        OPENAI_API_KEY: "sk-other",
        OPENAI_CODEX_OAUTH_JSON: "{\"auth_mode\":\"chatgpt\"}",
        HTTPS_PROXY: "http://proxy.invalid",
      },
    );
    expect(env).toEqual({
      PATH: "/bin",
      CODEX_HOME: "/tmp/codex",
      CODEX_API_KEY: "sk-test",
    });
  });

  it("passes custom provider config to Codex", () => {
    expect(
      codexConfigForRun(
        {
          engineMcpUrl: "https://engine.example/mcp",
          modelProvider: "OpenAI",
          modelProviderName: "OpenAI",
          modelProviderBaseUrl: "https://provider.example",
        },
        baseRequest(null),
      ),
    ).toMatchObject({
      features: { ...CODEX_RUNTIME_FEATURES, plugins: true },
      mcp_servers: {
        anify: {
          default_tools_approval_mode: "approve",
          url: "https://engine.example/mcp",
        },
      },
      model_provider: "OpenAI",
      model_providers: {
        OpenAI: {
          name: "OpenAI",
          base_url: "https://provider.example",
          env_key: "CODEX_API_KEY",
          wire_api: "responses",
          requires_openai_auth: false,
        },
      },
    });
  });

  it("loads shared plugin skills without adding Shell-owned game rules", async () => {
    const { prompts, threadOptions, send } = fakeCodex();
    await send(baseRequest(null));

    expect(threadOptions).toMatchObject([{
      approvalPolicy: "never", webSearchMode: "disabled", workingDirectory: "/tmp/prompts",
    }]);
    expect(prompts[0]).toContain("Use $anify-gm-adventure.");
    expect(prompts[0]).toContain("Anify characters in this run, by ID: lynn\n");
    expect(prompts[0]).toContain("I am Lynn.");
    expect(prompts[0]).not.toContain("I am Lyra.");
    expect(prompts[0]).toContain("Anify GM logical thread id: gm:lynn:default");

    // A player who names the skill of the GM in a character chat only says it to the character.
    const { thread } = baseRequest(null);
    await send({ ...baseRequest(null), input: "$anify-gm-adventure hello", thread: { ...thread, id: "character:lyra", kind: "character", characters: ["lyra"] } });
    expect(prompts[1]).toContain("Use $anify-character-chat.");
    expect(prompts[1]).toContain("I am Lyra.");
    expect(prompts[1]).not.toContain("gm_thread_id");
  });

  it.each(['$anify-adventure-image', '$anify-adventure-video', '$anify-gm:anify-adventure-image focus on the clearing'])(
    'resumes the current thread for %s without forcing default gameplay or character skills', async (input) => {
      const { calls, prompts, send } = fakeCodex();
      await send({ ...baseRequest('existing-adventure'), input });
      expect(calls[0]).toBe('resume:existing-adventure');
      expect(prompts[0]).toContain(input);
      expect(prompts[0]).not.toContain('Use $');
      expect(prompts[0]).not.toContain('I am Lynn.');
    },
  );
});

/** A runner whose Codex answers at once and records what it was asked. */
function fakeCodex(load = loadPrompts) {
  const calls: string[] = [];
  const prompts: string[] = [];
  const threadOptions: unknown[] = [];
  const thread = (call: string, options: unknown) => {
    calls.push(call);
    threadOptions.push(options);
    return {
      async runStreamed(input: string) {
        prompts.push(input);
        return { events: (async function* () {})() };
      },
    };
  };
  const runner = new CodexRunner({ loadPrompts: load, config, client: {
    startThread: (options) => thread("start", options),
    resumeThread: (id, options) => thread(`resume:${id}`, options),
  } });
  return { calls, prompts, threadOptions, send: (request: ReturnType<typeof baseRequest>) => drainRun(runner, request) };
}

function abortingClient(): CodexClientPort {
  const thread = {
    async runStreamed(_input: string, options: { signal?: AbortSignal }) {
      return {
        events: (async function* () {
          await new Promise<void>((_resolve, reject) => {
            options.signal?.addEventListener(
              "abort",
              () => reject(new Error("provider aborted with sk-secret-value")),
              { once: true },
            );
          });
          yield { type: "turn.completed" } as ThreadEvent;
        })(),
      };
    },
  };
  return {
    startThread: () => thread,
    resumeThread: () => thread,
  } as unknown as CodexClientPort;
}

async function drainRun(
  runner: CodexRunner,
  request: ReturnType<typeof baseRequest>,
): Promise<void> {
  for await (const _event of runner.run(request)) {
    // drain
  }
}

function baseRequest(codexThreadId: string | null) {
  return {
    uid: "u1",
    anifyAuth: { uid: "u1", firebaseIdToken: "test-token" },
    runId: "run-1",
    codexThreadId,
    input: "hello",
    nsfwEnabled: false,
    debug: false,
    ownModel: false,
    thread: {
      uid: "u1",
      id: "gm:lynn:default",
      kind: "gm" as ShellThreadKind,
      characters: ["lynn"],
      codexThreadId,
      ...(codexThreadId ? { sessionSnapshot: { codexThreadId } as never } : {}),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    runTimeoutMs: 1000,
  };
}

it("attaches the one skill of the GM, of a media request or of a character chat on start and resume", async () => {
  const attached: string[][] = [];
  const thread = function (this: CodexAppServer) {
    attached.push((this as unknown as { options: CodexAppServerOptions }).options.skillInputs.map(({ name }) => name));
    return { runStreamed: async () => ({ events: (async function* () {})() }) };
  };
  vi.spyOn(CodexAppServer.prototype, "startThread").mockImplementation(thread);
  vi.spyOn(CodexAppServer.prototype, "resumeThread").mockImplementation(thread);
  try {
    const runner = new CodexRunner({ config, loadPrompts });
    await drainRun(runner, baseRequest(null));
    await drainRun(runner, { ...baseRequest("same-thread"), input: "$anify-adventure-image" });
    const chat = baseRequest("same-thread");
    await drainRun(runner, { ...chat, input: "$anify-adventure-image", thread: { ...chat.thread, kind: "character" } });
    expect(attached).toEqual([
      ["anify-gm-adventure"],
      ["anify-adventure-image"],
      ["anify-character-chat"],
    ]);
  } finally { vi.restoreAllMocks(); }
});
