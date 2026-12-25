import { createFileRoute, useNavigate, useSearch } from '@tanstack/react-router';
import { useTexture } from '@react-three/drei';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { BattleDock, type BattleDockSection } from '@/components/BattleDock';
import { Canvas } from '@react-three/fiber';
import { BattleCamera } from '@/components/battle/BattleCamera';
import { BattlePortraits } from '@/components/battle/BattlePortraits';
import type { BattlePortrait } from '@/components/battle/types';
import { AdventureCompanionBadge } from '@/components/adventure/AdventureCompanionBadge';
import { TypingIndicator } from '@/components/chat/ChatBubble';
import { ChatInput } from '@/components/ChatInput';
import { TwoByTwoActionGrid } from '@/components/TwoByTwoActionGrid';
import { GlassProgressBar } from '@/components/ui/glass-card';
import { LiquidGlass } from '@/components/ui/liquid-glass';
import { ItemIcon } from '@/components/ui/ItemIcon';
import { useEngineBattleSession } from '@/hooks/useEngineBattleSession';
import { useCharacterChatSession } from '@/hooks/useCharacterChatSession';
import { useSave } from '@/hooks/useSave';
import { useAppI18n } from '@/i18n/useAppI18n';
import { buildBattleDisplayAllies } from '@/lib/battle-display-allies';
import { usePlayerAvatar } from '@/hooks/usePlayerAvatar';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { shouldDisableBattleActionGrid } from '@/lib/engine-battle';
import type { BattleCombatant as Combatant, BattleItem } from '@/lib/battle-view-model';
import { useWorld } from '@/contexts/WorldContext';

interface BattleSearch {
  enemy?: string;
}

export const Route = createFileRoute('/_game/_trpg/battle')({
  component: BattlePage,
  validateSearch: (search: Record<string, unknown>): BattleSearch => ({
    enemy: typeof search.enemy === 'string' ? search.enemy : undefined,
  }),
});

type BattleDialogueSpeaker = 'player' | 'combatant' | 'system';

interface BattleDialogueMessage {
  id: string;
  speaker: BattleDialogueSpeaker;
  text: string;
}

interface BattleDialogueEntry {
  avatar?: string;
  isEnemy: boolean;
  currentMessage?: BattleDialogueMessage;
  name: string;
}

interface BattlePortraitTarget {
  isEnemy: boolean;
}

interface CombatantHitEffectState {
  intensity: number;
  version: number;
}

type DamageVignetteMode = 'left' | 'right' | 'both';

const BATTLE_CAMERA_START_POSITION: [number, number, number] = [0, -1.1, 0];
const BATTLE_CAMERA_HEIGHT = 1.5;
const BATTLE_CAMERA_INITIAL_PITCH = -0.12;
const BATTLE_CAMERA_FOV = 60;
const BATTLE_CAMERA_ENEMY_FOCUS_DISTANCE = 5;
const BATTLE_CAMERA_ENEMY_FOCUS_Y_OFFSET = -0.16;
const BATTLE_CAMERA_ENEMY_FOCUS_MS = 880;
const BATTLE_CAMERA_ALLY_LOOK_MS = 520;
const BATTLE_CAMERA_RESET_MS = 520;
const BATTLE_ENEMY_RESPONSE_DELAY_MS = 800;

function getBattleAllySpacing(viewportWidth: number): number {
  if (viewportWidth >= 1280) return 2.5;
  if (viewportWidth >= 1024) return 2.1;
  if (viewportWidth >= 768) return 1.7;
  if (viewportWidth >= 640) return 1.3;
  return 1.05;
}

function buildLinePosition(index: number, total: number, z: number, spacing: number): [number, number, number] {
  const centerOffset = (total - 1) / 2;
  return [(index - centerOffset) * spacing, 0, z];
}

function buildPortraitStatus(combatant: Combatant, index: number, statusLabels: string[], enemyPortraitUrl?: string) {
  const stateIcons = ['●', '■', '◆', '✦', '▲'];
  return {
    avatarUrl: combatant.isEnemy
      ? enemyPortraitUrl
      : undefined,
    name: combatant.name,
    hp: {
      current: combatant.hp,
      max: combatant.maxHp,
    },
    mp: {
      current: combatant.mp,
      max: combatant.maxMp,
    },
    stateIcon: stateIcons[index % stateIcons.length],
    state: combatant.status?.[0] ?? statusLabels[index % statusLabels.length],
  };
}

function getBattleDialogueBubbleTone(speaker: BattleDialogueSpeaker) {
  if (speaker === 'player') {
    return {
      backgroundColor: 'var(--color-chat-player-bubble)',
      cornerRadius: '18px 18px 0 18px',
      textClass: 'text-white',
    };
  }
  if (speaker === 'system') {
    return {
      backgroundColor: 'rgba(245, 158, 11, 0.18)',
      cornerRadius: '18px 18px 18px 0',
      textClass: 'text-amber-50',
    };
  }
  return {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    cornerRadius: '18px 18px 18px 0',
    textClass: 'text-white',
  };
}

function BattleDialogueBubble({ message }: { message: BattleDialogueMessage }) {
  const tone = getBattleDialogueBubbleTone(message.speaker);
  const isPlayer = message.speaker === 'player';

  return (
    <div className={`flex w-full ${isPlayer ? 'justify-end' : 'justify-start'}`}>
      <div className="inline-block max-w-[min(100%,36rem)]">
        <LiquidGlass
          aberrationIntensity={1}
          backgroundColor={tone.backgroundColor}
          blurAmount={12}
          className={`max-w-full shadow-[0_14px_36px_rgba(0,0,0,0.2)] ${isPlayer ? 'ml-auto' : ''}`}
          cornerRadius={tone.cornerRadius}
          displacementScale={42}
          padding="8px 16px"
        >
          <div className={`max-w-full whitespace-pre-line break-words text-base leading-6 ${tone.textClass}`}>
            {message.text}
          </div>
        </LiquidGlass>
      </div>
    </div>
  );
}

function buildEnemyPortraitFocusCameraPosition(pointPosition: [number, number, number]): [number, number, number] {
  return [
    pointPosition[0],
    BATTLE_CAMERA_START_POSITION[1] + BATTLE_CAMERA_ENEMY_FOCUS_Y_OFFSET,
    pointPosition[2] + BATTLE_CAMERA_ENEMY_FOCUS_DISTANCE,
  ];
}

