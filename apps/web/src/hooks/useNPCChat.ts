import { useMemo } from 'react';

import type { WorldMetaCharacter } from '@/types/world-metadata';
import { useCharacterChatSession } from '@/hooks/useCharacterChatSession';

export interface NPCChatMessage {
  role: 'user' | 'npc' | 'system';
  content: string;
  timestamp: number;
  runId?: string;
  status?: 'streaming' | 'final';
}

interface UseNPCChatOptions {
  loadHistory?: boolean;
}

export function useNPCChat(character: WorldMetaCharacter, options?: UseNPCChatOptions) {
  const available = !!character.codexPluginId?.trim();
  const session = useCharacterChatSession({
    characterId: character.id,
    pluginId: character.codexPluginId,
    loadHistory: options?.loadHistory,
  });

  const messages = useMemo<NPCChatMessage[]>(
    () => session.messages.map((message) => ({
      role: message.sender === 'player' ? 'user' : message.sender === 'system' ? 'system' : 'npc',
      content: message.content,
      timestamp: message.timestamp,
      runId: message.runId,
      status: message.status,
    })),
    [session.messages],
  );

  return {
    available,
    messages,
    sendMessage: session.sendMessage,
    appendMessage: session.appendLocalMessage,
    streaming: session.streaming,
    historyLoading: session.historyLoading,
    clearMessages: session.clearMessages,
  };
}
