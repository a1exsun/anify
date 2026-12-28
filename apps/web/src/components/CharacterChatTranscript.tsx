import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

import type { EarlierHistory } from "@/hooks/useCodexConversation";
import { useAppI18n } from "@/i18n/useAppI18n";
import type { Contact } from "@/lib/contacts";

import { ChatBubble, type ChatBubbleMessage } from "./chat/ChatBubble";
import { EarlierMessages, messageViewport } from "./EarlierMessages";

/** The last message ends a few pixels above the end of the panel, which has a padding. */
const END = 8;

interface CharacterChatTranscriptProps {
  messages: ChatBubbleMessage[];
  earlier: EarlierHistory;
  loading: boolean;
  /** Whether the player can write here. */
  ready: boolean;
  /** Who answers here. Their greeting begins the conversation. */
  contact?: Contact;
}

export function CharacterChatTranscript({
  messages,
  earlier,
  loading,
  ready,
  contact,
}: CharacterChatTranscriptProps) {
  const { t } = useAppI18n();
  const greeting = earlier.cursor === null && (ready || messages.length > 0) ? contact?.greeting : undefined;
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  // False from the moment the player scrolls up until they are back at the end or say something.
  const followRef = useRef(true);
  const shownRef = useRef<{ first?: string; input?: string }>({});
  const lastTopRef = useRef(0);

  /** The browser reports a scroll only with the next frame, and new messages may come before it. */
  const readScroll = useCallback(() => {
    const viewport = messageViewport(messagesEndRef.current!);
    // The page itself only scrolls down.
    if (viewport.scrollTop < lastTopRef.current) followRef.current = false;
    if (viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < END) followRef.current = true;
    lastTopRef.current = viewport.scrollTop;
  }, []);
  const onShift = useCallback((distance: number) => { lastTopRef.current += distance; }, []);

  useEffect(() => {
    const viewport = messageViewport(messagesEndRef.current!);
    viewport.addEventListener("scroll", readScroll, { passive: true });
    return () => viewport.removeEventListener("scroll", readScroll);
  }, [readScroll]);

  useLayoutEffect(() => {
    const first = messages[0]?.id;
    const input = [...messages].reverse().find((message) => message.sender === "player")?.id;
    const shown = shownRef.current;
    shownRef.current = { first, input };
    readScroll();
    if (!first || input !== shown.input) followRef.current = true;
    if (!followRef.current) return;
    // Another conversation starts at its end; only new messages of the same one scroll into view.
    messagesEndRef.current?.scrollIntoView({ behavior: first === shown.first ? "smooth" : "auto", block: "end" });
    lastTopRef.current = messageViewport(messagesEndRef.current!).scrollTop;
  }, [messages, readScroll]);

  return (
    <div>
      {messages.length === 0 && (loading ? (
        <div className="flex justify-center p-4">
          <div className="flex items-center gap-2 text-base text-white/40 italic">
            <div className="w-1.5 h-1.5 rounded-full bg-amber-400/50 animate-pulse" />
            {t("home.syncingConversation")}
          </div>
        </div>
      ) : ready && !greeting && <p className="p-4 text-center text-base italic text-white/60">{t("chat.empty")}</p>)}
      <div className="flex flex-col gap-3">
        {greeting && <ChatBubble contact={contact} message={{ id: "greeting", sender: `contact:${contact!.key}`, content: greeting }} />}
        <EarlierMessages earlier={earlier} onShift={onShift} />
        {messages.map((message) => (
          <ChatBubble key={message.id} contact={contact} message={message} />
        ))}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
}
