import assert from 'node:assert/strict';
import test from 'node:test';

import { GameEngine } from '../../src/engine.ts';
import { grantItem } from '../../src/app/actions/grants.ts';
import type { DataProvider, StateStorage, GameContext } from '../../src/interfaces.ts';
import { initBattle } from '../../src/combat-engine.ts';
import { applyRewards } from '../../src/quest-engine.ts';
import { buyItem, sellItem } from '../../src/screens/shop.ts';
import type { CoreSaveData } from '../../src/types.ts';
import { validateNumericWorldContent } from '../../src/balance/validate-numeric-content.ts';
import { validateNumericSaveState } from '../helpers/numeric-validation.ts';

class MemoryStateStorage implements StateStorage {
  value: CoreSaveData | null = null;

  load(): CoreSaveData | null {
    return this.value;
  }

  save(data: CoreSaveData): void {
    this.value = JSON.parse(JSON.stringify(data));
  }
}

class NumericGoldenPathProvider implements DataProvider {
  async listWorlds(): Promise<string[]> {
    return ['numeric-golden'];
  }

  async loadWorldMeta() {
    return {
      id: 'numeric-golden',
      name: 'Numeric Golden',
      description: 'Story-independent numeric standards fixture.',
      type: 'sandbox' as const,
      available: true,
    };
  }

  async loadWorld() {
    return {
      world: {
        id: 'numeric-golden',
        name: 'Numeric Golden',
        description: 'Story-independent numeric standards fixture.',
        version: '1',
        type: 'sandbox',
        available: true,
      },
      areas: [
        {
          id: 'town',
          name: 'Town',
          type: 'town',
          shopItemIds: ['healing-potion'],
          mapX: 0,
          mapY: 0,
          icon: 'town',
          dangerLevel: 1,
          connectedAreas: ['road'],
          unlocked: true,
        },
        {
          id: 'road',
          name: 'Road',
          type: 'adventure',
          mapX: 1,
          mapY: 0,
          icon: 'road',
          dangerLevel: 1,
          connectedAreas: ['town'],
          unlocked: true,
        },
      ],
      characters: [],
      equipment: [
        {
          id: 'iron-sword',
          name: 'Iron Sword',
          type: 'weapon',
          rarity: 'common',
          icon: 'sword',
          level: 1,
          stats: [{ name: 'ATK', value: 4 }],
          description: 'Basic ATK upgrade.',
        },
      ],
      items: [
        {
          id: 'healing-potion',
          name: 'Healing Potion',
          type: 'consumable',
          rarity: 'common',
          icon: 'potion',
          description: 'Restores HP.',
          stackable: true,
          maxStack: 99,
          price: 25,
          useAction: {
            target: 'self',
            conditions: [],
            effects: [{ type: 'heal', amount: 30, resource: 'hp' }],
          },
        },
      ],
      quests: [],
      scenes: {},
      enemies: [
        {
          id: 'slime',
          name: 'Slime',
          description: 'Test enemy.',
          level: 1,
          health: 18,
          attributes: {
            strength: 3,
            agility: 2,
            intelligence: 1,
            charisma: 1,
            perception: 1,
          },
          abilities: [],
          drops: [],
          experience: 120,
          gold: 20,
        },
      ],
    } as any;
  }
}

function withDeterministicRandom<T>(callback: () => T): T {
  const original = Math.random;
  Math.random = () => 0.5;
  try {
    return callback();
  } finally {
    Math.random = original;
  }
}

