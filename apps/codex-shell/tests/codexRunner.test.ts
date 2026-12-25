import { CodexAppServer } from "../src/server/codexAppServer.js";
import hostPrompts from "./fixtures/host-prompts.json" with { type: "json" };
import type { RuntimePrompts } from "../src/server/publishedPrompts.js";
const ADULT_PLACEHOLDER = "Placeholder. The published text is maintained in Studio.";
const loadPrompts = async (): Promise<RuntimePrompts> => ({ root: "/tmp/prompts", bundle: { revision: 1, hash: "0".repeat(64), documents: hostPrompts } });
import { describe, expect, it, vi } from "vitest";
import type { ThreadEvent } from "@openai/codex-sdk";
import {
  ANIFY_ENGINE_BEARER_TOKEN_ENV,
  ANIFY_GM_THREAD_ID_ENV,
  ANIFY_OPERATION_ID_ENV,
  CODEX_RUNTIME_FEATURES,
  CodexRunner,
  codexConfigForRun,
  codexEnvFromConfig,
  type CodexClientPort,
} from "../src/server/codexRunner.js";
import type { ServerConfig } from "../src/server/config.js";
import { annotateScenario } from "./helpers/scenario.js";

describe("CodexRunner", () => {
  it("binds GM thread context through MCP headers independently of model-authored arguments", () => {
    const auth = { firebaseIdToken: "firebase-token", uid: "uid-1" };
    const source = { ANIFY_GM_THREAD_ID: "gm:stale" };
    const env = codexEnvFromConfig({ codexHome: "/tmp/codex" }, source, auth, "run-1", "gm:adventure-1");
    expect(env[ANIFY_GM_THREAD_ID_ENV]).toBe("gm:adventure-1");
    expect(codexConfigForRun(providerConfig(), true)).toMatchObject({
      mcp_servers: { anify: { env_http_headers: { "x-anify-gm-thread-id": ANIFY_GM_THREAD_ID_ENV } } },
    });
    expect(codexEnvFromConfig({ codexHome: "/tmp/codex" }, source, auth, "run-2")[ANIFY_GM_THREAD_ID_ENV]).toBeUndefined();
    expect(JSON.stringify(codexConfigForRun(providerConfig()))).not.toContain("x-anify-gm-thread-id");
    for (const invalid of ["character:lynn", "gm:bad id", "gm:" + "x".repeat(158)]) {
      expect(() => codexEnvFromConfig({ codexHome: "/tmp/codex" }, source, auth, "run-1", invalid)).toThrow("Invalid GM thread id");
    }
  });
  it.each([
    ["gm", ["anify-gm", "anify-lynn"]],
    ["character", ["anify-lynn"]],
    ["group", ["anify-lynn", "anify-lyra"]],
  ])("reloads current mode instructions for every enabled %s conversation turn", async (_kind, plugins) => {
    const prompts: string[] = [];
    const calls: string[] = [];
    const runner = new CodexRunner({ loadPrompts, config: testConfig(), client: fakeClient(calls, [], prompts) });
    const request = {
      ...baseRequest(null),
      nsfwEnabled: true,
      pluginContext: { key: plugins.join("+"), plugins, skills: ["anify-character-chat"] },
    };
    await drainRun(runner, request);
    await drainRun(runner, { ...request, codexThreadId: "existing-thread" });
    await drainRun(runner, { ...request, nsfwEnabled: false });

    expect(prompts[0]).toContain(ADULT_PLACEHOLDER);
    expect(prompts[0]).toMatch(/hello$/u);
    expect(prompts[1]).toContain(ADULT_PLACEHOLDER);
    expect(prompts[2]).not.toContain(ADULT_PLACEHOLDER);
    expect(calls).toEqual(["start", "resume:existing-thread", "start"]);
  });

  it("starts a new thread when no Codex thread id is provided", async () => {
    const calls: string[] = [];
    const threadOptions: unknown[] = [];
    const client = fakeClient(calls, threadOptions);
    const runner = new CodexRunner({ loadPrompts, config: testConfig(), client });
    const events: ThreadEvent[] = [];

    for await (const event of runner.run(baseRequest(null))) {
      events.push(event);
    }

    expect(calls[0]).toBe("start");
    expect(threadOptions[0]).toMatchObject({
      sandboxMode: "read-only",
      approvalPolicy: "never",
      networkAccessEnabled: false,
      webSearchMode: "disabled",
    });
    expect(threadOptions[0]).toHaveProperty("workingDirectory", "/tmp/prompts");
    expect(events.map((event) => event.type)).toEqual(["thread.started", "turn.completed"]);
    expect(CODEX_RUNTIME_FEATURES).toMatchObject({
      shell_tool: true,
      unified_exec: true,
      remote_plugin: false,
    });
    expect(CODEX_RUNTIME_FEATURES).not.toHaveProperty("remote_compaction_v2");
  });

  it("resumes an existing Codex thread id", async () => {
    const calls: string[] = [];
    const client = fakeClient(calls);
    const runner = new CodexRunner({ loadPrompts, config: testConfig(), client });

    for await (const _event of runner.run(baseRequest("thread-existing"))) {
      // drain
    }

    expect(calls[0]).toBe("resume:thread-existing");
  });

  it("supplies the current operation identity on every resumed turn", async () => {
    const prompts: string[] = [];
    const runner = new CodexRunner({ loadPrompts, config: testConfig(), client: fakeClient([], [], prompts) });
    await drainRun(runner, { ...baseRequest("same-thread"), runId: "current-run-one" });
    await drainRun(runner, { ...baseRequest("same-thread"), runId: "current-run-two" });
    expect(prompts[0]).toContain("Anify current run operation id: current-run-one");
    expect(prompts[1]).toContain("Anify current run operation id: current-run-two");
    expect(prompts[1]).not.toContain("current-run-one");
    expect(prompts[1]).toContain("use that returned id instead");
  });

  it("reports the runner timeout as a stable failure code", async () => {
    const runner = new CodexRunner({ loadPrompts, config: testConfig(), client: abortingClient() });
    const request = { ...baseRequest(null), runTimeoutMs: 5 };

    await expect(drainRun(runner, request)).rejects.toMatchObject({
      name: "CodexRunError",
      code: "RUN_TIMEOUT",
    });
  });

  it("[SERVER-AUTH-001] maps API key auth and strips local OAuth envs", async () => {
    await annotateScenario("SERVER-AUTH-001");
    const auth = { firebaseIdToken: "firebase-token", uid: "uid-1" };
    const env = codexEnvFromConfig(
      { codexHome: "/tmp/codex" },
      { CODEX_API_KEY: "sk-test", OPENAI_CODEX_OAUTH_JSON_BASE64: "stale-oauth", PATH: "/bin" },
      auth,
    );

    expect(env.CODEX_HOME).toBe("/tmp/codex");
    expect(env.CODEX_API_KEY).toBe("sk-test");
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.OPENAI_CODEX_OAUTH_JSON_BASE64).toBeUndefined();
    expect(env.PATH).toBe("/bin");

    const codexOnly = codexEnvFromConfig(
      { codexHome: "/tmp/codex" },
      { CODEX_API_KEY: "sk-codex-only" },
      auth,
    );
    expect(codexOnly.CODEX_API_KEY).toBe("sk-codex-only");
    expect(codexOnly.OPENAI_API_KEY).toBeUndefined();

    const cleanEnv = codexEnvFromConfig(
      { codexHome: "/tmp/codex" },
      {
        ANIFY_FIREBASE_ID_TOKEN: "firebase-token",
        ANIFY_FIREBASE_UID: "uid-1",
        ANIFY_FIREBASE_EMAIL: "a@example.com",
        ANIFY_AUTH_SESSION_PATH: "/tmp/anify-session.json",
        ANIFY_ENGINE_BEARER_TOKEN: "stale-engine-token",
        ANIFY_MEMORY_EMBEDDING_API_KEY: "memory-embedding-key",
        OPENAI_CODEX_OAUTH_JSON: "{\"auth_mode\":\"chatgpt\"}",
        ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "control-secret",
        HTTPS_PROXY: "http://proxy.invalid",
      },
      auth,
    );
    expect(cleanEnv.ANIFY_FIREBASE_ID_TOKEN).toBeUndefined();
    expect(cleanEnv.ANIFY_FIREBASE_UID).toBeUndefined();
    expect(cleanEnv.ANIFY_FIREBASE_EMAIL).toBeUndefined();
    expect(cleanEnv.ANIFY_AUTH_SESSION_PATH).toBeUndefined();
    expect(cleanEnv.ANIFY_ENGINE_BEARER_TOKEN).toBe("firebase-token");
    expect(cleanEnv.ANIFY_MEMORY_EMBEDDING_API_KEY).toBeUndefined();
    expect(cleanEnv.OPENAI_CODEX_OAUTH_JSON).toBeUndefined();
    expect(cleanEnv.ANIFY_CODEX_SHELL_INTERNAL_TOKEN).toBeUndefined();
    expect(cleanEnv.HTTPS_PROXY).toBeUndefined();
  });

  it("passes the run Firebase bearer token to Engine MCP through Codex config", () => {
    const auth = { firebaseIdToken: "fresh-firebase-id-token", uid: "firebase-uid-1" };
    const env = codexEnvFromConfig(
      { codexHome: "/tmp/codex" },
      { ANIFY_ENGINE_BEARER_TOKEN: "stale-token" },
      auth,
      "run-stable-1",
    );

    expect(env[ANIFY_ENGINE_BEARER_TOKEN_ENV]).toBe("fresh-firebase-id-token");
    expect(env[ANIFY_OPERATION_ID_ENV]).toBe("run-stable-1");
    expect(codexConfigForRun(providerConfig())).toMatchObject({
      features: { ...CODEX_RUNTIME_FEATURES, plugins: true },
      mcp_servers: {
        anify: {
          bearer_token_env_var: ANIFY_ENGINE_BEARER_TOKEN_ENV,
          default_tools_approval_mode: "approve",
          env_http_headers: { "x-anify-operation-id": ANIFY_OPERATION_ID_ENV },
          url: "https://engine.test/mcp",
        },
      },
    });
  });

  it("passes custom provider config to Codex", () => {
    expect(
      codexConfigForRun(
        {
          engineMcpUrl: "http://host.docker.internal:18787/mcp",
          modelProvider: "OpenAI",
          modelProviderName: "OpenAI",
          modelProviderBaseUrl: "https://provider.example",
          modelProviderRequiresOpenAiAuth: true,
        },
      ),
    ).toMatchObject({
      features: { ...CODEX_RUNTIME_FEATURES, plugins: true },
      mcp_servers: {
        anify: {
          bearer_token_env_var: ANIFY_ENGINE_BEARER_TOKEN_ENV,
          default_tools_approval_mode: "approve",
          env_http_headers: { "x-anify-operation-id": ANIFY_OPERATION_ID_ENV },
          url: "http://host.docker.internal:18787/mcp",
        },
      },
      model_provider: "OpenAI",
      model_providers: {
        OpenAI: {
          name: "OpenAI",
          base_url: "https://provider.example",
          env_key: "CODEX_API_KEY",
          wire_api: "responses",
          requires_openai_auth: true,
        },
      },
    });
  });

  it("[SERVER-MODE-001] loads shared plugin skills without adding Shell-owned game rules", async () => {
    await annotateScenario("SERVER-MODE-001");

    const calls: string[] = [];
    const prompts: string[] = [];
    const runner = new CodexRunner({ loadPrompts, config: testConfig(), client: fakeClient(calls, [], prompts) });

    for await (const _event of runner.run(baseRequest(null))) {
      // drain
    }

    expect(prompts[0]).toContain("Use $anify-gm-adventure.");
    expect(prompts[0]).toContain("Selected Anify plugins: anify-gm, anify-lynn");
    expect(prompts[0]).not.toContain("Use $anify-lynn:anify-character-chat");
    expect(prompts[0]).not.toContain("Use $anify-lynn:anify-lynn-persona");
    expect(prompts[0]).not.toContain("roll_check");
    expect(prompts[0]).not.toContain("Mode:");
    expect(prompts[0]).not.toContain("[CHOICES:");
    expect(prompts[0]).not.toContain("[SYSTEM_MESSAGE:");
    expect(prompts[0]).not.toContain("Markdown Check summary");
    expect(prompts[0]).toContain("Anify GM logical thread id: gm:anify-gm+anify-lynn:default");
    expect(prompts[0]).toContain('Pass this exact value as gm_thread_id only when calling anify_start_adventure with session_intent: "new".');
    expect(prompts[0]).toContain('For session_intent: "resume", pass only operation_id and session_intent; omit gm_thread_id and area_id.');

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
    for await (const _event of runner.run(characterRequest)) {
      // drain
    }
    expect(prompts[1]).not.toContain("Anify GM logical thread id");
    expect(prompts[1]).not.toContain("gm_thread_id");
  });

  it.each(['$anify-adventure-image', '$anify-adventure-video', '$anify-gm:anify-adventure-image focus on the clearing'])(
    'resumes the current thread for %s without forcing default gameplay or character skills', async (input) => {
      const calls: string[] = [];
      const prompts: string[] = [];
      const runner = new CodexRunner({ loadPrompts, config: testConfig(), client: fakeClient(calls, [], prompts) });
      await drainRun(runner, { ...baseRequest('existing-adventure'), input });
      expect(calls[0]).toBe('resume:existing-adventure');
      expect(prompts[0]).toContain(input);
      expect(prompts[0]).not.toContain('Use $');
    },
  );


});

