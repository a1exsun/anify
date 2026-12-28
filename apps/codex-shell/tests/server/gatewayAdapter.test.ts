import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { glob, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import type { ThreadEvent, ThreadOptions } from "@openai/codex-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionSnapshotService } from "../../src/server/sessionSnapshots.js";
import { CodexAppServer } from "../../src/server/codexAppServer.js";
import { CodexRunner, codexConfigForRun, codexEnvFromConfig } from "../../src/server/codexRunner.js";
import { serverConfigFromEnv } from "../../src/server/config.js";
import { startGatewayAdapter } from "../../src/server/gatewayAdapter.js";
import { modelGateway } from "../../src/shared/modelGateway.js";
import hostPrompts from "../../../engine/prompts/documents.json" with { type: "json" };
import { createCodexHome } from "../helpers/codexHome.js";

type Upstream = (body: ChatBody, init: RequestInit) => Response | Promise<Response>;
type ChatBody = { model: string; messages: { role: string; content: string | null; tool_calls?: unknown[]; tool_call_id?: string }[]; tools?: { function: { name: string } }[] };
type SseEvent = { type: string; item?: Record<string, unknown>; delta?: string; response?: Record<string, unknown> };

const SETTINGS = { ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example", ANIFY_CODEX_SHELL_MODEL: "gateway-model" };
const GATEWAY = modelGateway(SETTINGS);
const realFetch = globalThis.fetch;
const upstreamCalls: { url: string; init: RequestInit; body: ChatBody }[] = [];
let upstream: Upstream;
let adapter: Awaited<ReturnType<typeof startGatewayAdapter>>;

const chunk = (delta: object, finish_reason: string | null = null, extra: object = {}) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
const DONE = "data: [DONE]\n\n";
const USAGE = { usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } };
const tool = (index: number, args: string, id?: string, name?: string) =>
  chunk({ tool_calls: [{ index, ...(id ? { id } : {}), function: { arguments: args, ...(name ? { name } : {}) } }] });
const SSE_HEADERS = { headers: { "content-type": "text/event-stream" } };
const sse = (...parts: string[]) => new Response(parts.join(""), SSE_HEADERS);

function hangingSse(signal: AbortSignal | null | undefined, ...parts: string[]): Response {
  return new Response(new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
      signal?.addEventListener("abort", () => controller.error(signal.reason), { once: true });
    },
  }), SSE_HEADERS);
}

const roomTools = [
  { type: "function", name: "exec_command", parameters: { type: "object" } },
  { type: "namespace", name: "mcp__anify", tools: [
    { type: "function", name: "look", description: "Look", parameters: { type: "object" } },
    { type: "function", name: "roll", parameters: { type: "object" } },
  ] },
];
const userMessage = (text: string) => ({ type: "message", role: "user", content: [{ type: "input_text", text }] });

