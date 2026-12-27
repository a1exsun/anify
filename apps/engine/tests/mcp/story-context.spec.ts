import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleWorld } from '../../../../packages/module-contract/tests/sample.ts';
import { companionWorld, publishedWorld } from '../helpers/companion-worlds.ts';
import { anthromyth, CHECK, commit, createEnv, createSave, MemoryKV, player, refusal, refuseCommit, replaceSave, allowAdmin, start, state, tool } from '../helpers/engine-env.ts';
import { storyContext } from '../../worker/story-context.ts';
import { createDefaultStoryProgress } from '../../src/campaign-types.ts';

/** With a second campaign that opens after the one of the sample world, and another world with its own. */
function sampleEnv() {
  const world = { ...sampleWorld(), revision: 1 };
  for (const locale of Object.values<any>(world.locales)) {
    const [first] = locale.campaigns;
    locale.campaigns.push({ ...first, id: 'next-lamp', order: 2, prerequisiteCampaignIds: [first.id], tasks: [{ ...first.tasks[0], id: 'next-oil', completionFlagKey: 'next-oil-found' }] });
  }
  const other = publishedWorld({ ...companionWorld('elsewhere'), campaigns: world.locales.en.campaigns });
  return createEnv({ world: world.locales.en.metadata as any, worldData: new MemoryKV({ 'worlds:test-bay:published': JSON.stringify(world), ...Object.fromEntries([other]) }) });
}
const ids = (entries: { id: string }[]) => entries.map(({ id }) => id);

test('the context of an area names its own enemies first and then those near the level of the player, with their skills', () => {
  const world = anthromyth();
  const [wolf] = world.enemies;
  world.grimoire = [{ id: 'bite', name: 'Bite', description: '', icon: '', type: 'active', element: 'dark', playerLearnable: false }];
  world.enemies = [1, 9, 6, 5, 20].map((level) => ({ ...wolf!, id: `level-${level}`, level, abilities: ['bite'] }));
  const everyone = world.enemies;
  const area = (encounterEnemyIds: string[]) => ({ ...world.areas[2]!, encounterEnemyIds });
  const game = { player: { level: 6 }, learnedSkills: ['bite'], flags: {}, quests: { activeQuests: [] }, storyProgress: createDefaultStoryProgress() } as any;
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
  const game = { player: { level: 1 }, learnedSkills: [], flags: { 'done-done': true }, quests: { activeQuests: [] }, storyProgress: createDefaultStoryProgress() } as any;
  const { campaigns, current_task } = storyContext(world, world.areas[2]!, game);
  assert.deepEqual(ids(campaigns), ['active', 'here', 'elsewhere']);
  assert.equal(current_task!.id, 'active-task');
  assert.deepEqual(game.storyProgress, createDefaultStoryProgress(), 'reading the context changes nothing');
});

test('the context names what each active quest still needs, and the flag to commit where only the GM can tell', () => {
  const world = anthromyth();
  const objective = (type: string, target: string, count = 1) => ({ id: target, description: `${type} ${target}`, type, target, count });
  const quest = (id: string, objectives: object[], extra: object = {}) => ({ id, name: id, description: id, category: 'side', level: 1, objectives, rewards: [], ...extra });
  world.quests = [
    quest('ask', [objective('talk', 'odo'), objective('talk', 'mira'), objective('collect', 'shell', 2)], { location: 'marsh' }),
    quest('read', [objective('custom', '')], { completionConditions: [{ type: 'flag_set', target: 'page-read' }, { type: 'enemy_defeated', target: 'crab', count: 2 }] }),
    quest('later', [objective('talk', 'odo')]),
  ] as typeof world.quests;
  const game = {
    player: { level: 1 }, learnedSkills: [], inventory: [], flags: { 'talked:mira': true }, storyProgress: createDefaultStoryProgress(),
    quests: { activeQuests: ['ask', 'read'], enemyDefeats: { read: { crab: 1 } } },
  } as any;
  assert.deepEqual(storyContext(world, null, game).active_quests.map(({ id, locationAreaId, missing }) => [id, locationAreaId, missing]), [
    ['ask', 'marsh', [{ completionFlagKey: 'talked:odo' }, { type: 'collect', target: 'shell', count: 2 }]],
    ['read', null, [{ completionFlagKey: 'page-read' }, { type: 'enemy_defeated', target: 'crab', count: 2 }]],
  ]);
  assert.deepEqual(storyContext(world, null, null).active_quests, []);
});

