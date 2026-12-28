import type { GameContext } from '../../interfaces.ts';
import type { AdventureSession, CoreSaveData } from '../../types.ts';
import type { WorldMetadata } from '@anify/module-contract';
import { capResources } from '../../character-stats.ts';
import { updateAreaProgress } from '../../narrative-types.ts';

const RETURN_SCROLL_ITEM_ID = 'return-scroll';

export interface AdventureSettlement {
  destinationAreaId: string;
  lostGold: number;
}

function newGmThreadId(): string {
  return `gm:${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function currentArea(world: WorldMetadata, save: CoreSaveData) {
  return world.areas.find((area) => area.id === save.currentAreaId);
}

function isConnected(origin: WorldMetadata['areas'][number], target: WorldMetadata['areas'][number]) {
  return origin.connectedAreas.includes(target.id) && target.connectedAreas.includes(origin.id);
}

export function enterAdventureArea(
  ctx: GameContext,
  areaId: string,
): { success: true; areaId: string; originTownAreaId: string } | { success: false; message: string } {
  const { save, world } = ctx;
  if (save.adventure) return { success: false, message: 'An adventure is already active.' };

  const origin = currentArea(world, save);
  if (!origin || origin.type !== 'town') {
    return { success: false, message: 'An adventure area can only be entered from the current town.' };
  }

  const target = world.areas.find((area) => area.id === areaId);
  if (!target || target.type !== 'adventure' || !target.unlocked) {
    return { success: false, message: `Adventure area "${areaId}" is unavailable.` };
  }
  if (!isConnected(origin, target)) {
    return { success: false, message: `${target.name} is not adjacent to ${origin.name}.` };
  }

  save.pendingAdventureOriginAreaId = origin.id;
  save.pendingGmThreadId = newGmThreadId();
  save.currentAreaId = target.id;
  if (!save.visitedAreas.includes(target.id)) save.visitedAreas.push(target.id);
  save.flags[`arrived-${target.id}`] = true;
  return { success: true, areaId: target.id, originTownAreaId: origin.id };
}

function connectedTowns(world: WorldMetadata, adventure: AdventureSession) {
  const area = world.areas.find((candidate) => candidate.id === adventure.areaId);
  if (!area || area.type !== 'adventure') return [];
  return area.connectedAreas
    .map((areaId) => world.areas.find((candidate) => candidate.id === areaId))
    .filter((candidate) => candidate?.type === 'town' && candidate.unlocked);
}

export function startAdventureSession(
  ctx: GameContext,
  areaId: string,
  gmThreadId: string | null = null,
): { success: true; adventure: AdventureSession } | { success: false; message: string } {
  const { save, world } = ctx;
  if (gmThreadId && /\s/u.test(gmThreadId)) {
    return { success: false, message: 'GM thread id must not contain whitespace.' };
  }
  if (save.adventure) {
    return { success: false, message: 'An adventure is already active. Resume it instead.' };
  }

  const selectedArea = currentArea(world, save);
  const target = world.areas.find((area) => area.id === areaId);
  if (!target || target.type !== 'adventure' || !target.unlocked) {
    return { success: false, message: `Adventure area "${areaId}" is unavailable.` };
  }

  const origin = selectedArea?.type === 'town'
    ? selectedArea
    : world.areas.find((area) => area.id === save.pendingAdventureOriginAreaId && area.type === 'town');
  if (!origin) {
    return { success: false, message: 'A new adventure requires an Engine-recorded origin town.' };
  }
  if (selectedArea?.type === 'adventure' && selectedArea.id !== target.id) {
    return { success: false, message: `Current location is ${selectedArea.name}, not ${target.name}.` };
  }
  if (selectedArea?.type !== 'town' && selectedArea?.type !== 'adventure') {
    return { success: false, message: 'A new adventure can only start from a town or the current adventure area.' };
  }
  if (!isConnected(origin, target)) {
    return { success: false, message: `${target.name} is not adjacent to ${origin.name}.` };
  }

  // A companion adventure is the player and the character they took along only, never the world's initial NPC party.
  const initialParty = save.companion || world.world.initialPartyCharacterIds === undefined ? [] : world.world.initialPartyCharacterIds;
  if (!Array.isArray(initialParty)
    || new Set(initialParty).size !== initialParty.length
    || initialParty.some((id) => typeof id !== 'string' || !world.characters.some((character) => character.id === id))) {
    return { success: false, message: 'World initial party must contain unique existing character IDs.' };
  }
  const prologue = world.world.prologue?.originAreaId === origin.id ? world.world.prologue : null;
  if (prologue && prologue.areaId !== target.id) {
    return { success: false, message: `${origin.name} only leads into the prologue.` };
  }
  const { companion } = save;
  // Somebody who lives in this world joins as that person, so that they are not there twice.
  const party = companion ? [world.characters.find(({ characterId }) => characterId === companion.id)?.id ?? companion.id] : [...initialParty];
  const now = new Date().toISOString();
  const adventure: AdventureSession = {
    sessionId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    areaId: target.id,
    returnTownAreaId: origin.id,
    // The prologue starts with its written opening already committed.
    phase: prologue ? 'active' : 'opening',
    prologueStep: prologue ? 0 : null,
    partyCharacterIds: party,
    gmThreadId,
    startedAt: now,
    turnCount: prologue ? 1 : 0,
    choices: prologue ? [...prologue.opening.choices] : [],
  };
  save.adventure = adventure;
  // Web continues an adventure that has no thread yet on the reserved one, and a companion adventure accepts no other.
  if (gmThreadId || !(prologue || save.companion)) delete save.pendingGmThreadId;
  else save.pendingGmThreadId ??= newGmThreadId();
  updateAreaProgress(save.narrative, target.id, { entered: true, narrative: prologue?.opening.narrative });
  save.pendingAdventureOriginAreaId = null;
  save.currentAreaId = target.id;
  if (!save.visitedAreas.includes(target.id)) save.visitedAreas.push(target.id);
  save.flags[`arrived-${target.id}`] = true;
  return { success: true, adventure };
}

export function settleAdventure(
  world: WorldMetadata,
  save: CoreSaveData,
  reason: 'completed' | 'death',
  requestedDestinationAreaId?: string,
): AdventureSettlement | string {
  const adventure = save.adventure;
  if (!adventure) return 'No active adventure exists.';

  // The origin of the prologue receives deaths and Return Scrolls, never completed adventures.
  const towns = connectedTowns(world, adventure)
    .filter((town) => reason === 'death' || town!.id !== world.world.prologue?.originAreaId);
  let destinationAreaId: string;
  if (reason === 'death') {
    if (requestedDestinationAreaId) return 'Death destination is always the adventure origin town.';
    destinationAreaId = adventure.returnTownAreaId;
  } else if (requestedDestinationAreaId) {
    destinationAreaId = requestedDestinationAreaId;
  } else if (towns.length === 1) {
    destinationAreaId = towns[0]!.id;
  } else {
    return 'Completed adventures with multiple adjacent towns require destinationAreaId.';
  }

  if (!towns.some((town) => town!.id === destinationAreaId)) {
    return `Destination "${destinationAreaId}" is not an adjacent unlocked town.`;
  }

  let lostGold = 0;
  if (reason === 'death') {
    lostGold = Math.ceil(save.player.gold / 2);
    save.player.gold -= lostGold;
    save.inventory = [];
    save.equippedItems = [];
    save.player.hp = Math.max(1, Math.floor(save.player.maxHp * 0.3));
    capResources(save);
  }

  if (reason === 'completed') {
    updateAreaProgress(save.narrative, adventure.areaId, { completed: true });
  }
  save.adventure = null;
  save.battleState = null;
  save.pendingAdventureOriginAreaId = null;
  delete save.pendingGmThreadId;
  save.currentAreaId = destinationAreaId;
  if (!save.visitedAreas.includes(destinationAreaId)) save.visitedAreas.push(destinationAreaId);
  return { destinationAreaId, lostGold };
}

export function returnFromAdventure(world: WorldMetadata, save: CoreSaveData): AdventureSettlement | string {
  const adventure = save.adventure;
  if (!adventure) return 'No active adventure exists.';
  if (save.battleState) return 'A Return Scroll cannot be used during battle.';

  const scroll = save.inventory.find((entry) => entry.itemId === RETURN_SCROLL_ITEM_ID);
  if (!scroll || scroll.quantity <= 0) return 'No Return Scroll is available.';

  const destination = world.areas.find((area) => area.id === adventure.returnTownAreaId);
  if (!destination || destination.type !== 'town' || !destination.unlocked) {
    return 'The adventure origin town is unavailable.';
  }

  scroll.quantity -= 1;
  if (scroll.quantity === 0) {
    save.inventory = save.inventory.filter((entry) => entry !== scroll);
  }
  save.adventure = null;
  save.battleState = null;
  save.pendingAdventureOriginAreaId = null;
  delete save.pendingGmThreadId;
  save.currentAreaId = destination.id;
  if (!save.visitedAreas.includes(destination.id)) save.visitedAreas.push(destination.id);
  return { destinationAreaId: destination.id, lostGold: 0 };
}
