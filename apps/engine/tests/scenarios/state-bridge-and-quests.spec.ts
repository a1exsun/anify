import assert from 'node:assert/strict';
import test from 'node:test';

import { applyRewards } from '../../src/quest-engine.ts';
import type { WorldMetadata } from '@anify/module-contract';
import { area, createEngine, gameWorld, MemoryStateStorage, resolveTurn } from '../helpers/game-engine.ts';

const inRegion = { realmId: 'realm-alpha', regionId: 'region-central' };

function questWorld(change: Partial<WorldMetadata> = {}): WorldMetadata {
  return gameWorld({
    areas: [area('town', 'town', ['forest'], { name: 'Town', ...inRegion }), area('forest', 'adventure', ['town'], { name: 'Forest', ...inRegion })],
    realms: [
      { id: 'realm-alpha', name: 'Alpha Realm', accessible: true, defaultAreaId: 'town', connectedRealms: ['realm-sealed'], requirements: [] },
      { id: 'realm-sealed', name: 'Sealed Realm', accessible: false, defaultAreaId: null, connectedRealms: ['realm-alpha'], requirements: ['complete-alpha'] },
    ],
    regions: [
      { id: 'region-central', name: 'Central Region', realmId: 'realm-alpha', unlocked: true, requirements: [], defaultAreaId: 'town' },
      { id: 'region-locked', name: 'Locked Region', realmId: 'realm-alpha', unlocked: false, requirements: ['find-key'], defaultAreaId: null },
    ],
    quests: [
      {
        id: 'welcome', name: 'Welcome', description: 'Visit the forest', category: 'main', level: 1, nextQuest: 'meet-scout',
        objectives: [{ id: 'visit-forest', description: 'Visit forest', type: 'explore', target: 'forest', count: 1 }],
        rewards: [{ type: 'exp', amount: 40 }, { type: 'gold', amount: 25 }],
      },
      {
        id: 'meet-scout', name: 'Meet Scout', description: 'Talk with the scout', category: 'side', level: 1, prerequisites: ['welcome'],
        objectives: [{ id: 'talk-scout', description: 'Talk to Scout', type: 'talk', target: 'scout', count: 1 }], rewards: [],
      },
    ],
    ...change,
  } as unknown as Partial<WorldMetadata>);
}

/** A pending side quest that completes on one condition. */
const offer = (id: string, completionCondition: object, reward: object) => ({
  id, name: id, description: id, category: 'side', giver: 'iris', location: 'forest',
  objectives: [{ id: 'only', description: id }], rewards: [reward], completionConditions: [completionCondition],
}) as never;

test('entering an area and GM flags advance the static quest chain, and its rewards survive a reload once', async () => {
  const storage = new MemoryStateStorage();
  const engine = await createEngine(questWorld(), { storage });
  const save = engine.getSave()!;
  assert.deepEqual(save.quests.activeQuests, ['welcome']);
  assert.match(engine.dispatch('quest.active').message, /welcome: Welcome/);
  assert.match(engine.dispatch('quest.info welcome').message, /Welcome \[ACTIVE\]/);
  const { exp, gold } = save.player;

  assert.equal(engine.startAdventure('forest').success, true);
  assert.ok(save.visitedAreas.includes('forest'));
  assert.deepEqual([save.quests.completedQuests, save.quests.activeQuests], [['welcome'], ['meet-scout']]);
  assert.match(engine.dispatch('quest.info welcome').message, /Welcome \[COMPLETED\]/);
  assert.match(engine.dispatch('quest.active').message, /meet-scout: Meet Scout/);
  assert.equal(resolveTurn(engine, { flags: ['talked:scout'] }).success, true);

  const reloaded = (await createEngine(questWorld(), { storage })).getSave()!;
  assert.deepEqual([reloaded.player.exp, reloaded.player.gold], [exp + 40, gold + 25]);
  assert.deepEqual(reloaded.quests.completedQuests, ['welcome', 'meet-scout']);
});

test('side quests begin by themselves beside the one main quest, but not before what leads to them', async () => {
  const quest = (id: string, category: string, target: string, extra: object = {}) => ({
    id, name: id, description: id, category, level: 1, rewards: [], objectives: [{ id: 'talk', description: id, type: 'talk', target, count: 1 }], ...extra,
  });
  const engine = await createEngine(questWorld({ quests: [
    quest('free', 'side', 'iris', { nextQuest: 'led-to' }), quest('led-to', 'side', 'nobody'),
    quest('first', 'main', 'scout'), quest('second', 'main', 'smith'), quest('after-first', 'side', 'nobody', { prerequisites: ['first'] }),
  ] as never }));
  const quests = () => engine.getSave()!.quests;
  assert.deepEqual(quests().activeQuests, ['free', 'first']);
  engine.startAdventure('forest');
  // An open side quest does not hold up the story.
  resolveTurn(engine, { flags: ['talked:scout'] });
  assert.deepEqual(quests().activeQuests, ['free', 'second', 'after-first']);
  resolveTurn(engine, { flags: ['talked:iris'] });
  assert.deepEqual([quests().activeQuests, quests().completedQuests], [['second', 'after-first', 'led-to'], ['first', 'free']]);
});

