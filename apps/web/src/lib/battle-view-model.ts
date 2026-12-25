import type { ActionRule, ActionTargetType } from '@/types/world-metadata';

type BattlePhase = 'active' | 'victory' | 'defeat' | 'empty';
export type BattleActionId = 'attack' | 'skill' | 'item';

export interface BattleCombatant {
  id: string;
  name: string;
  avatar: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  spd: number;
  isEnemy: boolean;
  status?: string[];
}

export interface BattleSkill {
  id: string;
  name: string;
  icon: string;
  description: string;
  target: ActionTargetType;
  action: ActionRule | null;
}

export interface BattleItem {
  id: string;
  name: string;
  icon: string;
  description: string;
  target: ActionTargetType;
  quantity: number;
}

export interface BattleSelection {
  action: BattleActionId | null;
  skillId: string | null;
  itemId: string | null;
}

export interface BattleSession {
  phase: BattlePhase;
  outcome: string | null;
  party: BattleCombatant[];
  enemies: BattleCombatant[];
  skills: BattleSkill[];
  items: BattleItem[];
  turn: number;
  battleLog: string[];
  skillCooldowns: Record<string, number>;
  selection: BattleSelection;
  enemyDialogueLine: string | null;
  enemyDialogueVersion: number;
  partyDamageFlashAmount: number | null;
  partyDamageFlashTargetId: string | null;
  partyDamageFlashVersion: number;
}
