// anify-engine — Core game engine for Anify TRPG

// Types
export type * from '../types/world-metadata.ts';
export type * from '../types/save.ts';
export * from '../types.ts';

// Interfaces
export type { DataProvider, StateStorage, ActionResult, GameContext } from '../interfaces.ts';

// Engines
export { GameEngine } from '../engine.ts';
export type { EngineCapabilities, EngineScreenCapability } from '../engine.ts';
export type {
  EngineCommandArgSchema,
  EngineCommandArgType,
  EngineCommandPermission,
  EngineCommandSchema,
  EngineCommandStateImpact,
  EngineCommandTransport,
} from '../command-schemas.ts';
export {
  initBattle,
  calcEquippedStats,
  playerAttack,
  enemyTurn,
  tickCooldowns,
  isBattleOver,
  calculateRewards,
} from '../combat-engine.ts';
export {
  evaluateCondition,
  isQuestCompletable,
  applyRewards,
  findDynamicQuest,
  registerDynamicQuest,
  activateDynamicQuest,
  completeDynamicQuest,
} from '../quest-engine.ts';
export {
  tickCampaigns,
  getActiveCampaignName,
  getActiveCampaignTask,
  getAreaStoryTaskContext,
  getCampaignTaskByFlag,
} from '../campaign-engine.ts';
// Campaign & narrative types
export type * from '../campaign-types.ts';
export * from '../narrative-types.ts';

// Layered engine skeleton exports
export * from '../app/index.ts';
