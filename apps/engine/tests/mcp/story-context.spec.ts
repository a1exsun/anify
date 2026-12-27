import assert from 'node:assert/strict';
import test from 'node:test';
import { exampleWorld, publishedExampleWorld } from '../helpers/companion-worlds.ts';
import { anthromyth, commit, createEnv, createSave, MemoryKV, player, refusal, replaceSave, allowAdmin, start, state, tool } from '../helpers/engine-env.ts';
import { promptValues } from '../helpers/prompt-fixture.ts';
import { storyContext } from '../../worker/story-context.ts';
import { createDefaultStoryProgress } from '../../src/campaign-types.ts';

const exampleEnv = () => createEnv({
  world: exampleWorld.locales.en.metadata,
  worldData: new MemoryKV({ ...promptValues, ...Object.fromEntries([publishedExampleWorld()]) }),
});
const ids = (entries: { id: string }[]) => entries.map(({ id }) => id);

test('the context of an area names its own enemies first and then those near the level of the player, with their skills', () => {
  const world = anthromyth();
  const [wolf] = world.enemies;
  world.grimoire = [{ id: 'bite', name: 'Bite', description: '', icon: '', type: 'active', element: 'dark', playerLearnable: false }];
  world.enemies = [1, 9, 6, 5, 20].map((level) => ({ ...wolf!, id: `level-${level}`, level, abilities: ['bite'] }));
  const everyone = world.enemies;
  const area = (encounterEnemyIds: string[]) => ({ ...world.areas[2]!, encounterEnemyIds });
  const game = { player: { level: 6 }, learnedSkills: ['bite'], flags: {}, storyProgress: createDefaultStoryProgress() } as any;
  const met = (local: string[]) => ids(storyContext(world, area(local), game).enemies);
  assert.deepEqual(met([]), ['level-6', 'level-5']);
  assert.deepEqual(met(['level-1']), ['level-1', 'level-6']);
  assert.deepEqual(met(['level-5', 'level-1', 'level-6']), ['level-5', 'level-1', 'level-6']);
  // Engine refuses a battle with an enemy more than two levels above the player, but never with the weakest.
  assert.deepEqual(met(['level-20', 'level-9', 'level-1']), ['level-1', 'level-6']);
  world.enemies = world.enemies.filter(({ level }) => level >= 9);
  assert.deepEqual(met(['level-20', 'level-9']), ['level-9']);
  world.enemies = everyone;
  const { enemies, player_skills } = storyContext(world, area([]), game);
  assert.deepEqual([enemies[0]!.skills, player_skills], [[{ id: 'bite', name: 'Bite' }], [{ id: 'bite', name: 'Bite' }]]);
});

test('the context offers only the campaigns open to the player: the active one, then those that go on here', () => {
  const world = anthromyth();
  const campaign = (id: string, locationAreaId: string, prerequisiteCampaignIds: string[] = []) => ({
    id, title: id, summary: '', worldview: '', presetStory: '', presetCharacters: [], prerequisiteCampaignIds,
    tasks: [{ id: `${id}-task`, title: '', objective: '', locationAreaId, completionFlagKey: `${id}-done` }],
  });
  world.campaigns = [campaign('done', 'town'), campaign('active', 'far'), campaign('elsewhere', 'far'), campaign('here', world.areas[2]!.id), campaign('locked', 'far', ['here'])];
  const game = { player: { level: 1 }, learnedSkills: [], flags: { 'done-done': true }, storyProgress: createDefaultStoryProgress() } as any;
  const { campaigns, current_task } = storyContext(world, world.areas[2]!, game);
  assert.deepEqual(ids(campaigns), ['active', 'here', 'elsewhere']);
  assert.equal(current_task!.id, 'active-task');
  assert.deepEqual(game.storyProgress, createDefaultStoryProgress(), 'reading the context changes nothing');
});

test('the GM gets the current task of the save with the start and can read the whole campaign by its ID', async () => {
  const env = exampleEnv();
  await createSave(env);
  allowAdmin(env);
  const { save } = await state(env);
  const { game } = save!;
  assert.equal((await replaceSave(env, { ...save, game: {
    ...game, currentAreaId: 'lantern-harbor', learnedSkills: ['lamp-flare'], flags: { ...game.flags, 'lamp-oil-found': true },
  } })).status, 200);
  assert.equal((await player(env, 'POST', 'action', { command: 'explore.enter old-lighthouse', active: null })).status, 200);
  const { context } = await start(env, { area_id: 'old-lighthouse' });
  await commit(env, 'opening');
  const { campaigns, metadata } = (exampleWorld.locales as any)[game.language];
  // Without arguments the tool answers for the world, place and language of the save.
  const now = await tool(env, 'anify_get_context');
  assert.deepEqual(now, context);
  assert.deepEqual([now.active_area.id, now.enemies[0].id, now.current_task.id, now.player_skills],
    ['old-lighthouse', 'ember-wisp', 'light-the-lamp', [{ id: 'lamp-flare', name: metadata.grimoire[0].name }]]);
  assert.deepEqual(await tool(env, 'anify_get_context', { campaign_id: 'dark-lamp' }), { world_id: 'lantern-bay', language: game.language, campaign: campaigns[0] });
  assert.match((await refusal(env, 'anify_get_context', { campaign_id: 'lamp' })).message, /Unknown campaign_id "lamp".*Available: dark-lamp\./u);
});
