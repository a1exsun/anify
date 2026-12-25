import type { ActionResult, GameContext } from './interfaces.ts';
import type { Refusal } from './refusal.ts';
import { getScreen, listScreens } from './screens/index.ts';
import { appendNarrativeTranscript, updateAreaProgress, updateCharacterRelation } from './narrative-types.ts';
import { recordEnemyDefeats } from './quest-engine.ts';
import { numericStandards } from './balance/numeric-standards.ts';
import { initBattle } from './combat-engine.ts';
import { grantExperience, grantItem } from './app/actions/grants.ts';
import { settleAdventure, startAdventureSession } from './app/adventure/adventure-session.ts';
import { nextShowcaseStep } from './app/adventure/campaign-zero-showcase.ts';
import type {
  AdventureResolution,
  AdventureRuleDelta,
  BattleResolution,
  CoreSaveData,
  EngineStateNode,
  GmResolution,
  QuestOfferPayload,
  SavePlayerStats,
} from './types.ts';

type EngineEvent =
  | { type: 'command'; command: string }
  | { type: 'start_adventure'; areaId: string; gmThreadId: string | null }
  | { type: 'gm_resolution'; resolution: GmResolution };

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

function deriveStateNode(save: CoreSaveData | null): EngineStateNode {
  if (!save) return 'idle';
  const checkpoint = save.resumeCheckpoint?.stateNode;
  if (checkpoint === 'error_recovery') return checkpoint;
  if (save.battleState) {
    return checkpoint === 'battle.resolving' ? checkpoint : 'battle.await_action';
  }
  if (save.adventure) {
    return checkpoint === 'adventure.resolving' ? checkpoint : 'adventure.await_choice';
  }
  if (save.pendingAdventureOriginAreaId) return 'adventure.ready';
  if (save.currentAreaId) return 'town';
  return 'idle';
}

function isReadonlyAction(action: string): boolean {
  return new Set([
    'show',
    'info',
    'active',
    'worlds',
    'realms',
    'regions',
  ]).has(action);
}

function validateCommandForNode(save: CoreSaveData, command: string): { refusal?: Refusal; message: string } | null {
  const parsed = parseCommand(command);
  if (!parsed) return { refusal: { code: 'invalidCommand' }, message: 'Invalid command format.' };
  const node = deriveStateNode(save);

  if (node === 'error_recovery' && !isReadonlyAction(parsed.action)) {
    return { refusal: { code: 'turnUnfinished' }, message: 'Engine is in error recovery mode. Resolve the failed turn before issuing write commands.' };
  }

  if (parsed.screenName === 'battle' && parsed.action !== 'start' && !node.startsWith('battle')) {
    return { refusal: { code: 'notInBattle' }, message: 'Battle commands require battle.await_action state.' };
  }

  if (parsed.screenName === 'adventure' && !node.startsWith('adventure')) {
    return { message: 'Adventure command requires an active adventure state.' };
  }

  if (parsed.screenName !== 'battle' && node === 'battle.resolving' && !isReadonlyAction(parsed.action)) {
    return { refusal: { code: 'turnUnfinished' }, message: 'Only battle resolution may mutate state while battle.resolving is active.' };
  }

  if (parsed.screenName !== 'adventure' && node === 'adventure.resolving' && !isReadonlyAction(parsed.action)) {
    return { refusal: { code: 'turnUnfinished' }, message: 'Only adventure resolution may mutate state while adventure.resolving is active.' };
  }

  return null;
}

function updateCheckpoint(save: CoreSaveData, commandId: string, nextNode?: EngineStateNode): void {
  save.resumeCheckpoint = {
    revision: (save.resumeCheckpoint?.revision ?? 0) + 1,
    stateNode: nextNode ?? deriveStateNode(save),
    areaId: save.currentAreaId ?? null,
    updatedAt: new Date().toISOString(),
    lastCommandId: commandId,
  };
}

function applyRewardItems(
  ctx: GameContext,
  save: CoreSaveData,
  items: NonNullable<AdventureResolution['items'] | BattleResolution['rewards']>,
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
    save.player.hp = clampInteger(save.player.hp + player.hp!, 1, save.player.maxHp);
  }
  if (Number.isInteger(player.mp)) {
    save.player.mp = clampInteger(save.player.mp + player.mp!, 0, save.player.maxMp);
  }
  if (Number.isInteger(player.gold)) {
    save.player.gold = clampInteger(
      save.player.gold + player.gold!,
      numericStandards.ranges.player.gold.min,
      numericStandards.ranges.player.gold.max,
    );
  }
  if (Number.isInteger(player.exp)) {
    grantExperience(save, player.exp!);
  }

  const itemError = applyRewardItems(ctx, save, delta.inventory);
  if (itemError) return itemError;
  for (const flag of delta.flags) {
    save.flags[flag] = true;
    save.narrative.narrativeFlags[flag] = 'true';
  }
  return null;
}

