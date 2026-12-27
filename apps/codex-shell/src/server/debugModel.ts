import { setTimeout as sleep } from "node:timers/promises";
import type { InternalRunRequest } from "../shared/types.js";
import { debugReply, type DebugReply } from "./debugScript.js";
import { startGatewayAdapter } from "./gatewayAdapter.js";

type ChatRequest = { messages: { role: string; content: string | null; tool_call_id?: string }[]; tools?: object[] };

const PIECES = 6;
const PIECE_DELAY_MS = 120;

/**
 * The model of one debug run: the adapter of real runs with fixed replies behind it instead of the gateway.
 * It uses the configured model name, because Codex resumes a thread only with the model that wrote it.
 */
export async function startDebugModel(
  { runId, input, pluginContext, runTimeoutMs }: Pick<InternalRunRequest, "runId" | "input" | "pluginContext" | "runTimeoutMs">,
  model = "anify-debug",
) {
  const upstream: typeof fetch = async (_url, init) => {
    const { messages, tools } = JSON.parse(String(init?.body)) as ChatRequest;
    // Codex asks for a summary of a long conversation without offering tools.
    if (!tools) return stream({ text: "Debug summary." });
    // Tool results carry the id of their call, which tells this run from the earlier ones of the thread.
    const results = messages.filter(({ role, tool_call_id }) => role === "tool" && tool_call_id?.startsWith(`${runId}:`));
    let reply: DebugReply;
    try {
      reply = debugReply({ runId, input, plugins: pluginContext.plugins }, results.map(({ content }) => content ?? ""));
    } catch (error) {
      console.error(JSON.stringify({ code: "DEBUG_REPLY_FAILED", runId, message: error instanceof Error ? error.message : String(error) }));
      return new Response(null, { status: 500 });
    }
    if (reply.fail) return new Response(null, { status: 503 });
    if (reply.waitMs) await sleep(reply.waitMs, undefined, { signal: init?.signal ?? undefined });
    return stream(reply, `${runId}:${results.length + 1}`);
  };
  const { provider, close } = await startGatewayAdapter({ gateway: { endpoint: "https://debug.invalid", model }, upstream, runTimeoutMs });
  return { provider, model, close };
}

/** Sends the text in several pieces, so that the page shows it growing as with a real model. */
function stream({ text = "", call }: DebugReply, callId?: string): Response {
  const encoder = new TextEncoder();
  const characters = [...text];
  const size = Math.ceil(characters.length / PIECES);
  return new Response(new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (delta: object, finish_reason: string | null = null) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}\n\n`));
      for (let start = 0; start < characters.length; start += size) {
        send({ content: characters.slice(start, start + size).join("") });
        await sleep(PIECE_DELAY_MS);
      }
      if (call) send({ tool_calls: [{ index: 0, id: callId, function: { name: `mcp__anify__${call.name}`, arguments: JSON.stringify(call.arguments) } }] });
      send({}, call ? "tool_calls" : "stop");
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  }), { headers: { "content-type": "text/event-stream" } });
}
