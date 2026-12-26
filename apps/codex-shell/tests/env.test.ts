import { modelEgress, oiyEgress } from "../src/worker/oiyEgress.js";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { serverConfigFromEnv } from "../src/server/config.js";
import { configuredRunTimeoutMs } from "../src/shared/runTimeout.js";
import {
  allowedContainerHosts,
  assertModelProviderCredentials,
  assertStartable,
  collectContainerEnv,
  workerConfigFromEnv,
  type WorkerEnv,
} from "../src/worker/env.js";
import { SERVER_ENV } from "./helpers/serverConfig.js";

describe("workerConfigFromEnv", () => {
  it("keeps local ten-minute turns inside the Queue and container execution budgets", () => {
    const env = {
      FIREBASE_PROJECT_ID: "demo-project",
      CODEX_SHELL_MAX_CONCURRENCY: "1",
      ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS: "600000",
    } as WorkerEnv;
    expect(workerConfigFromEnv(env)).toMatchObject({ runTimeoutMs: 600_000, queueExecutionTimeoutMs: 630_000 });
    expect(collectContainerEnv(env, "control-token").ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS).toBe("600000");
    expect(serverConfigFromEnv({ ...SERVER_ENV, ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS: "600000" }).runTimeoutMs).toBe(600_000);
    expect(configuredRunTimeoutMs(undefined)).toBe(270_000);
    expect(configuredRunTimeoutMs("")).toBe(270_000);
    expect(configuredRunTimeoutMs("840000")).toBe(840_000);
  });

  it.each(["0", "-1", "1.5", "invalid", "840001"])("rejects invalid run timeout %s", (value) => {
    expect(() => configuredRunTimeoutMs(value)).toThrow(/ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS/);
  });

  it("reads required shell runtime configuration", () => {
    const env = { FIREBASE_PROJECT_ID: "demo-project", CODEX_SHELL_MAX_CONCURRENCY: "3" };
    expect(workerConfigFromEnv(env as WorkerEnv)).toEqual({
      firebaseProjectId: "demo-project",
      maxConcurrency: 3,
      runTimeoutMs: 270_000,
      queueExecutionTimeoutMs: 300_000,
      heartbeatIntervalMs: 15_000,
      snapshotMaxBytes: 16 * 1024 * 1024,
    });
    for (const name of Object.keys(env)) {
      expect(() => workerConfigFromEnv({ ...env, [name]: undefined } as unknown as WorkerEnv)).toThrow(`${name} is required`);
    }
  });

  it.each([
    ["credential validation", assertModelProviderCredentials],
    ["container startup", (env: WorkerEnv) => collectContainerEnv(env, "control-token")],
  ] as const)("rejects missing provider credentials at %s", (_boundary, validate) => {
    expect(() => validate({
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "1",
    } as WorkerEnv)).toThrow(/CODEX_API_KEY is required/u);
  });

  it("allows providers that explicitly do not require OpenAI authentication", () => {
    expect(() => assertModelProviderCredentials({
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "0",
    } as WorkerEnv)).not.toThrow();
  });

  it("passes only the settings that the Container needs, with the Codex home and control token", () => {
    const settings = {
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "1",
      CODEX_API_KEY: "provider-key",
    };
    expect(collectContainerEnv({ ...settings, FIREBASE_PROJECT_ID: "demo-project", SOME_WORKER_SECRET: "secret" } as unknown as WorkerEnv, "control-token")).toEqual({
      ...settings,
      ANIFY_CODEX_HOME: "/home/codex/.codex",
      ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "control-token",
    });
  });

  it.each([
    ["https://provider.example/v1", "http://host.docker.internal:18787/mcp", ["provider.example", "host.docker.internal"]],
    ["http://host.docker.internal:8000/v1", "https://engine.example/mcp", ["host.docker.internal", "engine.example"]],
  ])("allows the Container to reach only the provider %s and Engine %s", (provider, engine, hosts) => {
    expect(allowedContainerHosts({ ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: provider, ANIFY_ENGINE_MCP_URL: engine } as WorkerEnv)).toEqual(hosts);
  });

  it.each([
    ["https://provider.example/v1", "http://engine.test:18787/mcp"],
    ...[
      "http://provider.example:8000/v1",
      "http://host.docker.internal:8001/v1",
      "http://127.0.0.1:8000/v1",
      "http://user:password@host.docker.internal:8000/v1",
      "https://provider.example:8000/v1",
    ].map((provider) => [provider, "https://engine.example/mcp"]),
  ])("rejects the unsupported pair of provider %s and Engine %s", (provider, engine) => {
    expect(() => allowedContainerHosts({ ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: provider, ANIFY_ENGINE_MCP_URL: engine } as WorkerEnv)).toThrow(/local dev endpoint/u);
  });
});

