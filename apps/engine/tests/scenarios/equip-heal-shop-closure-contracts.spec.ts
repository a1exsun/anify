import assert from 'node:assert/strict';
import test from 'node:test';

import { GameEngine } from '../../src/engine.ts';
import { grantItem } from '../../src/app/actions/grants.ts';
import type { DataProvider, StateStorage } from '../../src/interfaces.ts';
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

class ClosureContractWorldProvider implements DataProvider {
  async listWorlds(): Promise<string[]> {
    return ['closure-contracts'];
  }

  async loadWorldMeta() {
    return {
      id: 'closure-contracts',
      name: 'Closure Contracts',
      description: 'Focused fixture for approved equip/heal/shop contracts.',
      type: 'sandbox' as const,
      available: true,
    };
  }

  async loadWorld() {
    return {
      world: {
        id: 'closure-contracts',
        name: 'Closure Contracts',
        description: 'Focused fixture for approved equip/heal/shop contracts.',
        version: '1',
        type: 'sandbox',
        available: true,
      },
      starterKit: {
        enabled: true,
        grants: [{ itemId: 'starter-sword', quantity: 1 }],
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
          connectedAreas: [],
          unlocked: true,
        },
      ],
      characters: [],
      equipment: [
        {
          id: 'starter-sword',
          name: 'Starter Sword',
          type: 'weapon',
          rarity: 'common',
          icon: 'sword',
          level: 1,
          stats: [{ name: 'ATK', value: 3 }],
          description: 'Fresh-save contract weapon.',
          equipped: true,
        },
        {
          id: 'steel-broadsword',
          name: 'Steel Broadsword',
          type: 'weapon',
          rarity: 'uncommon',
          icon: 'sword',
          level: 2,
          stats: [{ name: 'ATK', value: 6 }],
          description: 'Merchant equipment target.',
        },
      ],
      items: [
        {
          id: 'healing-potion',
          name: 'Healing Potion',
          type: 'consumable',
          rarity: 'common',
          icon: 'potion',
          description: 'Canonical healing consumable.',
          stackable: true,
          maxStack: 99,
          price: 25,
          useAction: {
            target: 'self',
            conditions: [],
            effects: [{ type: 'heal', amount: 20, resource: 'hp' }],
          },
        },
        {
          id: 'sealed-tonic',
          name: 'Sealed Tonic',
          type: 'consumable',
          rarity: 'common',
          icon: 'tonic',
          description: 'A consumable without a canonical action.',
          stackable: true,
          maxStack: 99,
          price: 1,
        },
      ],
      quests: [],
    } as any;
  }
}

async function createEngine(): Promise<GameEngine> {
  const engine = new GameEngine(new ClosureContractWorldProvider(), new MemoryStateStorage());
  assert.equal((await engine.loadWorld('closure-contracts', 'en')).success, true);
  return engine;
}

