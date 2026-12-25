import * as React from "react";
import { useLocation } from "@tanstack/react-router";
import { useAppI18n } from "@/i18n/useAppI18n";

import { useCharacterChatSession, type CharacterChatMessage } from "@/hooks/useCharacterChatSession";
import { useCharacterStore } from "@/stores/characterStore";
import { useChatMode } from "./ChatModeContext";
import { useWorld } from "./WorldContext";
import { useCharacters } from "@/hooks/useCharacters";
import { useSave } from "@/hooks/useSave";

export interface GameCharacter {
  id: string;
  name: string;
  level: number;
  experience: number;
  maxExperience: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  sp: number;
  maxSp: number;
  stats: {
    atk: number;
    def: number;
    spd: number;
    crit: string;
    eva: string;
    res: string;
  };
}

export interface Message extends CharacterChatMessage {}

export interface GameDataContextType {
  /** Current chat session messages */
  messages: Message[];
  chatStreaming: boolean;
  chatReady: boolean;
  chatHistoryLoading: boolean;
  character: GameCharacter | null;
  sendMessage: (content: string) => Promise<void>;
  sendVoiceMessage: (input: Blob | string) => Promise<void>;
  addMessage: (message: Omit<Message, "id" | "timestamp">) => void;
  clearMessages: () => void;
}

const GameDataContext = React.createContext<GameDataContextType | null>(null);
export function GameDataProvider({ children }: { children: React.ReactNode }) {
  const { t } = useAppI18n();
  const location = useLocation();
  const { chatMode } = useChatMode();

  const { currentWorld, currentWorldId } = useWorld();
  const { characters: worldCharacters } = useCharacters();

  // Get active character for responses
  const { activeCharacterId, setActiveCharacter } = useCharacterStore();
  
  const { save, record } = useSave();

  // Track previous character to detect switches
  const prevCharacterIdRef = React.useRef<string | null>(null);
  const previousSessionMessageCountRef = React.useRef(0);
  const isHomeChatSessionEnabled = location.pathname === "/" && chatMode !== "off";
  const chatCharacters = React.useMemo(
    () => worldCharacters.filter((character) => !!character.codexPluginId),
    [worldCharacters],
  );
  const activeCharacter = chatCharacters.find((character) => character.id === activeCharacterId);

  React.useEffect(() => {
    // Only the home world offers home characters; visiting another world must not replace the choice.
    if (chatCharacters.length === 0 || currentWorldId !== "anthromyth") {
      return;
    }

    const hasActiveCharacter = activeCharacterId
      ? chatCharacters.some((character) => character.id === activeCharacterId)
      : false;

    if (!hasActiveCharacter) {
      const configuredDefaultId = currentWorld?.world.defaultCharacter;
      const fallbackCharacterId = chatCharacters.some((character) => character.id === configuredDefaultId)
        ? configuredDefaultId
        : chatCharacters[0]?.id;
      if (fallbackCharacterId) {
        setActiveCharacter(fallbackCharacterId);
      }
    }
  }, [activeCharacterId, chatCharacters, currentWorld?.world.defaultCharacter, currentWorldId, setActiveCharacter]);

  const character = React.useMemo<GameCharacter | null>(() => {
    const playerStats = save?.player;
    const computedStats = save?.characterStats;
    const characterName = record?.profile.name.trim();
    if (!playerStats || !computedStats || !characterName) {
      return null;
    }

    return {
      id: "player",
      name: characterName,
      level: playerStats.level,
      experience: playerStats.exp,
      maxExperience: computedStats.nextLevelExperience,
      hp: playerStats.hp,
      maxHp: computedStats.effectiveMaxHp,
      mp: playerStats.mp,
      maxMp: computedStats.effectiveMaxMp,
      sp: playerStats.sp,
      maxSp: playerStats.maxSp,
      stats: {
        atk: computedStats.attack,
        def: computedStats.defense,
        spd: computedStats.speed,
        crit: `${Math.round(computedStats.criticalChance * 100)}%`,
        eva: `${Math.round(computedStats.evasionChance * 100)}%`,
        res: `${Math.round(computedStats.resistance * 100)}%`,
      },
    };
  }, [record?.profile.name, save?.characterStats, save?.player]);

  const {
    messages,
    appendLocalMessage,
    sendMessage: sendSessionMessage,
    clearMessages: clearSessionMessages,
    streaming: chatStreaming,
    historyLoading: chatHistoryLoading,
  } = useCharacterChatSession({
    characterId: activeCharacterId ?? undefined,
    pluginId: activeCharacter?.codexPluginId,
    enabled: isHomeChatSessionEnabled,
    loadHistory: true,
  });
  const chatReady = isHomeChatSessionEnabled && Boolean(activeCharacter?.codexPluginId) && !chatHistoryLoading;

  React.useEffect(() => {
    previousSessionMessageCountRef.current = messages.length;
  }, [messages.length]);

  const addMessage = React.useCallback(
    (message: Omit<Message, "id" | "timestamp">) => {
      appendLocalMessage({
        ...message,
        characterId: message.characterId ?? activeCharacterId ?? undefined,
      });
    },
    [activeCharacterId, appendLocalMessage],
  );

  // Insert system message when character switches (only if there were visible messages)
  React.useEffect(() => {
    const prevId = prevCharacterIdRef.current;

    if (
      prevId !== null &&
      prevId !== activeCharacterId &&
      previousSessionMessageCountRef.current > 0
    ) {
      addMessage({
        sender: "system",
        content: t("chatSystem.conversationSwitched"),
        systemType: "character-switch",
        characterId: activeCharacterId ?? undefined,
      });
    }

    prevCharacterIdRef.current = activeCharacterId;
  }, [activeCharacterId, addMessage, t]);

  const sendMessage = React.useCallback(
    async (content: string) => {
      const trimmedContent = content.trim();
      if (!trimmedContent) {
        return;
      }

      await sendSessionMessage(trimmedContent);
    },
    [sendSessionMessage],
  );

  const sendVoiceMessage = React.useCallback(
    async (input: Blob | string) => {
      try {
        let content: string;
        let audioUrl: string | undefined;

        if (input instanceof Blob) {
          // Recorded voice message.
          audioUrl = URL.createObjectURL(input);
          content = t("chatSystem.voiceMessageSummary", { sizeKb: Math.round(input.size / 1024) });
        } else {
          // Voice-call transcript.
          content = input;
        }

        await sendSessionMessage(content, {
          echoOverrides: {
            isVoice: true,
            audioUrl,
          },
        });
      } catch (err) {
        console.error('[GameDataContext] Failed to send voice message:', err);
        addMessage({
          sender: "system",
          content: t("chatSystem.voiceSendFailed", { message: err instanceof Error ? err.message : String(err) }),
          systemType: "error",
        });
      }
    },
    [addMessage, sendSessionMessage],
  );

  const clearMessages = React.useCallback(() => {
    clearSessionMessages();
  }, [clearSessionMessages]);

  const value = React.useMemo(
    () => ({
      messages,
      chatStreaming,
      chatReady,
      chatHistoryLoading,
      character,
      sendMessage,
      sendVoiceMessage,
      addMessage,
      clearMessages,
    }),
    [messages, chatStreaming, chatReady, chatHistoryLoading, character, sendMessage, sendVoiceMessage, addMessage, clearMessages]
  );

  return (
    <GameDataContext.Provider value={value}>
      {children}
    </GameDataContext.Provider>
  );
}

export function useGameData() {
  const context = React.useContext(GameDataContext);
  if (!context) {
    throw new Error("useGameData must be used within a GameDataProvider");
  }
  return context;
}