test('numeric standards golden path covers equip, healing, battle rewards, buy/sell, and final save validation', async () => {
  const provider = new NumericGoldenPathProvider();
  const engine = new GameEngine(provider, new MemoryStateStorage());
  const load = await engine.loadWorld('numeric-golden', 'en');
  assert.equal(load.success, true);

  const world = engine.getWorld()!;
  const initialValidation = validateNumericWorldContent(world);
  assert.equal(initialValidation.issues.filter((issue) => issue.severity === 'error').length, 0);

  const save = engine.getSave()!;
  const baselineBattle = withDeterministicRandom(() => initBattle(world.enemies![0]!, save, 'road'));

  const grantWeapon = grantItem(world, save, 'iron-sword', 1);
  assert.equal(grantWeapon.success, true);
  const equipWeapon = engine.dispatch('character.equip iron-sword');
  assert.equal(equipWeapon.success, true);

  const boostedBattle = withDeterministicRandom(() => initBattle(world.enemies![0]!, save, 'road'));
  assert.ok(boostedBattle.playerCombatant.attack > baselineBattle.playerCombatant.attack);

  const grantPotion = grantItem(world, save, 'healing-potion', 1);
  assert.equal(grantPotion.success, true);
  save.player.hp = Math.max(1, save.player.maxHp - 20);
  const heal = engine.dispatch('inventory.use healing-potion');
  assert.equal(heal.success, true);
  assert.ok(save.player.hp <= save.player.maxHp);
  assert.ok(save.player.hp >= save.player.maxHp - 20);

  const enterAdventure = engine.startAdventure('road');
  assert.equal(enterAdventure.success, true);
  const startBattle = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'A slime challenges the party.',
    choices: [],
    battle: { enemyId: 'slime' },
  });
  assert.equal(startBattle.success, true);
  const battleResult = withDeterministicRandom(() => engine.dispatch('battle.attack slime'));
  assert.equal(battleResult.success, true);
  assert.equal(save.battleState, null, 'battle should resolve against the low-health golden enemy');
  assert.ok(save.player.exp >= 120);
  assert.ok(save.player.gold >= 520);
  assert.ok(save.player.level >= 2, 'victory should trigger the level curve');

  const ctx: GameContext = {
    world,
    save,
    worldId: 'numeric-golden',
    campaigns: [],
  };

  // Purchase after returning to the town whose catalog lists the potion.
  save.currentAreaId = 'town';
  const goldBeforeBuy = save.player.gold;
  const buy = buyItem(ctx, 'healing-potion', '1');
  assert.equal(buy.success, true);
  assert.equal(save.player.gold, goldBeforeBuy - 25);

  const potionEntry = save.inventory.find((entry) => entry.itemId === 'healing-potion');
  assert.ok(potionEntry, 'potion should be present after purchase');

  const goldBeforeSell = save.player.gold;
  const sell = sellItem(ctx, 'healing-potion', '1');
  assert.equal(sell.success, true);
  assert.equal(save.player.gold, goldBeforeSell + 12);

  const finalValidation = validateNumericSaveState(save);
  assert.equal(finalValidation.issues.filter((issue) => issue.severity === 'error').length, 0);
});

test('quest and adventure experience rewards use the same level progression as battle rewards', async () => {
  const engine = new GameEngine(new NumericGoldenPathProvider(), new MemoryStateStorage());
  const load = await engine.loadWorld('numeric-golden', 'en');
  assert.equal(load.success, true);

  const world = engine.getWorld()!;
  const save = engine.getSave()!;
  save.player.exp = 90;
  save.player.hp = 25;
  save.player.mp = 10;

  const questRewards = applyRewards([{ type: 'exp', amount: 15 }], save, world);
  assert.deepEqual(questRewards, [
    '+15 EXP',
    'Level up! Now level 2. (HP+10, MP+5)',
  ]);
  assert.equal(save.player.exp, 105);
  assert.equal(save.player.level, 2);
  assert.equal(save.player.maxHp, 110);
  assert.equal(save.player.maxMp, 55);
  assert.equal(save.player.hp, 110);
  assert.equal(save.player.mp, 55);

  save.player.exp = 195;
  save.player.hp = 30;
  save.player.mp = 20;
  const enter = engine.startAdventure('road');
  assert.equal(enter.success, true);
  const resolution = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'The road yields a decisive breakthrough.',
    choices: ['Continue forward', 'Inspect the trail', 'Return to town'],
    ruleDelta: {
      player: { exp: 10 },
      inventory: [],
      flags: ['road-breakthrough'],
    },
  });
  assert.equal(resolution.success, true);
  assert.equal(save.player.exp, 205);
  assert.equal(save.player.level, 3);
  assert.equal(save.player.maxHp, 120);
  assert.equal(save.player.maxMp, 60);
  assert.equal(save.player.hp, 120);
  assert.equal(save.player.mp, 60);
});
