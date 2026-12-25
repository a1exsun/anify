import { inventoryQuantity } from './app/actions/inventory.ts';
// src/engine.ts — GameEngine: state machine + command dispatch

import type { DataProvider, StateStorage, ActionResult, GameContext } from './interfaces.ts';
import type { CoreSaveData, PlayerCompanion, SaveLanguage } from './types.ts';
import { createDefaultSave } from './types.ts';
import type { WorldMetadata, WorldMetaQuest, WorldMetaQuestObjective } from './types/world-metadata.ts';
import type { CampaignMeta } from './campaign-types.ts';
import { tickCampaigns, getActiveCampaignName } from './campaign-engine.ts';
import { applyRewards, completeDynamicQuest, evaluateCondition } from './quest-engine.ts';
import { resolveWorldDefaultAreaId } from './app/world/resolveWorldDefaultArea.ts';
import { applyEngineEvent } from './state-machine.ts';
import type { AdventureResolution } from './types.ts';
import { validateNumericWorldContent } from './balance/validate-numeric-content.ts';

function cloneCanonicalSave(input: CoreSaveData): CoreSaveData {
  if (
    input.version !== 5
    || !input.language
    || !input.narrative
    || !input.resumeCheckpoint
    || !input.storyProgress
  ) {
    throw new Error('Stored game state does not match the canonical v5 save schema.');
  }
  return JSON.parse(JSON.stringify(input)) as CoreSaveData;
}

export class GameEngine {
  private dataProvider: DataProvider;
  private stateStorage: StateStorage;
  private world: WorldMetadata | null = null;
  private save: CoreSaveData | null = null;
  private campaigns: CampaignMeta[] = [];

  constructor(dataProvider: DataProvider, stateStorage: StateStorage) {
    this.dataProvider = dataProvider;
    this.stateStorage = stateStorage;
  }

  /** `companion` joins only a save created by this call; an existing save keeps its own. */
  async loadWorld(worldId: string, language: SaveLanguage, companion?: PlayerCompanion, deferPrologue = false): Promise<ActionResult> {
    const existing = this.stateStorage.load();
    const loadedWorld = await this.dataProvider.loadWorld(worldId, language);
    const loadedCampaigns = await this.dataProvider.loadCampaigns?.(worldId, language) ?? [];
    this.world = {
      ...loadedWorld,
      campaigns: loadedCampaigns.length > 0 ? loadedCampaigns : undefined,
    };
    const numericValidation = validateNumericWorldContent(this.world);
    const numericErrors = numericValidation.issues.filter((issue) => issue.severity === 'error').length;
    const numericWarnings = numericValidation.issues.filter((issue) => issue.severity === 'warning').length;
    this.campaigns = loadedCampaigns;

    // Try loading existing save
    if (existing && existing.worldId === worldId) {
      this.save = cloneCanonicalSave(existing);
      this.save.language = language;
      this.stateStorage.save(this.save);

      // Tick campaigns on load to catch up
      if (this.campaigns.length > 0) {
        this.tickCampaignsInternal();
      }

      if (this.syncStaticQuests() || this.syncDynamicQuests() || this.syncCampaignDrivenTasks()) {
        this.stateStorage.save(this.save);
      }

      return {
        success: true,
        message: `World "${this.world.world.name}" loaded. Resumed save (last saved: ${existing.lastSaved}).${numericErrors || numericWarnings ? ` Numeric validation: ${numericErrors} error(s), ${numericWarnings} warning(s).` : ''}`,
        stateChanged: false,
        data: {
          numericValidationIssues: numericValidation.issues,
        },
      };
    }

    // Reality waits in the origin town until the player chooses the painting.
    const campaignZero = this.world.world.campaignZero;
    this.save = createDefaultSave(
      worldId,
      campaignZero?.originAreaId ?? resolveWorldDefaultAreaId(this.world),
      language,
      this.world,
    );
    if (companion) this.save.companion = companion;

    // Activate initial campaigns (those with no prerequisites)
    if (this.campaigns.length > 0) {
      this.tickCampaignsInternal();
    }

    this.syncStaticQuests();
    this.syncDynamicQuests();
    this.syncCampaignDrivenTasks();

    this.stateStorage.save(this.save);
    if (campaignZero && !deferPrologue) {
      const started = this.startAdventure(campaignZero.areaId);
      if (!started.success) throw new Error(`Campaign 0 cannot start: ${started.message}`);
    }
    return {
      success: true,
      message: `World "${this.world.world.name}" loaded. New game started at ${this.save.currentAreaId}.${numericErrors || numericWarnings ? ` Numeric validation: ${numericErrors} error(s), ${numericWarnings} warning(s).` : ''}`,
      stateChanged: true,
      data: {
        numericValidationIssues: numericValidation.issues,
      },
    };
  }

