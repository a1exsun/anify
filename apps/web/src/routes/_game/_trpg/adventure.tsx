import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { BookOpen, Expand, Film, Gift, Globe, Image as ImageIcon, LayoutGrid, Loader2, ScrollText, Shrink, Swords, Users, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { AdventureDestination, AdventureEntry } from "@/adventure-entry";
import { dismissRefusal, showRefusal } from "@/adventure-entry/refusal-notice";
import { AdventureBackground } from "@/components/AdventureBackground";
import { ChatInput } from "@/components/ChatInput";
import { CharacterChatTranscript } from "@/components/CharacterChatTranscript";
import { EarlierMessages } from "@/components/EarlierMessages";
import type { ChatBubbleMessage } from "@/components/chat/ChatBubble";
import { GameDock } from "@/components/GameDock";
import { TwoByTwoActionGrid } from "@/components/TwoByTwoActionGrid";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { InlineMarkdownText } from "@/components/ui/InlineMarkdownText";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useWorld } from "@/contexts/WorldContext";
import { useCharacterChatSession } from "@/hooks/useCharacterChatSession";
import {
  useCodexConversation,
  type CodexConversationMessage,
  type CodexSendOptions,
} from "@/hooks/useCodexConversation";
import { useGmConversation } from "@/contexts/GmConversationContext";
import { displayItemUseInput } from "@/lib/item-use-input";
import { usePlayerAvatar } from "@/hooks/usePlayerAvatar";
import { mutateSave, useSave } from "@/hooks/useSave";
import i18n from "@/i18n";
import { useAppI18n } from "@/i18n/useAppI18n";
import { CodexRunStatus } from "@/components/chat/CodexRunStatus";
import {
  adventureAwaitsGmRun,
  adventureRunRequiresExplicitRetry,
  ANIFY_GM_INVOCATION,
  clearAdventureOpeningFailure,
  clearAdventureRunIdempotencyKey,
  getAdventureRunIdempotencyKey,
  reconcileAdventureOpeningFailureScope,
  setAdventureOpeningFailure as persistAdventureOpeningFailure,
  type AdventureOpeningAttempt,
  type AdventureOpeningFailure,
} from "@/lib/adventure-run-guard";
import {
  itemMetadataById,
  parseCodexOutput,
  resolveItemGiveMarker,
  splitCharacterReplyBlocksBySpeaker,
  type CanonicalItemMetadata,
  type CodexOutputMarker,
} from "@/lib/codex-shell/output";
import { isAdventureMediaInvocation } from "@/lib/codex-shell/adventure-media";
import { publicCodexRunFailureMessage } from "@/lib/codex-shell/errors";
import { CodexShellError } from "@/lib/codex-shell/client";
import { immersiveTurnAction, immersiveTurnInput } from "@/lib/adventure-illustration";
import { useAdventureMedia } from "@/hooks/useAdventureMedia";
import { useAdventureScroll } from "@/hooks/useAdventureScroll";
import { AdventureCompanionBadge } from "@/components/adventure/AdventureCompanionBadge";
import { AdventureMediaCard } from "@/components/adventure/AdventureMediaCard";
import { AdventureStatusOverlay, type AdventureStatusNotice } from "@/components/adventure/AdventureStatusOverlay";
import { ImmersiveReader } from "@/components/adventure/ImmersiveReader";
import { MediaElapsedTime } from "@/components/adventure/MediaElapsedTime";
import { isPendingMediaTask } from "@/lib/adventure-media-list";
import { getRemoteSaveRecord } from "@/lib/remote-save-v2";
import { reportGlobalRequestError } from "@/lib/reportGlobalRequestError";
import { useMapStore } from "@/stores/mapStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useAdventureViewStore } from "@/stores/adventureViewStore";
import { useMediaBookmarks } from "@/hooks/useMediaBookmarks";
import type { Enemy } from "@/types/world-metadata";
import { ChoiceButtons } from "./adventure/-ChoiceButtons";
import type { NarrativeMessage } from "./adventure/-NarrativeFlow";

interface AdventureSearch {
  area?: string;
  world?: string;
}

const FALLBACK_ENEMY_PORTRAIT = "/assets/characters/Cas-Oravita.webp";
const GM_TAB_ID = "gm";
const ALL_CHAT_TAB_ID = "all";
type PartyChatTabId = string;

interface PartyChatNpc {
  id: string;
  pluginId: string;
  name: string;
  replyAliases: string[];
  avatar?: string;
}

interface PartyChatTab {
  id: PartyChatTabId;
  name: string;
  icon: React.ReactNode;
}

interface AdventureCanonicalSyncFailure {
  attempt: AdventureOpeningAttempt | null;
}

const PLUGIN_REPLY_ALIASES: Record<string, string[]> = {
  "anify-lynn": ["Lynn", "Lynn Tale", "Anify-Lynn"],
  "anify-lyra": ["Lyra", "Lyra Oravia", "Anify-Lyra"],
  "anify-thera": ["Thera", "Thera Valeria", "Anify-Thera"],
};

export const Route = createFileRoute("/_game/_trpg/adventure")({
  component: AdventurePage,
  validateSearch: (search: Record<string, unknown>): AdventureSearch => ({
    area: typeof search.area === "string" ? search.area : undefined,
    world: typeof search.world === "string" ? search.world : undefined,
  }),
});

function buildReplyAliases(name: string, pluginId: string): string[] {
  return [...new Set([name, pluginId, ...(PLUGIN_REPLY_ALIASES[pluginId] ?? [])])];
}


function buildItemGainMessage(
  id: string,
  payload: unknown,
  itemMetadata: ReadonlyMap<string, CanonicalItemMetadata>,
): NarrativeMessage | null {
  const item = resolveItemGiveMarker(payload, itemMetadata);
  if (!item) return null;

  return {
    id,
    text: i18n.t("adventure.itemGain.summary", { name: item.name, quantity: item.quantity }),
    type: "item_gain",
    itemGain: item,
  };
}

function D20Icon({
  accentClass,
  ringClass,
}: {
  accentClass: string;
  ringClass: string;
}) {
  return (
    <svg aria-hidden="true" className={`h-16 w-16 ${accentClass}`} style={{ filter: 'drop-shadow(0 10px 22px rgba(15,23,42,0.35))' }} viewBox="0 0 64 64">
      <polygon
        className={`${ringClass}`}
        fill="currentColor"
        fillOpacity="0.2"
        points="32 4 52 18 58 40 32 60 6 40 12 18"
        stroke="currentColor"
        strokeOpacity="0.9"
        strokeWidth="2.4"
      />
      <path
        d="M32 4 L32 60 M12 18 L52 18 M6 40 L58 40 M12 18 L32 32 L52 18 M6 40 L32 32 L58 40"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.8"
        strokeWidth="1.6"
      />
    </svg>
  );
}

function buildGmDisplayMessages(
  conversation: CodexConversationMessage[],
  itemMetadata: ReadonlyMap<string, CanonicalItemMetadata>,
): NarrativeMessage[] {
  const display: NarrativeMessage[] = [];

  for (const message of conversation) {
    // Earlier messages join above, so the place in the list says nothing about a message.
    let part = 0;
    const nextId = () => `${message.id}:${part++}`;
    if (message.role === "user") {
      if (message.content === ANIFY_GM_INVOCATION || isAdventureMediaInvocation(message.content)) continue;
      display.push({ id: nextId(), text: displayItemUseInput(immersiveTurnAction(message.content) ?? message.content), type: "choice", inputId: message.id });
      continue;
    }
    if (message.role !== "assistant" || message.status === "streaming") continue;

    const parsed = parseCodexOutput(message.content);
    for (const marker of parsed.markers) {
      if (marker.type === "SYSTEM_MESSAGE") {
        display.push({
          id: nextId(),
          text: marker.payload.description,
          type: "system",
          systemResult: marker.payload,
        });
      }
    }
    if (parsed.text) {
      display.push({ id: nextId(), text: parsed.text, type: "narrative" });
    }

    for (const marker of parsed.markers) {
      if (marker.type === "ITEM_GIVE") {
        const itemGainMessage = buildItemGainMessage(nextId(), marker.payload, itemMetadata);
        if (itemGainMessage) display.push(itemGainMessage);
      }
    }
  }

  return display;
}


function latestCompletedGmMarkers(conversation: CodexConversationMessage[]): CodexOutputMarker[] {
  for (let index = conversation.length - 1; index >= 0; index--) {
    const message = conversation[index];
    if (message.role === 'assistant' && message.status === 'final') {
      return parseCodexOutput(message.content).markers;
    }
  }
  return [];
}

