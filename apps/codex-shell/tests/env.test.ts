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

describe("workerConfigFromEnv", () => {
  it("keeps local ten-minute turns inside the Queue and container execution budgets", () => {
    const env = {
      FIREBASE_PROJECT_ID: "demo-project",
      CODEX_SHELL_MAX_CONCURRENCY: "1",
      ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS: "600000",
    } as WorkerEnv;
    expect(workerConfigFromEnv(env)).toMatchObject({ runTimeoutMs: 600_000, queueExecutionTimeoutMs: 630_000 });
    expect(collectContainerEnv(env, "control-token").ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS).toBe("600000");
    expect(serverConfigFromEnv({ ...requiredServerEnv(), ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS: "600000" }).runTimeoutMs).toBe(600_000);
    expect(configuredRunTimeoutMs(undefined)).toBe(270_000);
    expect(configuredRunTimeoutMs("")).toBe(270_000);
    expect(configuredRunTimeoutMs("840000")).toBe(840_000);
  });

  it.each(["0", "-1", "1.5", "invalid", "840001"])("rejects invalid run timeout %s", (value) => {
    expect(() => configuredRunTimeoutMs(value)).toThrow(/ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS/);
  });

  it("fails fast when max concurrency is missing", () => {
    expect(() =>
      workerConfigFromEnv({
        FIREBASE_PROJECT_ID: "demo",
      } as WorkerEnv),
    ).toThrow(/CODEX_SHELL_MAX_CONCURRENCY is required/);
  });

  it("reads required shell runtime configuration", () => {
    const config = workerConfigFromEnv({
      FIREBASE_PROJECT_ID: "demo-project",
      CODEX_SHELL_MAX_CONCURRENCY: "3",
    } as WorkerEnv);

    expect(config).toMatchObject({
      firebaseProjectId: "demo-project",
      maxConcurrency: 3,
      runTimeoutMs: 270_000,
      queueExecutionTimeoutMs: 300_000,
      heartbeatIntervalMs: 15_000,
      snapshotMaxBytes: 16 * 1024 * 1024,
    });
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

  it("passes the Codex home, control token and provider key without obsolete memory credentials", () => {
    const env = collectContainerEnv({
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "1",
      CODEX_API_KEY: "provider-key",
      ANIFY_MEMORY_EMBEDDING_API_KEY: "memory-embedding-key",
    } as WorkerEnv, "control-token");

    expect(env).toMatchObject({
      ANIFY_CODEX_HOME: "/home/codex/.codex",
      ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "control-token",
      CODEX_API_KEY: "provider-key",
    });
    expect(env.ANIFY_MEMORY_EMBEDDING_API_KEY).toBeUndefined();
  });

  it("allows the fixed local Engine endpoint alongside the hosted model provider", () => {
    expect(allowedContainerHosts({
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example/v1",
      ANIFY_ENGINE_MCP_URL: "http://host.docker.internal:18787/mcp",
    } as WorkerEnv)).toEqual(["provider.example", "host.docker.internal"]);
  });

  it("rejects arbitrary HTTP Engine endpoints", () => {
    expect(() => allowedContainerHosts({
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example/v1",
      ANIFY_ENGINE_MCP_URL: "http://engine.test:18787/mcp",
    } as WorkerEnv)).toThrow(/local dev endpoint/u);
  });

  it("allows the local DeepSeek endpoint without OpenAI credentials", () => {
    const env = {
      ANIFY_CODEX_SHELL_MODEL: "deepseek-ai/DeepSeek-V4-Flash",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER: "DeepSeek",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_NAME: "DeepSeek",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "http://host.docker.internal:8000/v1",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "0",
      ANIFY_ENGINE_MCP_URL: "https://engine.example/mcp",
    } as WorkerEnv;

    expect(allowedContainerHosts(env)).toEqual(["host.docker.internal", "engine.example"]);
    expect(collectContainerEnv(env, "control-token")).toMatchObject(env);
  });

  it.each([
    "http://provider.example:8000/v1",
    "http://host.docker.internal:8001/v1",
    "http://127.0.0.1:8000/v1",
    "http://user:password@host.docker.internal:8000/v1",
    "https://provider.example:8000/v1",
  ])("rejects unsupported model provider endpoint %s", (baseUrl) => {
    expect(() => allowedContainerHosts({
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: baseUrl,
      ANIFY_ENGINE_MCP_URL: "https://engine.example/mcp",
    } as WorkerEnv)).toThrow(/local dev endpoint/u);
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
    expect(() => serverConfigFromEnv({ ...requiredServerEnv(), ...(env as object), ANIFY_PREVIEW_ROUTING: "1" })).toThrow(reason);
  });

  it.each([undefined, "", "MODEL_GATEWAY_URL_VALUE"])("starts for debug runs only when the gateway address is %j", (url) => {
    const env = { ...preview, ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: url, ANIFY_CODEX_SHELL_MODEL: "MODEL_NAME_VALUE", OIY_PREVIEW_API_KEY: undefined } as unknown as WorkerEnv;
    expect(() => assertStartable(env)).not.toThrow();
    expect(allowedContainerHosts(env)).toEqual(["engine.example"]);
    expect(modelEgress(env)).toEqual({});
    const config = serverConfigFromEnv({ ...requiredServerEnv(), ...collectContainerEnv(env, "token") });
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
      ...requiredServerEnv(),
      ANIFY_CODEX_SHELL_MODEL: "gateway-model",
      ANIFY_PREVIEW_ROUTING: "1",
      ANIFY_CODEX_SHELL_MODEL_GATEWAY: "oiy",
      ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
    });
    expect(config).toMatchObject({ previewRouting: true, model: "gateway-model", modelProviderRequiresOpenAiAuth: false });
    expect(config.modelProviderBaseUrl).toBeUndefined();
    expect(serverConfigFromEnv(requiredServerEnv()).previewRouting).toBeUndefined();
  });
});

