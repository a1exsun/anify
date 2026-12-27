import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorldMetadata } from '@anify/module-contract';
import { parseCanonicalSaveReplacement } from '../../worker/canonical-save.ts';
import { companionWorld, publishedWorld } from '../helpers/companion-worlds.ts';
import { anthromyth, CHECK, createEnv, createSave, MemoryKV, PASSAGE, player, scene, state, tool, UID, WOLF } from '../helpers/engine-env.ts';
import { promptValues } from '../helpers/prompt-fixture.ts';

// Players do ordinary things in any order, in Web and in native Codex. Whatever they did, Web must still find a way on.
const { enemies, equipment, items } = anthromyth();
const grants = [{ itemId: 'return-scroll', quantity: 3 }, { itemId: 'iron-sword', quantity: 1 }];
const worlds: WorldMetadata[] = [
  { ...anthromyth(), starterKit: { enabled: true, grants: [...grants, { itemId: 'healing-potion', quantity: 5 }] } },
  { ...companionWorld('world-one'), enemies, equipment, items, starterKit: { enabled: true, grants } },
  companionWorld('world-calm'), // It has no enemies.
  { ...companionWorld('world-tale', { prologue: true }), enemies, equipment, items, starterKit: { enabled: true, grants } },
];
const ROUNDS = 12;

/** Mulberry32: the same seed gives the same walk. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
  test(`after any ordinary steps the save is readable and the player can go on (seed ${seed})`, async (t) => {
    const random = seeded(seed);
    t.mock.method(Math, 'random', random);
    for (const method of ['log', 'warn', 'error'] as const) t.mock.method(console, method, () => {});
    const pick = <T>(values: T[]) => values[Math.floor(random() * values.length)]!;
    const env = createEnv({ worldData: new MemoryKV({ ...promptValues, ...Object.fromEntries(worlds.map((world) => publishedWorld(world))) }) });
    await createSave(env);
    const companionId = (await player(env, 'POST', 'companions', { name: 'Mo', description: 'Quiet.' })).body.companion.id;
    const now = async () => {
      const { save, active, pending } = await state(env);
      return { game: save!.game, active, pending, areaId: active ? 'wilds' : PASSAGE };
    };
    const command = async (text: string) => player(env, 'POST', 'action', { command: text, active: (await now()).active });

    /** One GM run as its client makes it, up to the check or up to the commit. */
    const run = async (web: boolean, action: string, { stop = false, ending = {} } = {}) => {
      let { game, areaId } = await now();
      const operation_id = crypto.randomUUID();
      const thread = game.adventure?.gmThreadId ?? game.pendingGmThreadId ?? (game.companion ? undefined : 'gm:reality');
      if (web) assert.ok(thread, 'Web has no GM thread for this companion adventure');
      const call = (name: string, args: object) => tool(env, name, { ...args }, web ? operation_id : undefined, web ? thread : undefined);
      if (!game.adventure) {
        const { awaiting_player } = await call('anify_start_adventure', { operation_id, session_intent: 'new', area_id: areaId });
        if (awaiting_player) return; // The prologue opened, which is all this run may do.
      } else if (web && !game.adventure.gmThreadId) await call('anify_start_adventure', { operation_id, session_intent: 'resume' });
      ({ game } = await now());
      if (game.adventure!.phase === 'opening') return call('anify_apply_gm_resolution', { operation_id, resolution: scene() });
      const check = await call('roll_check', { ...CHECK, action });
      const { prologueStep, sessionId } = game.adventure!;
      assert.equal(check.prologueStep?.step ?? null, prologueStep === null ? null : prologueStep + 1);
      if (stop) return;
      if (check.prologueStep) {
        if (check.prologueStep.effects.picture) {
          await call('anify_generate_adventure_image', { adventure_session_id: sessionId, operation_id: check.operation_id, summary: 'A door.', prompt: 'A door.' });
        }
        await call('anify_apply_gm_resolution', { operation_id: check.operation_id, resolution: scene(ending) });
        const { adventure } = (await now()).game;
        assert.equal(adventure?.prologueStep, check.prologueStep.effects.end ? undefined : prologueStep! + 1, 'one turn is one step');
        return;
      }
      const fights = check.actionKind === 'combat' && game.worldId !== 'world-calm';
      await call('anify_apply_gm_resolution', { operation_id: check.operation_id,
        resolution: scene(fights ? { choices: [], battle: { enemyId: WOLF } } : ending) });
    };

    const action = () => pick(['Attack the beast', 'Search the hall', 'Ask the guard', 'Rest at the camp']);
    const steps: Record<string, () => Promise<unknown>> = {
      check: () => run(random() < 0.5, action(), { stop: true }),
      turn: () => run(random() < 0.5, action()),
      reward: () => run(true, 'Search the hall', { ending: { gold: 5, items: [{ itemId: pick(['healing-potion', 'iron-sword']), quantity: 1 }] } }),
      end: () => run(true, 'Search the hall', { ending: { choices: [], adventureEnd: { reason: 'death' } } }),
      enter: async () => command(`explore.enter ${(await now()).areaId}`),
      join: () => player(env, 'POST', 'adventure/enter', { worldId: pick(['world-one', 'world-calm', 'world-tale']), companionId, language: 'en' }),
      leave: async () => player(env, 'POST', 'adventure/leave', (await now()).active ?? {}),
      drop: async () => command(`inventory.drop ${pick((await now()).game.inventory)?.itemId ?? 'potion'} 1`),
      equip: () => command(`character.${pick(['equip', 'unequip'])} iron-sword`),
      use: () => command('inventory.use healing-potion'),
      buy: () => command('explore.buy healing-potion 1'),
      scroll: () => command('adventure.return'),
      attack: () => command('battle.attack'),
      flee: () => command('battle.flee'),
    };
    const names = Object.keys(steps);

    /** What a player who only wants to go on does in Web: end the battle, set out from town, take a turn. */
    const goOn = async () => {
      for (let hits = 0; (await now()).game.battleState; hits++) {
        assert.ok(hits < 200, 'the battle never ends');
        const { status, body } = await command('battle.attack');
        assert.equal(status, 200, JSON.stringify(body));
      }
      const { game, areaId } = await now();
      if (!game.adventure && !game.pendingAdventureOriginAreaId) {
        const { status, body } = await command(`explore.enter ${areaId}`);
        assert.equal(status, 200, JSON.stringify(body));
      }
      await run(true, 'Search the hall');
    };

    const walked: string[] = [];
    try {
      for (let round = 0; round < ROUNDS; round++) {
        for (let left = 1 + Math.floor(random() * 6); left > 0; left--) {
          const name = pick(names);
          // Engine may refuse a step, for example an attack outside a battle, but never leave a broken save behind.
          const refused = await steps[name]!().then(() => '', (error: Error) => ` refused: ${error.message}`);
          walked.push(name + refused);
          assert.equal((await player(env, 'GET', 'save')).status, 200);
          const parsed = parseCanonicalSaveReplacement(structuredClone((await state(env)).save), UID);
          assert.ok(parsed.ok, JSON.stringify(parsed));
        }
        await goOn();
        walked.push('went on');
      }
    } catch (error) {
      throw new Error(`Stuck after:\n${walked.join('\n')}`, { cause: error });
    }
  });
}