  getWorld(): WorldMetadata | null {
    return this.world;
  }

  getSave(): CoreSaveData | null {
    return this.save;
  }

  private getContext(): GameContext | null {
    if (!this.world || !this.save) return null;
    return {
      world: this.world,
      save: this.save,
      worldId: this.save.worldId,
    };
  }

  private commitNextSave(nextSave: CoreSaveData): void {
    if (!this.save) {
      this.save = nextSave;
      return;
    }

    for (const key of Object.keys(this.save) as Array<keyof CoreSaveData>) {
      if (!(key in nextSave)) {
        delete (this.save as Partial<CoreSaveData>)[key];
      }
    }

    Object.assign(this.save, nextSave);
  }

  private commitTransition(
    transition: ReturnType<typeof applyEngineEvent>,
  ): ActionResult {
    const { result, nextSave } = transition;
    if (!result.stateChanged) return result;

    this.commitNextSave(nextSave);
    this.syncStaticQuests();
    this.syncDynamicQuests();
    this.syncCampaignDrivenTasks();
    this.save!.lastSaved = new Date().toISOString();
    this.stateStorage.save(this.save!);
    return result;
  }

  private syncCampaignDrivenTasks(): boolean {
    if (!this.save || this.campaigns.length === 0) return false;
    const beforeProgress = JSON.stringify(this.save.storyProgress);
    const beforePhase = this.save.narrative.activeCampaignPhase ?? null;
    tickCampaigns(this.campaigns, this.save.storyProgress, this.save.flags);
    this.save.narrative.activeCampaignPhase = getActiveCampaignName(this.campaigns, this.save.storyProgress);
    return beforeProgress !== JSON.stringify(this.save.storyProgress)
      || beforePhase !== (this.save.narrative.activeCampaignPhase ?? null);
  }

  /**
   * Tick campaigns and persist if changed.
   */
  tickCampaignsInternal(): { completed: string[]; activated: string[] } {
    if (!this.save || this.campaigns.length === 0) {
      return { completed: [], activated: [] };
    }
    const result = tickCampaigns(this.campaigns, this.save.storyProgress, this.save.flags);
    this.save.narrative.activeCampaignPhase = getActiveCampaignName(this.campaigns, this.save.storyProgress);
    if (result.completed.length > 0 || result.activated.length > 0 || result.completedTasks.length > 0) {
      this.save.lastSaved = new Date().toISOString();
      this.stateStorage.save(this.save);
    }
    return result;
  }

  private isStaticQuestObjectiveCompleted(objective: WorldMetaQuestObjective, questId: string): boolean {
    if (!this.save) return false;

    switch (objective.type) {
      case 'collect': {
        if (!objective.target) return false;
        return inventoryQuantity(this.save.inventory, objective.target) >= objective.count;
      }
      case 'talk': {
        if (!objective.target) return false;
        return this.save.flags[`talked:${objective.target}`] === true;
      }
      case 'explore': {
        if (!objective.target) return false;
        return this.save.visitedAreas.includes(objective.target);
      }
      case 'kill': {
        if (!objective.target) return false;
        return (this.save.quests.enemyDefeats?.[questId]?.[objective.target] ?? 0) >= objective.count;
      }
      default:
        return false;
    }
  }

  private isStaticQuestCompletable(quest: WorldMetaQuest): boolean {
    if (!this.save) return false;
    const save = this.save;

    if (quest.completionConditions && quest.completionConditions.length > 0) {
      return quest.completionConditions.every((condition) => (
        evaluateCondition(condition, save.player, save.inventory, save.narrative, save.flags, save.quests.enemyDefeats?.[quest.id])
      ));
    }

    return quest.objectives.length > 0
      && quest.objectives.every((objective) => this.isStaticQuestObjectiveCompleted(objective, quest.id));
  }