function post(body: object, init: RequestInit = {}) {
  return realFetch(`${adapter.provider.modelProviderBaseUrl}/responses`, {
    method: "POST",
    headers: { authorization: `Bearer ${adapter.provider.modelProviderApiKey}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    ...init,
  });
}

async function events(response: Response): Promise<SseEvent[]> {
  return (await response.text()).split("\n").filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)) as SseEvent);
}

beforeEach(async () => {
  upstreamCalls.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as ChatBody;
    upstreamCalls.push({ url, init, body });
    return upstream(body, init);
  });
  adapter = await startGatewayAdapter({ gateway: GATEWAY, runTimeoutMs: 20_000 });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await adapter.close();
});

describe("Gateway adapter boundary", () => {
  it("listens on loopback and accepts only the authenticated Responses POST", async () => {
    upstream = () => sse(chunk({ content: "好" }, "stop"), DONE);
    const base = adapter.provider.modelProviderBaseUrl;
    const auth = { authorization: `Bearer ${adapter.provider.modelProviderApiKey}` };
    expect(base).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/u);
    expect((await post({}, { headers: { "content-type": "application/json" } })).status).toBe(401);
    expect((await post({}, { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    expect((await realFetch(`${base}/responses`, { headers: auth })).status).toBe(404);
    expect((await realFetch(`${base}/responses/compact`, { method: "POST", headers: auth })).status).toBe(404);
    expect((await realFetch(`${base}/chat/completions`, { method: "POST", headers: auth })).status).toBe(404);

    const { port } = new URL(base);
    const upgrade = await new Promise<string>((resolve, reject) => {
      const socket = connect(Number(port), "127.0.0.1", () => socket.write(
        `GET /responses HTTP/1.1\r\nHost: localhost\r\nAuthorization: ${auth.authorization}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGVzdA==\r\n\r\n`));
      socket.once("data", (data) => { resolve(data.toString()); socket.destroy(); });
      socket.once("error", reject);
    });
    expect(upgrade).toMatch(/^HTTP\/1\.1 404/u);
    expect(upstreamCalls).toEqual([]);
  });

  it("limits request size and concurrency without contacting the upstream again", async () => {
    await adapter.close();
    adapter = await startGatewayAdapter({ gateway: GATEWAY, runTimeoutMs: 20_000, bodyLimit: 1024, maxConcurrency: 1 });
    upstream = (_body, init) => hangingSse(init.signal, chunk({ content: "等" }));
    expect((await post({ input: [userMessage("长".repeat(1024))] })).status).toBe(413);
    const controller = new AbortController();
    const first = await post({ input: [] }, { signal: controller.signal });
    expect(first.status).toBe(200);
    expect((await post({ input: [] })).status).toBe(429);
    expect(upstreamCalls).toHaveLength(1);

    controller.abort();
    await vi.waitFor(() => expect(upstreamCalls[0]?.init.signal?.aborted).toBe(true));
    upstream = () => sse(chunk({ content: "好" }, "stop"), DONE);
    await vi.waitFor(async () => expect((await post({ input: [] })).status).toBe(200));
  });

  it.each([[401, 401], [429, 429], [500, 500], [503, 503]])(
    "reports upstream status %i once and hides the upstream body", async (status, expected) => {
      upstream = () => new Response("provider detail", { status });
      const response = await post({ input: [userMessage("你好")] });
      expect(response.status).toBe(expected);
      expect(await response.text()).not.toContain("provider detail");
      expect(upstreamCalls).toHaveLength(1);
    },
  );

  it("refuses redirects and reports connection failures once", async () => {
    upstream = () => { throw new TypeError("redirect mode is set to error: secret-host"); };
    const response = await post({ input: [] });
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("secret-host");
    expect(upstreamCalls).toHaveLength(1);
    expect(upstreamCalls[0]?.init.redirect).toBe("error");
  });

  it("stops a stalled upstream before and after the first byte", async () => {
    await adapter.close();
    adapter = await startGatewayAdapter({ gateway: GATEWAY, runTimeoutMs: 20_000, idleTimeoutMs: 50 });
    upstream = (_body, init) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    });
    expect((await post({ input: [] })).status).toBe(504);
    upstream = (_body, init) => hangingSse(init.signal, chunk({ content: "半" }));
    expect((await events(await post({ input: [] }))).at(-1)).toMatchObject({
      type: "response.failed", response: { error: { message: "504 upstream unavailable: model timeout" } },
    });
  });

  it("enforces the total run limit even while the upstream keeps sending", async () => {
    await adapter.close();
    adapter = await startGatewayAdapter({ gateway: GATEWAY, runTimeoutMs: 150 });
    upstream = (_body, init) => new Response(new ReadableStream({
      start(controller) {
        const timer = setInterval(() => controller.enqueue(new TextEncoder().encode(chunk({ content: "续" }))), 10);
        init.signal?.addEventListener("abort", () => { clearInterval(timer); controller.error(init.signal?.reason); });
      },
    }), SSE_HEADERS);
    expect((await events(await post({ input: [] }))).at(-1)?.type).toBe("response.failed");
  });
});

describe("Gateway adapter translation", () => {
  it("sends only the fixed model, readable history and flattened tools, without credentials", async () => {
    upstream = () => sse(chunk({ content: "好" }, "stop"), DONE);
    await post({
      model: "attacker-model", instructions: "BASE", tools: roomTools, tool_choice: "auto", parallel_tool_calls: false,
      reasoning: { effort: "high", summary: "auto" }, prompt_cache_key: "thread-id", client_metadata: { installation: "id" },
      input: [
        { type: "message", role: "developer", content: [{ type: "input_text", text: "DEV" }] },
        userMessage("查看房间"),
        { type: "reasoning", summary: [], encrypted_content: null },
        { type: "message", role: "assistant", content: [{ type: "output_text", text: "我看看。" }] },
        { type: "function_call", call_id: "c1", namespace: "mcp__anify", name: "look", arguments: "{}" },
        { type: "function_call", call_id: "c2", name: "exec_command", arguments: "{\"cmd\":\"ls\"}" },
        { type: "function_call_output", call_id: "c1", output: "月光大厅" },
        { type: "function_call_output", call_id: "c2", output: [{ type: "input_text", text: "a" }, { type: "input_image" }] },
      ],
    }).then(events);
    const call = upstreamCalls[0]!;
    expect(call.url).toBe("https://gateway.example/api/v1/chat/completions");
    expect(call.init.headers).not.toHaveProperty("authorization");
    expect(call.body).toEqual({
      model: "gateway-model", stream: true, stream_options: { include_usage: true },
      tool_choice: "auto", parallel_tool_calls: false, reasoning_effort: "high",
      messages: [
        { role: "system", content: "BASE" },
        { role: "system", content: "DEV" },
        { role: "user", content: "查看房间" },
        { role: "assistant", content: "我看看。", tool_calls: [
          { id: "c1", type: "function", function: { name: "mcp__anify__look", arguments: "{}" } },
          { id: "c2", type: "function", function: { name: "exec_command", arguments: "{\"cmd\":\"ls\"}" } },
        ] },
        { role: "tool", tool_call_id: "c1", content: "月光大厅" },
        { role: "tool", tool_call_id: "c2", content: "a\n[input_image omitted: text-only model]" },
      ],
      tools: [
        { type: "function", function: { name: "exec_command", parameters: { type: "object" } } },
        { type: "function", function: { name: "mcp__anify__look", description: "Look", parameters: { type: "object" } } },
        { type: "function", function: { name: "mcp__anify__roll", parameters: { type: "object" } } },
      ],
    });
  });

  it("joins interleaved, byte-split and long Chinese arguments by index and keeps call ids", async () => {
    const reason = "穿过月光".repeat(20_000);
    const look = JSON.stringify({ reason });
    const bytes = new TextEncoder().encode([
      chunk({ role: "assistant", content: "" }), chunk({ reasoning_content: "private" }), chunk({ content: "我先" }), chunk({ content: "查看。" }),
      tool(0, "", "call-a", "mcp__anify__look"), tool(1, "{\"side", "call-b", "mcp__anify__roll"),
      tool(0, look.slice(0, 30_001)), tool(1, "s\":20}"), tool(0, look.slice(30_001)),
      chunk({}, "tool_calls", USAGE), DONE,
    ].join(""));
    upstream = () => new Response(new ReadableStream({
      start(controller) {
        for (let at = 0; at < bytes.length; at += 997) controller.enqueue(bytes.slice(at, at + 997));
        controller.close();
      },
    }), SSE_HEADERS);
    const received = await events(await post({ input: [], tools: roomTools }));
    expect(received.filter((event) => event.type === "response.output_text.delta").map((event) => event.delta)).toEqual(["我先", "查看。"]);
    expect(received.filter((event) => event.type === "response.output_item.done").map((event) => event.item)).toEqual([
      expect.objectContaining({ type: "reasoning", summary: [] }),
      expect.objectContaining({ type: "message", phase: "commentary", content: [{ type: "output_text", text: "我先查看。" }] }),
      expect.objectContaining({ type: "function_call", call_id: "call-a", namespace: "mcp__anify", name: "look", arguments: look }),
      expect.objectContaining({ type: "function_call", call_id: "call-b", namespace: "mcp__anify", name: "roll", arguments: "{\"sides\":20}" }),
    ]);
    expect(received.at(-1)).toMatchObject({ type: "response.completed", response: { usage: { input_tokens: 10, output_tokens: 4, total_tokens: 14 } } });
    expect(JSON.stringify(received)).not.toContain("private");
  });

  const pendingCall = tool(0, "{}", "call-a", "mcp__anify__look");
  it.each([
    ["an ended stream", [pendingCall], "model stream ended early: finish_reason=none, done=false"],
    ["[DONE] without a finish reason", [pendingCall, DONE], "model stream ended early: finish_reason=none, done=true"],
    ["an empty finish reason", [pendingCall, chunk({}, ""), DONE], "model stream ended early: finish_reason=\"\", done=true"],
    ["a malformed chunk", [pendingCall, "data: {oops\n\n"], "model stream was malformed: length=5"],
    ["an in-band error", [pendingCall, "data: {\"error\":{\"message\":\"secret\"}}\n\n"], "model reported an error: code=none, type=none, reason=none"],
    ["an in-band error with labels", [pendingCall, `data: ${JSON.stringify({
      error: { code: `rate limit/${"x".repeat(80)}`, type: "server error\n", reason: "stream_interrupted", message: "secret" },
    })}\n\n`], `model reported an error: code="ratelimit${"x".repeat(55)}", type="servererror", reason="stream_interrupted"`],
    ["a call without a name", [tool(0, "{}", "call-a"), chunk({}, "tool_calls"), DONE], "model returned an incomplete tool call: missing=name"],
    ["a call without an id", [tool(0, "{}", undefined, "mcp__anify__look"), chunk({}, "tool_calls"), DONE], "model returned an incomplete tool call: missing=id"],
  ])("fails on %s without releasing any tool call", async (_name, parts, detail) => {
    upstream = () => sse(...parts);
    const received = await events(await post({ input: [], tools: roomTools }));
    expect(received.map((event) => event.type)).toEqual(["response.created", "response.failed"]);
    expect(received[1]?.response?.error).toEqual({ code: "upstream_error", message: `502 upstream unavailable: ${detail}` });
  });

  it.each([["length", "max_output_tokens"], ["content_filter", "content_filter"]])(
    "reports %s truncation as incomplete without releasing tool calls", async (finish, reason) => {
      upstream = () => sse(pendingCall, chunk({}, finish), DONE);
      const received = await events(await post({ input: [], tools: roomTools }));
      expect(received.map((event) => event.type)).toEqual(["response.created", "response.incomplete"]);
      expect(received[1]?.response?.incomplete_details).toEqual({ reason });
    },
  );

  it.each([["application/json"], ["text/html"]])("refuses a %s reply instead of an event stream", async (type) => {
    upstream = () => new Response("secret", { headers: { "content-type": type } });
    const response = await post({ input: [] });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: { message: "502 upstream unavailable: model response was not an event stream" } });
    expect(upstreamCalls).toHaveLength(1);
  });

  it("stops an oversized reply without completing it", async () => {
    await adapter.close();
    adapter = await startGatewayAdapter({ gateway: GATEWAY, runTimeoutMs: 20_000, responseLimit: 1024 });
    upstream = () => sse(chunk({ content: "长".repeat(1024) }, "stop"), DONE);
    expect((await events(await post({ input: [] }))).at(-1)).toMatchObject({
      type: "response.failed", response: { error: { message: "502 upstream unavailable: model response is too large" } },
    });
  });

  it.each([["compaction"], ["reasoning"], ["context_compaction"]])(
    "refuses encrypted %s history without calling the upstream", async (type) => {
      upstream = () => sse(chunk({ content: "好" }, "stop"), DONE);
      const response = await post({ input: [{ type, encrypted_content: "opaque" }, userMessage("继续")] });
      expect(response.status).toBe(400);
      expect(await response.text()).toContain(`${type} history that only its previous model provider can read`);
      expect(upstreamCalls).toEqual([]);
    },
  );
});

/** As long as the longest campaign that a world may publish. */
const LONG_RESULT = `look-结果${"雾".repeat(20_000)}`;

async function startMcp() {
  const mcpCalls: { name: string; arguments: unknown }[] = [];
  const mcp = createServer(async (request, response) => {
    let raw = "";
    for await (const part of request) raw += part.toString();
    if (request.method !== "POST") { response.writeHead(405).end(); return; }
    const message = JSON.parse(raw) as { id?: number; method: string; params: { protocolVersion: string; name: string; arguments: unknown } };
    if (message.id === undefined) { response.writeHead(202).end(); return; }
    const schema = { type: "object", properties: { reason: { type: "string" } } };
    let result: object = {};
    if (message.method === "initialize") result = { protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "synthetic", version: "1" } };
    if (message.method === "tools/list") result = { tools: [{ name: "look", inputSchema: schema }, { name: "roll", inputSchema: schema }] };
    if (message.method === "tools/call") {
      mcpCalls.push({ name: message.params.name, arguments: message.params.arguments });
      result = { content: [{ type: "text", text: message.params.name === "look" ? LONG_RESULT : `${message.params.name}-结果` }] };
    }
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
  });
  await new Promise<void>((resolve) => mcp.listen(0, "127.0.0.1", resolve));
  const address = mcp.address();
  if (!address || typeof address === "string") throw new Error("Missing MCP port.");
  return { mcp, mcpCalls, mcpUrl: `http://127.0.0.1:${address.port}/mcp` };
}

it("runs native Codex through multi-round MCP calls exactly once, resumes, fails without retry and cancels", async () => {
  const home = await createCodexHome("anify-gateway-");
  const { mcp, mcpCalls, mcpUrl } = await startMcp();
  const config = serverConfigFromEnv({
    ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal", ANIFY_CODEX_HOME: home,
    ANIFY_ENGINE_MCP_URL: mcpUrl, ANIFY_CODEX_SHELL_REASONING: "high",
    ...SETTINGS,
  });
  Object.assign(config, adapter.provider);
  const env = codexEnvFromConfig(config, { PATH: process.env.PATH, HOME: home, CODEX_API_KEY: "old-provider-key" });
  expect(env.CODEX_API_KEY).toBe(adapter.provider.modelProviderApiKey);
  const client = new CodexAppServer({ env, config: codexConfigForRun(config, {
    anifyAuth: { uid: "u", firebaseIdToken: "synthetic" }, runId: "run-1", debug: false, thread: { id: "gm:tools", kind: "gm", characters: [] },
  }), skillInputs: [] });
  const options: ThreadOptions = { model: config.modelGateway!.model, modelReasoningEffort: "high", approvalPolicy: "never", webSearchMode: "disabled", workingDirectory: home };
  const run = async (threadId: string | null, input: string, signal = AbortSignal.timeout(20_000), onEvent?: (event: ThreadEvent) => void) => {
    const seen: ThreadEvent[] = [];
    const thread = threadId ? client.resumeThread(threadId, options) : client.startThread(options);
    for await (const event of (await thread.runStreamed(input, { signal })).events) { seen.push(event); onEvent?.(event); }
    return seen;
  };

  try {
    const replies = [
      sse(chunk({ reasoning_content: "想" }), chunk({ content: "先看看。" }), tool(0, "{\"reason\":\"环", "c1", "mcp__anify__look"), tool(0, "顾\"}"), chunk({}, "tool_calls", USAGE), DONE),
      sse(tool(0, "{\"reason\":\"潜行\"}", "c2", "mcp__anify__roll"), tool(1, "{\"reason\":\"聆听\"}", "c3", "mcp__anify__roll"), chunk({}, "tool_calls", USAGE), DONE),
      sse(chunk({ content: "月光" }), chunk({ content: "落下。" }), chunk({}, "stop", USAGE), DONE),
    ];
    upstream = () => replies.shift()!;
    const first = await run(null, "开始");
    const threadId = (first[0] as { thread_id: string }).thread_id;
    const [look, ...rolls] = mcpCalls;
    expect(look).toEqual({ name: "look", arguments: { reason: "环顾" } });
    // Codex sends the calls of one reply in parallel, so they arrive in any order.
    expect(rolls).toHaveLength(2);
    expect(rolls).toEqual(expect.arrayContaining([{ name: "roll", arguments: { reason: "潜行" } }, { name: "roll", arguments: { reason: "聆听" } }]));
    expect(upstreamCalls).toHaveLength(3);
    expect(upstreamCalls[2]?.body.messages.filter((message) => message.role === "tool").map((message) => [message.tool_call_id, message.content?.includes("-结果")]))
      .toEqual([["c1", true], ["c2", true], ["c3", true]]);
    expect(upstreamCalls[2]?.body.messages.find((message) => message.tool_call_id === "c1")?.content?.includes(LONG_RESULT), "a long result arrives whole").toBe(true);
    expect(first).toContainEqual({ type: "item.completed", item: expect.objectContaining({ type: "agent_message", text: "先看看。", phase: "commentary" }) });
    expect(first).toContainEqual({ type: "item.updated", item: expect.objectContaining({ type: "agent_message", text: "月光" }) });
    expect(first.filter((event) => event.type === "item.completed" && event.item.type === "agent_message").at(-1)).toMatchObject({ item: { text: "月光落下。" } });
    expect(first.at(-1)).toMatchObject({ type: "turn.completed", usage: { input_tokens: 30, output_tokens: 12 } });

    upstream = () => sse(chunk({ content: "继续。" }, "stop"), DONE);
    expect((await run(threadId, "下一步")).at(-1)?.type).toBe("turn.completed");
    expect(JSON.stringify(upstreamCalls[3]?.body.messages)).toContain("月光落下。");

    upstreamCalls.length = 0;
    const corrected = [
      sse(tool(0, "{\"reason\":\"漏了前缀\"}", "c5", "look"), chunk({}, "tool_calls"), DONE),
      sse(tool(0, "{\"reason\":\"改正\"}", "c6", "mcp__anify__look"), chunk({}, "tool_calls"), DONE),
      sse(chunk({ content: "看清了。" }, "stop"), DONE),
    ];
    upstream = () => corrected.shift()!;
    expect((await run(threadId, "再看看")).at(-1)?.type).toBe("turn.completed");
    expect(upstreamCalls).toHaveLength(3);
    expect(upstreamCalls[1]?.body.messages.find((message) => message.tool_call_id === "c5")?.content).toBe("unsupported call: look");
    expect(mcpCalls.splice(3)).toEqual([{ name: "look", arguments: { reason: "改正" } }]);

    for (const [reply, message] of [
      [() => new Response("", { status: 503 }), "503"],
      [() => sse(chunk({ content: "半" }), tool(0, "{}", "c4", "mcp__anify__look")), "502 upstream unavailable"],
      [() => sse(chunk({ content: "半" }, "length"), DONE), "max_output_tokens"],
    ] as const) {
      upstreamCalls.length = 0;
      upstream = reply;
      const failed = await run(threadId, "失败");
      expect(failed.at(-1)).toMatchObject({ type: "turn.failed", error: { message: expect.stringContaining(message) } });
      expect(upstreamCalls).toHaveLength(1);
    }
    expect(mcpCalls).toHaveLength(3);

    upstreamCalls.length = 0;
    upstream = (_body, init) => hangingSse(init.signal, chunk({ content: "停" }));
    const controller = new AbortController();
    await expect(run(threadId, "取消", controller.signal, (event) => { if (event.type === "item.updated") controller.abort(); }))
      .rejects.toMatchObject({ name: "AbortError" });
    await vi.waitFor(() => expect(upstreamCalls[0]?.init.signal?.aborted).toBe(true));
    expect(upstreamCalls).toHaveLength(1);

    const late = new AbortController();
    let lateReply: Promise<Response> | undefined;
    upstream = () => {
      setTimeout(() => late.abort(), 100);
      return lateReply = new Promise((resolve) => setTimeout(() => resolve(sse(tool(0, "{}", "late", "mcp__anify__look"), chunk({}, "tool_calls"), DONE)), 600));
    };
    await expect(run(threadId, "取消", late.signal)).rejects.toMatchObject({ name: "AbortError" });
    await lateReply;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(mcpCalls).toHaveLength(3);

    // A cancelled run ends Codex in good order, so its thread can still be stored and resumed.
    const pids = (...args: string[]) => spawnSync("pgrep", args, { encoding: "utf8" }).stdout.split("\n").filter(Boolean).map(Number);
    expect(pids("-P", String(process.pid), "-f", "app-server")).toEqual([]);
    const exported = await new SessionSnapshotService(home, config.snapshotMaxBytes).exportSession(threadId);
    exported.stream.destroy();
    await exported.cleanup();
    upstream = () => sse(chunk({ content: "还在。" }, "stop"), DONE);
    expect((await run(threadId, "取消之后")).at(-1)?.type).toBe("turn.completed");

    upstream = (_body, init) => hangingSse(init.signal, chunk({ content: "停" }));
    await expect(run(threadId, "被停掉", undefined, (event) => {
      if (event.type === "item.updated") for (const pid of pids("-P", String(process.pid), "-f", "app-server")) process.kill(pid, "SIGKILL");
    })).rejects.toThrow("Codex app-server exited before turn completion (code null, signal SIGKILL).");

    upstreamCalls.length = 0;
    upstream = () => sse(chunk({ content: "很长。" }, "stop", { usage: { prompt_tokens: 400_000, completion_tokens: 1, total_tokens: 400_001 } }), DONE);
    await run(threadId, "写长一点");
    upstream = (body) => sse(chunk({ content: body.tools ? "接着走。" : "摘要：在月光大厅。" }, "stop"), DONE);
    expect((await run(threadId, "再继续")).at(-1)?.type).toBe("turn.completed");
    expect(upstreamCalls.map((entry) => Boolean(entry.body.tools))).toEqual([true, false, true]);
    expect(JSON.stringify(upstreamCalls[2]?.body.messages)).toContain("摘要：在月光大厅。");
  } finally {
    mcp.closeAllConnections();
    await new Promise<void>((resolve) => mcp.close(() => resolve()));
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}, 50_000);

it("starts and resumes a character and the GM on the gateway and rejects foreign snapshots", async () => {
  const home = await createCodexHome("anify-gateway-only-");
  const { mcp, mcpUrl } = await startMcp();
  vi.stubEnv("HOME", home);
  const config = serverConfigFromEnv({
    ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal", ANIFY_CODEX_HOME: home,
    ANIFY_ENGINE_MCP_URL: mcpUrl, ...SETTINGS,
  });
  for (const { filePath, content } of hostPrompts.filter(({ id }) => ["gm-adventure", "character.chat"].includes(id))) {
    await mkdir(join(home, ".agents", dirname(filePath!)), { recursive: true });
    await writeFile(join(home, ".agents", filePath!), content);
  }
  const runner = new CodexRunner({
    config: { ...config, gatewayAdapter: adapter.provider },
    loadPrompts: async (characters) => ({ root: home, bundle: { hash: "0".repeat(64), documents: hostPrompts }, personas: { lynn: "I am Lynn." }, adult: characters.length > 0 }),
  });
  const pathFor = async (id: string) => {
    for await (const path of glob(`sessions/**/*${id}.jsonl`, { cwd: home })) return path;
    throw new Error("Missing rollout.");
  };
  const pointerFor = async (codexThreadId: string) => {
    const relativeRolloutPath = await pathFor(codexThreadId);
    const bytes = await readFile(join(home, relativeRolloutPath));
    return { relativeRolloutPath, codexThreadId, objectKey: "test", sourceRunId: "test", formatVersion: 1 as const,
      byteLength: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  };
  const run = async (key: string, codexThreadId: string | null, pointer?: Awaited<ReturnType<typeof pointerFor>> | null, nsfwEnabled = false, companions: string[] = []) => {
    const sessionSnapshot = pointer === undefined && codexThreadId ? await pointerFor(codexThreadId) : pointer ?? null;
    const gm = key === "gm";
    const seen: ThreadEvent[] = [];
    for await (const event of runner.run({
      uid: "u", anifyAuth: { uid: "u", firebaseIdToken: "synthetic" }, runId: "run-1", codexThreadId, input: "继续", nsfwEnabled, debug: false, ownModel: false, runTimeoutMs: 20_000,
      thread: { uid: "u", id: gm ? "gm:synthetic" : `character:${key}`, kind: gm ? "gm" : "character", characters: gm ? companions : [key], codexThreadId, sessionSnapshot, createdAt: "", updatedAt: "" },
    })) seen.push(event);
    if (seen.at(-1)?.type === "turn.failed") throw new Error("Provider turn failed");
    expect(seen.at(-1)?.type).toBe("turn.completed");
    return (seen[0] as { thread_id: string }).thread_id;
  };
  try {
    upstream = () => sse(chunk({ content: "新站回复" }, "stop"), DONE);
    const snapshots = new SessionSnapshotService(home, 16 * 1024 * 1024);
    for (const key of ["lynn", "gm"]) {
      const id = await run(key, null);
      const file = join(home, await pathFor(id));
      const original = await readFile(file, "utf8");
      const archived = await snapshots.exportSession(id);
      await rm(file);
      await snapshots.restoreSession(archived.stream, archived.descriptor);
      expect(await run(key, id)).toBe(id);
      const saved = await readFile(file, "utf8");
      expect(saved.startsWith(original)).toBe(true);
      const pointer = await pointerFor(id);
      const reject = { code: "RUN_EXECUTION_FAILED" };
      for (const invalid of [null, { ...pointer, sha256: "0".repeat(64) }, { ...pointer, codexThreadId: "wrong" }]) {
        await expect(run(key, id, invalid)).rejects.toMatchObject(reject);
      }
      for (const bad of [saved.replace('"oiy"', '"OpenAI"'), saved.replace('"model_provider"', '"missing"'),
        saved.replace('"gateway-model"', '"other"'), saved + "broken"]) {
        expect(bad).not.toBe(saved);
        await writeFile(file, bad);
        await expect(run(key, id)).rejects.toMatchObject(reject);
        expect(await readFile(file, "utf8")).toBe(bad);
      }
      await rm(file);
      await expect(run(key, id, pointer)).rejects.toMatchObject(reject);
    }
    expect(upstreamCalls).toHaveLength(4);
    for (const call of upstreamCalls) {
      expect(call.url).toBe("https://gateway.example/api/v1/chat/completions");
      expect(call.body).toMatchObject({ model: "gateway-model", stream: true });
    }
    // The private text of earlier turns stays away while nobody takes part who is open for R18, and counts again with them.
    const adult = hostPrompts.find(({ id }) => id === "host.adult")!.content;
    let id: string | null = null;
    for (const [companions, copies] of [[["lynn"], 1], [[], 0], [["lynn"], 2]] as [string[], number][]) {
      id = await run("gm", id, undefined, true, companions);
      const { url, body } = upstreamCalls.at(-1)!;
      expect(url).toBe("https://gateway.example/api/v1/chat/completions");
      expect(JSON.stringify(body).split(adult)).toHaveLength(copies + 1);
    }
    upstreamCalls.length = 4;
    upstream = () => new Response(null, { status: 503 });
    await expect(run("lynn", null)).rejects.toThrow("Provider turn failed");
    expect(upstreamCalls).toHaveLength(5);
  } finally {
    mcp.closeAllConnections();
    await new Promise<void>((resolve) => mcp.close(() => resolve()));
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}, 50_000);
