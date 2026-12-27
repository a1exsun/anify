import * as React from "react";
import { useLocation } from "@tanstack/react-router";

import type { EarlierHistory } from "@/hooks/useCodexConversation";
import { useCharacterChatSession, type CharacterChatMessage } from "@/hooks/useCharacterChatSession";
import { useCharacterStore } from "@/stores/characterStore";
import { useChatMode } from "./ChatModeContext";
import { useWorld } from "./WorldContext";
import { useCharacters } from "@/hooks/useCharacters";
import { useSave } from "@/hooks/useSave";

export interface GameCharacter {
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

interface GameDataContextType {
  /** Current chat session messages */
  messages: CharacterChatMessage[];
  earlier: EarlierHistory;
  chatStreaming: boolean;
  stopChat: (() => void) | undefined;
  chatReady: boolean;
  chatHistoryLoading: boolean;
  character: GameCharacter | null;
  sendMessage: (content: string, onAccepted: () => void) => Promise<void>;
  clearMessages: () => void;
}

const GameDataContext = React.createContext<GameDataContextType | null>(null);
export function GameDataProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { chatMode } = useChatMode();

  const { currentWorld, currentWorldId } = useWorld();
  const { characters: worldCharacters } = useCharacters();

  // Get active character for responses
  const { activeCharacterId, setActiveCharacter } = useCharacterStore();
  
  const { save, record } = useSave();

  // Track previous character to detect switches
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
    earlier,
    sendMessage: sendSessionMessage,
    clearMessages,
    streaming: chatStreaming,
    stop: stopChat,
    historyLoading: chatHistoryLoading,
  } = useCharacterChatSession({
    characterId: activeCharacterId ?? undefined,
    pluginId: activeCharacter?.codexPluginId,
    enabled: isHomeChatSessionEnabled,
    loadHistory: true,
  });
  const chatReady = isHomeChatSessionEnabled && Boolean(activeCharacter?.codexPluginId) && !chatHistoryLoading;

  const sendMessage = React.useCallback(
    async (content: string, onAccepted: () => void) => {
      const trimmedContent = content.trim();
      if (!trimmedContent) {
        return;
      }

      await sendSessionMessage(trimmedContent, { onAccepted });
    },
    [sendSessionMessage],
  );

  const value = React.useMemo(
    () => ({
      messages,
      earlier,
      chatStreaming,
      stopChat,
      chatReady,
      chatHistoryLoading,
      character,
      sendMessage,
      clearMessages,
    }),
    [messages, earlier, chatStreaming, stopChat, chatReady, chatHistoryLoading, character, sendMessage, clearMessages]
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
