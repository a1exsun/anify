import assert from 'node:assert/strict';
import test from 'node:test';

import { grantExperience, grantItem } from '../../src/app/actions/grants.ts';
import { INVENTORY_SLOT_LIMIT } from '../../src/app/actions/inventory.ts';
import { initBattle } from '../../src/combat-engine.ts';
import { evaluateCondition } from '../../src/quest-engine.ts';
import type { Refusal } from '../../src/refusal.ts';
import { area, consumable, createEngine as startEngine, gameWorld, withRandom } from '../helpers/game-engine.ts';

const weapon = (id: string) => ({ id, name: id, type: 'weapon', rarity: 'common', icon: 'sword', level: 1, stats: [{ name: 'ATK', value: 3 }], description: '' }) as const;

const createEngine = () => startEngine(gameWorld({
  starterKit: { enabled: true, grants: [{ itemId: 'starter-sword', quantity: 1 }] },
  areas: [area('town', 'town', [], { shopItemIds: ['healing-potion'] })],
  equipment: [weapon('starter-sword'), weapon('steel-broadsword'), { ...weapon('robe'), type: 'armor', stats: [{ name: 'HP', value: 30 }, { name: 'MP', value: 40 }] }, { ...weapon('curse'), stats: [{ name: 'HP', value: -200 }, { name: 'MP', value: -200 }] }],
  items: [
    consumable('healing-potion', { price: 25, useAction: { target: 'self', conditions: [], effects: [{ type: 'heal', amount: 20, resource: 'hp' }] } }),
    consumable('elixir', { useAction: { target: 'self', conditions: [], effects: [{ type: 'heal', amount: 999, resource: 'hp' }, { type: 'heal', amount: 999, resource: 'mp' }] } }),
    consumable('sealed-tonic'),
    consumable('oath-tonic', { useAction: { target: 'self', effects: [{ type: 'heal', amount: 20 }],
      conditions: [{ type: 'flag_required', flag: 'oath-sworn' }, { type: 'stat_compare', stat: 'level', operator: '>=', value: 3 }] } }),
  ],
}));

test('starter grants remain unequipped until owned equipment is explicitly equipped and reflected in stats', async () => {
  const engine = await createEngine();

  const save = engine.getSave()!;
  assert.deepEqual(
    save.inventory.map((entry) => ({ itemId: entry.itemId, quantity: entry.quantity })),
    [{ itemId: 'starter-sword', quantity: 1 }],
  );
  assert.deepEqual(save.equippedItems ?? [], []);

  const beforeEquip = engine.dispatch('character.show');
  assert.match(beforeEquip.message, /EXP: 0\/70/);
  assert.match(beforeEquip.message, /ATK: 16  DEF: 7  SPD: 11/);
  assert.match(beforeEquip.message, /CRIT: 0%  EVA: 0%  RES: 0%/);

  const equipOwned = engine.dispatch('character.equip starter-sword');
  assert.equal(equipOwned.success, true);
  assert.deepEqual(engine.getSave()!.equippedItems, ['starter-sword']);

  const afterEquip = engine.dispatch('character.show');
  assert.match(afterEquip.message, /ATK: 19  DEF: 7  SPD: 11/);

  const inventory = engine.dispatch('inventory.show');
  assert.match(inventory.message, /starter-sword: starter-sword x1 \[equipment\/weapon\] \[equipped\]/);

  const unequip = engine.dispatch('character.unequip starter-sword');
  assert.equal(unequip.success, true);
  assert.deepEqual(engine.getSave()!.equippedItems, []);
  assert.match(engine.dispatch('character.show').message, /ATK: 16  DEF: 7  SPD: 11/);
  assert.deepEqual(engine.dispatch('character.unequip starter-sword').refusal, { code: 'notEquipped', itemId: 'starter-sword' });

  const equipNotOwned = engine.dispatch('character.equip steel-broadsword');
  assert.equal(equipNotOwned.success, false);
  assert.deepEqual(equipNotOwned.refusal, { code: 'notInInventory', itemId: 'steel-broadsword' });
});

test('canonical healing consumables use useAction and clamp at the resource cap', async () => {
  const engine = await createEngine();

  const save = engine.getSave()!;
  grantItem(engine.getWorld()!, save, 'healing-potion', 1);

  const blockedAtFullHealth = engine.dispatch('inventory.use healing-potion');
  assert.equal(blockedAtFullHealth.success, false);
  assert.equal(blockedAtFullHealth.stateChanged, false);
  assert.equal(blockedAtFullHealth.data?.errorCode, 'E_CONDITION_NOT_MET');
  assert.equal(save.inventory.find((entry) => entry.itemId === 'healing-potion')?.quantity, 1);

  save.player.hp = save.player.maxHp - 5;
  const use = engine.dispatch('inventory.use healing-potion');

  assert.equal(use.success, true);
  assert.equal(save.player.hp, save.player.maxHp);
  assert.equal(save.inventory.find((entry) => entry.itemId === 'healing-potion'), undefined);
});

