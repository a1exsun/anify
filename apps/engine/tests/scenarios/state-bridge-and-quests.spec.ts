import assert from 'node:assert/strict';
import test from 'node:test';

import type { DataProvider, StateStorage } from '../../src/interfaces.ts';
import { GameEngine } from '../../src/engine.ts';
import type { CoreSaveData } from '../../src/types.ts';

class MemoryStateStorage implements StateStorage {
  value: CoreSaveData | null = null;

  load(): CoreSaveData | null {
    return this.value;
  }

  save(data: CoreSaveData): void {
    this.value = JSON.parse(JSON.stringify(data));
  }
}

class QuestWorldProvider implements DataProvider {
  private readonly withRewards: boolean;

  constructor(withRewards = false) {
    this.withRewards = withRewards;
  }
  async listWorlds(): Promise<string[]> {
    return ['alpha'];
  }

  async loadWorldMeta() {
    return {
      id: 'alpha',
      name: 'Alpha World',
      description: 'test world',
      type: 'sandbox' as const,
      available: true,
    };
  }

  async loadWorld() {
    return {
      world: {
        id: 'alpha',
        name: 'Alpha World',
        description: 'test world',
        version: '1',
        type: 'sandbox',
        available: true,
      },
      areas: [
        {
          id: 'town',
          name: 'Town',
          type: 'town',
          mapX: 0,
          mapY: 0,
          icon: 'town',
          dangerLevel: 1,
          connectedAreas: ['forest'],
          unlocked: true,
          realmId: 'realm-alpha',
          regionId: 'region-central',
        },
        {
          id: 'forest',
          name: 'Forest',
          type: 'adventure',
          mapX: 1,
          mapY: 1,
          icon: 'forest',
          dangerLevel: 2,
          connectedAreas: ['town'],
          unlocked: true,
          realmId: 'realm-alpha',
          regionId: 'region-central',
        },
      ],
      realms: [
        {
          id: 'realm-alpha',
          name: 'Alpha Realm',
          description: 'The accessible test realm.',
          icon: 'sun',
          accessible: true,
          defaultAreaId: 'town',
          connectedRealms: ['realm-sealed'],
          requirements: [],
          mapX: 0,
          mapY: 0,
        },
        {
          id: 'realm-sealed',
          name: 'Sealed Realm',
          description: 'A locked test realm.',
          icon: 'lock',
          accessible: false,
          defaultAreaId: null,
          connectedRealms: ['realm-alpha'],
          requirements: ['complete-alpha'],
          mapX: 1,
          mapY: 0,
        },
      ],
      regions: [
        {
          id: 'region-central',
          name: 'Central Region',
          realmId: 'realm-alpha',
          description: 'The starting region.',
          unlocked: true,
          requirements: [],
          defaultAreaId: 'town',
          mapX: 0,
          mapY: 0,
        },
        {
          id: 'region-locked',
          name: 'Locked Region',
          realmId: 'realm-alpha',
          description: 'A locked region.',
          unlocked: false,
          requirements: ['find-key'],
          defaultAreaId: null,
          mapX: 1,
          mapY: 0,
        },
      ],
      characters: [],
      equipment: [],
      items: [],
      quests: [
        {
          id: 'welcome',
          name: 'Welcome',
          description: 'Visit the forest',
          category: 'main',
          level: 1,
          objectives: [
            { id: 'visit-forest', description: 'Visit forest', type: 'explore', target: 'forest', count: 1 },
          ],
          nextQuest: 'meet-scout',
          rewards: this.withRewards ? [{ type: 'exp', amount: 40 }, { type: 'gold', amount: 25 }] : [],
        },
        {
          id: 'meet-scout',
          name: 'Meet Scout',
          description: 'Talk with the scout',
          category: 'side',
          level: 1,
          prerequisites: ['welcome'],
          objectives: [
            { id: 'talk-scout', description: 'Talk to Scout', type: 'talk', target: 'scout', count: 1 },
          ],
          rewards: [],
        },
      ],
      scenes: {},
    } as any;
  }
}

