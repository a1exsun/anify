import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import type { WorldMetadata } from '@anify/module-contract';
import { en } from '../../../web/src/i18n/resources/en.ts';
import { zh } from '../../../web/src/i18n/resources/zh.ts';
import { CHECK, commit, createEnv, createSave, MemoryKV, player, send, start, state, tool } from '../helpers/engine-env.ts';

/** The world that a new installation starts with. An installation with other worlds does not need it. */
const file = new URL('../../../../worlds/lantern-bay/world.json', import.meta.url);
const skip = !existsSync(file);
const exampleWorld = skip ? undefined! : JSON.parse(readFileSync(file, 'utf8')) as { worldId: string; locales: Record<'en' | 'zh', { metadata: WorldMetadata }> };

test('the example world is played from its prologue through every battle and quest to its ending', { skip }, async () => {
  const env = createEnv({
    world: exampleWorld.locales.en.metadata,
    worldData: new MemoryKV(Object.fromEntries([[`worlds:${exampleWorld.worldId}:published`, JSON.stringify({ ...exampleWorld, revision: 1 })]])),
  });
  const home = await (await send(env, '/api/v1/worlds/home/metadata?language=zh')).json() as any;
  assert.deepEqual([home.isHome, home.world.id, home.world.name, home.defaultAreaId], [true, 'lantern-bay', '灯湾', 'lantern-harbor']);

  const game = async () => (await state(env)).save!.game;
  const act = async (command: string) => assert.equal((await player(env, 'POST', 'action', { command, active: null })).status, 200, command);
  const turn = async (resolution: object) => commit(env, (await tool(env, 'roll_check', CHECK)).operation_id, resolution);
  let flares = 0;
  const win = async (enemyId: string) => {
    // A new player with the starter kit must survive every battle in the order of the story.
    for (let round = 0; (await game()).battleState; round += 1) {
      assert.ok(round < 40, enemyId);
      const { battleState, inventory, learnedSkills, player: { mp } } = await game();
      const drink = battleState!.playerCombatant.hp < 40 && inventory.some(({ itemId }) => itemId === 'tide-tonic');
      const flare = learnedSkills.includes('lamp-flare') && mp >= 10;
      if (flare) flares += 1;
      await act(drink ? 'battle.item tide-tonic' : flare ? 'battle.skill lamp-flare' : 'battle.attack');
    }
    assert.ok((await game()).adventure, `the player lost to ${enemyId}`);
  };

  await createSave(env);
  assert.equal((await game()).currentAreaId, 'harbor-archive');
  const { body } = await player(env, 'POST', 'prologue', { active: null });
  assert.equal(body.prologue, 'resume');
  for (const { hint, effects } of exampleWorld.locales.zh.metadata.world.prologue!.steps) {
    const { operation_id, prologueStep } = await tool(env, 'roll_check', CHECK);
    assert.deepEqual([prologueStep.hint, prologueStep.effects], [hint, effects ?? {}]);
    if (effects?.picture) {
      await tool(env, 'anify_generate_adventure_image', { operation_id, adventure_session_id: (await game()).adventure!.sessionId, summary: 'The gate.', prompt: 'A gate.' });
    }
    await commit(env, operation_id);
    if (effects?.quest) await act(`quest.offer-accept ${effects.quest.id}`);
    if (effects?.battle) await win(effects.battle.enemyId);
  }
  assert.deepEqual((await game()).dynamicQuests.completedQuestIds, ['cut-page']);
  assert.equal((await game()).currentAreaId, 'lantern-harbor');

  const active = async () => (await game()).quests.activeQuests;
  assert.deepEqual(await active(), ['clear-the-causeway']);
  // The GM commits only flags that the context of the start names.
  const adventure = async (area: string, enemyId: string, flags: (context: any) => string[]) => {
    await act('explore.buy tide-tonic 3');
    await act(`explore.enter ${area}`);
    const operation_id = crypto.randomUUID();
    const { context } = await start(env, { operation_id, area_id: area });
    await commit(env, operation_id);
    await turn({ choices: [], battle: { enemyId } });
    await win(enemyId);
    await turn({ choices: [], adventureEnd: { reason: 'completed', flagsSet: flags(context) } });
    assert.equal((await game()).currentAreaId, 'lantern-harbor');
  };
  const campaignFlag = ({ current_task }: any) => [current_task.completionFlagKey];
  await adventure('salt-marsh', 'mudshell-crab', campaignFlag);
  assert.deepEqual(await active(), ['light-the-lamp', 'mend-the-causeway']);
  await adventure('old-lighthouse', 'ember-wisp', campaignFlag);
  assert.deepEqual(await active(), ['mend-the-causeway', 'hear-odo-out']);
  await adventure('salt-marsh', 'mudshell-crab', ({ active_quests: [shells, talk] }) => {
    assert.deepEqual(shells.missing, [{ type: 'collect', target: 'mud-shell', count: 2 }]);
    return talk.missing.map(({ completionFlagKey }: any) => completionFlagKey);
  });
  assert.deepEqual(await active(), []);
  const { inventory, learnedSkills, quests, storyProgress } = await game();
  assert.deepEqual(quests.completedQuests, ['clear-the-causeway', 'light-the-lamp', 'mend-the-causeway', 'hear-odo-out']);
  assert.deepEqual(storyProgress.completedCampaignIds, ['dark-lamp']);
  assert.deepEqual(learnedSkills, ['lamp-flare']);
  assert.ok(flares > 0, 'the skill that a level taught is used in a later battle');
  for (const reward of ['boat-hook', 'keeper-ring']) assert.ok(inventory.some(({ itemId }) => itemId === reward), reward);
});

test('the prologue of the example world shows every effect and sends the player to buttons by their names', { skip }, () => {
  for (const [language, texts] of [['en', en], ['zh', zh]] as const) {
    const { metadata } = exampleWorld.locales[language];
    const { steps } = metadata.world.prologue!;
    assert.deepEqual([...new Set(steps.flatMap(({ effects = {} }) => effects.memory ? [effects.memory.kind] : Object.keys(effects)))].sort(),
      ['battle', 'end', 'flags', 'gold', 'image', 'items', 'picture', 'quest', 'video']);
    const door = steps.findIndex(({ effects }) => effects?.picture);
    const { enableImmersiveMode, disableImmersiveMode, video, image } = texts.adventure.page.quickActions;
    const hint = (index: number) => steps[index]!.hint!.toLowerCase();
    // The picture shows only in the immersive view, so the step before it leads there.
    assert.ok(hint(door - 1).includes(enableImmersiveMode.toLowerCase()));
    assert.ok(hint(door).includes(disableImmersiveMode.toLowerCase()));
    for (const [kind, name] of [['video', video], ['image', image]] as const) {
      assert.ok(hint(steps.findIndex(({ effects }) => effects?.memory?.kind === kind)).includes(name.toLowerCase()), name);
    }
    for (const file of JSON.stringify(metadata).matchAll(/"(\/(?!r2\/)[^"]+\.(?:svg|webp|mp4|png))"/gu)) {
      assert.ok(existsSync(new URL(`../../../web/public${file[1]}`, import.meta.url)), file[1]);
    }
  }
});
