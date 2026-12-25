import { useEffect, useRef, type ReactNode } from "react";

import { ChatBubble, type ChatBubbleMessage } from "./chat/ChatBubble";

interface CharacterChatTranscriptProps {
  messages: ChatBubbleMessage[];
  loadingNotice?: ReactNode;
}

export function CharacterChatTranscript({
  messages,
  loadingNotice,
}: CharacterChatTranscriptProps) {
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  return (
    <div>
      {loadingNotice}
      <div className="flex flex-col gap-3">
        {messages.map((message) => (
          <ChatBubble key={message.id} message={message} />
        ))}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
}
