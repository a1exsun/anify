const FINISH = { stop: "stop", length: "length", "tool-calls": "tool_calls" } as const;

const MAX_CALLS = 32;

type ToolCall = { name: string; arguments: string };
type ModelAnswer = { failed: true } | { text: string; calls: ToolCall[]; finish: keyof typeof FINISH };

/** What a page of the player sends as the reply of their model, or null when it has any other form. */
export function readModelAnswer(value: unknown): ModelAnswer | null {
  if (hasOnly(value, ["failed"])) return value.failed === true ? { failed: true } : null;
  if (!hasOnly(value, ["text", "calls", "finish"])) return null;
  const { text, calls, finish } = value;
  return typeof text === "string" && Array.isArray(calls) && calls.length <= MAX_CALLS && calls.every(isToolCall) && typeof finish === "string" && Object.hasOwn(FINISH, finish)
    ? { text, calls, finish: finish as keyof typeof FINISH }
    : null;
}

/**
 * The same reply as the Chat Completions stream that the adapter in the container reads. A call that a model has written
 * badly becomes a valid one, because it stays in the conversation and the next provider would refuse all of it. Codex
 * or Engine still tells the model what was wrong. The page knows the IDs too, as they follow from the question.
 */
export function answerStream(answer: ModelAnswer, { callId, body }: { callId: string; body: string }): string {
  if ("failed" in answer) return chunk({ error: { code: "own_model_failed" } });
  const { text, calls, finish } = answer;
  const delta = {
    content: text,
    tool_calls: calls.map(({ name, arguments: args }, index) => ({
      index, id: `${callId}_${index}`,
      function: { name: name.replace(/[^\w-]/gu, "_").slice(0, 64) || "_", arguments: isObject(args) ? args : "{}" },
    })),
  };
  // Codex shortens a long conversation only when it is told its size. shortcut: three bytes for one token, until the page sends the real count.
  const [prompt_tokens, completion_tokens] = [tokens(body), tokens(JSON.stringify(delta))];
  return chunk({ choices: [{ delta, finish_reason: FINISH[finish] }] })
    + chunk({ choices: [], usage: { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens } })
    + "data: [DONE]\n\n";
}

const chunk = (data: object) => `data: ${JSON.stringify(data)}\n\n`;
const tokens = (text: string) => Math.ceil(new TextEncoder().encode(text).byteLength / 3);

function isToolCall(value: unknown): value is ToolCall {
  return hasOnly(value, ["name", "arguments"]) && typeof value.name === "string" && typeof value.arguments === "string";
}

function isObject(json: string): boolean {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === "object" && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
}

function hasOnly(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
