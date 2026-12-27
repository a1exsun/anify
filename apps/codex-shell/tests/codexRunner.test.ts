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
import { serverConfig } from "./helpers/serverConfig.js";

const ADULT_PLACEHOLDER = "Placeholder. The real text is only in the KV of an installation.";
const loadPrompts = async (): Promise<RuntimePrompts> => ({ root: "/tmp/prompts", bundle: { hash: "0".repeat(64), documents: hostPrompts } });

const PROVIDER = { modelProvider: "gateway", modelProviderName: "Model gateway", modelProviderBaseUrl: "http://127.0.0.1:1/v1", modelProviderApiKey: "sk-test" };
const config = serverConfig({ gatewayAdapter: PROVIDER, modelGateway: { origin: "https://gateway.example", model: "gateway-model" } as never });
beforeEach(() => { vi.spyOn(SessionSnapshotService.prototype, "verifyGatewaySnapshot").mockResolvedValue(); });

describe("CodexRunner", () => {
  it("passes the login, the operation and the GM thread to Engine as headers of this run", () => {
    const request = { ...baseRequest(null), thread: { id: "gm:adventure-1", kind: "gm" as const } };
    const headers = (changes: object) => {
      const { mcp_servers } = codexConfigForRun({ ...config, ...PROVIDER }, { ...request, ...changes });
      return (mcp_servers as { anify: { http_headers: object } }).anify.http_headers;
    };
    const common = { authorization: "Bearer test-token", "x-anify-operation-id": "run-1" };
    expect(headers({})).toEqual({ ...common, "x-anify-gm-thread-id": "gm:adventure-1" });
    expect(headers({ thread: { id: "character:lynn", kind: "character" }, debug: true })).toEqual({ ...common, "x-anify-debug": "1" });
    for (const id of ["character:lynn", "gm:bad id", "gm:" + "x".repeat(158)]) {
      expect(() => headers({ thread: { id, kind: "gm" } })).toThrow("Invalid GM thread id");
    }
    expect(() => headers({ runId: "bad id" })).toThrow("Invalid operation id");
  });
  it.each([
    ["gm", ["anify-gm", "anify-lynn"]],
    ["character", ["anify-lynn"]],
    ["group", ["anify-lynn", "anify-lyra"]],
  ])("reloads current mode instructions for every enabled %s conversation turn", async (_kind, plugins) => {
    const { calls, prompts, send } = fakeCodex();
    const request = {
      ...baseRequest(null),
      nsfwEnabled: true,
      pluginContext: { key: plugins.join("+"), plugins, skills: ["anify-character-chat"] },
    };
    await send(request);
    await send({ ...baseRequest("existing-thread"), nsfwEnabled: true, pluginContext: request.pluginContext });
    await send({ ...request, nsfwEnabled: false });

    expect(prompts[0]).toContain(ADULT_PLACEHOLDER);
    expect(prompts[0]).toMatch(/hello$/u);
    expect(prompts[1]).toContain(ADULT_PLACEHOLDER);
    expect(prompts[2]).not.toContain(ADULT_PLACEHOLDER);
    expect(calls).toEqual(["start", "resume:existing-thread", "start"]);
  });

  it("runs without the adult instructions while the installation has no text for them", async () => {
    const { bundle, root } = await loadPrompts();
    const documents = bundle.documents.filter(({ id }) => id !== "host.adult");
    const { prompts, send } = fakeCodex(async () => ({ root, bundle: { ...bundle, documents } }));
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
    expect(prompts[0]).toContain("Selected Anify plugins: anify-gm, anify-lynn");
    expect(prompts[0]).not.toContain("Use $anify-lynn");
    expect(prompts[0]).toContain("Anify GM logical thread id: gm:anify-gm+anify-lynn:default");

    const characterRequest = {
      ...baseRequest(null),
      pluginContext: {
        key: "anify-lynn",
        plugins: ["anify-lynn"],
        skills: ["anify-lynn:anify-character-chat", "anify-lynn:anify-lynn-persona"],
      },
      thread: {
        ...baseRequest(null).thread,
        id: "character:anify-lynn",
        kind: "character" as const,
        pluginKey: "anify-lynn",
      },
    };
    await send(characterRequest);
    expect(prompts[1]).not.toContain("gm_thread_id");
  });

  it.each(['$anify-adventure-image', '$anify-adventure-video', '$anify-gm:anify-adventure-image focus on the clearing'])(
    'resumes the current thread for %s without forcing default gameplay or character skills', async (input) => {
      const { calls, prompts, send } = fakeCodex();
      await send({ ...baseRequest('existing-adventure'), input });
      expect(calls[0]).toBe('resume:existing-adventure');
      expect(prompts[0]).toContain(input);
      expect(prompts[0]).not.toContain('Use $');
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
    pluginContext: {
      key: "anify-gm+anify-lynn",
      plugins: ["anify-gm", "anify-lynn"],
      skills: [
        "anify-gm:anify-gm-adventure",
      ],
    },
    thread: {
      uid: "u1",
      id: "gm:anify-gm+anify-lynn:default",
      kind: "gm",
      pluginKey: "anify-gm+anify-lynn",
      codexThreadId,
      ...(codexThreadId ? { sessionSnapshot: { codexThreadId } as never } : {}),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    runTimeoutMs: 1000,
  };
}

it("attaches the latest skills of the active GM and character plugins on start and resume", async () => {
  const { bundle } = await loadPrompts();
  const definitions = [
    ["gm-adventure", "anify-gm-adventure", "skills/anify-gm-adventure/SKILL.md"],
    ["persona.lynn", "anify-lynn-persona", "plugins/anify-lynn/skills/anify-lynn-persona/SKILL.md"],
    ["adventure-image", "anify-adventure-image", "skills/anify-adventure-image/SKILL.md"],
    ["character.chat", "anify-character-chat", "shared/anify-character/skills/anify-character-chat/SKILL.md"],
  ] as const;
  const documents = [...bundle.documents, ...definitions.map(([id, name, filePath]) => ({ id, title: id, category: "gm", filePath, variables: [], content: `---\nname: ${name}\ndescription: Test\n---\nCurrent rules` }))];
  const attached: string[][] = [];
  const thread = function (this: CodexAppServer) {
    attached.push((this as unknown as { options: CodexAppServerOptions }).options.skillInputs.map(({ name }) => name));
    return { runStreamed: async () => ({ events: (async function* () {})() }) };
  };
  vi.spyOn(CodexAppServer.prototype, "startThread").mockImplementation(thread);
  vi.spyOn(CodexAppServer.prototype, "resumeThread").mockImplementation(thread);
  try {
    const runner = new CodexRunner({ config, loadPrompts: async () => ({ root: "/tmp/current", bundle: { ...bundle, documents } }) });
    await drainRun(runner, baseRequest(null));
    await drainRun(runner, { ...baseRequest("same-thread"), input: "$anify-adventure-image" });
    await drainRun(runner, { ...baseRequest("same-thread"), pluginContext: { key: "anify-lynn", plugins: ["anify-lynn"], skills: ["anify-lynn:anify-character-chat", "anify-lynn:anify-lynn-persona"] } });
    expect(attached).toEqual([
      ["anify-gm-adventure", "anify-lynn-persona"],
      ["anify-adventure-image"],
      ["anify-character-chat", "anify-lynn-persona"],
    ]);
  } finally { vi.restoreAllMocks(); }
});
