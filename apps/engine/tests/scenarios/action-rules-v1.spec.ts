import assert from 'node:assert/strict';
import test from 'node:test';

import { GameEngine } from '../../src/engine.ts';
import { grantItem, grantSkill } from '../../src/app/actions/grants.ts';
import type { DataProvider, StateStorage, GameContext } from '../../src/interfaces.ts';
import { buyItem } from '../../src/screens/shop.ts';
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

class RulesWorldProvider implements DataProvider {
  async listWorlds(): Promise<string[]> {
    return ['rules-world'];
  }

  async loadWorldMeta() {
    return {
      id: 'rules-world',
      name: 'Rules World',
      description: 'Structured action rules test world',
      type: 'sandbox' as const,
      available: true,
    };
  }

  async loadWorld() {
    return {
      world: {
        id: 'rules-world',
        name: 'Rules World',
        description: 'Structured action rules test world',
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
          connectedAreas: ['wilds'],
          unlocked: true,
        },
        {
          id: 'wilds',
          name: 'Wilds',
          type: 'adventure',
          mapX: 1,
          mapY: 0,
          icon: 'wilds',
          dangerLevel: 2,
          connectedAreas: ['town'],
          unlocked: true,
        },
      ],
      characters: [],
      equipment: [],
      items: [
        {
          id: 'battle-bomb',
          name: 'Battle Bomb',
          type: 'consumable',
          rarity: 'common',
          icon: 'bomb',
          description: 'Single-target battle item.',
          stackable: true,
          maxStack: 99,
          useAction: {
            target: 'enemy_single',
            conditions: [{ type: 'in_battle' }, { type: 'target_required' }, { type: 'target_alive' }],
            effects: [{ type: 'damage', amount: 12, damageType: 'physical' }],
          },
        },
        {
          id: 'field-tonic',
          name: 'Field Tonic',
          type: 'consumable',
          rarity: 'common',
          icon: 'tonic',
          description: 'Field-only healing item.',
          stackable: true,
          maxStack: 99,
          useAction: {
            target: 'self',
            conditions: [{ type: 'in_field' }],
            effects: [{ type: 'heal', amount: 20 }],
          },
        },
      ],
      quests: [],
      grimoire: [
        {
          id: 'arcane-bolt',
          name: 'Arcane Bolt',
          description: 'Single-target damage skill with MP cost.',
          icon: 'bolt',
          type: 'active',
          element: 'neutral',
          playerLearnable: true,
          action: {
            target: 'enemy_single',
            cooldownTurns: 2,
            conditions: [
              { type: 'in_battle' },
              { type: 'target_required' },
              { type: 'target_alive' },
              { type: 'cooldown_ready' },
              { type: 'resource_enough', resource: 'mp', amount: 10 },
            ],
            effects: [
              { type: 'resource_delta', resource: 'mp', amount: -10 },
              { type: 'damage', amount: 15, damageType: 'magical', includeAttackScaling: true },
            ],
          },
        },
      ],
      enemies: [
        {
          id: 'slime',
          name: 'Slime',
          description: 'A weak slime.',
          level: 1,
          health: 30,
          attributes: {
            strength: 3,
            agility: 2,
            intelligence: 1,
            charisma: 1,
            perception: 1,
          },
          abilities: [],
          drops: [],
          experience: 5,
          gold: 3,
        },
      ],
    } as any;
  }
}

function dataOf(result: { data?: Record<string, unknown> }): Record<string, unknown> {
  return (result.data ?? {}) as Record<string, unknown>;
}

test('battle.show exposes structured availability and battle.skill/battle.item share target validation', async () => {
  const engine = new GameEngine(new RulesWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('rules-world', 'en');

  const save = engine.getSave()!;
  save.inventory = [
    { itemId: 'battle-bomb', quantity: 1 },
    { itemId: 'field-tonic', quantity: 1 },
  ];

  const skillGrant = grantSkill(engine.getWorld()!, save, 'arcane-bolt');
  assert.equal(skillGrant.success, true);

  const enter = engine.startAdventure('wilds');
  assert.equal(enter.success, true);
  const start = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'A slime blocks the path.',
    choices: [],
    battle: { enemyId: 'slime' },
  });
  assert.equal(start.success, true);

  save.player.mp = 0;

  const show = engine.dispatch('battle.show');
  assert.equal(show.success, true);
  const showData = dataOf(show);

  const skills = (showData.skills ?? []) as Array<Record<string, unknown>>;
  const items = (showData.items ?? []) as Array<Record<string, unknown>>;

  const bolt = skills.find((entry) => entry.id === 'arcane-bolt');
  assert.ok(bolt, 'battle.show must include learned active skill');
  assert.equal(bolt?.available, false);
  assert.equal(bolt?.errorCode, 'E_RESOURCE_NOT_ENOUGH');
  assert.deepEqual(engine.dispatch('battle.skill arcane-bolt slime').refusal, { code: 'mpTooLow', need: 10, have: 0 });

  const tonic = items.find((entry) => entry.id === 'field-tonic');
  assert.ok(tonic, 'battle.show must include inventory consumable');
  assert.equal(tonic?.available, false);
  assert.equal(tonic?.errorCode, 'E_INVALID_STATE');

  const skillBadTarget = engine.dispatch('battle.skill arcane-bolt ghost');
  assert.equal(skillBadTarget.success, false);
  assert.equal(dataOf(skillBadTarget).errorCode, 'E_TARGET_NOT_FOUND');
  assert.deepEqual(skillBadTarget.refusal, { code: 'targetGone' });

  const itemBadTarget = engine.dispatch('battle.item battle-bomb ghost');
  assert.equal(itemBadTarget.success, false);
  assert.equal(dataOf(itemBadTarget).errorCode, 'E_TARGET_NOT_FOUND');
  assert.deepEqual(itemBadTarget.refusal, { code: 'targetGone' });

  const bombQty = save.inventory.find((entry) => entry.itemId === 'battle-bomb')?.quantity;
  assert.equal(bombQty, 1, 'failed battle.item must not consume inventory');

  const inventoryUseInBattle = engine.dispatch('inventory.use battle-bomb');
  assert.equal(inventoryUseInBattle.success, false);
  assert.equal(dataOf(inventoryUseInBattle).errorCode, 'E_INVALID_STATE');
});

test('grantItem and shop buy use grant validation with consistent error code + rollback', async () => {
  const engine = new GameEngine(new RulesWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('rules-world', 'en');

  const world = engine.getWorld()!;
  const save = engine.getSave()!;
  const badAdd = grantItem(world, save, 'missing-item', 1);
  assert.equal(badAdd.success, false);
  assert.equal(badAdd.errorCode, 'E_TARGET_NOT_FOUND');

  const goldBefore = save.player.gold;

  const ctx: GameContext = {
    world,
    save,
    worldId: 'rules-world',
    campaigns: [],
  };

  const buy = buyItem(ctx, 'missing-item', '1');
  assert.equal(buy.success, false);
  assert.equal(dataOf(buy).errorCode, 'E_TARGET_NOT_FOUND');
  assert.equal(save.player.gold, goldBefore, 'failed purchases must not charge gold');
});
