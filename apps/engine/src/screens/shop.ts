import type { Item } from '@anify/module-contract';
import type { ActionResult, GameContext, PlayerCommandResult } from '../interfaces.ts';
import { inventoryQuantity, removeInventory } from '../app/actions/inventory.ts';
import { grantItem } from '../app/actions/grants.ts';
import { numericStandards } from '../balance/numeric-standards.ts';

function townShopItems(ctx: GameContext): Item[] {
  const area = ctx.world.areas.find((candidate) => candidate.id === ctx.save.currentAreaId);
  if (area?.type !== 'town' || ctx.save.battleState) return [];
  const ids = new Set(area.shopItemIds ?? []);
  return ctx.world.items.filter((item) => ids.has(item.id)
    && Number.isSafeInteger(item.price) && item.price! >= 0);
}

export function showShop(ctx: GameContext): ActionResult {
  const lines = ['=== Shop ===', `Gold: ${ctx.save.player.gold}`, ''];
  for (const item of townShopItems(ctx)) {
    lines.push(`  ${item.id}: ${item.name} — ${item.price} gold`);
    lines.push(`    [${item.type}/${item.rarity}] ${item.description}`);
  }
  return { success: true, message: lines.join('\n'), stateChanged: false };
}

export function buyItem(
  ctx: GameContext,
  itemId: string | undefined,
  quantityInput: string | undefined,
): PlayerCommandResult {
  if (!itemId) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Usage: explore.buy <itemId> [quantity]', stateChanged: false };
  }
  const item = townShopItems(ctx).find((candidate) => candidate.id === itemId);
  if (!item || !Number.isInteger(item.price) || item.price! < 0) {
    return {
      success: false,
      refusal: { code: 'notForSale' },
      message: `Shop item "${itemId}" is unavailable.`,
      stateChanged: false,
      data: { errorCode: 'E_TARGET_NOT_FOUND' },
    };
  }
  const quantity = parseQuantity(quantityInput);
  if (quantity === null) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Quantity must be a positive integer.', stateChanged: false };
  }
  const cost = item.price! * quantity;
  if (!Number.isSafeInteger(cost)) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Purchase total is out of range.', stateChanged: false };
  }
  if (ctx.save.player.gold < cost) {
    return {
      success: false,
      refusal: { code: 'notEnoughGold', need: cost, have: ctx.save.player.gold },
      message: `Not enough gold. Need ${cost}, have ${ctx.save.player.gold}.`,
      stateChanged: false,
    };
  }

  const granted = grantItem(ctx.world, ctx.save, item.id, quantity, undefined, 'reject');
  if (!granted.success) {
    // The item is in the catalog and the quantity is valid, so only the space can be missing.
    return { success: false, refusal: { code: 'inventoryFull' }, message: granted.failureReason ?? 'Purchase failed.', stateChanged: false };
  }
  ctx.save.player.gold -= cost;
  return {
    success: true,
    message: `Bought ${quantity}x ${item.name} for ${cost} gold. Gold: ${ctx.save.player.gold}.`,
    stateChanged: true,
  };
}

export function sellItem(
  ctx: GameContext,
  itemId: string | undefined,
  quantityInput: string | undefined,
): ActionResult {
  if (!itemId) {
    return { success: false, message: 'Usage: explore.sell <itemId> [quantity]', stateChanged: false };
  }
  const entry = ctx.save.inventory.find((candidate) => candidate.itemId === itemId);
  if (!entry || entry.quantity <= 0) {
    return { success: false, message: `You do not own "${itemId}".`, stateChanged: false };
  }
  const requested = parseQuantity(quantityInput);
  if (requested === null) {
    return { success: false, message: 'Quantity must be a positive integer.', stateChanged: false };
  }
  const quantity = Math.min(requested, inventoryQuantity(ctx.save.inventory, itemId));
  const catalogItem = ctx.world.items.find((candidate) => candidate.id === itemId);
  const unitPrice = catalogItem?.price ?? numericStandards.formulas.defaultSellPrice;
  const gold = Math.floor(unitPrice * numericStandards.formulas.sellRatio) * quantity;
  removeInventory(ctx.save, itemId, quantity);
  ctx.save.player.gold += gold;
  return {
    success: true,
    message: `Sold ${quantity}x ${entry.name} for ${gold} gold. Gold: ${ctx.save.player.gold}.`,
    stateChanged: true,
  };
}

function parseQuantity(input: string | undefined): number | null {
  if (input === undefined) return 1;
  const value = Number(input);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}
