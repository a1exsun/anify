import type { JSONObject, LanguageModelV4, LanguageModelV4FunctionTool, LanguageModelV4Prompt, LanguageModelV4StreamPart } from '@ai-sdk/provider';

import type { Connection } from './connection.ts';
import { failureOf, type FailureReason } from './failure.ts';
import { FROM_A_PAGE, PROVIDERS, sendToService, type Endpoint } from './providers.ts';

export type Message = Exclude<LanguageModelV4Prompt[number], { role: 'system' }>;

interface ModelRequest {
  instructions: string;
  messages: Message[];
  tools: LanguageModelV4FunctionTool[];
  signal?: AbortSignal;
}

/** One request to the model of a connection. It is never sent again by itself, since each costs the player. */
export type Model = (request: ModelRequest) => Promise<ReadableStream<LanguageModelV4StreamPart>>;

const BLIND = '(The picture was left out, because this model can not look at pictures.)';

/** Chat Completions takes only text from a tool, so its pictures follow as a message of the user. */
function withoutPictures(messages: Message[], vision: boolean): Message[] {
  return messages.flatMap((message): Message[] => {
    if (message.role !== 'tool') return [message];
    const pictures: Extract<Message, { role: 'user' }>['content'] = [];
    const content = message.content.map((part) => {
      if (part.type !== 'tool-result' || part.output.type !== 'content') return part;
      const lines = part.output.value.flatMap((item) => {
        if (item.type === 'text') return [item.text];
        if (item.type !== 'file') return [];
        if (!vision) return [BLIND];
        pictures.push({ type: 'text', text: `The picture that ${part.toolName} (${part.toolCallId}) returned:` }, { ...item, data: item.data });
        return ['(The picture follows in the next message.)'];
      });
      return { ...part, output: { type: 'text' as const, value: lines.join('\n') } };
    });
    return [{ ...message, content }, ...pictures.length > 0 ? [{ role: 'user' as const, content: pictures }] : []];
  });
}

/** What a service adds to its replies, such as its encrypted thoughts, is of use to that service alone, and another one that speaks the same interface refuses it. So it is kept under the address. */
const signed = (baseUrl: string) => new TransformStream<LanguageModelV4StreamPart, LanguageModelV4StreamPart>({
  transform(part, controller) {
    controller.enqueue('providerMetadata' in part && part.providerMetadata ? { ...part, providerMetadata: { [baseUrl]: part.providerMetadata as JSONObject } } : part);
  },
});
const ownOnly = (messages: Message[], baseUrl: string) => messages.map((message) => message.role !== 'assistant' ? message
  : { ...message, content: message.content.map((part) => ({ ...part, providerOptions: part.providerOptions?.[baseUrl] as typeof part.providerOptions })) });

/** Each interface is a file of its own, so that a player loads only one. */
async function openInterface({ format, baseUrl: baseURL, key: apiKey }: Endpoint, model: string): Promise<LanguageModelV4> {
  if (format === 'messages') {
    const { createAnthropic } = await import('@ai-sdk/anthropic');
    return createAnthropic({ baseURL, apiKey, headers: FROM_A_PAGE, fetch: sendToService })(model);
  }
  if (format === 'responses') {
    const { createOpenAI } = await import('@ai-sdk/openai');
    return createOpenAI({ baseURL, apiKey, fetch: sendToService }).responses(model);
  }
  const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible');
  return createOpenAICompatible({ name: 'service', baseURL, apiKey: apiKey || undefined, fetch: sendToService })(model);
}

export async function connect(connection: Connection): Promise<Model> {
  const endpoint: Endpoint = connection.kind === 'key' ? { ...PROVIDERS[connection.provider], key: connection.key } : connection;
  const vision = connection.vision !== false;
  const model = await openInterface(endpoint, connection.model);
  // Each request repeats the conversation. Other services charge less for that by themselves, a Claude only when it is asked to, also behind OpenRouter.
  const cache = { type: 'ephemeral' };
  const routed = connection.kind === 'key' && connection.provider === 'openrouter' && /^~?anthropic\//u.test(connection.model);

  return async ({ instructions, messages: all, tools, signal }) => {
    const messages = ownOnly(all, endpoint.baseUrl);
    const { stream } = await model.doStream({
      prompt: [{ role: 'system', content: instructions }, ...vision && endpoint.format !== 'chat' ? messages : withoutPictures(messages, vision)],
      tools,
      abortSignal: signal,
      // The SDK would stop a Claude that it does not know yet after 4096, in the middle of the code of a room.
      maxOutputTokens: endpoint.format === 'messages' ? 16_000 : undefined,
      // The service keeps nothing of the conversation.
      providerOptions: { openai: { store: false }, anthropic: { cacheControl: cache }, ...routed && { service: { cache_control: cache } } },
    });
    return stream.pipeThrough(signed(endpoint.baseUrl));
  };
}

/** Asks for one short answer and leaves at its first piece. Says what is wrong, or null when the connection works. */
export async function tryConnection(connection: Connection): Promise<FailureReason | null> {
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), 30_000);
  try {
    const model = await connect(connection);
    const reader = (await model({
      instructions: 'Answer with OK.',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'OK?' }] }],
      // Building needs a model that can use tools, and some services refuse the request for one that can not.
      tools: [{ type: 'function', name: 'nothing', description: 'Does nothing.', inputSchema: { type: 'object', properties: {} } }],
      signal: stop.signal,
    })).getReader();
    for (;;) {
      const { done, value: part } = await reader.read();
      if (done) return 'cut';
      if (part.type === 'error') throw part.error;
      if (['text-delta', 'reasoning-start', 'tool-input-start'].includes(part.type)) return null;
    }
  } catch (error) {
    return stop.signal.aborted ? 'unreachable' : failureOf(error);
  } finally {
    clearTimeout(late);
    stop.abort();
  }
}
