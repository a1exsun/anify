import { allocateInventory, INVENTORY_SLOT_LIMIT, inventoryQuantity, removeInventory } from '../app/actions/inventory.ts';
// src/screens/inventory.ts — Inventory management

import { ScreenFSM } from './base.ts';
import type { ActionResult, GameContext, PlayerCommandResult } from '../interfaces.ts';
import {
  executePlayerAction,
  previewPlayerAction,
} from '../app/actions/player-action-service.ts';

class InventoryScreenFSM extends ScreenFSM {
  readonly name = 'inventory';
  readonly description = 'View and manage inventory items';
  readonly actions = ['show', 'use', 'drop', 'claim'];
  readonly helpActions = ['show'];
  readonly webRoute = "InventoryPanel — openPanel('inventory') / /me?cat=inventory";

  protected readonly actionMap: Record<string, string> = {
    show: 'handleShow',
    claim: 'handleClaim',
    use: 'handleUse',
    drop: 'handleDrop',
  };

  handleShow(ctx: GameContext): ActionResult {
    return showInventory(ctx);
  }

  handleClaim(ctx: GameContext): PlayerCommandResult {
    let claimed = 0;
    for (const entry of ctx.save.pendingInventory ?? []) {
      const remaining = allocateInventory(ctx.world, ctx.save.inventory, entry);
      claimed += entry.quantity - remaining;
      entry.quantity = remaining;
    }
    const pendingQuantity = (ctx.save.pendingInventory ?? []).reduce((sum, entry) => sum + entry.quantity, 0);
    if (!claimed) {
      return {
        success: false,
        refusal: { code: pendingQuantity ? 'inventoryFull' : 'nothingToClaim' },
        message: 'No pending items fit in inventory.',
        stateChanged: false,
        data: { claimed, pendingQuantity },
      };
    }
    ctx.save.pendingInventory = ctx.save.pendingInventory!.filter((entry) => entry.quantity > 0);
    return { success: true, message: `Claimed ${claimed} item(s).`, stateChanged: true, data: { claimed, pendingQuantity } };
  }

  handleUse(ctx: GameContext, args: string[]): ActionResult {
    return useItem(ctx, args[0]);
  }

  handleDrop(ctx: GameContext, args: string[]): ActionResult {
    return dropItem(ctx, args[0], args[1]);
  }
}

export const inventoryScreen = new InventoryScreenFSM();