function fakeClient(calls: string[], threadOptions: unknown[] = [], prompts: string[] = []): CodexClientPort {
  return {
    startThread(options) {
      calls.push("start");
      threadOptions.push(options);
      return fakeThread(prompts);
    },
    resumeThread(id: string, options) {
      calls.push(`resume:${id}`);
      threadOptions.push(options);
      return fakeThread(prompts);
    },
  } as CodexClientPort;
}

function fakeThread(prompts: string[]) {
  return {
    async runStreamed(input: string) {
      prompts.push(input);
      return {
        events: (async function* () {
          yield { type: "thread.started", thread_id: "thread-new" } satisfies ThreadEvent;
          yield {
            type: "turn.completed",
            usage: {
              input_tokens: 1,
              cached_input_tokens: 0,
              output_tokens: 1,
              reasoning_output_tokens: 0,
            },
          } satisfies ThreadEvent;
        })(),
      };
    },
  };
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
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    runTimeoutMs: 1000,
  };
}

function testConfig(): ServerConfig {
  return {
    host: "127.0.0.1",
    port: 28787,
    firebaseProjectId: "demo-project",
    codexHome: "/tmp/codex",
    runTimeoutMs: 1000,
    engineMcpUrl: "https://engine.test/mcp",
    internalToken: "internal-test-token-0123456789abcdef",
    snapshotMaxBytes: 16 * 1024 * 1024,
    sandboxMode: "read-only",
    networkAccessEnabled: false,
    webSearchMode: "disabled",
  };
}

