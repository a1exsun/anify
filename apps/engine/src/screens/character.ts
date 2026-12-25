// src/screens/character.ts — Character stats, equip/unequip

import { ScreenFSM } from './base.ts';
import type { ActionResult, GameContext, PlayerCommandResult } from '../interfaces.ts';
import type { SaveEquipmentSlot } from '../types/save.ts';
import { calculatePlayerCharacterStats } from '../character-stats.ts';

class CharacterScreenFSM extends ScreenFSM {
  readonly name = 'character';
  readonly description = 'Character stats, equipment management';
  readonly actions = ['show', 'equip', 'unequip'];
  readonly webRoute = "CharacterPanel — openPanel('character') / /me?cat=character";

  protected readonly actionMap: Record<string, string> = {
    show: 'handleShow',
    equip: 'handleEquip',
    unequip: 'handleUnequip',
  };

  handleShow(ctx: GameContext): ActionResult {
    return showCharacter(ctx);
  }

  handleEquip(ctx: GameContext, args: string[]): ActionResult {
    return equip(ctx, args[0]);
  }

  handleUnequip(ctx: GameContext, args: string[]): ActionResult {
    return unequip(ctx, args[0]);
  }
}

export const characterScreen = new CharacterScreenFSM();

function showCharacter(ctx: GameContext): ActionResult {
  const { save, world } = ctx;
  const p = save.player;
  const equipped = save.equippedItems ?? [];
  const stats = calculatePlayerCharacterStats(save);

  const lines = [
    `=== Character ===`,
    `Level: ${p.level}  EXP: ${p.exp}/${stats.nextLevelExperience}`,
    `HP: ${p.hp}/${stats.effectiveMaxHp}  MP: ${p.mp}/${stats.effectiveMaxMp}  SP: ${p.sp}/${p.maxSp}`,
    `Gold: ${p.gold}  Gem: ${p.gem}`,
    `ATK: ${stats.attack}  DEF: ${stats.defense}  SPD: ${stats.speed}`,
    `CRIT: ${formatPercent(stats.criticalChance)}  EVA: ${formatPercent(stats.evasionChance)}  RES: ${formatPercent(stats.resistance)}`,
    '',
  ];

  if (equipped.length > 0) {
    lines.push('Equipment:');
    for (const eqId of equipped) {
      const eq = save.inventory.find((entry) => entry.itemId === eqId);
      const worldEquipment = world.equipment.find((entry) => entry.id === eqId);
      if (eq) {
        lines.push(`  [${eq.slot ?? inferEquipmentSlot(worldEquipment?.type) ?? 'unknown'}] ${eq.name || worldEquipment?.name || eqId}`);
        if (eq.description || worldEquipment?.description) {
          lines.push(`    ${eq.description || worldEquipment?.description}`);
        }
      } else {
        lines.push(`  ${eqId} (data missing)`);
      }
    }
  } else {
    lines.push('Equipment: none');
  }

  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function inferEquipmentSlot(type: string | undefined): SaveEquipmentSlot | undefined {
  switch (type) {
    case 'weapon':
      return 'weapon';
    case 'helm':
      return 'helm';
    case 'armor':
      return 'armor';
    case 'gloves':
      return 'gloves';
    case 'boots':
      return 'boots';
    case 'accessory':
      return 'accessory';
    default:
      return undefined;
  }
}

function equip(ctx: GameContext, equipId: string | undefined): PlayerCommandResult {
  if (!equipId) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Usage: character.equip <equipmentId>', stateChanged: false };
  }

  const { save, world } = ctx;
  const equipped = save.equippedItems ?? [];
  const worldEquipment = world.equipment.find((entry) => entry.id === equipId);

  if (equipped.includes(equipId)) {
    const existing = save.inventory.find((entry) => entry.itemId === equipId);
    return { success: false, refusal: { code: 'alreadyEquipped', itemId: equipId }, message: `${existing?.name ?? worldEquipment?.name ?? equipId} is already equipped.`, stateChanged: false };
  }

  const inventoryEntry = save.inventory.find((entry) => entry.itemId === equipId);
  if (!inventoryEntry || inventoryEntry.quantity <= 0) {
    return { success: false, refusal: { code: 'notInInventory', itemId: equipId }, message: `You don't have "${equipId}" in inventory.`, stateChanged: false };
  }

  const equipmentName = inventoryEntry.name || worldEquipment?.name || equipId;
  const equipmentSlot = inventoryEntry.slot ?? inferEquipmentSlot(worldEquipment?.type);
  const isEquipment = inventoryEntry.kind === 'equipment' || !!worldEquipment;
  if (!isEquipment || !equipmentSlot) {
    return { success: false, refusal: { code: 'notEquippable', itemId: equipId }, message: `${equipmentName} is not equippable.`, stateChanged: false };
  }

  if (worldEquipment && worldEquipment.level > save.player.level) {
    return {
      success: false,
      refusal: { code: 'levelTooLow', itemId: equipId, required: worldEquipment.level, level: save.player.level },
      message: `${worldEquipment.name} requires level ${worldEquipment.level}. You are level ${save.player.level}.`,
      stateChanged: false,
    };
  }

  const existing = equipped.findIndex((id) => {
    const entry = save.inventory.find((candidate) => candidate.itemId === id);
    const equippedWorldItem = world.equipment.find((candidate) => candidate.id === id);
    return (entry?.slot ?? inferEquipmentSlot(equippedWorldItem?.type)) === equipmentSlot;
  });

  if (existing !== -1) {
    const previousId = equipped[existing];
    const oldEq = save.inventory.find((entry) => entry.itemId === equipped[existing]);
    equipped.splice(existing, 1);
    equipped.push(equipId);
    save.equippedItems = equipped;
    return {
      success: true,
      message: `Unequipped ${oldEq?.name ?? world.equipment.find((entry) => entry.id === previousId)?.name ?? 'old item'} and equipped ${equipmentName}.`,
      stateChanged: true,
    };
  }

  equipped.push(equipId);
  save.equippedItems = equipped;

  return {
    success: true,
    message: `Equipped ${equipmentName} in ${equipmentSlot}.`,
    stateChanged: true,
  };
}

function unequip(ctx: GameContext, equipId: string | undefined): PlayerCommandResult {
  if (!equipId) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Usage: character.unequip <equipmentId>', stateChanged: false };
  }

  const { save } = ctx;
  const equipped = save.equippedItems ?? [];
  const idx = equipped.indexOf(equipId);

  if (idx === -1) {
    return { success: false, refusal: { code: 'notEquipped', itemId: equipId }, message: `"${equipId}" is not equipped.`, stateChanged: false };
  }

  equipped.splice(idx, 1);
  save.equippedItems = equipped;

  return {
    success: true,
    message: `Unequipped ${equipId}.`,
    stateChanged: true,
  };
}
