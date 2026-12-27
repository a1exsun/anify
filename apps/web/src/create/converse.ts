import { runAgent, type AgentTool } from './agent.ts';
import type { Conversation } from './conversations.ts';
import { countdown } from './countdown.ts';
import type { FailureReason } from './failure.ts';
import type { Message, Model } from './model.ts';

const BROKE_OFF = 'This broke off, but it may have happened already. So look first at how things are now, and do nothing twice.';
/** How long a tool may take, in seconds. */
const PATIENCE = 40;

const FORGOTTEN = '(The pictures are no longer here. Look again if you need them.)';

const callsOf = (message?: Message) => message?.role === 'assistant' ? message.content.filter((part) => part.type === 'tool-call') : [];

/** Gives every call its result, also when the page closed or the player stopped before it was there. */
function answered(messages: Message[]): Message[] {
  const calls = callsOf(messages.at(-1));
  if (calls.length === 0) return messages;
  return [...messages, { role: 'tool', content: calls.map(({ toolCallId, toolName }) => ({ type: 'tool-result', toolCallId, toolName, output: { type: 'error-text', value: BROKE_OFF } })) }];
}

export const said = (text: string, detail?: string): Message => ({ role: 'user', content: [text, ...detail ? [detail] : []].map((part) => ({ type: 'text' as const, text: part })) });

/** Pictures would fill the storage of the phone, and an old one shows what has changed since. */
const withoutPictures = (messages: Message[]): Message[] => messages.map((message) => message.role !== 'tool' ? message : {
  ...message,
  content: message.content.map((part) => part.type !== 'tool-result' || part.output.type !== 'content' || part.output.value.every(({ type }) => type === 'text') ? part : {
    ...part,
    output: { ...part.output, value: [...part.output.value.filter(({ type }) => type === 'text'), { type: 'text' as const, text: FORGOTTEN }] },
  }),
});

/** What the AI does in the step that is not finished yet. */
export interface Doing { text: string; /** Of the calls at the end of the messages, whether each worked. */ results: boolean[] }
export const NOTHING: Doing = { text: '', results: [] };

const noteOf = (input: unknown): string => {
  const { note } = (input ?? {}) as { note?: unknown };
  return typeof note === 'string' ? note : '';
};

/** Nobody waits for a tool longer than its time or after the player stopped it, also when it goes on by itself. */
const inTime = ({ patience = PATIENCE, run }: AgentTool): AgentTool['run'] => (input, stopped) => {
  if (patience === null) return run(input, stopped);
  const given = new AbortController();
  return new Promise<Awaited<ReturnType<AgentTool['run']>>>((resolve, reject) => {
    const giveUp = (reason: string) => {
      const error = new Error(reason);
      given.abort(error);
      reject(error);
    };
    const stop = () => giveUp('The player stopped this.');
    const end = countdown(patience, () => giveUp(`This gave no answer within ${patience} seconds.`));
    stopped?.addEventListener('abort', stop);
    run(input, given.signal).then(resolve, reject).finally(() => {
      end();
      stopped?.removeEventListener('abort', stop);
    });
  });
};

/** Lets the AI go on from the last finished step until it has answered everything the player said. Gives what went wrong, or null. */
export async function converse({ read, keep, show, model, instructions, tools, signal }: {
  read: () => Conversation;
  /** Resolves when it is stored. */
  keep: (change: Partial<Conversation>) => Promise<void>;
  show: (doing: Doing) => void;
  model: Model;
  /** The same through the whole conversation, as the tools, because services remember a conversation by its beginning. */
  instructions: string;
  tools: Record<string, AgentTool>;
  signal: AbortSignal;
}): Promise<FailureReason | 'limit' | null> {
  const patient = Object.fromEntries(Object.entries(tools).map(([name, tool]) => [name, { ...tool, run: inTime(tool) }]));
  for (;;) {
    const { messages, waiting } = read();
    await keep({ messages: [...answered(messages), ...waiting], waiting: [] });
    let doing = NOTHING;
    const change = (next: Doing) => show(doing = next);
    change(NOTHING);
    for await (const event of runAgent({ model, instructions, messages: read().messages, tools: patient, signal })) {
      if (signal.aborted) return null;
      if (event.type === 'text') change({ ...doing, text: doing.text + event.text });
      else if (event.type === 'reply') {
        // The page can freeze or close while a tool works, so this is stored before.
        const stored = keep({ messages: withoutPictures(event.messages) });
        change(NOTHING);
        await stored;
      } else if (event.type === 'result') change({ ...doing, results: [...doing.results, event.ok] });
      else if (event.type === 'step') {
        const stored = keep({ messages: withoutPictures(event.messages) });
        change(NOTHING);
        await stored;
        // The player said something meanwhile, so the AI hears it before its next step.
        if (read().waiting.length) break;
      } else if (event.type !== 'tool') {
        change(NOTHING);
        if (event.type === 'failed') return event.reason;
        return event.reason === 'limit' ? 'limit' : null;
      }
    }
  }
}

export type Turn = { id: string } & ({ from: 'player' | 'ai'; text: string } | { from: 'step'; tool: string; note: string; /** Missing until it ends. */ ok?: boolean });

const textOf = (parts: readonly { type: string }[]) => parts.map((part) => part.type === 'text' ? (part as unknown as { text: string }).text : '').join('');

/** The conversation as the player reads it. Of a message of the player, only the first text is theirs. */
export function turnsOf({ messages, waiting }: Conversation, doing: Doing): Turn[] {
  const player = (message: Message, id: string): Turn[] => message.role === 'user' ? [{ id, from: 'player', text: textOf(message.content.slice(0, 1)) }] : [];
  const ai = (text: string, id: string): Turn[] => text ? [{ id, from: 'ai', text }] : [];
  return [
    ...messages.flatMap((message, at) => {
      if (message.role !== 'assistant') return player(message, `${at}`);
      const results = messages[at + 1];
      return [...ai(textOf(message.content), `${at}`), ...callsOf(message).map(({ toolCallId, toolName, input }, index): Turn => ({
        id: `${at}-${index}`, from: 'step', tool: toolName, note: noteOf(input),
        ok: results?.role !== 'tool' ? doing.results[index]
          : results.content.some((result) => result.type === 'tool-result' && result.toolCallId === toolCallId && result.output.type === 'content'),
      }))];
    }),
    ...ai(doing.text, `${messages.length}`),
    ...waiting.flatMap((message, at) => player(message, `waiting-${at}`)),
  ];
}

/** Whether the AI still owes the player an answer. */
export const isUnfinished = ({ messages, waiting }: Conversation): boolean =>
  waiting.length > 0 || (messages.length > 0 && messages.at(-1)!.role !== 'assistant') || callsOf(messages.at(-1)).length > 0;
