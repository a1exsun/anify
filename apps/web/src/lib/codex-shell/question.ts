import type { LanguageModelV4FunctionTool } from '@ai-sdk/provider';

import type { CollectedReply } from '../../create/agent.ts';
import type { Message } from '../../create/model.ts';

/** What Shell wants to know from the model of the player: a part of a Chat Completions request. */
export interface ModelQuestion {
  messages: (
    | { role: 'system' | 'user'; content: string }
    | { role: 'assistant'; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] }
    | { role: 'tool'; tool_call_id: string; content: string }
  )[];
  /** Empty when Codex wants a summary of a long conversation. */
  tools: { function: { name: string; description?: string; parameters: LanguageModelV4FunctionTool['inputSchema'] } }[];
}

export type ModelAnswer =
  | { text: string; calls: { name: string; arguments: string }[]; finish: 'stop' | 'length' | 'tool-calls' }
  | { failed: true };

const text = (content: string) => [{ type: 'text' as const, text: content }];

function parse(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch {
    return {};
  }
}

/** Shell gives the calls of an answer these IDs. */
export const callIdOf = (question: string, at: number) => `${question}_${at}`;

/**
 * The question in the form that every service gets. `earlier` holds the replies of this run by the ID of their first call:
 * some services want back what came with a call, such as its signature, and Chat Completions has no place for it.
 */
export function requestOf({ messages, tools }: ModelQuestion, earlier: ReadonlyMap<string, CollectedReply>) {
  const [first, ...others] = messages;
  const called = new Map<string, { toolCallId: string; toolName: string }>();
  const rest = first?.role === 'system' ? others : messages;
  return {
    instructions: first?.role === 'system' ? first.content : '',
    messages: rest.flatMap((message): Message[] => {
      if (message.role === 'tool') {
        const { tool_call_id: id, content } = message;
        return [{ role: 'tool', content: [{ type: 'tool-result', ...called.get(id) ?? { toolCallId: id, toolName: '' }, output: { type: 'text', value: content } }] }];
      }
      // Some services take instructions only at the beginning.
      if (message.role !== 'assistant') return message.content ? [{ role: 'user', content: text(message.content) }] : [];
      const calls = message.tool_calls ?? [];
      const stored = earlier.get(calls[0]?.id ?? '');
      const known = stored?.calls.length === calls.length ? stored : undefined;
      calls.forEach(({ id, function: { name } }, at) => called.set(id, { toolCallId: known?.calls[at].toolCallId ?? id, toolName: name }));
      if (known) return [{ role: 'assistant', content: known.reply }];
      const content = [
        ...message.content ? text(message.content) : [],
        ...calls.map(({ id, function: { name, arguments: input } }) => ({ type: 'tool-call' as const, toolCallId: id, toolName: name, input: parse(input) })),
      ];
      return content.length > 0 ? [{ role: 'assistant', content }] : [];
    }),
    tools: tools.map(({ function: { name, description, parameters } }) => ({ type: 'function' as const, name, description, inputSchema: parameters })),
  };
}

export function answerOf({ reply, calls, finish }: CollectedReply): ModelAnswer {
  return {
    text: reply.map((part) => part.type === 'text' ? part.text : '').join(''),
    calls: calls.map(({ toolName, input }) => ({ name: toolName, arguments: input })),
    finish: finish === 'length' ? 'length' : calls.length > 0 ? 'tool-calls' : 'stop',
  };
}
