import type { JSONSchema7, LanguageModelV4StreamPart } from '@ai-sdk/provider';

import { failureOf, type FailureReason } from './failure.ts';
import type { Message, Model } from './model.ts';

export interface AgentTool {
  description: string;
  parameters: JSONSchema7;
  /** How many seconds it may take instead of the usual 40, or null when it ends by itself. */
  patience?: number | null;
  run: (input: any, signal?: AbortSignal) => Promise<{ text: string; pictures?: { mediaType: string; base64: string }[] }>;
}

export type AgentEvent =
  | { type: 'text'; text: string }
  /** The model wants its tools. Its answer is complete and paid for, so it is kept before they run. */
  | { type: 'reply'; messages: Message[] }
  | { type: 'tool'; id: string; name: string; input: unknown }
  | { type: 'result'; id: string; ok: boolean }
  /** A step is complete. The messages are plain JSON, and a later run goes on from them. */
  | { type: 'step'; messages: Message[] }
  | { type: 'end'; reason: 'done' | 'stopped' | 'limit' }
  | { type: 'failed'; reason: FailureReason };

type Reply = Extract<Message, { role: 'assistant' }>['content'];
type ToolCall = Extract<LanguageModelV4StreamPart, { type: 'tool-call' }>;

/** A whole answer of the model, as the next request shows it, and the calls in it as they were written. */
export interface CollectedReply { reply: Reply; calls: ToolCall[]; finish: string }

/** For one message of the player, also when it is continued later. */
const MAX_STEPS = 30;

/** Lets the model work with the tools until it has nothing left to do. A step that breaks off leaves no trace in the messages. */
export async function* runAgent({ model, instructions, messages, tools, signal }: {
  model: Model;
  instructions: string;
  messages: Message[];
  tools: Record<string, AgentTool>;
  signal?: AbortSignal;
}): AsyncGenerator<AgentEvent> {
  const offered = Object.entries(tools).map(([name, { description, parameters }]) => ({ type: 'function' as const, name, description, inputSchema: parameters }));
  const taken = messages.slice(messages.map(({ role }) => role).lastIndexOf('user') + 1).filter(({ role }) => role === 'assistant').length;
  try {
    for (let step = taken; step < MAX_STEPS; step += 1) {
      const { reply, calls } = yield* collectReply(await model({ instructions, messages, tools: offered, signal }));
      messages = [...messages, { role: 'assistant', content: reply }];
      if (calls.length > 0) {
        yield { type: 'reply', messages };
        // One after another, and only once the whole reply is here: they change the same draft.
        const results: Extract<Message, { role: 'tool' }>['content'] = [];
        for (const { toolCallId, toolName, input } of calls) {
          yield { type: 'tool', id: toolCallId, name: toolName, input: parse(input) };
          const output = await useTool(tools[toolName], parse(input), signal);
          signal?.throwIfAborted();
          results.push({ type: 'tool-result', toolCallId, toolName, output });
          yield { type: 'result', id: toolCallId, ok: output.type === 'content' };
        }
        messages = [...messages, { role: 'tool', content: results }];
      }
      yield { type: 'step', messages };
      if (calls.length === 0) return yield { type: 'end', reason: 'done' };
    }
    yield { type: 'end', reason: 'limit' };
  } catch (error) {
    if (signal?.aborted) yield { type: 'end', reason: 'stopped' };
    else yield { type: 'failed', reason: reasonOf(error) };
  }
}

class Broken extends Error {
  readonly reason: 'cut' | 'refused';
  constructor(reason: 'cut' | 'refused') { super(reason); this.reason = reason; }
}

export const reasonOf = (error: unknown): FailureReason => error instanceof Broken ? error.reason : failureOf(error);

/** Collects the reply for the messages, with what each service wants to see again in the next request. */
export async function* collectReply(stream: ReadableStream<LanguageModelV4StreamPart>): AsyncGenerator<Extract<AgentEvent, { type: 'text' }>, CollectedReply> {
  const reply: Reply = [];
  const calls: ToolCall[] = [];
  const open = new Map<string, Extract<Reply[number], { type: 'text' | 'reasoning' }>>();
  let finish = '';
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value: part } = await reader.read();
      if (done) break;
      switch (part.type) {
        case 'text-start':
        case 'reasoning-start': {
          const started = { type: part.type === 'text-start' ? 'text' as const : 'reasoning' as const, text: '', providerOptions: part.providerMetadata };
          open.set(part.type.slice(0, 4) + part.id, started);
          reply.push(started);
          break;
        }
        case 'text-delta':
        case 'reasoning-delta':
        case 'text-end':
        case 'reasoning-end': {
          const started = open.get(part.type.slice(0, 4) + part.id)!;
          if (part.providerMetadata) started.providerOptions = part.providerMetadata;
          if ('delta' in part) started.text += part.delta;
          if (part.type === 'text-delta') yield { type: 'text', text: part.delta };
          break;
        }
        case 'tool-call':
          calls.push(part);
          reply.push({ type: 'tool-call', toolCallId: part.toolCallId, toolName: part.toolName, input: parse(part.input) ?? {}, providerOptions: part.providerMetadata });
          break;
        case 'error':
          throw part.error;
        case 'finish':
          finish = part.finishReason.unified;
      }
    }
  } catch (error) {
    // The connection was there and is gone now.
    throw failureOf(error) === 'unreachable' ? new Broken('cut') : error;
  } finally {
    // Also ends the request when nobody reads on.
    await reader.cancel().catch(() => undefined);
  }
  if (finish === 'content-filter') throw new Broken('refused');
  const kept = reply.filter((part) => part.type !== 'text' || part.text);
  if (kept.length === 0 || !['stop', 'length', 'tool-calls', 'other'].includes(finish)) throw new Broken('cut');
  return { reply: kept, calls, finish };
}

function parse(input: string): unknown {
  try {
    return JSON.parse(input || '{}');
  } catch {
    return undefined;
  }
}

/** What goes wrong here is for the model, which can try again. */
async function useTool(tool: AgentTool | undefined, input: unknown, signal: AbortSignal | undefined) {
  try {
    if (!tool) throw new Error('There is no such tool.');
    if (input === undefined) throw new Error('The input is no complete JSON. Send a shorter one.');
    const { text, pictures = [] } = await tool.run(input, signal);
    return { type: 'content' as const, value: [
      { type: 'text' as const, text },
      ...pictures.map(({ mediaType, base64 }) => ({ type: 'file' as const, mediaType, data: { type: 'data' as const, data: base64 } })),
    ] };
  } catch (error) {
    return { type: 'error-text' as const, value: error instanceof Error ? error.message : String(error) };
  }
}
