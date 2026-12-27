import type { AgentTool } from './agent.ts';
import type { RoomMessage } from './room.ts';

/** What the AI is asked to do, before the guide of Studio. */
export const INSTRUCTIONS = `You build a room for the game Anify together with a player, who watches it change on a phone above this conversation. The player knows nothing about code. Speak the language of the player, in one or two short sentences, and never mention code, tools, coordinates, errors or issues.

Call run to change the room. Work in small steps: change, look, change again. Its note tells the player what this step does, such as "Put in the bed and the rug", in the language of the player. The code is the body of an async function. Between two runs the room stays as it is, but variables do not. console.log and return give you any value. run answers with value, error, logs, ms, the pictures you looked at, and issues: what is missing before the player can share the room. Leave no issues behind when you finish, also none about the cover.

Only the player can share the room with others, with a button on this page that also asks for the name of the author. Never write an email address into the room.

`;

/** The only tool for a draft whose page runs the code of the AI. */
export const runTool = (run: (code: string, signal?: AbortSignal) => Promise<Extract<RoomMessage, { type: 'result' }>>): AgentTool => ({
  description: 'Runs JavaScript in the room, which the player sees at once.',
  parameters: {
    type: 'object',
    properties: { note: { type: 'string', description: 'What this step does, in a few words for the player.' }, code: { type: 'string' } },
    required: ['note', 'code'],
    additionalProperties: false,
  },
  // The page has a clock of its own, which begins when it is loaded.
  patience: null,
  async run({ code }, stopped) {
    const { ok, text, pictures } = await run(String(code), stopped);
    if (!ok) throw new Error(text);
    return { text, pictures: pictures.map((base64) => ({ mediaType: 'image/jpeg', base64 })) };
  },
});
