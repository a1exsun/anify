import { useCallback, useMemo } from "react";

import { mutateSave } from "@/hooks/useSave";
import { useCodexConversation } from "@/hooks/useCodexConversation";
import { CodexShellError } from "@/lib/codex-shell/client";
import { characterThread } from "@/lib/contacts";
import { reportGlobalRequestError } from "@/lib/reportGlobalRequestError";
import i18n from "@/i18n";
import type { CoreSaveData } from "@/types/engine";

export interface CharacterChatMessage {
  id: string;
  sender: string;
  content: string;
  systemType?: "error";
  runId?: string;
  status?: "streaming" | "final";
}

interface UseCharacterChatSessionOptions {
  /** The ID of the character in the world, which its messages name as their sender. */
  senderId?: string;
  /** The ID of the character in the chat service. */
  characterId?: string;
  /** The save of the adventure in which they talk. */
  save?: CoreSaveData | null;
  enabled?: boolean;
  loadHistory?: boolean;
  /** Asked when Shell refuses a message with 404, because it does not know the character. True: the player knows why already. */
  onNotFound?: () => Promise<boolean>;
}

interface SendCharacterChatOptions {
  onAccepted?: () => void;
  onAttached?: (unsentInput: string) => void;
}

export function useCharacterChatSession(options: UseCharacterChatSessionOptions) {
  const senderId = options.senderId?.trim() ?? "";
  const characterId = options.characterId?.trim() ?? "";
  const sessionEnabled = (options.enabled ?? true) && !!characterId;
  const onNotFound = options.onNotFound;
  const threadId = characterId ? characterThread([characterId], options.save) : null;
  const thread = useMemo(() => threadId ? { id: threadId } : undefined, [threadId]);

  const conversation = useCodexConversation({
    characters: characterId ? [characterId] : [],
    thread,
    historyThreadId: threadId,
    enabled: sessionEnabled,
    loadHistory: options.loadHistory,
    onRunCompleted: () => mutateSave(undefined, true).then(() => undefined),
  });

  const messages = useMemo<CharacterChatMessage[]>(() => conversation.messages.map((message) => ({
    id: message.id,
    sender: message.role === "user" ? "player" : message.role === "assistant" ? senderId : "system",
    content: message.content,
    systemType: message.status === "error" ? "error" : undefined,
    runId: message.runId,
    status: message.status === "streaming" ? "streaming" : "final",
  })), [senderId, conversation.messages]);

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
      if (error instanceof CodexShellError && error.status === 404 && await onNotFound?.()) return;
      reportGlobalRequestError(error, { endpoint: "/api/codex/v1/runs" });
      conversation.appendMessage({
        role: "system",
        content: error instanceof Error ? error.message : String(error),
        status: "error",
      });
    }
  }, [conversation.appendMessage, conversation.sendMessage, onNotFound, sessionEnabled]);

  return {
    messages,
    earlier: conversation.earlier,
    sendMessage,
    clearMessages: conversation.clearMessages,
    streaming: conversation.streaming,
    stop: conversation.stop,
    // Loading starts one render late and pauses between two reads; recovering covers both gaps.
    historyLoading: conversation.historyLoading || conversation.recovering,
  };
}
