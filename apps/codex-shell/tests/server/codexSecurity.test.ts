import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { cp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import hostPrompts from "../../../engine/prompts/documents.json" with { type: "json" };
import { CODEX_RUNTIME_FEATURES, CodexRunner } from "../../src/server/codexRunner.js";
import { createPluginContext } from "../../src/shared/pluginContext.js";
import { PROMPTS_PATH } from "../../src/shared/promptsPath.js";
import { createCodexHome } from "../helpers/codexHome.js";
import { serverConfig } from "../helpers/serverConfig.js";

afterEach(() => { vi.unstubAllEnvs(); });

describe("Codex execution security", () => {
  it("knows every feature that the Shell switches off", () => {
    const args = Object.entries(CODEX_RUNTIME_FEATURES)
      .flatMap(([feature, enabled]) => ["--config", `features.${feature}=${enabled}`]);
    const output = execFileSync(
      resolve("node_modules/.bin/codex"),
      [...args, "features", "list"],
      {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          LANG: "C.UTF-8",
        },
      },
    );
    for (const [feature, enabled] of Object.entries(CODEX_RUNTIME_FEATURES)) {
      expect(output).toMatch(new RegExp(`^${feature}\\s+.*${enabled}$`, "mu"));
    }
  });

  // Codex offers a model it knows more tools than one it does not know, and those of Engine only through a search.
  it.each([
    ["an-unknown-model", { type: "namespace", name: "mcp__anify", tools: ["look"] }],
    ["gpt-5.5", { type: "tool_search" }],
  ])("offers %s the tools of Engine and nothing for commands, files, images, the web or agents", async (model, engineTools) => {
    const { home, token, requests, logins, run, close } = await openShell(model);
    try {
      await installPlugins(home);
      expect((await run()).at(-1)).toMatchObject({ type: "turn.completed" });
      const builtIn = ["list_mcp_resources", "list_mcp_resource_templates", "read_mcp_resource", "update_plan", "request_user_input"];
      expect(names(requests[0]!.tools)).toEqual([...builtIn.map((name) => ({ type: "function", name })), engineTools]);
      if (engineTools.type === "tool_search") {
        const found = requests[1]!.input.filter(({ type }) => type === "tool_search_output");
        expect(found.map(({ tools }) => names(tools))).toEqual([[{ type: "namespace", name: "mcp__anify", tools: ["look"] }]]);
      }
      // The model reads the other documents by ID, but has these two from the start.
      for (const id of ["gm-adventure", "persona.lynn"]) {
        expect(JSON.stringify(requests[0])).toContain(JSON.stringify(hostPrompts.find((document) => document.id === id)!.content).slice(1, -1));
      }
      // The login reaches Engine and stays out of everything Codex writes down.
      expect([...logins]).toEqual([`Bearer ${token}`]);
      expect(spawnSync("grep", ["-rl", token, home], { encoding: "utf8" }).stdout).toBe("");
    } finally {
      await close();
    }
  }, 30_000);

  it("gives a character chat only prompts, the operation and memories, and keeps every other call from Engine", async () => {
    const allowed = ["anify_begin_operation", "anify_memory_remember", "anify_memory_search", "anify_prompt_get"];
    const refused = ["anify_save_get", "anify_game_action", "anify_start_adventure", "anify_apply_gm_resolution", "roll_check", "anify_generate_adventure_image"];
    const { home, requests, calls, run, close } = await openShell("an-unknown-model", { kind: "character", tools: [...allowed, ...refused] });
    try {
      await installPlugins(home);
      expect((await run()).at(-1)).toMatchObject({ type: "turn.completed" });
      expect(names(requests[0]!.tools).at(-1)).toEqual({ type: "namespace", name: "mcp__anify", tools: allowed });
      // The model called all of them in its first answer, and got an answer for each.
      expect(requests[1]!.input.filter(({ type }) => type === "function_call_output")).toHaveLength(allowed.length + refused.length);
      expect(calls.sort()).toEqual(allowed);
    } finally {
      await close();
    }
  }, 30_000);

  it.each([401, 500])("fails the turn before the model speaks when Engine answers %i", async (status) => {
    const { token, requests, run, close } = await openShell("an-unknown-model", { engineStatus: status });
    try {
      const failure = await run().then(() => undefined, (error: Error) => error);
      expect(failure).toMatchObject({ code: "RUN_EXECUTION_FAILED", cause: { message: expect.stringContaining("required MCP servers failed to initialize") } });
      expect(String(failure!.cause)).not.toContain(token);
      expect(requests).toEqual([]);
    } finally {
      await close();
    }
  }, 30_000);

  it("keeps Container egress deny-by-default and runs without root", () => {
    const worker = readFileSync("src/index.ts", "utf8");
    const docker = readFileSync("Dockerfile", "utf8");

    expect(worker).toContain("enableInternet = false");
    // Interception needs all three: the setting, the exported proxy and its certificate in the image.
    expect(worker).toContain("interceptHttps = true");
    expect(worker).toContain("export { ContainerProxy }");
    expect(docker).toContain("cloudflare-containers-ca.crt");
    expect(docker).toContain("USER codex");
  });
});

