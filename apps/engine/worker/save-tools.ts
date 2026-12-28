import { KvDataProvider } from '../src/adapters/server/KvDataProvider.ts';
import type { AuthPayload } from './auth.ts';
import { dispatchCanonicalGameAction, initializeCanonicalGame } from './game-runtime.ts';
import { readUserCharacterMemories, readUserState, requireOperationId, runOperationStage } from './operation-store.ts';
import { changedFields, PARTIAL_SAVE } from './canonical-save.ts';
import { type ToolResult, stringArg, requiredString, languageArg } from './tool-args.ts';
import { countIn, searchWords } from './search-words.ts';

type SaveInitializeInput = {
  name?: unknown;
  profession?: unknown;
  gender?: unknown;
  other?: unknown;
  world_id?: unknown;
  language?: unknown;
  force?: unknown;
};

export async function initializeSave(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = requireOperationId(args, trustedOperationId);
  const input = args as SaveInitializeInput;
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'save-initialize',
    arguments: args,
    bindings,
    execute: async (state) => {
      if (state.active) throw new Error('A companion adventure is active; its save cannot be initialized. Leave the adventure first.');
      // force authorizes replacing reality's progress, never moving reality to another world.
      if (input.world_id !== undefined && input.world_id !== env.HOME_WORLD_ID) {
        throw new Error(`Reality exists only in ${env.HOME_WORLD_ID}. Other worlds are entered with a companion from the game client.`);
      }
      const existing = state.save;
      if (existing && input.force !== true) {
        throw new Error('Canonical save already exists. Pass force=true only after explicit user confirmation.');
      }
      const provider = new KvDataProvider(env.WORLD_DATA);
      if (!await provider.findEnterableWorld(env.HOME_WORLD_ID)) throw new Error(`World is not available: ${env.HOME_WORLD_ID}`);
      const record = await initializeCanonicalGame({
        provider,
        uid: user.uid,
        worldId: env.HOME_WORLD_ID,
        language: languageArg(input.language),
        profile: {
          name: requiredString(input.name, 'name'),
          profession: requiredString(input.profession, 'profession'),
          gender: requiredString(input.gender, 'gender'),
          other: stringArg(input.other, 'None provided.'),
        },
      });
      state.save = record;
      state.pending = null;
      state.clearMediaBookmarks();
      return { initialized: true, save: record };
    },
  });
}

export async function getSave(user: AuthPayload, env: Env, bindings: string[]): Promise<ToolResult> {
  const save = (await readUserState(env.USER_STATE, user.uid, bindings)).save;
  return save ? { initialized: true, save } : { initialized: false, save: null };
}

export async function gameAction(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = requireOperationId(args, trustedOperationId);
  const command = requiredString(args.command, 'command');
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'game-action',
    arguments: args,
    bindings,
    execute: async (state) => {
      const save = state.save;
      if (!save) throw new Error('Canonical save is not initialized.');
      const before = structuredClone(save.game);
      const result = await dispatchCanonicalGameAction({
        worldData: env.WORLD_DATA,
        record: save,
        command,
      });
      if (!result.success) throw new Error(result.message);
      state.save = save;
      return { operation_id: operationId, result, save_note: PARTIAL_SAVE, save: { game: changedFields(before, save.game) } };
    },
  });
}

type CharacterMemoryInput = {
  character?: unknown;
  memory?: unknown;
  source?: unknown;
  query?: unknown;
  limit?: unknown;
};

/** A module ID as in packages/module-contract, but longer, because the ID of a private companion holds a UUID, or a character that Studio lets somebody try out. */
const CHARACTER_ID = /^([a-z0-9][a-z0-9-]{1,63}|draft-[A-Za-z0-9_-]{32}-\d+)$/;

// 500 records of this length still fit in one 2 MB row.
export const MAX_MEMORY_LENGTH = 1000;

export const MAX_MEMORY_SOURCE_LENGTH = 100;

type CharacterMemoryRecord = {
  id: string;
  character: string;
  memory: string;
  source: string;
  created_at: string;
};

export async function rememberCharacterMemory(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
  runCharacters: string[] | null,
): Promise<ToolResult> {
  const operationId = requireOperationId(args, trustedOperationId);
  const input = args as CharacterMemoryInput;
  const character = memoryOwner(input.character, runCharacters);
  const memory = requiredString(input.memory, 'memory');
  const source = stringArg(input.source, 'codex');
  if (memory.length > MAX_MEMORY_LENGTH || source.length > MAX_MEMORY_SOURCE_LENGTH) {
    throw new Error(`Not stored: memory holds at most ${MAX_MEMORY_LENGTH} characters and source at most ${MAX_MEMORY_SOURCE_LENGTH}. Shorten it and store it again.`);
  }
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: `memory-remember-${character}`,
    arguments: args,
    bindings,
    execute: async (state) => {
      const records = await state.getCharacterMemories<CharacterMemoryRecord>(character);
      const record: CharacterMemoryRecord = {
        id: crypto.randomUUID(),
        character,
        memory,
        source,
        created_at: new Date().toISOString(),
      };
      state.setCharacterMemories(character, [...records, record].slice(-500));
      return { stored: true, operation_id: operationId, character, memory: record };
    },
  });
}

export async function searchCharacterMemory(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  bindings: string[],
  runCharacters: string[] | null,
): Promise<ToolResult> {
  const input = args as CharacterMemoryInput;
  const character = memoryOwner(input.character, runCharacters);
  const query = stringArg(input.query, '');
  const limit = memoryLimit(input.limit);
  const records = await readUserCharacterMemories<CharacterMemoryRecord>(env.USER_STATE, user.uid, character, bindings);
  return {
    character,
    query,
    memories: rankCharacterMemories(records, query).slice(0, limit),
  };
}

/**
 * Shell names the characters of a run, and the run reaches the memories of nobody else, whatever the model asks for.
 * In a group one model speaks for all, so a persona can reach the memories of everyone present. They all belong to this player.
 */
function memoryOwner(value: unknown, runCharacters: string[] | null): string {
  const id = requiredString(value, 'character');
  if (!CHARACTER_ID.test(id)) throw new Error('character must be a character ID, such as "tea-master", not a name.');
  if (runCharacters && !runCharacters.includes(id)) throw new Error(`This run reaches only the memories of its characters: ${runCharacters.join(', ')}.`);
  return id;
}

function memoryLimit(value: unknown): number {
  if (value === undefined) {
    return 8;
  }
  if (!Number.isInteger(value)) {
    throw new Error('limit must be an integer.');
  }
  return Math.min(Math.max(value as number, 1), 20);
}

function rankCharacterMemories(records: CharacterMemoryRecord[], query: string): CharacterMemoryRecord[] {
  const { words, letters } = searchWords(query);
  return records
    .map((record) => {
      const memory = record.memory.toLowerCase();
      return { record, score: countIn(memory, words), letters: countIn(memory, letters) };
    })
    .filter((entry) => words.length === 0 || entry.score > 0)
    .sort((a, b) => b.score - a.score || b.letters - a.letters || b.record.created_at.localeCompare(a.record.created_at))
    .map((entry) => entry.record);
}
