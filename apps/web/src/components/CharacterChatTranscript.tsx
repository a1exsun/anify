import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

import type { EarlierHistory } from "@/hooks/useCodexConversation";

import { ChatBubble, type ChatBubbleMessage } from "./chat/ChatBubble";
import { EarlierMessages, messageViewport } from "./EarlierMessages";

/** The last message ends a few pixels above the end of the panel, which has a padding. */
const END = 8;

interface CharacterChatTranscriptProps {
  messages: ChatBubbleMessage[];
  earlier: EarlierHistory;
  loadingNotice?: ReactNode;
}

export function CharacterChatTranscript({
  messages,
  earlier,
  loadingNotice,
}: CharacterChatTranscriptProps) {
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
      {loadingNotice}
      <div className="flex flex-col gap-3">
        <EarlierMessages earlier={earlier} onShift={onShift} />
        {messages.map((message) => (
          <ChatBubble key={message.id} message={message} />
        ))}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
}