test('starter grants remain unequipped until owned equipment is explicitly equipped and reflected in stats', async () => {
  const engine = await createEngine();

  const save = engine.getSave()!;
  assert.deepEqual(
    save.inventory.map((entry) => ({ itemId: entry.itemId, quantity: entry.quantity })),
    [{ itemId: 'starter-sword', quantity: 1 }],
  );
  assert.deepEqual(save.equippedItems ?? [], []);

  const beforeEquip = engine.dispatch('character.show');
  assert.match(beforeEquip.message, /EXP: 0\/100/);
  assert.match(beforeEquip.message, /ATK: 16  DEF: 7  SPD: 11/);
  assert.match(beforeEquip.message, /CRIT: 0%  EVA: 0%  RES: 0%/);

  const equipOwned = engine.dispatch('character.equip starter-sword');
  assert.equal(equipOwned.success, true);
  assert.deepEqual(engine.getSave()!.equippedItems, ['starter-sword']);

  const afterEquip = engine.dispatch('character.show');
  assert.match(afterEquip.message, /ATK: 19  DEF: 7  SPD: 11/);

  const inventory = engine.dispatch('inventory.show');
  assert.match(inventory.message, /starter-sword: Starter Sword x1 \[equipment\/weapon\] \[equipped\]/);
  assert.match(inventory.message, /character\.equip <itemId>/);

  const unequip = engine.dispatch('character.unequip starter-sword');
  assert.equal(unequip.success, true);
  assert.deepEqual(engine.getSave()!.equippedItems, []);
  assert.match(engine.dispatch('character.show').message, /ATK: 16  DEF: 7  SPD: 11/);
  assert.deepEqual(engine.dispatch('character.unequip starter-sword').refusal, { code: 'notEquipped', itemId: 'starter-sword' });

  const equipNotOwned = engine.dispatch('character.equip steel-broadsword');
  assert.equal(equipNotOwned.success, false);
  assert.deepEqual(equipNotOwned.refusal, { code: 'notInInventory', itemId: 'steel-broadsword' });
  assert.match(equipNotOwned.message, /You don't have "steel-broadsword" in inventory\./);
});

test('canonical healing consumables use useAction and clamp at the resource cap', async () => {
  const engine = await createEngine();

  const save = engine.getSave()!;
  const grant = grantItem(engine.getWorld()!, save, 'healing-potion', 1);
  assert.equal(grant.success, true);

  const blockedAtFullHealth = engine.dispatch('inventory.use healing-potion');
  assert.equal(blockedAtFullHealth.success, false);
  assert.equal(blockedAtFullHealth.stateChanged, false);
  assert.equal(blockedAtFullHealth.data?.errorCode, 'E_CONDITION_NOT_MET');
  assert.match(blockedAtFullHealth.message, /has no effect in the current state/);
  assert.equal(save.inventory.find((entry) => entry.itemId === 'healing-potion')?.quantity, 1);

  save.player.hp = save.player.maxHp - 5;
  const use = engine.dispatch('inventory.use healing-potion');

  assert.equal(use.success, true);
  assert.equal(save.player.hp, save.player.maxHp);
  assert.doesNotMatch(use.message, /no gameplay effect yet/i);
  assert.equal(save.inventory.find((entry) => entry.itemId === 'healing-potion'), undefined);
});

test('consumables without a canonical action fail without being consumed', async () => {
  const engine = await createEngine();

  const save = engine.getSave()!;
  const grant = grantItem(engine.getWorld()!, save, 'sealed-tonic', 1);
  assert.equal(grant.success, true);

  const use = engine.dispatch('inventory.use sealed-tonic');
  assert.equal(use.success, false);
  assert.equal(use.stateChanged, false);
  assert.equal(use.data?.errorCode, 'E_INVALID_STATE');
  assert.match(use.message, /has no usable action/);
  assert.equal(save.inventory.find((entry) => entry.itemId === 'sealed-tonic')?.quantity, 1);
});

test('town shop sells canonical metadata items directly', async () => {
  const engine = await createEngine();

  const save = engine.getSave()!;

  const town = engine.dispatch('explore.show');
  assert.equal(town.success, true);
  assert.match(town.message, /=== Town ===/);
  assert.match(town.message, /shop: Browse the town shop/);

  const shop = engine.dispatch('explore.shop');
  assert.equal(shop.success, true);
  assert.match(shop.message, /healing-potion: Healing Potion — 25 gold/);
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

test('shop rejects unlisted items, other towns, adventures and invalid prices without changing save', async () => {
  const engine = await createEngine();
  const world = engine.getWorld()!;
  const save = engine.getSave()!;
  const town = world.areas[0]!;
  const potion = world.items.find((item) => item.id === 'healing-potion')!;
  const originalPrice = potion.price;
  const originalTownId = save.currentAreaId;
  const reject = (command: string) => {
    const before = JSON.stringify(save);
    const result = engine.dispatch(command);
    assert.equal(result.success, false, command);
    assert.equal(JSON.stringify(save), before, command);
  };
  reject('explore.buy sealed-tonic 1');
  reject('explore.buy healing-potion 9007199254740992');
  reject('explore.buy healing-potion 0');
  reject('explore.buy healing-potion -1');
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
  save.player.gold = 0;
  reject('explore.buy healing-potion 1');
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