test('map commands expose the complete realm, region, and area hierarchy', async () => {
  const engine = await createEngine(questWorld());

  const worlds = engine.dispatch('map.worlds');
  assert.equal(worlds.success, true);
  assert.match(worlds.message, /test-world: Test World \[CURRENT\]/);
  assert.match(worlds.message, /Alpha Realm.*\[HERE\]/);
  assert.match(worlds.message, /Sealed Realm.*\[LOCKED\]/);

  const realms = engine.dispatch('map.realms');
  assert.match(realms.message, /Alpha Realm.*2 regions, 2 locations/);
  assert.match(realms.message, /Sealed Realm.*complete-alpha/);

  const regions = engine.dispatch('map.regions realm-alpha');
  assert.equal(regions.success, true);
  assert.match(regions.message, /region-central: Central Region/);
  assert.match(regions.message, /region-locked: Locked Region \[LOCKED\]/);
  assert.equal(engine.dispatch('map.regions realm-sealed').success, false);
  assert.equal(engine.dispatch('map.regions missing-realm').success, false);

  const regionMap = engine.dispatch('map.show region-central');
  assert.match(regionMap.message, /town: Town.*\[HERE\]/);
  assert.match(regionMap.message, /forest: Forest.*\(unexplored\)/);
  assert.equal(engine.dispatch('map.show region-locked').success, false);
  assert.equal(engine.dispatch('map.show missing-region').success, false);

  assert.match(engine.dispatch('map.info realm-alpha').message, /Connected realms: realm-sealed/);
  assert.match(engine.dispatch('map.info region-central').message, /Locations: Town, Forest/);
  assert.match(engine.dispatch('map.info forest').message, /Realm: Alpha Realm/);
  assert.match(engine.dispatch('map.info').message, /areaId\|regionId\|realmId/);
  assert.match(engine.dispatch('map.info nowhere').message, /area, region, or realm/);
});

test('death returns to origin town, clears gear and items, and halves gold', async () => {
  const engine = await createEngine(questWorld());
  assert.equal(engine.startAdventure('forest').success, true);
  const save = engine.getSave()!;
  Object.assign(save.player, { maxHp: 100, hp: 1, gold: 121 });
  save.inventory = [{ itemId: 'test-item', quantity: 2 }];
  save.equippedItems = ['test-item'];
  assert.equal(resolveTurn(engine, { choices: [], adventureEnd: { reason: 'death' } }).success, true);
  assert.deepEqual([save.adventure, save.currentAreaId], [null, 'town']);
  assert.deepEqual([save.player.hp, save.player.gold], [30, 60]);
  assert.equal(save.narrative.adventureProgress.forest?.completed, false);
  assert.deepEqual([save.inventory, save.equippedItems], [[], []]);
});

test('a pending quest offer can be shelved, accepted or rejected', async () => {
  const engine = await createEngine(questWorld());
  const save = engine.getSave()!;
  save.pendingQuestOffers = [
    offer('find-herb', { type: 'flag_set', target: 'herb-found' }, { type: 'gold', amount: 20 }),
    offer('hunt-wolf', { type: 'enemy_defeated', target: 'wolf', count: 1 }, { type: 'exp', amount: 50 }),
  ];
  assert.match(engine.dispatch('quest.active').message, /=== Pending Quest Offers ===[\s\S]*find-herb \[side\][\s\S]*hunt-wolf \[side\]/);

  assert.equal(engine.dispatch('quest.offer-shelve find-herb').success, true);
  assert.equal(save.pendingQuestOffers.length, 2);
  assert.equal(save.flags['quest-offer-shelved:find-herb'], true);

  assert.equal(engine.dispatch('quest.offer-accept find-herb').success, true);
  assert.deepEqual(save.dynamicQuests.activeQuestIds, ['find-herb']);
  assert.deepEqual(save.pendingQuestOffers.map(({ id }) => id), ['hunt-wolf']);
  assert.match(engine.dispatch('quest.info find-herb').message, /=== find-herb \[ACTIVE\] ===[\s\S]*Giver: iris[\s\S]*flag_set: herb-found/);

  assert.equal(engine.dispatch('quest.offer-reject hunt-wolf').success, true);
  assert.deepEqual(save.pendingQuestOffers, []);
  assert.equal(save.flags['quest-offer-rejected:hunt-wolf'], true);
});