test('the GM gets the current task of the save with the start and can read the whole campaign by its ID', async () => {
  const env = sampleEnv();
  await createSave(env);
  allowAdmin(env);
  const { save } = await state(env);
  const { game } = save!;
  assert.equal((await replaceSave(env, { ...save, game: {
    ...game, currentAreaId: 'harbor', learnedSkills: ['flare'], flags: { ...game.flags, 'oil-found': true },
  } })).status, 200);
  assert.equal((await player(env, 'POST', 'action', { command: 'explore.enter tower', active: null })).status, 200);
  const { context } = await start(env, { area_id: 'tower' });
  await commit(env, 'opening');
  const { campaigns, metadata } = sampleWorld().locales[game.language as 'en' | 'zh'];
  // Without arguments the tool answers for the world, place and language of the save.
  const now = await tool(env, 'anify_get_context');
  assert.deepEqual(now, context);
  assert.deepEqual([now.active_area.id, now.enemies[0].id, now.current_task.id, now.player_skills],
    ['tower', 'wisp', 'light-lamp', [{ id: 'flare', name: metadata.grimoire[0].name }]]);
  assert.deepEqual(await tool(env, 'anify_get_context', { campaign_id: 'dark-lamp' }), { world_id: 'test-bay', language: game.language, campaign: campaigns[0] });
  assert.match((await refusal(env, 'anify_get_context', { campaign_id: 'lamp' })).message, /Unknown campaign_id "lamp".*Available: dark-lamp\./u);
  // Neither a campaign that is still closed nor one of another world.
  assert.match((await refusal(env, 'anify_get_context', { campaign_id: 'next-lamp' })).message, /Available: dark-lamp\./u);
  assert.match((await refusal(env, 'anify_get_context', { world_id: 'elsewhere', campaign_id: 'dark-lamp' })).message, /world the player is in/u);
});

test('Engine takes only the flags of open tasks, one after another, and names those that are open', async () => {
  const env = sampleEnv();
  await createSave(env);
  allowAdmin(env);
  const { save } = await state(env);
  await replaceSave(env, { ...save, game: { ...save!.game, currentAreaId: 'harbor' } });
  assert.equal((await player(env, 'POST', 'action', { command: 'explore.enter marsh', active: null })).status, 200);
  await start(env, { area_id: 'marsh' });
  await commit(env, 'opening');
  const check = async () => (await tool(env, 'roll_check', CHECK)).operation_id;
  const done = async () => (await state(env)).save!.game.storyProgress.completedTaskIds;

  const first = await check();
  for (const extra of [
    { flags: ['lamp-lit'] }, { flags: ['oil-found', 'lamp-lit'] }, { flags: ['next-oil-found'] },
    { choices: [], adventureEnd: { reason: 'completed', flagsSet: ['lamp-lit'] } },
  ]) {
    assert.match((await refuseCommit(env, first, extra)).message, /not a current task\. Current: "find-oil" of campaign "dark-lamp" with the flag "oil-found"\./u);
  }
  assert.deepEqual(await done(), []);
  await commit(env, first, { flags: ['oil-found', 'met-a-crab'] });
  assert.deepEqual(await done(), ['find-oil']);
  // The flag of a completed task changes nothing, so it does not hold up the turn.
  await commit(env, await check(), { flags: ['oil-found', 'lamp-lit'] });
  assert.deepEqual(await done(), ['find-oil', 'light-lamp']);
  // A completed campaign can still be read, and the next one is open now.
  for (const campaign_id of ['dark-lamp', 'next-lamp']) assert.equal((await tool(env, 'anify_get_context', { campaign_id })).campaign.id, campaign_id);
});

test('the context gives the GM what the author wrote about each character, up to a limit and marked as not for the player', async () => {
  const world = { ...sampleWorld(), revision: 1 };
  for (const { metadata } of Object.values(world.locales)) Object.assign(metadata.characters[0], { greeting: 'Two boats are still out.', backstory: '雾'.repeat(401) });
  const env = createEnv({ worldData: new MemoryKV({ 'worlds:test-bay:published': JSON.stringify(world) }) });
  const { characters, characters_note } = await tool(env, 'anify_get_context', { world_id: 'test-bay', language: 'en' });
  assert.deepEqual(characters[0], {
    id: 'keeper', name: 'Keeper', title: '', role: 'npc', location: 'harbor', personality: '',
    description: 'A small bay.', backstory: `${'雾'.repeat(400)}…`, greeting: 'Two boats are still out.',
  });
  assert.deepEqual([characters[1].backstory, characters[1].greeting], ['', '']);
  assert.match(characters_note, /for you alone.*never reveal/u);
});

test('the context names the characters and quests of the current area before the others, of which it holds only the first', async () => {
  const world = { ...sampleWorld(), revision: 1 };
  for (const { metadata } of Object.values(world.locales)) {
    const [person] = metadata.characters;
    metadata.characters = Array.from({ length: 14 }, (_, at) => ({ ...person, id: `person-${at}`, location: at < 12 ? 'harbor' : 'tower' }));
    metadata.quests = Array.from({ length: 14 }, (_, at) => ({ id: `quest-${at}`, name: 'Quest', description: 'Quest', category: 'side', level: 1, objectives: [], rewards: [], ...(at === 13 && { location: 'tower' }) }));
  }
  const env = createEnv({ worldData: new MemoryKV({ 'worlds:test-bay:published': JSON.stringify(world) }) });
  const names = async (area_id: string) => {
    const { characters, quests } = await tool(env, 'anify_get_context', { world_id: 'test-bay', language: 'en', area_id });
    return [ids(characters), ids(quests)];
  };
  const first = (kind: string, count: number) => Array.from({ length: count }, (_, at) => `${kind}-${at}`);
  assert.deepEqual(await names('tower'), [['person-12', 'person-13', ...first('person', 10)], ['quest-13', ...first('quest', 11)]]);
  assert.deepEqual(await names('harbor'), [first('person', 12), first('quest', 12)]);
  assert.deepEqual(await names('marsh'), [first('person', 12), first('quest', 12)]);
});
