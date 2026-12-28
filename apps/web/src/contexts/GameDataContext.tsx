import * as React from "react";
import { useLocation } from "@tanstack/react-router";

import type { EarlierHistory } from "@/hooks/useCodexConversation";
import { useCharacterChatSession, type CharacterChatMessage } from "@/hooks/useCharacterChatSession";
import { useChatMode } from "./ChatModeContext";
import { useActiveContact } from "@/hooks/useContacts";
import { useSave } from "@/hooks/useSave";
import type { Contact } from "@/lib/contacts";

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
  /** The one on the home page. */
  contact: Contact | undefined;
  /** Whether nobody can talk to the chosen draft any more. */
  draftGone: boolean;
  /** Whether a new version of the draft has just begun a new conversation. */
  draftRenewed: boolean;
  /** Only while the chosen one could not be read. */
  readContactAgain: (() => void) | undefined;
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

  const { save, record } = useSave();
  const isHome = location.pathname === "/";
  const isHomeChatSessionEnabled = isHome && chatMode !== "off";
  const { contact, asking, gone: draftGone, renewed: draftRenewed, renew, readAgain: readContactAgain } = useActiveContact(isHome, isHomeChatSessionEnabled);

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
    historyLoading,
  } = useCharacterChatSession({
    // The ID of a character may be a word that the bubbles know, such as player or system.
    senderId: contact && `contact:${contact.key}`,
    characterId: contact?.characterId,
    enabled: isHomeChatSessionEnabled,
    loadHistory: true,
    onNotFound: renew,
  });
  const chatReady = isHomeChatSessionEnabled && Boolean(contact?.characterId) && !contact?.offline && !historyLoading;
  const chatHistoryLoading = historyLoading || (isHomeChatSessionEnabled && asking);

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
      contact,
      draftGone,
      draftRenewed,
      readContactAgain,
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
    [contact, draftGone, draftRenewed, readContactAgain, messages, earlier, chatStreaming, stopChat, chatReady, chatHistoryLoading, character, sendMessage, clearMessages]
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