test('the health and mana of equipment can be filled and used, and go with it', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const world = engine.getWorld()!;
  const has = () => [save.player.hp, save.player.mp];
  const wear = () => {
    grantItem(world, save, 'robe', 1);
    assert.equal(engine.dispatch('character.equip robe').success, true);
  };
  const fill = () => {
    grantItem(world, save, 'elixir', 1);
    assert.equal(engine.dispatch('inventory.use elixir').success, true);
    assert.deepEqual(has(), [130, 90]);
  };
  wear();
  assert.deepEqual(has(), [100, 50], 'putting it on gives nothing by itself');
  for (const takeOff of ['character.unequip robe', 'inventory.drop robe', 'explore.sell robe']) {
    if (!save.equippedItems.includes('robe')) wear();
    fill();
    assert.equal(engine.dispatch(takeOff).success, true, takeOff);
    assert.deepEqual(has(), [100, 50], takeOff);
  }

  wear();
  grantExperience(world, save, 70);
  assert.deepEqual([save.player.level, ...has()], [2, 140, 95], 'a new level fills all of it');
  save.battleState = initBattle({ id: 'crab', name: 'Crab', description: '', level: 1, health: 9, experience: 0, gold: 0, drops: [], abilities: [],
    attributes: { perception: 1, agility: 1, strength: 1, intelligence: 1, charisma: 1 } }, save, 'town');
  assert.match(engine.dispatch('battle.show').message, /HP 140\/140  MP 95\/95/);
  assert.equal(engine.dispatch('character.unequip robe').success, true);
  assert.match(engine.dispatch('battle.show').message, /HP 110\/110  MP 55\/55/, 'also in a battle');
});

test('equipment that takes health and mana away does so at once and leaves the player alive', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  for (const id of ['curse', 'starter-sword']) grantItem(engine.getWorld()!, save, id, 1);
  for (const before of ['character.unequip starter-sword', 'character.equip starter-sword']) {
    engine.dispatch(before);
    Object.assign(save.player, { hp: 100, mp: 50 });
    assert.equal(engine.dispatch('character.equip curse').success, true);
    assert.deepEqual([save.player.hp, save.player.mp], [1, 0], before);
    engine.dispatch('character.unequip curse');
    assert.deepEqual([save.player.hp, save.player.mp], [1, 0], 'taking it off gives nothing back');
  }
});

test('a quest for more health or mana counts what the equipment adds', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  grantItem(engine.getWorld()!, save, 'robe', 1);
  const met = () => ([['maxHp', 130], ['maxMp', 90]] as const).map(([target, value]) => evaluateCondition({ type: 'stat_condition', target, operator: '>=', value }, save));
  assert.deepEqual(met(), [false, false]);
  assert.equal(engine.dispatch('character.equip robe').success, true);
  assert.deepEqual(met(), [true, true]);
});

test('a new level from a won battle fills the health, and a win without one keeps what the battle left', async () => {
  for (const [experience, expected] of [[70, [2, 110, 55]], [0, [1, 40, 10]]] as const) {
    const engine = await createEngine();
    const save = engine.getSave()!;
    const crab = { id: 'crab', name: 'Crab', description: '', level: 1, health: 1, experience, gold: 0, drops: [], abilities: [],
      attributes: { perception: 1, agility: 1, strength: 1, intelligence: 1, charisma: 1 } };
    engine.getWorld()!.enemies = [crab];
    Object.assign(save.player, { hp: 40, mp: 10 });
    save.battleState = initBattle(crab, save, 'town');
    assert.equal(withRandom(0.5, () => engine.dispatch('battle.attack')).success, true);
    assert.equal(save.battleState, null);
    assert.deepEqual([save.player.level, save.player.hp, save.player.mp], expected);
  }
});

test('consumables without a canonical action fail without being consumed', async () => {
  const engine = await createEngine();

  const save = engine.getSave()!;
  grantItem(engine.getWorld()!, save, 'sealed-tonic', 1);

  const use = engine.dispatch('inventory.use sealed-tonic');
  assert.equal(use.success, false);
  assert.equal(use.stateChanged, false);
  assert.equal(use.data?.errorCode, 'E_INVALID_STATE');
  assert.equal(save.inventory.find((entry) => entry.itemId === 'sealed-tonic')?.quantity, 1);
});

test('an item with a required flag and level is kept until the player has both', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  grantItem(engine.getWorld()!, save, 'oath-tonic', 1);
  save.player.hp = 10;
  const use = () => {
    const { success, data } = engine.dispatch('inventory.use oath-tonic');
    return [success, data?.errorCode, save.player.hp, save.inventory.some(({ itemId }) => itemId === 'oath-tonic')];
  };
  const kept = [false, 'E_CONDITION_NOT_MET', 10, true];
  save.player.level = 3;
  assert.deepEqual(use(), kept);
  save.flags['oath-sworn'] = true;
  save.player.level = 2;
  assert.deepEqual(use(), kept);
  save.player.level = 3;
  assert.deepEqual(use(), [true, null, 30, false]);
});