function buildAllyPortraitFocusYaw(pointPosition: [number, number, number]): number {
  const dx = pointPosition[0] - BATTLE_CAMERA_START_POSITION[0];
  const dz = pointPosition[2] - BATTLE_CAMERA_START_POSITION[2];
  return Math.atan2(-dx, -dz);
}

function getDamageVignetteClipPath(mode: DamageVignetteMode): string | undefined {
  if (mode === 'left') return 'inset(0 50% 0 0)';
  if (mode === 'right') return 'inset(0 0 0 50%)';
  return undefined;
}

function getDamageVignetteBackground(mode: DamageVignetteMode): string {
  if (mode === 'both') {
    return 'radial-gradient(circle at center, rgba(127,29,29,0) 54%, rgba(220,38,38,0.08) 66%, rgba(220,38,38,0.28) 82%, rgba(127,29,29,0.78) 100%)';
  }
  return 'radial-gradient(circle at center, rgba(127,29,29,0) 42%, rgba(220,38,38,0.16) 64%, rgba(220,38,38,0.34) 80%, rgba(127,29,29,0.7) 100%)';
}

function getSkillMpCost(skill: { action: { effects: Array<{ type: string; resource?: string; amount?: number }> } | null }) {
  if (!skill.action) return 0;
  const costEffect = skill.action.effects.find(
    (effect) => effect.type === 'resource_delta' && effect.resource === 'mp' && typeof effect.amount === 'number' && effect.amount < 0,
  );
  return costEffect && typeof costEffect.amount === 'number' ? Math.abs(costEffect.amount) : 0;
}

