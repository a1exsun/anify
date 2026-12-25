import { useCallback, useMemo } from "react";

import { mutateSave } from "@/hooks/useSave";
import { useCodexConversation } from "@/hooks/useCodexConversation";
import { reportGlobalRequestError } from "@/lib/reportGlobalRequestError";
import i18n from "@/i18n";

export interface CharacterChatMessage {
  id: string;
  sender: string;
  content: string;
  timestamp: number;
  isVoice?: boolean;
  audioUrl?: string;
  transcription?: string;
  characterId?: string;
  systemType?: "character-switch" | "error";
  runId?: string;
  status?: "streaming" | "final";
}

interface UseCharacterChatSessionOptions {
  characterId?: string;
  pluginId?: string;
  enabled?: boolean;
  loadHistory?: boolean;
}

interface SendCharacterChatOptions {
  echoContent?: string;
  echoOverrides?: Partial<Omit<CharacterChatMessage, "id" | "timestamp" | "content">>;
  skipLocalEcho?: boolean;
  onAccepted?: () => void;
  onAttached?: (unsentInput: string) => void;
}

export function useCharacterChatSession(options: UseCharacterChatSessionOptions) {
  const pluginId = options.pluginId?.trim() ?? "";
  const characterId = options.characterId?.trim() ?? "";
  const sessionEnabled = (options.enabled ?? true) && !!pluginId;
  const threadId = pluginId ? `character:${pluginId}` : null;

  const conversation = useCodexConversation({
    plugins: pluginId ? [pluginId] : [],
    historyThreadId: threadId,
    enabled: sessionEnabled,
    loadHistory: options.loadHistory,
    onRunCompleted: () => mutateSave(undefined, true).then(() => undefined),
  });

  const messages = useMemo<CharacterChatMessage[]>(() => conversation.messages.map((message) => ({
    id: message.id,
    sender: message.role === "user" ? "player" : message.role === "assistant" ? characterId : "system",
    content: message.content,
    timestamp: message.timestamp,
    characterId: message.role === "assistant" ? characterId : undefined,
    systemType: message.status === "error" ? "error" : undefined,
    runId: message.runId,
    status: message.status === "streaming" ? "streaming" : "final",
  })), [characterId, conversation.messages]);

  const appendLocalMessage = useCallback((message: Omit<CharacterChatMessage, "id" | "timestamp">) => {
    conversation.appendMessage({
      role: message.sender === "player" ? "user" : message.sender === "system" ? "system" : "assistant",
      content: message.content,
      runId: message.runId,
      status: message.status === "streaming" ? "streaming" : message.systemType === "error" ? "error" : "final",
    });
  }, [conversation.appendMessage]);

  const sendMessage = useCallback(async (text: string, sendOptions?: SendCharacterChatOptions) => {
    if (!sessionEnabled) return;
    try {
      await conversation.sendMessage(text, {
        onAccepted: sendOptions?.onAccepted,
        onAttached: (unsentInput) => {
          sendOptions?.onAttached?.(unsentInput);
          reportGlobalRequestError(new Error(i18n.t("chatSystem.activeRunAttached")), {
            endpoint: "/api/codex/v1/runs",
            status: 409,
          });
        },
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      reportGlobalRequestError(error, { endpoint: "/api/codex/v1/runs" });
      appendLocalMessage({
        sender: "system",
        content: error instanceof Error ? error.message : String(error),
        systemType: "error",
        status: "final",
      });
    }
  }, [appendLocalMessage, conversation.sendMessage, sessionEnabled]);

  const refreshHistory = useCallback(async () => {
    await conversation.refreshHistory();
  }, [conversation.refreshHistory]);

  return {
    messages,
    appendLocalMessage,
    sendMessage,
    refreshHistory,
    clearMessages: conversation.clearMessages,
    streaming: conversation.streaming,
    // Loading starts one render late and pauses between two reads; recovering covers both gaps.
    historyLoading: conversation.historyLoading || conversation.recovering,
  };
}