test('canonical adventure actions and GM resolutions advance static quest chains', async () => {
  const storage = new MemoryStateStorage();
  const engine = new GameEngine(new QuestWorldProvider(true), storage);
  await engine.loadWorld('alpha', 'en');

  const save = engine.getSave();
  assert.ok(save);
  assert.deepEqual(save.quests.activeQuests, ['welcome']);
  assert.match(engine.dispatch('quest.active').message, /welcome: Welcome/);
  assert.match(engine.dispatch('quest.info welcome').message, /Welcome \[ACTIVE\]/);
  const initialExp = save.player.exp;
  const initialGold = save.player.gold;

  const enterAdventure = engine.startAdventure('forest');
  assert.equal(enterAdventure.success, true);

  const afterVisit = engine.getSave();
  assert.ok(afterVisit);
  assert.equal(afterVisit.visitedAreas.includes('forest'), true);
  assert.equal(afterVisit.quests.completedQuests.includes('welcome'), true);
  assert.equal(afterVisit.quests.activeQuests.includes('welcome'), false);
  assert.equal(afterVisit.quests.activeQuests.includes('meet-scout'), true);
  assert.match(engine.dispatch('quest.info welcome').message, /Welcome \[COMPLETED\]/);
  assert.match(engine.dispatch('quest.active').message, /meet-scout: Meet Scout/);
  assert.equal(afterVisit.player.exp, initialExp + 40);
  assert.equal(afterVisit.player.gold, initialGold + 25);

  const talk = engine.applyGmResolution({
    type: 'adventure',
    revision: afterVisit.resumeCheckpoint.revision,
    narrative: 'The scout shares the route ahead.',
    choices: ['Continue through the forest', 'Study the scout map', 'Return to the path'],
    flags: ['talked:scout'],
  });
  assert.equal(talk.success, true);
  assert.equal(engine.getSave()!.quests.completedQuests.includes('meet-scout'), true);
  const reloaded = new GameEngine(new QuestWorldProvider(true), storage);
  await reloaded.loadWorld('alpha', 'en');
  assert.equal(reloaded.getSave()!.player.exp, initialExp + 40);
  assert.equal(reloaded.getSave()!.player.gold, initialGold + 25);
  assert.deepEqual(reloaded.getSave()!.quests.completedQuests, ['welcome', 'meet-scout']);
});

