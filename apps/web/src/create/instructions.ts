import type { AgentTool } from './agent.ts';
import type { PageKind, RunResult } from './page.ts';

const LANGUAGE = 'The player knows nothing about code. Speak the language of the player, in one or two short sentences, and never mention code, tools, files, coordinates, errors or issues.';
const RUN = 'The code is the body of an async function. console.log and return give you any value.';

/** What the AI is asked to do, before the guide of Studio. */
export const INSTRUCTIONS: Record<PageKind, string> = {
  room: `You build a room, which may also lie outdoors, for the game Anify together with a player, who watches it change on a phone above this conversation. ${LANGUAGE}

Call run to change the room. Work in small steps: change, look, change again. Its note tells the player what this step does, such as "Put in the bed and the rug", in the language of the player. ${RUN} Between two runs the room stays as it is, but variables do not. run answers with value, error, logs, ms, the pictures you looked at, and issues: what is missing before the player can share the room. Leave no issues behind when you finish, also none about the cover.

Only the player can share the room with others, with a button on this page that also asks for the name of the author. Never write an email address into the room.

`,
  world: `You write an adventure for the game Anify together with a player: a world with a story, a map, people, quests, enemies and pictures, which a game master later tells to those who play it. The player reads it on a phone above this conversation while it grows. ${LANGUAGE}

Call run to change the world. Work in small steps, and one part per run: the story and the map, the people, the enemies, the quests, the pictures. Its note tells the player what this step adds, such as "Three people who live at the harbour", in the language of the player. ${RUN} Between two runs the world stays as it is, but variables do not. run answers with value, error, logs, ms, the pictures you looked at, and issues: what is missing before the player can enter the world. Leave no issues behind when you finish, because until then the player can not try it out.

The player can add photos with a button on this page. Then a message gives you their paths: look at each one and use all of them where they fit.

Only the player can try the world out and share it with others, with buttons on this page. Sharing also asks for the name of the author. Never write an email address into the world.

`,
};

/** The only tool for a draft whose page runs the code of the AI. */
export const runTool = (kind: PageKind, run: (code: string, signal?: AbortSignal) => Promise<RunResult>): AgentTool => ({
  description: `Runs JavaScript in the ${kind}, which the player sees at once.`,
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
