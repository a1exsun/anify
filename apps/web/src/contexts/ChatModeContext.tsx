import * as React from "react";

export type ChatMode = "off" | "text" | "voice";

const CHAT_MODE_STORAGE_KEY = "anify-home-chat-mode";

interface ChatModeContextType {
  chatMode: ChatMode;
  setChatMode: (mode: ChatMode) => void;
  isChatMode: boolean;
}

const ChatModeContext = React.createContext<ChatModeContextType | null>(null);

function readPersistedChatMode(): ChatMode {
  if (typeof window === "undefined") {
    return "off";
  }

  try {
    const stored = window.localStorage.getItem(CHAT_MODE_STORAGE_KEY);
    return stored === "text" || stored === "voice" || stored === "off" ? stored : "off";
  } catch {
    console.warn("[ChatModeContext] readPersistedChatMode failed, falling back to off");
    return "off";
  }
}

function persistChatMode(mode: ChatMode) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(CHAT_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write failures and keep the in-memory mode active.
    console.warn("[ChatModeContext] persistChatMode failed", { mode });
  }
}

export function ChatModeProvider({ children }: { children: React.ReactNode }) {
  const [chatMode, setChatModeState] = React.useState<ChatMode>(readPersistedChatMode);

  const setChatMode = React.useCallback((mode: ChatMode) => {
    setChatModeState(mode);
  }, []);

  React.useEffect(() => {
    persistChatMode(chatMode);
  }, [chatMode]);

  const isChatMode = chatMode !== "off";

  return (
    <ChatModeContext.Provider value={{ chatMode, setChatMode, isChatMode }}>
      {children}
    </ChatModeContext.Provider>
  );
}

export function useChatMode() {
  const context = React.useContext(ChatModeContext);

  if (!context) {
    throw new Error("useChatMode must be used within a ChatModeProvider");
  }

  return context;
}
