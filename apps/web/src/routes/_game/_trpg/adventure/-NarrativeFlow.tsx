import { motion } from "motion/react";
import { useEffect, useRef } from "react";

import { useAppI18n } from "@/i18n/useAppI18n";

export interface NarrativeMessage {
  id: string;
  text: string;
  type: "narrative" | "system" | "error" | "user" | "item_gain" | "choice";
  /** The conversation message of a choice; a retry gets a new one although it takes the same place. */
  inputId?: string;
  systemResult?: {
    tier: "critical_success" | "success_with_cost" | "failure" | "damage";
    title: string;
    description: string;
  };
  itemGain?: {
    itemId?: string;
    name: string;
    quantity: number;
    description?: string;
    icon?: string;
  };
}

interface NarrativeFlowProps {
  messages: NarrativeMessage[];
  streamingText: string;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function NarrativeFlow({ messages, streamingText, isLoading, error, onRetry }: NarrativeFlowProps) {
  const { t } = useAppI18n();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText]);

  return (
    <div className="max-w-2xl mx-auto px-4 space-y-3">
      {messages.map((msg) => (
        <motion.div
          key={msg.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 25 }}
          className={
            msg.type === "system"
              ? "bg-amber-500/10 border border-amber-500/20 text-amber-300/90 text-base italic rounded-2xl p-4 whitespace-pre-wrap"
              : msg.type === "item_gain"
                ? "bg-amber-500/10 border border-amber-400/30 text-amber-100 rounded-2xl p-4 whitespace-pre-wrap"
              : "bg-white/10 backdrop-blur-[10px] rounded-2xl p-4 border border-white/10 text-white/90 whitespace-pre-wrap"
          }
        >
          {msg.type === "item_gain" && msg.itemGain ? (
            <div className="space-y-1">
              <div className="text-base uppercase tracking-[0.2em] text-amber-200/80">
                {t("adventure.page.itemReceivedLabel")}
              </div>
              <div className="text-base font-semibold text-amber-50">
                {t("adventure.itemGain.summary", {
                  name: msg.itemGain.name,
                  quantity: msg.itemGain.quantity,
                })}
              </div>
              {msg.itemGain.description ? (
                <div className="text-base text-amber-100/80">{msg.itemGain.description}</div>
              ) : null}
            </div>
          ) : (
            msg.text
          )}
        </motion.div>
      ))}

      {streamingText && (
        <div className="bg-white/10 backdrop-blur-[10px] rounded-2xl p-4 border border-white/10 text-white/90 whitespace-pre-wrap animate-pulse">
          {streamingText}
        </div>
      )}

      {isLoading && !streamingText && (
        <div className="bg-white/10 backdrop-blur-[10px] rounded-2xl p-4 border border-white/10 text-white/50 animate-pulse">
          {t("adventure.narrative.gmNarrating")}
        </div>
      )}

      {error && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-4 text-red-300/90">
          <p>{t("adventure.page.connectionError", { error })}</p>
          <button
            type="button"
            className="mt-2 text-base underline text-white/60 hover:text-white"
            onClick={onRetry}
          >
            {t("common.retry")}
          </button>
        </div>
      )}

      <div ref={scrollRef} />
    </div>
  );
}
