import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

import type { EarlierHistory } from "@/hooks/useCodexConversation";

import { ChatBubble, type ChatBubbleMessage } from "./chat/ChatBubble";
import { EarlierMessages, messageViewport } from "./EarlierMessages";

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

  useEffect(() => {
    const viewport = messageViewport(messagesEndRef.current!);
    let last = viewport.scrollTop;
    const onScroll = () => {
      // The page itself only scrolls down.
      if (viewport.scrollTop < last) followRef.current = false;
      if (viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 2) followRef.current = true;
      last = viewport.scrollTop;
    };
    viewport.addEventListener("scroll", onScroll, { passive: true });
    return () => viewport.removeEventListener("scroll", onScroll);
  }, []);

  useLayoutEffect(() => {
    const first = messages[0]?.id;
    const input = [...messages].reverse().find((message) => message.sender === "player")?.id;
    const shown = shownRef.current;
    shownRef.current = { first, input };
    if (!first || input !== shown.input) followRef.current = true;
    if (!followRef.current) return;
    // Another conversation starts at its end; only new messages of the same one scroll into view.
    messagesEndRef.current?.scrollIntoView({ behavior: first === shown.first ? "smooth" : "auto", block: "end" });
  }, [messages]);

  return (
    <div>
      {loadingNotice}
      <div className="flex flex-col gap-3">
        <EarlierMessages earlier={earlier} />
        {messages.map((message) => (
          <ChatBubble key={message.id} message={message} />
        ))}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
}