function applyResolutionEffects(ctx: GameContext, save: CoreSaveData, resolution: GmResolution): string | null {
  const narrativeText = resolution.narrative.trim();
  const scopeId = save.adventure?.areaId ?? save.currentAreaId ?? 'global';
  appendNarrativeTranscript(save.narrative, {
    channel: resolution.type === 'battle' ? 'battle' : 'adventure',
    scopeType: 'area',
    scopeId,
    text: narrativeText,
  });
  if (resolution.type === 'adventure' && save.adventure) {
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
    if (resolution.showcase) save.adventure.showcase += 1;
    save.adventure.phase = 'active';
    updateAreaProgress(save.narrative, save.adventure.areaId, { narrative: narrativeText });
    if (resolution.flags?.length) {
      for (const flag of resolution.flags) {
        save.flags[flag] = true;
        save.narrative.narrativeFlags[flag] = 'true';
      }
    }
    if (resolution.items?.length) {
      const itemError = applyRewardItems(ctx, save, resolution.items);
      if (itemError) return itemError;
    }
    if (resolution.questOffers?.length) {
      save.pendingQuestOffers = [...(save.pendingQuestOffers ?? []), ...resolution.questOffers];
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
      save.resumeCheckpoint.stateNode = 'battle.await_action';
    } else if (resolution.adventureEnd) {
      if (resolution.adventureEnd.flagsSet?.length) {
        for (const flag of resolution.adventureEnd.flagsSet) {
          save.flags[flag] = true;
          save.narrative.narrativeFlags[flag] = resolution.adventureEnd.reason;
        }
      }
      const settlement = settleAdventure(
        ctx.world,
        save,
        resolution.adventureEnd.reason,
        resolution.adventureEnd.destinationAreaId,
      );
      if (typeof settlement === 'string') return settlement;
      save.resumeCheckpoint.stateNode = 'town';
    } else {
      save.resumeCheckpoint.stateNode = 'adventure.await_choice';
    }
    return null;
  }

  if (resolution.type === 'battle' && save.battleState) {
    const livingEnemies = save.battleState.enemies.filter((enemy) => enemy.hp > 0);
    save.battleState.playerCombatant.hp = resolution.playerHpAfter;
    for (const enemyResult of resolution.enemyHpAfter) {
      const target = save.battleState.enemies.find((enemy) => enemy.id === enemyResult.enemyId);
      if (target) target.hp = enemyResult.hp;
    }
    recordEnemyDefeats(save, livingEnemies.filter((enemy) => enemy.hp <= 0).map((enemy) => enemy.id));
    save.player.hp = resolution.playerHpAfter;
    save.battleState.log.push(narrativeText);
    save.battleState.log = save.battleState.log.slice(-30);
    if (resolution.rewards?.length) {
      const itemError = applyRewardItems(ctx, save, resolution.rewards);
      if (itemError) return itemError;
    }
    if (resolution.statusEffects?.length) {
      save.statusEffects = [...new Set([...(save.statusEffects ?? []), ...resolution.statusEffects])];
    }
    if (resolution.battleEnd) {
      save.battleState = null;
      save.resumeCheckpoint.stateNode = resolution.battleEnd.outcome === 'defeat'
        ? 'error_recovery'
        : save.adventure
          ? 'adventure.await_choice'
          : 'town';
    } else {
      save.resumeCheckpoint.stateNode = 'battle.await_action';
    }
    return null;
  }

  return null;
}