test('town shop sells canonical metadata items directly', async () => {
  const engine = await createEngine();

  const save = engine.getSave()!;

  const town = engine.dispatch('explore.show');
  assert.equal(town.success, true);
  assert.match(town.message, /=== town ===/);
  assert.match(town.message, /shop: Browse the town shop/);

  const shop = engine.dispatch('explore.shop');
  assert.equal(shop.success, true);
  assert.match(shop.message, /healing-potion: healing-potion — 25 gold/);
  assert.doesNotMatch(shop.message, /sealed-tonic/);

  const goldBefore = save.player.gold;
  const buy = engine.dispatch('explore.buy healing-potion 2');
  assert.equal(buy.success, true);
  assert.equal(save.inventory.find((entry) => entry.itemId === 'healing-potion')?.quantity, 2);
  assert.equal(save.player.gold, goldBefore - 50);

  const sell = engine.dispatch('explore.sell healing-potion 1');
  assert.equal(sell.success, true);
  assert.equal(save.inventory.find((entry) => entry.itemId === 'healing-potion')?.quantity, 1);
  assert.equal(save.player.gold, goldBefore - 38);
});

test('shop rejects unlisted items, other towns, adventures, invalid prices, missing gold and a full inventory with a reason and without changing save', async () => {
  const engine = await createEngine();
  const world = engine.getWorld()!;
  const save = engine.getSave()!;
  const town = world.areas[0]!;
  const potion = world.items.find((item) => item.id === 'healing-potion')!;
  const originalPrice = potion.price;
  const originalTownId = save.currentAreaId;
  const reject = (command: string, refusal: Refusal = { code: 'notForSale' }) => {
    const before = JSON.stringify(save);
    const result = engine.dispatch(command);
    assert.equal(result.success, false, command);
    assert.deepEqual(result.refusal, refusal, command);
    assert.equal(JSON.stringify(save), before, command);
  };
  reject('explore.buy sealed-tonic 1');
  reject('explore.buy missing-item 1');
  reject('explore.buy healing-potion 9007199254740992', { code: 'invalidCommand' });
  reject('explore.buy healing-potion 0', { code: 'invalidCommand' });
  reject('explore.buy healing-potion -1', { code: 'invalidCommand' });
  world.areas.push({ ...town, id: 'other-town', shopItemIds: [] });
  save.currentAreaId = 'other-town';
  reject('explore.buy healing-potion 1');
  save.currentAreaId = originalTownId;
  town.shopItemIds = [];
  reject('explore.buy healing-potion 1');
  delete town.shopItemIds;
  reject('explore.buy healing-potion 1');
  town.shopItemIds = ['healing-potion'];
  for (const price of [undefined, -1, 0.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    potion.price = price;
    reject('explore.buy healing-potion 1');
  }
  potion.price = originalPrice;
  save.player.gold = 24;
  reject('explore.buy healing-potion 1', { code: 'notEnoughGold', need: 25, have: 24 });
  save.player.gold = 25;
  save.inventory = Array.from({ length: INVENTORY_SLOT_LIMIT }, (_, index) => ({ itemId: `stone-${index}`, name: 'Stone', kind: 'material', quantity: 1 }));
  reject('explore.buy healing-potion 1', { code: 'inventoryFull' });
  town.type = 'adventure';
  reject('explore.buy healing-potion 1');
});

for (const command of ['inventory.drop', 'explore.sell']) {
  test(`${command} retains equipment until the last owned copy is removed`, async () => {
    const engine = await createEngine();
    const save = engine.getSave()!;
    grantItem(engine.getWorld()!, save, 'starter-sword', 1);
    assert.equal(engine.dispatch('character.equip starter-sword').success, true);
    assert.equal(engine.dispatch(`${command} starter-sword 1`).success, true);
    assert.equal(save.inventory[0]?.quantity, 1);
    assert.deepEqual(save.equippedItems, ['starter-sword']);
    assert.equal(engine.dispatch(`${command} starter-sword 1`).success, true);
    assert.deepEqual(save.inventory, []);
    assert.deepEqual(save.equippedItems, []);
    assert.match(engine.dispatch('character.show').message, /ATK: 16 /);
    grantItem(engine.getWorld()!, save, 'starter-sword', 1);
    assert.match(engine.dispatch('character.show').message, /ATK: 16 /);
    assert.equal(engine.dispatch('character.equip starter-sword').success, true);
  });
}

test('inventory.drop rejects malformed quantities without removing items', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  grantItem(engine.getWorld()!, save, 'starter-sword', 1);
  for (const amount of ['1.5', '1garbage', '9007199254740992', '-1', '0']) {
    const before = JSON.stringify(save);
    assert.equal(engine.dispatch(`inventory.drop starter-sword ${amount}`).success, false, amount);
    assert.equal(JSON.stringify(save), before, amount);
  }
});
