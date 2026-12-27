import { randomBytes, randomUUID } from "node:crypto";
import Fastify from "fastify";
import { GATEWAY_PROVIDER, type ModelGateway } from "../shared/modelGateway.js";
import type { ModelProvider } from "./config.js";
import { constantTimeTokenMatches } from "./createServer.js";

type ContentPart = { type: string; text?: string };
type InputItem = {
  type: string;
  role?: string;
  content?: string | ContentPart[];
  call_id?: string;
  namespace?: string;
  name?: string;
  arguments?: string;
  output?: string | ContentPart[];
  encrypted_content?: string | null;
};
type ResponsesTool = { type: string; name: string; description?: string; parameters?: object; tools?: ResponsesTool[] };
type ResponsesRequest = {
  instructions?: string;
  input: InputItem[];
  tools?: ResponsesTool[];
  tool_choice?: unknown;
  parallel_tool_calls?: boolean;
  reasoning?: { effort?: string } | null;
};
type ChatToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type ChatMessage = { role: string; content: string | null; tool_calls?: ChatToolCall[]; tool_call_id?: string };
type ChatChunk = {
  error?: { code?: unknown; type?: unknown; reason?: unknown };
  choices?: {
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
      tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
    finish_reason?: string | null;
  }[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    prompt_tokens_details?: { cached_tokens?: number } | null;
    completion_tokens_details?: { reasoning_tokens?: number } | null;
  } | null;
};
type ToolIdentity = { name: string; namespace?: string };
type ResponseEvent = { type: string } & Record<string, unknown>;

const INCOMPLETE_REASONS: Record<string, string> = { length: "max_output_tokens", content_filter: "content_filter" };

type GatewayAdapterOptions = {
  gateway: Pick<ModelGateway, "endpoint" | "model">;
  /** Answers the model requests instead of the network. */
  upstream?: typeof fetch;
  runTimeoutMs: number;
  idleTimeoutMs?: number;
  bodyLimit?: number;
  responseLimit?: number;
  maxConcurrency?: number;
};

/** Serves Codex's Responses requests on loopback by calling the one configured Chat Completions model. */
export async function startGatewayAdapter(options: GatewayAdapterOptions) {
  const {
    gateway,
    upstream: callModel = fetch,
    runTimeoutMs,
    idleTimeoutMs = 120_000,
    bodyLimit = 8 * 1024 * 1024,
    responseLimit = 8 * 1024 * 1024,
    maxConcurrency = 2,
  } = options;
  const token = randomBytes(32).toString("hex");
  const app = Fastify({ bodyLimit, forceCloseConnections: true });
  let active = 0;

  app.addHook("onRequest", async (request, reply) => {
    if (!constantTimeTokenMatches(`Bearer ${token}`, request.headers.authorization)) {
      await reply.code(401).send({ error: { message: "Unauthorized." } });
    }
  });

  app.post<{ Body: ResponsesRequest }>("/responses", async (request, reply) => {
    if (active >= maxConcurrency) {
      return reply.code(429).send({ error: { message: "Model adapter concurrency limit reached." } });
    }
    active += 1;
    const controller = new AbortController();
    const expire = () => controller.abort(new Error("504 upstream unavailable: model timeout"));
    const deadline = setTimeout(expire, runTimeoutMs);
    const idle = setTimeout(expire, idleTimeoutMs);
    reply.raw.once("close", () => controller.abort());
    const send = (event: ResponseEvent) => reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    try {
      const { chat, tools } = chatRequest(request.body, gateway.model);
      const upstream = await callModel(gateway.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify(chat),
        redirect: "error",
        signal: controller.signal,
      });
      if (!upstream.ok || !upstream.body) {
        await upstream.body?.cancel();
        return await reply.code(upstream.status >= 400 ? upstream.status : 502)
          .send({ error: { message: `Model upstream returned ${upstream.status}.` } });
      }
      if (!upstream.headers.get("content-type")?.startsWith("text/event-stream")) {
        await upstream.body.cancel();
        throw new UpstreamError("model response was not an event stream");
      }
      reply.hijack();
      reply.raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      for await (const event of responseEvents(limitBytes(upstream.body, responseLimit), tools, () => idle.refresh())) send(event);
      reply.raw.end();
    } catch (error) {
      if (reply.raw.destroyed) return;
      if (error instanceof UnreadableHistoryError) return await reply.code(400).send({ error: { message: error.message } });
      const reason: unknown = controller.signal.aborted ? controller.signal.reason : error;
      const message = reason instanceof UpstreamError || controller.signal.aborted
        ? (reason as Error).message
        : "502 upstream unavailable: model connection failed";
      if (!reply.raw.headersSent) {
        return await reply.code(controller.signal.aborted ? 504 : 502).send({ error: { message } });
      }
      send({ type: "response.failed", response: { id: randomUUID(), error: { code: "upstream_error", message } } });
      reply.raw.end();
    } finally {
      clearTimeout(deadline);
      clearTimeout(idle);
      active -= 1;
    }
  });

  const modelProviderBaseUrl = await app.listen({ host: "127.0.0.1", port: 0 });
  const provider = {
    modelProvider: GATEWAY_PROVIDER,
    // Codex treats a provider named OpenAI as the real one and would use its remote compaction.
    modelProviderName: "Model gateway",
    modelProviderBaseUrl,
    modelProviderApiKey: token,
  } satisfies ModelProvider;
  return { provider, close: () => app.close() };
}