/** An accepted offer must be able to complete and pay out, so every reference resolves against the loaded world. */
function validateQuestOffers(ctx: GameContext, save: CoreSaveData, offers: QuestOfferPayload[]): string | null {
  const { world } = ctx;
  const existingIds = new Set([
    ...(save.pendingQuestOffers ?? []).map((offer) => offer.id),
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

function validateGmResolution(ctx: GameContext, save: CoreSaveData, resolution: GmResolution): string | null {
  const expectedRevision = save.resumeCheckpoint?.revision ?? 0;
  if (resolution.revision !== expectedRevision) {
    return `Resolution revision mismatch. Expected ${expectedRevision}, received ${resolution.revision}.`;
  }

  const node = deriveStateNode(save);
  if (resolution.type === 'adventure' && (!save.adventure || save.battleState)) {
    return `Adventure resolution requires an active adventure without a battle, received ${node}.`;
  }
  if (resolution.type === 'adventure' && save.currentAreaId !== save.adventure?.areaId) {
    return 'Canonical currentAreaId must match the active adventure area.';
  }
  if (
    resolution.type === 'adventure'
    && ctx.world.areas.find((area) => area.id === save.currentAreaId)?.type !== 'adventure'
  ) {
    return 'Adventure resolution requires the canonical current location to be an adventure area.';
  }
  if (resolution.type === 'adventure' && resolution.gold !== undefined) {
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
  if (resolution.type === 'adventure' && resolution.battle && resolution.adventureEnd) {
    return 'Adventure resolution cannot start a battle and end the adventure in the same turn.';
  }
  if (resolution.type === 'adventure' && resolution.showcase) {
    if (!save.adventure?.campaignZero) return 'Only Campaign 0 has showcase steps.';
    const expected = nextShowcaseStep(save.adventure);
    if (resolution.showcase !== expected) {
      return expected
        ? `Campaign 0 expects the showcase step "${expected}" next.`
        : 'Campaign 0 has already completed every showcase step.';
    }
  }
  if (resolution.type === 'adventure' && resolution.questOffers?.length) {
    const questOfferError = validateQuestOffers(ctx, save, resolution.questOffers);
    if (questOfferError) return questOfferError;
  }
  if (resolution.type === 'adventure' && resolution.battle) {
    const enemyId = resolution.battle.enemyId;
    const enemy = ctx.world.enemies?.find((entry) => entry.id === enemyId);
    if (!enemy) return `Enemy "${resolution.battle.enemyId}" not found.`;
  }
  if (resolution.type === 'battle') {
    if (node !== 'battle.resolving' || !save.battleState) {
      return `Battle resolution requires battle.resolving with active battle state, received ${node}.`;
    }
    if (resolution.playerHpAfter < 0 || resolution.playerHpAfter > save.player.maxHp) {
      return 'playerHpAfter is outside legal bounds.';
    }
    const enemyIds = new Set(save.battleState.enemies.map((enemy) => enemy.id));
    for (const enemy of resolution.enemyHpAfter) {
      if (!enemyIds.has(enemy.enemyId)) return `Unknown battle target: ${enemy.enemyId}`;
      const target = save.battleState.enemies.find((entry) => entry.id === enemy.enemyId)!;
      if (enemy.hp < 0 || enemy.hp > target.maxHp) {
        return `Enemy hp is outside legal bounds for ${enemy.enemyId}.`;
      }
    }
    if (resolution.battleEnd?.outcome === 'victory' && resolution.enemyHpAfter.some((enemy) => enemy.hp > 0)) {
      return 'Battle victory requires every enemy to have hp <= 0.';
    }
  }
  if (resolution.type === 'adventure') {
    const endsTurn = Boolean(resolution.adventureEnd || resolution.battle);
    if ((!endsTurn && resolution.choices.length !== 3) || (endsTurn && resolution.choices.length !== 0)) {
      return 'Adventure resolution choices must contain exactly three entries, or zero for battle/end.';
    }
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
    const validationError = validateCommandForNode(workingSave, event.command);
    if (validationError) {
      return {
        result: { success: false, ...validationError, stateChanged: false },
        nextSave: workingSave,
      };
    }

    const parsed = parseCommand(event.command);
    if (!parsed) {
      return {
        result: { success: false, refusal: { code: 'invalidCommand' }, message: 'Invalid command format.', stateChanged: false },
        nextSave: workingSave,
      };
    }

    const screen = getScreen(parsed.screenName);
    if (!screen) {
      const available = listScreens().map((entry) => entry.name).join(', ');
      return {
        result: { success: false, refusal: { code: 'invalidCommand' }, message: `Unknown screen: "${parsed.screenName}". Available: ${available}`, stateChanged: false },
        nextSave: workingSave,
      };
    }
    if (!screen.actions.includes(parsed.action)) {
      return {
        result: {
          success: false,
          refusal: { code: 'invalidCommand' },
          message: `Unknown action "${parsed.action}" for ${parsed.screenName}. Available: ${screen.actions.join(', ')}`,
          stateChanged: false,
        },
        nextSave: workingSave,
      };
    }

    const result = screen.execute(workingContext, parsed.action, parsed.args);
    if (result.stateChanged) {
      updateCheckpoint(
        workingSave,
        `command:${event.command}`,
        deriveStateNode(workingSave),
      );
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
    updateCheckpoint(workingSave, 'adventure:start', deriveStateNode(workingSave));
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
    workingSave.resumeCheckpoint.stateNode = 'error_recovery';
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
  updateCheckpoint(workingSave, `gm:${event.resolution.type}`, deriveStateNode(workingSave));
  return {
    result: {
      success: true,
      message: `${event.resolution.type} resolution committed.`,
      stateChanged: true,
    },
    nextSave: workingSave,
  };
}
