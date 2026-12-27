import { allocateInventory } from './inventory.ts';
import type { CoreSaveData } from '../../types.ts';
import type { WorldMetadata } from '@anify/module-contract';
import { resourceMax } from '../../character-stats.ts';
import { levelFromExp, numericStandards } from '../../balance/numeric-standards.ts';
import type {
  SaveEquipmentSlot,
  SaveInventoryEntry,
  SaveItemKind,
} from '../../types/save.ts';

type SkillWorld = Pick<WorldMetadata, 'grimoire'>;

interface GrantResult {
  success: boolean;
  stateChanged: boolean;
  errorCode?: 'E_ARG_TYPE' | 'E_TARGET_NOT_FOUND' | 'E_INVALID_STATE';
  failureReason?: string;
  pendingQuantity?: number;
}

export interface DynamicItemGrant {
  name: string;
  description?: string;
  icon?: string;
}

export interface ExperienceGrantResult {
  newLevel: number;
  levelGain: number;
  maxHpGain: number;
  maxMpGain: number;
  /** The names of the skills that the new level taught. */
  learnedSkills: string[];
}

function normalizeQuantity(quantity: number): number | null {
  if (!Number.isFinite(quantity)) return null;
  if (!Number.isSafeInteger(quantity)) return null;
  if (quantity <= 0) return null;
  return quantity;
}

export function mapWorldType(type: string | undefined): { kind: SaveItemKind; slot?: SaveEquipmentSlot } {
  switch (type) {
    case 'weapon':
      return { kind: 'equipment', slot: 'weapon' };
    case 'helm':
      return { kind: 'equipment', slot: 'helm' };
    case 'armor':
      return { kind: 'equipment', slot: 'armor' };
    case 'gloves':
      return { kind: 'equipment', slot: 'gloves' };
    case 'boots':
      return { kind: 'equipment', slot: 'boots' };
    case 'accessory':
      return { kind: 'equipment', slot: 'accessory' };
    case 'consumable':
      return { kind: 'consumable' };
    case 'material':
      return { kind: 'material' };
    case 'quest':
      return { kind: 'quest' };
    default:
      return { kind: 'other' };
  }
}

function resolveCatalogInventoryEntry(
  world: Pick<WorldMetadata, 'items' | 'equipment'>,
  itemId: string,
): Omit<SaveInventoryEntry, 'quantity'> | null {
  const equipment = world.equipment.find((entry) => entry.id === itemId);
  if (equipment) {
    const mapped = mapWorldType(equipment.type);
    return {
      itemId: equipment.id,
      name: equipment.name,
      description: equipment.description,
      kind: mapped.kind,
      slot: mapped.slot,
      icon: equipment.icon,
      rarity: equipment.rarity,
      stats: equipment.stats,
    };
  }

  const item = world.items.find((entry) => entry.id === itemId);
  if (!item) return null;

  const mapped = mapWorldType(item.type);
  return {
    itemId: item.id,
    name: item.name,
    description: item.description,
    kind: mapped.kind,
    slot: mapped.slot,
    icon: item.icon,
    rarity: item.rarity,
  };
}

export function grantExperience(world: SkillWorld, save: CoreSaveData, amount: number): ExperienceGrantResult {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new RangeError('Experience grant must be a non-negative integer.');
  }

  const previousLevel = save.player.level;
  const newExperience = Math.min(
    numericStandards.ranges.player.exp.max,
    save.player.exp + amount,
  );
  const newLevel = Math.min(
    numericStandards.ranges.player.level.max,
    levelFromExp(newExperience),
  );
  if (newLevel < previousLevel) {
    throw new Error('Player level exceeds the canonical experience curve.');
  }

  const levelGain = newLevel - previousLevel;
  const maxHpGain = numericStandards.formulas.levelUpHpGain * levelGain;
  const maxMpGain = numericStandards.formulas.levelUpMpGain * levelGain;
  save.player.exp = newExperience;
  save.player.level = newLevel;
  if (levelGain > 0) {
    save.player.maxHp += maxHpGain;
    save.player.maxMp += maxMpGain;
    save.player.hp = resourceMax(save, 'hp');
    save.player.mp = resourceMax(save, 'mp');
  }
  const learnedSkills = levelGain > 0 ? learnSkillsOfLevel(world, save) : [];

  return {
    newLevel,
    levelGain,
    maxHpGain,
    maxMpGain,
    learnedSkills,
  };
}

export function grantItem(
  world: Pick<WorldMetadata, 'items' | 'equipment'>,
  save: CoreSaveData,
  itemId: string,
  quantity: number,
  dynamicItem?: DynamicItemGrant,
  overflow: 'pending' | 'reject' = 'pending',
): GrantResult {
  const normalized = normalizeQuantity(quantity);
  if (normalized === null) {
    return {
      success: false,
      stateChanged: false,
      errorCode: 'E_ARG_TYPE',
      failureReason: 'Quantity must be a positive integer.',
    };
  }

  const resolved = resolveCatalogInventoryEntry(world, itemId) ?? (
    dynamicItem
      ? {
        itemId,
        name: dynamicItem.name,
        description: dynamicItem.description ?? '',
        kind: 'other' as const,
        icon: dynamicItem.icon,
      }
      : null
  );
  if (!resolved) {
    return {
      success: false,
      stateChanged: false,
      errorCode: 'E_TARGET_NOT_FOUND',
      failureReason: `Catalog item "${itemId}" was not found in world items or equipment.`,
    };
  }

  const entry = { ...resolved, quantity: normalized };
  const pendingQuantity = allocateInventory(world, save.inventory, entry, overflow === 'reject');
  if (pendingQuantity && overflow === 'reject') {
    return { success: false, stateChanged: false, errorCode: 'E_INVALID_STATE', failureReason: 'Inventory has insufficient space.' };
  }
  if (pendingQuantity) {
    save.pendingInventory ??= [];
    save.pendingInventory.push({ ...entry, quantity: pendingQuantity });
  }
  return { success: true, stateChanged: true, pendingQuantity };
}

/** Teaches the skills whose `learnLevel` the player has reached, and returns the names of the new ones. */
export function learnSkillsOfLevel(world: SkillWorld, save: CoreSaveData): string[] {
  return (world.grimoire ?? [])
    .filter(({ id, learnLevel = Infinity }) => learnLevel <= save.player.level && grantSkill(world, save, id).stateChanged)
    .map(({ name }) => name);
}

export function grantSkill(
  world: SkillWorld,
  save: CoreSaveData,
  skillId: string,
): GrantResult {
  const ability = world.grimoire?.find((entry) => entry.id === skillId);
  if (!ability) {
    return {
      success: false,
      stateChanged: false,
      errorCode: 'E_TARGET_NOT_FOUND',
      failureReason: `Ability "${skillId}" was not found in world grimoire.`,
    };
  }
  if (!ability.playerLearnable || ability.type !== 'active') {
    return {
      success: false,
      stateChanged: false,
      errorCode: 'E_INVALID_STATE',
      failureReason: `Ability "${ability.id}" is not a player-learnable active skill.`,
    };
  }

  if (save.learnedSkills.includes(ability.id)) {
    return { success: true, stateChanged: false };
  }

  save.learnedSkills.push(ability.id);
  return { success: true, stateChanged: true };
}