describe("Wrangler deployment environments", () => {
  it("keeps preview private and free of production settings with complete Container and Durable Object bindings", () => {
    type DeploymentConfig = {
      name: string;
      workers_dev: boolean;
      preview_urls: boolean;
      vars: Record<string, string>;
      containers: Array<{ max_instances: number }>;
      durable_objects: unknown;
      migrations: unknown;
      limits: { cpu_ms: number };
      r2_buckets: Array<{ binding: string; bucket_name: string }>;
      queues: {
        producers: Array<{ binding: string; queue: string }>;
        consumers: Array<{
          queue: string;
          max_batch_size: number;
          max_concurrency: number;
          max_retries: number;
          retry_delay: number;
          dead_letter_queue?: string;
        }>;
      };
      routes?: unknown;
      env: { preview: Omit<DeploymentConfig, "env"> };
    };
    const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gmu, "")) as Pick<DeploymentConfig, "env">;
    const preview = config.env.preview;

    expect(Object.keys(config.env)).toEqual(["preview"]);
    expect(JSON.stringify(config)).not.toContain("production");
    for (const key of ["account_id", "vars", "containers", "queues", "r2_buckets"]) expect(config).not.toHaveProperty(key);
    expect(preview.vars.ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS).toBeUndefined();
    expect(preview.vars.ANIFY_CODEX_SHELL_MODEL_GATEWAY).toBe("oiy");
    // Placeholders until the workflow writes the secrets, and never a real address or model name.
    expect(preview.vars.ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL).toBe("MODEL_GATEWAY_URL_VALUE");
    expect(preview.vars.ANIFY_CODEX_SHELL_MODEL).toBe("MODEL_NAME_VALUE");
    expect(Object.keys(preview.vars).some(k => k.startsWith("ANIFY_CODEX_SHELL_MODEL_PROVIDER"))).toBe(false);
    expect(preview.name).toBe("anify-codex-shell-preview");
    expect(preview.workers_dev).toBe(false);
    expect(preview.preview_urls).toBe(false);
    expect(preview.vars.ANIFY_ENGINE_MCP_URL).toContain("preview");
    expect(preview.containers[0]?.max_instances).toBe(10);
    expect(preview.durable_objects).toEqual({
      bindings: [{ class_name: "CodexShell", name: "CODEX_SHELL" }],
      code_update_strategy: { mode: "deferred", max_delay: 3_600 },
    });
    expect(preview.migrations).toEqual([{ new_sqlite_classes: ["CodexShell"], tag: "v1" }]);
    expect(preview.limits.cpu_ms).toBe(300_000);
    expect(preview.queues.consumers[0]).toMatchObject({ max_batch_size: 1, max_concurrency: 10 });
    expect(preview.queues.consumers).toEqual([
      expect.objectContaining({
        queue: "anify-codex-shell-preview-runs",
        dead_letter_queue: "anify-codex-shell-preview-runs-dlq",
        max_retries: 5,
      }),
      expect.objectContaining({
        queue: "anify-codex-shell-preview-runs-dlq",
        max_retries: 100,
        retry_delay: 60,
      }),
    ]);
    expect(preview.vars.ANIFY_CODEX_RUN_DLQ_NAME).toBe(preview.queues.consumers[1]?.queue);
    expect(preview.queues.producers[0]?.queue).toContain("preview");
    expect(preview.r2_buckets[0]?.bucket_name).toContain("preview");
    expect(preview.routes).toBeUndefined();

    const previewWorkflow = readFileSync("../../.github/workflows/deploy-codex-shell.yml", "utf8");
    expect(previewWorkflow).toContain("Missing Cloudflare deployment credentials.");
    expect(previewWorkflow).toContain('["OIY_PREVIEW_API_KEY"]');
  });
});