type Tool = { type: string; name?: string; tools?: Tool[] };
const names = (tools: Tool[] = []): object[] => tools.map(({ type, name, tools: nested }) =>
  ({ type, ...(name ? { name } : {}), ...(nested ? { tools: nested.map((tool) => tool.name) } : {}) }));

/** Installs the plugins as the image does, because they could bring tools too. */
async function installPlugins(home: string) {
  const root = join(home, "marketplace");
  const plugin = join(root, "plugins/anify-codex");
  await cp("marketplace/.agents", join(root, ".agents"), { recursive: true });
  await cp("plugins/anify-codex", plugin, { recursive: true });
  for (const name of ["anify-lynn", "anify-lyra", "anify-thera"]) {
    await cp(join(plugin, "shared/anify-character/skills"), join(plugin, "plugins", name, "skills"), { recursive: true });
  }
  execFileSync(process.execPath, ["scripts/bootstrap-codex-plugin.ts"], {
    env: { PATH: `${resolve("node_modules/.bin")}:${process.env.PATH}`, HOME: home, ANIFY_CODEX_HOME: home, ANIFY_MARKETPLACE_ROOT: root },
  });
}

/** A runner with the real Codex. One local server plays both the model, which searches for tools of every kind, and Engine. */
async function openShell(model: string, { engineStatus = 200, kind = "gm" as "gm" | "character", tools = ["look"] } = {}) {
  const home = await createCodexHome("anify-tools-");
  vi.stubEnv("HOME", home);
  const token = "login-of-the-player";
  const requests: { tools: Tool[]; input: { type: string; tools?: Tool[] }[] }[] = [];
  const calls: string[] = [];
  const logins = new Set<string | undefined>();
  const prompts = { documents: hostPrompts, hash: createHash("sha256").update(JSON.stringify(hostPrompts)).digest("hex") };
  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const part of request) raw += part.toString();
    if (request.url === "/responses") {
      requests.push(JSON.parse(raw));
      const send = (type: string, rest: object) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...rest })}\n\n`);
      response.writeHead(200, { "content-type": "text/event-stream" });
      send("response.created", { response: { id: "r" } });
      if (requests.length === 1 && requests[0]!.tools.some(({ type }) => type === "tool_search")) {
        send("response.output_item.done", { item: {
          type: "tool_search_call", call_id: "search", execution: "client", status: "completed",
          arguments: { query: "look run shell command read write file patch image web search agent spawn goal", limit: 50 },
        } });
      }
      if (requests.length === 1 && kind === "character") {
        for (const name of tools) send("response.output_item.done", { item: { type: "function_call", call_id: name, namespace: "mcp__anify", name, arguments: "{}" } });
      }
      send("response.completed", { response: { id: "r", usage: null } });
      response.end();
      return;
    }
    if (request.url === PROMPTS_PATH) { response.end(JSON.stringify(prompts)); return; }
    logins.add(request.headers.authorization);
    if (engineStatus !== 200) { response.writeHead(engineStatus).end(); return; }
    if (request.method !== "POST") { response.writeHead(405).end(); return; }
    const { id, method, params } = JSON.parse(raw);
    if (id === undefined) { response.writeHead(202).end(); return; }
    if (method === "tools/call") calls.push(params.name);
    const result = method === "tools/call" ? { content: [{ type: "text", text: "done" }] } : method === "initialize" ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "engine", version: "1" } }
      : { tools: tools.map((name) => ({ name, description: name, inputSchema: { type: "object", properties: {} } })) };
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id, result }));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const runner = new CodexRunner({ config: serverConfig({ codexHome: home, engineMcpUrl: `${url}/mcp`, modelGateway: { origin: url, model } as never,
    gatewayAdapter: { modelProvider: "gateway", modelProviderName: "Model gateway", modelProviderBaseUrl: url, modelProviderApiKey: "test" } }) });
  return {
    home, token, requests, calls, logins,
    async run() {
      const events: object[] = [];
      for await (const event of runner.run({
        uid: "u", anifyAuth: { uid: "u", firebaseIdToken: token }, runId: "run-1", codexThreadId: null, input: "hello", nsfwEnabled: false, debug: false, runTimeoutMs: 20_000,
        pluginContext: createPluginContext(kind === "gm" ? ["anify-gm", "anify-lynn"] : ["anify-lynn"]),
        thread: { uid: "u", id: `${kind}:tools`, kind, pluginKey: "anify-gm", codexThreadId: null, sessionSnapshot: null, createdAt: "", updatedAt: "" },
      })) events.push(event);
      return events;
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
      await rm(home, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