describe("Preview Oiy gateway", () => {
  const preview = {
    ANIFY_CODEX_RUN_DLQ_NAME: "anify-codex-shell-preview-runs-dlq",
    ANIFY_CODEX_SHELL_MODEL_GATEWAY: "oiy",
    ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example",
    ANIFY_CODEX_SHELL_MODEL: "gateway-model",
    ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
    ANIFY_ENGINE_MCP_URL: "https://engine.example/mcp",
    CODEX_API_KEY: "old-provider-key",
    OIY_PREVIEW_API_KEY: "oiy-key",
  } as unknown as WorkerEnv;

  it("keeps both provider keys out of the Container and allows only Oiy and Engine", () => {
    const collected = collectContainerEnv(preview, "control-token");
    expect(JSON.stringify(collected)).not.toMatch(/old-provider-key|oiy-key/u);
    expect(collected).toMatchObject({ ANIFY_CODEX_SHELL_MODEL_GATEWAY: "oiy", ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example", ANIFY_CODEX_SHELL_MODEL: "gateway-model" });
    expect(allowedContainerHosts(preview)).toEqual(["gateway.example", "engine.example"]);
  });

  it("needs only the Oiy secret and fails closed if the gateway is removed", () => {
    const collected = collectContainerEnv({ ...preview, CODEX_API_KEY: undefined } as unknown as WorkerEnv, "control-token");
    expect(collected.CODEX_API_KEY).toBeUndefined();
    expect(collected.ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL).toBeUndefined();
    expect(collected.ANIFY_PREVIEW_ROUTING).toBe("1");
    expect(() => collectContainerEnv({ ...preview, ANIFY_CODEX_SHELL_MODEL_GATEWAY: "" } as unknown as WorkerEnv, "token")).toThrow("requires the Oiy gateway");
  });

  it("fails closed outside Preview, without its own key, or with an unknown gateway", () => {
    expect(() => assertModelProviderCredentials({ ...preview, ANIFY_CODEX_RUN_DLQ_NAME: "anify-codex-shell-runs-dlq" })).toThrow(/Preview-only/u);
    expect(() => assertModelProviderCredentials({ ...preview, OIY_PREVIEW_API_KEY: " " } as unknown as WorkerEnv)).toThrow(/OIY_PREVIEW_API_KEY is required/u);
    expect(() => assertModelProviderCredentials({ ...preview, ANIFY_CODEX_SHELL_MODEL_GATEWAY: "Oiy" } as unknown as WorkerEnv)).toThrow(/must be oiy or unset/u);
  });

  it.each([
    { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "http://gateway.example" },
    { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example:8443" },
    { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://user:password@gateway.example" },
    { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example/v1" },
    { ANIFY_CODEX_SHELL_MODEL: undefined },
    { ANIFY_CODEX_SHELL_MODEL: " " },
  ])("refuses to start Worker, Container and egress with %j", async (broken) => {
    const env = { ...preview, ...broken } as unknown as WorkerEnv;
    const reason = /ANIFY_CODEX_SHELL_MODEL(_GATEWAY_URL)? (must be an HTTPS origin|is required)/u;
    expect(() => assertModelProviderCredentials(env)).toThrow(reason);
    expect(() => collectContainerEnv(env, "token")).toThrow(reason);
    expect(() => allowedContainerHosts(env)).toThrow(reason);
    expect(() => modelEgress(env)).toThrow(reason);
    await expect(oiyEgress(new Request("https://gateway.example/api/v1/chat/completions", { method: "POST" }), env)).rejects.toThrow(reason);
    expect(() => serverConfigFromEnv({ ...SERVER_ENV, ...(env as object), ANIFY_PREVIEW_ROUTING: "1" })).toThrow(reason);
  });

  it.each([undefined, "", "MODEL_GATEWAY_URL_VALUE"])("starts for debug runs only when the gateway address is %j", (url) => {
    const env = { ...preview, ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: url, ANIFY_CODEX_SHELL_MODEL: "MODEL_NAME_VALUE", OIY_PREVIEW_API_KEY: undefined } as unknown as WorkerEnv;
    expect(() => assertStartable(env)).not.toThrow();
    expect(allowedContainerHosts(env)).toEqual(["engine.example"]);
    expect(modelEgress(env)).toEqual({});
    const config = serverConfigFromEnv({ ...SERVER_ENV, ...collectContainerEnv(env, "token") });
    expect(config.previewRouting).toBe(true);
    expect(config.modelGateway).toBeUndefined();
    expect(config.model).toBeUndefined();
    expect(() => assertModelProviderCredentials(env)).toThrow(/OIY_PREVIEW_API_KEY is required/u);
    expect(() => assertModelProviderCredentials({ ...env, OIY_PREVIEW_API_KEY: "oiy-key" } as WorkerEnv)).toThrow(/must be an HTTPS origin/u);
  });

  it("rejects malformed bodies and never returns provider error details or non-stream replies", async () => {
    const upstream = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("old-provider-key", { status: 401 }));
    try {
      const url = "https://gateway.example/api/v1/chat/completions";
      const request = (body: string) => new Request(url, { method: "POST", body });
      expect((await oiyEgress(request("{"), preview)).status).toBe(403);
      expect((await oiyEgress(request("{}"), preview)).status).toBe(403);
      expect(upstream).not.toHaveBeenCalled();
      const body = JSON.stringify({ model: "gateway-model", stream: true });
      const denied = await oiyEgress(request(body), preview);
      expect(denied.status).toBe(401);
      expect(await denied.text()).not.toContain("old-provider-key");
      upstream.mockResolvedValueOnce(new Response("non-stream"));
      expect((await oiyEgress(request(body), preview)).status).toBe(502);
      expect(upstream).toHaveBeenCalledTimes(2);
    } finally {
      upstream.mockRestore();
    }
  });

  it("drops legacy configuration before starting the Preview server", () => {
    const config = serverConfigFromEnv({
      ...SERVER_ENV,
      ANIFY_CODEX_SHELL_MODEL: "gateway-model",
      ANIFY_PREVIEW_ROUTING: "1",
      ANIFY_CODEX_SHELL_MODEL_GATEWAY: "oiy",
      ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
    });
    expect(config).toMatchObject({ previewRouting: true, model: "gateway-model", modelProviderRequiresOpenAiAuth: false });
    expect(config.modelProviderBaseUrl).toBeUndefined();
    expect(serverConfigFromEnv(SERVER_ENV).previewRouting).toBeUndefined();
  });
});

describe("Preview deployment", () => {
  const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gmu, ""));
  const { preview } = config.env;

  it("keeps the account, the gateway address and the model name out of the public config", () => {
    expect(JSON.stringify(config)).not.toContain("account_id");
    // The workflow replaces both placeholders with secrets.
    expect(preview.vars.ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL).toBe("MODEL_GATEWAY_URL_VALUE");
    expect(preview.vars.ANIFY_CODEX_SHELL_MODEL).toBe("MODEL_NAME_VALUE");
    expect(Object.keys(preview.vars).some((key) => key.startsWith("ANIFY_CODEX_SHELL_MODEL_PROVIDER"))).toBe(false);
  });

  it("deploys only from the preview branch, without a public address, against the preview Engine", () => {
    expect(readFileSync("../../.github/workflows/deploy-codex-shell.yml", "utf8")).toContain("if: github.ref == 'refs/heads/preview'");
    expect(preview).toMatchObject({ workers_dev: false, preview_urls: false });
    expect(preview.routes).toBeUndefined();
    expect(preview.vars.ANIFY_ENGINE_MCP_URL).toContain("preview");
  });

  it("lets running turns finish and keeps the stored conversations", () => {
    expect(preview.durable_objects.code_update_strategy).toEqual({ mode: "deferred", max_delay: 3_600 });
    expect(preview.migrations).toEqual([{ new_sqlite_classes: ["CodexShell"], tag: "v1" }]);
  });

  it("gives every queued run its own container and hands exhausted runs to the dead letter queue", () => {
    const [runs, exhausted] = preview.queues.consumers;
    expect(runs.max_batch_size).toBe(1);
    expect(runs.max_concurrency).toBeLessThanOrEqual(preview.containers[0].max_instances);
    expect(runs.queue).toBe(preview.queues.producers[0].queue);
    expect(runs.dead_letter_queue).toBe(exhausted.queue);
    expect(preview.vars.ANIFY_CODEX_RUN_DLQ_NAME).toBe(exhausted.queue);
  });
});

describe("serverConfigFromEnv", () => {
  it("uses the configured Codex home without workspace or fixed user state", () => {
    const config = serverConfigFromEnv({
      ...SERVER_ENV,
      ANIFY_CODEX_HOME: "/tmp/codex-home",
      ANIFY_ENGINE_MCP_URL: "http://host.docker.internal:18787/mcp",
    });

    expect(config.codexHome).toBe("/tmp/codex-home");
    expect(config.engineMcpUrl).toBe("http://host.docker.internal:18787/mcp");
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(28787);
    expect(config.snapshotMaxBytes).toBe(16 * 1024 * 1024);
    expect(config.sandboxMode).toBe("danger-full-access");
    expect(config.networkAccessEnabled).toBe(false);
    expect(config.webSearchMode).toBe("disabled");
  });

  it("reads a model with and without a custom provider", () => {
    const model = { ...SERVER_ENV, ANIFY_CODEX_SHELL_MODEL: "test-model" };
    const plain = serverConfigFromEnv(model);
    expect(plain.model).toBe("test-model");
    expect(plain.modelProvider).toBeUndefined();

    const provider = { ...model, ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example" };
    expect(serverConfigFromEnv(provider)).toMatchObject({
      model: "test-model", modelProvider: "OpenAI", modelProviderName: "OpenAI",
      modelProviderBaseUrl: "https://provider.example", modelProviderRequiresOpenAiAuth: true,
    });
    expect(serverConfigFromEnv({ ...provider, ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "0" }).modelProviderRequiresOpenAiAuth).toBe(false);
  });

  it("accepts only Codex SDK reasoning effort values", () => {
    expect(serverConfigFromEnv({
      ...SERVER_ENV,
      ANIFY_CODEX_SHELL_REASONING: " xhigh ",
    }).modelReasoningEffort).toBe("xhigh");

    expect(() => serverConfigFromEnv({
      ...SERVER_ENV,
      ANIFY_CODEX_SHELL_REASONING: "ultra",
    })).toThrow(/ANIFY_CODEX_SHELL_REASONING is invalid/u);
  });

  it("rejects missing required values and malformed positive integers", () => {
    for (const [overrides, message] of [
      [{ ANIFY_ENGINE_MCP_URL: "" }, "ANIFY_ENGINE_MCP_URL is required"],
      [{ ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "" }, "ANIFY_CODEX_SHELL_INTERNAL_TOKEN is required"],
      [{ PORT: "0" }, "PORT must be a positive integer"],
      [{ ANIFY_CODEX_SNAPSHOT_MAX_BYTES: "1.5" }, "ANIFY_CODEX_SNAPSHOT_MAX_BYTES must be a positive integer"],
    ] as const) {
      expect(() => serverConfigFromEnv({
        ...SERVER_ENV,
        ...overrides,
      })).toThrow(message);
    }
  });
});