class UpstreamError extends Error {
  constructor(detail: string) {
    super(`502 upstream unavailable: ${detail}`);
  }
}

class UnreadableHistoryError extends Error {
  constructor(type: string) {
    super(`This conversation has ${type} history that only its previous model provider can read. Start a new conversation.`);
  }
}

function chatRequest(body: ResponsesRequest, model: string): { chat: object; tools: Map<string, ToolIdentity> } {
  const messages: ChatMessage[] = [];
  if (body.instructions) messages.push({ role: "system", content: body.instructions });
  const assistant = (): ChatMessage => {
    const last = messages.at(-1);
    if (last?.role === "assistant") return last;
    const message: ChatMessage = { role: "assistant", content: null };
    messages.push(message);
    return message;
  };
  for (const item of body.input) {
    if (item.type === "message") {
      const content = plainText(item.content);
      if (item.role === "assistant") {
        const message = assistant();
        message.content = (message.content ?? "") + content;
      } else {
        messages.push({ role: item.role === "developer" ? "system" : "user", content });
      }
    } else if (item.type === "function_call") {
      (assistant().tool_calls ??= []).push({
        id: item.call_id!,
        type: "function",
        function: { name: chatToolName(item.name!, item.namespace), arguments: item.arguments ?? "{}" },
      });
    } else if (item.type === "function_call_output") {
      messages.push({ role: "tool", tool_call_id: item.call_id!, content: plainText(item.output) });
    } else if (item.type !== "reasoning" || item.encrypted_content) {
      // This adapter records only empty reasoning items, which carry nothing to forward.
      throw new UnreadableHistoryError(item.type);
    }
  }

  const tools = new Map<string, ToolIdentity>();
  const chatTools: object[] = [];
  const addTool = ({ name, description, parameters }: ResponsesTool, namespace?: string) => {
    const chatName = chatToolName(name, namespace);
    tools.set(chatName, { name, ...(namespace ? { namespace } : {}) });
    chatTools.push({ type: "function", function: { name: chatName, description, parameters } });
  };
  for (const tool of body.tools ?? []) {
    if (tool.type === "function") addTool(tool);
    else if (tool.type === "namespace") for (const nested of tool.tools ?? []) addTool(nested, tool.name);
  }
  return {
    tools,
    chat: {
      model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      ...(chatTools.length
        ? { tools: chatTools, tool_choice: body.tool_choice, parallel_tool_calls: body.parallel_tool_calls }
        : {}),
      ...(body.reasoning?.effort ? { reasoning_effort: body.reasoning.effort } : {}),
    },
  };
}

function chatToolName(name: string, namespace?: string): string {
  return namespace ? `${namespace}__${name}` : name;
}

function plainText(content: string | ContentPart[] | undefined): string {
  if (typeof content === "string") return content;
  return (content ?? []).map((part) => part.text ?? `[${part.type} omitted: text-only model]`).join("\n");
}

