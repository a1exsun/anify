import { inventoryQuantity } from './app/actions/inventory.ts';
// src/engine.ts — GameEngine: state machine + command dispatch

import type { DataProvider, StateStorage, ActionResult, GameContext } from './interfaces.ts';
import type { CoreSaveData, PlayerCompanion, SaveLanguage } from './types.ts';
import { createDefaultSave } from './types.ts';
import { listScreens } from './screens/index.ts';
import type { WorldMetadata, WorldMetaQuest, WorldMetaQuestObjective } from './types/world-metadata.ts';
import type { CampaignMeta } from './campaign-types.ts';
import { tickCampaigns, getActiveCampaignName } from './campaign-engine.ts';
import { applyRewards, completeDynamicQuest, evaluateCondition } from './quest-engine.ts';
import { resolveWorldDefaultAreaId } from './app/world/resolveWorldDefaultArea.ts';
import {
  buildEngineCommandSchemas,
  ENGINE_ERROR_CATALOG,
  type EngineCommandSchema,
} from './command-schemas.ts';
import { byLanguage } from './i18n.ts';
import { applyEngineEvent } from './state-machine.ts';
import type { GmResolution } from './types.ts';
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

const GLOBAL_SHORTCUTS = {
  c: 'character.show',
  i: 'inventory.show',
  j: 'quest.active',
  m: 'map.show',
} as const;

export interface EngineScreenCapability {
  name: string;
  description: string;
  actions: string[];
  helpActions: string[];
  webRoute?: string;
}

export interface EngineCapabilities {
  version: number;
  commandFormat: string;
  metaCommands: string[];
  globalShortcuts: Record<string, string>;
  screens: EngineScreenCapability[];
  commandSchemas: EngineCommandSchema[];
  errorCatalog: Record<string, string>;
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

  async listWorlds(): Promise<string[]> {
    return this.dataProvider.listWorlds();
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

  hydrateSave(save: CoreSaveData): void {
    this.commitNextSave(cloneCanonicalSave(save));
    this.stateStorage.save(this.save!);
  }

  /**
   * Persist current save to storage (for external callers that modify save directly).
   */
  persistSave(): void {
    if (this.save) {
      this.syncStaticQuests();
      this.syncDynamicQuests();
      this.syncCampaignDrivenTasks();
      this.save.lastSaved = new Date().toISOString();
      this.stateStorage.save(this.save);
    }
  }

  getCampaigns(): CampaignMeta[] {
    return this.campaigns;
  }

  getCapabilities(): EngineCapabilities {
    const screens = listScreens();
    const commandSchemas = buildEngineCommandSchemas(screens);
    const metaCommands = commandSchemas
      .filter((entry) => entry.transport === 'meta')
      .map((entry) => entry.usage);

    return {
      version: 2,
      commandFormat: 'screen.action [args]',
      metaCommands,
      globalShortcuts: { ...GLOBAL_SHORTCUTS },
      screens: screens.map((screen) => ({
        name: screen.name,
        description: screen.description,
        actions: [...screen.actions],
        helpActions: [...(screen.helpActions ?? screen.actions)],
        webRoute: screen.webRoute,
      })),
      commandSchemas,
      errorCatalog: { ...ENGINE_ERROR_CATALOG },
    };
  }

  private getContext(): GameContext | null {
    if (!this.world || !this.save) return null;
    return {
      world: this.world,
      save: this.save,
      worldId: this.save.worldId,
      campaigns: this.campaigns,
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

  applyGmResolution(resolution: GmResolution): ActionResult {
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

  /**
   * Get full status summary.
   */
  getStatus(): ActionResult {
    const ctx = this.getContext();
    if (!ctx) {
      return {
        success: false,
        message: 'No world loaded.',
        stateChanged: false,
      };
    }

    const { world, save } = ctx;
    const activeAreaId = save.currentAreaId;
    const area = world.areas.find((a) => a.id === activeAreaId);
    const p = save.player;

    const dq = save.dynamicQuests;
    const activeQuestCount = dq.activeQuestIds.length;
    const completedQuestCount = dq.completedQuestIds.length;

    const campaignLine = getActiveCampaignName(this.campaigns, save.storyProgress) ?? 'none';

    const lines = [
      `=== ${world.world.name} ===`,
      `Location: ${area?.name ?? activeAreaId ?? 'Unknown'}`,
      `Level: ${p.level}  EXP: ${p.exp}`,
      `HP: ${p.hp}/${p.maxHp}  MP: ${p.mp}/${p.maxMp}  SP: ${p.sp}/${p.maxSp}`,
      `Gold: ${p.gold}  Gem: ${p.gem}`,
      `Inventory: ${save.inventory.length} item(s)`,
      `Active Quests: ${activeQuestCount}`,
      `Completed Quests: ${completedQuestCount}`,
      `Active Campaigns: ${campaignLine}`,
      `Visited Areas: ${save.visitedAreas.length}/${world.areas.length}`,
    ];

    if (save.battleState) {
      lines.push(`** IN BATTLE ** (turn ${save.battleState.turn})`);
    }

    return {
      success: true,
      message: lines.join('\n'),
      stateChanged: false,
    };
  }

  /**
   * Get help text listing all screens and actions.
   */
  getHelp(): string {
    const language = this.save?.language;
    const lines = [
      'Available commands:',
      '',
      'Meta commands:',
      '  world list              List available worlds',
      '  world load <worldId>    Load a world',
      '  status                  Show game status',
      '  help                    Show this help',
      '  reset                   Reset progress (clear save & narrative)',
      '',
      'Screen commands (format: screen.action [args]):',
    ];

    for (const screen of listScreens()) {
      const visibleActions = screen.helpActions ?? screen.actions;
      if (visibleActions.length === 0) continue;

      const webNote = screen.webRoute ? `  [Web: ${screen.webRoute}]` : '';
      lines.push(`  ${screen.name} — ${screen.description}${webNote}`);
      for (const action of visibleActions) {
        lines.push(`    ${screen.name}.${action}`);
      }
    }

    lines.push('');
    lines.push(byLanguage(language, {
      en: 'Global shortcuts (available in any mode):',
      zh: 'Global shortcuts (任何模式下可用):',
    }));
    lines.push(byLanguage(language, {
      en: '  c    View character  [Web: CharacterPanel]',
      zh: '  c    查看角色  [Web: CharacterPanel]',
    }));
    lines.push(byLanguage(language, {
      en: '  i    View inventory  [Web: InventoryPanel]',
      zh: '  i    查看背包  [Web: InventoryPanel]',
    }));
    lines.push(byLanguage(language, {
      en: '  j    Current quests  [Web: TasksPanel]',
      zh: '  j    当前任务  [Web: TasksPanel]',
    }));
    lines.push(byLanguage(language, {
      en: '  m    View map  [Web: MapPanel]',
      zh: '  m    查看地图  [Web: MapPanel]',
    }));

    return lines.join('\n');
  }
}
