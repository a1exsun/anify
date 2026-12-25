import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useSave } from '@/hooks/useSave';
import { useDispatch } from '@/hooks/useDispatch';
import {
  deriveBattleFeedback,
  mapBattleStateToCombatants,
  parseBattleShowData,
  type EngineBattleActionOption,
  type EngineBattleItemOption,
} from '@/lib/engine-battle';
import type {
  BattleActionId,
  BattleItem,
  BattleSelection,
  BattleSession,
  BattleSkill,
} from '@/lib/battle-view-model';
import type { CoreSaveData } from '@/types/engine';
import type { WorldMetadata } from '@/types/world-metadata';
import i18n from '@/i18n';

interface UseEngineBattleSessionOptions {
  enabled: boolean;
  world: WorldMetadata | null;
  initKey: string;
}

type EngineBattleEndKind = 'continue' | 'return_to_world';

export interface EngineBattleEndState {
  version: number;
  kind: EngineBattleEndKind;
  phase: 'victory' | 'defeat' | 'fled';
  message: string;
  areaId?: string | null;
}

function createEmptySelection(): BattleSelection {
  return {
    action: null,
    skillId: null,
    itemId: null,
  };
}

function isEnemyTargetSelectionPending(
  selection: BattleSelection,
  selectedSkill: BattleSkill | null,
  selectedItem: BattleItem | null,
): boolean {
  if (selection.action === 'attack') return true;
  if (selection.action === 'skill') return selectedSkill?.target === 'enemy_single';
  if (selection.action === 'item') return selectedItem?.target === 'enemy_single';
  return false;
}

/** Quests that a battle completes, and the level their rewards bring, are only in the save. */
function describeQuests(before: CoreSaveData, after: CoreSaveData, world: WorldMetadata): string[] {
  const newIn = (now: string[] = [], then: string[] = []) => now.filter((id) => !then.includes(id));
  const names = [
    ...newIn(after.quests.completedQuests, before.quests.completedQuests)
      .map((id) => world.quests.find((quest) => quest.id === id)?.name),
    ...newIn(after.dynamicQuests.completedQuestIds, before.dynamicQuests.completedQuestIds)
      .map((id) => after.dynamicQuests.quests.find((quest) => quest.id === id)?.name),
  ].filter((name) => name !== undefined);
  if (names.length === 0) return [];
  const [from, to] = [before.player.level, after.player.level];
  return [
    ...names.map((name) => i18n.t('battle.questCompleted', { name })),
    ...(to > from ? [i18n.t('battle.levelUp', { from, to })] : []),
  ];
}

function appendTarget(command: string, targetId?: string): string {
  return targetId ? `${command} ${targetId}` : command;
}

function isAliveEnemyTarget(save: CoreSaveData | null, targetId: string | undefined): boolean {
  if (!targetId) return false;
  return !!save?.battleState?.enemies.some((enemy) => enemy.id === targetId && enemy.hp > 0);
}

