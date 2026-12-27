import type { Enemy, WorldMetadata } from '@anify/module-contract';
import type { ActionResult, GameContext } from './interfaces.ts';
import type { Refusal } from './refusal.ts';
import { screens } from './screens/index.ts';
import { updateAreaProgress, updateCharacterRelation } from './narrative-types.ts';
import { numericStandards } from './balance/numeric-standards.ts';
import { resourceMax } from './character-stats.ts';
import { initBattle } from './combat-engine.ts';
import { grantExperience, grantItem } from './app/actions/grants.ts';
import { settleAdventure, startAdventureSession } from './app/adventure/adventure-session.ts';
import type {
  AdventureResolution,
  AdventureRuleDelta,
  CoreSaveData,
  EngineStateNode,
  QuestOfferPayload,
  SavePlayerStats,
} from './types.ts';

type EngineEvent =
  | { type: 'command'; command: string }
  | { type: 'start_adventure'; areaId: string; gmThreadId: string | null }
  | { type: 'gm_resolution'; resolution: AdventureResolution };

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function parseCommand(command: string): { screenName: string; action: string; args: string[] } | null {
  const parts = command.trim().split(/\s+/);
  const [screenAction, ...args] = parts;
  if (!screenAction) return null;
  const dotIndex = screenAction.indexOf('.');
  if (dotIndex === -1) return null;
  return {
    screenName: screenAction.substring(0, dotIndex),
    action: screenAction.substring(dotIndex + 1),
    args,
  };
}

function deriveStateNode(save: CoreSaveData): EngineStateNode {
  if (save.battleState) return 'battle.await_action';
  if (save.adventure) return 'adventure.await_choice';
  if (save.pendingAdventureOriginAreaId) return 'adventure.ready';
  return 'town';
}

function validateCommandForNode(save: CoreSaveData, parsed: { screenName: string; action: string }): { refusal?: Refusal; message: string } | null {
  const node = deriveStateNode(save);

  if (parsed.screenName === 'battle' && !node.startsWith('battle')) {
    return { refusal: { code: 'notInBattle' }, message: 'Battle commands require battle.await_action state.' };
  }

  if (parsed.screenName === 'adventure' && !node.startsWith('adventure')) {
    return { message: 'Adventure command requires an active adventure state.' };
  }

  return null;
}

function updateCheckpoint(save: CoreSaveData): void {
  save.resumeCheckpoint = {
    revision: save.resumeCheckpoint.revision + 1,
    stateNode: deriveStateNode(save),
  };
}

function applyRewardItems(
  ctx: GameContext,
  save: CoreSaveData,
  items: NonNullable<AdventureResolution['items']>,
): string | null {
  for (const item of items) {
    const granted = grantItem(
      ctx.world,
      save,
      item.itemId,
      item.quantity,
      item.name
        ? { name: item.name, description: item.description, icon: item.icon }
        : undefined,
    );
    if (!granted.success) {
      return granted.failureReason ?? `Failed to grant world item "${item.itemId}".`;
    }
  }
  return null;
}

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function applyAdventureRuleDelta(ctx: GameContext, save: CoreSaveData, delta: AdventureRuleDelta): string | null {
  const player = delta.player;
  if (Number.isInteger(player.hp)) {
    save.player.hp = clampInteger(save.player.hp + player.hp!, 1, resourceMax(save, 'hp'));
  }
  if (Number.isInteger(player.mp)) {
    save.player.mp = clampInteger(save.player.mp + player.mp!, 0, resourceMax(save, 'mp'));
  }
  if (Number.isInteger(player.gold)) {
    save.player.gold = clampInteger(
      save.player.gold + player.gold!,
      numericStandards.ranges.player.gold.min,
      numericStandards.ranges.player.gold.max,
    );
  }
  if (Number.isInteger(player.exp)) {
    grantExperience(ctx.world, save, player.exp!);
  }

  const itemError = applyRewardItems(ctx, save, delta.inventory);
  if (itemError) return itemError;
  for (const flag of delta.flags) {
    save.flags[flag] = true;
  }
  return null;
}