function BattlePage() {
  const { t } = useAppI18n();
  const playerAvatarUrl = usePlayerAvatar();
  const navigate = useNavigate();
  const { enemy: requestedEnemyId } = useSearch({ from: '/_game/_trpg/battle' });
  const { save } = useSave();
  const {
    currentWorld,
    currentWorldId,
    isLoading: isWorldLoading,
    loadWorld,
  } = useWorld();

  const effectiveWorldId = save?.worldId ?? currentWorldId;

  useEffect(() => {
    if (!effectiveWorldId) return;
    if (currentWorld?.world.id === effectiveWorldId) return;
    void loadWorld(effectiveWorldId);
  }, [currentWorld?.world.id, effectiveWorldId, loadWorld]);

  const initKey = `${effectiveWorldId ?? 'no-world'}:${requestedEnemyId ?? 'auto'}`;
  const engineBattle = useEngineBattleSession({
    enabled: true,
    world: currentWorld,
    initKey,
  });
  const {
    session,
    selectedSkill,
    selectedItem,
    needsEnemyTarget,
    canTargetCombatant,
    getSkillAvailability,
    getItemAvailability,
    selectAction,
    selectItem,
    selectSkill,
    selectTarget,
    flee,
    resetSession,
  } = engineBattle;

  const battleStatusLabels = useMemo(
    () => [
      t('battle.status.normal'),
      t('battle.status.shielded'),
      t('battle.status.focused'),
      t('battle.status.burning'),
      t('battle.status.weakened'),
    ],
    [t],
  );

  const party = session?.party ?? [];
  const enemy = session?.enemies[0] ?? null;
  const displayAllies = useMemo(
    () => buildBattleDisplayAllies(
      save?.adventure?.partyCharacterIds ?? [],
      currentWorld?.characters ?? [],
    ),
    [currentWorld?.characters, save?.adventure?.partyCharacterIds],
  );
  const enemyPortraitLookup = useMemo(() => {
    const lookup = new Map<string, string>();

    for (const worldEnemy of currentWorld?.enemies ?? []) {
      if (!worldEnemy.portrait) continue;
      lookup.set(worldEnemy.id, worldEnemy.portrait);
      lookup.set(worldEnemy.name.trim().toLowerCase(), worldEnemy.portrait);
    }

    return lookup;
  }, [currentWorld?.enemies]);
  const enemyPortraitUrl = useMemo(() => {
    if (!enemy) return undefined;

    return enemyPortraitLookup.get(enemy.id)
      ?? enemyPortraitLookup.get(enemy.name.trim().toLowerCase())
      ?? undefined;
  }, [enemy, enemyPortraitLookup]);
  const skills = session?.skills ?? [];
  const items = session?.items ?? [];
  const battleLog = session?.battleLog ?? [];
  const selectedAction = session?.selection.action ?? null;
  const currentTurn = party[0] ?? null;
  const hasCachedActionOptions = skills.length > 0 || items.length > 0;

  const [activeDockSection, setActiveDockSection] = useState<BattleDockSection | null>(null);
  const [battleInput, setBattleInput] = useState('');
  const turnOrderScrollRef = useRef<HTMLDivElement | null>(null);
  const battleLogScrollRef = useRef<HTMLDivElement | null>(null);
  const focusRequestIdRef = useRef<string | null>(null);
  const pendingEnemyFocusRef = useRef<BattlePortrait | null>(null);
  const [focusedPortraitId, setFocusedPortraitId] = useState<string | null>(null);
  const [focusedAllyPortraitId, setFocusedAllyPortraitId] = useState<string | null>(null);
  const activeAllyCharacter = displayAllies.find((character) => character.id === focusedAllyPortraitId);
  const allyConversation = useCharacterChatSession({
    characterId: activeAllyCharacter?.id,
    pluginId: activeAllyCharacter?.pluginId,
    loadHistory: true,
  });
  const [viewportWidth, setViewportWidth] = useState(() => (typeof window === 'undefined' ? 1024 : window.innerWidth));
  const [battleDialogueEntries, setBattleDialogueEntries] = useState<Record<string, BattleDialogueEntry>>({});
  const allyPortraitSpacing = useMemo(() => getBattleAllySpacing(viewportWidth), [viewportWidth]);
  const lastAllyMessage = allyConversation.messages.at(-1);
  const allyFailure = lastAllyMessage?.systemType === 'error' ? lastAllyMessage.content : null;
  const allyDialoguePendingRef = useRef(false);
  const damageFeedbackDelayTimeoutRef = useRef<number | null>(null);
  const damageVignetteTimeoutRef = useRef<number | null>(null);
  const previousDialogueRosterKeyRef = useRef<string | null>(null);
  const prevSessionSnapshotRef = useRef<string | null>(null);
  const hasSelectedPortrait = focusedPortraitId !== null;
  const [damageVignetteActive, setDamageVignetteActive] = useState(false);
  const [damageVignetteMode, setDamageVignetteMode] = useState<DamageVignetteMode>('both');
  const [combatantHitEffects, setCombatantHitEffects] = useState<Record<string, CombatantHitEffectState>>({});
  const hpSnapshotRef = useRef<Record<string, { hp: number; maxHp: number }>>({});
  const pendingEnemyResponseRef = useRef(false);
  const enemyResponseDelayMsRef = useRef(0);
  const enemyResponseDelayTimeoutRef = useRef<number | null>(null);
  const previousBattleTurnRef = useRef<number | null>(session?.turn ?? null);
  const [enemyResponseDelayActive, setEnemyResponseDelayActive] = useState(false);
  const handledEngineEndVersionRef = useRef<number | null>(null);

  const scheduleDamageFeedback = useCallback((damageAmount: number, delayMs: number, mode: DamageVignetteMode = 'both') => {
    if (damageFeedbackDelayTimeoutRef.current) {
      window.clearTimeout(damageFeedbackDelayTimeoutRef.current);
    }
    if (damageVignetteTimeoutRef.current) {
      window.clearTimeout(damageVignetteTimeoutRef.current);
    }
    damageFeedbackDelayTimeoutRef.current = window.setTimeout(() => {
      setDamageVignetteMode(mode);
      setDamageVignetteActive(true);
      document.dispatchEvent(new CustomEvent('battle:cameraShake', {
        detail: {
          durationMs: 420,
          frequency: 11,
          intensity: Math.min(2, Math.max(0.7, damageAmount / 16)),
        },
      }));
      damageVignetteTimeoutRef.current = window.setTimeout(() => {
        setDamageVignetteActive(false);
        setDamageVignetteMode('both');
        damageVignetteTimeoutRef.current = null;
      }, 900);
      damageFeedbackDelayTimeoutRef.current = null;
    }, delayMs);
  }, []);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const portraitUrls = [
      enemyPortraitUrl,
      ...displayAllies.flatMap((ally) => [ally.frontPortrait, ally.backPortrait]),
    ];
    for (const url of new Set(portraitUrls.filter((value): value is string => Boolean(value)))) {
      useTexture.preload(url);
    }
  }, [displayAllies, enemyPortraitUrl]);

  const turnOrder = useMemo(() => {
    const all = [...party, ...(enemy ? [enemy] : [])].filter((combatant) => combatant.hp > 0);
    if (all.length === 0) return [];
    const timeline: Combatant[] = [];
    const accumulators = all.map((combatant) => ({ combatant, gauge: 0 }));
    const THRESHOLD = 100;

    while (timeline.length < 8) {
      for (const acc of accumulators) acc.gauge += acc.combatant.spd;
      const ready = accumulators.filter((acc) => acc.gauge >= THRESHOLD).sort((left, right) => right.gauge - left.gauge);
      for (const acc of ready) {
        if (timeline.length >= 8) break;
        timeline.push(acc.combatant);
        acc.gauge -= THRESHOLD;
      }
    }
    return timeline;
  }, [enemy, party]);

  const displayedTurnOrder = useMemo(() => [...turnOrder].reverse(), [turnOrder]);

  useEffect(() => {
    if (!session) return;
    const rosterKey = [enemy?.id ?? '', ...displayAllies.map((ally) => ally.id)].join(',');
    if (rosterKey === previousDialogueRosterKeyRef.current) return;
    previousDialogueRosterKeyRef.current = rosterKey;

    const nextEntries: Record<string, BattleDialogueEntry> = {};
    if (enemy) {
      nextEntries[enemy.id] = {
        avatar: enemyPortraitUrl,
        isEnemy: true,
        name: enemy.name,
      };
    }
    displayAllies.forEach((ally) => {
      nextEntries[ally.id] = {
        avatar: ally.frontPortrait,
        isEnemy: false,
        name: ally.name,
      };
    });
    setBattleDialogueEntries(nextEntries);
  }, [displayAllies, enemy, enemyPortraitUrl, session]);

  const activeDialogue = useMemo(() => {
    if (focusedAllyPortraitId) {
      return battleDialogueEntries[focusedAllyPortraitId] ?? null;
    }
    if (enemy) {
      return battleDialogueEntries[enemy.id] ?? null;
    }
    return Object.values(battleDialogueEntries)[0] ?? null;
  }, [battleDialogueEntries, enemy, focusedAllyPortraitId]);

  useEffect(() => {
    if (activeDockSection === 'timeline' && turnOrderScrollRef.current) {
      turnOrderScrollRef.current.scrollTo({ top: turnOrderScrollRef.current.scrollHeight, behavior: 'auto' });
    }

    if (activeDockSection === 'battle-log' && battleLogScrollRef.current) {
      battleLogScrollRef.current.scrollTo({ top: battleLogScrollRef.current.scrollHeight, behavior: 'auto' });
    }
  }, [activeDockSection, battleLog.length, turnOrder.length]);

  useEffect(() => {
    if (!session) {
      hpSnapshotRef.current = {};
      setCombatantHitEffects({});
      setDamageVignetteActive(false);
      setDamageVignetteMode('both');
      pendingEnemyResponseRef.current = false;
      enemyResponseDelayMsRef.current = 0;
      previousBattleTurnRef.current = null;
      setEnemyResponseDelayActive(false);
      return;
    }

    // Read party from session (stable) not from closure variable (may be new ref each render)
    const currentParty = session.party;
    const snapshotKey = `${session.turn}:${[
      ...currentParty.map((p) => `${p.id}:${p.hp}`),
      ...session.enemies.map((e) => `${e.id}:${e.hp}`),
    ].join(',')}`;
    if (snapshotKey === prevSessionSnapshotRef.current) return;
    prevSessionSnapshotRef.current = snapshotKey;

    const nextSnapshot: Record<string, { hp: number; maxHp: number }> = {};
    [...currentParty, ...session.enemies].forEach((combatant) => {
      nextSnapshot[combatant.id] = {
        hp: combatant.hp,
        maxHp: combatant.maxHp,
      };
    });

    const previousSnapshot = hpSnapshotRef.current;
    const impactedCombatants = Object.entries(nextSnapshot)
      .map(([combatantId, stats]) => {
        const previous = previousSnapshot[combatantId];
        if (!previous || stats.hp >= previous.hp) return null;
        return {
          combatantId,
          damage: Math.max(0, previous.hp - stats.hp),
          isEnemy: session.enemies.some((combatant) => combatant.id === combatantId),
          maxHp: stats.maxHp,
        };
      })
      .filter((entry): entry is {
        combatantId: string;
        damage: number;
        isEnemy: boolean;
        maxHp: number;
      } => entry !== null);

    if (impactedCombatants.length > 0) {
      const enemyDamageEntries = impactedCombatants.filter((entry) => entry.isEnemy);
      if (enemyDamageEntries.length > 0) {
        setCombatantHitEffects((current) => {
          const next = { ...current };
          enemyDamageEntries.forEach(({ combatantId, damage, maxHp }) => {
            next[combatantId] = {
              intensity: Math.min(2.1, Math.max(0.75, damage / Math.max(12, maxHp * 0.18))),
              version: (next[combatantId]?.version ?? 0) + 1,
            };
          });
          return next;
        });
      }
    }

    hpSnapshotRef.current = nextSnapshot;
  }, [scheduleDamageFeedback, session]);

  useEffect(() => {
    const currentTurn = session?.turn ?? null;
    const previousTurn = previousBattleTurnRef.current;
    previousBattleTurnRef.current = currentTurn;

    if (!session) {
      return;
    }
    if (!pendingEnemyResponseRef.current) {
      return;
    }

    const roundSettled = session.phase !== 'active'
      || (previousTurn !== null && currentTurn !== null && currentTurn !== previousTurn);
    if (!roundSettled) {
      return;
    }

    pendingEnemyResponseRef.current = false;
    enemyResponseDelayMsRef.current = BATTLE_ENEMY_RESPONSE_DELAY_MS;
    setEnemyResponseDelayActive(true);
    if (enemyResponseDelayTimeoutRef.current) {
      window.clearTimeout(enemyResponseDelayTimeoutRef.current);
    }
    enemyResponseDelayTimeoutRef.current = window.setTimeout(() => {
      enemyResponseDelayMsRef.current = 0;
      setEnemyResponseDelayActive(false);
      enemyResponseDelayTimeoutRef.current = null;
    }, BATTLE_ENEMY_RESPONSE_DELAY_MS);
  }, [session?.phase, session?.turn]);

  const targetHint = needsEnemyTarget ? t('battle.targetHint.enemy') : null;

  const portraits = useMemo<BattlePortrait[]>(() => {
    const entries: BattlePortrait[] = [];

    if (enemy) {
      entries.push({
        id: enemy.id,
        side: 'enemy',
        position: [0, 0, -9.8],
        imageScale: 1.3,
        imageUrl: enemyPortraitUrl,
        hitEffect: combatantHitEffects[enemy.id],
        status: buildPortraitStatus(enemy, 0, battleStatusLabels, enemyPortraitUrl),
        statusDisplayMode: focusedPortraitId === enemy.id ? 'full' : 'compact',
      });
    }

    displayAllies.forEach((member, index) => {
      entries.push({
        id: member.id,
        side: 'ally',
        position: buildLinePosition(index, displayAllies.length, -2.8, allyPortraitSpacing),
        imageScale: 1.3,
        imageUrl: member.id === focusedAllyPortraitId ? member.frontPortrait : member.backPortrait,
      });
    });

    return entries;
  }, [allyPortraitSpacing, battleStatusLabels, combatantHitEffects, displayAllies, enemy, enemyPortraitUrl, focusedAllyPortraitId, focusedPortraitId]);

  const portraitTargetsById = useMemo(() => new Map<string, BattlePortraitTarget>([
    ...(enemy ? [[enemy.id, { isEnemy: true }] as const] : []),
    ...displayAllies.map((ally) => [ally.id, { isEnemy: false }] as const),
  ]), [displayAllies, enemy]);

  const combatantById = useMemo(
    () => new Map([...(enemy ? [enemy] : []), ...party].map((combatant) => [combatant.id, combatant])),
    [enemy, party],
  );

  const resolveDamageVignetteMode = useCallback((targetId: string | null | undefined): DamageVignetteMode => {
    if (!targetId || targetId === party[0]?.id) {
      return 'both';
    }
    const allyMembers = party.slice(1);
    const allyIndex = allyMembers.findIndex((member) => member.id === targetId);
    if (allyIndex < 0) {
      return 'both';
    }
    const [x] = buildLinePosition(allyIndex, allyMembers.length, -2.8, allyPortraitSpacing);
    if (x < -0.1) return 'left';
    if (x > 0.1) return 'right';
    return 'both';
  }, [allyPortraitSpacing, party]);

  const setDialogueMessage = useCallback((combatantId: string, message: BattleDialogueMessage) => {
    setBattleDialogueEntries((current) => {
      const entry = current[combatantId];
      if (!entry) return current;
      return {
        ...current,
        [combatantId]: {
          ...entry,
          currentMessage: message,
        },
      };
    });
  }, []);

  useEffect(() => {
    if (!focusedAllyPortraitId) return;
    // The words of the player stay until the ally has said something, and also when no answer comes.
    const latest = [...allyConversation.messages].reverse().find(
      (message) => message.sender !== 'system' && message.systemType !== 'error' && message.content.trim(),
    );
    if (!latest) return;
    setDialogueMessage(focusedAllyPortraitId, {
      id: latest.id,
      speaker: latest.sender === 'player' ? 'player' : 'combatant',
      text: latest.content,
    });
  }, [allyConversation.messages, focusedAllyPortraitId, setDialogueMessage]);

  useEffect(() => {
    if (!enemy || !session?.enemyDialogueLine) return;
    setDialogueMessage(enemy.id, {
      // The same line keeps its id, because the session changes more often and a new id shows the line anew.
      id: `${enemy.id}-enemy-turn-${session.enemyDialogueVersion}`,
      speaker: 'combatant',
      text: session.enemyDialogueLine,
    });
  }, [enemy, session?.enemyDialogueLine, session?.enemyDialogueVersion, setDialogueMessage]);

  const markEnemyResponsePending = useCallback(() => {
    pendingEnemyResponseRef.current = true;
  }, []);

  const handleLeaveBattle = useCallback(() => {
    resetSession();
    navigate({ to: '/adventure' });
  }, [navigate, resetSession]);

  useEffect(() => {
    const endState = engineBattle.endState;
    // A victory stays on screen until the player has read it.
    if (!endState || endState.phase === 'victory') return;
    if (handledEngineEndVersionRef.current === endState.version) return;

    let cancelled = false;

    void (async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 700));
      if (cancelled) return;
      // Not before the wait: a save that changes meanwhile cancels it, and the next run must start it again.
      handledEngineEndVersionRef.current = endState.version;

      const targetAreaId = endState.areaId ?? save?.adventure?.areaId ?? undefined;

      if (endState.kind === 'continue') {
        if (cancelled) return;
        navigate({
          to: '/adventure',
          search: {
            area: targetAreaId,
            world: effectiveWorldId ?? undefined,
          },
        });
        return;
      }

      if (save?.adventure && targetAreaId) {
        navigate({
          to: '/adventure',
          search: {
            area: targetAreaId,
            world: effectiveWorldId ?? undefined,
          },
        });
        return;
      }

      navigate({ to: '/explore' });
    })();

    return () => {
      cancelled = true;
    };
  }, [
    effectiveWorldId,
    engineBattle.endState,
    navigate,
    save?.adventure?.areaId,
  ]);

  const resetPortraitFocus = useCallback(() => {
    pendingEnemyFocusRef.current = null;
    const requestId = `battle-reset-${Date.now()}`;
    focusRequestIdRef.current = requestId;
    document.dispatchEvent(new CustomEvent('battle:cameraReset', {
      detail: {
        durationMs: BATTLE_CAMERA_RESET_MS,
        requestId,
      },
    }));
  }, []);

  const handleAction = useCallback(
    (action: 'attack' | 'skill' | 'item' | 'flee') => {
      if (action === 'flee') {
        // The reason is a line of the enemy, which a selected ally would hide.
        void flee().then((failed) => { if (failed) resetPortraitFocus(); });
        return;
      }
      const focusedEnemyId = focusedPortraitId && combatantById.get(focusedPortraitId)?.isEnemy ? focusedPortraitId : undefined;
      if (action === 'attack' && focusedEnemyId) {
        markEnemyResponsePending();
      }
      selectAction(action, focusedEnemyId);
    },
    [combatantById, flee, focusedPortraitId, markEnemyResponsePending, resetPortraitFocus, selectAction],
  );

  const handleSkillSelect = useCallback((skillId: string) => {
    const focusedEnemyId = focusedPortraitId && combatantById.get(focusedPortraitId)?.isEnemy ? focusedPortraitId : undefined;
    const skill = skills.find((entry) => entry.id === skillId);
    if (!skill) return;
    if (skill.target !== 'enemy_single' || focusedEnemyId) {
      markEnemyResponsePending();
    }
    selectSkill(skillId, focusedEnemyId);
  }, [combatantById, focusedPortraitId, markEnemyResponsePending, selectSkill, skills]);

  const handleItemSelect = useCallback((itemId: string) => {
    const focusedEnemyId = focusedPortraitId && combatantById.get(focusedPortraitId)?.isEnemy ? focusedPortraitId : undefined;
    const item = items.find((entry) => entry.id === itemId);
    if (!item) return;
    if (item.target !== 'enemy_single' || focusedEnemyId) {
      markEnemyResponsePending();
    }
    selectItem(itemId, focusedEnemyId);
  }, [combatantById, focusedPortraitId, items, markEnemyResponsePending, selectItem]);

  const handleBattleDialogueSend = useCallback(() => {
    const trimmedInput = battleInput.trim();
    if (!trimmedInput || !focusedAllyPortraitId) return;
    if (allyConversation.streaming || allyDialoguePendingRef.current) return;

    allyDialoguePendingRef.current = true;
    void allyConversation.sendMessage(trimmedInput, {
      onAccepted: () => {
        setBattleInput((current) => current === trimmedInput ? '' : current);
      },
      onAttached: () => {
        setBattleInput((current) => current || trimmedInput);
      },
    }).finally(() => {
      allyDialoguePendingRef.current = false;
    });
  }, [allyConversation.sendMessage, allyConversation.streaming, battleInput, focusedAllyPortraitId]);

  const startEnemyPortraitFocus = useCallback((portrait: BattlePortrait) => {
    const requestId = `battle-focus-${portrait.id}-${Date.now()}`;
    focusRequestIdRef.current = requestId;
    pendingEnemyFocusRef.current = null;
    document.dispatchEvent(new CustomEvent('battle:cameraFocus', {
      detail: {
        position: buildEnemyPortraitFocusCameraPosition(portrait.position),
        durationMs: BATTLE_CAMERA_ENEMY_FOCUS_MS,
        requestId,
      },
    }));
  }, []);

  const focusPortrait = useCallback((portrait: BattlePortrait, target: BattlePortraitTarget) => {
    setFocusedPortraitId(portrait.id);
    if (target.isEnemy) {
      setFocusedAllyPortraitId(null);
      if (focusedAllyPortraitId) {
        pendingEnemyFocusRef.current = portrait;
        const requestId = `battle-reset-enemy-focus-${Date.now()}`;
        focusRequestIdRef.current = requestId;
        document.dispatchEvent(new CustomEvent('battle:cameraReset', {
          detail: {
            durationMs: BATTLE_CAMERA_RESET_MS,
            requestId,
          },
        }));
        return;
      }
      startEnemyPortraitFocus(portrait);
      return;
    }
    pendingEnemyFocusRef.current = null;
    const requestId = `battle-focus-${portrait.id}-${Date.now()}`;
    focusRequestIdRef.current = requestId;
    setFocusedAllyPortraitId(portrait.id);
    document.dispatchEvent(new CustomEvent('battle:cameraRotateYaw', {
      detail: {
        targetYaw: buildAllyPortraitFocusYaw(portrait.position),
        durationMs: BATTLE_CAMERA_ALLY_LOOK_MS,
        requestId,
      },
    }));
  }, [focusedAllyPortraitId, startEnemyPortraitFocus]);

  useEffect(() => {
    const onFocusComplete = (event: CustomEvent<{ mode: 'focus' | 'reset'; requestId?: string }>) => {
      if (!focusRequestIdRef.current || event.detail.requestId !== focusRequestIdRef.current) return;
      if (event.detail.mode === 'reset' && pendingEnemyFocusRef.current) {
        startEnemyPortraitFocus(pendingEnemyFocusRef.current);
        return;
      }
      if (event.detail.mode === 'focus') return;
      setFocusedAllyPortraitId(null);
      setFocusedPortraitId(null);
    };
    document.addEventListener('battle:cameraFocusComplete', onFocusComplete as EventListener);
    return () => document.removeEventListener('battle:cameraFocusComplete', onFocusComplete as EventListener);
  }, [startEnemyPortraitFocus]);

  useEffect(() => {
    return () => {
      if (damageFeedbackDelayTimeoutRef.current) {
        window.clearTimeout(damageFeedbackDelayTimeoutRef.current);
      }
      if (damageVignetteTimeoutRef.current) {
        window.clearTimeout(damageVignetteTimeoutRef.current);
      }
      if (enemyResponseDelayTimeoutRef.current) {
        window.clearTimeout(enemyResponseDelayTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!session?.partyDamageFlashAmount) return;
    const damageAmount = session.partyDamageFlashAmount;
    const mode = resolveDamageVignetteMode(session.partyDamageFlashTargetId);
    scheduleDamageFeedback(damageAmount, BATTLE_ENEMY_RESPONSE_DELAY_MS, mode);
  }, [
    resolveDamageVignetteMode,
    scheduleDamageFeedback,
    session?.partyDamageFlashAmount,
    session?.partyDamageFlashTargetId,
    session?.partyDamageFlashVersion,
  ]);

  const onPortraitSelect = (portrait: BattlePortrait) => {
    const target = portraitTargetsById.get(portrait.id);
    if (!target) return;
    focusPortrait(portrait, target);
    if (target.isEnemy && canTargetCombatant(portrait.id)) {
      markEnemyResponsePending();
      selectTarget(portrait.id);
    }
  };

  const sceneEnabled = Boolean(session && session.phase !== 'empty');

  useEffect(() => {
    if (!sceneEnabled) {
      setFocusedAllyPortraitId(null);
      setFocusedPortraitId(null);
    }
  }, [sceneEnabled]);

  const timelineContent = (
    <div
      className="w-[220px] text-left"
      style={{ textShadow: '0 1px 4px rgba(0,0,0,0.9), 0 0 12px rgba(0,0,0,0.6)' }}
    >
      <div className="flex max-h-[160px] flex-col gap-1 overflow-x-hidden overflow-y-auto pl-0.5" ref={turnOrderScrollRef}>
        {displayedTurnOrder.map((combatant, index) => (
          <div
            className={`flex flex-shrink-0 items-center gap-1.5 transition-all ${index === displayedTurnOrder.length - 1 ? 'scale-[1.03]' : ''}`}
            key={`${combatant.id}-${index}`}
            title={combatant.name}
          >
            <div
              className={`flex h-7 w-9 items-center justify-center border text-base ${
                index === displayedTurnOrder.length - 1
                  ? 'border-amber-300/70 bg-amber-300/15'
                  : combatant.isEnemy
                    ? 'border-red-400/45 bg-red-500/12'
                    : 'border-emerald-400/45 bg-emerald-500/12'
              }`}
              style={{ backdropFilter: 'blur(4px)', clipPath: 'polygon(0 0, 100% 0, 84% 100%, 0 100%)' }}
            >
              <span>{combatant.avatar}</span>
            </div>
            <span
              className={`min-w-0 truncate text-base ${
                index === displayedTurnOrder.length - 1
                  ? 'font-semibold text-amber-200'
                  : combatant.isEnemy
                    ? 'text-red-300/70'
                    : 'text-emerald-300/70'
              }`}
            >
              {combatant.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  const battleLogContent = (
    <div
      className="text-left"
      style={{ textShadow: '0 1px 4px rgba(0,0,0,0.9), 0 0 12px rgba(0,0,0,0.6)' }}
    >
      <div className="max-h-[160px] space-y-1 overflow-y-auto pr-1" ref={battleLogScrollRef}>
        {battleLog.map((log, index) => (
          <p
            className={`text-left text-base leading-relaxed ${index === battleLog.length - 1 ? 'text-amber-200' : 'text-white/60'}`}
            key={`${log}-${index}`}
          >
            {log}
          </p>
        ))}
      </div>
    </div>
  );

  const loading = Boolean(effectiveWorldId) && (
    isWorldLoading
    || !currentWorld
    || (!session && !!save?.battleState)
  );
  if (loading) {
    return (
      <div data-testid="battle-page" style={{ height: '100%', overflow: 'hidden', position: 'relative', touchAction: 'none', width: '100%' }} className="text-white">
        <div className="flex h-full items-center justify-center">
          <LiquidGlass cornerRadius={24} padding="16px 24px">
            <div className="flex items-center gap-3 text-white/75">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-base">{t('battle.loadingScene')}</span>
            </div>
          </LiquidGlass>
        </div>
      </div>
    );
  }

  // The save of a battle that is over has no fighters left, so this also stands alone.
  const outcomePanel = (session?.phase === 'victory' || session?.phase === 'defeat') && (
    <div
      className="pointer-events-auto fixed inset-0 z-[220] flex items-center justify-center px-4"
      data-testid={session.phase === 'victory' ? 'battle-victory' : undefined}
    >
      <LiquidGlass cornerRadius={28} padding="24px" className="w-full max-w-md" fullWidth fullWidthContentLayout="stretch">
        <div className="space-y-4 text-center">
          <div className="text-4xl">{session.phase === 'victory' ? '🏆' : '☠️'}</div>
          <div className="space-y-2">
            <h2 className="text-2xl font-semibold text-white">
              {session.phase === 'victory' ? t('battle.victoryTitle') : t('battle.defeatTitle')}
            </h2>
            <p className="max-h-[45dvh] overflow-y-auto whitespace-pre-line text-base leading-6 text-white/70">{session.outcome ?? t('battle.returnToAdventure')}</p>
          </div>
          {session.phase === 'defeat' ? (
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-base font-medium text-white/80">
              {t('battle.defeatReturnTown')}
            </div>
          ) : (
            <button
              className="w-full rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-base font-medium text-white transition hover:bg-white/15"
              data-testid="battle-return-adventure"
              onClick={handleLeaveBattle}
              type="button"
            >
              {t('battle.returnToAdventure')}
            </button>
          )}
        </div>
      </LiquidGlass>
    </div>
  );

  if (!session || session.phase === 'empty' || !enemy || !currentTurn) {
    return (
      <div data-testid="battle-page" style={{ height: '100%', overflow: 'hidden', position: 'relative', touchAction: 'none', width: '100%' }} className={`text-white ${outcomePanel ? "bg-[url('/background.webp')] bg-cover bg-center" : ''}`}>
        {outcomePanel || <div className="flex h-full items-center justify-center px-4">
          <LiquidGlass cornerRadius={28} padding="24px" className="w-full max-w-md text-center">
            <div className="space-y-4">
              <div className="text-4xl">{engineBattle.requestPending ? '⌛' : '⚔️'}</div>
              <div className="space-y-2">
                <h2 className="text-xl font-semibold text-white">{t('battle.emptyTitle')}</h2>
                <p className="text-base leading-6 text-white/70">
                  {session?.outcome ?? (engineBattle.requestPending ? t('battle.loadingScene') : t('battle.emptyDescription'))}
                </p>
              </div>
              <button
                className="w-full rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-base font-medium text-white transition hover:bg-white/15"
                data-testid="battle-return-adventure"
                onClick={() => navigate({ to: '/adventure' })}
                type="button"
              >
                {t('battle.returnToAdventure')}
              </button>
            </div>
          </LiquidGlass>
        </div>}
      </div>
    );
  }

  const actionConfig = [
    { key: 'attack' as const, icon: '⚔️', label: t('battle.action.attack') },
    { key: 'skill' as const, icon: '✨', label: t('battle.action.skill') },
    { key: 'item' as const, icon: '🎒', label: t('battle.action.item') },
    { key: 'flee' as const, icon: '🏃', label: t('battle.action.flee') },
  ];
  const actionGridDisabled = shouldDisableBattleActionGrid({
    phase: session.phase,
    enemyResponseDelayActive,
    requestPending: engineBattle.requestPending,
    optionsLoading: engineBattle.optionsLoading,
    hasCachedOptions: hasCachedActionOptions,
  });

  return (
    <div data-testid="battle-page" style={{ height: '100%', overflow: 'hidden', position: 'relative', touchAction: 'none', width: '100%' }} className="text-white">
      {/* Isolated, because the names and bars in the scene bring a z-index above every list and message. */}
      <div className="absolute inset-0 isolate bg-[url('/background.webp')] bg-cover bg-center">
        <Canvas camera={{ fov: BATTLE_CAMERA_FOV, position: BATTLE_CAMERA_START_POSITION }} gl={{ alpha: true }}>
          <BattleCamera
            height={BATTLE_CAMERA_HEIGHT}
            initialPitch={BATTLE_CAMERA_INITIAL_PITCH}
            startPosition={BATTLE_CAMERA_START_POSITION}
          />
          {/* Without a boundary here, a loading portrait hides the whole page and stops the dock's entrance animation. */}
          <Suspense fallback={null}>
            <BattlePortraits groundY={-0.63} onSelect={onPortraitSelect} portraits={portraits} />
          </Suspense>
        </Canvas>
      </div>
      <span className="sr-only" data-testid="battle-enemy">{enemy.name}</span>
      {focusedPortraitId === enemy.id && (
        <span className="sr-only" data-testid="battle-focused-enemy">{enemy.name}</span>
      )}
      <AnimatePresence>
        <BattleDock
          activeSection={activeDockSection}
          battleLogContent={battleLogContent}
          onActiveSectionChange={setActiveDockSection}
          timelineContent={timelineContent}
        />
      </AnimatePresence>

      {targetHint && (
        <div
          // Just below the dock (58px high), and above the lists that open from it. A phone on its side has the name of the enemy there.
          className="pointer-events-none fixed inset-x-0 top-[calc(var(--mobile-dock-top)+58px+0.25rem)] [@media_(orientation:landscape)_and_(max-height:500px)]:top-[43%] z-[231] flex justify-center px-4"
          data-testid="battle-target-hint"
        >
          <span className="rounded-full bg-black/55 px-3 text-base font-medium leading-5 text-cyan-200">{targetHint}</span>
        </div>
      )}

      <AnimatePresence>
        {damageVignetteActive && (
          <motion.div
            animate={{ opacity: 1 }}
            className="pointer-events-none fixed inset-0 z-[204]"
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <motion.div
              animate={{ opacity: [0.6, 0.92, 0] }}
              className="absolute inset-0"
              style={{
                background: getDamageVignetteBackground(damageVignetteMode),
                clipPath: getDamageVignetteClipPath(damageVignetteMode),
                mixBlendMode: 'screen',
              }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {outcomePanel}

      <div className="pointer-events-auto fixed bottom-0 left-0 right-0 z-10 px-4 sm:px-4">
        {/* The enemy's name and bars end at 36% of the height, so a long message scrolls instead of growing over them. */}
        <div className="mx-auto flex max-h-[64vh] max-w-3xl flex-col justify-end gap-2">
          {selectedAction === 'skill' && (
            <LiquidGlass cornerRadius={20} padding="8px" fullWidth>
              <div className="max-h-[120px] w-full space-y-1.5 overflow-y-auto pr-1">
                {skills.length === 0 ? (
                  <div className="rounded-xl px-3 py-2 text-base text-white/55">{t('battle.noSkills')}</div>
                ) : (
                  skills.map((skill) => {
                    const availability = getSkillAvailability(skill);
                    const cooldown = session.skillCooldowns[skill.id] ?? 0;
                    return (
                      <button
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition-all ${
                          selectedSkill?.id === skill.id
                            ? 'bg-violet-400/20 text-white'
                            : !availability.available
                              ? 'cursor-not-allowed text-white/30'
                              : 'text-white/80 hover:bg-white/10'
                        }`}
                        disabled={!availability.available || session.phase !== 'active' || enemyResponseDelayActive || engineBattle.requestPending}
                        key={skill.id}
                        onClick={() => handleSkillSelect(skill.id)}
                        type="button"
                      >
                        <span className="flex items-center gap-2">
                          <span className="text-lg">{skill.icon}</span>
                          <span>
                            <span className="block text-base font-medium">{skill.name}</span>
                            <span className="text-base text-white/50">
                              {availability.reason ?? skill.description}
                            </span>
                          </span>
                        </span>
                        <span className="rounded-full bg-blue-400/15 px-2 py-0.5 text-base text-blue-200">
                          {cooldown > 0
                            ? t("battle.skill.cooldownLabel", { turns: cooldown })
                            : t("battle.skill.mpCostLabel", { cost: getSkillMpCost(skill) })}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </LiquidGlass>
          )}

          {selectedAction === 'item' && (
            <LiquidGlass cornerRadius={20} padding="8px" fullWidth>
              <div className="max-h-[120px] w-full space-y-1.5 overflow-y-auto pr-1">
                {items.length === 0 ? (
                  <div className="rounded-xl px-3 py-2 text-base text-white/55">{t('battle.noItems')}</div>
                ) : (
                  items.map((item: BattleItem) => {
                    const availability = getItemAvailability(item);
                    return (
                      <button
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition-all ${
                          selectedItem?.id === item.id
                            ? 'bg-amber-400/20 text-white'
                            : !availability.available
                              ? 'cursor-not-allowed text-white/30'
                              : 'text-white/80 hover:bg-white/10'
                        }`}
                        disabled={!availability.available || session.phase !== 'active' || enemyResponseDelayActive || engineBattle.requestPending}
                        key={item.id}
                        onClick={() => handleItemSelect(item.id)}
                        type="button"
                      >
                        <span className="flex items-center gap-2">
                          <ItemIcon icon={item.icon} size="sm" />
                          <span>
                            <span className="block text-base font-medium">{item.name}</span>
                            <span className="text-base text-white/50">{availability.reason ?? item.description}</span>
                          </span>
                        </span>
                        <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-base text-amber-200">
                          x{item.quantity}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </LiquidGlass>
          )}

          <div className={`relative flex flex-col ${hasSelectedPortrait ? 'min-h-26' : 'min-h-0'}`} data-testid="battle-dialogue">
            <AnimatePresence mode="wait">
              {activeDialogue?.currentMessage && (
                <motion.div
                  key={activeDialogue.currentMessage.id}
                  animate={{ opacity: 1, y: 0 }}
                  className="pointer-events-none flex min-h-0 gap-2"
                  exit={{ opacity: 0, y: -8 }}
                  initial={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.24, ease: 'easeOut' }}
                >
                  {activeDialogue.currentMessage.speaker === 'player' ? (
                    <>
                      <div className="ml-16 flex min-w-0 flex-1 flex-col items-end gap-1">
                        <div className="pointer-events-auto min-h-0 w-full overflow-y-auto">
                          <BattleDialogueBubble message={activeDialogue.currentMessage} />
                        </div>
                        <div className="shrink-0 self-start rounded-2xl bg-black/55 px-3 text-base text-red-200" role="status">
                          {allyConversation.streaming ? <TypingIndicator /> : allyFailure}
                        </div>
                      </div>
                      <div className="w-16 shrink-0 self-end">
                        <PlayerAvatar src={playerAvatarUrl} size="md" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div
                        className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-full shadow-[0_8px_20px_rgba(0,0,0,0.28)] ${
                          activeDialogue.isEnemy
                            ? 'border border-red-300/55 bg-red-300/18'
                            : 'border border-emerald-300/55 bg-emerald-300/18'
                        }`}
                      >
                        {activeDialogue.avatar ? (
                          <img
                            alt={activeDialogue.name ?? t('battle.portraitAltFallback')}
                            className="absolute inset-0 h-full w-full object-cover object-top scale-[3.5]"
                            style={{ transformOrigin: 'center top' }}
                            src={activeDialogue.avatar}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-lg font-semibold text-white/70">
                            {(activeDialogue.name ?? t('battle.unknownName')).trim().charAt(0).toUpperCase() || '?'}
                          </div>
                        )}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="shrink-0 truncate text-base font-semibold leading-6 text-amber-100/90 [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]" data-testid="battle-dialogue-name">
                          {activeDialogue.name ?? t('battle.unknownName')}
                        </div>
                        <div className="pointer-events-auto min-h-0 overflow-y-auto" data-testid="battle-dialogue-text">
                          <BattleDialogueBubble message={activeDialogue.currentMessage} />
                        </div>
                      </div>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
            {hasSelectedPortrait && (
              // Below the portrait of the speaker, where no message can move it.
              <button
                aria-label={t('battle.resetCameraAria')}
                className="absolute bottom-0 left-1.5 flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-black/55 text-xl font-semibold text-white shadow-[0_6px_16px_rgba(0,0,0,0.45)] transition hover:scale-105 hover:border-white/60 hover:bg-black/70"
                onClick={resetPortraitFocus}
                type="button"
              >
                ×
              </button>
            )}
          </div>

          {/* Side by side on a low screen, where a second row would cover the enemy's name and bars. */}
          <div className="contents [@media(max-height:600px)]:flex [@media(max-height:600px)]:items-center [@media(max-height:600px)]:gap-2 [@media(max-height:600px)]:[&>*]:flex-1 [@media(max-height:600px)]:[&>*]:min-w-0">
            {save?.companion && <AdventureCompanionBadge companion={save.companion} />}
            <div className="flex shrink-0 items-center gap-2 rounded-full bg-black/55 px-3 text-base text-white" data-testid="battle-player-hp">
              <span className="tabular-nums">{t('status.hp')} {currentTurn.hp}/{currentTurn.maxHp}</span>
              <GlassProgressBar className="flex-1" max={currentTurn.maxHp} showLabel={false} size="sm" value={currentTurn.hp} variant="hp" />
            </div>
          </div>
          <div data-testid="battle-action-grid">
            <TwoByTwoActionGrid
              disabled={actionGridDisabled}
              getItemTestId={(id) => `battle-action-${id}`}
              items={actionConfig.map(({ key, icon, label }) => ({
                id: key,
                icon: <span className="text-base">{icon}</span>,
                label,
                tone: key === 'flee' ? 'danger' : 'default',
              }))}
              selectedId={selectedAction}
              onItemClick={(id) => handleAction(id as 'attack' | 'skill' | 'item' | 'flee')}
            />
          </div>

          <div className="pl-12 lg:pl-0" data-testid="battle-chat-input">
            <ChatInput
              bare
              value={battleInput}
              disabled={!focusedAllyPortraitId || allyConversation.streaming}
              onChange={setBattleInput}
              onSend={handleBattleDialogueSend}
              bottomInset
            />
          </div>
        </div>
      </div>
    </div>
  );
}
