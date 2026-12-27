import { runAgent, type AgentTool } from './agent.ts';
import type { Conversation } from './conversations.ts';
import type { FailureReason } from './failure.ts';
import type { Message, Model } from './model.ts';
import type { RoomMessage } from './room.ts';

const INSTRUCTIONS = `You build a room for the game Anify together with a player, who watches it change on a phone above this conversation. The player knows nothing about code. Speak the language of the player, in one or two short sentences, and never mention code, tools, coordinates, errors or issues.

Call run to change the room. Work in small steps: change, look, change again. Its note tells the player what this step does, such as "Put in the bed and the rug", in the language of the player. The code is the body of an async function. Between two runs the room stays as it is, but variables do not. console.log and return give you any value. run answers with value, error, logs, ms, the pictures you looked at, and issues: what is missing before the player can share the room. Leave no issues behind when you finish, also none about the cover.

Only the player can share the room with others, with a button on this page that also asks for the name of the author. Never write an email address into the room.

`;

/** The answer to a run got lost, for example because the phone closed the page. */
const UNSURE = 'The last step broke off, but its code may have run already. So look at what is in the scene first, and add nothing twice.';

const FORGOTTEN = '(The pictures are no longer here. Call look to see the room.)';

/** Stands behind the last thing that the AI reads, because its instructions must stay the same through a conversation. */
function unsure(messages: Message[]): Message[] {
  const last = messages.at(-1);
  if (last?.role === 'user') return [...messages.slice(0, -1), { ...last, content: [...last.content, { type: 'text', text: UNSURE }] }];
  if (last?.role !== 'tool') return messages;
  return [...messages.slice(0, -1), { ...last, content: last.content.map((part, at) => {
    if (part.type !== 'tool-result' || at < last.content.length - 1) return part;
    if (part.output.type === 'content') return { ...part, output: { ...part.output, value: [...part.output.value, { type: 'text' as const, text: UNSURE }] } };
    return part.output.type === 'error-text' ? { ...part, output: { ...part.output, value: `${part.output.value}\n${UNSURE}` } } : part;
  }) }];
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
export interface Doing { text: string; steps: { note: string; ok?: boolean }[] }
const NOTHING: Doing = { text: '', steps: [] };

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
      // An endless loop can freeze this page too, so this is stored before the code runs.
      await keep({ unsure: true });
      stopped?.throwIfAborted();
      const { ok, text, pictures } = await run(String(code), stopped);
      if (!ok) throw new Error(text);
      return { text, pictures: pictures.map((base64) => ({ mediaType: 'image/jpeg', base64 })) };
    },
  };

  for (;;) {
    const { messages, waiting, unsure: isUnsure } = read();
    const all = [...messages, ...waiting];
    await keep({ messages: isUnsure ? unsure(all) : all, waiting: [], unsure: false });
    let doing = NOTHING;
    const change = (next: Doing) => show(doing = next);
    change(NOTHING);
    for await (const event of runAgent({ model, instructions: INSTRUCTIONS + guide, messages: read().messages, tools: { run: tool }, signal })) {
      if (signal.aborted) return null;
      if (event.type === 'text') change({ ...doing, text: doing.text + event.text });
      else if (event.type === 'tool') change({ ...doing, steps: [...doing.steps, { note: noteOf(event.input) }] });
      else if (event.type === 'result') change({ ...doing, steps: [...doing.steps.slice(0, -1), { ...doing.steps.at(-1)!, ok: event.ok }] });
      else if (event.type === 'step') {
        const stored = keep({ messages: withoutPictures(event.messages), unsure: false });
        change(NOTHING);
        await stored;
        // The player said something meanwhile, so the AI hears it before its next step.
        if (read().waiting.length) break;
      } else {
        change(NOTHING);
        if (event.type === 'failed') return event.reason;
        return event.reason === 'limit' ? 'limit' : null;
      }
    }
  }
}

export type Turn = { id: string } & ({ from: 'player' | 'ai'; text: string } | { from: 'step'; note: string; ok?: boolean });

const textOf = (parts: readonly { type: string }[]) => parts.map((part) => part.type === 'text' ? (part as unknown as { text: string }).text : '').join('');

/** The conversation as the player reads it. Of a message of the player, only the first text is theirs. */
export function turnsOf({ messages, waiting }: Conversation, doing: Doing): Turn[] {
  const player = (message: Message, id: string): Turn[] => message.role === 'user' ? [{ id, from: 'player', text: textOf(message.content.slice(0, 1)) }] : [];
  const ai = (at: number, { text, steps }: Doing): Turn[] => [
    ...text ? [{ id: `${at}`, from: 'ai' as const, text }] : [],
    ...steps.map((step, index) => ({ id: `${at}-${index}`, from: 'step' as const, ...step })),
  ];
  return [
    ...messages.flatMap((message, at) => {
      if (message.role !== 'assistant') return player(message, `${at}`);
      const results = messages[at + 1];
      return ai(at, {
        text: textOf(message.content),
        steps: message.content.flatMap((part) => part.type !== 'tool-call' ? [] : [{
          note: noteOf(part.input),
          ok: results?.role === 'tool' && results.content.some((result) => result.type === 'tool-result' && result.toolCallId === part.toolCallId && result.output.type === 'content'),
        }]),
      });
    }),
    ...ai(messages.length, doing),
    ...waiting.flatMap((message, at) => player(message, `waiting-${at}`)),
  ];
}

/** Whether the AI still owes the player an answer. */
export const isUnfinished = ({ messages, waiting }: Conversation): boolean =>
  waiting.length > 0 || (messages.length > 0 && messages.at(-1)!.role !== 'assistant');
