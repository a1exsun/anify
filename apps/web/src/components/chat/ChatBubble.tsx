import { Fragment } from "react";
import { motion } from "motion/react";
import { useAppI18n } from "@/i18n/useAppI18n";
import { useAllCharacters } from "@/hooks/useAllCharacters";
import { usePlayerAvatar } from "@/hooks/usePlayerAvatar";
import { parseChatContent, type ChatSegment } from "@/lib/parseChatSegments";
import { InlineMarkdownText } from "@/components/ui/InlineMarkdownText";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";

export interface ChatBubbleMessage {
  id: string;
  sender: string;
  content: string;
  timestamp?: number;
  isVoice?: boolean;
  audioUrl?: string;
  transcription?: string;
  characterId?: string;
  systemType?: "character-switch" | "error";
  runId?: string;
  status?: "streaming" | "final";
  speakerName?: string;
}

/** The three dots of a character that is about to answer. */
export function TypingIndicator() {
  const { t } = useAppI18n();
  return (
    <div className="flex items-center justify-center gap-1.5 py-1 text-slate-500" aria-label={t("chat.bubble.typingAria")}>
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className="h-2 w-2 animate-bounce rounded-full bg-slate-400/90"
          style={{ animationDelay: `${index * 0.14}s`, animationDuration: "0.9s" }}
        />
      ))}
    </div>
  );
}

interface ChatBubbleProps {
  message: ChatBubbleMessage;
}