export function useEngineBattleSession(options: UseEngineBattleSessionOptions) {
  const { enabled, world, initKey } = options;
  const { save: liveSave, record } = useSave();
  const { dispatch, dispatchExplained } = useDispatch();

  const sourceSave: CoreSaveData | null = liveSave;

  const battle = sourceSave?.battleState ?? null;
  const battleEnemies = battle?.enemies ?? [];

  const [selection, setSelection] = useState<BattleSelection>(createEmptySelection);
  const [skills, setSkills] = useState<BattleSkill[]>([]);
  const [items, setItems] = useState<BattleItem[]>([]);
  const [skillOptions, setSkillOptions] = useState<Record<string, EngineBattleActionOption>>({});
  const [itemOptions, setItemOptions] = useState<Record<string, EngineBattleItemOption>>({});
  const [requestPending, setRequestPending] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [endState, setEndState] = useState<EngineBattleEndState | null>(null);
  const [, setEndVersion] = useState(0);
  const [enemyDialogueLine, setEnemyDialogueLine] = useState<string | null>(null);
  const [enemyDialogueVersion, setEnemyDialogueVersion] = useState(0);
  const [partyDamageFlashAmount, setPartyDamageFlashAmount] = useState<number | null>(null);
  const [partyDamageFlashTargetId, setPartyDamageFlashTargetId] = useState<string | null>(null);
  const [partyDamageFlashVersion, setPartyDamageFlashVersion] = useState(0);
  const battleEnemiesSignature = useMemo(
    () => battleEnemies.map((enemy) => `${enemy.id}:${enemy.hp}`).join('|'),
    [battleEnemies],
  );
  const inventorySignature = useMemo(
    () => (sourceSave?.inventory ?? []).map((entry) => `${entry.itemId}:${entry.quantity}`).join('|'),
    [sourceSave?.inventory],
  );

  const saveRef = useRef<CoreSaveData | null>(sourceSave);

  useEffect(() => {
    saveRef.current = sourceSave;
  }, [sourceSave]);

  useEffect(() => {
    if (!enabled) {
      setSelection(createEmptySelection());
      setSkills([]);
      setItems([]);
      setSkillOptions({});
      setItemOptions({});
      setRequestPending(false);
      setOptionsLoading(false);
      setEndState(null);
      setEnemyDialogueLine(null);
      setEnemyDialogueVersion(0);
      setPartyDamageFlashAmount(null);
      setPartyDamageFlashTargetId(null);
      setPartyDamageFlashVersion(0);
      return;
    }

    setSelection(createEmptySelection());
    setRequestPending(false);
    setOptionsLoading(false);
    setEndState(null);
    setEnemyDialogueLine(null);
    setEnemyDialogueVersion(0);
    setPartyDamageFlashAmount(null);
    setPartyDamageFlashTargetId(null);
    setPartyDamageFlashVersion(0);
  }, [enabled, initKey]);

  useEffect(() => {
    if (!enabled || !world || !battle) {
      setSkills([]);
      setItems([]);
      setSkillOptions({});
      setItemOptions({});
      return;
    }

    let cancelled = false;
    setOptionsLoading(true);

    void dispatch('battle.show')
      .then((result) => {
        if (cancelled || !result.success) return;
        const parsed = parseBattleShowData(result, world);
        setSkills(parsed.skills);
        setItems(parsed.items);
        setSkillOptions(parsed.skillOptions);
        setItemOptions(parsed.itemOptions);
      })
      .finally(() => {
        if (!cancelled) {
          setOptionsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    battleEnemiesSignature,
    battle?.log.length,
    battle?.turn,
    enabled,
    inventorySignature,
    dispatch,
    sourceSave?.player.mp,
    sourceSave?.player.sp,
    world,
  ]);

  useEffect(() => {
    if (!enabled) return;
    if (!battle) {
      setSelection(createEmptySelection());
      return;
    }

    setSelection((current) => {
      if (current.action === 'skill' && current.skillId && !skillOptions[current.skillId]) {
        return createEmptySelection();
      }
      if (current.action === 'item' && current.itemId && !itemOptions[current.itemId]) {
        return createEmptySelection();
      }
      return current;
    });
  }, [battle, enabled, itemOptions, skillOptions]);

  const settleBattleAction = useCallback(async (command: string) => {
    setRequestPending(true);

    try {
      const previousSave = saveRef.current;
      const activeBattle = previousSave?.battleState;
      const result = await dispatchExplained(command);
      if (!result.success) return result;
      const settledSave = result.data?.save as CoreSaveData;
      const events = result.data?.battleEvents;
      if (!Array.isArray(events)) throw new Error('Engine battle response is missing battleEvents.');
      if (activeBattle) {
        const feedback = deriveBattleFeedback(events, activeBattle.enemies.map(enemy => enemy.id), activeBattle.playerCombatant.id);
        // The enemy's line alone would not say that the player tried to flee.
        const line = command === 'battle.flee' ? result.message : feedback.enemyDialogueLine;
        if (line) {
          setEnemyDialogueLine(line);
          setEnemyDialogueVersion(value => value + 1);
        }
        if (feedback.partyDamageAmount) {
          setPartyDamageFlashAmount(feedback.partyDamageAmount);
          setPartyDamageFlashTargetId(activeBattle.playerCombatant.id);
          setPartyDamageFlashVersion(value => value + 1);
        }
      }


      if (result.data?.defeat && result.data?.autoResolved) {
        setEndVersion((value) => {
          const nextVersion = value + 1;
          setEndState({
            version: nextVersion,
            kind: 'return_to_world',
            phase: 'defeat',
            message: result.message,
          });
          return nextVersion;
        });
        return result;
      }

      if (settledSave && !settledSave.battleState) {
        const kind: EngineBattleEndKind = settledSave.adventure ? 'continue' : 'return_to_world';
        const phase = !settledSave.adventure ? 'defeat' : command === 'battle.flee' ? 'fled' : 'victory';
        const quests = phase === 'victory' && previousSave && world ? describeQuests(previousSave, settledSave, world) : [];
        const areaId = settledSave.adventure?.areaId ?? null;

        setEndVersion((value) => {
          const nextVersion = value + 1;
          setEndState({
            version: nextVersion,
            kind,
            phase,
            // The page has its own heading for a victory.
            message: [result.message.replace(/\n(?:Victory!|战斗胜利！)(?=\n)/u, ''), ...quests].join('\n'),
            areaId,
          });
          return nextVersion;
        });
      }

      return result;
    } finally {
      setRequestPending(false);
      setSelection(createEmptySelection());
    }
  }, [dispatchExplained, world]);

  const selectedSkill = useMemo<BattleSkill | null>(() => {
    if (!selection.skillId) return null;
    return skills.find((skill) => skill.id === selection.skillId) ?? null;
  }, [selection.skillId, skills]);

  const selectedItem = useMemo<BattleItem | null>(() => {
    if (!selection.itemId) return null;
    return items.find((item) => item.id === selection.itemId) ?? null;
  }, [items, selection.itemId]);

  const canTargetCombatant = useCallback((combatantId: string) => {
    const battleState = saveRef.current?.battleState;
    if (!battleState) return false;
    return isEnemyTargetSelectionPending(selection, selectedSkill, selectedItem)
      && battleState.enemies.some((enemy) => enemy.id === combatantId && enemy.hp > 0);
  }, [selectedItem, selectedSkill, selection]);

  const executeSelectedTargetAction = useCallback((targetId: string) => {
    if (!canTargetCombatant(targetId)) return;

    if (selection.action === 'attack') {
      void settleBattleAction(appendTarget('battle.attack', targetId));
      return;
    }
    if (selection.action === 'skill' && selection.skillId) {
      void settleBattleAction(appendTarget(`battle.skill ${selection.skillId}`, targetId));
      return;
    }
    if (selection.action === 'item' && selection.itemId) {
      void settleBattleAction(appendTarget(`battle.item ${selection.itemId}`, targetId));
    }
  }, [canTargetCombatant, selection, settleBattleAction]);

  const selectAction = useCallback((action: BattleActionId, targetId?: string) => {
    if (!battle || requestPending) return;
    if (action === 'attack') {
      if (isAliveEnemyTarget(saveRef.current, targetId)) {
        void settleBattleAction(appendTarget('battle.attack', targetId));
        return;
      }
      setSelection({ action: 'attack', skillId: null, itemId: null });
      return;
    }

    setSelection({
      action,
      skillId: null,
      itemId: null,
    });
  }, [battle, requestPending, settleBattleAction]);

  const selectSkill = useCallback((skillId: string, targetId?: string) => {
    if (!battle || requestPending) return;
    const option = skillOptions[skillId];
    if (!option?.available) return;

    if (option.target === 'enemy_single') {
      if (isAliveEnemyTarget(saveRef.current, targetId)) {
        void settleBattleAction(appendTarget(`battle.skill ${skillId}`, targetId));
        return;
      }
      setSelection({ action: 'skill', skillId, itemId: null });
      return;
    }

    void settleBattleAction(`battle.skill ${skillId}`);
  }, [battle, requestPending, settleBattleAction, skillOptions]);

  const selectItem = useCallback((itemId: string, targetId?: string) => {
    if (!battle || requestPending) return;
    const option = itemOptions[itemId];
    if (!option?.available) return;

    if (option.target === 'enemy_single') {
      if (isAliveEnemyTarget(saveRef.current, targetId)) {
        void settleBattleAction(appendTarget(`battle.item ${itemId}`, targetId));
        return;
      }
      setSelection({ action: 'item', skillId: null, itemId });
      return;
    }

    void settleBattleAction(`battle.item ${itemId}`);
  }, [battle, itemOptions, requestPending, settleBattleAction]);

  const selectTarget = useCallback((targetId: string) => {
    executeSelectedTargetAction(targetId);
  }, [executeSelectedTargetAction]);

  /** Resolves with whether the player is still in the battle after trying. */
  const flee = useCallback(async () => {
    if (!battle || requestPending) return false;
    const result = await settleBattleAction('battle.flee');
    return result.success && !!(result.data?.save as CoreSaveData | undefined)?.battleState;
  }, [battle, requestPending, settleBattleAction]);

  const resetSession = useCallback(() => {
    setSelection(createEmptySelection());
    setEndState(null);
  }, []);

  const session = useMemo<BattleSession | null>(() => {
    if (!enabled || !world || !sourceSave) {
      return null;
    }

    if (!battle) {
      if (endState) {
        return {
          phase: endState.phase === 'fled' ? 'empty' : endState.phase,
          outcome: endState.message,
          party: [],
          enemies: [],
          skills,
          items,
          turn: 0,
          battleLog: endState.message ? [endState.message] : [],
          skillCooldowns: {},
          selection: createEmptySelection(),
          enemyDialogueLine,
          enemyDialogueVersion,
          partyDamageFlashAmount,
          partyDamageFlashTargetId,
          partyDamageFlashVersion,
        };
      }

      return {
        phase: 'empty',
        outcome: i18n.t('battle.engineSession.noActiveBattle'),
        party: [],
        enemies: [],
        skills: [],
        items: [],
        turn: 0,
        battleLog: ['No active battle.'],
        skillCooldowns: {},
        selection: createEmptySelection(),
        enemyDialogueLine: null,
        enemyDialogueVersion: 0,
        partyDamageFlashAmount: null,
        partyDamageFlashTargetId: null,
        partyDamageFlashVersion: 0,
      };
    }

    const mapped = mapBattleStateToCombatants(battle, sourceSave, record?.profile.name);
    const phase = (battle.playerCombatant?.hp ?? 1) <= 0 ? 'defeat' : 'active';

    return {
      phase,
      outcome: phase === 'defeat' ? i18n.t('battle.engineSession.playerDefeated') : null,
      party: mapped.party,
      enemies: mapped.enemies,
      skills,
      items,
      turn: battle.turn,
      battleLog: battle.log.map((entry) => String(entry).trim()).filter(Boolean),
      skillCooldowns: { ...(battle.skillCooldowns ?? {}) },
      selection,
      enemyDialogueLine,
      enemyDialogueVersion,
      partyDamageFlashAmount,
      partyDamageFlashTargetId,
      partyDamageFlashVersion,
    };
  }, [
    battle,
    enabled,
    endState,
    enemyDialogueLine,
    enemyDialogueVersion,
    initKey,
    items,
    partyDamageFlashAmount,
    partyDamageFlashTargetId,
    partyDamageFlashVersion,
    record?.profile.name,
    selection,
    skills,
    sourceSave,
    world,
    i18n.language,
  ]);

  return {
    session,
    selectedSkill,
    selectedItem,
    needsEnemyTarget: isEnemyTargetSelectionPending(selection, selectedSkill, selectedItem),
    canTargetCombatant,
    getSkillAvailability: (skill: BattleSkill) => {
      const option = skillOptions[skill.id];
      return {
        available: option?.available ?? false,
        reason: option?.failureReason ?? option?.errorCode ?? null,
      };
    },
    getItemAvailability: (item: BattleItem) => {
      const option = itemOptions[item.id];
      return {
        available: option?.available ?? false,
        reason: option?.failureReason ?? option?.errorCode ?? null,
      };
    },
    selectAction,
    selectSkill,
    selectItem,
    selectTarget,
    flee,
    requestPending,
    optionsLoading,
    endState,
    resetSession,
  };
}