function applyResolutionEffects(ctx: GameContext, save: CoreSaveData, resolution: AdventureResolution): string | null {
  const narrativeText = resolution.narrative.trim();
  if (save.adventure) {
    if (resolution.ruleDelta) {
      const ruleDeltaError = applyAdventureRuleDelta(ctx, save, resolution.ruleDelta);
      if (ruleDeltaError) return ruleDeltaError;
    }
    if (resolution.gold !== undefined) {
      save.player.gold = clampInteger(
        save.player.gold + resolution.gold,
        numericStandards.ranges.player.gold.min,
        numericStandards.ranges.player.gold.max,
      );
    }
    save.adventure.choices = cloneJson(resolution.choices);
    save.adventure.turnCount += 1;
    if (save.adventure.prologueStep !== null) save.adventure.prologueStep += 1;
    save.adventure.phase = 'active';
    updateAreaProgress(save.narrative, save.adventure.areaId, { narrative: narrativeText });
    if (resolution.flags?.length) {
      for (const flag of resolution.flags) {
        save.flags[flag] = true;
      }
    }
    if (resolution.items?.length) {
      const itemError = applyRewardItems(ctx, save, resolution.items);
      if (itemError) return itemError;
    }
    if (resolution.questOffers?.length) {
      save.pendingQuestOffers = [...save.pendingQuestOffers, ...resolution.questOffers];
    }
    if (resolution.relationChanges?.length) {
      for (const relation of resolution.relationChanges) {
        updateCharacterRelation(save.narrative, relation.characterId, relation);
      }
    }
    if (resolution.battle) {
      const enemyId = resolution.battle.enemyId;
      const enemy = ctx.world.enemies?.find((entry) => entry.id === enemyId)!;
      save.battleState = initBattle(enemy, save, save.adventure.areaId);
    } else if (resolution.adventureEnd) {
      if (resolution.adventureEnd.flagsSet?.length) {
        for (const flag of resolution.adventureEnd.flagsSet) {
          save.flags[flag] = true;
        }
      }
      const settlement = settleAdventure(
        ctx.world,
        save,
        resolution.adventureEnd.reason,
        resolution.adventureEnd.destinationAreaId,
      );
      if (typeof settlement === 'string') return settlement;
    }
    return null;
  }

  return null;
}

/** An accepted offer must be able to complete and pay out, so every reference resolves against the loaded world. */
function validateQuestOffers(ctx: GameContext, save: CoreSaveData, offers: QuestOfferPayload[]): string | null {
  const { world } = ctx;
  const existingIds = new Set([
    ...save.pendingQuestOffers.map((offer) => offer.id),
    ...save.dynamicQuests.quests.map((quest) => quest.id),
    ...world.quests.map((quest) => quest.id),
  ]);
  for (const offer of offers) {
    if (existingIds.has(offer.id)) {
      return `Quest "${offer.id}" is already offered, active, completed or authored in the world; offer a new quest ID.`;
    }
    for (const reward of offer.rewards ?? []) {
      if (reward.type === 'item' && !world.items.some((item) => item.id === reward.id)) {
        return `Quest "${offer.id}" reward item "${reward.id}" is not in the world item catalog; grant story items through resolution.items instead.`;
      }
      if (reward.type === 'equipment' && !world.equipment.some((equipment) => equipment.id === reward.id)) {
        return `Quest "${offer.id}" reward equipment "${reward.id}" is not in the world equipment catalog.`;
      }
      if (reward.type === 'skill') {
        const ability = world.grimoire?.find((entry) => entry.id === reward.id);
        if (!ability?.playerLearnable || ability.type !== 'active') {
          return `Quest "${offer.id}" reward skill "${reward.id}" is not a player-learnable active skill.`;
        }
      }
    }
    for (const condition of offer.completionConditions) {
      if (condition.type === 'enemy_defeated' && !world.enemies?.some((enemy) => enemy.id === condition.target)) {
        return `Quest "${offer.id}" condition targets unknown enemy "${condition.target}".`;
      }
      if (
        condition.type === 'adventure_completed'
        && !world.areas.some((area) => area.id === condition.target && area.type === 'adventure')
      ) {
        return `Quest "${offer.id}" condition targets unknown adventure area "${condition.target}".`;
      }
      if (condition.type === 'stat_condition' && typeof save.player[condition.target as keyof SavePlayerStats] !== 'number') {
        return `Quest "${offer.id}" condition targets unknown player stat "${condition.target}".`;
      }
    }
  }
  return null;
}

/** The enemies that are not too strong for the player. The weakest of a world never is, so that a player of any level finds a battle. */
export function suitableEnemies(enemies: Enemy[], playerLevel: number): Enemy[] {
  const highest = Math.max(playerLevel + numericStandards.formulas.maxEnemyLevelGap, Math.min(...enemies.map(({ level }) => level)));
  return enemies.filter(({ level }) => level <= highest);
}

function refuseStrongEnemy(world: WorldMetadata, save: CoreSaveData, enemy: Enemy): string | null {
  const suitable = suitableEnemies(world.enemies!, save.player.level).sort((left, right) => right.level - left.level);
  if (suitable.includes(enemy)) return null;
  const localIds = world.areas.find(({ id }) => id === save.currentAreaId)?.encounterEnemyIds ?? [];
  const local = suitable.filter(({ id }) => localIds.includes(id));
  const offers = (local.length ? local : suitable).slice(0, 5).map(({ id, level }) => `"${id}" (level ${level})`).join(', ');
  return `Enemy "${enemy.id}" has level ${enemy.level}, and a player of level ${save.player.level} would lose. Fight one of these instead: ${offers}. The story can also keep "${enemy.id}" for later.`;
}

