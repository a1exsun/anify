import { createReadStream } from "node:fs";

const NEWLINE = 0x0a;

/** What Codex 0.144.6 writes for the conversation itself. Anything else stays, as its use is not known here. */
const HISTORY_RECORDS = new Set([
  "compacted",
  "turn_context",
  "world_state",
  ...[
    "message", "reasoning", "function_call", "function_call_output", "custom_tool_call", "custom_tool_call_output",
    "tool_search_call", "tool_search_output", "web_search_call",
  ].map((type) => `response_item/${type}`),
  ...[
    "task_started", "task_complete", "turn_aborted", "context_compacted", "token_count",
    "user_message", "agent_message", "agent_reasoning", "agent_reasoning_raw_content",
  ].map((type) => `event_msg/${type}`),
]);

export type TidyRollout = { firstLine: Buffer; lines(): AsyncGenerator<Buffer> };

/**
 * Leaves out what Codex does not read when it resumes the session. A compaction holds the whole history the model
 * still sees, so older records are out of use. The complete user turn before or around it stays, because Codex also
 * reads the settings of that turn. `mcp_tool_call_end` only repeats, uncut, a result the model gets from
 * `function_call_output`.
 */
export async function tidyRollout(path: string): Promise<TidyRollout> {
  const kinds: Array<"history" | "drop" | "keep"> = [];
  let firstLine: Buffer = Buffer.alloc(0);
  let turnStart = 0;
  let userTurnStart = 0;
  let firstUsed = 0;
  let rolledBack = false;
  for await (const line of readLines(path)) {
    const index = kinds.length;
    if (index === 0) firstLine = line;
    const record = parseRecord(line);
    if (!record) {
      // Codex skips a record that was cut off while it was written, but would append the next one to the same line.
      kinds.push(line.at(-1) === NEWLINE ? "keep" : "drop");
      continue;
    }
    const type = record.payload?.type;
    const name = record.type === "event_msg" || record.type === "response_item" ? `${record.type}/${type}` : record.type;
    kinds.push(name === "event_msg/mcp_tool_call_end" ? "drop" : HISTORY_RECORDS.has(name) ? "history" : "keep");
    if (name === "event_msg/task_started") turnStart = index;
    else if (name === "event_msg/user_message") userTurnStart = turnStart;
    else if (name === "event_msg/thread_rolled_back") rolledBack = true;
    // Without both fields Codex rebuilds the history from the older records.
    else if (name === "compacted" && Array.isArray(record.payload?.replacement_history) && typeof record.payload.window_number === "number") {
      firstUsed = userTurnStart;
    }
  }
  // A rollback may reach behind the last compaction.
  if (rolledBack) firstUsed = 0;

  return {
    firstLine,
    async *lines() {
      let index = 0;
      for await (const line of readLines(path)) {
        const kind = kinds[index];
        if (kind === "keep" || (kind === "history" && index >= firstUsed)) {
          yield line.at(-1) === NEWLINE ? line : Buffer.concat([line, Buffer.from("\n")]);
        }
        index += 1;
      }
    },
  };
}

function parseRecord(line: Buffer): { type: string; payload?: Record<string, unknown> } | null {
  try {
    const record = JSON.parse(line.toString("utf8"));
    return typeof record?.type === "string" ? record : { type: "" };
  } catch {
    return null;
  }
}

/** Lines with their newline. `node:readline` also splits at U+2028, which may stand inside a JSON string. */
async function* readLines(path: string): AsyncGenerator<Buffer> {
  let parts: Buffer[] = [];
  for await (const chunk of createReadStream(path) as AsyncIterable<Buffer>) {
    let start = 0;
    for (let end = chunk.indexOf(NEWLINE); end >= 0; end = chunk.indexOf(NEWLINE, start)) {
      yield Buffer.concat([...parts, chunk.subarray(start, end + 1)]);
      parts = [];
      start = end + 1;
    }
    if (start < chunk.byteLength) parts.push(chunk.subarray(start));
  }
  if (parts.length > 0) yield Buffer.concat(parts);
}