function providerConfig() {
  return {
    engineMcpUrl: "https://engine.test/mcp",
    modelProvider: undefined,
    modelProviderName: undefined,
    modelProviderBaseUrl: undefined,
    modelProviderRequiresOpenAiAuth: undefined,
  };
}

it("builds native latest-skill inputs for active GM and character plugins on start and resume", async () => {
  const bundle = (await loadPrompts()).bundle;
  const definitions = [
    ["gm-adventure", "anify-gm-adventure", "skills/anify-gm-adventure/SKILL.md"],
    ["persona.lynn", "anify-lynn-persona", "plugins/anify-lynn/skills/anify-lynn-persona/SKILL.md"],
    ["adventure-image", "anify-adventure-image", "skills/anify-adventure-image/SKILL.md"],
    ["character.chat", "anify-character-chat", "shared/anify-character/skills/anify-character-chat/SKILL.md"],
  ];
  const documents = [...bundle.documents, ...definitions.map(([id, name, filePath]) => ({ id: id!, title: id!, category: "gm", filePath: filePath!, variables: [], content: `---\nname: ${name}\ndescription: Test\n---\nCurrent rules` }))];
  const start = vi.spyOn(CodexAppServer.prototype, "startThread").mockImplementation(() => fakeClient([]).startThread());
  const resume = vi.spyOn(CodexAppServer.prototype, "resumeThread").mockImplementation(() => fakeClient([]).startThread());
  try {
    const runner = new CodexRunner({ config: testConfig(), loadPrompts: async () => ({ root: "/tmp/current", bundle: { ...bundle, documents } }) });
    await drainRun(runner, baseRequest(null));
    await drainRun(runner, { ...baseRequest("same-thread"), input: "$anify-adventure-image" });
    await drainRun(runner, { ...baseRequest("same-thread"), pluginContext: { key: "anify-lynn", plugins: ["anify-lynn"], skills: ["anify-lynn:anify-character-chat", "anify-lynn:anify-lynn-persona"] } });
    expect(start).toHaveBeenCalledTimes(1);
    expect(resume).toHaveBeenCalledTimes(2);
  } finally { start.mockRestore(); resume.mockRestore(); }
});