describe("serverConfigFromEnv", () => {
  it("uses the configured Codex home without workspace or fixed user state", () => {
    const config = serverConfigFromEnv({
      ...requiredServerEnv(),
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

  it("reads Codex model without a custom provider", () => {
    const config = serverConfigFromEnv({
      ...requiredServerEnv(),
      ANIFY_CODEX_SHELL_MODEL: "gpt-5.5",
    });

    expect(config.model).toBe("gpt-5.5");
    expect(config.modelProvider).toBeUndefined();
    expect(config.modelProviderName).toBeUndefined();
    expect(config.modelProviderBaseUrl).toBeUndefined();
  });

  it("reads custom provider configuration", () => {
    const config = serverConfigFromEnv({
      ...requiredServerEnv(),
      ANIFY_CODEX_SHELL_MODEL: "gpt-5.5",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "https://provider.example",
    });

    expect(config.model).toBe("gpt-5.5");
    expect(config.modelProvider).toBe("OpenAI");
    expect(config.modelProviderName).toBe("OpenAI");
    expect(config.modelProviderBaseUrl).toBe("https://provider.example");
    expect(config.modelProviderRequiresOpenAiAuth).toBe(true);
  });

  it("can disable OpenAI-auth provider mode explicitly", () => {
    const config = serverConfigFromEnv({
      ...requiredServerEnv(),
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_BASE_URL: "http://127.0.0.1:8000",
      ANIFY_CODEX_SHELL_MODEL_PROVIDER_REQUIRES_OPENAI_AUTH: "0",
    });

    expect(config.modelProviderRequiresOpenAiAuth).toBe(false);
  });

  it("accepts only Codex SDK reasoning effort values", () => {
    expect(serverConfigFromEnv({
      ...requiredServerEnv(),
      ANIFY_CODEX_SHELL_REASONING: " xhigh ",
    }).modelReasoningEffort).toBe("xhigh");

    expect(() => serverConfigFromEnv({
      ...requiredServerEnv(),
      ANIFY_CODEX_SHELL_REASONING: "ultra",
    })).toThrow(/ANIFY_CODEX_SHELL_REASONING is invalid/u);
  });

  it("rejects missing required values and malformed positive integers", () => {
    for (const [overrides, message] of [
      [{ FIREBASE_PROJECT_ID: "" }, "FIREBASE_PROJECT_ID is required"],
      [{ ANIFY_ENGINE_MCP_URL: "" }, "ANIFY_ENGINE_MCP_URL is required"],
      [{ ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "" }, "ANIFY_CODEX_SHELL_INTERNAL_TOKEN is required"],
      [{ PORT: "0" }, "PORT must be a positive integer"],
      [{ ANIFY_CODEX_SNAPSHOT_MAX_BYTES: "1.5" }, "ANIFY_CODEX_SNAPSHOT_MAX_BYTES must be a positive integer"],
    ] as const) {
      expect(() => serverConfigFromEnv({
        ...requiredServerEnv(),
        ...overrides,
      })).toThrow(message);
    }
  });

});

function requiredServerEnv() {
  return {
    FIREBASE_PROJECT_ID: "demo-project",
    ANIFY_ENGINE_MCP_URL: "https://engine.test/mcp",
    ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal-test-token-0123456789abcdef",
  };
}
