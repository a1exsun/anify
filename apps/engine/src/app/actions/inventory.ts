import { capResources } from '../../character-stats.ts';
import type { CoreSaveData, SaveInventoryEntry } from '../../types.ts';
import type { WorldMetadata } from '@anify/module-contract';

export const INVENTORY_SLOT_LIMIT = 100;
const ITEM_STACK_LIMIT = 100;
type InventoryWorld = Pick<WorldMetadata, 'items' | 'equipment'>;

function stackLimit(world: InventoryWorld, entry: SaveInventoryEntry): number {
  return entry.kind !== 'equipment' && world.items.some((item) => item.id === entry.itemId && item.stackable)
    ? ITEM_STACK_LIMIT : 1;
}

/** Returns the unallocated quantity. A rejected purchase never mutates inventory. */
export function allocateInventory(
  world: InventoryWorld,
  inventory: SaveInventoryEntry[],
  entry: SaveInventoryEntry,
  requireAll = false,
): number {
  const limit = stackLimit(world, entry);
  const capacity = inventory.reduce((sum, slot) => sum + (slot.itemId === entry.itemId ? Math.max(0, limit - slot.quantity) : 0),
    Math.max(0, INVENTORY_SLOT_LIMIT - inventory.length) * limit);
  if (requireAll && capacity < entry.quantity) return entry.quantity;
  let remaining = entry.quantity;
  for (const slot of inventory) {
    if (slot.itemId !== entry.itemId) continue;
    const amount = Math.min(remaining, Math.max(0, limit - slot.quantity));
    if (amount > 0) Object.assign(slot, entry, { quantity: slot.quantity + amount });
    remaining -= amount;
    if (!remaining) return 0;
  }
  while (remaining > 0 && inventory.length < INVENTORY_SLOT_LIMIT) {
    const quantity = Math.min(remaining, limit);
    inventory.push({ ...entry, quantity });
    remaining -= quantity;
  }
  return remaining;
}

export function inventoryQuantity(inventory: SaveInventoryEntry[], itemId: string): number {
  return inventory.reduce((sum, entry) => sum + (entry.itemId === itemId ? entry.quantity : 0), 0);
}

export function removeInventory(save: CoreSaveData, itemId: string, quantity: number): number {
  let remaining = quantity;
  for (const entry of save.inventory) {
    if (entry.itemId !== itemId) continue;
    const amount = Math.min(remaining, entry.quantity);
    entry.quantity -= amount;
    remaining -= amount;
    if (!remaining) break;
  }
  save.inventory = save.inventory.filter((entry) => entry.quantity > 0);
  if (!inventoryQuantity(save.inventory, itemId)) {
    save.equippedItems = save.equippedItems.filter((id) => id !== itemId);
    capResources(save);
  }
  return quantity - remaining;
}