test('map commands expose the complete realm, region, and area hierarchy', async () => {
  const engine = new GameEngine(new QuestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('alpha', 'en');

  const worlds = engine.dispatch('map.worlds');
  assert.equal(worlds.success, true);
  assert.match(worlds.message, /alpha: Alpha World \[CURRENT\]/);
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

test('help text honors the loaded save language', async () => {
  const english = new GameEngine(new QuestWorldProvider(), new MemoryStateStorage());
  await english.loadWorld('alpha', 'en');
  assert.match(english.getHelp(), /Global shortcuts \(available in any mode\):/);
  assert.doesNotMatch(english.getHelp(), /任何模式下可用/);

  const chinese = new GameEngine(new QuestWorldProvider(), new MemoryStateStorage());
  await chinese.loadWorld('alpha', 'zh');
  assert.match(chinese.getHelp(), /Global shortcuts \(任何模式下可用\):/);
});

test('death returns to origin town, clears gear and items, and halves gold', async () => {
  const engine = new GameEngine(new QuestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('alpha', 'en');

  const enter = engine.startAdventure('forest');
  assert.equal(enter.success, true);
  const save = engine.getSave()!;
  save.player.maxHp = 100;
  save.player.hp = 1;
  save.player.gold = 121;
  save.inventory = [{ itemId: 'test-item', quantity: 2 } as any];
  save.equippedItems = ['test-item'];

  const death = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'The party falls.',
    choices: [],
    adventureEnd: { reason: 'death' },
  });
  assert.equal(death.success, true);
  assert.equal(save.adventure, null);
  assert.equal(save.currentAreaId, 'town');
  assert.equal(save.player.hp, 30);
  assert.equal(save.player.gold, 60);
  assert.equal(save.narrative.adventureProgress.forest?.completed, false);
  assert.deepEqual(save.inventory, []);
  assert.deepEqual(save.equippedItems, []);
});

test('quest offer commands accept/reject/shelve with server-side state updates', async () => {
  const engine = new GameEngine(new QuestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('alpha', 'en');

  const save = engine.getSave()!;
  save.pendingQuestOffers = [
    {
      id: 'offer-find-herb',
      name: 'Find Herb',
      description: 'Bring a herb from forest.',
      category: 'side',
      giver: 'iris',
      location: 'forest',
      objectives: [{ id: 'obj-1', description: 'Collect herb' }],
      rewards: [{ type: 'gold', amount: 20 }],
      completionConditions: [{ type: 'flag_set', target: 'quest-offer-find-herb-done' }],
    },
    {
      id: 'offer-hunt-wolf',
      name: 'Hunt Wolf',
      description: 'Defeat a wolf in forest.',
      category: 'side',
      giver: 'iris',
      location: 'forest',
      objectives: [{ id: 'obj-1', description: 'Defeat wolf' }],
      rewards: [{ type: 'exp', amount: 50 }],
      completionConditions: [{ type: 'enemy_defeated', target: 'wolf', count: 1 }],
    },
  ];

  const pending = engine.dispatch('quest.active');
  assert.equal(pending.success, true);
  assert.match(pending.message, /=== Pending Quest Offers ===/);
  assert.match(pending.message, /offer-find-herb: Find Herb \[side\]/);
  assert.match(pending.message, /offer-hunt-wolf: Hunt Wolf \[side\]/);

  const shelve = engine.dispatch('quest.offer-shelve offer-find-herb');
  assert.equal(shelve.success, true);
  assert.equal(save.pendingQuestOffers.length, 2);
  assert.equal(save.flags['quest-offer-shelved:offer-find-herb'], true);

  const accept = engine.dispatch('quest.offer-accept offer-find-herb');
  assert.equal(accept.success, true);
  assert.equal(save.dynamicQuests.quests.some((quest) => quest.id === 'offer-find-herb'), true);
  assert.equal(save.dynamicQuests.activeQuestIds.includes('offer-find-herb'), true);
  assert.equal(save.pendingQuestOffers.some((offer) => offer.id === 'offer-find-herb'), false);

  const info = engine.dispatch('quest.info offer-find-herb');
  assert.equal(info.success, true);
  assert.match(info.message, /=== Find Herb \[ACTIVE\] ===/);
  assert.match(info.message, /Giver: iris/);
  assert.match(info.message, /flag_set: quest-offer-find-herb-done/);

  const reject = engine.dispatch('quest.offer-reject offer-hunt-wolf');
  assert.equal(reject.success, true);
  assert.equal(save.pendingQuestOffers.length, 0);
  assert.equal(save.flags['quest-offer-rejected:offer-hunt-wolf'], true);
});

test('dynamic quests auto-complete when GM-set flags satisfy their completion conditions', async () => {
  const engine = new GameEngine(new QuestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('alpha', 'en');

  const save = engine.getSave()!;
  const startingGold = save.player.gold;
  save.pendingQuestOffers = [
    {
      id: 'offer-fix-sigil',
      name: 'Fix Sigil',
      description: 'Restore the damaged forest sigil.',
      category: 'side',
      giver: 'iris',
      location: 'forest',
      objectives: [{ id: 'obj-1', description: 'Stabilize the sigil in the ruins' }],
      rewards: [{ type: 'gold', amount: 35 }],
      completionConditions: [{ type: 'flag_set', target: 'quest-fix-sigil-done' }],
    },
  ];

  const accept = engine.dispatch('quest.offer-accept offer-fix-sigil');
  assert.equal(accept.success, true);
  assert.equal(save.dynamicQuests.activeQuestIds.includes('offer-fix-sigil'), true);
  assert.equal(save.dynamicQuests.completedQuestIds.includes('offer-fix-sigil'), false);
  assert.equal(save.player.gold, startingGold);

  const enter = engine.startAdventure('forest');
  assert.equal(enter.success, true);
  const setFlag = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'The repaired sigil flares back to life.',
    choices: ['Inspect the restored sigil', 'Report to Iris', 'Continue into the ruins'],
    flags: ['quest-fix-sigil-done'],
  });
  assert.equal(setFlag.success, true);
  assert.equal(save.flags['quest-fix-sigil-done'], true);
  assert.equal(save.dynamicQuests.activeQuestIds.includes('offer-fix-sigil'), false);
  assert.equal(save.dynamicQuests.completedQuestIds.includes('offer-fix-sigil'), true);
  assert.equal(save.player.gold, startingGold + 35);
});


test('a quest whose flag was committed before acceptance completes on accept', async () => {
  const engine = new GameEngine(new QuestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('alpha', 'en');
  const save = engine.getSave()!;
  assert.equal(engine.startAdventure('forest').success, true);
  const offered = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'Iris asks you to trace the sigil and you already read its mark.',
    choices: ['A', 'B', 'C'],
    flags: ['sigil-traced'],
    questOffers: [{ id: 'trace-sigil', name: 'Trace Sigil', description: 'Trace the sigil.', rewards: [{ type: 'gold', amount: 11 }], completionConditions: [{ type: 'flag_set', target: 'sigil-traced' }] }],
  });
  assert.equal(offered.success, true);
  const gold = save.player.gold;
  assert.equal(engine.dispatch('quest.offer-accept trace-sigil').success, true);
  assert.deepEqual(save.dynamicQuests.completedQuestIds, ['trace-sigil']);
  assert.equal(save.player.gold, gold + 11);
});

test('normal adventure completion records progress and completes a narrative-condition quest once', async () => {
  const storage = new MemoryStateStorage();
  const engine = new GameEngine(new QuestWorldProvider(), storage);
  await engine.loadWorld('alpha', 'en');
  const save = engine.getSave()!;
  save.pendingQuestOffers = [{
    id: 'finish-forest', name: 'Finish forest', description: 'Finish the adventure.', category: 'side',
    objectives: [{ id: 'finish', description: 'Finish forest.' }],
    rewards: [{ type: 'gold', amount: 43 }],
    completionConditions: [{ type: 'adventure_completed', target: 'forest' }],
  }];
  assert.equal(engine.dispatch('quest.offer-accept finish-forest').success, true);
  assert.equal(engine.startAdventure('forest').success, true);
  assert.equal(save.narrative.adventureProgress.forest?.completed, false);
  const beforeGold = save.player.gold;
  const result = engine.applyGmResolution({
    type: 'adventure', revision: save.resumeCheckpoint.revision,
    narrative: 'The expedition is complete.', choices: [], adventureEnd: { reason: 'completed' },
  });
  assert.equal(result.success, true, result.message);
  assert.equal(save.narrative.adventureProgress.forest?.completed, true);
  assert.ok(save.dynamicQuests.completedQuestIds.includes('finish-forest'));
  assert.equal(save.player.gold, beforeGold + 43);
  const reloaded = new GameEngine(new QuestWorldProvider(), storage);
  await reloaded.loadWorld('alpha', 'en');
  reloaded.dispatch('quest.active');
  assert.equal(reloaded.getSave()!.player.gold, beforeGold + 43);
});

test('empty static quests stay active without rewards while explicit conditions can complete', async () => {
  class EmptyQuestProvider extends QuestWorldProvider {
    override async loadWorld() {
      const world = await super.loadWorld();
      world.quests = [{
        id: 'empty-quest', name: 'Unfinished quest', description: 'No rules yet.',
        category: 'main', level: 1, objectives: [], rewards: [{ type: 'gold', amount: 31 }],
      }];
      return world;
    }
  }
  const engine = new GameEngine(new EmptyQuestProvider(), new MemoryStateStorage());
  await engine.loadWorld('alpha', 'en');
  const save = engine.getSave()!;
  const beforeGold = save.player.gold;
  assert.equal(engine.startAdventure('forest').success, true);
  assert.deepEqual(save.quests.activeQuests, ['empty-quest']);
  assert.deepEqual(save.quests.completedQuests, []);
  assert.equal(save.player.gold, beforeGold);

  engine.getWorld()!.quests[0]!.completionConditions = [{ type: 'flag_set', target: 'empty-quest-ready' }];
  const result = engine.applyGmResolution({
    type: 'adventure', revision: save.resumeCheckpoint.revision,
    narrative: 'The explicit completion event occurs.', choices: ['Continue', 'Observe', 'Wait'],
    flags: ['empty-quest-ready'],
  });
  assert.equal(result.success, true, result.message);
  assert.deepEqual(save.quests.completedQuests, ['empty-quest']);
  assert.equal(save.player.gold, beforeGold + 31);
});