function showInventory(ctx: GameContext): ActionResult {
  const { save, world } = ctx;
  const equippedItemIds = new Set(save.equippedItems ?? []);

  const lines = ['=== Inventory ===', ''];

  for (const entry of save.inventory) {
    const item = world.items.find((candidate) => candidate.id === entry.itemId);
    const kind = entry.kind || (item?.type === 'consumable' ? 'consumable' : 'other');
    const slotSuffix = kind === 'equipment' && entry.slot ? `/${entry.slot}` : '';
    const name = entry.name || item?.name || entry.itemId;
    const description = entry.description || item?.description || '';
    const equippedSuffix = equippedItemIds.delete(entry.itemId) ? ' [equipped]' : '';
    lines.push(`  ${entry.itemId}: ${name} x${entry.quantity} [${kind}${slotSuffix}]${equippedSuffix}`);
    if (description) {
      lines.push(`    ${description}`);
    }
  }

  lines.push('', `Total: ${save.inventory.reduce((sum, e) => sum + e.quantity, 0)} item(s) in ${save.inventory.length}/${INVENTORY_SLOT_LIMIT} slot(s)`);
  for (const entry of save.pendingInventory ?? []) {
    lines.push(`  Pending: ${entry.itemId}: ${entry.name} x${entry.quantity}`);
  }
  lines.push(
    '',
    'Actions:',
    '  inventory.claim             Claim pending items that fit',
    '  inventory.use <itemId>       Use a consumable item',
    '  character.equip <itemId>     Equip an equipment item',
    '  character.unequip <itemId>   Unequip an equipment item',
    '  inventory.drop <itemId> [n]  Drop item(s)',
  );

  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function useItem(ctx: GameContext, itemId: string | undefined): ActionResult {
  if (!itemId) {
    return { success: false, message: 'Usage: inventory.use <itemId>', stateChanged: false };
  }

  const { save, world } = ctx;
  const entry = save.inventory.find((e) => e.itemId === itemId);
  const item = world.items.find((candidate) => candidate.id === itemId);
  const itemName = entry?.name || item?.name || itemId;
  const isConsumable = item?.type === 'consumable' || entry?.kind === 'consumable';

  if (!entry || entry.quantity <= 0) {
    return { success: false, message: `You don't have "${itemId}" in inventory.`, stateChanged: false };
  }

  if (!isConsumable) {
    return { success: false, message: `${itemName} is not consumable.`, stateChanged: false };
  }

  if (save.battleState) {
    return {
      success: false,
      message: 'Use battle.item during battle.',
      stateChanged: false,
      data: {
        errorCode: 'E_INVALID_STATE',
        failureReason: 'inventory.use is disabled in battle; use battle.item instead.',
        resolvedTargeting: null,
        appliedEffects: [],
      },
    };
  }

  if (!item?.useAction) {
    return {
      success: false,
      message: `${itemName} has no usable action.`,
      stateChanged: false,
      data: {
        errorCode: 'E_INVALID_STATE',
        failureReason: `${itemName} has no usable action.`,
        resolvedTargeting: null,
        appliedEffects: [],
      },
    };
  }

  const preview = previewPlayerAction({
    ctx,
    battle: null,
    actionId: item.id,
    actionName: item.name,
    action: item.useAction,
  });
  if (!preview.success) {
    return {
      success: false,
      message: preview.failureReason ?? `${item.name} cannot be used right now.`,
      stateChanged: false,
      data: {
        errorCode: preview.errorCode,
        failureReason: preview.failureReason,
        resolvedTargeting: preview.resolvedTargeting,
        appliedEffects: [],
      },
    };
  }

  const execution = executePlayerAction({
    ctx,
    battle: null,
    actionId: item.id,
    actionName: item.name,
    action: item.useAction,
  });
  if (!execution.success) {
    return {
      success: false,
      message: execution.failureReason ?? `${item.name} cannot be used right now.`,
      stateChanged: false,
      data: {
        errorCode: execution.errorCode,
        failureReason: execution.failureReason,
        resolvedTargeting: execution.resolvedTargeting,
        appliedEffects: execution.appliedEffects,
      },
    };
  }

  const stateChanged = execution.appliedEffects.some((effect) => (
    effect.before === undefined || effect.after === undefined || effect.before !== effect.after
  ));
  if (!stateChanged) {
    return {
      success: false,
      message: `${item.name} has no effect in the current state.`,
      stateChanged: false,
      data: {
        errorCode: 'E_CONDITION_NOT_MET',
        failureReason: `${item.name} has no effect in the current state.`,
        resolvedTargeting: execution.resolvedTargeting,
        appliedEffects: [],
      },
    };
  }

  removeInventory(save, itemId, 1);

  return {
    success: true,
    message: [`Used ${item.name}.`, ...execution.logs].join('\n'),
    stateChanged: true,
    data: {
      errorCode: null,
      failureReason: null,
      resolvedTargeting: execution.resolvedTargeting,
      appliedEffects: execution.appliedEffects,
    },
  };
}

function dropItem(ctx: GameContext, itemId: string | undefined, amountStr: string | undefined): PlayerCommandResult {
  if (!itemId) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Usage: inventory.drop <itemId> [amount]', stateChanged: false };
  }

  const { save } = ctx;
  const entry = save.inventory.find((e) => e.itemId === itemId);

  if (!entry || entry.quantity <= 0) {
    return { success: false, refusal: { code: 'notInInventory', itemId }, message: `You don't have "${itemId}" in inventory.`, stateChanged: false };
  }

  const amount = amountStr === undefined ? inventoryQuantity(save.inventory, itemId) : Number(amountStr);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Invalid amount.', stateChanged: false };
  }

  const actual = removeInventory(save, itemId, amount);

  return {
    success: true,
    message: `Dropped ${actual}x ${itemId}.`,
    stateChanged: true,
  };
}