  private areQuestPrerequisitesMet(quest: WorldMetaQuest, completed: Set<string>): boolean {
    const prerequisites = quest.prerequisites ?? [];
    return prerequisites.every((questId) => completed.has(questId));
  }

  private syncStaticQuests(): boolean {
    if (!this.world || !this.save) return false;
    if (this.world.quests.length === 0) return false;

    const saveQuests = this.save.quests;
    const completed = new Set(saveQuests.completedQuests);
    let active = [...saveQuests.activeQuests];
    let changed = false;

    for (const quest of this.world.quests) {
      if (!active.includes(quest.id)) continue;
      if (!this.isStaticQuestCompletable(quest)) continue;

      active = active.filter((questId) => questId !== quest.id);
      if (!completed.has(quest.id)) {
        completed.add(quest.id);
        applyRewards(quest.rewards, this.save, this.world);
      }
      if (saveQuests.trackedQuestId === quest.id) {
        saveQuests.trackedQuestId = null;
      }
      changed = true;

      if (quest.nextQuest) {
        const nextQuest = this.world.quests.find((entry) => entry.id === quest.nextQuest);
        if (
          nextQuest
          && !completed.has(nextQuest.id)
          && !active.includes(nextQuest.id)
          && this.areQuestPrerequisitesMet(nextQuest, completed)
        ) {
          (saveQuests.enemyDefeats ??= {})[nextQuest.id] = {};
          active.push(nextQuest.id);
          changed = true;
        }
      }
    }

    if (active.length === 0) {
      const nextMain = this.world.quests.find((quest) => (
        quest.category === 'main'
        && !completed.has(quest.id)
        && this.areQuestPrerequisitesMet(quest, completed)
      ));
      if (nextMain && !active.includes(nextMain.id)) {
        (saveQuests.enemyDefeats ??= {})[nextMain.id] = {};
        active.push(nextMain.id);
        changed = true;
      }
    }

    if (!changed) return false;

    saveQuests.activeQuests = active;
    saveQuests.completedQuests = [...completed];

    if (saveQuests.trackedQuestId && !saveQuests.activeQuests.includes(saveQuests.trackedQuestId)) {
      saveQuests.trackedQuestId = null;
    }

    return true;
  }

  private syncDynamicQuests(): boolean {
    if (!this.world || !this.save) return false;

    const save = this.save;
    const dq = save.dynamicQuests;
    let changed = false;
    let progressed = true;

    while (progressed) {
      progressed = false;

      for (const questId of [...dq.activeQuestIds]) {
        const rewardLines = completeDynamicQuest(dq, questId, save, this.world, save.narrative);
        if (!rewardLines) continue;

        progressed = true;
        changed = true;
        break;
      }
    }

    if (dq.trackedQuestId && !dq.activeQuestIds.includes(dq.trackedQuestId)) {
      dq.trackedQuestId = null;
      changed = true;
    }

    if (changed && this.campaigns.length > 0) {
      this.tickCampaignsInternal();
    }

    return changed;
  }

  /**
   * Dispatch a command string like "map.show" or "explore.buy healing-potion 3".
   */
  dispatch(command: string): ActionResult {
    const ctx = this.getContext();
    if (!ctx) {
      return {
        success: false,
        message: 'No world loaded. Use "world load <worldId>" first.',
        stateChanged: false,
      };
    }

    return this.commitTransition(applyEngineEvent(ctx, this.save!, {
      type: 'command',
      command,
    }));
  }

  startAdventure(areaId: string, gmThreadId: string | null = null): ActionResult {
    const ctx = this.getContext();
    if (!ctx || !this.save) {
      return {
        success: false,
        message: 'No world loaded. Use "world load <worldId>" first.',
        stateChanged: false,
      };
    }

    return this.commitTransition(applyEngineEvent(ctx, this.save, {
      type: 'start_adventure',
      areaId,
      gmThreadId,
    }));
  }

  applyGmResolution(resolution: AdventureResolution): ActionResult {
    const ctx = this.getContext();
    if (!ctx || !this.save) {
      return {
        success: false,
        message: 'No world loaded. Use "world load <worldId>" first.',
        stateChanged: false,
      };
    }

    return this.commitTransition(applyEngineEvent(ctx, this.save, {
      type: 'gm_resolution',
      resolution,
    }));
  }
}
