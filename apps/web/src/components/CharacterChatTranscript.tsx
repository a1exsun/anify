import { useEffect, useRef, type ReactNode } from "react";

import { ChatBubble, type ChatBubbleMessage } from "./chat/ChatBubble";

interface CharacterChatTranscriptProps {
  messages: ChatBubbleMessage[];
  typingMessage?: ChatBubbleMessage;
  loadingNotice?: ReactNode;
  className?: string;
  listClassName?: string;
}

export function CharacterChatTranscript({
  messages,
  typingMessage,
  loadingNotice,
  className,
  listClassName,
}: CharacterChatTranscriptProps) {
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, typingMessage]);

  return (
    <div className={className}>
      {loadingNotice}
      <div className={listClassName ?? "flex flex-col gap-3"}>
        {messages.map((message) => (
          <ChatBubble key={message.id} message={message} />
        ))}
        {typingMessage ? <ChatBubble message={typingMessage} /> : null}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
}
