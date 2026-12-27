import { AudioLines, Mic, MicOff, Phone, Send, Square } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { useAppI18n } from "@/i18n/useAppI18n";
import { cn } from "@/lib/utils";
import { GameOverlayPanel } from "./GameOverlayPanel";
import { LiquidGlass } from "./ui/liquid-glass";

interface ChatInputProps {
  mode?: "text" | "voice";
  /** Controlled value (adventure/battle/galgame). When provided, uses controlled mode. */
  value?: string;
  onChange?: (value: string) => void;
  onSend?: () => void;
  /** Uncontrolled callback (home page). ChatInput manages its own state and keeps the text until `onAccepted`. */
  onSendMessage?: (message: string, onAccepted: () => void) => void;
  /** Ends the reply that is being written. While it is given, its button takes the place of the one that sends. */
  onStop?: () => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  /** Render without the animated bottom-bar wrapper */
  bare?: boolean;
  bottomInset?: boolean;
}

export function ChatInput({
  mode = "text",
  value: controlledValue,
  onChange: controlledOnChange,
  onSend,
  onSendMessage,
  onStop,
  disabled = false,
  placeholder,
  className = "",
  bare = false,
  bottomInset = true,
}: ChatInputProps) {
  const { t } = useAppI18n();
  const [internalValue, setInternalValue] = useState("");

  const isControlled = controlledValue !== undefined;
  const inputValue = isControlled ? controlledValue : internalValue;
  const setInputValue = isControlled ? controlledOnChange! : setInternalValue;

  const canSend = !onStop && !disabled && inputValue.trim().length > 0;

  const active = canSend || !!onStop;

  const handleSend = () => {
    if (!canSend) return;
    if (isControlled) {
      onSend?.();
    } else {
      onSendMessage?.(inputValue.trim(), () => setInternalValue(""));
    }
  };

  // Voice mode state
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [showVoiceDevNotice, setShowVoiceDevNotice] = useState(false);

  const textInput = (
    <div className={cn("flex w-full items-center gap-3", className)}>
      <LiquidGlass className="flex-1" fullWidth padding="12px 16px">
        <input
          autoComplete="off"
          className="w-full bg-transparent border-none outline-none text-white text-base placeholder:text-white/40"
          disabled={disabled}
          id="anify-chat-message"
          name="message"
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            // 229 is the code of a key that the input method takes, such as the Enter that ends the spelling of a Chinese word.
            if (e.key === "Enter" && !e.shiftKey && e.keyCode !== 229) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={placeholder ?? t("chat.placeholder")}
          type="text"
          value={inputValue}
        />
      </LiquidGlass>

      <button
        aria-label={t(onStop ? "adventure.input.stopAria" : "adventure.input.sendAria")}
        className={`transition-transform duration-200 ${
          active ? "cursor-pointer hover:scale-[1.03] active:scale-[0.98]" : "cursor-default"
        }`}
        disabled={!active}
        onClick={onStop ?? handleSend}
        type="button"
      >
        <LiquidGlass
          backgroundColor={active ? "rgba(125, 211, 252, 0.24)" : undefined}
          className={active ? "shadow-[0_0_0_1px_rgba(186,230,253,0.18),0_16px_36px_rgba(14,165,233,0.22)]" : ""}
        >
          {onStop ? <Square size={24} strokeWidth={2} fill="currentColor" className="text-sky-100" /> : <Send
            size={24}
            strokeWidth={2}
            className={canSend ? "text-sky-100" : "text-white/55"}
          />}
        </LiquidGlass>
      </button>
    </div>
  );

  const voiceInput = (
    <div className={cn("flex w-full items-center gap-3", className)}>
      <button aria-label={t("home.menu.voiceCall")} className="flex-1" onClick={() => setShowVoiceDevNotice(true)} type="button">
        <LiquidGlass fullWidth padding="12px 16px">
          <AudioLines size={24} strokeWidth={2} />
        </LiquidGlass>
      </button>

      <button aria-label={t(isMicMuted ? "chat.unmuteMic" : "chat.muteMic")} onClick={() => setIsMicMuted(!isMicMuted)} type="button">
        <LiquidGlass backgroundColor={isMicMuted ? "rgba(239, 68, 68, 0.3)" : undefined}>
          {isMicMuted ? (
            <MicOff size={24} strokeWidth={2} className="text-red-400" />
          ) : (
            <Mic size={24} strokeWidth={2} />
          )}
        </LiquidGlass>
      </button>
    </div>
  );

  const content = mode === "text" ? textInput : voiceInput;
  const contentWithBottomInset = bottomInset ? (
    <div className="w-full mobile-keyboard-padding">{content}</div>
  ) : content;

  if (bare) {
    return (
      <>
        <div className="w-full min-w-0" data-testid="chat-input-root">{contentWithBottomInset}</div>
        {showVoiceDevNotice && (
          <GameOverlayPanel
            onClose={() => setShowVoiceDevNotice(false)}
            title={t("chat.voiceDevTitle")}
            widthClass="w-[80vw] max-w-[360px]"
          >
            <div className="flex flex-col items-center text-center py-4">
              <div className="w-16 h-16 mb-4 rounded-full bg-emerald-500/10 flex items-center justify-center">
                <Phone className="w-8 h-8 text-emerald-400" />
              </div>
              <p className="text-white/70 text-base leading-relaxed">
                {t("chat.voiceDevMessage")}
              </p>
            </div>
          </GameOverlayPanel>
        )}
      </>
    );
  }

  return (
    <>
      <motion.nav
        className="bottom-nav"
        data-testid="chat-input-root"
        style={{ paddingBottom: 0, zIndex: 9999 }}
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
      >
        <div className="flex items-center justify-center gap-3 w-full pl-12 md:pl-0">
          {contentWithBottomInset}
        </div>
      </motion.nav>

      {showVoiceDevNotice && (
        <GameOverlayPanel
          onClose={() => setShowVoiceDevNotice(false)}
          title={t("chat.voiceDevTitle")}
          widthClass="w-[80vw] max-w-[360px]"
        >
          <div className="flex flex-col items-center text-center py-4">
            <div className="w-16 h-16 mb-4 rounded-full bg-emerald-500/10 flex items-center justify-center">
              <Phone className="w-8 h-8 text-emerald-400" />
            </div>
            <p className="text-white/70 text-base leading-relaxed">
              {t("chat.voiceDevMessage")}
            </p>
          </div>
        </GameOverlayPanel>
      )}
    </>
  );
}
