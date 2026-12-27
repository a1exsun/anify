import { runAgent, type AgentTool } from './agent.ts';
import type { Conversation } from './conversations.ts';
import type { FailureReason } from './failure.ts';
import type { Message, Model } from './model.ts';
import type { RoomMessage } from './room.ts';

const INSTRUCTIONS = `You build a room for the game Anify together with a player, who watches it change on a phone above this conversation. The player knows nothing about code. Speak the language of the player, in one or two short sentences, and never mention code, tools, coordinates, errors or issues.

Call run to change the room. Work in small steps: change, look, change again. Its note tells the player what this step does, such as "Put in the bed and the rug", in the language of the player. The code is the body of an async function. Between two runs the room stays as it is, but variables do not. console.log and return give you any value. run answers with value, error, logs, ms, the pictures you looked at, and issues: what is missing before the player can share the room. Leave no issues behind when you finish, also none about the cover.

Only the player can share the room with others, with a button on this page that also asks for the name of the author. Never write an email address into the room.

`;

const BROKE_OFF = 'This broke off, but the code may have run already. So look at what is in the scene first, and add nothing twice.';

const FORGOTTEN = '(The pictures are no longer here. Call look to see the room.)';

const callsOf = (message?: Message) => message?.role === 'assistant' ? message.content.filter((part) => part.type === 'tool-call') : [];

/** Gives every call its result, also when the page closed or the player stopped before it was there. */
function answered(messages: Message[]): Message[] {
  const calls = callsOf(messages.at(-1));
  if (calls.length === 0) return messages;
  return [...messages, { role: 'tool', content: calls.map(({ toolCallId, toolName }) => ({ type: 'tool-result', toolCallId, toolName, output: { type: 'error-text', value: BROKE_OFF } })) }];
}

export const said = (text: string, detail?: string): Message => ({ role: 'user', content: [text, ...detail ? [detail] : []].map((part) => ({ type: 'text' as const, text: part })) });

/** Pictures would fill the storage of the phone, and an old one shows a room that has changed since. */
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

/** Lets the AI go on from the last finished step until it has answered everything the player said. Gives what went wrong, or null. */
export async function converse({ read, keep, show, run, model, guide, signal }: {
  read: () => Conversation;
  /** Resolves when it is stored. */
  keep: (change: Partial<Conversation>) => Promise<void>;
  show: (doing: Doing) => void;
  run: (code: string, signal?: AbortSignal) => Promise<Extract<RoomMessage, { type: 'result' }>>;
  model: Model;
  guide: string;
  signal: AbortSignal;
}): Promise<FailureReason | 'limit' | null> {
  const tool: AgentTool = {
    description: 'Runs JavaScript in the room, which the player sees at once.',
    parameters: {
      type: 'object',
      properties: { note: { type: 'string', description: 'What this step does, in a few words for the player.' }, code: { type: 'string' } },
      required: ['note', 'code'],
      additionalProperties: false,
    },
    async run({ code }, stopped) {
      const { ok, text, pictures } = await run(String(code), stopped);
      if (!ok) throw new Error(text);
      return { text, pictures: pictures.map((base64) => ({ mediaType: 'image/jpeg', base64 })) };
    },
  };

  for (;;) {
    const { messages, waiting } = read();
    await keep({ messages: [...answered(messages), ...waiting], waiting: [] });
    let doing = NOTHING;
    const change = (next: Doing) => show(doing = next);
    change(NOTHING);
    for await (const event of runAgent({ model, instructions: INSTRUCTIONS + guide, messages: read().messages, tools: { run: tool }, signal })) {
      if (signal.aborted) return null;
      if (event.type === 'text') change({ ...doing, text: doing.text + event.text });
      else if (event.type === 'reply') {
        // An endless loop can freeze this page too, so this is stored before the code runs.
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

export type Turn = { id: string } & ({ from: 'player' | 'ai'; text: string } | { from: 'step'; note: string; /** Missing until it ends. */ ok?: boolean });

const textOf = (parts: readonly { type: string }[]) => parts.map((part) => part.type === 'text' ? (part as unknown as { text: string }).text : '').join('');

/** The conversation as the player reads it. Of a message of the player, only the first text is theirs. */
export function turnsOf({ messages, waiting }: Conversation, doing: Doing): Turn[] {
  const player = (message: Message, id: string): Turn[] => message.role === 'user' ? [{ id, from: 'player', text: textOf(message.content.slice(0, 1)) }] : [];
  const ai = (text: string, id: string): Turn[] => text ? [{ id, from: 'ai', text }] : [];
  return [
    ...messages.flatMap((message, at) => {
      if (message.role !== 'assistant') return player(message, `${at}`);
      const results = messages[at + 1];
      return [...ai(textOf(message.content), `${at}`), ...callsOf(message).map(({ toolCallId, input }, index): Turn => ({
        id: `${at}-${index}`, from: 'step', note: noteOf(input),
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