async function* responseEvents(
  body: AsyncIterable<Uint8Array>,
  tools: Map<string, ToolIdentity>,
  onProgress: () => void,
): AsyncGenerator<ResponseEvent> {
  const response = { id: `resp_${randomUUID()}` };
  const reasoning = { type: "reasoning", id: `rs_${randomUUID()}`, summary: [] };
  const message = { type: "message", role: "assistant", id: `msg_${randomUUID()}`, content: [] as object[] };
  const calls: { id: string; name: string; arguments: string }[] = [];
  let thinking = false;
  let text = "";
  let finish: string | undefined;
  let done = false;
  let usage: ChatChunk["usage"];
  yield { type: "response.created", response };

  for await (const data of sseData(body)) {
    onProgress();
    if (data === "[DONE]") {
      done = true;
      break;
    }
    const chunk = parseChunk(data);
    if (chunk.error) {
      const { code, type, reason } = chunk.error;
      throw new UpstreamError(`model reported an error: code=${logLabel(code)}, type=${logLabel(type)}, reason=${logLabel(reason)}`);
    }
    usage = chunk.usage ?? usage;
    const choice = chunk.choices?.[0];
    finish = choice?.finish_reason ?? finish;
    const delta = choice?.delta;
    if (delta?.reasoning_content && !thinking && !text) {
      thinking = true;
      yield { type: "response.output_item.added", item: reasoning };
    }
    if (delta?.content) {
      if (!text) {
        if (thinking) yield { type: "response.output_item.done", item: reasoning };
        yield { type: "response.output_item.added", item: message };
      }
      text += delta.content;
      yield { type: "response.output_text.delta", item_id: message.id, content_index: 0, delta: delta.content };
    }
    for (const part of delta?.tool_calls ?? []) {
      const call = calls[part.index ?? 0] ??= { id: "", name: "", arguments: "" };
      call.id ||= part.id ?? "";
      call.name ||= part.function?.name ?? "";
      call.arguments += part.function?.arguments ?? "";
    }
  }

  const incomplete = finish && INCOMPLETE_REASONS[finish];
  if (incomplete) {
    yield { type: "response.incomplete", response: { ...response, incomplete_details: { reason: incomplete } } };
    return;
  }
  if (finish !== "stop" && finish !== "tool_calls") {
    throw new UpstreamError(`model stream ended early: finish_reason=${logLabel(finish)}, done=${done}`);
  }
  // Codex runs a tool as soon as it sees the call, so calls are released only after the stream is known complete.
  const toolItems = calls.filter(Boolean).map((call) => {
    const missing = (["name", "id"] as const).filter((key) => !call[key]);
    if (missing.length) throw new UpstreamError(`model returned an incomplete tool call: missing=${missing.join("+")}`);
    // Codex itself answers an unknown name with "unsupported call", so the model can correct it within the turn.
    const tool = tools.get(call.name) ?? { name: call.name };
    return { type: "function_call", id: `fc_${randomUUID()}`, call_id: call.id, ...tool, arguments: call.arguments || "{}" };
  });
  if (thinking && !text) yield { type: "response.output_item.done", item: reasoning };
  if (text) {
    yield { type: "response.output_item.done", item: {
      ...message,
      content: [{ type: "output_text", text }],
      ...(toolItems.length ? { phase: "commentary" } : {}),
    } };
  }
  for (const item of toolItems) yield { type: "response.output_item.done", item };
  yield { type: "response.completed", response: { ...response, usage: usage ? {
    input_tokens: usage.prompt_tokens,
    input_tokens_details: { cached_tokens: usage.prompt_tokens_details?.cached_tokens ?? 0 },
    output_tokens: usage.completion_tokens,
    output_tokens_details: { reasoning_tokens: usage.completion_tokens_details?.reasoning_tokens ?? 0 },
    total_tokens: usage.total_tokens,
  } : null } };
}

/** Upstream text reaches the logs only as a short label; the quotes tell an empty value from a missing one. */
function logLabel(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "none";
  return `"${String(value).replace(/[^\w.-]/gu, "").slice(0, 64)}"`;
}

function parseChunk(data: string): ChatChunk {
  try {
    return JSON.parse(data) as ChatChunk;
  } catch {
    throw new UpstreamError(`model stream was malformed: length=${data.length}`);
  }
}

async function* limitBytes(body: ReadableStream<Uint8Array>, limit: number): AsyncGenerator<Uint8Array> {
  let size = 0;
  for await (const bytes of body) {
    size += bytes.byteLength;
    if (size > limit) throw new UpstreamError("model response is too large");
    yield bytes;
  }
}

async function* sseData(body: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const bytes of body) {
    const lines = (buffer + decoder.decode(bytes, { stream: true })).split(/\r?\n/u);
    buffer = lines.pop()!;
    for (const line of lines) if (line.startsWith("data:")) yield line.slice(5).trim();
  }
}
