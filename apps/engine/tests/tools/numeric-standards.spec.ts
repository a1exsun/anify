import assert from 'node:assert/strict';
import test from 'node:test';

import { numericStandards } from '../../src/balance/numeric-standards.ts';
import { validateNumericWorldContent } from '../../src/balance/validate-numeric-content.ts';
import type { WorldMetadata } from '../../src/types/world-metadata.ts';

function makeValidWorld(): WorldMetadata {
  return {
    world: {
      id: 'numeric-spec-world',
      name: 'Numeric Spec World',
      description: 'World used to validate numeric standards.',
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
        description: 'Starter weapon.',
      },
      {
        id: 'travel-cloak',
        name: 'Travel Cloak',
        type: 'armor',
        rarity: 'common',
        icon: 'cloak',
        level: 1,
        stats: [
          { name: 'DEF', value: 2 },
          { name: 'HP', value: 12 },
        ],
        description: 'Basic defense gear.',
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
          effects: [{ type: 'heal', amount: 25, resource: 'hp' }],
        },
      },
      {
        id: 'mana-potion',
        name: 'Mana Potion',
        type: 'consumable',
        rarity: 'common',
        icon: 'mana',
        description: 'Restores MP.',
        stackable: true,
        maxStack: 99,
        price: 30,
        useAction: {
          target: 'self',
          conditions: [],
          effects: [{ type: 'heal', amount: 20, resource: 'mp' }],
        },
      },
    ],
    quests: [
      {
        id: 'slime-problem',
        name: 'Slime Problem',
        description: 'Clear the road outside town.',
        category: 'side',
        level: 1,
        objectives: [{ id: 'slime', description: 'Defeat a slime', type: 'kill', target: 'slime', count: 1 }],
        rewards: [
          { type: 'exp', amount: 20 },
          { type: 'gold', amount: 15 },
          { type: 'item', id: 'healing-potion', amount: 1 },
        ],
      },
    ],
    scenes: {},
    grimoire: [
      {
        id: 'arcane-bolt',
        name: 'Arcane Bolt',
        description: 'Basic magical damage.',
        icon: 'bolt',
        type: 'active',
        element: 'neutral',
        playerLearnable: true,
        action: {
          target: 'enemy_single',
          cooldownTurns: 1,
          conditions: [{ type: 'resource_enough', resource: 'mp', amount: 5 }],
          effects: [
            { type: 'resource_delta', resource: 'mp', amount: -5 },
            { type: 'damage', amount: 10, damageType: 'magical', includeAttackScaling: true },
          ],
        },
      },
    ],
    enemies: [
      {
        id: 'slime',
        name: 'Slime',
        description: 'Tiny nuisance.',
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
        drops: [{ itemId: 'healing-potion', chance: 1 }],
        experience: 25,
        gold: 10,
      },
    ],
  };
}

test('numeric standards expose coherent defaults and ranges', () => {
  assert.equal(numericStandards.playerDefaults.level, 1);
  assert.equal(numericStandards.playerDefaults.exp, 0);
  assert.ok(Number.isInteger(numericStandards.playerDefaults.hp));
  assert.ok(Number.isInteger(numericStandards.playerDefaults.mp));
  assert.ok(Number.isInteger(numericStandards.playerDefaults.gold));

  assert.ok(numericStandards.equipment.canonicalStats.includes('ATK'));
  assert.ok(numericStandards.equipment.canonicalStats.includes('DEF'));
  assert.ok(numericStandards.equipment.canonicalStats.includes('HP'));
  assert.ok(numericStandards.equipment.canonicalStats.includes('MP'));
  assert.ok(numericStandards.equipment.canonicalStats.includes('SPD'));
  assert.ok(numericStandards.equipment.canonicalStats.includes('CRIT'));

  assert.ok(numericStandards.formulas.sellRatio > 0 && numericStandards.formulas.sellRatio < 1);
  assert.ok(numericStandards.formulas.basicDamageVariance > 0 && numericStandards.formulas.basicDamageVariance < 1);
  assert.ok(numericStandards.formulas.actionDamageVariance > 0 && numericStandards.formulas.actionDamageVariance < 1);

  assert.ok(numericStandards.ranges.quest.level.min <= 1);
  assert.ok(numericStandards.ranges.quest.level.max >= 1);
  assert.equal(numericStandards.ranges.item.price.min, 1);
  assert.ok(numericStandards.ranges.enemy.health.min > 0);
});

test('numeric validator accepts canonical content including the gem economy', () => {
  const result = validateNumericWorldContent(makeValidWorld());

  assert.deepEqual(result.issues, []);
});

test('numeric validator rejects out-of-range content and unsupported v1 numeric keys', () => {
  const world = makeValidWorld();
  world.enemies![0]!.health = -5;
  world.quests[0]!.rewards[0]!.amount = -20;
  world.items[0]!.price = -1;
  world.items[0]!.useAction!.effects = [{ type: 'heal', amount: -5, resource: 'hp' }];
  world.equipment[0]!.stats = [{ name: 'LUCK', value: 99 }];

  const result = validateNumericWorldContent(world);
  const errors = result.issues.filter((issue) => issue.severity === 'error');

  assert.ok(errors.some((issue) => issue.path.includes('enemies') && /health/i.test(issue.message)));
  assert.ok(errors.some((issue) => issue.path.includes('quests') && /reward/i.test(issue.message)));
  assert.ok(errors.some((issue) => issue.path.includes('items') && /price/i.test(issue.message)));
  assert.ok(errors.some((issue) => issue.path.includes('items') && /heal/i.test(issue.message)));
  assert.ok(errors.some((issue) => issue.path.includes('equipment') && /unsupported stat/i.test(issue.message)));
});

test('world equipment cannot carry player equipment state, including false', () => {
  for (const equipped of [true, false]) {
    const world = makeValidWorld();
    Object.assign(world.equipment[0], { equipped });
    assert.ok(validateNumericWorldContent(world).issues.some((issue) => issue.path === 'equipment[0].equipped'));
  }
});
