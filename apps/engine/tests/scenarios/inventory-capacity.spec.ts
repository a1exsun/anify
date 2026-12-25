import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultSave } from '../../src/types.ts';
import { grantItem } from '../../src/app/actions/grants.ts';
import { inventoryQuantity } from '../../src/app/actions/inventory.ts';
import { inventoryScreen } from '../../src/screens/inventory.ts';
import { buyItem, sellItem } from '../../src/screens/shop.ts';
import { evaluateCondition } from '../../src/quest-engine.ts';
import type { WorldMetadata } from '../../src/types/world-metadata.ts';

function fixture() {
  const world = {
    items: [
      { id: 'potion', name: 'Potion', description: '', type: 'consumable', stackable: true, maxStack: 100, price: 1 },
      { id: 'relic', name: 'Relic', description: '', type: 'quest', stackable: false, maxStack: 100, price: 1 },
    ],
    equipment: [{ id: 'sword', name: 'Sword', description: '', type: 'weapon' }],
    areas: [{ id: 'town', type: 'town', shopItemIds: ['potion', 'relic'] }],
  } as unknown as WorldMetadata;
  const save = createDefaultSave('test', 'town', 'en');
  save.player.gold = 100000;
  return { world, save, worldId: 'test' };
}

test('stackable grants fill 100-unit slots; equipment and nonstackable items use one slot each', () => {
  const { world, save } = fixture();
  grantItem(world, save, 'potion', 201);
  assert.deepEqual(save.inventory.map((entry) => entry.quantity), [100, 100, 1]);
  grantItem(world, save, 'potion', 99);
  assert.deepEqual(save.inventory.map((entry) => entry.quantity), [100, 100, 100]);
  grantItem(world, save, 'relic', 2);
  grantItem(world, save, 'sword', 2);
  assert.deepEqual(save.inventory.slice(3).map((entry) => entry.quantity), [1, 1, 1, 1]);
  assert.equal(grantItem(world, save, 'missing-item', 1).errorCode, 'E_TARGET_NOT_FOUND');
});

test('full inventory preserves overflow and claims only what fits without duplication', () => {
  const ctx = fixture();
  grantItem(ctx.world, ctx.save, 'potion', 10050);
  assert.equal(ctx.save.inventory.length, 100);
  assert.equal(inventoryQuantity(ctx.save.inventory, 'potion'), 10000);
  assert.equal(ctx.save.pendingInventory?.[0].quantity, 50);
  const full = structuredClone(ctx.save);
  assert.deepEqual(inventoryScreen.execute(ctx, 'claim', []).refusal, { code: 'inventoryFull' });
  assert.deepEqual(ctx.save, full);
  inventoryScreen.execute(ctx, 'drop', ['potion', '25']);
  assert.equal(inventoryScreen.execute(ctx, 'claim', []).success, true);
  assert.equal(ctx.save.pendingInventory?.[0].quantity, 25);
  inventoryScreen.execute(ctx, 'drop', ['potion', '125']);
  inventoryScreen.execute(ctx, 'claim', []);
  assert.deepEqual(ctx.save.pendingInventory, []);
  assert.equal(inventoryQuantity(ctx.save.inventory, 'potion'), 9900);
  assert.deepEqual(inventoryScreen.execute(ctx, 'claim', []).refusal, { code: 'nothingToClaim' });
});

test('purchases reject insufficient space atomically, including existing stack space', () => {
  const ctx = fixture();
  grantItem(ctx.world, ctx.save, 'relic', 99);
  grantItem(ctx.world, ctx.save, 'potion', 99);
  const before = structuredClone(ctx.save);
  assert.equal(buyItem(ctx, 'potion', '2').success, false);
  assert.deepEqual(ctx.save, before);
  assert.equal(buyItem(ctx, 'potion', '1').success, true);
  assert.equal(ctx.save.player.gold, before.player.gold - 1);
  assert.equal(ctx.save.pendingInventory, undefined);
});

test('selling and dropping span stacks, and quests count all occupied stacks', () => {
  const ctx = fixture();
  grantItem(ctx.world, ctx.save, 'potion', 250);
  assert.equal(evaluateCondition({ type: 'item_acquired', target: 'potion', count: 250 }, ctx.save.player, ctx.save.inventory), true);
  assert.equal(sellItem(ctx, 'potion', '150').success, true);
  assert.equal(inventoryQuantity(ctx.save.inventory, 'potion'), 100);
  inventoryScreen.execute(ctx, 'drop', ['potion']);
  assert.equal(ctx.save.inventory.length, 0);
});

test('using the last item in one stack preserves every other stack', () => {
  const ctx = fixture();
  ctx.world.items[0].useAction = { target: 'self', conditions: [], effects: [{ type: 'heal', amount: 20, resource: 'hp' }] };
  ctx.save.player.hp = 1;
  grantItem(ctx.world, ctx.save, 'potion', 101);
  inventoryScreen.execute(ctx, 'drop', ['potion', '99']);
  assert.deepEqual(ctx.save.inventory.map((entry) => entry.quantity), [1, 1]);
  assert.equal(inventoryScreen.execute(ctx, 'use', ['potion']).success, true);
  assert.equal(ctx.save.player.hp, 21);
  assert.equal(inventoryQuantity(ctx.save.inventory, 'potion'), 1);
  assert.equal(ctx.save.inventory.length, 1);
});
