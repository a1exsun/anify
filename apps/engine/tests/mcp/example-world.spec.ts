import assert from 'node:assert/strict';
import test from 'node:test';
import { exampleWorld, publishedExampleWorld } from '../helpers/companion-worlds.ts';
import { CHECK, commit, createEnv, createSave, MemoryKV, player, send, start, state, tool } from '../helpers/engine-env.ts';
import { promptValues } from '../helpers/prompt-fixture.ts';

test('the example world is played from its prologue through every battle and quest to its ending', async () => {
  const env = createEnv({
    world: exampleWorld.locales.en.metadata,
    worldData: new MemoryKV({ ...promptValues, ...Object.fromEntries([publishedExampleWorld()]) }),
  });
  const home = await (await send(env, '/api/v1/worlds/home/metadata?language=zh')).json() as any;
  assert.deepEqual([home.isHome, home.world.id, home.world.name, home.defaultAreaId], [true, 'lantern-bay', '灯湾', 'lantern-harbor']);

  const game = async () => (await state(env)).save!.game;
  const act = async (command: string) => assert.equal((await player(env, 'POST', 'action', { command, active: null })).status, 200, command);
  const turn = async (resolution: object) => commit(env, (await tool(env, 'roll_check', CHECK)).operation_id, resolution);
  const fight = async (enemyId: string) => {
    await turn({ choices: [], battle: { enemyId } });
    // A new player with the starter kit must survive every battle in the order of the story.
    for (let round = 0; (await game()).battleState; round += 1) {
      assert.ok(round < 40, enemyId);
      const { battleState, inventory } = await game();
      const drink = battleState!.playerCombatant.hp < 40 && inventory.some(({ itemId }) => itemId === 'tide-tonic');
      await act(drink ? 'battle.item tide-tonic' : 'battle.attack');
    }
    assert.ok((await game()).adventure, `the player lost to ${enemyId}`);
  };

  await createSave(env);
  assert.equal((await game()).currentAreaId, 'harbor-archive');
  const { body } = await player(env, 'POST', 'prologue', { active: null });
  assert.equal(body.prologue, 'resume');
  for (let step = 1; step <= 3; step += 1) await turn({ gold: 10 });
  for (const showcase of ['illustration', 'illustration', 'illustration', 'video', 'image']) {
    const { operation_id } = await tool(env, 'roll_check', CHECK);
    if (showcase === 'illustration') {
      await tool(env, 'anify_generate_adventure_image', { operation_id, adventure_session_id: (await game()).adventure!.sessionId, summary: 'The door.', prompt: 'A door.' });
    }
    await commit(env, operation_id, { showcase });
  }
  await fight('corrupted-forest-wolf');
  await turn({ choices: [], adventureEnd: { reason: 'completed' } });
  assert.equal((await game()).currentAreaId, 'lantern-harbor');

  for (const [area, enemyId, flag] of [['salt-marsh', 'mudshell-crab', 'lamp-oil-found'], ['old-lighthouse', 'ember-wisp', 'lamp-lit']] as const) {
    await act('explore.buy tide-tonic 3');
    await act(`explore.enter ${area}`);
    await start(env, { operation_id: `open-${area}`, area_id: area });
    await commit(env, `open-${area}`);
    await fight(enemyId);
    await turn({ choices: [], adventureEnd: { reason: 'completed', flagsSet: [flag] } });
    assert.equal((await game()).currentAreaId, 'lantern-harbor');
  }
  const { inventory, learnedSkills, quests, storyProgress } = await game();
  assert.deepEqual(quests.completedQuests, ['clear-the-causeway', 'light-the-lamp']);
  assert.deepEqual(storyProgress.completedCampaignIds, ['dark-lamp']);
  assert.deepEqual(learnedSkills, ['lamp-flare']);
  for (const reward of ['boat-hook', 'keeper-ring']) assert.ok(inventory.some(({ itemId }) => itemId === reward), reward);
});
