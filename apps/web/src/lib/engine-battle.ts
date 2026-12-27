import type { ActionResult, BattleState, CoreSaveData, BattleEvent } from '@/types/engine';
import type { ActionRule } from '@anify/module-contract';
import type { LoadedWorld } from './worldApiResponse.ts';

import type { BattleCombatant, BattleItem, BattleSkill } from '@/lib/battle-view-model';

export interface EngineBattleActionOption {
  id: string;
  name: string;
  target: ActionRule['target'];
  available: boolean;
  errorCode: string | null;
  failureReason: string | null;
}

export interface EngineBattleItemOption extends EngineBattleActionOption {
  quantity: number;
}

export interface ParsedBattleShowData {
  skills: BattleSkill[];
  items: BattleItem[];
  skillOptions: Record<string, EngineBattleActionOption>;
  itemOptions: Record<string, EngineBattleItemOption>;
}

export interface DerivedBattleFeedback {
  enemyDialogueLine: string | null;
  partyDamageAmount: number | null;
}

export interface BattleActionGridState {
  phase: 'active' | 'victory' | 'defeat' | 'empty';
  enemyResponseDelayActive: boolean;
  requestPending: boolean;
  optionsLoading: boolean;
  hasCachedOptions: boolean;
}

const FALLBACK_PLAYER_AVATAR = '🛡️';
const FALLBACK_ENEMY_AVATAR = '☠️';

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseTargetType(value: unknown): ActionRule['target'] {
  return value === 'self' || value === 'enemy_single' || value === 'enemy_all' || value === 'none'
    ? value
    : 'none';
}

function parseBattleActionOption(value: unknown): EngineBattleActionOption | null {
  const obj = asObject(value);
  if (!obj || typeof obj.id !== 'string' || typeof obj.name !== 'string') return null;
  return {
    id: obj.id,
    name: obj.name,
    target: parseTargetType(obj.target),
    available: obj.available === true,
    errorCode: typeof obj.errorCode === 'string' ? obj.errorCode : null,
    failureReason: typeof obj.failureReason === 'string' ? obj.failureReason : null,
  };
}

function parseBattleItemOption(value: unknown): EngineBattleItemOption | null {
  const base = parseBattleActionOption(value);
  if (!base) return null;
  const obj = asObject(value);
  if (!obj) return null;
  return {
    ...base,
    quantity: typeof obj.quantity === 'number' ? obj.quantity : 0,
  };
}

export function parseBattleShowData(
  result: ActionResult,
  world: LoadedWorld | null,
): ParsedBattleShowData {
  const data = asObject(result.data);
  const rawSkills = data && Array.isArray(data.skills) ? data.skills : [];
  const rawItems = data && Array.isArray(data.items) ? data.items : [];

  const grimoire = world?.grimoire ?? [];
  const worldItems = world?.items ?? [];

  const skillOptionsList = rawSkills
    .map((entry) => parseBattleActionOption(entry))
    .filter((entry): entry is EngineBattleActionOption => !!entry)
    .filter((entry) => {
      const ability = grimoire.find((candidate) => candidate.id === entry.id);
      return !!ability?.action;
    });
  const itemOptionsList = rawItems
    .map((entry) => parseBattleItemOption(entry))
    .filter((entry): entry is EngineBattleItemOption => !!entry)
    .filter((entry) => !!worldItems.find((candidate) => candidate.id === entry.id)?.useAction);

  const skills = skillOptionsList.map<BattleSkill>((entry) => {
    const ability = grimoire.find((candidate) => candidate.id === entry.id)!;
    const action = ability.action!;
    return {
      id: entry.id,
      name: ability.name,
      icon: ability.icon,
      description: ability.description,
      target: action.target,
      action,
    };
  });

  const items = itemOptionsList.map<BattleItem>((entry) => {
    const item = worldItems.find((candidate) => candidate.id === entry.id)!;
    return {
      id: entry.id,
      name: item.name,
      icon: item.icon,
      description: item.description,
      target: item.useAction!.target,
      quantity: entry.quantity,
    };
  });

  return {
    skills,
    items,
    skillOptions: Object.fromEntries(skillOptionsList.map((entry) => [entry.id, entry])),
    itemOptions: Object.fromEntries(itemOptionsList.map((entry) => [entry.id, entry])),
  };
}

function mapPlayerCombatant(
  battle: BattleState,
  save: CoreSaveData,
  playerName?: string,
): BattleCombatant {
  const player = battle.playerCombatant;
  return {
    id: player.id,
    name: playerName || player.name,
    avatar: FALLBACK_PLAYER_AVATAR,
    hp: player.hp,
    maxHp: player.maxHp,
    mp: save.player.mp,
    maxMp: save.characterStats.effectiveMaxMp,
    spd: player.speed,
    isEnemy: false,
  };
}

function mapEnemyCombatant(enemy: BattleState['enemies'][number]): BattleCombatant {
  return {
    id: enemy.id,
    name: enemy.name,
    avatar: FALLBACK_ENEMY_AVATAR,
    hp: enemy.hp,
    maxHp: enemy.maxHp,
    mp: 0,
    maxMp: 0,
    spd: enemy.speed,
    isEnemy: true,
    status: enemy.hp <= 0 ? ['Defeated'] : undefined,
  };
}

export function mapBattleStateToCombatants(
  battle: BattleState,
  save: CoreSaveData,
  playerName?: string,
): { party: BattleCombatant[]; enemies: BattleCombatant[] } {
  return {
    party: [mapPlayerCombatant(battle, save, playerName)],
    enemies: battle.enemies.map((enemy) => mapEnemyCombatant(enemy)),
  };
}

export function deriveBattleFeedback(
  events: BattleEvent[],
  enemyIds: string[],
  playerId: string,
): DerivedBattleFeedback {
  const enemies = new Set(enemyIds);
  let enemyDialogueLine: string | null = null;
  let damage = 0;
  for (const event of events) {
    if (!enemies.has(event.actorId)) continue;
    enemyDialogueLine = event.text;
    if (event.type === 'damage' && event.targetId === playerId) damage += event.amount;
  }
  return {
    enemyDialogueLine,
    partyDamageAmount: damage > 0 ? damage : null,
  };
}

export function shouldDisableBattleActionGrid(state: BattleActionGridState): boolean {
  if (state.phase !== 'active') return true;
  if (state.enemyResponseDelayActive || state.requestPending) return true;
  return state.optionsLoading && !state.hasCachedOptions;
}
