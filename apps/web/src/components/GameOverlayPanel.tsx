import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";

import { useAppI18n } from "@/i18n/useAppI18n";

import { useOnScene } from "./panels/useOnScene";
import { LiquidGlass } from "./ui/liquid-glass";

interface GameOverlayPanelProps {
  children: ReactNode;
  /** Whether clicking backdrop closes the panel */
  closeOnBackdropClick?: boolean;
  /** Fit panel height to content instead of forcing a tall viewport panel */
  fitContentHeight?: boolean;
  /** For now nothing closes the panel, neither the cross nor the backdrop */
  locked?: boolean;
  onClose: () => void;
  /** Panel vertical position: center or top offset */
  position?: "center" | "top";
  /** Panel title, renders title bar + close button when provided */
  title?: string;
  /** Panel width class */
  widthClass?: string;
}

function CloseButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  const { t } = useAppI18n();
  return (
    <button
      type="button"
      data-ui-feedback="subtle"
      aria-label={t("common.close")}
      data-panel-close
      disabled={disabled}
      onClick={onClick}
      // 44px to tap, in a row that stays 32px high and keeps the cross at its right edge.
      className="-my-1.5 -mr-[15px] ml-auto flex h-11 w-11 shrink-0 items-center justify-center text-white/55 transition-colors hover:text-white/80 active:text-white disabled:pointer-events-none disabled:opacity-30"
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M3 3L11 11M3 11L11 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/**
 * Generic game overlay panel component
 * - Magic style frosted glass design
 * - Transparent backdrop, click to close
 * - Renders title bar and close button when title is provided
 */
export function GameOverlayPanel({
  children,
  closeOnBackdropClick = true,
  fitContentHeight = false,
  locked = false,
  onClose,
  position = "center",
  title,
  widthClass = "w-[80vw] max-w-[600px]",
}: GameOverlayPanelProps) {
  const [isVisible, setIsVisible] = useState(true);
  const onScene = useOnScene();

  const handleClose = () => {
    setIsVisible(false);
    setTimeout(onClose, 200);
  };

  const positionClass = position === "top" ? "items-start pt-[var(--mobile-overlay-top)]" : "items-center";
  const heightClass = fitContentHeight
    ? "h-auto max-h-[80vh]"
    : "h-[min(75vh,calc(100dvh-var(--mobile-overlay-top)-var(--mobile-overlay-bottom)))]";
  const glassClassName = fitContentHeight
    ? "overflow-hidden rounded-2xl shadow-[0_20px_55px_rgba(0,0,0,0.28)]"
    : "h-full overflow-hidden rounded-2xl shadow-[0_20px_55px_rgba(0,0,0,0.28)] [&_.glass]:h-full [&_.glass>div]:h-full";
  const frameClassName = fitContentHeight
    ? "relative flex max-h-[80vh] flex-col overflow-hidden rounded-2xl"
    : "relative flex h-full flex-col overflow-hidden rounded-2xl";
  const contentClassName = fitContentHeight
    ? "relative overflow-y-auto p-4"
    : "relative min-h-0 flex-1 overflow-y-auto p-4";

  return createPortal(
    <AnimatePresence>
      {isVisible && (
        <motion.div
          className={`fixed inset-0 z-[1100] flex justify-center ${positionClass}`}
          onClick={closeOnBackdropClick && !locked ? handleClose : undefined}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {/* Backdrop with subtle gradient */}
          <motion.div 
            className="absolute inset-0"
            style={{
              background: "radial-gradient(ellipse at center, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.2) 100%)"
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* Panel */}
          <motion.div
            className={`relative z-10 mx-4 will-change-transform mobile-overlay-frame ${widthClass} ${heightClass}`}
            data-panel
            data-testid="game-overlay-panel"
            onClick={(e) => e.stopPropagation()}
            initial={{ scale: 0.97, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.98, opacity: 0 }}
            transition={{ 
              duration: 0.15,
              ease: "easeOut"
            }}
          >
            <LiquidGlass
              backgroundColor="rgba(255, 255, 255, 0.14)"
              blurAmount={14}
              className={`${glassClassName} ${onScene}`}
              cornerRadius={24}
              fullWidth
              fullWidthContentLayout="stretch"
              padding="0"
            >
              <div className={frameClassName}>
                {title && (
                  <div className="flex items-center gap-3 border-b border-white/10 px-4 pt-3 pb-2">
                    <span className="min-w-0 flex-1 text-base font-semibold tracking-[0.03em] text-white/95">
                      {title}
                    </span>
                    <CloseButton disabled={locked} onClick={handleClose} />
                  </div>
                )}

                <div className={contentClassName}>
                  {children}
                </div>
              </div>
            </LiquidGlass>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