export function ChatBubble({ message }: ChatBubbleProps) {
  const { t } = useAppI18n();
  const { getCharacter } = useAllCharacters();
  const playerAvatarUrl = usePlayerAvatar();
  const playerVoiceIndicatorColor = "var(--color-chat-player-voice-indicator)";
  const bubbleBaseClass = "inline-block max-w-2xl rounded-2xl px-4 py-3";
  const playerBubbleClass = `${bubbleBaseClass} rounded-br-md bg-emerald-500 text-white`;
  const otherBubbleClass = `${bubbleBaseClass} rounded-bl-md bg-white text-slate-900`;
  const systemBubbleClass = "rounded-2xl border border-sky-300/18 bg-sky-400/10 px-4 py-3 text-sky-50";
  const errorBubbleClass = "bg-red-500/10 border border-red-500/20 rounded-2xl p-4 text-red-300/90";

  const senderCharacter = getCharacter(message.sender);
  const senderDisplayName = message.speakerName ?? senderCharacter?.name ?? message.sender;
  const switchToCharacter = message.characterId ? getCharacter(message.characterId) : null;
  const isCharacterSwitch = message.systemType === "character-switch";
  const isPlayer = message.sender === "player";
  const isSystemMessage = message.sender === "system";
  const isErrorMessage = message.sender === "system" && message.systemType === "error";
  const showVoice = message.isVoice;
  const npcAvatarUrl = senderCharacter?.portrait ?? null;
  const npcAvatarInitial = senderDisplayName.trim().charAt(0).toUpperCase() || "?";
  const isTypingPlaceholder = !isPlayer && !isSystemMessage && message.status === "streaming" && !message.content.trim();
  const segments = isPlayer || isSystemMessage ? [] : parseChatContent(message.content);

  const renderNarrativeSegment = (segment: ChatSegment, key: string) => (
    <motion.div
      key={key}
      className="flex justify-center"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
    >
      <div className="flex w-full justify-center md:w-1/2">
        <p className="max-w-[32rem] whitespace-pre-wrap text-center text-base leading-7 text-white/92" style={{ textAlignLast: 'left' }}>
          <InlineMarkdownText text={segment.text} />
        </p>
      </div>
    </motion.div>
  );

  const renderDialogueSegment = (segment: ChatSegment, key: string) => (
    <motion.div
      key={key}
      className="flex justify-start"
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
    >
      <div className="flex w-full items-end gap-3">
        <div className="w-14 shrink-0">
          <div className="relative h-12 w-12 overflow-hidden rounded-full border border-white/20 bg-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.28)]">
            {npcAvatarUrl ? (
              <img
                alt={senderDisplayName}
                className="absolute inset-0 h-full w-full object-cover object-top scale-[3.5]"
                src={npcAvatarUrl}
                style={{ transformOrigin: "center top" }}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-base font-semibold text-white/70">
                {npcAvatarInitial}
              </div>
            )}
          </div>
          {message.speakerName && (
            <p className="mt-1 text-center text-base leading-4 text-white/75">{senderDisplayName}</p>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className={otherBubbleClass}>
            <p className="whitespace-pre-wrap text-base leading-6 text-slate-900">
              <InlineMarkdownText text={segment.text} />
            </p>
          </div>
        </div>
      </div>
    </motion.div>
  );

  const renderTypingBubble = () => (
    <motion.div
      className="flex justify-start"
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
    >
      <div className="flex w-full items-end gap-3">
        <div className="w-14 shrink-0">
          <div className="relative h-12 w-12 overflow-hidden rounded-full border border-white/20 bg-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.28)]">
            {npcAvatarUrl ? (
              <img
                alt={senderDisplayName}
                className="absolute inset-0 h-full w-full object-cover object-top scale-[3.5]"
                src={npcAvatarUrl}
                style={{ transformOrigin: "center top" }}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-base font-semibold text-white/70">
                {npcAvatarInitial}
              </div>
            )}
          </div>
          {message.speakerName && (
            <p className="mt-1 text-center text-base leading-4 text-white/75">{senderDisplayName}</p>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className={otherBubbleClass}>
            <TypingIndicator />
          </div>
        </div>
      </div>
    </motion.div>
  );

  if (isCharacterSwitch) {
    return (
      <motion.div
        className="flex justify-center my-2"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
      >
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 sm:gap-2.5 sm:px-4 sm:py-1.5">
          <div className="h-px w-4 shrink-0 bg-white/20 sm:w-6" />
          <span className="text-base text-white/50">
            {t("chat.bubble.switchedTo", {
              name: switchToCharacter?.name ?? t("chat.bubble.unknownCharacter"),
            })}
          </span>
          <div className="h-px w-4 shrink-0 bg-white/20 sm:w-6" />
        </div>
      </motion.div>
    );
  }

  if (isErrorMessage) {
    return (
      <motion.div
        className="flex justify-center"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
      >
        <div className={errorBubbleClass}>
          <p className="whitespace-pre-wrap">
            <InlineMarkdownText text={message.content} />
          </p>
        </div>
      </motion.div>
    );
  }

  if (isSystemMessage) {
    return (
      <motion.div
        className="flex justify-center"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
      >
        <div className={systemBubbleClass}>
          <p className="whitespace-pre-wrap text-center text-base leading-6 text-sky-50">
            <InlineMarkdownText text={message.content} />
          </p>
        </div>
      </motion.div>
    );
  }

  if (isPlayer) {
    return (
      <motion.div
        className="flex justify-end"
        initial={{ opacity: 0, y: 20, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
      >
        <div className="flex w-full items-end justify-end gap-3">
          <div className="min-w-0">
            <div className={playerBubbleClass}>
              <p className="whitespace-pre-wrap text-base leading-relaxed text-white">
                <InlineMarkdownText text={message.content} />
              </p>
              {showVoice && (
                <div className="mt-2 flex items-center gap-1 text-base text-white/70">
                  <span
                    className="inline-block h-1.5 w-1.5 animate-pulse rounded-full"
                    style={{ backgroundColor: playerVoiceIndicatorColor }}
                  />
                  {t("chat.bubble.voice")}
                </div>
              )}
            </div>
          </div>
          <div className="w-14 shrink-0">
            <PlayerAvatar src={playerAvatarUrl} />
          </div>
        </div>
      </motion.div>
    );
  }

  if (isTypingPlaceholder) {
    return renderTypingBubble();
  }

  return (
    <Fragment>
      {segments.map((segment, index) =>
        segment.type === "narrative"
          ? renderNarrativeSegment(segment, `${message.id}-narrative-${index}`)
          : renderDialogueSegment(segment, `${message.id}-dialogue-${index}`)
      )}
    </Fragment>
  );
}