function buildPartyDisplayMessages(
  conversation: CodexConversationMessage[],
  partyMembers: PartyChatNpc[],
): ChatBubbleMessage[] {
  const byId = new Map(partyMembers.map((member) => [member.id, member]));
  return conversation.flatMap<ChatBubbleMessage>((message) => {
    if (message.role === "user") {
      return [{
        id: message.id,
        sender: "player",
        content: message.content,
        status: "final" as const,
      }];
    }
    if (message.role !== "assistant") return [];

    const blocks = splitCharacterReplyBlocksBySpeaker(
      message.content,
      partyMembers.map((member) => ({ id: member.id, aliases: member.replyAliases })),
    );
    // The notice of a failed turn has no speaker.
    if (blocks.length === 0 && message.status === "error") {
      return [{ id: message.id, sender: "system", systemType: "error" as const, content: message.content }];
    }
    return blocks.flatMap((block, index) => {
      const speaker = byId.get(block.speakerId);
      return speaker ? [{
        id: `${message.id}:${index}`,
        sender: speaker.id,
        speakerName: speaker.name,
        content: block.text,
        status: message.status === "streaming" ? "streaming" as const : "final" as const,
      }] : [];
    });
  });
}

function AdventurePage() {
  const { t, language } = useAppI18n();
  const playerAvatarUrl = usePlayerAvatar();
  const { area: areaId, world: worldId } = useSearch({ from: "/_game/_trpg/adventure" });
  const { currentWorld, currentWorldId, loadWorld } = useWorld();
  const {
    save,
    isLoading: canonicalSaveLoading,
    error: canonicalSaveError,
  } = useSave();
  const gmConversation = useGmConversation();
  const navigate = useNavigate();

  const [showQuickActions, setShowQuickActions] = useState(false);
  const [showAdventureEntry, setShowAdventureEntry] = useState(false);
  const immersiveModeEnabled = useAdventureViewStore((state) => state.immersiveModeEnabled);
  const setImmersiveModeEnabled = useAdventureViewStore((state) => state.setImmersiveModeEnabled);
  useEffect(() => () => setImmersiveModeEnabled(false), [setImmersiveModeEnabled]);
  const musicEnabled = useSettingsStore((state) => state.audio.musicEnabled);
  const updateAudio = useSettingsStore((state) => state.updateAudio);
  const [activeChatTab, setActiveChatTab] = useState<PartyChatTabId>(GM_TAB_ID);
  const [inputValue, setInputValue] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const { ended } = gmConversation;
  const storyAdventure = save?.adventure ?? ended;
  // Only the save decides the world; the URL is a projection of it.
  const effectiveWorldId = save?.worldId;
  const canonicalSaveReady = !canonicalSaveLoading && !canonicalSaveError;
  const resolvedAdventureAreaId = useMemo(
    // Two worlds may share an area id, so the metadata must already belong to the save's world.
    () => currentWorld?.world.id === save?.worldId ? currentWorld?.areas.find(
      (area) => area.id === save?.currentAreaId && area.type === "adventure",
    )?.id : undefined,
    [currentWorld, save?.currentAreaId, save?.worldId],
  );

  const partyMembers = useMemo<PartyChatNpc[]>(() => {
    if (!canonicalSaveReady) return [];
    if (save?.companion) return [];
    const characters = currentWorld?.characters ?? [];
    return (storyAdventure ? storyAdventure.partyCharacterIds : currentWorld?.world.initialPartyCharacterIds ?? [])
      .map((characterId) => characters.find((character) => character.id === characterId))
      .filter((character) => !!character?.codexPluginId)
      .map((character) => ({
        id: character!.id,
        pluginId: character!.codexPluginId!,
        name: character!.name,
        replyAliases: buildReplyAliases(character!.name, character!.codexPluginId!),
        avatar: character!.portrait,
      }));
  }, [canonicalSaveReady, currentWorld?.characters, currentWorld?.world.initialPartyCharacterIds, storyAdventure?.partyCharacterIds, save?.companion]);

  const partyPluginIds = useMemo(
    () => [...new Set(partyMembers.map((member) => member.pluginId))].sort(),
    [partyMembers],
  );
  const groupThreadId = partyPluginIds.length > 0 ? `character:${partyPluginIds.join("+")}` : null;
  // Without the world of the save a turn would be dropped without a word.
  const gmChatAvailable = canonicalSaveReady && gmConversation.ready && !ended && (
    !!save?.adventure
    || (!save?.adventure && !!effectiveWorldId && !!resolvedAdventureAreaId)
  );

  const adventureOpeningScope = useMemo(() => {
    if (save?.adventure) return `opening:${save.adventure.sessionId}`;
    if (ended || !effectiveWorldId || !resolvedAdventureAreaId) return null;
    return `start:${effectiveWorldId}:${resolvedAdventureAreaId}`;
  }, [ended, effectiveWorldId, resolvedAdventureAreaId, save?.adventure]);

  const [adventureOpeningFailure, setAdventureOpeningFailure] = useState<AdventureOpeningFailure | null>(null);
  const [adventureCanonicalSyncFailure, setAdventureCanonicalSyncFailure] = useState<AdventureCanonicalSyncFailure | null>(null);
  const [adventureOpeningRetryVersion, setAdventureOpeningRetryVersion] = useState(0);
  const [selectedMediaTaskId, setSelectedMediaTaskId] = useState<string | null>(null);
  // Hide the choices of a turn Shell accepted until Engine commits the next turn.
  const [dismissedChoicesMarkerId, setDismissedChoicesMarkerId] = useState<string | null>(null);
  // Track the user's chosen option text, persists across rounds.
  const pendingAdventureOpeningRef = useRef<AdventureOpeningAttempt | null>(null);
  const attemptedAdventureOpeningScopeRef = useRef<string | null>(null);

  const bookmarks = useMediaBookmarks();

  const refreshCanonicalSave = useCallback(async () => {
    await mutateSave(undefined, true);
    return getRemoteSaveRecord();
  }, []);

  const handledCompletionRef = useRef(gmConversation.completion);
  useEffect(() => {
    const completion = gmConversation.completion;
    if (!completion || handledCompletionRef.current === completion) return;
    handledCompletionRef.current = completion;
    const { run, record: refreshedRecord, previousRecord, error } = completion;
    let attempt = pendingAdventureOpeningRef.current;
    if (!attempt && previousRecord?.game.adventure && adventureAwaitsGmRun(previousRecord.game.adventure)) {
      attempt = {
        kind: "opening",
        scope: `opening:${previousRecord.game.adventure.sessionId}`,
        sessionId: previousRecord.game.adventure.sessionId,
      };
    } else if (!attempt && !previousRecord?.game.adventure && adventureOpeningScope?.startsWith("start:")) {
      attempt = { kind: "start", scope: adventureOpeningScope };
    }
    const openingFailureMessage = run.error?.trim() || (run.status === "completed"
      ? t("adventure.page.openingNotCommitted")
      : run.status === "cancelled" ? "RUN_CANCELLED" : "RUN_EXECUTION_FAILED");
    if (error) {
      if (attempt) {
        const failure = { scope: attempt.scope, message: openingFailureMessage };
        if (adventureRunRequiresExplicitRetry(run.status)) {
          clearAdventureRunIdempotencyKey(sessionStorage, attempt);
        }
        attemptedAdventureOpeningScopeRef.current = attempt.scope;
        persistAdventureOpeningFailure(sessionStorage, failure);
        setAdventureOpeningFailure(failure);
      }
      setAdventureCanonicalSyncFailure({ attempt });
      pendingAdventureOpeningRef.current = null;
      return;
    }

    setAdventureCanonicalSyncFailure(null);
    setDismissedChoicesMarkerId(null);
    if (!attempt && refreshedRecord?.game.adventure && adventureAwaitsGmRun(refreshedRecord.game.adventure)) {
      attempt = {
        kind: "opening",
        scope: `opening:${refreshedRecord.game.adventure.sessionId}`,
        sessionId: refreshedRecord.game.adventure.sessionId,
      };
    } else if (!attempt && !refreshedRecord?.game.adventure && adventureOpeningScope?.startsWith("start:")) {
      attempt = { kind: "start", scope: adventureOpeningScope };
    }
    if (!attempt) return;

    clearAdventureRunIdempotencyKey(sessionStorage, attempt);
    const refreshedAdventure = refreshedRecord?.game.adventure;
    const failureScope = attempt.kind === "start" && refreshedAdventure?.phase === "opening"
      ? `opening:${refreshedAdventure.sessionId}`
      : attempt.scope;
    if (failureScope !== attempt.scope) {
      clearAdventureOpeningFailure(sessionStorage, attempt.scope);
    }

    if (adventureAwaitsGmRun(refreshedAdventure)) {
      const failure = { scope: failureScope, message: openingFailureMessage };
      attemptedAdventureOpeningScopeRef.current = failureScope;
      persistAdventureOpeningFailure(sessionStorage, failure);
      setAdventureOpeningFailure(failure);
      pendingAdventureOpeningRef.current = null;
    } else {
      clearAdventureOpeningFailure(sessionStorage, failureScope);
      pendingAdventureOpeningRef.current = null;
      setAdventureOpeningFailure(null);
    }
  }, [adventureOpeningScope, gmConversation.completion, t]);

  const seenItemInputRef = useRef(gmConversation.itemInputVersion);
  useEffect(() => {
    if (seenItemInputRef.current === gmConversation.itemInputVersion) return;
    seenItemInputRef.current = gmConversation.itemInputVersion;
    setActiveChatTab(GM_TAB_ID);
  }, [gmConversation.itemInputVersion]);
  const groupConversation = useCodexConversation({
    plugins: partyPluginIds,
    historyThreadId: groupThreadId,
    enabled: partyPluginIds.length > 0,
    onRunCompleted: async () => {
      await refreshCanonicalSave();
    },
  });

  const isGMTab = activeChatTab === GM_TAB_ID;
  const isTeamChatTab = activeChatTab === ALL_CHAT_TAB_ID;
  const activePrivateChatCharacterId = !isGMTab && !isTeamChatTab ? activeChatTab : undefined;
  const activePrivateMember = partyMembers.find((member) => member.id === activePrivateChatCharacterId);
  const activeChatAvailable = isGMTab
    ? gmChatAvailable
    : isTeamChatTab
      ? partyPluginIds.length > 0
      : !!activePrivateMember;
  const {
    messages: privateChatMessages,
    earlier: privateChatEarlier,
    sendMessage: sendPrivateChatMessage,
    streaming: isPrivateChatStreaming,
    historyLoading: isPrivateChatHistoryLoading,
  } = useCharacterChatSession({
    characterId: activePrivateMember?.id,
    pluginId: activePrivateMember?.pluginId,
  });
  const adventureItemsById = useMemo(() => itemMetadataById(
    [...(currentWorld?.items ?? []), ...(currentWorld?.equipment ?? [])],
    [...(save?.inventory ?? []), ...(save?.pendingInventory ?? [])],
  ), [currentWorld?.equipment, currentWorld?.items, save?.inventory, save?.pendingInventory]);
  const awaitsOpening = !ended && adventureAwaitsGmRun(save?.adventure);
  const messages = useMemo(
    // The retry box already tells why an opening failed.
    () => buildGmDisplayMessages(
      awaitsOpening ? gmConversation.messages.filter((message) => message.status !== "error") : gmConversation.messages,
      adventureItemsById,
    ),
    [adventureItemsById, awaitsOpening, gmConversation.messages],
  );
  const latestGmInput = [...gmConversation.messages].reverse().find((message) => message.role === 'user')?.content ?? '';
  const canGenerateMedia = gmChatAvailable && save?.adventure?.phase === 'active';
  const media = useAdventureMedia(storyAdventure?.sessionId ?? null, {
    image: canGenerateMedia && !!save?.mediaUnlocked.image,
    video: canGenerateMedia && !!save?.mediaUnlocked.video,
  }, gmConversation.streaming && immersiveTurnAction(latestGmInput) !== null, gmConversation.streaming);
  // Shell allows one run per player, so a GM turn sent while another one runs is refused with 429.
  const gmTurnBlocked = gmConversation.streaming || gmConversation.recovering || groupConversation.streaming || media.holdsRun;
  const activeChatStreaming = isGMTab
    ? gmTurnBlocked
    : isTeamChatTab
      ? groupConversation.streaming
      : isPrivateChatStreaming;
  const selectedMedia = media.tasks.find((task) => task.task_id === selectedMediaTaskId && task.status === 'completed');
  const isChatCollapsed = !!selectedMedia;
  const latestInputIndex = messages.map((message) => message.type).lastIndexOf('choice');
  const storyReady = gmConversation.ready && !gmConversation.historyLoading && !media.historyLoading;
  const { viewportRef, inputRef, responseRef, storyRef, onShift } = useAdventureScroll({
    visible: isGMTab && !isChatCollapsed,
    ready: storyReady,
    running: gmConversation.streaming,
    sessionId: storyAdventure?.sessionId,
    latestInputId: messages[latestInputIndex]?.inputId,
  });
  const lastNarrativeMsg = useMemo(
    () => [...messages].reverse().find((message) => message.type === 'narrative'),
    [messages],
  );
  const gmMarkers = useMemo(
    () => latestCompletedGmMarkers(gmConversation.messages),
    [gmConversation.messages],
  );
  const activeAdventureChoices = useMemo(() => {
    return save?.adventure?.phase === "active" ? save.adventure.choices : [];
  }, [save?.adventure]);
  // A new turn can offer the same choices; its buttons must still become usable.
  const currentChoicesKey = useMemo(() => {
    return JSON.stringify([save?.adventure?.sessionId, save?.adventure?.turnCount, activeAdventureChoices]);
  }, [save?.adventure?.sessionId, save?.adventure?.turnCount, activeAdventureChoices]);
  // Clear dismissal when the committed turn changes, even if its choice text repeats.
  useEffect(() => {
    if (!dismissedChoicesMarkerId) return;
    if (dismissedChoicesMarkerId !== currentChoicesKey) {
      setDismissedChoicesMarkerId(null);
    }
  }, [dismissedChoicesMarkerId, currentChoicesKey]);
  const battleMarker = gmMarkers.find((entry) => entry.type === "BATTLE");
  const canonicalBattle = save?.battleState ?? null;
  // A turn that starts a battle has no choices of its own, so after the battle the player needs a way on.
  const battleIsOver = !!battleMarker && !canonicalBattle && !gmConversation.streaming
    && save?.adventure?.phase === "active" && activeAdventureChoices.length === 0;
  const offeredChoices = battleIsOver ? [t("adventure.page.goOn")] : activeAdventureChoices;
  // Hide the choices belonging to the submitted turn, and those of an opening the player has not seen yet.
  const visibleAdventureChoices = awaitsOpening || dismissedChoicesMarkerId === currentChoicesKey
    ? []
    : offeredChoices;
  const pendingBattleEnemyId = canonicalBattle
    && battleMarker
    && canonicalBattle.enemies.some((enemy) => enemy.id === battleMarker.payload.enemyId)
    ? battleMarker.payload.enemyId
    : null;
  const isTransitioningToBattle = !!pendingBattleEnemyId;
  const isEncounterBlocking = isTransitioningToBattle;
  const isLoading = gmConversation.streaming;
  const streamingOutput = useMemo(() => {
      const messages = gmConversation.messages;
      const index = messages.findIndex(
        (message) => message.role === "assistant" && message.status === "streaming",
      );
      if (index < 0) return parseCodexOutput("", { streaming: true });
      return parseCodexOutput(messages[index].content, { streaming: true });
    }, [gmConversation.messages]);
  const streamingText = streamingOutput.text;

  const activePartyChatMessages = useMemo(
    () => buildPartyDisplayMessages(groupConversation.messages, partyMembers),
    [groupConversation.messages, partyMembers],
  );

  useEffect(() => {
    const adventure = save?.adventure;
    if (
      !canonicalSaveReady
      || gmConversation.streaming
      || !gmConversation.ready
      || !effectiveWorldId
      || !resolvedAdventureAreaId
      || !adventureOpeningScope
    ) return;
    if (pendingAdventureOpeningRef.current || adventureCanonicalSyncFailure) return;
    if (!adventureAwaitsGmRun(adventure)) return;
    if (attemptedAdventureOpeningScopeRef.current === adventureOpeningScope) return;
    if (adventureOpeningFailure?.scope === adventureOpeningScope) return;
    const relatedStartScope = adventure?.phase === "opening"
      ? `start:${effectiveWorldId}:${adventure.areaId}`
      : null;
    const persistedFailure = reconcileAdventureOpeningFailureScope(
      sessionStorage,
      adventureOpeningScope,
      relatedStartScope ? [relatedStartScope] : [],
    );
    if (persistedFailure) {
      attemptedAdventureOpeningScopeRef.current = adventureOpeningScope;
      setAdventureOpeningFailure(persistedFailure);
      return;
    }
    const attempt: AdventureOpeningAttempt = adventure
      ? { kind: "opening", scope: adventureOpeningScope, sessionId: adventure.sessionId }
      : { kind: "start", scope: adventureOpeningScope };
    attemptedAdventureOpeningScopeRef.current = adventureOpeningScope;
    pendingAdventureOpeningRef.current = attempt;
    void gmConversation.sendMessage(ANIFY_GM_INVOCATION, {
      idempotencyKey: getAdventureRunIdempotencyKey(sessionStorage, attempt),
    }).catch((error) => {
      if (error instanceof DOMException && error.name === "AbortError") {
        if (pendingAdventureOpeningRef.current === attempt) {
          pendingAdventureOpeningRef.current = null;
          attemptedAdventureOpeningScopeRef.current = null;
          setAdventureOpeningRetryVersion((current) => current + 1);
        }
        return;
      }
      pendingAdventureOpeningRef.current = null;
      clearAdventureRunIdempotencyKey(sessionStorage, attempt);
      const failure = {
        scope: adventureOpeningScope,
        // Only the refusal of a busy Shell is written for players.
        message: error instanceof CodexShellError && error.status === 429 ? error.message : "RUN_EXECUTION_FAILED",
      };
      persistAdventureOpeningFailure(sessionStorage, failure);
      setAdventureOpeningFailure(failure);
      reportGlobalRequestError(error, { endpoint: "/api/codex/v1/runs" });
    });
  }, [
    adventureOpeningFailure?.scope,
    adventureOpeningRetryVersion,
    adventureOpeningScope,
    adventureCanonicalSyncFailure,
    canonicalSaveReady,
    gmConversation.ready,
    gmConversation.sendMessage,
    gmConversation.streaming,
    effectiveWorldId,
    save?.adventure,
    save?.adventure?.phase,
    save?.adventure?.sessionId,
    resolvedAdventureAreaId,
  ]);

  useEffect(() => {
    const adventure = save?.adventure;
    if (!adventure) return;
    const scope = `${effectiveWorldId}:${adventure.areaId}`;
    clearAdventureRunIdempotencyKey(sessionStorage, { kind: "start", scope: `start:${scope}` });
    if (!adventureAwaitsGmRun(adventure)) {
      clearAdventureRunIdempotencyKey(sessionStorage, {
        kind: "opening",
        scope: `opening:${adventure.sessionId}`,
        sessionId: adventure.sessionId,
      });
      clearAdventureOpeningFailure(sessionStorage, `opening:${adventure.sessionId}`);
      clearAdventureOpeningFailure(sessionStorage, `start:${scope}`);
      setAdventureOpeningFailure(null);
    }
  }, [effectiveWorldId, save?.adventure]);

  const retryAdventureOpening = useCallback(() => {
    if (!adventureOpeningFailure || adventureOpeningFailure.scope !== adventureOpeningScope) return;
    const adventure = save?.adventure;
    const attempt: AdventureOpeningAttempt = adventure
      ? { kind: "opening", scope: adventureOpeningFailure.scope, sessionId: adventure.sessionId }
      : { kind: "start", scope: adventureOpeningFailure.scope };
    clearAdventureRunIdempotencyKey(sessionStorage, attempt);
    clearAdventureOpeningFailure(sessionStorage, adventureOpeningFailure.scope);
    attemptedAdventureOpeningScopeRef.current = null;
    pendingAdventureOpeningRef.current = null;
    setAdventureOpeningFailure(null);
  }, [adventureOpeningFailure, adventureOpeningScope, save?.adventure]);

  const retryCanonicalAdventureSync = useCallback(async () => {
    const failure = adventureCanonicalSyncFailure;
    if (!failure) return;
    try {
      const refreshedRecord = await refreshCanonicalSave();
      setAdventureCanonicalSyncFailure(null);
      const refreshedAdventure = refreshedRecord?.game.adventure;
      const stillNeedsOpening = adventureAwaitsGmRun(refreshedAdventure);
      if (!failure.attempt) return;
      if (!stillNeedsOpening) {
        clearAdventureOpeningFailure(sessionStorage, failure.attempt.scope);
        setAdventureOpeningFailure(null);
        return;
      }

      const retryAttempt: AdventureOpeningAttempt = refreshedAdventure
        ? {
            kind: "opening",
            scope: `opening:${refreshedAdventure.sessionId}`,
            sessionId: refreshedAdventure.sessionId,
          }
        : failure.attempt;
      clearAdventureRunIdempotencyKey(sessionStorage, failure.attempt);
      clearAdventureRunIdempotencyKey(sessionStorage, retryAttempt);
      clearAdventureOpeningFailure(sessionStorage, failure.attempt.scope);
      clearAdventureOpeningFailure(sessionStorage, retryAttempt.scope);
      attemptedAdventureOpeningScopeRef.current = null;
      pendingAdventureOpeningRef.current = null;
      setAdventureOpeningFailure(null);
    } catch (error) {
      reportGlobalRequestError(error, { endpoint: "/api/v1/player/save" });
    }
  }, [adventureCanonicalSyncFailure, refreshCanonicalSave]);

  const retryCanonicalSaveLoad = useCallback(async () => {
    try {
      await refreshCanonicalSave();
    } catch (error) {
      reportGlobalRequestError(error, { endpoint: "/api/v1/player/save" });
    }
  }, [refreshCanonicalSave]);

  useEffect(() => {
    if (!isLoading) {
      setElapsedSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isLoading]);

  useEffect(() => {
    if (!battleMarker) return;
    void refreshCanonicalSave().catch((error) => {
      reportGlobalRequestError(error, { endpoint: "/api/v1/player/save" });
    });
  }, [battleMarker, refreshCanonicalSave]);

  useEffect(() => {
    if (!canonicalBattle) return;
    const enemyId = canonicalBattle.enemies.find((enemy) => enemy.hp > 0)?.id ?? canonicalBattle.enemies[0]?.id;
    navigate({
      to: "/battle",
      search: enemyId ? { enemy: enemyId } : {},
      replace: true,
    });
  }, [canonicalBattle, navigate]);

  const [companionAdventureEnded, setCompanionAdventureEnded] = useState(false);
  const companionAdventureSeenRef = useRef(false);
  useEffect(() => {
    if (!save?.companion) return;
    if (save.adventure) companionAdventureSeenRef.current = true;
    else if (companionAdventureSeenRef.current) setCompanionAdventureEnded(true);
  }, [save?.adventure, save?.companion]);

  const chatTabs = useMemo<PartyChatTab[]>(() => {
    if (partyMembers.length === 0) return [];

    const tabs: PartyChatTab[] = [{
      id: GM_TAB_ID,
      name: t("adventure.page.gmTab"),
      icon: <BookOpen size={18} strokeWidth={2} />,
    }];
    if (partyMembers.length > 1) {
      tabs.push({
        id: ALL_CHAT_TAB_ID,
        name: t("adventure.npc.all.name"),
        icon: <Users size={18} strokeWidth={2} />,
      });
    }
    tabs.push(...partyMembers.map((member) => ({
      id: member.id,
      name: member.name,
      icon: (
        <span className="relative block h-7 w-7 shrink-0 overflow-hidden rounded-full border border-white/20">
          {member.avatar ? (
            <img
              alt={member.name}
              className="absolute inset-0 h-full w-full object-cover object-top scale-[2.4]"
              src={member.avatar}
              style={{ transformOrigin: "center top" }}
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-base font-semibold text-white/75">
              {member.name.trim().charAt(0).toUpperCase() || "?"}
            </span>
          )}
        </span>
      ),
    })));
    return tabs;
  }, [partyMembers, t]);

  useEffect(() => {
    if (!chatTabs.some((tab) => tab.id === activeChatTab)) setActiveChatTab(GM_TAB_ID);
  }, [activeChatTab, chatTabs]);

  useEffect(() => {
    // The default world may replace this request and arrive first; asking again then is what brings this one back.
    if (!effectiveWorldId || effectiveWorldId === currentWorldId) return;
    void loadWorld(effectiveWorldId);
  }, [currentWorldId, effectiveWorldId, loadWorld]);

  useEffect(() => {
    useMapStore.getState().setCurrentLocationId(resolvedAdventureAreaId ?? null);
    return () => useMapStore.getState().setCurrentLocationId(null);
  }, [resolvedAdventureAreaId]);

  useEffect(() => {
    // A running battle has already sent the player to its page; a second change of page would undo that.
    if (canonicalBattle || !resolvedAdventureAreaId || !effectiveWorldId) return;
    if (areaId === resolvedAdventureAreaId && worldId === effectiveWorldId) return;
    navigate({
      to: "/adventure",
      search: { area: resolvedAdventureAreaId, world: effectiveWorldId },
      replace: true,
    });
  }, [areaId, canonicalBattle, effectiveWorldId, navigate, resolvedAdventureAreaId, worldId]);

  useEffect(() => {
    if (
      !canonicalSaveReady
      || !save
      || !currentWorld
      || currentWorldId !== effectiveWorldId
      || resolvedAdventureAreaId
      || canonicalBattle
      || save.companion
      || ended
    ) return;
    navigate({ to: "/explore", replace: true });
  }, [canonicalBattle, canonicalSaveReady, currentWorld, currentWorldId, effectiveWorldId, ended, navigate, resolvedAdventureAreaId, save]);

  const enemyPortraitLookup = useMemo(() => {
    const lookup = new Map<string, string>();
    for (const enemy of currentWorld?.enemies ?? []) {
      if (!enemy.portrait) continue;
      lookup.set(enemy.id, enemy.portrait);
      lookup.set(enemy.name.trim().toLowerCase(), enemy.portrait);
    }
    for (const character of currentWorld?.characters ?? []) {
      if (character.role !== "enemy" || !character.portrait) continue;
      lookup.set(character.id, character.portrait);
      lookup.set(character.name.trim().toLowerCase(), character.portrait);
    }
    return lookup;
  }, [currentWorld?.characters, currentWorld?.enemies]);

  const pendingEnemy: Enemy | null = useMemo(
    () => pendingBattleEnemyId
      ? currentWorld?.enemies?.find((enemy) => enemy.id === pendingBattleEnemyId) ?? null
      : null,
    [currentWorld?.enemies, pendingBattleEnemyId],
  );
  const pendingEnemyPortrait = pendingEnemy
    ? enemyPortraitLookup.get(pendingEnemy.id)
      ?? enemyPortraitLookup.get(pendingEnemy.name.trim().toLowerCase())
      ?? pendingEnemy.portrait
      ?? FALLBACK_ENEMY_PORTRAIT
    : FALLBACK_ENEMY_PORTRAIT;

  const handleActiveRunAttachment = useCallback((unsentInput: string) => {
    setInputValue((draft) => draft || (immersiveTurnAction(unsentInput) ?? unsentInput));
    reportGlobalRequestError(new Error(t("chatSystem.activeRunAttached")), {
      endpoint: "/api/codex/v1/runs",
      status: 409,
    });
  }, [t]);

  const reportSendError = useCallback((error: unknown) => {
    // Leaving the page of an ended adventure resets the GM conversation, which aborts a run's fetch.
    if (error instanceof DOMException && error.name === "AbortError") return;
    const uid = getRemoteSaveRecord()?.uid;
    if (uid && error instanceof CodexShellError && error.status === 429) showRefusal(uid, "shellBusy");
    else reportGlobalRequestError(error, { endpoint: "/api/codex/v1/runs" });
  }, []);

  const submitChatText = useCallback((
    input: string,
    sendOptions?: Pick<CodexSendOptions, "onAccepted">,
  ) => {
    const text = input.trim();
    if (!text || activeChatStreaming || !activeChatAvailable) return;
    dismissRefusal();
    // Campaign 0 illustrates only its door turns, which its skill submits without the envelope.
    const request = isGMTab
      ? gmConversation.sendMessage(immersiveModeEnabled && !save?.adventure?.campaignZero && !isAdventureMediaInvocation(text) ? immersiveTurnInput(text) : text, {
          // Only an accepted turn uses up its choices; a refused or attached one sent nothing.
          onAccepted: () => {
            if (!isAdventureMediaInvocation(text)) setDismissedChoicesMarkerId(currentChoicesKey);
            sendOptions?.onAccepted?.();
          },
          onAttached: handleActiveRunAttachment,
        })
      : isTeamChatTab
        ? groupConversation.sendMessage(text, {
            onAccepted: sendOptions?.onAccepted,
            onAttached: handleActiveRunAttachment,
          })
        : sendPrivateChatMessage(text, {
            onAccepted: sendOptions?.onAccepted,
            onAttached: handleActiveRunAttachment,
          });
    void request?.catch(reportSendError);
  }, [
    currentChoicesKey,
    gmConversation.sendMessage,
    immersiveModeEnabled,
    save?.adventure?.campaignZero,
    groupConversation.sendMessage,
    handleActiveRunAttachment,
    activeChatAvailable,
    activeChatStreaming,
    isGMTab,
    isTeamChatTab,
    reportSendError,
    sendPrivateChatMessage,
  ]);

  const handleChoice = useCallback((choiceIndex: number) => {
    const choice = offeredChoices[choiceIndex];
    if (choice) submitChatText(choice);
  }, [offeredChoices, submitChatText]);

  const handleLeaveStory = useCallback(() => {
    // Without the ended story a companion's page returns to reality by itself.
    if (save?.companion) gmConversation.closeEnded();
    else navigate({ to: "/explore" });
  }, [gmConversation.closeEnded, navigate, save?.companion]);

  const handleSend = useCallback(() => {
    const message = inputValue.trim();
    if (!message || !activeChatAvailable || activeChatStreaming || isTransitioningToBattle) return;
    submitChatText(message, {
      onAccepted: () => setInputValue((current) => current.trim() === message ? "" : current),
    });
  }, [activeChatAvailable, activeChatStreaming, inputValue, isTransitioningToBattle, submitChatText]);

  const handleReturnToTown = useCallback(() => {
    const scroll = save?.inventory.find(item => item.itemId === "return-scroll");
    dismissRefusal();
    void gmConversation.useItem("return-scroll", scroll?.name ?? t("adventure.page.quickActions.returnScroll"))
      .catch(reportSendError);
  }, [gmConversation.useItem, reportSendError, save?.inventory, t]);

  const activeAdventureOpeningFailure = adventureOpeningFailure?.scope === adventureOpeningScope
    ? adventureOpeningFailure
    : null;
  const activeAdventureFailureMessage = adventureCanonicalSyncFailure || canonicalSaveError
    ? t("exploreUe.save")
    : activeAdventureOpeningFailure && publicCodexRunFailureMessage(activeAdventureOpeningFailure.message, language);
  const showAdventureInitOverlay = isGMTab
    && (isLoading || (save?.adventure?.phase === "opening" && !activeAdventureFailureMessage))
    && messages.length === 0
    && !streamingText;
  const statusNotices: AdventureStatusNotice[] = [];
  if (showAdventureInitOverlay) {
    statusNotices.push({ id: "adventure-initializing", text: t("adventure.page.initializing") });
  }
  for (const kind of ["image", "video"] as const) {
    if (media[kind].error) {
      statusNotices.push({ id: `adventure-media-error-${kind}`, text: media[kind].error, role: "alert" });
    }
    if (media[kind].submitting && !media[kind].pending) {
      statusNotices.push({
        id: `adventure-media-wait-${kind}`,
        text: t(kind === "image" ? "adventure.media.stage.preparingImage" : "adventure.media.stage.preparingVideo"),
      });
    }
  }
  if (media.listError) {
    statusNotices.push({
      id: "adventure-media-list-error",
      text: t("adventure.media.listFailed"),
      role: "alert",
    });
  }

  const chatBubbleBaseClass = "inline-block border px-4 py-3 shadow-[0_14px_36px_rgba(0,0,0,0.2)]";
  const playerChatBubbleClass = `${chatBubbleBaseClass} max-w-[min(85%,36rem)] rounded-[18px] rounded-br-[4px] border-emerald-300/40 bg-[#25D366]/70 text-white`;
  const otherChatBubbleClass = `${chatBubbleBaseClass} max-w-[min(100%,36rem)] rounded-[18px] rounded-bl-[4px] border-white/20 bg-white/70 text-slate-900`;
  const adventureHistoryBubbleClass = `${chatBubbleBaseClass} max-w-[min(85%,36rem)] rounded-[18px]`;
  const adventurePlayerBubbleClass = `${adventureHistoryBubbleClass} border-emerald-300/40 bg-[#25D366]/70 text-white`;
  const adventureSystemBubbleClass = `${adventureHistoryBubbleClass} border-sky-300/40 bg-sky-300/70 text-sky-950`;
  const adventureFeatureBubbleClass = `${chatBubbleBaseClass} w-[min(92%,34rem)] rounded-[26px] text-white backdrop-blur-xl`;
  const adventureFeaturePanelClass =
    "space-y-2 rounded-[20px] border border-white/12 bg-black/12 px-4 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]";
  const itemGainBubbleClass = `${adventureFeatureBubbleClass} border-amber-300/35 bg-[linear-gradient(180deg,rgba(251,191,36,0.24),rgba(120,53,15,0.76))]`;
  const battleEncounterBubbleClass = `${adventureFeatureBubbleClass} border-red-300/35 bg-[linear-gradient(180deg,rgba(248,113,113,0.3),rgba(127,29,29,0.76))]`;
  const renderFeatureMedia = ({
    asset,
    fallback,
    imageClassName,
  }: {
    asset: string | null;
    fallback: ReactNode;
    imageClassName: string;
  }) => {
    if (!asset) return fallback;
    const isImageAsset = asset.startsWith("/") || asset.startsWith("http");

    if (isImageAsset) {
      return <img alt="" className={imageClassName} src={asset} />;
    }

    return <span className="flex items-center justify-center text-4xl leading-none">{asset}</span>;
  };
  const renderAdventureMediaBubble = ({
    bubbleClass,
    media,
    eyebrow,
    title,
    content,
    actions,
  }: {
    bubbleClass: string;
    media: ReactNode;
    eyebrow: string;
    title: string;
    content: ReactNode;
    actions?: ReactNode;
  }) => (
    <div className="flex justify-center">
      <div className={bubbleClass}>
        {/* On a phone the label has a row of its own, as its words do not fit beside the picture. */}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
          <span className="col-span-2 justify-self-start whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-base font-medium uppercase tracking-[0.24em] text-white/80 max-[359px]:px-2 max-[359px]:tracking-normal sm:col-span-1 sm:col-start-2">
            {eyebrow}
          </span>
          <div className="flex w-24 items-center justify-center overflow-hidden rounded-[22px] border border-white/12 bg-black/18 shadow-[0_12px_28px_rgba(15,23,42,0.28)] sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:w-28">
            {media}
          </div>

          <div className="min-w-0 space-y-4 sm:col-start-2">
            <h2 className="text-lg font-semibold tracking-wide text-white">{title}</h2>

            <div className={adventureFeaturePanelClass}>{content}</div>

            {actions ? <div className="flex gap-3">{actions}</div> : null}
          </div>
        </div>
      </div>
    </div>
  );

  const renderChatBubble = ({
    text,
    type = "narrative",
    systemResult,
    itemGain,
    avatarUrl,
    speakerName,
    accentClass,
    animated = false,
  }: {
    text: string;
    type?: NarrativeMessage["type"] | "dialogue";
    systemResult?: NarrativeMessage["systemResult"];
    itemGain?: NarrativeMessage["itemGain"];
    avatarUrl?: string | null;
    speakerName?: string;
    accentClass?: string;
    animated?: boolean;
  }) => {
    if (type === "choice") {
      return (
        <div className="flex justify-center">
          <div className="w-full max-w-[min(85%,36rem)] rounded-xl border border-emerald-300/30 bg-emerald-500/18 px-4 py-2 text-center shadow-[0_10px_28px_rgba(16,185,129,0.12)]">
            <p className="whitespace-pre-wrap text-center font-medium leading-6 text-emerald-50">
              <InlineMarkdownText text={text} />
            </p>
          </div>
        </div>
      );
    }

    if (type === "user") {
      if (isGMTab) {
        return (
          <div className="flex justify-center">
            <div className={adventurePlayerBubbleClass}>
              <p className="whitespace-pre-wrap text-center leading-6 text-white">
                <InlineMarkdownText text={text} />
              </p>
            </div>
          </div>
        );
      }

      return (
        <div className="flex justify-end">
          <div className="flex w-full items-end justify-end gap-3">
            <div className="min-w-0">
              <div className={playerChatBubbleClass}>
                <p className="whitespace-pre-wrap leading-6 text-white">
                  <InlineMarkdownText text={text} />
                </p>
              </div>
            </div>
            <div className="w-14 shrink-0">
              <PlayerAvatar src={playerAvatarUrl} />
            </div>
          </div>
        </div>
      );
    }

    if (type === "system" && systemResult) {
      const toneMap = {
        critical_success: {
          bubbleClass: `${adventureFeatureBubbleClass} border-cyan-200/45 bg-[linear-gradient(180deg,rgba(125,211,252,0.26),rgba(8,47,73,0.8))]`,
          accentClass: "text-cyan-100",
          ringClass: "drop-shadow-[0_0_16px_rgba(125,211,252,0.28)]",
          tagClass: "border-cyan-200/30 bg-cyan-200/10 text-cyan-100/90",
        },
        success_with_cost: {
          bubbleClass: `${adventureFeatureBubbleClass} border-sky-300/35 bg-[linear-gradient(180deg,rgba(96,165,250,0.24),rgba(30,64,175,0.78))]`,
          accentClass: "text-sky-100",
          ringClass: "drop-shadow-[0_0_16px_rgba(96,165,250,0.26)]",
          tagClass: "border-sky-200/30 bg-sky-200/10 text-sky-100/90",
        },
        failure: {
          bubbleClass: `${adventureFeatureBubbleClass} border-indigo-300/35 bg-[linear-gradient(180deg,rgba(99,102,241,0.22),rgba(49,46,129,0.82))]`,
          accentClass: "text-indigo-100",
          ringClass: "drop-shadow-[0_0_16px_rgba(129,140,248,0.24)]",
          tagClass: "border-indigo-200/30 bg-indigo-200/10 text-indigo-100/90",
        },
        damage: {
          bubbleClass: `${adventureFeatureBubbleClass} border-red-300/35 bg-[linear-gradient(180deg,rgba(248,113,113,0.22),rgba(127,29,29,0.82))]`,
          accentClass: "text-red-100",
          ringClass: "drop-shadow-[0_0_16px_rgba(248,113,113,0.24)]",
          tagClass: "border-red-200/30 bg-red-200/10 text-red-100/90",
        },
      } satisfies Record<NonNullable<NarrativeMessage["systemResult"]>["tier"], {
        bubbleClass: string;
        accentClass: string;
        ringClass: string;
        tagClass: string;
      }>;
      const tone = toneMap[systemResult.tier];
      return (
        <div className="flex justify-center">
          <div className={tone.bubbleClass}>
            <div className="flex items-start gap-4">
              <div className="flex h-[4.5rem] w-[4.5rem] shrink-0 self-center items-center justify-center rounded-full border border-white/15 bg-black/15 shadow-[0_12px_28px_rgba(15,23,42,0.28)]">
                <D20Icon accentClass={tone.accentClass} ringClass={tone.ringClass} />
              </div>

              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-base font-medium tracking-[0.24em] uppercase max-[359px]:px-2 max-[359px]:tracking-normal ${tone.tagClass}`}>
                    {t("adventure.page.d20CheckLabel")}
                  </span>
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold tracking-wide text-white">{systemResult.title}</h2>
                  <p className="whitespace-pre-wrap leading-6 text-white/88">
                    <InlineMarkdownText text={systemResult.description} />
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (type === "system") {
      return (
        <div className="flex justify-center">
          <div className={adventureSystemBubbleClass}>
            <p className="whitespace-pre-wrap text-center leading-6 text-sky-950">
              <InlineMarkdownText text={text} />
            </p>
          </div>
        </div>
      );
    }

    if (type === "item_gain" && itemGain) {
      return renderAdventureMediaBubble({
        bubbleClass: itemGainBubbleClass,
        media: (
          <div className="grid h-full w-full place-items-center bg-[radial-gradient(circle_at_top,rgba(255,251,235,0.3),rgba(120,53,15,0.14))] p-3">
            {renderFeatureMedia(
              {
                asset: itemGain.icon ?? null,
                fallback: <Gift className="text-amber-100" size={40} strokeWidth={1.75} />,
                imageClassName: "max-h-full max-w-full object-contain object-center",
              },
            )}
          </div>
        ),
        eyebrow: t("adventure.page.itemReceivedLabel"),
        title: itemGain.name,
        content: (
          <>
            <div className="flex items-center justify-end gap-3 text-base">
              <span className="text-amber-50/80">x{itemGain.quantity}</span>
            </div>
            {itemGain.description ? (
              <p className="text-base leading-5 text-amber-50/85">{itemGain.description}</p>
            ) : null}
          </>
        ),
      });
    }

    if (type === "narrative") {
      return (
        <div className="flex justify-center">
          <div className={`flex w-[min(85%,36rem)] justify-center ${animated ? "animate-pulse" : ""}`}>
            <p className="w-full whitespace-pre-wrap text-left leading-7 text-white/92">
              <InlineMarkdownText text={text} />
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="flex justify-start">
        <div className={`flex w-full items-end gap-3 ${animated ? "animate-pulse" : ""}`}>
          <div className="w-14 shrink-0">
            <div
              className={`relative h-12 w-12 overflow-hidden rounded-full border shadow-[0_8px_20px_rgba(0,0,0,0.28)] ${accentClass ?? "border-emerald-300/55 bg-emerald-300/18"}`}
            >
              {avatarUrl ? (
                <img
                  alt={t("adventure.a11y.dialoguePortrait")}
                  className="absolute inset-0 h-full w-full object-cover object-top scale-[3.5]"
                  src={avatarUrl}
                  style={{ transformOrigin: "center top" }}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-base font-semibold text-white/70">
                  {speakerName?.trim().charAt(0).toUpperCase() || "?"}
                </div>
              )}
            </div>
            {speakerName ? (
              <p className="mt-1 text-center text-base leading-4 text-white/75">{speakerName}</p>
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <div className={otherChatBubbleClass}>
              <p className="whitespace-pre-wrap leading-6 text-slate-900">
                <InlineMarkdownText text={text} />
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const pageRoot = document.getElementById("app-viewport-root");

  return (
    <div className="home-container" data-testid="adventure-page">
      {/* On the whole page rather than its content, so it also fills the status bar of an installed app. */}
      {pageRoot && createPortal(
        <AdventureBackground
          overrideUrl={selectedMedia?.url ?? (immersiveModeEnabled ? media.illustration?.url : undefined)}
          overrideKind={selectedMedia?.kind ?? (immersiveModeEnabled && media.illustration ? "image" : undefined)}
        />,
        pageRoot,
      )}
      <div className="absolute inset-0 z-[6] mx-auto flex max-w-2xl flex-col gap-2 px-4 pt-[var(--mobile-dock-top)] pb-[var(--mobile-dock-bottom)]">
        {!isChatCollapsed && !immersiveModeEnabled && <GameDock inline />}
        {!isChatCollapsed && (
        <div className={`mt-auto flex h-[25dvh] min-h-0 transition-[flex-grow] duration-300 ${immersiveModeEnabled ? "grow-0" : "grow"}`}>
          <LiquidGlass
            className="h-full p-1 [&_.glass]:h-full [&_.glass>div]:h-full"
            cornerRadius={20}
            fullWidth
            padding="5"
            blurAmount={10}
          >
            <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden">
              {!showQuickActions && <AdventureStatusOverlay notices={statusNotices} />}
              <div ref={viewportRef} data-testid="adventure-history" inert={showQuickActions} aria-hidden={showQuickActions} style={showQuickActions ? { visibility: "hidden" } : undefined} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-1 [overflow-anchor:none] [&>div]:shrink-0">
                {isGMTab && gmConversation.historyLoading && messages.length === 0 ? (
                  <div className="flex justify-center p-4" role="status" data-testid="adventure-history-loading">
                    <div className="flex items-center gap-2 text-base text-white/40 italic">
                      <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400/50" />
                      {t("home.syncingConversation")}
                    </div>
                  </div>
                ) : isGMTab && messages.length === 0 && media.tasks.length === 0 && !isLoading && !activeAdventureFailureMessage ? (
                  <div className="flex justify-center p-4">
                    <span className="text-base italic text-white/30">{t("adventure.page.begins")}</span>
                  </div>
                ) : !isGMTab ? (
                  <>
                    {isTeamChatTab ? (
                      <CharacterChatTranscript messages={activePartyChatMessages} earlier={groupConversation.earlier} />
                    ) : (
                      <CharacterChatTranscript
                        messages={privateChatMessages}
                        earlier={privateChatEarlier}
                        loadingNotice={isPrivateChatHistoryLoading && privateChatMessages.length === 0 ? (
                          <div className="flex justify-center p-4">
                            <div className="flex items-center gap-2 text-base text-white/40 italic">
                              <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400/50" />
                              {t("home.syncingConversation")}
                            </div>
                          </div>
                        ) : undefined}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <EarlierMessages earlier={gmConversation.earlier} ready={storyReady} onShift={onShift} />
                    {messages.slice(0, latestInputIndex + 1).map((message, index) => (
                      <div key={message.id} ref={index === latestInputIndex ? inputRef : undefined} data-testid="adventure-message">
                        {renderChatBubble(message)}
                      </div>
                    ))}
                    <div ref={responseRef} className="flex shrink-0 flex-col gap-3" data-testid="adventure-response">
                      {messages.slice(latestInputIndex + 1).map((message, _index, answer) => (
                        <div key={message.id} ref={message === answer.find(({ type }) => type === "narrative") ? storyRef : undefined} data-testid="adventure-message">
                          {renderChatBubble(message)}
                        </div>
                      ))}
                      {!immersiveModeEnabled && media.tasks.map((task) => {
                        const saved = !!bookmarks.items?.some(({ taskId }) => taskId === task.task_id);
                        return (
                          <AdventureMediaCard
                            key={task.task_id}
                            task={task}
                            onSelect={() => setSelectedMediaTaskId(task.task_id)}
                            onToggleSaved={() => void bookmarks.setSaved({ taskId: task.task_id, sourceSessionId: task.adventure_session_id }, !saved)}
                            saved={saved}
                            saving={bookmarks.pendingTaskId === task.task_id}
                            saveDisabled={bookmarks.loading || bookmarks.pendingTaskId !== null}
                            onCancel={isPendingMediaTask(task) ? () => void media.cancel(task.task_id) : undefined}
                            cancelling={media.cancellingId === task.task_id}
                            bubbleClassName={adventureFeatureBubbleClass}
                            panelClassName={adventureFeaturePanelClass}
                          />
                        );
                      })}
                      {isLoading && (streamingOutput.markers.some((marker) => marker.type === "SYSTEM_MESSAGE")
                        ? streamingOutput.markers
                        : gmConversation.commentaryMessages.flatMap((text) => parseCodexOutput(text).markers).filter((marker) => marker.type === "SYSTEM_MESSAGE").slice(-1)
                      ).map((marker, index) => marker.type === "SYSTEM_MESSAGE" && (
                        <div key={`stream-check-${index}`}>
                          {renderChatBubble({
                            text: marker.payload.description,
                            type: "system",
                            systemResult: marker.payload,
                          })}
                        </div>
                      ))}
                      {isLoading && (
                        <div className="flex flex-col items-center">
                          {streamingText && renderChatBubble({
                            text: streamingText,
                            type: "narrative",
                            animated: true,
                          })}
                          <CodexRunStatus progress={gmConversation.progress} elapsedSeconds={elapsedSeconds} />
                        </div>
                      )}
                      {activeAdventureFailureMessage && !isLoading && (
                        <div className="flex justify-center p-4" data-testid="adventure-start-error">
                          <div className="w-full max-w-md space-y-3 rounded-2xl border border-red-300/30 bg-red-950/45 px-4 py-4 text-center">
                            <p className="text-base leading-6 text-red-100">
                              {t("adventure.page.connectionError", { error: activeAdventureFailureMessage })}
                            </p>
                            <button
                              className="rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-base font-medium text-white transition hover:bg-white/15"
                              data-testid="adventure-start-retry"
                              onClick={adventureCanonicalSyncFailure
                                ? () => void retryCanonicalAdventureSync()
                                : canonicalSaveError
                                  ? () => void retryCanonicalSaveLoad()
                                  : retryAdventureOpening}
                              type="button"
                            >
                              {t("adventure.page.retry")}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {pendingBattleEnemyId && (
                  <div className="flex justify-center pt-2">
                    {renderAdventureMediaBubble({
                      bubbleClass: battleEncounterBubbleClass,
                      media: (
                        <div className="relative h-full w-full bg-black/30">
                          <img
                            alt={pendingEnemy?.name ?? pendingBattleEnemyId}
                            className="h-full w-full object-cover object-top"
                            src={pendingEnemyPortrait}
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,transparent,rgba(15,23,42,0.78))] px-3 py-2">
                            <div className="flex items-center gap-2 text-base font-medium uppercase tracking-[0.2em] text-red-50/85">
                              <Swords className="shrink-0" size={14} strokeWidth={2} />
                              {t("adventure.page.battleEncounter.title")}
                            </div>
                          </div>
                        </div>
                      ),
                      eyebrow: t("adventure.page.battleEncounter.title"),
                      title: pendingEnemy?.name ?? pendingBattleEnemyId,
                      content: pendingEnemy ? (
                        <>
                          <div className="flex items-center justify-between gap-3 text-base">
                            <span className="font-medium text-white">{t("common.levelPrefix")}{pendingEnemy.level}</span>
                            <span className="text-red-50/75">{t("adventure.page.stat.hp")} {pendingEnemy.health}</span>
                          </div>
                          <p className="text-base leading-5 text-red-50/80">{pendingEnemy.description}</p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-base text-red-50/75">
                            <span>{t("adventure.page.stat.atk")} {pendingEnemy.attributes.strength}</span>
                            <span>{t("adventure.page.stat.def")} {pendingEnemy.attributes.endurance}</span>
                            <span>{t("adventure.page.stat.agi")} {pendingEnemy.attributes.agility}</span>
                          </div>
                        </>
                      ) : (
                        <p className="text-center text-base text-red-50/80">{pendingBattleEnemyId}</p>
                      ),
                      actions: isTransitioningToBattle ? (
                        <div className="flex-1 rounded-2xl border border-red-100/20 bg-black/12 px-4 py-3 text-center text-base font-medium text-red-50/90">
                          {t("adventure.page.battleEncounter.startBattle")}
                        </div>
                      ) : undefined,
                    })}
                  </div>
                )}
              </div>

              {isGMTab && (ended || !immersiveModeEnabled) && (
                <div className="shrink-0 px-3 pb-2 pt-1" inert={showQuickActions} aria-hidden={showQuickActions} style={showQuickActions ? { visibility: "hidden" } : undefined}>
                  <ChoiceButtons
                    choices={!ended ? visibleAdventureChoices : isLoading ? [] : [t("adventure.page.backToApartment")]}
                    getChoiceTestId={(choice, index) => (
                      ended ? "adventure-leave-story" : choice === t("adventure.page.battleEncounter.startBattle") || choice === "start_battle"
                        ? "adventure-start-battle"
                        : `adventure-choice-${index}`
                    )}
                    isLoading={!ended && (!canonicalSaveReady || gmTurnBlocked || isTransitioningToBattle || !gmConversation.ready)}
                    onChoice={ended ? handleLeaveStory : handleChoice}
                  />
                </div>
              )}
              <section
                id="adventure-quick-actions"
                aria-label={t("adventure.page.quickActions.title")}
                data-testid="adventure-quick-actions"
                className={`absolute inset-0 flex-col overflow-y-auto px-4 py-3 ${showQuickActions ? "flex" : "hidden"}`}
              >
                <div className="my-auto flex shrink-0 flex-col divide-y divide-white/10">
                  <button
                    data-testid="adventure-immersive-mode-toggle"
                    onClick={() => {
                      setShowQuickActions(false);
                      setImmersiveModeEnabled(!immersiveModeEnabled);
                      if (!immersiveModeEnabled) setActiveChatTab(GM_TAB_ID);
                    }}
                    className="flex min-h-14 shrink-0 cursor-pointer items-center gap-4 rounded-xl px-3 py-4 text-left text-base text-white/90 transition hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
                    type="button"
                  >
                    {immersiveModeEnabled ? <Shrink className="shrink-0 text-amber-200" size={22} /> : <Expand className="shrink-0 text-amber-200" size={22} />}
                    {t(immersiveModeEnabled ? 'adventure.page.quickActions.disableImmersiveMode' : 'adventure.page.quickActions.enableImmersiveMode')}
                  </button>
                  <button
                    data-testid="adventure-return"
                    disabled={!canonicalSaveReady || !gmConversation.ready || save?.adventure?.phase !== "active" || !!save.battleState || activeChatStreaming || gmTurnBlocked}
                    onClick={() => {
                      setShowQuickActions(false);
                      void handleReturnToTown();
                    }}
                    className="flex min-h-14 shrink-0 cursor-pointer items-center gap-4 rounded-xl px-3 py-4 text-left text-base text-white/90 transition hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                    type="button"
                  >
                    <ScrollText className="shrink-0 text-amber-200" size={22} />
                    {t("adventure.page.quickActions.returnToTown")}
                  </button>
                  {save?.companion && (
                    <button
                      data-testid="adventure-worlds"
                      onClick={() => {
                        setShowQuickActions(false);
                        setShowAdventureEntry(true);
                      }}
                      className="flex min-h-14 shrink-0 cursor-pointer items-center gap-4 rounded-xl px-3 py-4 text-left text-base text-white/90 transition hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
                      type="button"
                    >
                      <Globe className="shrink-0 text-amber-200" size={22} />
                      {t("adventureEntry.title")}
                    </button>
                  )}
                  {(['image', 'video'] as const).map((kind) => {
                    const Icon = media[kind].busy ? Loader2 : kind === 'image' ? ImageIcon : Film;
                    return (
                      <button
                        key={kind}
                        data-testid={kind === 'image' ? 'adventure-summary-button' : 'adventure-video-button'}
                        disabled={media[kind].disabled}
                        onClick={() => {
                          setShowQuickActions(false);
                          void media[kind].generate();
                        }}
                        className="flex min-h-14 shrink-0 cursor-pointer items-center gap-4 rounded-xl px-3 py-4 text-left text-base text-white/90 transition hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                        type="button"
                      >
                        <Icon className={`shrink-0 ${kind === 'image' ? 'text-amber-200' : 'text-sky-200'} ${media[kind].busy ? 'animate-spin' : ''}`} size={22} />
                        {t(kind === 'image' ? 'adventure.page.quickActions.image' : 'adventure.page.quickActions.video')}
                      </button>
                    );
                  })}
                  <button
                    onClick={() => {
                      setShowQuickActions(false);
                      updateAudio({ musicEnabled: !musicEnabled });
                    }}
                    className="flex min-h-14 shrink-0 cursor-pointer items-center gap-4 rounded-xl px-3 py-4 text-left text-base text-white/90 transition hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
                    type="button"
                  >
                    {musicEnabled ? <Volume2 className="shrink-0 text-amber-200" size={22} /> : <VolumeX className="shrink-0 text-amber-200" size={22} />}
                    {t(musicEnabled ? 'adventure.page.quickActions.mute' : 'adventure.page.quickActions.play')}
                  </button>
                  <button
                    aria-label={t("common.close")}
                    data-testid="adventure-quick-actions-close"
                    onClick={() => setShowQuickActions(false)}
                    className="flex min-h-14 shrink-0 cursor-pointer items-center justify-center rounded-xl px-3 py-4 text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:bg-white/10 focus-visible:outline-none"
                    type="button"
                  >
                    <X aria-hidden="true" size={22} />
                  </button>
                </div>
              </section>
            </div>
          </LiquidGlass>
        </div>
        )}

        {selectedMedia && (
          <ImmersiveReader
            key={`${selectedMedia.task_id}:${lastNarrativeMsg?.id ?? ''}`}
            narrative={lastNarrativeMsg?.text ?? ''}
            onExit={() => setSelectedMediaTaskId(null)}
          >
            {(isLoading || media.image.busy || media.video.busy) && (
              <div className="mt-2 flex items-center gap-2 px-4 py-1 text-base text-slate-400" style={{ maxWidth: '36rem' }}>
                {isLoading && <span>{t('common.waiting')} · {t('common.time.secondsShort', { count: elapsedSeconds })}</span>}
                {(['image', 'video'] as const).map((kind) => media[kind].busy && (
                  <span key={kind} data-testid="adventure-media-wait">
                    {t(media[kind].pending
                      ? media[kind].pending.status === 'running' ? 'adventure.media.stage.rendering' : 'adventure.media.stage.submitting'
                      : kind === 'video' ? 'adventure.media.stage.preparingVideo' : 'adventure.media.stage.preparingImage')}
                    {' · '}<MediaElapsedTime startedAt={media[kind].pending?.created_at ?? media[kind].startedAt} />
                  </span>
                ))}
              </div>
            )}
          </ImmersiveReader>
        )}

        {!isChatCollapsed && (
          <>
            {!immersiveModeEnabled && save?.companion && <AdventureCompanionBadge companion={save.companion} />}
            {!immersiveModeEnabled && (
              <TwoByTwoActionGrid
                compact
                items={chatTabs.map((tab) => ({
                  id: tab.id,
                  icon: tab.icon,
                  label: tab.name,
                }))}
                selectedId={activeChatTab}
                onItemClick={(id) => setActiveChatTab(id as PartyChatTabId)}
              />
            )}
            {immersiveModeEnabled && media.illustrationTask?.status === 'failed' && (
              <p role="alert" className="px-4 text-base text-red-300">{t('adventure.media.illustrationFailed')}</p>
            )}
            <div className="flex items-center gap-2">
              <button
                aria-label={t(immersiveModeEnabled ? "adventure.page.quickActions.disableImmersiveMode" : "adventure.page.quickActions.title")}
                aria-expanded={immersiveModeEnabled ? undefined : showQuickActions}
                aria-pressed={immersiveModeEnabled ? undefined : showQuickActions}
                aria-controls={immersiveModeEnabled ? undefined : "adventure-quick-actions"}
                className="shrink-0 cursor-pointer rounded-full transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-amber-200"
                data-testid="adventure-quick-actions-toggle"
                onClick={() => {
                  if (immersiveModeEnabled) {
                    setImmersiveModeEnabled(false);
                    setShowQuickActions(false);
                  } else {
                    setShowQuickActions((open) => !open);
                  }
                }}
                type="button"
              >
                <LiquidGlass
                  backgroundColor={showQuickActions ? "rgba(245, 158, 11, 0.36)" : undefined}
                  className={showQuickActions ? "shadow-[0_0_0_1px_rgba(253,230,138,0.6),0_0_24px_rgba(245,158,11,0.2)]" : ""}
                >
                  {immersiveModeEnabled ? (
                    <X aria-hidden="true" className="text-white/55" size={24} strokeWidth={2} />
                  ) : (
                    <LayoutGrid className={showQuickActions ? "text-amber-100" : "text-white/55"} size={24} strokeWidth={2} />
                  )}
                </LiquidGlass>
              </button>
              <div className="min-w-0 flex-1" data-testid="adventure-chat-input">
                <ChatInput
                  bare
                  bottomInset={false}
                  className="gap-2"
                  value={inputValue}
                  disabled={!canonicalSaveReady
                    || !activeChatAvailable
                    || activeChatStreaming
                    || (isGMTab && (
                      isTransitioningToBattle
                      || isEncounterBlocking
                      || !!activeAdventureFailureMessage
                    ))}
                  onChange={setInputValue}
                  onSend={() => void handleSend()}
                />
              </div>
            </div>
          </>
        )}
      </div>
      {canonicalSaveReady && save?.companion && !ended && !resolvedAdventureAreaId && (
        <AdventureDestination ended={companionAdventureEnded} save={save} />
      )}
      {showAdventureEntry && <AdventureEntry onClose={() => setShowAdventureEntry(false)} />}
    </div>
  );
}