test('an accepted quest completes and pays when its flag is set, also when the flag came first', async () => {
  for (const flagFirst of [false, true]) {
    const engine = await createEngine(questWorld());
    const save = engine.getSave()!;
    assert.equal(engine.startAdventure('forest').success, true);
    const { gold } = save.player;
    const questOffers = [offer('trace-sigil', { type: 'flag_set', target: 'sigil-traced' }, { type: 'gold', amount: 35 })];
    assert.equal(resolveTurn(engine, { questOffers, ...(flagFirst ? { flags: ['sigil-traced'] } : {}) }).success, true);
    assert.equal(engine.dispatch('quest.offer-accept trace-sigil').success, true);
    if (!flagFirst) {
      assert.deepEqual([save.dynamicQuests.activeQuestIds, save.player.gold], [['trace-sigil'], gold]);
      assert.equal(resolveTurn(engine, { flags: ['sigil-traced'] }).success, true);
    }
    assert.deepEqual([save.dynamicQuests.activeQuestIds, save.dynamicQuests.completedQuestIds], [[], ['trace-sigil']]);
    assert.equal(save.player.gold, gold + 35);
  }
});

test('normal adventure completion records progress and completes a narrative-condition quest once', async () => {
  const storage = new MemoryStateStorage();
  const engine = await createEngine(questWorld(), { storage });
  const save = engine.getSave()!;
  save.pendingQuestOffers = [offer('finish-forest', { type: 'adventure_completed', target: 'forest' }, { type: 'gold', amount: 43 })];
  assert.equal(engine.dispatch('quest.offer-accept finish-forest').success, true);
  assert.equal(engine.startAdventure('forest').success, true);
  assert.equal(save.narrative.adventureProgress.forest?.completed, false);
  const { gold } = save.player;
  assert.equal(resolveTurn(engine, { choices: [], adventureEnd: { reason: 'completed' } }).success, true);
  assert.equal(save.narrative.adventureProgress.forest?.completed, true);
  assert.ok(save.dynamicQuests.completedQuestIds.includes('finish-forest'));
  assert.equal(save.player.gold, gold + 43);
  const reloaded = await createEngine(questWorld(), { storage });
  reloaded.dispatch('quest.active');
  assert.equal(reloaded.getSave()!.player.gold, gold + 43);
});

test('empty static quests stay active without rewards while explicit conditions can complete', async () => {
  const engine = await createEngine(questWorld({ quests: [{
    id: 'empty-quest', name: 'Unfinished quest', description: 'No rules yet.', category: 'main', level: 1, objectives: [], rewards: [{ type: 'gold', amount: 31 }],
  }] }));
  const save = engine.getSave()!;
  const { gold } = save.player;
  assert.equal(engine.startAdventure('forest').success, true);
  assert.deepEqual([save.quests.activeQuests, save.quests.completedQuests, save.player.gold], [['empty-quest'], [], gold]);

  engine.getWorld()!.quests[0]!.completionConditions = [{ type: 'flag_set', target: 'empty-quest-ready' }];
  assert.equal(resolveTurn(engine, { flags: ['empty-quest-ready'] }).success, true);
  assert.deepEqual([save.quests.completedQuests, save.player.gold], [['empty-quest'], gold + 31]);
});

test('experience of quests and of GM turns levels the player up, restores health and teaches skills', async () => {
  const skill = { description: '', icon: '', type: 'active', element: 'neutral', playerLearnable: true } as const;
  const engine = await createEngine(questWorld({ quests: [], grimoire: [{ ...skill, id: 'second', name: 'Second', learnLevel: 2 }, { ...skill, id: 'third', name: 'Third', learnLevel: 3 }] }));
  const save = engine.getSave()!;
  Object.assign(save.player, { exp: 55, hp: 25, mp: 10 });
  assert.deepEqual(applyRewards([{ type: 'exp', amount: 15 }], save, engine.getWorld()!), ['+15 EXP', 'Level up! Now level 2. (HP+10, MP+5)', 'Learned skill: Second']);
  const stats = () => { const { exp, level, maxHp, maxMp, hp, mp } = save.player; return { exp, level, maxHp, maxMp, hp, mp }; };
  assert.deepEqual(stats(), { exp: 70, level: 2, maxHp: 110, maxMp: 55, hp: 110, mp: 55 });

  Object.assign(save.player, { exp: 160, hp: 30, mp: 20 });
  assert.equal(engine.startAdventure('forest').success, true);
  assert.equal(resolveTurn(engine, { ruleDelta: { player: { exp: 10 }, inventory: [], flags: [] } }).success, true);
  assert.deepEqual(stats(), { exp: 170, level: 3, maxHp: 120, maxMp: 60, hp: 120, mp: 60 });
  assert.deepEqual(save.learnedSkills, ['second', 'third']);
});