function validateGmResolution(ctx: GameContext, save: CoreSaveData, resolution: AdventureResolution): string | null {
  if (!save.adventure || save.battleState) {
    return `Adventure resolution requires an active adventure without a battle, received ${deriveStateNode(save)}.`;
  }
  if (save.currentAreaId !== save.adventure.areaId) {
    return 'Canonical currentAreaId must match the active adventure area.';
  }
  if (ctx.world.areas.find((area) => area.id === save.currentAreaId)?.type !== 'adventure') {
    return 'Adventure resolution requires the canonical current location to be an adventure area.';
  }
  if (resolution.gold !== undefined) {
    if (
      !Number.isInteger(resolution.gold)
      || resolution.gold <= 0
      || resolution.gold > numericStandards.ranges.player.gold.max
    ) {
      return `Adventure gold reward must be between 1 and ${numericStandards.ranges.player.gold.max}.`;
    }
    if (resolution.adventureEnd?.reason === 'death') {
      return 'A death resolution cannot grant gold.';
    }
  }
  if (resolution.battle && resolution.adventureEnd) {
    return 'Adventure resolution cannot start a battle and end the adventure in the same turn.';
  }
  if (resolution.questOffers?.length) {
    const questOfferError = validateQuestOffers(ctx, save, resolution.questOffers);
    if (questOfferError) return questOfferError;
  }
  if (resolution.battle) {
    const enemyId = resolution.battle.enemyId;
    const enemy = ctx.world.enemies?.find((entry) => entry.id === enemyId);
    if (!enemy) return `Enemy "${resolution.battle.enemyId}" not found.`;
    // Nobody can choose another enemy for the battle that a prologue holds.
    const tooStrong = save.adventure.prologueStep === null && refuseStrongEnemy(ctx.world, save, enemy);
    if (tooStrong) return tooStrong;
  }
  const endsTurn = Boolean(resolution.adventureEnd || resolution.battle);
  if ((!endsTurn && resolution.choices.length !== 3) || (endsTurn && resolution.choices.length !== 0)) {
    return 'Adventure resolution choices must contain exactly three entries, or zero for battle/end.';
  }

  return null;
}

export function applyEngineEvent(
  ctx: GameContext,
  save: CoreSaveData,
  event: EngineEvent,
): { result: ActionResult; nextSave: CoreSaveData } {
  const workingSave = cloneJson(save);
  const workingContext: GameContext = {
    ...ctx,
    save: workingSave,
  };

  if (event.type === 'command') {
    const parsed = parseCommand(event.command);
    if (!parsed) {
      return {
        result: { success: false, refusal: { code: 'invalidCommand' }, message: 'Invalid command format.', stateChanged: false },
        nextSave: workingSave,
      };
    }

    const screen = Object.hasOwn(screens, parsed.screenName) ? screens[parsed.screenName]! : {};
    if (!Object.hasOwn(screen, parsed.action)) {
      return {
        result: { success: false, refusal: { code: 'invalidCommand' }, message: `The command ${parsed.screenName}.${parsed.action} is not available to players.`, stateChanged: false },
        nextSave: workingSave,
      };
    }

    const validationError = validateCommandForNode(workingSave, parsed);
    if (validationError) {
      return {
        result: { success: false, ...validationError, stateChanged: false },
        nextSave: workingSave,
      };
    }

    const result = screen[parsed.action]!(workingContext, parsed.args);
    if (result.stateChanged) {
      updateCheckpoint(workingSave);
    }
    return { result, nextSave: workingSave };
  }

  if (event.type === 'start_adventure') {
    const started = startAdventureSession(workingContext, event.areaId, event.gmThreadId);
    if (!started.success) {
      return {
        result: { success: false, message: started.message, stateChanged: false },
        nextSave: workingSave,
      };
    }
    updateCheckpoint(workingSave);
    return {
      result: {
        success: true,
        message: `Adventure started at ${event.areaId}.`,
        stateChanged: true,
        data: { adventure: started.adventure },
      },
      nextSave: workingSave,
    };
  }

  const validationError = validateGmResolution(workingContext, workingSave, event.resolution);
  if (validationError) {
    return {
      result: {
        success: false,
        message: validationError,
        stateChanged: false,
        data: { errorCode: 'E_GM_RESOLUTION_INVALID' },
      },
      nextSave: workingSave,
    };
  }

  const effectError = applyResolutionEffects(workingContext, workingSave, event.resolution);
  if (effectError) {
    return {
      result: {
        success: false,
        message: effectError,
        stateChanged: false,
        data: { errorCode: 'E_GM_RESOLUTION_INVALID' },
      },
      nextSave: workingSave,
    };
  }
  updateCheckpoint(workingSave);
  return {
    result: {
      success: true,
      message: 'adventure resolution committed.',
      stateChanged: true,
    },
    nextSave: workingSave,
  };
}
